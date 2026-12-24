/* ==========================================================
   GitHub 連携の API（/api/github/*）。
   - status：連携しているか
   - token：トークンを登録（暗号化して保存）・削除
   - zip：リポジトリを zip で取り出す（公開リポジトリはトークンなしでも可）
   - pr：変更したファイルで、ブランチ・コミット・プルリクエストを作る
   トークンは端末にもブラウザにも出さない。サーバーの中だけで使う。
   ========================================================== */
import { readyDb, openSecret, sealSecret, type DataEnv } from "./data";

const API = "https://api.github.com";
const PURPOSE = "github-token";
const MAX_ZIP = 50 * 1024 * 1024;
const MAX_FILES = 60;
const MAX_CONTENT = 300_000;

const REPO = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const REF = /^[A-Za-z0-9_./-]{1,200}$/;

const MESSAGES: Record<string, string> = {
  not_logged_in: "ログインしてください",
  no_token: "GitHubのトークンを登録してください",
  bad_token: "トークンが正しくありません",
  forbidden: "権限がありません。トークンの権限（Contents / Pull requests の書き込み）を確認してください",
  not_found: "リポジトリが見つからないか、見る権限がありません",
  too_large: "リポジトリが大きすぎます（50MBまで）",
  bad_request: "入力を確認してください",
  github_error: "GitHub がエラーを返しました",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function fail(code: string, status = 400, detail?: string): Response {
  return json({ ok: false, error: code, message: detail || MESSAGES[code] || "エラーが起きました" }, status);
}

async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const v = JSON.parse(await req.text());
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** GitHub へのリクエスト（トークンは任意） */
function gh(token: string | null, path: string, init: RequestInit = {}): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "sennin-chat",
  };
  if (init.body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(`${API}${path}`, { ...init, headers });
}

/** GitHub がエラーを返したとき、画面に出せる形にする */
async function ghFail(res: Response): Promise<Response> {
  const j = (await res.json().catch(() => ({}))) as { message?: string };
  const detail = j.message ? `GitHub: ${j.message}` : undefined;
  if (res.status === 401) return fail("bad_token", 401);
  if (res.status === 403) return fail("forbidden", 403, detail);
  if (res.status === 404) return fail("not_found", 404);
  return fail("github_error", 502, detail);
}

async function tokenOf(env: DataEnv, sub: string): Promise<string | null> {
  const db = await readyDb(env);
  const rs = await db.execute({ sql: "SELECT github_enc FROM user_secrets WHERE sub = ?", args: [sub] });
  const v = rs.rows[0]?.github_enc;
  return v ? openSecret(env.SESSION_SECRET, PURPOSE, String(v)) : null;
}

const safePath = (p: string) =>
  typeof p === "string" &&
  p.length > 0 &&
  p.length <= 300 &&
  !p.startsWith("/") &&
  !p.includes("\\") &&
  !p.split("/").some((s) => s === ".." || s === "." || s === "");

const segs = (s: string) => s.split("/").map(encodeURIComponent).join("/");

export async function handleGithub(req: Request, url: URL, env: DataEnv, sub: string): Promise<Response> {
  const path = url.pathname;

  // GET /api/github/status：トークンが登録されているか
  if (req.method === "GET" && path === "/api/github/status") {
    return json({ ok: true, connected: !!(await tokenOf(env, sub)) });
  }

  // PUT / DELETE /api/github/token
  if (path === "/api/github/token") {
    if (req.method === "DELETE") {
      const db = await readyDb(env);
      await db.execute({
        sql: `INSERT INTO user_secrets (sub, github_enc, updated_at) VALUES (?, NULL, ?)
              ON CONFLICT(sub) DO UPDATE SET github_enc = NULL, updated_at = excluded.updated_at`,
        args: [sub, Date.now()],
      });
      return json({ ok: true });
    }
    if (req.method === "PUT") {
      const body = await readJson(req);
      const token = typeof body?.token === "string" ? body.token.trim() : "";
      if (token.length < 20 || token.length > 300 || !/^[A-Za-z0-9_]+$/.test(token)) return fail("bad_request");
      // 登録の前に、トークンが使えるかを GitHub で確かめる
      const me = await gh(token, "/user");
      if (!me.ok) return ghFail(me);
      const info = (await me.json()) as { login?: string };
      const db = await readyDb(env);
      const sealed = await sealSecret(env.SESSION_SECRET, PURPOSE, token);
      await db.execute({
        sql: `INSERT INTO user_secrets (sub, github_enc, updated_at) VALUES (?, ?, ?)
              ON CONFLICT(sub) DO UPDATE SET github_enc = excluded.github_enc, updated_at = excluded.updated_at`,
        args: [sub, sealed, Date.now()],
      });
      return json({ ok: true, login: info.login ?? "" });
    }
  }

  // POST /api/github/zip：リポジトリを zip で取り出す
  if (req.method === "POST" && path === "/api/github/zip") {
    const body = await readJson(req);
    const repo = typeof body?.repo === "string" ? body.repo.trim() : "";
    const ref = typeof body?.ref === "string" ? body.ref.trim() : "";
    if (!REPO.test(repo) || (ref && (!REF.test(ref) || ref.includes("..") || ref.includes("//")))) return fail("bad_request");

    const token = await tokenOf(env, sub);
    const res = await gh(token, `/repos/${repo}/zipball${ref ? `/${segs(ref)}` : ""}`);
    if (!res.ok) return ghFail(res);
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > MAX_ZIP) return fail("too_large", 413);
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_ZIP) return fail("too_large", 413);
    return new Response(buf, { headers: { "Content-Type": "application/zip", "Cache-Control": "no-store" } });
  }

  // POST /api/github/pr：変更したファイルで、ブランチ・コミット・プルリクエストを作る
  if (req.method === "POST" && path === "/api/github/pr") {
    const token = await tokenOf(env, sub);
    if (!token) return fail("no_token", 400);
    const body = await readJson(req);
    const repo = typeof body?.repo === "string" ? body.repo.trim() : "";
    const branch = typeof body?.branch === "string" ? body.branch.trim() : "";
    const base = typeof body?.base === "string" ? body.base.trim() : "";
    const title = typeof body?.title === "string" ? body.title.trim().slice(0, 200) : "";
    const prBody = typeof body?.body === "string" ? body.body.slice(0, 10_000) : "";
    const message = typeof body?.message === "string" && body.message.trim() ? body.message.trim().slice(0, 500) : title || "AIによる変更";
    const files = Array.isArray(body?.files) ? (body.files as { path?: unknown; content?: unknown }[]) : [];

    const okBranch = (s: string) => REF.test(s) && !s.includes("..") && !s.includes("//") && !s.endsWith("/");
    if (!REPO.test(repo) || !okBranch(branch) || (base && !okBranch(base))) return fail("bad_request");
    if (!title || files.length === 0 || files.length > MAX_FILES) return fail("bad_request");
    const clean: { path: string; content: string }[] = [];
    for (const f of files) {
      if (typeof f.path !== "string" || typeof f.content !== "string" || !safePath(f.path) || f.content.length > MAX_CONTENT) {
        return fail("bad_request");
      }
      clean.push({ path: f.path, content: f.content });
    }

    // 1) ベースのブランチとその最新コミット
    const info = await gh(token, `/repos/${repo}`);
    if (!info.ok) return ghFail(info);
    const defaultBranch = ((await info.json()) as { default_branch?: string }).default_branch ?? "main";
    const baseBranch = base || defaultBranch;

    const headRes = await gh(token, `/repos/${repo}/git/ref/heads/${segs(baseBranch)}`);
    if (!headRes.ok) return ghFail(headRes);
    const baseSha = ((await headRes.json()) as { object: { sha: string } }).object.sha;

    // 2) そのコミットのツリー
    const commitRes = await gh(token, `/repos/${repo}/git/commits/${baseSha}`);
    if (!commitRes.ok) return ghFail(commitRes);
    const baseTree = ((await commitRes.json()) as { tree: { sha: string } }).tree.sha;

    // 3) 変更したファイルを blob にする
    const blobs = await Promise.all(
      clean.map(async (f) => {
        const r = await gh(token, `/repos/${repo}/git/blobs`, {
          method: "POST",
          body: JSON.stringify({ content: f.content, encoding: "utf-8" }),
        });
        if (!r.ok) throw r;
        return ((await r.json()) as { sha: string }).sha;
      }),
    ).catch((r: unknown) => (r instanceof Response ? r : null));
    if (!blobs) return fail("github_error", 502);
    if (blobs instanceof Response) return ghFail(blobs);

    // 4) ツリー → コミット → ブランチ → プルリクエスト
    const treeRes = await gh(token, `/repos/${repo}/git/trees`, {
      method: "POST",
      body: JSON.stringify({
        base_tree: baseTree,
        tree: clean.map((f, i) => ({ path: f.path, mode: "100644", type: "blob", sha: blobs[i] })),
      }),
    });
    if (!treeRes.ok) return ghFail(treeRes);
    const treeSha = ((await treeRes.json()) as { sha: string }).sha;

    const newCommit = await gh(token, `/repos/${repo}/git/commits`, {
      method: "POST",
      body: JSON.stringify({ message, tree: treeSha, parents: [baseSha] }),
    });
    if (!newCommit.ok) return ghFail(newCommit);
    const commitSha = ((await newCommit.json()) as { sha: string }).sha;

    const refRes = await gh(token, `/repos/${repo}/git/refs`, {
      method: "POST",
      body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commitSha }),
    });
    if (!refRes.ok) return ghFail(refRes);

    const pr = await gh(token, `/repos/${repo}/pulls`, {
      method: "POST",
      body: JSON.stringify({ title, head: branch, base: baseBranch, body: prBody }),
    });
    if (!pr.ok) return ghFail(pr);
    const p = (await pr.json()) as { html_url: string; number: number };
    return json({ ok: true, url: p.html_url, number: p.number });
  }

  return fail("bad_request", 404);
}
