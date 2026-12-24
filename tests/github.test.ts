import { handleGithub } from "../src/worker/github";

let failures = 0;
const ok = (c: unknown, n: string, x?: unknown) => { if (c) console.log("PASS", n); else { failures++; console.log("FAIL", n, x ?? ""); } };
const env = { TURSO_AUTH_TOKEN: "x", SESSION_SECRET: "test-secret-123" };
const TOKEN = "github_pat_TESTTOKEN0123456789abcdef";
const calls: { method: string; path: string; body?: any; auth?: string }[] = [];
let blobN = 0;

(globalThis as any).fetch = async (url: string, init: any = {}) => {
  const u = new URL(url);
  const path = u.pathname;
  const method = init.method ?? "GET";
  const body = init.body ? JSON.parse(init.body) : undefined;
  const auth = init.headers?.Authorization;
  calls.push({ method, path, body, auth });
  const J = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json" } });
  if (path === "/user") return auth === `Bearer ${TOKEN}` ? J({ login: "tester" }) : J({ message: "Bad credentials" }, 401);
  if (path === "/repos/o/r") return J({ default_branch: "main" });
  if (path === "/repos/o/r/git/ref/heads/main") return J({ object: { sha: "BASE" } });
  if (path === "/repos/o/r/git/ref/heads/dev") return J({ object: { sha: "DEVBASE" } });
  if (path === "/repos/o/r/git/commits/BASE") return J({ tree: { sha: "TREE0" } });
  if (path === "/repos/o/r/git/commits/DEVBASE") return J({ tree: { sha: "TREE_DEV" } });
  if (path === "/repos/o/r/git/blobs") return J({ sha: `blob${++blobN}` }, 201);
  if (path === "/repos/o/r/git/trees") return J({ sha: "TREE1" }, 201);
  if (path === "/repos/o/r/git/commits") return J({ sha: "COMMIT1" }, 201);
  if (path === "/repos/o/r/git/refs") return body.ref === "refs/heads/taken" ? J({ message: "Reference already exists" }, 422) : J({ ref: body.ref }, 201);
  if (path === "/repos/o/r/pulls") return J({ html_url: "https://github.com/o/r/pull/7", number: 7 }, 201);
  if (path === "/repos/o/r/zipball/main" || path === "/repos/o/r/zipball") return new Response(new Uint8Array([80, 75, 5, 6]), { status: 200 });
  if (path.startsWith("/repos/missing/")) return J({ message: "Not Found" }, 404);
  return J({ message: "no route " + path }, 500);
};

const req = (method: string, path: string, body?: unknown) =>
  new Request(`https://app.example${path}`, { method, body: body ? JSON.stringify(body) : undefined });
const run = (method: string, path: string, body?: unknown) =>
  handleGithub(req(method, path, body), new URL(`https://app.example${path}`), env, "user-1");

(async () => {
  // token の登録
  let r = await run("PUT", "/api/github/token", { token: "bad" });
  ok(r.status === 400, "token: too short is rejected");
  r = await run("PUT", "/api/github/token", { token: "github_pat_WRONG000000000000000000" });
  ok(r.status === 401, "token: GitHub rejects unknown token", r.status);
  r = await run("PUT", "/api/github/token", { token: TOKEN });
  const saved = await r.json();
  ok(r.status === 200 && saved.login === "tester", "token: saved after GitHub check");
  r = await run("GET", "/api/github/status");
  ok((await r.json()).connected === true, "status: connected");

  // zip（トークンあり）
  calls.length = 0;
  r = await run("POST", "/api/github/zip", { repo: "o/r" });
  ok(r.status === 200 && r.headers.get("content-type") === "application/zip", "zip: returns zip bytes");
  ok(calls[0].auth === `Bearer ${TOKEN}`, "zip: token used server-side");
  r = await run("POST", "/api/github/zip", { repo: "missing/r" });
  ok(r.status === 404, "zip: missing repo → 404");
  r = await run("POST", "/api/github/zip", { repo: "o/r/../x" });
  ok(r.status === 400, "zip: bad repo name rejected");
  r = await run("POST", "/api/github/zip", { repo: "o/r", ref: "a/../../b" });
  ok(r.status === 400, "zip: ref with .. rejected");

  // PR の作成（全体の順序を確かめる）
  calls.length = 0;
  r = await run("POST", "/api/github/pr", {
    repo: "o/r",
    branch: "ai-edit-1",
    title: "直す",
    body: "本文",
    message: "直す",
    files: [{ path: "src/a.ts", content: "export const a = 2;\n" }, { path: "README.md", content: "x" }],
  });
  const pr = await r.json();
  ok(r.status === 200 && pr.url === "https://github.com/o/r/pull/7", "pr: returns PR url", pr);
  const seq = calls.map((c) => `${c.method} ${c.path}`);
  ok(seq.indexOf("GET /repos/o/r/git/ref/heads/main") < seq.indexOf("POST /repos/o/r/git/trees"), "pr: reads base before tree");
  const treeCall = calls.find((c) => c.path === "/repos/o/r/git/trees")!;
  ok(treeCall.body.base_tree === "TREE0" && treeCall.body.tree.length === 2 && treeCall.body.tree[0].mode === "100644", "pr: tree based on base commit");
  const commitCall = calls.find((c) => c.path === "/repos/o/r/git/commits" && c.method === "POST")!;
  ok(commitCall.body.parents[0] === "BASE" && commitCall.body.tree === "TREE1", "pr: commit parent and tree");
  const refCall = calls.find((c) => c.path === "/repos/o/r/git/refs")!;
  ok(refCall.body.ref === "refs/heads/ai-edit-1" && refCall.body.sha === "COMMIT1", "pr: branch created at new commit");
  const prCall = calls.find((c) => c.path === "/repos/o/r/pulls")!;
  ok(prCall.body.head === "ai-edit-1" && prCall.body.base === "main", "pr: head and base set");

  // 指定したブランチ（base）を使う
  calls.length = 0;
  r = await run("POST", "/api/github/pr", { repo: "o/r", base: "dev", branch: "b2", title: "t", files: [{ path: "a.ts", content: "1" }] });
  ok(r.status === 200 && calls.some((c) => c.path === "/repos/o/r/git/commits/DEVBASE"), "pr: uses given base branch");

  // ブランチ名が既にある
  r = await run("POST", "/api/github/pr", { repo: "o/r", branch: "taken", title: "t", files: [{ path: "a.ts", content: "1" }] });
  const taken = await r.json();
  ok(r.status === 502 && taken.error === "github_error" && /already exists/.test(taken.message), "pr: GitHub rejection is shown", taken);

  // 入力のチェック
  r = await run("POST", "/api/github/pr", { repo: "o/r", branch: "b", title: "t", files: [{ path: "../x", content: "1" }] });
  ok(r.status === 400, "pr: path traversal rejected");
  r = await run("POST", "/api/github/pr", { repo: "o/r", branch: "b", title: "t", files: [] });
  ok(r.status === 400, "pr: no files rejected");

  // トークンを消すと、PR は作れない
  r = await run("DELETE", "/api/github/token");
  r = await run("POST", "/api/github/pr", { repo: "o/r", branch: "b", title: "t", files: [{ path: "a.ts", content: "1" }] });
  ok(r.status === 400 && (await r.json()).error === "no_token", "pr: needs token");

  console.log(failures === 0 ? "ALL PASSED" : `${failures} FAILED`);
  process.exit(failures ? 1 : 0);
})();
