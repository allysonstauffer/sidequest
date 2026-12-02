-- Run AFTER the migration and after creating these two Vault secrets:
-- sidequest_app_url: your public HTTPS Vercel app origin, without a trailing slash
-- sidequest_cron_secret: the same random value as the backend CRON_SECRET
-- No real credentials belong in this file.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'sidequest_app_url')
    or not exists (select 1 from vault.decrypted_secrets where name = 'sidequest_cron_secret') then
    raise exception 'Create sidequest_app_url and sidequest_cron_secret in Supabase Vault first.';
  end if;
end;
$$;

select cron.schedule('sidequest-notifications', '* * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'sidequest_app_url')
      || '/api/cron/notifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'sidequest_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$job$);
