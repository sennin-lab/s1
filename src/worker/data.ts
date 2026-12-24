/* ==========================================================
   Turso（libSQL）にユーザーごとのデータを保存する API。
   テーブルは次の3つ：
     users          … 仙人アカウントの sub と表示名
     items          … チャット・プロジェクト・ライブラリ・自動化（kind 列で区別、data は JSON）
     user_settings  … 表示設定と、暗号化した Groq APIキー
   ========================================================== */
import { createClient, type Client } from "@libsql/client/web";

/* 公開してよい値（URL）は直書き。認証トークンだけは wrangler secret で登録する。 */
export const TURSO_URL = "https://ai-yosidesu.aws-ap-northeast-1.turso.io";

export interface DataEnv {
  /** wrangler secret put TURSO_AUTH_TOKEN */
  TURSO_AUTH_TOKEN: string;
  /** Groq APIキーの暗号化に使う（wrangler secret put SESSION_SECRET と同じ値でよい） */
  SESSION_SECRET: string;
}

const KINDS = ["chats", "projects", "library", "automations"] as const;
type Kind = (typeof KINDS)[number];
const MAX_BODY = 2_000_000; // 2MB

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     sub TEXT PRIMARY KEY,
     name TEXT NOT NULL DEFAULT '',
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS items (
     sub TEXT NOT NULL,
     kind TEXT NOT NULL,
     id TEXT NOT NULL,
     data TEXT NOT NULL,
     updated_at INTEGER NOT NULL,
     PRIMARY KEY (sub, kind, id)
   )`,
  `CREATE TABLE IF NOT EXISTS user_settings (
     sub TEXT PRIMARY KEY,
     data TEXT NOT NULL DEFAULT '{}',
     groq_key_enc TEXT,
     updated_at INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS usage_daily (
     sub TEXT NOT NULL,
     day TEXT NOT NULL,
     count INTEGER NOT NULL DEFAULT 0,
     PRIMARY KEY (sub, day)
   )`,
  `CREATE TABLE IF NOT EXISTS user_secrets (
     sub TEXT PRIMARY KEY,
     github_enc TEXT,
     updated_at INTEGER NOT NULL
   )`,
];

let schemaReady: Promise<void> | null = null;

export function dbOf(env: DataEnv): Client {
  return createClient({ url: TURSO_URL, authToken: env.TURSO_AUTH_TOKEN });
}

/** 初回だけテーブルを作る（同じ起動の中では使い回す） */
function ensureSchema(db: Client): Promise<void> {
  if (!schemaReady) {
    schemaReady = db.batch(SCHEMA, "write").then(() => undefined);
    schemaReady.catch(() => (schemaReady = null));
  }
  return schemaReady;
}

export async function readyDb(env: DataEnv): Promise<Client> {
  const db = dbOf(env);
  await ensureSchema(db);
  return db;
}

/** ログイン時に、ユーザーの表示名を保存・更新する */
export async function upsertUser(env: DataEnv, sub: string, name: string): Promise<void> {
  const db = await readyDb(env);
  const now = Date.now();
  await db.execute({
    sql: `INSERT INTO users (sub, name, created_at, updated_at) VALUES (?, ?, ?, ?)
          ON CONFLICT(sub) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at`,
    args: [sub, name, now, now],
  });
}

/* ---------- Groq APIキーの暗号化 ---------- */

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64u(bytes: Uint8Array): string {
  let s = "";
  bytes.forEach((c) => (s += String.fromCharCode(c)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64u(text: string): Uint8Array {
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(text.length / 4) * 4, "="));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
/* 用途ごとに鍵を分ける。Groq のキーは従来どおり "groq-key"（既存の保存データを読めるように変えない） */
async function aesKey(secret: string, purpose = "groq-key"): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(`${purpose}:${secret}`));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function encryptKey(secret: string, plain: string, purpose = "groq-key"): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(secret, purpose), enc.encode(plain)));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv, 0);
  out.set(ct, 12);
  return b64u(out);
}
async function decryptKey(secret: string, token: string, purpose = "groq-key"): Promise<string> {
  const raw = fromB64u(token);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, await aesKey(secret, purpose), raw.slice(12));
  return dec.decode(pt);
}

/** 秘密の値（GitHub のトークンなど）を、用途ごとの鍵で暗号化・復号する */
export const sealSecret = (secret: string, purpose: string, plain: string) => encryptKey(secret, plain, purpose);
export const openSecret = (secret: string, purpose: string, token: string) => decryptKey(secret, token, purpose);

/* ---------- 共通の補助 ---------- */

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  const text = await req.text();
  if (text.length > MAX_BODY) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const isId = (s: string) => /^[A-Za-z0-9_-]{1,64}$/.test(s);
const isKind = (s: string): s is Kind => (KINDS as readonly string[]).includes(s);

/* ---------- ルート ---------- */

/** 処理は sub（ログイン中のユーザー）の分だけに限定する。他人のデータには触れない。 */
export async function handleData(req: Request, url: URL, env: DataEnv, sub: string): Promise<Response> {
  const db = await readyDb(env);
  const path = url.pathname;
  const now = Date.now();

  // GET /api/data：ユーザーのデータをまとめて返す
  if (req.method === "GET" && path === "/api/data") {
    const items = await db.execute({ sql: "SELECT kind, id, data FROM items WHERE sub = ? ORDER BY updated_at DESC", args: [sub] });
    const out: Record<Kind, unknown[]> = { chats: [], projects: [], library: [], automations: [] };
    for (const row of items.rows) {
      const kind = String(row.kind) as Kind;
      if (isKind(kind)) out[kind].push(JSON.parse(String(row.data)));
    }
    const st = await db.execute({ sql: "SELECT data, groq_key_enc FROM user_settings WHERE sub = ?", args: [sub] });
    const row = st.rows[0];
    return json({
      ok: true,
      ...out,
      settings: row ? JSON.parse(String(row.data)) : {},
      hasGroqKey: !!(row && row.groq_key_enc),
    });
  }

  // PUT /api/settings：表示設定（APIキーは含めない）
  if (req.method === "PUT" && path === "/api/settings") {
    const body = await readJson(req);
    if (!body) return json({ ok: false, error: "bad_request" }, 400);
    delete body.apiKey;
    await db.execute({
      sql: `INSERT INTO user_settings (sub, data, updated_at) VALUES (?, ?, ?)
            ON CONFLICT(sub) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
      args: [sub, JSON.stringify(body), now],
    });
    return json({ ok: true });
  }

  // PUT / DELETE /api/groq-key：Groq APIキーを暗号化して保存・削除
  if (path === "/api/groq-key") {
    if (req.method === "PUT") {
      const body = await readJson(req);
      const key = typeof body?.key === "string" ? body.key.trim() : "";
      if (!key || key.length > 300) return json({ ok: false, error: "bad_request" }, 400);
      const sealed = await encryptKey(env.SESSION_SECRET, key);
      await db.execute({
        sql: `INSERT INTO user_settings (sub, data, groq_key_enc, updated_at) VALUES (?, '{}', ?, ?)
              ON CONFLICT(sub) DO UPDATE SET groq_key_enc = excluded.groq_key_enc, updated_at = excluded.updated_at`,
        args: [sub, sealed, now],
      });
      return json({ ok: true });
    }
    if (req.method === "DELETE") {
      await db.execute({ sql: "UPDATE user_settings SET groq_key_enc = NULL, updated_at = ? WHERE sub = ?", args: [now, sub] });
      return json({ ok: true });
    }
  }

  // PUT / DELETE /api/items/:kind/:id
  const m = path.match(/^\/api\/items\/([a-z]+)\/([^/]+)$/);
  if (m) {
    const [, kind, id] = m;
    if (!isKind(kind) || !isId(id)) return json({ ok: false, error: "bad_request" }, 400);
    if (req.method === "PUT") {
      const body = await readJson(req);
      if (!body) return json({ ok: false, error: "bad_request" }, 400);
      await db.execute({
        sql: `INSERT INTO items (sub, kind, id, data, updated_at) VALUES (?, ?, ?, ?, ?)
              ON CONFLICT(sub, kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
        args: [sub, kind, id, JSON.stringify(body), now],
      });
      return json({ ok: true });
    }
    if (req.method === "DELETE") {
      await db.execute({ sql: "DELETE FROM items WHERE sub = ? AND kind = ? AND id = ?", args: [sub, kind, id] });
      return json({ ok: true });
    }
  }

  return json({ ok: false, error: "not_found" }, 404);
}

/** Groq APIキーを復号して返す（サーバー内部で、Groqへ中継するときだけ使う） */
export async function groqKeyOf(env: DataEnv, sub: string): Promise<string | null> {
  const db = await readyDb(env);
  const st = await db.execute({ sql: "SELECT groq_key_enc FROM user_settings WHERE sub = ?", args: [sub] });
  const v = st.rows[0]?.groq_key_enc;
  return v ? decryptKey(env.SESSION_SECRET, String(v)) : null;
}
