import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

async function fixture(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create table public.hobby_categories (id text primary key, name text not null unique);
    create table public.user_hobbies (
      user_id text not null,
      hobby text references public.hobby_categories(id),
      experience_level text not null,
      unique (user_id, hobby)
    );
    create table public.projects (hobby text references public.hobby_categories(id));
    create table public.sidequests (hobby text references public.hobby_categories(id));
    create table public.communities (hobby text references public.hobby_categories(id));
  `);
  const migration = await readFile(
    new URL(
      "../migrations/202612080001_merge_hikinh_hobby.sql",
      import.meta.url
    ),
    "utf8"
  );
  return { db, migrate: () => db.exec(migration) };
}

test("merges the misspelling into Hiking without replacing existing preferences", async (t) => {
  const { db, migrate } = await fixture(t);
  await db.exec(`
    insert into public.hobby_categories values
      ('hiking', 'Hiking'), ('hikinh', 'hikinh'), ('cooking', 'Cooking');
    insert into public.user_hobbies values
      ('alice', 'hiking', 'Advanced'), ('alice', 'hikinh', 'Beginner'),
      ('bob', 'hikinh', 'Intermediate'), ('bob', 'cooking', 'Expert');
    insert into public.projects values ('hikinh'), ('cooking');
    insert into public.sidequests values ('hikinh');
    insert into public.communities values ('hikinh');
  `);
  await migrate();
  await migrate();
  assert.deepEqual(
    (
      await db.query(
        "select id from public.hobby_categories order by id"
      )
    ).rows,
    [{ id: "cooking" }, { id: "hiking" }]
  );
  assert.deepEqual(
    (
      await db.query(
        "select user_id, hobby, experience_level from public.user_hobbies order by user_id, hobby"
      )
    ).rows,
    [
      {
        user_id: "alice",
        hobby: "hiking",
        experience_level: "Advanced"
      },
      {
        user_id: "bob",
        hobby: "cooking",
        experience_level: "Expert"
      },
      {
        user_id: "bob",
        hobby: "hiking",
        experience_level: "Intermediate"
      }
    ]
  );
  for (const table of [
    "projects",
    "sidequests",
    "communities"
  ]) {
    assert.equal(
      (
        await db.query(
          `select count(*)::int as count from public.${table} where hobby = 'hikinh'`
        )
      ).rows[0].count,
      0
    );
    assert.equal(
      (
        await db.query(
          `select count(*)::int as count from public.${table} where hobby = 'hiking'`
        )
      ).rows[0].count,
      1
    );
  }
});

test("does not remove the misspelling if Hiking is missing", async (t) => {
  const { db, migrate } = await fixture(t);
  await db.exec(
    "insert into public.hobby_categories values ('hikinh', 'hikinh')"
  );
  await assert.rejects(
    migrate(),
    /Hiking category is missing or invalid/
  );
  await db.exec("rollback");
  assert.deepEqual(
    (await db.query("select id from public.hobby_categories"))
      .rows,
    [{ id: "hikinh" }]
  );
});
