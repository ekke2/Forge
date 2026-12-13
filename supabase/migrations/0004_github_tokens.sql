-- GitHub OAuth tokens, captured in /auth/callback.
--
-- Supabase only hands out `provider_token` once, right after the OAuth code
-- exchange — it is not kept in the session after a refresh. Live-mode GitHub
-- calls (sync, issue writes, PR diffs, the scheduled cron) therefore need the
-- token persisted server-side.
--
-- RLS is enabled with NO policies: neither the browser nor the signed-in user's
-- own session can read or write this table. Only the service-role client
-- (lib/supabase/admin.ts) touches it, from trusted server code.

create table public.github_tokens (
  user_id        uuid primary key references public.profiles (id) on delete cascade,
  access_token   text not null,
  refresh_token  text,
  updated_at     timestamptz not null default now()
);

create trigger github_tokens_set_updated_at
  before update on public.github_tokens
  for each row execute function public.set_updated_at();

alter table public.github_tokens enable row level security;

revoke all on public.github_tokens from anon, authenticated;
