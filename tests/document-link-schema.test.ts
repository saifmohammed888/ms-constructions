import { test } from "node:test";
import assert from "node:assert/strict";
import { documentLinkSchema } from "../src/lib/zod-schemas";

const fileId = "00000000-0000-4000-8000-000000000001";
const expenseId = "00000000-0000-4000-8000-0000000000e1";
const logId = "00000000-0000-4000-8000-0000000000a1";

test("a link targets exactly one expense or one work log", () => {
  assert.equal(documentLinkSchema.safeParse({ action: "link", documentIds: [fileId], expenseId }).success, true);
  assert.equal(documentLinkSchema.safeParse({ action: "unlink", documentIds: [fileId], workLogId: logId }).success, true);
  assert.equal(documentLinkSchema.safeParse({ action: "link", documentIds: [fileId] }).success, false);
  assert.equal(documentLinkSchema.safeParse({ action: "link", documentIds: [fileId], expenseId, workLogId: logId }).success, false);
  assert.equal(documentLinkSchema.safeParse({ action: "link", documentIds: [], expenseId }).success, false);
  assert.equal(documentLinkSchema.safeParse({ action: "delete", documentIds: [fileId], expenseId }).success, false);
});
