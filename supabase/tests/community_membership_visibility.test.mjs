import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const alice = "00000000-0000-4000-8000-000000000001";
const bob = "00000000-0000-4000-8000-000000000002";
const carol = "00000000-0000-4000-8000-000000000003";
const community = "00000000-0000-4000-8000-000000000004";
const otherCommunity = "00000000-0000-4000-8000-000000000005";

async function fixture(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema public, auth to anon, authenticated;
    create table auth.users(id uuid primary key);
    create table public.communities(id uuid primary key);
    insert into auth.users values ('${alice}'), ('${bob}'), ('${carol}');
    insert into public.communities values ('${community}'), ('${otherCommunity}');
  `);
  const migrate = async (name) => {
    await db.exec("reset role");
    await db.exec(
      await readFile(
        new URL(`../migrations/${name}`, import.meta.url),
        "utf8"
      )
    );
  };
  await migrate("202610280008_community_memberships.sql");
  await db.exec(`
    insert into public.community_memberships(user_id, community_id, created_at)
      values ('${alice}', '${community}', '2026-12-01T10:00:00Z'),
             ('${bob}', '${community}', '2026-12-01T11:00:00Z');
    -- Supabase may grant all table privileges by default. Test that row-level
    -- policies still deny unauthorized writes even with those broad grants.
    grant all on public.community_memberships to anon, authenticated;
  `);
  const as = async (id = "", role = "authenticated") => {
    await db.exec(`reset role; set role ${role}`);
    await db.query(
      "select set_config('request.jwt.claim.sub', $1, false)",
      [id]
    );
  };
  const members = async () =>
    (
      await db.query(
        "select user_id from public.community_memberships where community_id = $1 order by user_id",
        [community]
      )
    ).rows.map((row) => row.user_id);
  const upgrade = () =>
    migrate("202612060001_public_community_memberships.sql");
  return { db, as, members, upgrade };
}

test("the upgrade fixes full member lists and counts for members, nonmembers, and guests", async (t) => {
  const f = await fixture(t);
  await f.as(alice);
  assert.deepEqual(await f.members(), [alice]);
  await f.as("", "anon");
  assert.deepEqual(await f.members(), []);

  await f.upgrade();
  for (const [id, role] of [
    [alice, "authenticated"],
    [carol, "authenticated"],
    ["", "anon"]
  ]) {
    await f.as(id, role);
    assert.deepEqual(await f.members(), [alice, bob]);
    assert.equal(
      (
        await f.db.query(
          "select count(*)::int as count from public.community_memberships where community_id = $1",
          [community]
        )
      ).rows[0].count,
      2
    );
  }
});

test("users can join and leave only for themselves after public reads are enabled", async (t) => {
  const f = await fixture(t);
  await f.upgrade();
  await f.as(carol);
  await assert.rejects(
    f.db.query(
      "insert into public.community_memberships(user_id,community_id) values ($1,$2)",
      [alice, otherCommunity]
    ),
    { code: "42501" }
  );
  assert.equal(
    (
      await f.db.query(
        "delete from public.community_memberships where user_id = $1 returning *",
        [alice]
      )
    ).rows.length,
    0
  );
  await f.db.query(
    "insert into public.community_memberships(user_id,community_id) values ($1,$2)",
    [carol, community]
  );
  assert.deepEqual(await f.members(), [alice, bob, carol]);
  assert.equal(
    (
      await f.db.query(
        "update public.community_memberships set community_id = $1 where user_id = $2 returning *",
        [otherCommunity, carol]
      )
    ).rows.length,
    0
  );
  assert.equal(
    (
      await f.db.query(
        "delete from public.community_memberships where user_id = $1 returning *",
        [carol]
      )
    ).rows.length,
    1
  );
  assert.deepEqual(await f.members(), [alice, bob]);
});

test("guests can read memberships but cannot insert, update, or delete them", async (t) => {
  const f = await fixture(t);
  await f.upgrade();
  await f.as("", "anon");
  await assert.rejects(
    f.db.query(
      "insert into public.community_memberships(user_id,community_id) values ($1,$2)",
      [carol, community]
    ),
    { code: "42501" }
  );
  assert.equal(
    (
      await f.db.query(
        "delete from public.community_memberships returning *"
      )
    ).rows.length,
    0
  );
  assert.equal(
    (
      await f.db.query(
        "update public.community_memberships set community_id = $1 returning *",
        [otherCommunity]
      )
    ).rows.length,
    0
  );
  assert.deepEqual(await f.members(), [alice, bob]);
});

test("rerunning the migration preserves memberships, timestamps, RLS, and write policies", async (t) => {
  const f = await fixture(t);
  const before = (
    await f.db.query(
      "select * from public.community_memberships order by user_id"
    )
  ).rows;
  await f.upgrade();
  await f.upgrade();
  const after = (
    await f.db.query(
      "select * from public.community_memberships order by user_id"
    )
  ).rows;
  assert.deepEqual(after, before);
  assert.equal(
    (
      await f.db.query(
        "select relrowsecurity from pg_class where oid = 'public.community_memberships'::regclass"
      )
    ).rows[0].relrowsecurity,
    true
  );
  const policies = (
    await f.db.query(
      "select policyname, cmd from pg_policies where schemaname = 'public' and tablename = 'community_memberships' order by cmd"
    )
  ).rows;
  assert.deepEqual(policies, [
    {
      policyname: "Users can leave communities",
      cmd: "DELETE"
    },
    { policyname: "Users can join communities", cmd: "INSERT" },
    {
      policyname: "Anyone can view community memberships",
      cmd: "SELECT"
    }
  ]);
});
