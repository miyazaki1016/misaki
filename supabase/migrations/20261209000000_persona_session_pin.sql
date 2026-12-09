begin;

alter table public.misaki_user_conversation_state
  add column persona_version_code text,
  add column persona_pinned_at timestamptz;

alter table public.misaki_gemini_usage_telemetry
  add column persona_source text check (persona_source in ('database', 'fallback')),
  add column persona_version_code text,
  add constraint gemini_usage_fallback_has_no_version
    check (persona_source is distinct from 'fallback' or persona_version_code is null);

create function public.pin_misaki_chat_persona(p_user_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  session_idle_limit constant interval := interval '3 hours';
  pinned_version text;
  previous_activity timestamptz;
  created_root_revision timestamptz;
  current_time_at_lock timestamptz;
begin
  perform misaki_operations.lock_permanent_chat_account(p_user_id);
  current_time_at_lock := clock_timestamp();

  select persona_version_code, greatest(updated_at, persona_pinned_at)
    into pinned_version, previous_activity
    from public.misaki_user_conversation_state where user_id = p_user_id for update;
  if pinned_version is not null and previous_activity > current_time_at_lock - session_idle_limit then
    return jsonb_build_object('versionCode', pinned_version);
  end if;

  select version_code into pinned_version from public.misaki_persona_versions
    where status = 'active' order by activated_at desc nulls last, version_code limit 1;
  if pinned_version is null then
    return '{}'::jsonb;
  end if;

  insert into public.misaki_user_conversation_state (user_id, persona_version_code, persona_pinned_at)
    values (p_user_id, pinned_version, current_time_at_lock)
    on conflict (user_id) do nothing returning updated_at into created_root_revision;
  if not found then
    update public.misaki_user_conversation_state
      set persona_version_code = pinned_version, persona_pinned_at = current_time_at_lock
      where user_id = p_user_id;
  end if;

  return jsonb_build_object('versionCode', pinned_version, 'createdRootRevision', created_root_revision);
end;
$$;

revoke all on function public.pin_misaki_chat_persona(uuid) from public, anon, authenticated;
grant execute on function public.pin_misaki_chat_persona(uuid) to service_role;

commit;
