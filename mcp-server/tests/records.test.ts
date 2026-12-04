import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import type { Run } from "../src/documents.js";
import { createContact, createTracker, readContacts, readTrackers, updateContact, updateSettings, updateTracker } from "../src/records.js";

async function setup() {
  const db = new PGlite();
  await db.exec(`
    CREATE TABLE projects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, created_at timestamptz DEFAULT now());
    INSERT INTO projects (name) VALUES ('Kothanur');
    CREATE TABLE contacts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid, name text NOT NULL, company text, role text NOT NULL, phone text, alt_phone text, email text, notes text, tags text[] NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE project_trackers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid, tracker text NOT NULL, title text NOT NULL, data jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE settings (id int PRIMARY KEY, project_name text NOT NULL, budget_total numeric(14,2), budget_by_category jsonb NOT NULL DEFAULT '{}', google_refresh_token text, password_hash text);
    INSERT INTO settings VALUES (1, 'My Construction', 12000000, '{"foundation": 1000000}', 'secret-token', 'secret-hash');
  `);
  const run: Run = async (text, values) => ({ rows: (await db.query(text, values)).rows as never[] });
  return { db, run };
}

test("contacts can be created, found and updated", async () => {
  const { db, run } = await setup();
  try {
    const ravi = await createContact({ name: "Ravi", role: "vendor", company: "Durga Steel", phone: "98450", tags: ["steel"] }, run);
    assert.equal(ravi.company, "Durga Steel");
    assert.equal((await readContacts({ query: "steel", limit: 10 }, run)).length, 1);
    const updated = await updateContact(ravi.id, { phone: "99000", altPhone: "88000" }, run);
    assert.equal(updated.phone, "99000");
    assert.equal(updated.altPhone, "88000");
    assert.equal(updated.name, "Ravi");
    await assert.rejects(updateContact(ravi.id, {}, run), /at least one field/);
    await assert.rejects(updateContact("00000000-0000-4000-8000-0000000000ff", { phone: "1" }, run), /not found/);
  } finally { await db.close(); }
});

test("tracker updates merge data instead of replacing it", async () => {
  const { db, run } = await setup();
  try {
    const entry = await createTracker({ tracker: "quotations", title: "Steel · Ravi", data: { vendor: "Ravi", finalQuotation: 4250, status: "Pending" } }, run);
    const after = await updateTracker({ id: entry.id, data: { status: "Selected" } }, run);
    assert.deepEqual(after.data, { vendor: "Ravi", finalQuotation: 4250, status: "Selected" });
    assert.equal((await readTrackers({ tracker: "quotations", query: "ravi", limit: 10 }, run)).length, 1);
    assert.equal((await readTrackers({ tracker: "savings", limit: 10 }, run)).length, 0);
  } finally { await db.close(); }
});

test("settings update merges category budgets and never exposes secrets", async () => {
  const { db, run } = await setup();
  try {
    const next = await updateSettings({ budgetByCategory: { plumbing: 500000 } }, run);
    assert.deepEqual(next.budgetByCategory, { foundation: 1000000, plumbing: 500000 });
    assert.equal(next.budgetTotal, 12000000);
    assert.ok(!("googleRefreshToken" in next) && !("passwordHash" in next));
    const cleared = await updateSettings({ budgetTotal: null }, run);
    assert.equal(cleared.budgetTotal, null);
    const renamed = await updateSettings({ projectName: "Kothanur G+3" }, run);
    assert.equal(renamed.projectName, "Kothanur G+3");
    assert.equal(renamed.budgetTotal, null);
  } finally { await db.close(); }
});
