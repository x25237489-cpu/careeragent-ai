-- Run only in the private CareerTrack Supabase project after installing pg_cron,
-- pg_net, and a Vault secret named careeragent_cron_token.
select cron.schedule(
  'careeragent-private-review',
  '17 */3 * * *',
  $$
    select net.http_post(
      url := 'https://vhhvlzftqlurfqzkmcvi.supabase.co/functions/v1/careeragent-scout',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-careeragent-token',
        (select decrypted_secret from vault.decrypted_secrets where name = 'careeragent_cron_token')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    );
  $$
);

