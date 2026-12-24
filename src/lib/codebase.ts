/* ==========================================================
   zip のプロジェクトを読み書きし、AI への依頼文と変更案を扱う
   ========================================================== */
import JSZip from "jszip";

export type Files = Map<string, string>;

/** AI が返した変更案の1件 */
export type Edit = { path: string; content: string; isNew: boolean; before: string };

const SKIP = /(^|\/)(node_modules|\.git|dist|build|\.next|coverage)(\/|$)/;
const BINARY = /\.(png|jpe?g|gif|webp|ico|pdf|zip|woff2?|ttf|otf|mp3|mp4|webm|wav|ogg|exe|dll|so|bin|lock)$/i;
const MAX_FILE = 300_000;
const MAX_TOTAL = 3_000_000;
const MAX_CONTEXT = 60_000;

/** zip を読み、テキストのファイルだけを取り出す */
export async function loadZip(file: File): Promise<{ files: Files; skipped: number }> {
  const zip = await JSZip.loadAsync(file);
  const files: Files = new Map();
  let total = 0;
  let skipped = 0;
  for (const f of Object.values(zip.files)) {
    if (f.dir) continue;
    const p = f.name;
    if (SKIP.test(p) || BINARY.test(p)) {
      skipped++;
      continue;
    }
    const text = await f.async("string");
    if (text.length > MAX_FILE || text.includes("\u0000") || total + text.length > MAX_TOTAL) {
      skipped++;
      continue;
    }
    total += text.length;
    files.set(p, text);
  }
  return { files, skipped };
}

/** 変更後の内容を書き出す zip */
export async function exportZip(files: Files): Promise<Blob> {
  const z = new JSZip();
  files.forEach((content, path) => z.file(path, content));
  return z.generateAsync({ type: "blob" });
}

/**
 * AI に渡す文脈を作る。依頼文にファイル名が出てくるものを先に入れ、
 * 上限（約6万文字）に収まる分だけ全文を入れる。
 */
export function buildContext(files: Files, request: string): string {
  const paths = [...files.keys()].sort();
  const tree = paths.slice(0, 400).join("\n") + (paths.length > 400 ? `\n…ほか${paths.length - 400}件` : "");
  const mentioned = paths.filter((p) => request.includes(p) || request.includes(p.split("/").pop() ?? "\u0000"));
  const order = [...mentioned, ...paths.filter((p) => !mentioned.includes(p))];

  let out = `# ファイル一覧\n${tree}\n`;
  for (const p of order) {
    const block = `\n===== FILE: ${p} =====\n${files.get(p) ?? ""}\n`;
    if (out.length + block.length > MAX_CONTEXT) continue;
    out += block;
  }
  return out;
}

/** 安全なパスだけを通す（.. や絶対パスは拒否） */
const safePath = (p: string) => !!p && !p.startsWith("/") && !p.includes("\\") && !p.split("/").includes("..") && !SKIP.test(p);

/** AI の返答から、説明と変更ファイルの一覧を取り出す */
export function parseEdits(text: string): { message: string; files: { path: string; content: string }[] } | null {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    const j = JSON.parse(text.slice(a, b + 1));
    const list = Array.isArray(j.files) ? j.files : [];
    return {
      message: String(j.message ?? ""),
      files: list
        .filter((f: { path?: unknown; content?: unknown }) => typeof f.path === "string" && typeof f.content === "string")
        .map((f: { path: string; content: string }) => ({ path: f.path.replace(/^\.?\/+/, ""), content: f.content }))
        .filter((f: { path: string }) => safePath(f.path)),
    };
  } catch {
    return null;
  }
}

/** 変更案をプロジェクトに反映した新しい Files を返す */
export function applyEdits(files: Files, edits: Edit[]): Files {
  const next: Files = new Map(files);
  edits.forEach((e) => next.set(e.path, e.content));
  return next;
}
