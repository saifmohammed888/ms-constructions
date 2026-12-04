import { query } from "./db.js";
import type { Run } from "./documents.js";

const defaultRun: Run = (text, values) => query(text, values);

/** Builds "a=$1, b=$2" for the supplied fields only, mapping camelCase to columns. */
function setClause(patch: Record<string, unknown>, columns: Record<string, string>, values: unknown[]) {
  const sets: string[] = [];
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined || !(key in columns)) continue;
    values.push(value);
    sets.push(`${columns[key]} = $${values.length}`);
  }
  if (!sets.length) throw new Error("Provide at least one field to update");
  return sets;
}

const CONTACT_COLUMNS = { name: "name", company: "company", role: "role", phone: "phone", altPhone: "alt_phone", email: "email", notes: "notes", tags: "tags" };
const CONTACT_SELECT = `id, name, company, role, phone, alt_phone AS "altPhone", email, notes, tags, updated_at AS "updatedAt"`;

export async function readContacts(input: { id?: string; role?: string; query?: string; limit: number }, run: Run = defaultRun) {
  const values: unknown[] = [];
  const where: string[] = [];
  if (input.id) { values.push(input.id); where.push(`id = $${values.length}`); }
  if (input.role) { values.push(input.role); where.push(`role = $${values.length}`); }
  if (input.query) { values.push(`%${input.query}%`); where.push(`(name ILIKE $${values.length} OR company ILIKE $${values.length} OR phone ILIKE $${values.length} OR array_to_string(tags, ' ') ILIKE $${values.length})`); }
  values.push(input.limit);
  return (await run(`SELECT ${CONTACT_SELECT} FROM contacts ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY name LIMIT $${values.length}`, values)).rows;
}

export async function createContact(input: Record<string, unknown> & { name: string; role: string }, run: Run = defaultRun) {
  const project = (await run("SELECT id FROM projects ORDER BY created_at LIMIT 1")).rows[0];
  const { rows } = await run(
    `INSERT INTO contacts (project_id, name, company, role, phone, alt_phone, email, notes, tags) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING ${CONTACT_SELECT}`,
    [project?.id ?? null, input.name, input.company ?? null, input.role, input.phone ?? null, input.altPhone ?? null, input.email ?? null, input.notes ?? null, input.tags ?? []]);
  return rows[0];
}

export async function updateContact(id: string, patch: Record<string, unknown>, run: Run = defaultRun) {
  const values: unknown[] = [];
  const sets = setClause(patch, CONTACT_COLUMNS, values);
  values.push(id);
  const { rows } = await run(`UPDATE contacts SET ${sets.join(", ")}, updated_at = now() WHERE id = $${values.length} RETURNING ${CONTACT_SELECT}`, values);
  if (!rows[0]) throw new Error("Contact not found");
  return rows[0];
}

const TRACKER_SELECT = `id, tracker, title, data, created_at AS "createdAt", updated_at AS "updatedAt"`;

export async function readTrackers(input: { tracker: string; query?: string; limit: number }, run: Run = defaultRun) {
  const values: unknown[] = [input.tracker];
  let filter = "";
  if (input.query) { values.push(`%${input.query}%`); filter = ` AND (title ILIKE $2 OR data::text ILIKE $2)`; }
  values.push(input.limit);
  return (await run(`SELECT ${TRACKER_SELECT} FROM project_trackers WHERE tracker = $1${filter} ORDER BY created_at DESC LIMIT $${values.length}`, values)).rows;
}

export async function createTracker(input: { tracker: string; title: string; data: Record<string, unknown> }, run: Run = defaultRun) {
  const project = (await run("SELECT id FROM projects ORDER BY created_at LIMIT 1")).rows[0];
  const { rows } = await run(`INSERT INTO project_trackers (project_id, tracker, title, data) VALUES ($1,$2,$3,$4) RETURNING ${TRACKER_SELECT}`,
    [project?.id ?? null, input.tracker, input.title, JSON.stringify(input.data)]);
  return rows[0];
}

/** Fields in `data` are merged into the entry; fields not mentioned are kept. */
export async function updateTracker(input: { id: string; title?: string; data?: Record<string, unknown> }, run: Run = defaultRun) {
  if (input.title === undefined && input.data === undefined) throw new Error("Provide a title or data to update");
  const { rows } = await run(
    `UPDATE project_trackers SET title = COALESCE($2, title), data = data || COALESCE($3::jsonb, '{}'::jsonb), updated_at = now() WHERE id = $1 RETURNING ${TRACKER_SELECT}`,
    [input.id, input.title ?? null, input.data ? JSON.stringify(input.data) : null]);
  if (!rows[0]) throw new Error("Tracker entry not found");
  return rows[0];
}

/** Project name and budgets only. Google tokens and the password are never readable or writable here. */
export async function updateSettings(input: { projectName?: string; budgetTotal?: number | null; budgetByCategory?: Record<string, number> }, run: Run = defaultRun) {
  if (input.projectName === undefined && input.budgetTotal === undefined && input.budgetByCategory === undefined) throw new Error("Provide something to update");
  const { rows } = await run(
    `UPDATE settings SET
       project_name = COALESCE($1, project_name),
       budget_total = CASE WHEN $2::boolean THEN $3::numeric ELSE budget_total END,
       budget_by_category = budget_by_category || COALESCE($4::jsonb, '{}'::jsonb)
     WHERE id = 1
     RETURNING project_name AS "projectName", budget_total::float8 AS "budgetTotal", budget_by_category AS "budgetByCategory"`,
    [input.projectName ?? null, input.budgetTotal !== undefined, input.budgetTotal ?? null, input.budgetByCategory ? JSON.stringify(input.budgetByCategory) : null]);
  return rows[0];
}
