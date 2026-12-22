-- #285: preserve the existing CAS and authorization boundary while
-- coordinating anonymous chat snapshots with background relationship writes.
-- No new access to auth.users or user rows for browser roles.
do $$ begin
  if to_regprocedure('misaki_operations.assert_anonymous_user(uuid)') is null then
    raise exception 'existing anonymous account guard required';
  end if;
end $$;

create function public.fence_misaki_temporary_turn(p_user_id uuid,p_request_id uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  -- Same per-account transaction lock used by the existing temporary writer.
  perform misaki_operations.assert_anonymous_user(p_user_id);
  if not exists(select 1 from public.daily_message_requests
      where user_id=p_user_id and request_id=p_request_id
        and allowed and processed and refunded_at is null) then
    raise exception 'valid usage request required';
  end if;
  return true;
end $$;
revoke all on function public.fence_misaki_temporary_turn(uuid,uuid) from public,anon,authenticated;
grant execute on function public.fence_misaki_temporary_turn(uuid,uuid) to service_role;

create function public.write_misaki_temporary_root_when_idle(
  p_user_id uuid,p_token text,p_state jsonb,p_expected_revision uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  perform misaki_operations.assert_anonymous_user(p_user_id);
  -- A bounded window prevents abandoned/crashed usage receipts from
  -- permanently blocking analysis. This only delays the background writer;
  -- chat itself still uses strict CAS, including after the window ends.
  if exists(select 1 from public.daily_message_requests
      where user_id=p_user_id and allowed and processed
        and refunded_at is null and completed_at is null
        and created_at>clock_timestamp()-interval '10 minutes') then
    return false;
  end if;
  perform public.write_misaki_temporary_root(p_user_id,p_token,p_state,p_expected_revision);
  return true;
end $$;
revoke all on function public.write_misaki_temporary_root_when_idle(uuid,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.write_misaki_temporary_root_when_idle(uuid,text,jsonb,uuid) to service_role;
