import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("members can view connections but only change their own follows", async () => {
  const db = new PGlite();
  const alice = "00000000-0000-4000-8000-000000000001";
  const bob = "00000000-0000-4000-8000-000000000002";
  const carol = "00000000-0000-4000-8000-000000000003";
  try {
    await db.exec(`
      create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema public, auth to anon, authenticated;
      create table auth.users(id uuid primary key);
      insert into auth.users values ('${alice}'), ('${bob}'), ('${carol}');
    `);
    for (const migration of [
      "202610280004_user_follows.sql",
      "202612010001_visible_follow_connections.sql"
    ]) {
      await db.exec(await readFile(new URL(`../migrations/${migration}`, import.meta.url), "utf8"));
    }
    const as = async (id, role = "authenticated") => {
      await db.exec(`reset role; set role ${role}`);
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    };
    await as(alice);
    await db.query("insert into user_follows(follower_id, followed_id) values ($1, $2)", [alice, bob]);
    await as(bob);
    await db.query("insert into user_follows(follower_id, followed_id) values ($1, $2)", [bob, carol]);
    await as(carol);
    assert.equal((await db.query("select * from user_follows where followed_id=$1", [bob])).rows[0].follower_id, alice);
    assert.equal((await db.query("select * from user_follows where follower_id=$1", [bob])).rows[0].followed_id, carol);
    assert.equal((await db.query("select * from get_profile_follow_connections($1, 'followers', 0)", [bob])).rows[0].connection_id, alice);
    assert.equal((await db.query("select * from get_profile_follow_connections($1, 'following', 0)", [bob])).rows[0].connection_id, carol);
    assert.equal((await db.query("select * from get_profile_follow_connections($1, 'followers', 1)", [bob])).rows.length, 0);
    await assert.rejects(db.query("select * from get_profile_follow_connections($1, 'invalid', 0)", [bob]));
    await assert.rejects(db.query("select * from get_profile_follow_connections($1, 'followers', -1)", [bob]));
    assert.equal((await db.query("delete from user_follows where follower_id=$1 returning *", [alice])).rows.length, 0);
    await assert.rejects(db.query("insert into user_follows(follower_id, followed_id) values ($1, $2)", [alice, carol]));
    await db.exec(`
      reset role;
      insert into auth.users
        select ('00000000-0000-4000-8001-' || lpad(n::text, 12, '0'))::uuid
        from generate_series(1, 52) as n;
      insert into user_follows(follower_id, followed_id)
        select id, '${bob}' from auth.users
        where id::text like '00000000-0000-4000-8001-%';
    `);
    await as(carol);
    const firstPage = (await db.query("select * from get_profile_follow_connections($1, 'followers', 0)", [bob])).rows;
    const nextPage = (await db.query("select * from get_profile_follow_connections($1, 'followers', 50)", [bob])).rows;
    assert.equal(firstPage.length, 51);
    assert.equal(nextPage.length, 3);
    assert.equal(new Set([...firstPage.slice(0, 50), ...nextPage].map((row) => row.connection_id)).size, 53);
    await as("", "anon");
    await assert.rejects(db.query("select * from user_follows"));
    await assert.rejects(db.query("select * from get_profile_follow_connections($1, 'followers', 0)", [bob]));
  } finally {
    await db.close();
  }
});
