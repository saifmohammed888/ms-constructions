import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { linkDocuments, searchDocuments, suggestDocuments, type Run } from "../src/documents.js";

const LOG = "00000000-0000-4000-8000-0000000000a1";
const EXP = "00000000-0000-4000-8000-0000000000e1";
const SUMP = "00000000-0000-4000-8000-000000000001";
const BILL = "00000000-0000-4000-8000-000000000002";
const OLD = "00000000-0000-4000-8000-000000000003";

async function setup() {
  const db = new PGlite();
  await db.exec(`
    CREATE TABLE documents (id uuid PRIMARY KEY, name text NOT NULL, category text NOT NULL, tags text[] NOT NULL DEFAULT '{}', mime_type text, size_bytes bigint, web_view_link text, uploaded_at timestamptz NOT NULL);
    CREATE TABLE expenses (id uuid PRIMARY KEY, date date NOT NULL, category text NOT NULL, notes text, amount numeric(12,2) NOT NULL, receipt_doc_id uuid);
    CREATE TABLE expense_documents (expense_id uuid NOT NULL, document_id uuid NOT NULL, UNIQUE (expense_id, document_id));
    CREATE TABLE site_updates (id uuid PRIMARY KEY, date date NOT NULL, work_completed text NOT NULL, work_in_progress text, materials_received text, notes text);
    CREATE TABLE site_update_documents (site_update_id uuid NOT NULL, document_id uuid NOT NULL, UNIQUE (site_update_id, document_id));
    INSERT INTO documents VALUES
      ('${SUMP}', '2026-11-14_1542_Sump_Plaster.jpg', 'photos', '{sump}', 'image/jpeg', 1000, null, '2026-11-14T10:00:00Z'),
      ('${BILL}', 'Dhanuka chemical bill.jpg', 'receipts', '{}', 'image/jpeg', 900, null, '2026-11-14T12:00:00Z'),
      ('${OLD}', 'Old drawing.pdf', 'drawings', '{}', 'application/pdf', 5000, null, '2026-10-01T10:00:00Z');
    INSERT INTO site_updates VALUES ('${LOG}', '2026-11-14', 'Sump plastering done', null, null, null);
    INSERT INTO expenses VALUES ('${EXP}', '2026-11-14', 'foundation', 'Anti-termite chemical Dhanuka', 3000, null);
  `);
  const run: Run = async (text, values) => ({ rows: (await db.query(text, values)).rows as never[] });
  return { db, run };
}

test("search finds by text, category and unlinked state", async () => {
  const { db, run } = await setup();
  try {
    assert.deepEqual((await searchDocuments({ query: "sump", limit: 10 }, run)).map((d) => d.id), [SUMP]);
    assert.deepEqual((await searchDocuments({ category: "drawings", limit: 10 }, run)).map((d) => d.id), [OLD]);
    assert.equal((await searchDocuments({ from: "2026-11-14", to: "2026-11-14", limit: 10 }, run)).length, 2);
    await linkDocuments({ action: "link", documentIds: [SUMP], workLogId: LOG }, run);
    assert.deepEqual((await searchDocuments({ unlinkedOnly: true, limit: 10 }, run)).map((d) => d.id).sort(), [BILL, OLD].sort());
  } finally { await db.close(); }
});

test("linking is idempotent and unlinking clears the primary receipt", async () => {
  const { db, run } = await setup();
  try {
    await linkDocuments({ action: "link", documentIds: [BILL, SUMP], expenseId: EXP }, run);
    await linkDocuments({ action: "link", documentIds: [BILL], expenseId: EXP }, run);
    assert.equal((await db.query("SELECT * FROM expense_documents")).rows.length, 2);
    assert.equal((await db.query<{ r: string }>("SELECT receipt_doc_id AS r FROM expenses")).rows[0].r, BILL);
    await linkDocuments({ action: "unlink", documentIds: [BILL], expenseId: EXP }, run);
    assert.equal((await db.query("SELECT * FROM expense_documents")).rows.length, 1);
    assert.equal((await db.query<{ r: string | null }>("SELECT receipt_doc_id AS r FROM expenses")).rows[0].r, null);
    await assert.rejects(linkDocuments({ action: "link", documentIds: [BILL], expenseId: EXP, workLogId: LOG }, run), /exactly one/);
    await assert.rejects(linkDocuments({ action: "link", documentIds: ["00000000-0000-4000-8000-0000000000ff"], expenseId: EXP }, run), /do not exist/);
  } finally { await db.close(); }
});

test("suggestions rank the right files first and skip ones already linked", async () => {
  const { db, run } = await setup();
  try {
    const forLog = await suggestDocuments({ workLogId: LOG, limit: 5 }, run);
    assert.equal(forLog.suggestions[0].id, SUMP);
    assert.equal(forLog.suggestions[0].confidence, "high");
    assert.ok(!forLog.suggestions.some((d) => d.id === OLD));

    const forExpense = await suggestDocuments({ expenseId: EXP, limit: 5 }, run);
    assert.equal(forExpense.suggestions[0].id, BILL);
    assert.ok(forExpense.suggestions[0].reasons.some((r: string) => r.startsWith("name mentions")));

    await linkDocuments({ action: "link", documentIds: [BILL], expenseId: EXP }, run);
    const after = await suggestDocuments({ expenseId: EXP, limit: 5 }, run);
    assert.ok(!after.suggestions.some((d) => d.id === BILL));
  } finally { await db.close(); }
});
