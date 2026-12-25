import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("diary access, immutable originals, revision history, scan ordering and throttling", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/202612250001_diary.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const {
      rows: [page],
    } = await db.query(
      `insert into diary_pages(page_number,title,transcript) values(1,'First page','Original handwriting [unclear]') returning *`,
    );
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/202612250002_page_labels.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.query(
      `update diary_pages set transcript='Corrected handwriting',needs_review=false,page_label='3a',source_filename='IMG_1343.HEIC' where id=$1`,
      [page.id],
    );
    const original = await db.query(
      "select transcript from diary_originals where page_id=$1",
      [page.id],
    );
    assert.equal(original.rows[0].transcript, "Original handwriting [unclear]");
    const history = await db.query(
      "select transcript,revision from diary_revisions order by revision",
    );
    assert.deepEqual(history.rows, [
      { transcript: "Original handwriting [unclear]", revision: 1 },
      { transcript: "Corrected handwriting", revision: 2 },
    ]);
    await assert.rejects(
      db.query(`update diary_originals set transcript='Overwritten'`),
      /append-only/,
    );
    await assert.rejects(
      db.query(`delete from diary_revisions`),
      /append-only/,
    );
    const stale = await db.query(
      `update diary_pages set transcript='stale change' where id=$1 and revision=1 returning id`,
      [page.id],
    );
    assert.equal(
      stale.rows.length,
      0,
      "stale edits must not replace a newer edit",
    );
    await db.query(
      `insert into diary_photos(page_id,storage_path,is_scan,ready) values($1,'scan.jpg',true,true),($1,'photo.jpg',false,true),($1,'pending.jpg',false,false)`,
      [page.id],
    );
    await assert.rejects(
      db.query(
        `insert into diary_photos(page_id,storage_path,is_scan) values($1,'replacement.jpg',true)`,
        [page.id],
      ),
      /diary_one_scan_per_page/,
    );
    await db.exec("set role anon");
    assert.equal((await db.query("select * from diary_pages")).rows.length, 1);
    assert.equal(
      (await db.query("select * from diary_photos")).rows.length,
      2,
      "pending images must not be listed",
    );
    await assert.rejects(
      db.query("select * from diary_originals"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select * from diary_revisions"),
      /permission denied/,
    );
    await assert.rejects(
      db.query(`update diary_pages set transcript='anonymous change'`),
      /permission denied/,
    );
    await assert.rejects(
      db.query(
        `insert into diary_photos(page_id,storage_path) values($1,'anonymous.jpg')`,
        [page.id],
      ),
      /permission denied/,
    );
    await assert.rejects(
      db.query(`select diary_allow_attempt('attacker')`),
      /permission denied/,
    );
    await db.exec("reset role");
    for (let i = 1; i <= 61; i++)
      assert.equal(
        (await db.query(`select diary_allow_attempt('test') as allowed`))
          .rows[0].allowed,
        i <= 60,
      );
    await db.exec(
      `update diary_access_attempts set window_start=now()-interval '11 minutes'`,
    );
    assert.equal(
      (await db.query(`select diary_allow_attempt('test') as allowed`)).rows[0]
        .allowed,
      true,
    );
  } finally {
    await db.close();
  }
});
