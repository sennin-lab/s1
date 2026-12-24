/* ==========================================================
   GitHub 連携（画面側）。サーバーの /api/github/* を呼ぶ。
   トークンはサーバーで暗号化して保存され、この端末には残らない。
   ========================================================== */
import { projectFromZip, saveProject, type StoredProject } from "./project";

const ERR: Record<string, string> = {
  not_logged_in: "ログインしてください",
  no_token: "GitHubのトークンを登録してください",
  bad_token: "トークンが正しくありません",
  forbidden: "権限がありません。トークンの権限（Contents / Pull requests の書き込み）を確認してください",
  not_found: "リポジトリが見つからないか、見る権限がありません",
  too_large: "リポジトリが大きすぎます（50MBまで）",
  bad_request: "owner/repo の形で入力し、内容を確認してください",
};

async function errorOf(res: Response): Promise<Error> {
  const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  const base = (j.error && ERR[j.error]) || j.message || `エラー（${res.status}）`;
  // GitHub 側の理由（「GitHub: ...」で始まる）があれば、併せて見せる
  const detail = j.message?.startsWith("GitHub:") ? `（${j.message}）` : "";
  return new Error(`${base}${detail}`);
}

async function call<T>(path: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw await errorOf(res);
  return (await res.json()) as T;
}

export const githubStatus = () => call<{ connected: boolean }>("/api/github/status", "GET");
export const saveGithubToken = (token: string) => call<{ login: string }>("/api/github/token", "PUT", { token });
export const removeGithubToken = () => call<{ ok: boolean }>("/api/github/token", "DELETE");

/** owner/repo（と任意のブランチ）を zip で取り出し、プロジェクトとして保存する */
export async function loadRepoProject(repo: string, ref: string): Promise<StoredProject> {
  const res = await fetch("/api/github/zip", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ repo, ref }),
  });
  if (!res.ok) throw await errorOf(res);
  const blob = await res.blob();
  const name = repo.split("/")[1] ?? repo;
  const p = await projectFromZip(blob, name, { source: "github", repo, ref: ref || undefined });
  await saveProject(p);
  return p;
}

export type PrInput = {
  repo: string;
  /** 省略すると、リポジトリの既定のブランチ */
  base?: string;
  branch: string;
  title: string;
  body: string;
  message: string;
  files: { path: string; content: string }[];
};

/** 変更したファイルで、ブランチ・コミット・プルリクエストを作る */
export const openPullRequest = (input: PrInput) => call<{ ok: boolean; url: string; number: number }>("/api/github/pr", "POST", input);
