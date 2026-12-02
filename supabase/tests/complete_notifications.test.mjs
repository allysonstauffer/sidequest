import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const owner = "00000000-0000-4000-8000-000000000001";
const actor = "00000000-0000-4000-8000-000000000002";
const cohost = "00000000-0000-4000-8000-000000000003";
const outsider = "00000000-0000-4000-8000-000000000004";
const project = "00000000-0000-4000-8000-000000000005";
const quest = "00000000-0000-4000-8000-000000000006";

async function fixture({ deployedSchema = false } = {}) {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz,
      raw_user_meta_data jsonb default '{}');
    create table profiles(id uuid primary key references auth.users(id), username text);
    insert into auth.users(id,email,email_confirmed_at) values
      ('${owner}','owner@example.invalid',now()), ('${actor}','actor@example.invalid',now()),
      ('${cohost}','cohost@example.invalid',now()), ('${outsider}','outsider@example.invalid',now());
    insert into profiles values ('${owner}','Owner'),('${actor}','Actor'),('${cohost}','Co-host'),('${outsider}','Outsider');
    create table projects(id uuid primary key, author_id uuid references profiles(id), title text not null,
      description text, beginner_friendly boolean default false, skill_level text);
    insert into projects(id,author_id,title) values ('${project}','${owner}','Paper garden');
    grant select on projects,profiles to authenticated;
  `);
  for (const name of [
    "202610280003_sidequest_events",
    "202610280004_user_follows",
    "202610290002_project_collaboration",
    "202610290003_collaboration_requests",
    "202610290004_project_likes_notifications",
    "202610300001_follow_notifications",
    "202610300002_notification_usernames",
    "202610310001_edit_access",
    "202611150002_notification_emails",
    "202612020001_complete_notifications"
  ]) {
    if (deployedSchema && name === "202612020001_complete_notifications") {
      // Reproduce the relevant differences in the supplied live schema.
      // The user's context-only schema export is never executed as a script.
      await db.exec(`
        alter table notifications
          add column sidequest_id uuid references sidequests(id),
          add column sidequest_title text,
          add column source_id uuid,
          drop constraint notifications_type_check,
          drop constraint notifications_event_fields_check,
          add constraint notifications_type_check check (type in (
            'project_like','user_follow','project_comment','sidequest_comment','cohost_invite','collaboration_request'));
        create table project_comments (
          id uuid primary key default gen_random_uuid(), project_id uuid not null references projects(id),
          author_id uuid not null references auth.users(id), body text not null, created_at timestamptz default now());
        create table sidequest_comments (
          id uuid primary key default gen_random_uuid(), sidequest_id uuid not null references sidequests(id),
          author_id uuid not null references auth.users(id), body text not null, created_at timestamptz default now());
        create table sidequest_cohosts (
          sidequest_id uuid references sidequests(id), user_id uuid references auth.users(id),
          primary key(sidequest_id,user_id));
        insert into project_comments(id,project_id,author_id,body)
          values('00000000-0000-4000-8000-000000000010','${project}','${actor}','Existing comment');
        insert into notifications(id,recipient_id,actor_id,type,project_id,project_title,source_id,actor_name,created_at,read_at)
          values('00000000-0000-4000-8000-000000000011','${owner}','${actor}','project_comment','${project}',null,
            '00000000-0000-4000-8000-000000000010','Historic actor','2025-01-01Z','2025-01-02Z');
        update notification_email_outbox set status='failed',attempts=3,last_error='Historical delivery failure';
      `);
      // Use the names visible in the user's trigger results. These sentinels
      // fail loudly if an old notification emitter survives the migration.
      for (const [table, trigger, fn, events] of [
        ["project_comments", "project_comment_notification", "notify_project_comment", "insert"],
        ["sidequest_comments", "sidequest_comment_notification", "notify_sidequest_comment", "insert"],
        ["sidequest_cohosts", "sidequest_cohost_notification", "notify_sidequest_cohost", "insert or delete"],
        ["collaboration_requests", "collaboration_request_notification", "notify_collaboration_request", "insert"]
      ]) {
        await db.exec(`
          create function public.${fn}() returns trigger language plpgsql as $$
          begin raise exception 'Legacy notification emitter must be replaced'; end; $$;
          create trigger ${trigger} after ${events} on public.${table}
            for each row execute function public.${fn}();
        `);
      }
    }
    await db.exec(
      await readFile(
        new URL(`../migrations/${name}.sql`, import.meta.url),
        "utf8"
      )
    );
  }
  await db.exec(`insert into sidequests(id,host_id,title,starts_at,ends_at,location,hobby,skill_level)
    values('${quest}','${owner}','Garden meetup',now()+interval '2 hours',now()+interval '3 hours','Park','gardening','Beginner');`);
  const as = async (id, role = "authenticated") => {
    await db.exec(`reset role; set role ${role}`);
    await db.query(
      "select set_config('request.jwt.claim.sub',$1,false)",
      [id]
    );
  };
  const admin = async (sql, args = []) => {
    await db.exec("reset role");
    return db.query(sql, args);
  };
  const alerts = async (type) =>
    (
      await admin(
        "select * from notifications where ($1::text is null or type=$1) and dismissed_at is null order by created_at,id",
        [type ?? null]
      )
    ).rows;
  const prefs = async (id, type, inApp, email) => {
    await as(id);
    return db.query(
      "select save_notification_preferences($1::jsonb,$2::uuid)",
      [JSON.stringify([{ type, in_app: inApp, email }]), id]
    );
  };
  const reminders = async () => {
    await as("", "service_role");
    return (
      await db.query(
        "select enqueue_due_sidequest_reminders() as count"
      )
    ).rows[0].count;
  };
  const claim = async () => {
    await as("", "service_role");
    return (
      await db.query("select claim_notification_email() as job")
    ).rows[0].job;
  };
  return { db, as, admin, alerts, prefs, reminders, claim };
}

test("migration upgrades the supplied deployed schema without changing existing comments, alerts, or email jobs", async () => {
  const f = await fixture({ deployedSchema: true });
  try {
    const [alert] = await f.alerts("project_comment");
    assert.equal(alert.id, "00000000-0000-4000-8000-000000000011");
    assert.equal(alert.source_id, "00000000-0000-4000-8000-000000000010");
    assert.equal(alert.actor_name, "Historic actor");
    assert.equal(alert.project_title, null);
    assert.ok(alert.read_at);
    assert.equal((await f.admin("select body from project_comments")).rows[0].body, "Existing comment");
    assert.deepEqual((await f.admin("select status,attempts,last_error from notification_email_outbox")).rows,
      [{ status: "failed", attempts: 3, last_error: "Historical delivery failure" }]);
    const fk = await f.admin("select confdeltype from pg_constraint where conrelid='notifications'::regclass and conname='notifications_sidequest_id_fkey'");
    assert.equal(fk.rows[0].confdeltype, "n");
    // Reading legacy alerts must not fail the new payload constraint, even
    // when old records did not store a project title snapshot.
    await f.admin("update notifications set read_at=null where id=$1", [alert.id]);
    await f.as(owner);
    assert.equal((await f.db.query("select mark_notifications_read($1) n", [alert.id])).rows[0].n, 1);
    await f.db.query("insert into sidequest_cohosts(sidequest_id,user_id) values($1,$2)", [quest, cohost]);
    assert.equal((await f.alerts("cohost_invite")).length, 1);
    await f.as(actor);
    await f.db.query("insert into project_comments(project_id,author_id,body) values($1,$2,'New comment')", [project, actor]);
    assert.equal((await f.alerts("project_comment")).length, 2);
  } finally { await f.db.close(); }
});

test("rerunning the migration preserves preferences and data and installs each managed trigger once", async () => {
  const f = await fixture({ deployedSchema: true });
  try {
    await f.prefs(owner, "project_like", false, true);
    const before = (await f.admin("select * from notifications order by id")).rows;
    const outbox = (await f.admin("select * from notification_email_outbox order by notification_id")).rows;
    await f.db.exec(await readFile(new URL("../migrations/202612020001_complete_notifications.sql", import.meta.url), "utf8"));
    assert.deepEqual((await f.admin("select * from notifications order by id")).rows, before);
    assert.deepEqual((await f.admin("select * from notification_email_outbox order by notification_id")).rows, outbox);
    await f.as(owner);
    const preference = (await f.db.query("select * from get_notification_preferences() where type='project_like'")).rows[0];
    assert.deepEqual(preference, { type: "project_like", in_app: false, email: true });
    await f.as(actor);
    await f.db.query("insert into project_comments(project_id,author_id,body) values($1,$2,'Only one new alert')", [project, actor]);
    assert.equal((await f.alerts("project_comment")).length, 2);
    assert.equal((await f.admin("select count(*)::int n from pg_trigger where tgrelid='project_comments'::regclass and tgname='project_comment_notification'")).rows[0].n, 1);
  } finally { await f.db.close(); }
});

test("deployed notification trigger names are replaced once while collaboration validation is preserved", async () => {
  const f = await fixture({ deployedSchema: true });
  try {
    const triggers = (await f.admin(`
      select c.relname as table_name, t.tgname as trigger_name, p.proname as function_name
      from pg_trigger t join pg_class c on c.oid=t.tgrelid
      join pg_proc p on p.oid=t.tgfoid
      where not t.tgisinternal and c.relname in
        ('notifications','project_comments','sidequest_comments','sidequest_cohosts','collaboration_requests')
    `)).rows;
    for (const [name, fn] of [
      ["project_comment_notification", "notify_comment"],
      ["sidequest_comment_notification", "notify_comment"],
      ["sidequest_cohost_notification", "notify_cohost"],
      ["collaboration_request_notification", "notify_collaboration"],
      ["prepare_collaboration_request", "prepare_collaboration_request"],
      ["queue_notification_email", "queue_notification_email"]
    ]) {
      assert.equal(triggers.filter((t) => t.trigger_name === name && t.function_name === fn).length, 1);
    }
    assert.ok(!triggers.some((t) => ["cohost_notification", "collaboration_notification"].includes(t.trigger_name)));

    // The old emitter functions remain available for inspection, but unused.
    assert.equal((await f.admin(`select count(*)::int n from pg_proc where proname in
      ('notify_project_comment','notify_sidequest_comment','notify_sidequest_cohost','notify_collaboration_request')`)).rows[0].n, 4);
    await f.as(owner);
    await f.db.query("select set_project_collaboration($1,true)", [project]);
    await f.db.query("insert into sidequest_cohosts(sidequest_id,user_id) values($1,$2)", [quest, cohost]);
    assert.equal((await f.alerts("cohost_invite")).length, 1);
    await f.as(actor);
    await f.db.query("insert into sidequest_comments(sidequest_id,author_id,body) values($1,$2,'One comment')", [quest, actor]);
    assert.deepEqual(new Set((await f.alerts("sidequest_comment")).map((n) => n.recipient_id)), new Set([owner, cohost]));
    await f.as(actor);
    const request = (await f.db.query("select * from request_project_collaboration($1,'I can help')", [project])).rows[0];
    assert.equal(request.owner_id, owner);
    assert.equal(request.requester_id, actor);
    assert.equal(request.project_title, "Paper garden");
    assert.equal((await f.alerts("collaboration_request")).length, 1);
    await f.as(owner);
    await f.db.query("select respond_to_collaboration_request($1,'accepted')", [request.id]);
    assert.equal((await f.alerts("collaboration_accepted")).length, 1);
  } finally { await f.db.close(); }
});

test("comments create private inbox/email events, suppress self-alerts, and dismiss deleted comments", async () => {
  const f = await fixture();
  try {
    await f.as(actor);
    const comment = (
      await f.db.query(
        "insert into project_comments(project_id,author_id,body) values($1,$2,'Nice project') returning id",
        [project, actor]
      )
    ).rows[0].id;
    const [alert] = await f.alerts("project_comment");
    assert.equal(alert.recipient_id, owner);
    assert.equal(alert.actor_name, "Actor");
    assert.equal(alert.project_title, "Paper garden");
    assert.equal(
      (
        await f.admin(
          "select count(*)::int c from notification_email_outbox"
        )
      ).rows[0].c,
      1
    );
    await f.as(outsider);
    assert.equal(
      (await f.db.query("select * from notifications")).rows
        .length,
      0
    );
    await assert.rejects(
      f.db.query(
        "insert into project_comments(project_id,author_id,body) values($1,$2,'Forged')",
        [project, owner]
      )
    );
    await f.as(owner);
    await f.db.query(
      "insert into project_comments(project_id,author_id,body) values($1,$2,'My own comment')",
      [project, owner]
    );
    assert.equal((await f.alerts("project_comment")).length, 1);
    await f.as(actor);
    await f.db.query(
      "delete from project_comments where id=$1",
      [comment]
    );
    assert.equal((await f.alerts("project_comment")).length, 0);
    assert.equal(await f.claim(), null);

    await f.as(actor);
    await f.db.query(
      "insert into sidequest_comments(sidequest_id,author_id,body) values($1,$2,'Looking forward to it')",
      [quest, actor]
    );
    const [sidequestAlert] = await f.alerts(
      "sidequest_comment"
    );
    assert.equal(sidequestAlert.sidequest_id, quest);
    assert.equal(
      sidequestAlert.sidequest_title,
      "Garden meetup"
    );
    const email = await f.claim();
    assert.equal(email.sidequest_id, quest);
    assert.equal(email.sidequest_title, "Garden meetup");
    assert.equal(
      email.recipient_email,
      "owner@example.invalid"
    );
  } finally {
    await f.db.close();
  }
});

test("only hosts add co-hosts, additions notify once, and removal dismisses the alert", async () => {
  const f = await fixture();
  try {
    await f.as(actor);
    await assert.rejects(
      f.db.query(
        "insert into sidequest_cohosts(sidequest_id,user_id) values($1,$2)",
        [quest, cohost]
      )
    );
    await f.as(owner);
    await f.db.query(
      "insert into sidequest_cohosts(sidequest_id,user_id) values($1,$2) on conflict do nothing",
      [quest, cohost]
    );
    await f.db.query(
      "insert into sidequest_cohosts(sidequest_id,user_id) values($1,$2) on conflict do nothing",
      [quest, cohost]
    );
    const [alert] = await f.alerts("cohost_invite");
    assert.equal(alert.recipient_id, cohost);
    assert.equal((await f.alerts("cohost_invite")).length, 1);
    await f.as(owner);
    await f.db.query(
      "delete from sidequest_cohosts where sidequest_id=$1 and user_id=$2",
      [quest, cohost]
    );
    assert.equal((await f.alerts("cohost_invite")).length, 0);
  } finally {
    await f.db.close();
  }
});

test("collaboration requests and accepted/declined responses notify the correct person once", async () => {
  const f = await fixture();
  try {
    await f.as(owner);
    await f.db.query(
      "select set_project_collaboration($1,true)",
      [project]
    );
    for (const [requester, status] of [
      [actor, "accepted"],
      [outsider, "declined"]
    ]) {
      await f.as(requester);
      const request = (
        await f.db.query(
          "select (request_project_collaboration($1,'I can help')).id",
          [project]
        )
      ).rows[0].id;
      await f.db.query(
        "select request_project_collaboration($1,'Retry')",
        [project]
      );
      await f.as(owner);
      await f.db.query(
        "select respond_to_collaboration_request($1,$2)",
        [request, status]
      );
      await f.db.query(
        "select respond_to_collaboration_request($1,$2)",
        [request, status]
      );
      const [response] = await f.alerts(
        `collaboration_${status}`
      );
      assert.equal(response.recipient_id, requester);
      assert.equal(response.actor_id, owner);
    }
    assert.equal(
      (await f.alerts("collaboration_request")).length,
      2
    );
  } finally {
    await f.db.close();
  }
});

test("event changes and cancellation notify participants, and cancelled events reject joins and edits", async () => {
  const f = await fixture();
  try {
    await f.as(owner);
    await f.db.query(
      "insert into sidequest_cohosts(sidequest_id,user_id) values($1,$2)",
      [quest, cohost]
    );
    await f.as(actor);
    await f.db.query(
      "insert into sidequest_rsvps(sidequest_id,attendee_id) values($1,$2)",
      [quest, actor]
    );
    await f.as(owner);
    await f.db.query(
      'select update_sidequest_details($1,\'{"location":"New park"}\')',
      [quest]
    );
    assert.deepEqual(
      new Set(
        (await f.alerts("sidequest_updated")).map(
          (n) => n.recipient_id
        )
      ),
      new Set([actor, cohost])
    );
    await f.as(outsider);
    await assert.rejects(
      f.db.query("select cancel_sidequest($1)", [quest])
    );
    await f.as(owner);
    await f.db.query("select cancel_sidequest($1)", [quest]);
    await f.db.query("select cancel_sidequest($1)", [quest]);
    assert.equal(
      (await f.alerts("sidequest_cancelled")).length,
      2
    );
    await f.as(outsider);
    await assert.rejects(
      f.db.query(
        "insert into sidequest_rsvps(sidequest_id,attendee_id) values($1,$2)",
        [quest, outsider]
      ),
      /no longer available/
    );
    await f.as(owner);
    await assert.rejects(
      f.db.query(
        'select update_sidequest_details($1,\'{"title":"Still running"}\')',
        [quest]
      ),
      /cancelled/
    );
    assert.equal(await f.reminders(), 0);
  } finally {
    await f.db.close();
  }
});

test("reminders are idempotent across time zones and rescheduling replaces obsolete reminders", async () => {
  const f = await fixture();
  try {
    await f.as(actor);
    await f.db.query(
      "insert into sidequest_rsvps(sidequest_id,attendee_id) values($1,$2)",
      [quest, actor]
    );
    assert.equal(await f.reminders(), 2);
    assert.equal(await f.reminders(), 0);
    await f.as(owner);
    await f.db.query(
      'select update_sidequest_details($1,\'{"location":"New park"}\')',
      [quest]
    );
    assert.ok(
      (await f.alerts("sidequest_reminder")).every(
        (n) => n.sidequest_location === "New park"
      )
    );
    await f.db.exec("set timezone = 'America/Los_Angeles'");
    assert.equal(await f.reminders(), 0);
    await f.as(actor);
    await assert.rejects(
      f.db.query("select enqueue_due_sidequest_reminders()")
    );
    await f.as(owner);
    await f.db.query(
      "update sidequests set starts_at=now()+interval '30 minutes' where id=$1",
      [quest]
    );
    assert.equal(
      (await f.alerts("sidequest_reminder")).length,
      0
    );
    assert.equal(await f.reminders(), 2);
    const reminders = await f.alerts("sidequest_reminder");
    assert.ok(
      reminders.every(
        (n) =>
          n.actor_id === null && n.actor_name === "SideQuest"
      )
    );
    await f.as(owner);
    await f.db.query("select cancel_sidequest($1)", [quest]);
    assert.equal(
      (await f.alerts("sidequest_reminder")).length,
      0
    );
  } finally {
    await f.db.close();
  }
});

test("inbox and email preferences work independently and queued email respects later opt-outs", async () => {
  const f = await fixture();
  try {
    await f.prefs(owner, "project_like", false, true);
    await f.as(actor);
    await f.db.query("select set_project_like($1,true)", [
      project
    ]);
    const [emailOnly] = await f.alerts("project_like");
    assert.equal(emailOnly.deliver_in_app, false);
    assert.equal(emailOnly.deliver_email, true);
    await f.as(owner);
    assert.equal(
      (
        await f.db.query(
          "select mark_notifications_read(null) c"
        )
      ).rows[0].c,
      0
    );
    await f.prefs(owner, "project_like", false, false);
    assert.equal(await f.claim(), null);
    await f.as(actor);
    await f.db.query("select set_project_like($1,false)", [
      project
    ]);
    await f.db.query("select set_project_like($1,true)", [
      project
    ]);
    assert.equal((await f.alerts("project_like")).length, 0);

    await f.prefs(owner, "user_follow", true, false);
    await f.as(actor);
    await f.db.query(
      "insert into user_follows(follower_id,followed_id) values($1,$2)",
      [actor, owner]
    );
    const [inboxOnly] = await f.alerts("user_follow");
    assert.equal(inboxOnly.deliver_in_app, true);
    assert.equal(inboxOnly.deliver_email, false);
    assert.equal(
      (
        await f.admin(
          "select count(*)::int c from notification_email_outbox where notification_id=$1",
          [inboxOnly.id]
        )
      ).rows[0].c,
      0
    );
  } finally {
    await f.db.close();
  }
});

test("preference writes validate identity and data atomically, and clients cannot forge alerts or email jobs", async () => {
  const f = await fixture();
  try {
    await f.as(actor);
    assert.equal(
      (
        await f.db.query(
          "select * from get_notification_preferences()"
        )
      ).rows.length,
      11
    );
    const valid = {
      type: "project_like",
      in_app: false,
      email: false
    };
    await assert.rejects(
      f.db.query(
        "select save_notification_preferences($1,$2)",
        [JSON.stringify([valid]), owner]
      )
    );
    for (const rows of [
      [valid, valid],
      [{ ...valid, type: "made_up" }],
      [{ ...valid, email: "false" }],
      [valid, { type: "user_follow" }]
    ]) {
      await assert.rejects(
        f.db.query(
          "select save_notification_preferences($1,$2)",
          [JSON.stringify(rows), actor]
        )
      );
    }
    assert.ok(
      (
        await f.db.query(
          "select * from get_notification_preferences()"
        )
      ).rows.every((r) => r.in_app && r.email)
    );
    await assert.rejects(
      f.db.query(
        "select emit_notification($1,$2,'user_follow')",
        [owner, actor]
      )
    );
    await assert.rejects(
      f.db.query("select claim_notification_email()")
    );
    await assert.rejects(
      f.db.query("select * from notification_email_outbox")
    );
    await f.prefs(owner, "sidequest_reminder", false, false);
    assert.equal(await f.reminders(), 0);
  } finally {
    await f.db.close();
  }
});

test("leaving a sidequest dismisses its reminder and cancels its queued email", async () => {
  const f = await fixture();
  try {
    await f.as(actor);
    await f.db.query(
      "insert into sidequest_rsvps(sidequest_id,attendee_id) values($1,$2)",
      [quest, actor]
    );
    assert.equal(await f.reminders(), 2);
    await f.as(actor);
    await f.db.query(
      "delete from sidequest_rsvps where sidequest_id=$1 and attendee_id=$2",
      [quest, actor]
    );
    const reminders = await f.alerts("sidequest_reminder");
    assert.equal(reminders.length, 1);
    assert.equal(reminders[0].recipient_id, owner);
    const email = await f.claim();
    assert.equal(
      email.recipient_email,
      "owner@example.invalid"
    );
    await f.db.query(
      "select finish_notification_email($1,$2,true)",
      [email.notification_id, email.lease_token]
    );
    assert.equal(await f.claim(), null);
    assert.equal(
      (
        await f.admin(
          "select o.status from notification_email_outbox o join notifications n on n.id=o.notification_id where n.recipient_id=$1",
          [actor]
        )
      ).rows[0].status,
      "cancelled"
    );
  } finally {
    await f.db.close();
  }
});
