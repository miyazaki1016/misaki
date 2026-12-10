alter table public.misaki_gemini_usage_telemetry
  add column provider text not null default 'gemini' check (provider in ('gemini', 'groq')),
  add column fallback_reason text,
  add column retry_after text check (length(retry_after) <= 128);

comment on table public.misaki_gemini_usage_telemetry is
  'Non-authoritative physical model API attempts. NULL means unknown. No content, secrets, pricing or FX. No client access.';
