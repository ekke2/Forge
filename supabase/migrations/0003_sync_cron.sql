-- Periodic sync trigger, moved here from vercel.json because Vercel's Hobby
-- plan only permits once-daily crons. pg_cron fires every 15 minutes; pg_net
-- makes the async HTTP call to the app's /api/cron/sync endpoint,
-- authenticated with CRON_SECRET.
--
-- The app URL and CRON_SECRET are NOT stored here. They live in Supabase Vault
-- and are read each time the job runs. Set them once per environment (SQL
-- editor), using the same CRON_SECRET as the app's environment variables:
--
--   select vault.create_secret('https://<your-app>.vercel.app', 'forge_app_url');
--   select vault.create_secret('<CRON_SECRET>', 'forge_cron_secret');
--
-- To change one later: select vault.update_secret(id, '<new value>')
--   from vault.secrets where name = 'forge_cron_secret';

create extension if not exists pg_cron;
create schema if not exists extensions;
create extension if not exists pg_net schema extensions;

select cron.schedule(
  'forge-sync-trigger',
  '*/15 * * * *',
  $$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets
            where name = 'forge_app_url') || '/api/cron/sync',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets
                                     where name = 'forge_cron_secret')
    )
  );
  $$
);
