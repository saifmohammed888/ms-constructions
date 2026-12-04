import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { ALLOWED_MIME_TYPES, DOCUMENT_CATEGORIES, MAX_FILE_BYTES, saveFile, validateAttachment } from "./files.js";

type Category = (typeof DOCUMENT_CATEGORIES)[number];
type AllowedMime = (typeof ALLOWED_MIME_TYPES)[number];
export type UploadGrant = { category: Category; tags: string[]; expenseId?: string; workLogId?: string; expiresAt: number };

const EXTENSION_MIME: Record<string, AllowedMime> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  heic: "image/heic", heif: "image/heif", avif: "image/avif", pdf: "application/pdf",
};

// A separate key from the API key itself, so a leaked upload link reveals nothing about it.
function signingKey() {
  const secret = process.env.MCP_API_KEY;
  if (!secret) throw new Error("MCP_API_KEY is required");
  return crypto.createHmac("sha256", secret).update("upload-link-v1").digest();
}

function sign(body: string) {
  return crypto.createHmac("sha256", signingKey()).update(body).digest("base64url");
}

export function publicBaseUrl() {
  const base = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/$/, "");
  if (!base) throw new Error("Set PUBLIC_URL (or deploy on Render) so upload links can be created");
  return base;
}

/** A signed link that lets one phone upload files for a limited time, without the API key. */
export async function createUploadLink(input: { category: Category; tags: string[]; expenseId?: string; workLogId?: string; minutes: number }) {
  await validateAttachment(input.expenseId, input.workLogId);
  const grant: UploadGrant = { category: input.category, tags: input.tags, expenseId: input.expenseId, workLogId: input.workLogId, expiresAt: Date.now() + input.minutes * 60_000 };
  const body = Buffer.from(JSON.stringify(grant)).toString("base64url");
  const token = `${body}.${sign(body)}`;
  return {
    url: `${publicBaseUrl()}/upload/${token}`,
    expiresAt: new Date(grant.expiresAt).toISOString(),
    category: grant.category,
    attachTo: grant.expenseId ? { type: "expense", id: grant.expenseId } : grant.workLogId ? { type: "workLog", id: grant.workLogId } : null,
    note: "Open the link on the phone, choose photos or PDFs, and they go to Google Drive and the app's Documents. The link stops working when it expires.",
  };
}

export function readUploadToken(token: string): UploadGrant | null {
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  const expected = Buffer.from(sign(body));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
  try {
    const grant = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as UploadGrant;
    if (typeof grant.expiresAt !== "number" || grant.expiresAt < Date.now()) return null;
    if (!(DOCUMENT_CATEGORIES as readonly string[]).includes(grant.category)) return null;
    return grant;
  } catch {
    return null;
  }
}

function mimeOf(file: File): AllowedMime | null {
  const declared = (file.type || "").toLowerCase();
  if ((ALLOWED_MIME_TYPES as readonly string[]).includes(declared)) return declared as AllowedMime;
  const ext = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase() ?? "";
  return EXTENSION_MIME[ext] ?? null;
}

function send(res: ServerResponse, status: number, type: string, body: string) {
  res.writeHead(status, {
    "content-type": type,
    "cache-control": "no-store",
    "x-robots-tag": "noindex",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'self'",
  });
  res.end(body);
}

function page(grant: UploadGrant) {
  const target = grant.expenseId ? "and attach them to the chosen expense" : grant.workLogId ? "and attach them to the chosen work log" : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Upload to MS Constructions</title>
<style>body{font:16px system-ui,sans-serif;margin:0;background:#f6f4ef;color:#222}main{max-width:480px;margin:0 auto;padding:24px 16px}h1{font-size:22px;margin:0 0 8px}p{color:#555}label.pick{display:block;margin:20px 0;padding:28px 16px;border:2px dashed #b9a98a;border-radius:16px;text-align:center;background:#fff;font-weight:600}input{display:none}ul{list-style:none;padding:0}li{background:#fff;border-radius:12px;padding:10px 12px;margin:6px 0;display:flex;justify-content:space-between;gap:8px}.ok{color:#1d7a3a}.err{color:#b42318}.wait{color:#777}</style></head>
<body><main><h1>Upload files</h1><p>Photos and PDFs up to 10 MB each. They are saved to Google Drive (${grant.category}) ${target}.</p>
<label class="pick">Choose photos or PDFs<input id="f" type="file" accept="image/*,application/pdf" multiple></label><ul id="list"></ul>
<script>
const list=document.getElementById("list");
document.getElementById("f").addEventListener("change",async(e)=>{
  for(const file of e.target.files){
    const li=document.createElement("li");li.innerHTML='<span></span><span class="wait">Uploading…</span>';li.firstChild.textContent=file.name;list.appendChild(li);
    const fd=new FormData();fd.append("file",file);
    try{const r=await fetch(location.pathname,{method:"POST",body:fd});const d=await r.json();li.lastChild.className=r.ok?"ok":"err";li.lastChild.textContent=r.ok?"Saved":(d.error||"Failed");}
    catch{li.lastChild.className="err";li.lastChild.textContent="No connection";}
  }
  e.target.value="";
});
</script></main></body></html>`;
}

/** Handles GET (the page) and POST (one file) for /upload/<token>. */
export async function handleUploadRequest(req: IncomingMessage, res: ServerResponse, token: string, toWebRequest: (req: IncomingMessage) => Promise<Request>) {
  const grant = readUploadToken(token);
  if (!grant) return send(res, 410, "text/html; charset=utf-8", "<!doctype html><meta name=viewport content='width=device-width'><p style='font:16px system-ui;padding:24px'>This upload link has expired or is not valid. Ask for a new one.</p>");
  if (req.method === "GET") return send(res, 200, "text/html; charset=utf-8", page(grant));
  if (req.method !== "POST") return send(res, 405, "application/json", JSON.stringify({ error: "Method not allowed" }));

  let form: FormData;
  try {
    form = await (await toWebRequest(req)).formData();
  } catch {
    return send(res, 400, "application/json", JSON.stringify({ error: "Could not read the upload" }));
  }
  const file = form.get("file");
  if (!(file instanceof File)) return send(res, 400, "application/json", JSON.stringify({ error: "Choose a file" }));
  if (!file.size || file.size > MAX_FILE_BYTES) return send(res, 413, "application/json", JSON.stringify({ error: "File must be under 10 MB" }));
  const mimeType = mimeOf(file);
  if (!mimeType) return send(res, 415, "application/json", JSON.stringify({ error: "Use a photo or PDF" }));
  try {
    const saved = await saveFile(Buffer.from(await file.arrayBuffer()), {
      name: file.name || `upload-${Date.now()}`,
      mimeType,
      category: grant.category,
      tags: grant.tags,
      expenseId: grant.expenseId,
      workLogId: grant.workLogId,
    });
    return send(res, 200, "application/json", JSON.stringify({ id: saved.id, name: saved.name }));
  } catch (error) {
    console.error("Link upload failed", error instanceof Error ? error.message : error);
    return send(res, 502, "application/json", JSON.stringify({ error: "Could not save to Drive. Try again." }));
  }
}
