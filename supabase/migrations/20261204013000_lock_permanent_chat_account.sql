-- Keep the existing row lock and permanent-account check inside one narrow function.
-- The chat and emotion RPCs continue to run with the caller's permissions.
begin;

create function misaki_operations.lock_permanent_chat_account(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from auth.users
  where id = p_user_id and not is_anonymous
  for update;
  if not found then
    raise exception 'permanent account required';
  end if;
end;
$$;

revoke all on function misaki_operations.lock_permanent_chat_account(uuid)
from public, anon, authenticated;
grant execute on function misaki_operations.lock_permanent_chat_account(uuid)
to service_role;

create or replace function public.complete_misaki_chat_turn(p_user_id uuid,p_request_id uuid,p_message text,
  p_user_message_at timestamptz,p_result jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_state public.misaki_relationship_state%rowtype;
  v_before jsonb;
  v_history jsonb;
  v_result jsonb;
  v_message text;
  v_now timestamptz:=clock_timestamp();
  v_silence bigint;
  v_revision timestamptz;
  v_point_delta integer;
begin
  select metadata->'result',metadata->>'message' into v_result,v_message
    from public.misaki_relationship_events where user_id=p_user_id and request_id=p_request_id
      and event_type='chat_turn_completed';
  if found then
    if v_message is distinct from p_message then raise exception 'request_id_message_mismatch'; end if;
    return v_result;
  end if;
  perform misaki_operations.lock_permanent_chat_account(p_user_id);
  select metadata->'result',metadata->>'message' into v_result,v_message
    from public.misaki_relationship_events where user_id=p_user_id and request_id=p_request_id
      and event_type='chat_turn_completed';
  if found then
    if v_message is distinct from p_message then raise exception 'request_id_message_mismatch'; end if;
    return v_result;
  end if;
  perform 1 from public.daily_message_requests where request_id=p_request_id and user_id=p_user_id
    and allowed and processed and refunded_at is null and completed_at is null for update;
  if not found then raise exception 'valid usage request required'; end if;
  if nullif(btrim(p_result->>'reply'),'') is null or nullif(btrim(p_message),'') is null then
    raise exception 'completed reply required'; end if;
  if jsonb_typeof(p_result->'memory') is distinct from 'array' then raise exception 'invalid memory'; end if;

  -- Server clamps the application assessment so forged/out-of-range deltas cannot
  -- move the relationship by more than the intentionally small per-turn bound.
  -- Treat a missing or malformed application assessment as no point movement.
  -- The DB still clamps valid values to the intentionally small per-turn bound.
  begin
    v_point_delta:=greatest(-2,least(2,coalesce((p_result->>'relationshipPointDelta')::integer,0)));
  exception when invalid_text_representation or numeric_value_out_of_range then
    v_point_delta:=0;
  end;

  perform 1 from public.background_push_state where user_id=p_user_id for update;
  select updated_at into v_revision from public.misaki_user_conversation_state where user_id=p_user_id for update;
  if v_revision is distinct from (p_result->>'rootUpdatedAt')::timestamptz then
    raise exception 'conversation changed during generation';
  end if;
  perform public.persist_misaki_forget_controls(p_user_id,p_result->>'forgetControlPayload');
  insert into public.misaki_user_conversation_state(user_id) values(p_user_id) on conflict do nothing;
  select history into v_history from public.misaki_user_conversation_state where user_id=p_user_id for update;
  insert into public.misaki_relationship_state(user_id,intimacy_migrated_at) values(p_user_id,v_now) on conflict do nothing;
  select * into v_state from public.misaki_relationship_state where user_id=p_user_id for update;
  v_before:=to_jsonb(v_state);
  v_silence:=greatest(0,floor(extract(epoch from (p_user_message_at-v_state.last_interaction_at)))::bigint);
  update public.misaki_relationship_state set intimacy_points=greatest(0,intimacy_points+v_point_delta),
    intimacy_level=case when greatest(0,intimacy_points+v_point_delta)>=160 then 'very_intimate'
      when greatest(0,intimacy_points+v_point_delta)>=80 then 'intimate'
      when greatest(0,intimacy_points+v_point_delta)>=30 then 'familiar' else 'initial' end,
    intimacy_migrated_at=coalesce(intimacy_migrated_at,v_now),state_updated_at=v_now where user_id=p_user_id;
  v_history:=coalesce(v_history,'[]') || jsonb_build_array(
    jsonb_build_object('role','user','text',p_message,'sentAt',p_user_message_at,'requestId',p_request_id),
    jsonb_build_object('role','misaki','text',p_result->>'reply','sentAt',v_now,'requestId',p_request_id));
  select coalesce(jsonb_agg(item order by ord),'[]') into v_history
    from jsonb_array_elements(v_history) with ordinality h(item,ord)
    where ord>greatest(jsonb_array_length(v_history)-60,0);
  update public.misaki_user_conversation_state set history=v_history,memory=p_result->'memory',
    today_memory=p_result->'misakiTodayMemory',message_count=message_count+2,
    user_message_count=user_message_count+1,updated_at=v_now where user_id=p_user_id;
  update public.misaki_relationship_state set last_user_message_at=p_user_message_at,
    last_misaki_message_at=v_now,last_interaction_at=v_now,silence_started_at=v_now,state_updated_at=v_now
    where user_id=p_user_id returning * into v_state;
  update public.background_push_state set recent_history=v_history,long_term_memory=p_result->'memory',
    today_memory=p_result->'misakiTodayMemory',updated_at=v_now where user_id=p_user_id;
  v_result:=(p_result - 'forgetControlPayload') || jsonb_build_object('relationshipPoints',v_state.intimacy_points,
    'relationshipPointDelta',v_point_delta,'memorySynced',true,'relationshipTimeSynced',true);
  insert into public.misaki_relationship_events(user_id,event_type,request_id,before_state,after_state,reason,metadata)
    values(p_user_id,'chat_turn_completed',p_request_id,v_before,to_jsonb(v_state),'normal chat turn completed',
      jsonb_build_object('message',p_message,'result',v_result,'silence_before_seconds',v_silence,
        'relationship_point_delta',v_point_delta));
  update public.daily_message_requests set completed_at=v_now where request_id=p_request_id;
  return v_result;
end $$;

create or replace function public.complete_misaki_chat_turn_with_emotion(
  p_user_id uuid, p_request_id uuid, p_message text, p_user_message_at timestamptz,
  p_result jsonb, p_emotion_input jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_result jsonb;
  v_replay boolean;
begin
  perform misaki_operations.lock_permanent_chat_account(p_user_id);

  select exists (
    select 1 from public.misaki_relationship_events
    where user_id = p_user_id and request_id = p_request_id and event_type = 'chat_turn_completed'
  ) into v_replay;
  v_result := public.complete_misaki_chat_turn(p_user_id, p_request_id, p_message, p_user_message_at, p_result);
  if not v_replay then
    if jsonb_typeof(p_emotion_input) is distinct from 'object' then
      raise exception 'emotion input required';
    end if;
    insert into public.misaki_emotion_turns (event_id, user_id, request_id, input)
    select id, user_id, request_id, p_emotion_input
    from public.misaki_relationship_events
    where user_id = p_user_id and request_id = p_request_id and event_type = 'chat_turn_completed';
    if not found then raise exception 'canonical event required'; end if;
  end if;
  return v_result;
end;
$$;

create or replace function public.apply_misaki_queued_emotion(
  p_user_id uuid, p_request_id uuid, p_expected_state_updated_at timestamptz,
  p_primary text, p_intensity integer, p_action text, p_direction text,
  p_emotion_reason text, p_action_reason text, p_evidence jsonb, p_signal_summary jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_request uuid;
  v_revision timestamptz;
  v_result jsonb;
begin
  perform misaki_operations.lock_permanent_chat_account(p_user_id);
  if exists (
    select 1 from public.misaki_emotion_turns
    where user_id = p_user_id and request_id = p_request_id and input is null
  ) then return jsonb_build_object('ok', true, 'replayed', true); end if;

  select request_id into v_request from public.misaki_emotion_turns
  where user_id = p_user_id and input is not null order by event_id limit 1;
  if not found or v_request is distinct from p_request_id then
    return jsonb_build_object('ok', false, 'conflict', true);
  end if;

  select state_updated_at into v_revision from public.misaki_relationship_state
  where user_id = p_user_id for update;
  if not found or v_revision is distinct from p_expected_state_updated_at then
    return jsonb_build_object('ok', false, 'conflict', true);
  end if;

  v_result := public.apply_relationship_emotion_action_v2(
    p_primary, p_intensity, p_action, p_direction, p_emotion_reason, p_action_reason,
    p_evidence, p_signal_summary, p_expected_state_updated_at, p_user_id
  );
  if v_result->>'ok' = 'true' then
    update public.misaki_emotion_turns set input = null
    where user_id = p_user_id and request_id = p_request_id;
  end if;
  return v_result;
end;
$$;

commit;
