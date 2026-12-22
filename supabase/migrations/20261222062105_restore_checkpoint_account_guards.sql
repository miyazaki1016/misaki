-- #284: use the existing narrow account guards, without granting auth.users access,
-- elevating a public function or enabling any scheduled jobs.
-- Production prerequisites: existing service-role-only guards, #283 writer fix.
do $$ begin
  if to_regprocedure('misaki_operations.assert_anonymous_user(uuid)') is null
     or to_regprocedure('misaki_operations.assert_permanent_user(uuid)') is null then
    raise exception 'existing account guards required';
  end if;
end $$;

CREATE OR REPLACE FUNCTION public.save_misaki_temporary_state_unstamped(p_user_id uuid, p_history jsonb, p_memory jsonb, p_today_memory jsonb, p_points integer, p_relationship jsonb DEFAULT NULL::jsonb, p_expected_revision uuid DEFAULT NULL::uuid, p_forget_payload text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_claims text:=current_setting('request.jwt.claims',true);
  v_event jsonb;
  v_primary text;
  v_intensity integer;
  v_action text;
  v_last_interaction timestamptz;
  v_event_created_at timestamptz;
begin
  perform misaki_operations.assert_anonymous_user(p_user_id);
  perform 1 from public.background_push_state where user_id=p_user_id for update;
  if (select revision from public.misaki_temporary_roots where user_id=p_user_id)
      is distinct from p_expected_revision then raise exception 'temporary state changed'; end if;
  if exists(select 1 from public.misaki_temporary_roots where user_id=p_user_id and expires_at<=clock_timestamp()) then
    raise exception 'temporary state expired'; end if;

  perform public.persist_misaki_forget_controls(p_user_id,p_forget_payload);

  -- A missing relationship payload is a legacy/no-op checkpoint. Never erase a
  -- relationship state that may already have been persisted by a prior retry.
  if p_relationship is null or jsonb_typeof(p_relationship) <> 'object' then
    v_primary:=null;
  else
    v_primary:=coalesce(p_relationship->>'emotionPrimary','neutral');
  end if;
  begin
    v_intensity:=greatest(0,least(100,coalesce((p_relationship->>'emotionIntensity')::integer,0)));
  exception when invalid_text_representation then
    v_intensity:=0;
  end;
  v_action:=coalesce(p_relationship->>'actionState','NORMAL');
  begin
    v_last_interaction:=nullif(p_relationship->>'lastInteractionAt','')::timestamptz;
  exception when invalid_datetime_format then
    v_last_interaction:=null;
  end;
  if v_primary not in ('neutral','happy','affectionate','concerned','hurt','sulky','guarded') then v_primary:='neutral'; end if;
  if v_action not in ('NORMAL','WAIT','TEASE','SULK','CHASE','PULL','RECONNECT') then v_action:='NORMAL'; end if;

  if v_primary is null then
    insert into public.misaki_relationship_state(user_id,intimacy_points,intimacy_level,intimacy_migrated_at)
      values(p_user_id,greatest(0,p_points),case when p_points>=160 then 'very_intimate' when p_points>=80 then 'intimate'
        when p_points>=30 then 'familiar' else 'initial' end,now())
      on conflict(user_id) do update set intimacy_points=excluded.intimacy_points,
        intimacy_level=excluded.intimacy_level,intimacy_migrated_at=excluded.intimacy_migrated_at,
        state_updated_at=now();
  else
    insert into public.misaki_relationship_state(user_id,intimacy_points,intimacy_level,intimacy_migrated_at,emotion_state,action_state,last_interaction_at)
      values(p_user_id,greatest(0,p_points),case when p_points>=160 then 'very_intimate' when p_points>=80 then 'intimate'
        when p_points>=30 then 'familiar' else 'initial' end,now(),
        jsonb_build_object('primary',v_primary,'intensity',v_intensity,'source','temporary_checkpoint'),
        v_action,v_last_interaction)
      on conflict(user_id) do update set intimacy_points=excluded.intimacy_points,
        intimacy_level=excluded.intimacy_level,intimacy_migrated_at=excluded.intimacy_migrated_at,
        emotion_state=excluded.emotion_state,action_state=excluded.action_state,
        last_interaction_at=excluded.last_interaction_at,state_updated_at=now();
  end if;

  perform set_config('request.jwt.claims',jsonb_build_object('sub',p_user_id,'is_anonymous',true)::text,true);
  insert into public.misaki_user_conversation_state(user_id,history,memory,today_memory,message_count,user_message_count,updated_at)
    values(p_user_id,p_history,p_memory,p_today_memory,jsonb_array_length(p_history),
      (select count(*) from jsonb_array_elements(p_history) h where h->>'role'='user'),now())
    on conflict(user_id) do update set history=excluded.history,memory=excluded.memory,today_memory=excluded.today_memory,
      message_count=excluded.message_count,user_message_count=excluded.user_message_count,updated_at=now();
  perform set_config('request.jwt.claims',coalesce(v_claims,''),true);

  -- Rebuild only the compact semantic events from the authenticated temporary root.
  -- A retry therefore replaces, rather than duplicates, the imported trajectory.
  if v_primary is not null then
    delete from public.misaki_relationship_events
      where user_id=p_user_id and event_type='temporary_relationship_checkpoint';
  for v_event in select value from jsonb_array_elements(coalesce(p_relationship->'events','[]'::jsonb))
  loop
    -- The encrypted root is server-produced, but a malformed legacy timestamp
    -- must not make email-save fail or destroy the rest of the checkpoint.
    begin
      v_event_created_at:=coalesce(nullif(v_event->>'created_at','')::timestamptz,now());
    exception when invalid_datetime_format or datetime_field_overflow then
      v_event_created_at:=now();
    end;
    insert into public.misaki_relationship_events(user_id,event_type,reason,metadata,created_at)
    values(p_user_id,'temporary_relationship_checkpoint','verified anonymous relationship trajectory',
      jsonb_build_object('signal_summary',coalesce(v_event->'metadata'->'signal_summary','[]'::jsonb)),
      v_event_created_at);
  end loop;
  end if;

  insert into public.misaki_relationship_events(user_id,event_type,reason,metadata)
    values(p_user_id,'email_save_checkpoint','latest verified temporary state checkpoint',
      jsonb_build_object('points',p_points,'history_count',jsonb_array_length(p_history)))
    on conflict(user_id) where event_type='email_save_checkpoint'
    do update set metadata=excluded.metadata,reason=excluded.reason;
  return jsonb_build_object('saved',true);
end $function$;

CREATE OR REPLACE FUNCTION public.edit_misaki_conversation_state(p_user_id uuid, p_action text, p_value text DEFAULT NULL::text, p_expected_updated_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_forget_payload text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_state public.misaki_user_conversation_state%rowtype; v_revision timestamptz;
begin
  perform misaki_operations.assert_permanent_user(p_user_id);
  perform 1 from public.background_push_state where user_id=p_user_id for update;
  select updated_at into v_revision from public.misaki_user_conversation_state where user_id=p_user_id for update;
  if v_revision is distinct from p_expected_updated_at then raise exception 'conversation changed during deletion'; end if;
  insert into public.misaki_user_conversation_state(user_id) values(p_user_id) on conflict do nothing;
  select * into v_state from public.misaki_user_conversation_state where user_id=p_user_id for update;
  perform public.persist_misaki_forget_controls(p_user_id,p_forget_payload);
  if p_action='deleteMemory' then
    select coalesce(jsonb_agg(item order by ord),'[]') into v_state.memory
    from jsonb_array_elements(v_state.memory) with ordinality a(item,ord) where item #>> '{}' is distinct from p_value;
  elsif p_action='clearMemory' then v_state.memory:='[]';
  elsif p_action='clearHistory' then v_state.history:='[]';
  else raise exception 'invalid action'; end if;
  update public.misaki_user_conversation_state set memory=v_state.memory,history=v_state.history,updated_at=now()
    where user_id=p_user_id;
  update public.background_push_state set long_term_memory=v_state.memory,recent_history=v_state.history,updated_at=now()
    where user_id=p_user_id;
  return jsonb_build_object('memory',v_state.memory,'history',v_state.history);
end $function$;

CREATE OR REPLACE FUNCTION public.purge_expired_misaki_anonymous_root(p_user_id uuid, p_expected_revision uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_deleted integer;
begin
  begin
    perform misaki_operations.assert_anonymous_user(p_user_id);
  exception when raise_exception then
    -- Preserve the no-op contract for missing/permanent accounts, not authorization failures.
    if SQLERRM = 'anonymous account required' then return false; end if;
    raise;
  end;

  if exists (
    select 1 from public.misaki_relationship_events
    where user_id = p_user_id and event_type = 'email_save_checkpoint'
  ) then
    return false;
  end if;

  delete from public.misaki_temporary_roots
  where user_id = p_user_id
    and revision = p_expected_revision
    and expires_at <= clock_timestamp();

  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then
    return false;
  end if;

  insert into public.misaki_expired_temporary_root_users (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.finish_misaki_body_clock_delivery(p_user_id uuid, p_lease_until timestamp with time zone, p_message text, p_photo_id text, p_photo_src text, p_photo_context jsonb, p_delay_minutes integer, p_expected_revision uuid DEFAULT NULL::uuid, p_temporary_token text DEFAULT NULL::text, p_temporary_state jsonb DEFAULT NULL::jsonb, p_expected_updated_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 s public.background_push_state%rowtype;
 v_now timestamptz := clock_timestamp();
 v_today date := (clock_timestamp() at time zone 'Asia/Tokyo')::date;
 v_count integer; v_id uuid; v_next timestamptz; v_history jsonb;
 v_anonymous boolean; v_revision timestamptz;
begin
 -- The existing guards check the account kind while holding its row lock.
 begin
   perform misaki_operations.assert_anonymous_user(p_user_id);
   v_anonymous := true;
 exception when raise_exception then
   if SQLERRM is distinct from 'anonymous account required' then raise; end if;
   begin
     perform misaki_operations.assert_permanent_user(p_user_id);
     v_anonymous := false;
   exception when raise_exception then
     if SQLERRM = 'permanent account required' then raise exception 'body_clock_account_unavailable'; end if;
     raise;
   end;
 end;
 select * into s from public.background_push_state where user_id=p_user_id for update;
 if not found or s.next_push_at is distinct from p_lease_until or p_lease_until <= v_now then raise exception 'body_clock_lease_expired'; end if;
 v_count := case when s.push_date=v_today then greatest(coalesce(s.pushes_today,0),0) else 0 end;
 if v_count >= 4 then raise exception 'body_clock_daily_limit'; end if;
 if nullif(btrim(p_message),'') is null then raise exception 'body_clock_empty_message'; end if;
 v_next := v_now + make_interval(mins => greatest(55,least(210,p_delay_minutes)));
 insert into public.misaki_proactive_deliveries(user_id,message,photo_id,photo_src,photo_context,status,delivered_at)
 values(p_user_id,p_message,p_photo_id,p_photo_src,coalesce(p_photo_context,'{}'::jsonb),'delivered',v_now) returning id into v_id;
 if v_anonymous then
   if p_temporary_token is null or p_expected_revision is null then raise exception 'temporary state required'; end if;
   perform public.write_misaki_temporary_root(p_user_id,p_temporary_token,p_temporary_state,p_expected_revision,false);
 else
   select updated_at into v_revision from public.misaki_user_conversation_state where user_id=p_user_id for update;
   if v_revision is distinct from p_expected_updated_at then raise exception 'conversation changed during generation'; end if;
   insert into public.misaki_user_conversation_state(user_id) values(p_user_id) on conflict do nothing;
   select history into v_history from public.misaki_user_conversation_state where user_id=p_user_id for update;
   if jsonb_typeof(v_history) is distinct from 'array' then v_history := '[]'::jsonb; end if;
   v_history := v_history || jsonb_build_array(jsonb_build_object('role','misaki','text',p_message,'sentAt',v_now));
   select coalesce(jsonb_agg(value order by ord),'[]'::jsonb) into v_history from jsonb_array_elements(v_history) with ordinality e(value,ord)
   where ord > greatest(0,jsonb_array_length(v_history)-60);
   update public.misaki_user_conversation_state set history=v_history,message_count=greatest(coalesce(message_count,0),0)+1,updated_at=v_now where user_id=p_user_id;
 end if;
 update public.background_push_state set last_push_at=v_now,next_push_at=v_next,push_date=v_today,pushes_today=v_count+1,last_background_message=p_message,updated_at=v_now where user_id=p_user_id;
 return jsonb_build_object('deliveryId',v_id,'nextPushAt',v_next,'pushesToday',v_count+1);
end $function$;
