/* ==========================================================
   プロジェクト（zip・GitHub のリポジトリ）を扱う中心の仕組み。
   通常チャットでも、コード編集の画面でも、同じものを使う。

   大きなプロジェクトでも文字数の上限に当たらないように、次の3つで抑えている：
   1. プロジェクト全体は送らない。ファイル一覧と、依頼に関係するファイルだけを送る
   2. 長いファイルは全部送らず、依頼の言葉に近い部分だけを送る
   3. 変更は「ファイル全文」ではなく「直す部分の置き換え」で返してもらう
      （返答の上限は 800 トークンなので、全文を書かせると途中で切れてしまう）
   足りないファイルは、AI が need で要求すれば読み直す（1回の依頼で最大 MAX_ROUNDS 回）。
   中身は localStorage ではなく IndexedDB に保存する（容量の大きい zip でも入るように）。
   ========================================================== */
import JSZip from "jszip";
import { streamChat, type Route } from "./api";
import type { Att, Change, ProposalOps } from "./store";

export type Files = Map<string, string>;

export type StoredProject = {
  id: string;
  name: string;
  source: "zip" | "github";
  /** GitHub のとき：owner/repo */
  repo?: string;
  /** GitHub のとき：読み込んだブランチ（空なら既定のブランチ） */
  ref?: string;
  files: [string, string][];
  /** 文字のファイルではないため、読み込まなかった件数 */
  skipped: number;
  updated: number;
};

/* ---------- 上限 ---------- */

const MAX_ZIP = 60 * 1024 * 1024;
const MAX_FILE = 300_000;
const MAX_TOTAL = 20_000_000;
/** AI に一度に送る、ファイルの中身の上限（文字） */
export const CONTEXT_CHARS = 16_000;
/** ファイル一覧の上限（文字） */
const TREE_CHARS = 4_000;
/** 1ファイルを全部送る上限（文字）。これを超えるファイルは一部だけ送る */
const WHOLE_MAX = 6_000;
const WINDOW_LINES = 20;
/** 1回の依頼で AI を呼ぶ最大回数（無料枠の回数を使うので少なめにしている） */
const MAX_ROUNDS = 2;

const SKIP = /(^|\/)(node_modules|\.git|dist|build|\.next|coverage|vendor|__pycache__)(\/|$)/;
const BINARY =
  /\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|tar|woff2?|ttf|otf|eot|mp3|mp4|webm|wav|ogg|exe|dll|so|dylib|bin|lock|map|pyc|class|jar|wasm|sqlite|db)$/i;

export const SOURCE_LABEL = { zip: "zip", github: "GitHub" } as const;

/* ---------- 読み込み（zip → プロジェクト） ---------- */

const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** zip（またはそれと同じ形の Blob）を読み、文字のファイルだけを取り出す。上の1階層のフォルダは外す */
export async function projectFromZip(
  blob: Blob,
  name: string,
  extra: { source?: "zip" | "github"; repo?: string; ref?: string } = {},
): Promise<StoredProject> {
  if (blob.size > MAX_ZIP) throw new Error("zipは60MBまでです");
  const zip = await JSZip.loadAsync(blob);
  const entries = Object.values(zip.files).filter((f) => !f.dir);

  // GitHub の zip は「owner-repo-sha/」のような1つのフォルダに入っているので、それを外す
  const firsts = new Set(entries.map((f) => f.name.split("/")[0]));
  const strip = firsts.size === 1 && entries.every((f) => f.name.includes("/")) ? `${[...firsts][0]}/` : "";

  const files: [string, string][] = [];
  let total = 0;
  let skipped = 0;
  for (const f of entries) {
    const path = f.name.startsWith(strip) ? f.name.slice(strip.length) : f.name;
    if (!path || SKIP.test(path) || BINARY.test(path)) {
      skipped++;
      continue;
    }
    const text = await f.async("string");
    if (text.length > MAX_FILE || text.includes("\u0000") || total + text.length > MAX_TOTAL) {
      skipped++;
      continue;
    }
    total += text.length;
    files.push([path, text]);
  }
  return {
    id: newId(),
    name,
    source: extra.source ?? "zip",
    repo: extra.repo,
    ref: extra.ref,
    files,
    skipped,
    updated: Date.now(),
  };
}

export const filesOf = (p: StoredProject): Files => new Map(p.files);

export const summaryOf = (p: StoredProject) =>
  `${SOURCE_LABEL[p.source]}・${p.files.length}ファイル${p.skipped ? `・対象外${p.skipped}件` : ""}`;

/** チャットに付ける添付（中身は入れず、ID だけを持つ） */
export const projectAtt = (p: StoredProject, id: number): Att => ({
  id,
  name: p.name,
  kind: "project",
  projectId: p.id,
  text: summaryOf(p),
});

/* ---------- 端末への保存（IndexedDB） ---------- */

const DB_NAME = "chatmockup-projects";
const STORE = "projects";
const cache = new Map<string, StoredProject>();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("indexedDB がありません"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = f(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

/** 保存する。端末に保存できないとき（シークレットモードなど）は false。その回は画面の中だけで使える */
export async function saveProject(p: StoredProject): Promise<boolean> {
  cache.set(p.id, p);
  try {
    await run("readwrite", (s) => s.put(p));
    return true;
  } catch {
    return false;
  }
}

export async function loadProject(id: string): Promise<StoredProject | null> {
  const hit = cache.get(id);
  if (hit) return hit;
  try {
    const v = (await run("readonly", (s) => s.get(id))) as StoredProject | undefined;
    if (v) cache.set(id, v);
    return v ?? null;
  } catch {
    return null;
  }
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------- AI に渡す文脈を作る ---------- */

const words = (s: string) => [...new Set(s.toLowerCase().match(/[a-z0-9_]{3,}/g) ?? [])];

/** ファイル一覧（上限まで。残りは件数だけ書く） */
function treeOf(paths: string[]): string {
  const sorted = [...paths].sort();
  let out = "";
  let n = 0;
  for (const p of sorted) {
    if (out.length + p.length + 1 > TREE_CHARS) break;
    out += `${p}\n`;
    n++;
  }
  return n < sorted.length ? `${out}…ほか${sorted.length - n}件\n` : out;
}

/** 依頼に関係しそうな順に並べる（名前が挙がったもの、要求されたもの、言葉の一致が多いもの） */
function rankFiles(files: Files, request: string, pinned: Set<string>): string[] {
  const ws = words(request);
  const scored = [...files.keys()].map((path) => {
    const base = path.split("/").pop() ?? path;
    let s = 0;
    if (request.includes(path) || (base.length > 2 && request.includes(base))) s += 1000;
    if (pinned.has(path)) s += 900;
    const pl = path.toLowerCase();
    for (const w of ws) if (pl.includes(w)) s += 5;
    if (ws.length) {
      const cl = (files.get(path) ?? "").toLowerCase();
      for (const w of ws) if (cl.includes(w)) s += 1;
    }
    return { path, s, len: files.get(path)?.length ?? 0 };
  });
  scored.sort((a, b) => b.s - a.s || a.len - b.len || a.path.localeCompare(b.path));
  return scored.map((x) => x.path);
}

/** 長いファイルから、依頼の言葉に近い行の周辺だけを取り出す */
function windowOf(content: string, request: string): string {
  const lines = content.split("\n");
  const ws = words(request);
  const keep = new Set<number>();
  for (let i = 0; i < Math.min(30, lines.length); i++) keep.add(i);
  let hits = 0;
  lines.forEach((l, i) => {
    if (hits >= 150) return;
    const ll = l.toLowerCase();
    if (ws.some((w) => ll.includes(w))) {
      hits++;
      for (let j = Math.max(0, i - WINDOW_LINES); j <= Math.min(lines.length - 1, i + WINDOW_LINES); j++) keep.add(j);
    }
  });
  let out = "";
  let prev = -2;
  for (const i of [...keep].sort((a, b) => a - b)) {
    if (i !== prev + 1) out += "…（中略）…\n";
    const line = `${lines[i]}\n`;
    if (out.length + line.length > WHOLE_MAX) {
      out += "…（以下省略）…\n";
      break;
    }
    out += line;
    prev = i;
  }
  return out;
}

/** AI に送る依頼文（ファイル一覧 + 関係するファイルの中身 + 会話 + 依頼）を作る */
function buildPrompt(o: { name: string; files: Files; request: string; history: string }, pinned: Set<string>): string {
  const paths = [...o.files.keys()];
  let body = "";
  let shown = 0;
  for (const path of rankFiles(o.files, o.request, pinned)) {
    const content = o.files.get(path) ?? "";
    const text = content.length <= WHOLE_MAX ? content : windowOf(content, o.request);
    const block = `\n===== FILE: ${path} =====\n${text}\n`;
    if (body.length + block.length > CONTEXT_CHARS) continue;
    body += block;
    shown++;
  }
  return [
    `# プロジェクト: ${o.name}（全${paths.length}ファイル）`,
    "## ファイル一覧",
    treeOf(paths),
    `## 中身（${shown}ファイルを載せています。依頼に必要なファイルが載っていなければ need で要求してください）`,
    body || "（まだ中身はありません）",
    "# これまでの会話",
    o.history || "（なし）",
    "# 依頼",
    o.request,
  ].join("\n");
}

/* ---------- AI の返答を読む ---------- */

export const CODE_SYSTEM = `あなたはコード編集アシスタントです。ユーザーのプロジェクト（ファイル群）を読み、依頼に答えるか、依頼どおりに直します。
返答は次のJSONだけにしてください。前後に説明文やコードブロックを付けないこと。

直す場合・答える場合：
{"message": "説明（日本語・短く）", "edits": [{"path": "相対パス", "search": "変更前の文字", "replace": "変更後の文字"}], "create": [{"path": "新しいファイルの相対パス", "content": "全文"}]}

中身が載っていないファイルが必要なときだけ：
{"need": ["相対パス", ...]}

ルール：
- ファイル全文は書かない。変更する箇所だけを edits に書く。
- search には、載っている文字を一字一句そのままコピーする。ファイルの中で1か所だけに決まるよう、前後の行を足す。「…（中略）…」は書かない。
- 返答の長さには上限があるので、短くまとめる。大きな変更は、message で「分けて依頼してください」と案内する。
- 質問に答えるだけのときは、edits と create を空の配列にして、答えを message に書く。
- 新しいファイルだけ create に入れる。
- 中身が載っていないファイルを直すときだけ need を使う。`;

const safeRel = (p: string) =>
  !!p &&
  p.length <= 300 &&
  !p.startsWith("/") &&
  !p.includes("\\") &&
  !p.split("/").some((s) => s === ".." || s === "." || s === "") &&
  !SKIP.test(p);

type Reply = { message: string; need: string[]; ops: ProposalOps; truncated: boolean };

export function parseCodeReply(raw: string): Reply {
  const t = raw.trim();
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  const empty: ProposalOps = { edits: [], creates: [] };
  if (a >= 0 && b > a) {
    try {
      const j = JSON.parse(t.slice(a, b + 1)) as Record<string, unknown>;
      const arr = (v: unknown) => (Array.isArray(v) ? v : []) as Record<string, unknown>[];
      const edits = arr(j.edits)
        .filter((e) => typeof e.path === "string" && typeof e.search === "string" && typeof e.replace === "string")
        .map((e) => ({ path: String(e.path).replace(/^\.?\/+/, ""), search: String(e.search), replace: String(e.replace) }));
      const creates = arr(j.create)
        .filter((c) => typeof c.path === "string" && typeof c.content === "string")
        .map((c) => ({ path: String(c.path).replace(/^\.?\/+/, ""), content: String(c.content) }));
      const need = (Array.isArray(j.need) ? j.need : []).filter((x): x is string => typeof x === "string");
      return { message: String(j.message ?? "").trim(), need, ops: { edits, creates }, truncated: false };
    } catch {
      /* JSON として読めないときは下で扱う */
    }
  }
  // JSON ではない：途中で切れた JSON なら、その旨を伝える。普通の文章なら、そのまま答えとして使う
  const looksJson = t.startsWith("{") || t.includes('"edits"');
  return { message: looksJson ? "" : t, need: [], ops: empty, truncated: looksJson };
}

/** need に書かれた名前を、プロジェクトの実際のパスに合わせる */
function resolveNeeds(files: Files, need: string[]): string[] {
  const paths = [...files.keys()];
  const out: string[] = [];
  for (const raw of need.slice(0, 10)) {
    const n = raw.trim().replace(/^\.?\/+/, "");
    if (!n) continue;
    if (files.has(n)) {
      out.push(n);
      continue;
    }
    out.push(...paths.filter((p) => p.endsWith(`/${n}`) || p.split("/").pop() === n).slice(0, 2));
  }
  return [...new Set(out)];
}

/* ---------- 変更の適用（置き換え） ---------- */

/** 変更案を、今のファイルに当てる。変更の前後と、当てはまらなかった理由を返す */
export function applyOps(base: Files, ops: ProposalOps): { files: Files; changes: Change[]; errors: string[] } {
  const next: Files = new Map(base);
  const errors: string[] = [];
  const touched = new Set<string>();

  for (const c of ops.creates) {
    if (!safeRel(c.path)) {
      errors.push(`${c.path}: 使えないパスです`);
      continue;
    }
    next.set(c.path, c.content);
    touched.add(c.path);
  }
  for (const e of ops.edits) {
    const cur = next.get(e.path);
    if (cur === undefined) {
      errors.push(`${e.path}: ファイルが見つかりません`);
      continue;
    }
    if (!e.search) {
      errors.push(`${e.path}: 変更する場所が書かれていません`);
      continue;
    }
    const n = cur.split(e.search).length - 1;
    if (n === 0) {
      errors.push(`${e.path}: 変更前の文字が見つかりませんでした`);
      continue;
    }
    if (n > 1) {
      errors.push(`${e.path}: 変更前の文字が${n}か所あります（もう少し長く書く必要があります）`);
      continue;
    }
    next.set(e.path, cur.replace(e.search, () => e.replace));
    touched.add(e.path);
  }

  const changes: Change[] = [];
  for (const path of touched) {
    const before = base.get(path) ?? "";
    const after = next.get(path) ?? "";
    if (before !== after) changes.push({ path, isNew: !base.has(path), before, after });
  }
  return { files: next, changes, errors };
}

/* ---------- 1回の依頼を実行する ---------- */

export type CodeTurn = {
  message: string;
  ops: ProposalOps;
  changes: Change[];
  errors: string[];
  truncated: boolean;
};

/**
 * 依頼を AI に渡し、必要なら足りないファイルを読み直して、変更案を返す。
 * 変更はまだプロジェクトに当てない（ユーザーが「適用する」を押したときに当てる）。
 */
export async function runCodeTurn(o: {
  route: Route;
  model: string;
  name: string;
  files: Files;
  request: string;
  history: string;
  signal?: AbortSignal;
  onStatus?: (t: string) => void;
}): Promise<CodeTurn> {
  const pinned = new Set<string>();
  let reply: Reply = { message: "", need: [], ops: { edits: [], creates: [] }, truncated: false };

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    let raw = "";
    await streamChat({
      route: o.route,
      model: o.model,
      messages: [
        { role: "system", content: CODE_SYSTEM },
        { role: "user", content: buildPrompt(o, pinned) },
      ],
      // 考える分が 800 トークンの上限を食わないよう、低くする
      reasoningEffort: "low",
      signal: o.signal,
      onText: (t) => {
        raw += t;
      },
      onReasoning: () => {},
    });
    reply = parseCodeReply(raw);
    const more = resolveNeeds(o.files, reply.need).filter((p) => !pinned.has(p));
    if (more.length === 0 || round === MAX_ROUNDS) break;
    more.forEach((p) => pinned.add(p));
    o.onStatus?.(`関係するファイルを読んでいます（${more.length}件）…`);
  }

  const applied = applyOps(o.files, reply.ops);
  let message = reply.message;
  if (reply.truncated) message = "⚠ 返答が途中で切れました。依頼を小さく分けて、もう一度お試しください";
  else if (!message && reply.need.length) message = "必要なファイルを見つけられませんでした。ファイル名を書き添えて、もう一度お試しください";
  return { message, ops: reply.ops, changes: applied.changes, errors: applied.errors, truncated: reply.truncated };
}
