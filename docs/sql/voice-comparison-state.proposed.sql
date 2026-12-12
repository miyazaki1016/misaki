-- Proposal only: DO NOT apply before owner authorization and local SQL validation.
-- Singleton row prevents starting concurrent batches or resetting budgets via the UI.
create table public.misaki_voice_comparison_state (
  id integer primary key check (id = 1),
  revision bigint not null check (revision >= 0),
  state jsonb not null check (jsonb_typeof(state) = 'object'),
  check (coalesce(jsonb_typeof(state->'revision') = 'number' and (state->>'revision')::bigint = revision, false))
);
alter table public.misaki_voice_comparison_state enable row level security;
revoke all on table public.misaki_voice_comparison_state from public, anon, authenticated;
grant select, update, insert on table public.misaki_voice_comparison_state to service_role;
-- No public policies, no default row and no automatic reset.
-- Owner must separately approve creating a run row with validated budgets.
