# Notification delivery

The inbox and email channel support project likes, follows,
project/sidequest comments, co-host additions, collaboration
requests and accepted/declined responses, sidequest changes and
cancellations, and upcoming sidequest reminders.

Users can independently choose Inbox and Email for each event
under Settings → Notifications. Existing alerts stay in history;
changes apply to new alerts. Turning off email also cancels
pending, unclaimed emails of that type. Messages retain their
separate unread-message badge.

## Activate in production

1. For a new database, apply the earlier migrations in order.
   For an existing database, preserve its tables and data. Apply
   `supabase/migrations/202612020001_complete_notifications.sql`
   in the production Supabase project as a complete script. It is
   rerunnable: existing columns/tables are reused, managed functions
   and triggers are replaced, and preferences/history/email jobs are
   preserved. This adds the missing
   comment/co-host tables if needed, notification fields and
   triggers, preferences, cancellation, and reminder RPCs. Existing
   project/profile/creator-profile tables must already exist.
   It also supports the existing six-type notifications schema with
   `sidequest_id`, `sidequest_title`, and `source_id`, and the co-host
   table without `created_at`. The deployed trigger results also
   identified `sidequest_cohost_notification` and
   `collaboration_request_notification`; these are replaced along
   with the existing comment/email triggers. The
   `prepare_collaboration_request` validation trigger is preserved.
   Trigger names from the earlier draft are removed so both versions
   cannot run together. Old emitter function definitions remain
   available for inspection, and existing notification history stays.
   After a failed SQL-editor transaction, run `ROLLBACK;` before
   submitting the complete updated script again. Do not execute a
   context-only schema dump as a migration or delete existing tables.
2. Set the following **backend** environment variables in Vercel:

   ```dotenv
   SUPABASE_URL=https://YOUR-PROJECT.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVER_SERVICE_ROLE_KEY
   SIDEQUEST_APP_URL=https://YOUR-PUBLIC-APP.vercel.app
   CRON_SECRET=YOUR_RANDOM_SECRET_AT_LEAST_32_CHARACTERS
   NOTIFICATION_EMAIL_ENABLED=true
   NOTIFICATION_EMAIL_FROM=notifications@YOUR-VERIFIED-DOMAIN
   NOTIFICATION_EMAIL_PROVIDER=smtp
   SMTP_HOST=YOUR_SMTP_HOST
   SMTP_PORT=587
   SMTP_SECURITY=starttls
   SMTP_USERNAME=YOUR_SMTP_USERNAME
   SMTP_PASSWORD=YOUR_SMTP_PASSWORD
   ```

   The existing `SUPABASE_SECRET_KEY` is also supported as a server
   key. Use a verified sender supported by your email provider.
   Never put server keys or the cron secret in `VITE_*` variables.
   For the existing Cloudflare provider, set
   `NOTIFICATION_EMAIL_PROVIDER=cloudflare`, `CLOUDFLARE_ACCOUNT_ID`,
   and `CLOUDFLARE_EMAIL_API_TOKEN` instead of the SMTP fields.
3. Deploy the updated frontend and backend together using the
   root Vercel configuration. Set `SIDEQUEST_APP_URL` to the stable
   public production origin so links open the correct environment.
4. In Supabase Vault, create `sidequest_app_url` with that origin
   (no trailing slash), and `sidequest_cron_secret` with exactly
   the same value as Vercel's `CRON_SECRET`. Then run
   `supabase/tasks/schedule_notifications.sql` in the SQL editor.
   It enables `pg_cron`/`pg_net` and creates or updates one named
   job that calls the backend every minute. No Vercel Cron plan is
   required for this Supabase schedule. The HTTP endpoint must be
   reachable by Supabase; deployment protection must not block it.

Supabase documents this scheduling pattern in its
[Cron and Vault guide](https://supabase.com/docs/guides/functions/schedule-functions).
Vercel recommends scheduled work for long-running tasks in its
[FastAPI guide](https://vercel.com/kb/guide/ship-a-fastapi-app-on-vercel).

## Processing and delivery guarantees

`GET` or `POST /api/cron/notifications` requires
`Authorization: Bearer <CRON_SECRET>`. It creates due reminders,
then handles up to 10 email jobs with a 20-second work budget
(an individual in-flight network request can run past the budget).
Responses contain counts, never addresses or credentials. With
email disabled, the endpoint still creates inbox reminders.

Reminders cover the day before and the final hour. The scheduler
catches up within those windows, including recent RSVPs, without
sending a missed day reminder in the final hour. Stable event keys
prevent duplicates on retries, concurrent calls, or timezone
changes. Rescheduling dismisses old reminders and permits new ones
for the new start time. Leaving or cancelling suppresses pending
reminders. Only the primary host can cancel a sidequest, and
cancelled events cannot accept RSVPs or be edited. Notification
links still open the cancelled event's details.

Events and their email jobs are committed together in the
database. Jobs use leases and bounded retries; the claim RPC checks
current email preferences, verified recipient addresses, and
reminder validity. SMTP cannot guarantee exactly-once delivery if
a provider accepts mail and the worker loses its acknowledgement.
Stable Message-ID headers help identify such duplicates.

On Vercel, the application skips its persistent email thread and
uses the scheduled endpoint. Outside Vercel, the existing worker
can still deliver newly queued email promptly; schedule the same
endpoint to generate reminders. Do not configure two independent
schedules unnecessarily, although concurrent processing is safe.

## Verify after deploying

Use two test accounts to comment, follow, like, add a co-host,
request collaboration, respond, and edit/cancel an RSVP'd event.
Check both the recipient inbox and email, including the linked
event or project. Toggle each channel separately to verify that
the user's choices are respected.

In Supabase Cron, inspect the `sidequest-notifications` job runs;
also inspect `net._http_response` for HTTP failures. A Cron run
that queues HTTP successfully does not prove the HTTP endpoint
returned 200. Check Vercel function logs and the private
`notification_email_outbox` for failed jobs. Do not expose that
table or server keys to the frontend.

To stop the schedule:

```sql
select cron.unschedule('sidequest-notifications');
```

Local verification (mocked services; no email sent):

Verified results: 190 frontend tests, 83 backend tests, and 24
database tests pass. Frontend build, test-file type checking, and
ESLint on affected frontend files also pass. The scheduled HTTP
job still needs verification against the deployed app after the
configuration above is applied.

Database coverage includes an upgrade from the supplied deployed
table layout and a second application of the same migration,
checking preservation of historical alerts, comments, email jobs,
and user preferences. The deployed trigger names are covered by a
regression test that verifies replacement without duplicate emitters
and preservation of the collaboration-request validation trigger.

```bash
npm run test:frontend
packages/sidequest-backend/.venv/bin/python -m unittest discover -s packages/sidequest-backend -p 'test_*.py'
node --test supabase/tests/*.test.mjs
```
