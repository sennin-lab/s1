/* ==========================================================
   Cloudflare Worker：仙人アカウント（OAuth 2.0 + PKCE）でのログインと、
   ログイン中ユーザーの情報を返す API。
   配信（dist/）は Workers の静的アセット機能が行い、
   このファイルは /auth/* と /api/* だけを受け持つ。
   ========================================================== */

/* 公開してよい値（秘密ではない）はここに直書きする。
   秘密（client_secret・セッション用の鍵）は必ず wrangler secret で登録する。 */
const CONFIG = {
  /* 認可画面（Apps Script の Web アプリ） */
  authorizeUrl:
    "https://script.google.com/macros/s/AKfycbx0ZgD5Z6VqI9sksb38hAEzl-p9dmjgA-Eyd0mHbeUWJgM7uoYULWJA6ZIKYtqGt7fp/exec",
  /* トークン交換・ユーザー情報の API（sennin-account-api） */
  accountApi: "https://sennin-account-api.xianrendesu.workers.dev",
  /* 仙人アカウントの開発者設定で発行された client_id（sa_ で始まる） */
  clientId: "sa_r5YtSD7tMxpxMnGBB37P7g",
  /* 要求するスコープ（アプリに許可されているものだけ） */
  scope: "profile email points:read",
  /** 認可の途中経過を入れる Cookie の有効秒数 */
  txMaxAge: 600,
  /** ログイン状態の Cookie の有効秒数（リフレッシュトークンと同じ30日） */
  sessionMaxAge: 60 * 60 * 24 * 30,
} as const;

import { handleData, upsertUser, type DataEnv } from "./data";
import { accountStatus, handleChat } from "./chat";
import { handleTranscribe } from "./transcribe";
import { handleGithub } from "./github";

export interface Env extends DataEnv {
  /** wrangler secret put SENNIN_CLIENT_SECRET */
  SENNIN_CLIENT_SECRET: string;
  /** wrangler secret put SESSION_SECRET（十分に長いランダム文字列） */
  SESSION_SECRET: string;
  /** wrangler secret put TURSO_AUTH_TOKEN */
  TURSO_AUTH_TOKEN: string;
  /** wrangler secret put GROQ_API_KEY（運営のキー・ログイン中の無料枠に使う） */
  GROQ_API_KEY?: string;
}

type Session = {
  sub: string;
  name: string;
  access: string;
  accessExp: number; // ミリ秒の時刻
  refresh: string;
};

type Tx = { state: string; verifier: string };

/* ---------- 小さな補助 ---------- */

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

function randomStr(bytes = 32): string {
  return b64u(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function challengeOf(verifier: string): Promise<string> {
  return b64u(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(verifier))));
}

/** 秘密鍵から用途ごとの AES-GCM 鍵を作る */
async function keyFor(secret: string, purpose: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(`${purpose}:${secret}`));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** 値を暗号化して、Cookie に入れられる文字列にする（改ざん・閲覧を防ぐ） */
async function seal(secret: string, purpose: string, value: unknown): Promise<string> {
  const key = await keyFor(secret, purpose);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(value))));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv, 0);
  out.set(ct, iv.length);
  return b64u(out);
}

async function unseal<T>(secret: string, purpose: string, token: string | null): Promise<T | null> {
  if (!token) return null;
  try {
    const raw = fromB64u(token);
    const key = await keyFor(secret, purpose);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, key, raw.slice(12));
    return JSON.parse(dec.decode(pt)) as T;
  } catch {
    return null;
  }
}

function getCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

function cookie(name: string, value: string, maxAge: number): string {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

/* ---------- 仙人アカウント API の呼び出し ---------- */

type TokenResponse = { access_token: string; refresh_token: string; expires_in: number; scope: string };

function basicAuth(env: Env): string {
  return "Basic " + btoa(`${CONFIG.clientId}:${env.SENNIN_CLIENT_SECRET}`);
}

async function postToken(env: Env, params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(`${CONFIG.accountApi}/oauth/token`, {
    method: "POST",
    headers: { Authorization: basicAuth(env), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const body = (await res.json().catch(() => ({}))) as Partial<TokenResponse> & { error?: string };
  if (!res.ok || !body.access_token || !body.refresh_token) {
    throw new AuthError(body.error ?? "token_failed", res.status);
  }
  return body as TokenResponse;
}

async function fetchUserinfo(access: string): Promise<{ sub: string; name?: string; email?: string; points?: number }> {
  const res = await fetch(`${CONFIG.accountApi}/oauth/userinfo`, { headers: { Authorization: `Bearer ${access}` } });
  if (!res.ok) throw new AuthError("invalid_token", res.status);
  return res.json();
}

class AuthError extends Error {
  constructor(public code: string, public status: number) {
    super(code);
  }
}

/* ---------- ルート ---------- */

/** GET /auth/login：認可画面へ送る（PKCE と state を Cookie に保存） */
async function login(env: Env, url: URL): Promise<Response> {
  const verifier = randomStr(48);
  const state = randomStr(16);
  const tx = await seal(env.SESSION_SECRET, "tx", { state, verifier } satisfies Tx);
  const auth = new URL(CONFIG.authorizeUrl);
  auth.search = new URLSearchParams({
    response_type: "code",
    client_id: CONFIG.clientId,
    redirect_uri: `${url.origin}/auth/callback`,
    scope: CONFIG.scope,
    state,
    code_challenge: await challengeOf(verifier),
    code_challenge_method: "S256",
  }).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: auth.toString(), "Set-Cookie": cookie("oauth_tx", tx, CONFIG.txMaxAge) },
  });
}

/** GET /auth/callback：認可コードをトークンに交換し、ログイン状態を作る */
async function callback(env: Env, req: Request, url: URL): Promise<Response> {
  const fail = (reason: string) =>
    new Response(null, {
      status: 303,
      headers: [
        ["Location", `/?login_error=${encodeURIComponent(reason)}`],
        ["Set-Cookie", cookie("oauth_tx", "", 0)],
      ] as [string, string][],
    });

  if (url.searchParams.get("error")) return fail(url.searchParams.get("error")!);

  const tx = await unseal<Tx>(env.SESSION_SECRET, "tx", getCookie(req, "oauth_tx"));
  const code = url.searchParams.get("code");
  if (!tx || !code || url.searchParams.get("state") !== tx.state) return fail("state_mismatch");

  try {
    const t = await postToken(env, {
      grant_type: "authorization_code",
      code,
      redirect_uri: `${url.origin}/auth/callback`,
      code_verifier: tx.verifier,
    });
    const me = await fetchUserinfo(t.access_token);
    await upsertUser(env, me.sub, me.name ?? "");
    const session: Session = {
      sub: me.sub,
      name: me.name ?? "",
      access: t.access_token,
      accessExp: Date.now() + t.expires_in * 1000,
      refresh: t.refresh_token,
    };
    const sid = await seal(env.SESSION_SECRET, "session", session);
    return new Response(null, {
      status: 303,
      headers: [
        ["Location", "/"],
        ["Set-Cookie", cookie("sid", sid, CONFIG.sessionMaxAge)],
        ["Set-Cookie", cookie("oauth_tx", "", 0)],
      ] as [string, string][],
    });
  } catch (e) {
    return fail(e instanceof AuthError ? e.code : "server_error");
  }
}

/** セッションを取り出し、アクセストークンの期限が近ければ更新する（リフレッシュは毎回入れ替わる） */
async function currentSession(env: Env, req: Request): Promise<{ session: Session; setCookie?: string } | null> {
  const s = await unseal<Session>(env.SESSION_SECRET, "session", getCookie(req, "sid"));
  if (!s) return null;
  if (s.accessExp - Date.now() > 60_000) return { session: s };

  const t = await postToken(env, { grant_type: "refresh_token", refresh_token: s.refresh });
  const next: Session = {
    ...s,
    access: t.access_token,
    accessExp: Date.now() + t.expires_in * 1000,
    refresh: t.refresh_token,
  };
  return { session: next, setCookie: cookie("sid", await seal(env.SESSION_SECRET, "session", next), CONFIG.sessionMaxAge) };
}

/** GET /api/me：ログイン中のユーザー情報（名前・ポイント残高など） */
async function me(env: Env, req: Request): Promise<Response> {
  const cur = await currentSession(env, req);
  if (!cur) return json({ ok: false, error: "not_logged_in" }, 401);
  const info = await fetchUserinfo(cur.session.access);
  const headers: Record<string, string> = cur.setCookie ? { "Set-Cookie": cur.setCookie } : {};
  const quota = await accountStatus(env, cur.session.sub);
  return json({ ok: true, user: info, quota }, 200, headers);
}

/** POST /auth/logout：トークンを失効させ、Cookie を消す */
async function logout(env: Env, req: Request): Promise<Response> {
  const s = await unseal<Session>(env.SESSION_SECRET, "session", getCookie(req, "sid"));
  if (s) {
    await fetch(`${CONFIG.accountApi}/oauth/revoke`, {
      method: "POST",
      headers: { Authorization: basicAuth(env), "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: s.refresh }),
    }).catch(() => undefined);
  }
  return json({ ok: true }, 200, { "Set-Cookie": cookie("sid", "", 0) });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    try {
      if (req.method === "GET" && url.pathname === "/auth/login") return await login(env, url);
      if (req.method === "GET" && url.pathname === "/auth/callback") return await callback(env, req, url);
      if (req.method === "POST" && url.pathname === "/auth/logout") return await logout(env, req);
      if (req.method === "GET" && url.pathname === "/api/me") return await me(env, req);
      if (req.method === "POST" && url.pathname === "/api/transcribe") {
        const cur = await currentSession(env, req);
        if (!cur) return json({ ok: false, error: "not_logged_in" }, 401);
        const res = await handleTranscribe(req, env, cur.session.sub);
        if (cur.setCookie) res.headers.append("Set-Cookie", cur.setCookie);
        return res;
      }
      if (req.method === "POST" && url.pathname === "/api/chat") {
        const cur = await currentSession(env, req);
        if (!cur) return json({ ok: false, error: "not_logged_in" }, 401);
        const res = await handleChat(req, env, cur.session.sub);
        if (cur.setCookie) res.headers.append("Set-Cookie", cur.setCookie);
        return res;
      }
      if (url.pathname.startsWith("/api/github/")) {
        // GitHub 連携（トークンは暗号化して保存し、サーバーの中だけで使う）
        const cur = await currentSession(env, req);
        if (!cur) return json({ ok: false, error: "not_logged_in" }, 401);
        const res = await handleGithub(req, url, env, cur.session.sub);
        if (cur.setCookie) res.headers.append("Set-Cookie", cur.setCookie);
        return res;
      }
      if (url.pathname.startsWith("/api/")) {
        // そのほかの /api/* はデータ操作。ログイン中のユーザーの分だけを扱う
        const cur = await currentSession(env, req);
        if (!cur) return json({ ok: false, error: "not_logged_in" }, 401);
        const res = await handleData(req, url, env, cur.session.sub);
        if (cur.setCookie) res.headers.append("Set-Cookie", cur.setCookie);
        return res;
      }
      return json({ ok: false, error: "not_found" }, 404);
    } catch (e) {
      if (e instanceof AuthError) return json({ ok: false, error: e.code }, e.status === 401 ? 401 : 502);
      console.error(e);
      return json({ ok: false, error: "server_error" }, 500);
    }
  },
};
