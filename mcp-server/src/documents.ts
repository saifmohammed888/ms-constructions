import { query } from "./db.js";

/** Runs one parameterised statement. Tests pass an in-memory database here. */
export type Run = (text: string, values?: unknown[]) => Promise<{ rows: any[] }>;
const defaultRun: Run = (text, values) => query(text, values);

/** Link counts per document: expenses (attachment or primary receipt) and work logs. */
const LINK_COUNT = `(SELECT count(*)::int FROM (
  SELECT ed.expense_id AS ref FROM expense_documents ed WHERE ed.document_id = d.id
  UNION SELECT e.id FROM expenses e WHERE e.receipt_doc_id = d.id
  UNION ALL SELECT sd.site_update_id FROM site_update_documents sd WHERE sd.document_id = d.id) links)`;

const DOC_COLUMNS = `d.id, d.name, d.category, d.tags, d.mime_type AS "mimeType", d.size_bytes::float8 AS "sizeBytes",
  d.web_view_link AS "webViewLink", d.uploaded_at AS "uploadedAt",
  ((d.uploaded_at AT TIME ZONE 'Asia/Kolkata')::date)::text AS "uploadedOn", ${LINK_COUNT} AS "linkCount"`;

export type SearchInput = { query?: string; category?: string; from?: string; to?: string; unlinkedOnly?: boolean; limit: number };

export async function searchDocuments(input: SearchInput, run: Run = defaultRun) {
  const where: string[] = [];
  const values: unknown[] = [];
  if (input.query) {
    values.push(`%${input.query}%`);
    where.push(`(d.name ILIKE $${values.length} OR array_to_string(d.tags, ' ') ILIKE $${values.length})`);
  }
  if (input.category) { values.push(input.category); where.push(`d.category = $${values.length}`); }
  if (input.from) { values.push(input.from); where.push(`(d.uploaded_at AT TIME ZONE 'Asia/Kolkata')::date >= $${values.length}::date`); }
  if (input.to) { values.push(input.to); where.push(`(d.uploaded_at AT TIME ZONE 'Asia/Kolkata')::date <= $${values.length}::date`); }
  if (input.unlinkedOnly) where.push(`${LINK_COUNT} = 0`);
  values.push(input.limit);
  const { rows } = await run(
    `SELECT ${DOC_COLUMNS} FROM documents d ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY d.uploaded_at DESC LIMIT $${values.length}`,
    values,
  );
  return rows;
}

export type LinkInput = { action: "link" | "unlink"; documentIds: string[]; expenseId?: string; workLogId?: string };

/** Same rules as the web app: link existing files, never copy them; unlinking keeps the file. */
export async function linkDocuments(input: LinkInput, run: Run = defaultRun) {
  if (Boolean(input.expenseId) === Boolean(input.workLogId)) throw new Error("Give exactly one of expenseId or workLogId");
  const ids = [...new Set(input.documentIds)];
  const found = await run("SELECT id FROM documents WHERE id = ANY($1::uuid[])", [ids]);
  if (found.rows.length !== ids.length) throw new Error("Some document ids do not exist");
  if (input.expenseId) {
    if (!(await run("SELECT 1 FROM expenses WHERE id=$1", [input.expenseId])).rows[0]) throw new Error("Expense not found");
    if (input.action === "link") {
      await run("INSERT INTO expense_documents (expense_id, document_id) SELECT $1::uuid, unnest($2::uuid[]) ON CONFLICT DO NOTHING", [input.expenseId, ids]);
      await run("UPDATE expenses SET receipt_doc_id = COALESCE(receipt_doc_id, $2::uuid) WHERE id = $1::uuid", [input.expenseId, ids[0]]);
    } else {
      await run("DELETE FROM expense_documents WHERE expense_id = $1 AND document_id = ANY($2::uuid[])", [input.expenseId, ids]);
      await run("UPDATE expenses SET receipt_doc_id = NULL WHERE id = $1 AND receipt_doc_id = ANY($2::uuid[])", [input.expenseId, ids]);
    }
    return { action: input.action, count: ids.length, target: { type: "expense", id: input.expenseId } };
  }
  if (!(await run("SELECT 1 FROM site_updates WHERE id=$1", [input.workLogId])).rows[0]) throw new Error("Work log not found");
  if (input.action === "link") {
    await run("INSERT INTO site_update_documents (site_update_id, document_id) SELECT $1::uuid, unnest($2::uuid[]) ON CONFLICT DO NOTHING", [input.workLogId, ids]);
  } else {
    await run("DELETE FROM site_update_documents WHERE site_update_id = $1 AND document_id = ANY($2::uuid[])", [input.workLogId, ids]);
  }
  return { action: input.action, count: ids.length, target: { type: "workLog", id: input.workLogId } };
}

type Candidate = { id: string; name: string; category: string; uploadedOn: string; linkCount: number; mimeType: string | null };

function dayDiff(a: string, b: string) {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}

/** The date a library file name starts with, e.g. 2026-11-14_1542_Sump.jpg. */
function nameDate(name: string) {
  return /^(\d{4}-\d{2}-\d{2})[_ -]/.exec(name)?.[1] ?? null;
}

const STOP_WORDS = new Set(["the", "and", "for", "from", "with", "paid", "via", "upi", "cash", "bags", "load", "total"]);
function keywords(text: string | null | undefined) {
  return [...new Set((text ?? "").toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && !STOP_WORDS.has(w)))];
}

/**
 * Ranks files that probably belong to a work log or an expense, using the date in
 * the file name, the upload day, the category and words from notes. Suggests only;
 * nothing is linked until document_link is called.
 */
export async function suggestDocuments(input: { workLogId?: string; expenseId?: string; limit: number }, run: Run = defaultRun) {
  if (Boolean(input.expenseId) === Boolean(input.workLogId)) throw new Error("Give exactly one of expenseId or workLogId");
  if (input.workLogId) {
    const log = (await run(
      "SELECT date::text AS date, concat_ws(' ', work_completed, work_in_progress, materials_received, notes) AS text FROM site_updates WHERE id=$1", [input.workLogId])).rows[0];
    if (!log) throw new Error("Work log not found");
    const { rows } = await run(
      `SELECT ${DOC_COLUMNS} FROM documents d
       WHERE NOT EXISTS (SELECT 1 FROM site_update_documents sd WHERE sd.document_id = d.id AND sd.site_update_id = $1)
         AND (d.name LIKE $2 || '%' OR (d.uploaded_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date - 1 AND $2::date + 1)`,
      [input.workLogId, log.date]);
    const words = keywords(log.text);
    return rank(rows, (doc) => {
      const reasons: string[] = [];
      let score = 0;
      if (nameDate(doc.name) === log.date) { score += 4; reasons.push("file name has the log date"); }
      const diff = Math.abs(dayDiff(doc.uploadedOn, log.date));
      if (diff === 0) { score += 3; reasons.push("uploaded that day"); } else if (diff === 1) { score += 1; reasons.push("uploaded a day apart"); }
      if (doc.category === "photos") { score += 1; reasons.push("site photo"); }
      const hit = words.find((w) => doc.name.toLowerCase().includes(w));
      if (hit) { score += 1; reasons.push(`name mentions "${hit}"`); }
      return { score, reasons };
    }, { type: "workLog", id: input.workLogId, date: log.date }, input.limit);
  }

  const expense = (await run(
    "SELECT date::text AS date, category, notes, amount::text AS amount FROM expenses WHERE id=$1", [input.expenseId])).rows[0];
  if (!expense) throw new Error("Expense not found");
  const { rows } = await run(
    `SELECT ${DOC_COLUMNS} FROM documents d
     WHERE NOT EXISTS (SELECT 1 FROM expense_documents ed WHERE ed.document_id = d.id AND ed.expense_id = $1)
       AND NOT EXISTS (SELECT 1 FROM expenses e WHERE e.id = $1 AND e.receipt_doc_id = d.id)
       AND d.category IN ('receipts', 'statements', 'bank', 'photos', 'misc')
       AND (d.name LIKE $2 || '%' OR (d.uploaded_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date - 3 AND $2::date + 7)`,
    [input.expenseId, expense.date]);
  const words = keywords(`${expense.category} ${expense.notes ?? ""}`);
  return rank(rows, (doc) => {
    const reasons: string[] = [];
    let score = 0;
    // For money, what the file is matters more than its date: a site photo from that day is not the bill.
    if (nameDate(doc.name) === expense.date) { score += 2; reasons.push("file name has the expense date"); }
    const diff = dayDiff(doc.uploadedOn, expense.date);
    if (diff === 0) { score += 3; reasons.push("uploaded that day"); } else if (diff >= -1 && diff <= 2) { score += 2; reasons.push("uploaded within two days"); }
    if (doc.category === "receipts") { score += 3; reasons.push("receipt"); } else if (doc.category === "statements") { score += 2; reasons.push("statement"); }
    if (doc.linkCount === 0) { score += 1; reasons.push("not linked anywhere yet"); }
    const hit = words.find((w) => doc.name.toLowerCase().includes(w));
    if (hit) { score += 3; reasons.push(`name mentions "${hit}"`); }
    return { score, reasons };
  }, { type: "expense", id: input.expenseId, date: expense.date, category: expense.category, amount: Number(expense.amount) }, input.limit);
}

function rank(rows: Candidate[], score: (doc: Candidate) => { score: number; reasons: string[] }, target: Record<string, unknown>, limit: number) {
  const suggestions = rows
    .map((doc) => ({ ...doc, ...score(doc) }))
    .filter((doc) => doc.score >= 3)
    .sort((a, b) => b.score - a.score || b.uploadedOn.localeCompare(a.uploadedOn))
    .slice(0, limit)
    .map((doc) => ({ ...doc, confidence: doc.score >= 7 ? "high" : doc.score >= 5 ? "medium" : "low" }));
  return { target, suggestions, note: "Suggestions only. Confirm with the owner, then call document_link with the chosen ids." };
}
