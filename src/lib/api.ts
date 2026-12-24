/* ==========================================================
   AI との通信（s1：ブラウザ内で動くモデル）・添付ファイルの読み込み。
   Groq・仙人アカウントの中継は使いません。
   ========================================================== */
import type { Att, Msg } from "./store";
import { DEFAULT_LEVEL, LEVELS, SYSTEM } from "../engine/model";
import { generate } from "../engine/client";

/* 段階（slim / normal / pro / max / Pro Max）。model にはその段階の id が入る */
export const MODES = LEVELS.map((l) => ({ label: l.label, desc: l.desc, model: l.id, reasoning: false }));

/** 画像を読めるモデル（s1 では未対応） */
export const VISION_MODEL = "";
export const MAX_OUTPUT_TOKENS = 256;
export const DEFAULT_SYSTEM = SYSTEM;
const MAX_IMAGES = 5;

type ImagePart = { type: "image_url"; image_url: { url: string } };
type TextPart = { type: "text"; text: string };
export type ApiMsg = { role: "system" | "user" | "assistant"; content: string | Array<TextPart | ImagePart> };

/** 送り先（ブラウザ内なので常にこの端末）。型だけ残している */
export type Route = { apiKey: string; source: "own" | "server" };
export const routeOf = (_s: { apiKey: string; source: "own" | "server" }): Route => ({ apiKey: "", source: "own" });

/** ブラウザ内では鍵は使わないので、いつも使える扱い */
export async function checkKey(_apiKey: string): Promise<true> {
  return true;
}

const plainOf = (c: ApiMsg["content"]) =>
  typeof c === "string" ? c : c.filter((p): p is TextPart => p.type === "text").map((p) => p.text).join("\n");

const levelOf = (id: string) => LEVELS.find((l) => l.id === id) ?? LEVELS.find((l) => l.id === DEFAULT_LEVEL)!;

/** 返答を少しずつ受け取る */
export async function streamChat(opts: {
  route: Route;
  model: string;
  messages: ApiMsg[];
  reasoning?: boolean;
  reasoningEffort?: "low" | "medium" | "high";
  signal?: AbortSignal;
  onText: (t: string) => void;
  onReasoning: (t: string) => void;
}): Promise<void> {
  const l = levelOf(opts.model);
  await generate(
    opts.messages.map((m) => ({ role: m.role, content: plainOf(m.content) })),
    { maxNew: l.maxNew, hist: l.hist },
    opts.onText,
  );
}

/** 一度だけ、まとめて答えをもらう（タイトル作成など） */
export async function completeOnce(_route: Route, model: string, messages: ApiMsg[], maxTokens = 60): Promise<string> {
  const l = levelOf(model);
  let out = "";
  await generate(
    messages.map((m) => ({ role: m.role, content: plainOf(m.content) })),
    { maxNew: Math.min(maxTokens, l.maxNew), hist: 2 },
    (t) => {
      out += t;
    },
  );
  return out.trim();
}

/** 会話の内容から、AI に短いタイトルを付けてもらう */
export async function makeTitle(route: Route, model: string, userText: string, replyText: string): Promise<string> {
  const prompt: ApiMsg[] = [
    {
      role: "system",
      content:
        "次の会話に、内容が分かる日本語の短いタイトルを付けてください。15文字以内で、タイトルの文字だけを出力してください。記号や引用符、句読点は使わないでください。",
    },
    {
      role: "user",
      content: `ユーザー: ${userText.slice(0, 300)}\nアシスタント: ${replyText.slice(0, 300)}`,
    },
  ];
  const raw = await completeOnce(route, model, prompt, 40);
  return raw
    .split("\n")[0]
    .replace(/^["'「『【]+|["'」』】]+$/g, "")
    .replace(/[。．.!！?？]+$/g, "")
    .trim()
    .slice(0, 20);
}

/* ---------- 添付ファイル ---------- */

const TEXT_FILE = /\.(txt|md|csv|tsv|json|js|jsx|ts|tsx|html|css|py|java|c|cpp|go|rs|xml|yml|yaml|log|sql|sh)$/i;
const MAX_TEXT = 60000;

function readImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      // 画像の細部が読めるよう、長い辺は1536pxまで残す
      const scale = Math.min(1, 1536 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.9));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("画像を読み込めませんでした"));
    };
    img.src = url;
  });
}

/** 選んだファイルを、送れる形（画像は縮小したデータ、テキストは中身）にする */
/* 画像は種類（MIME）が空のこともある（カメラで撮った写真など）ので、拡張子でも見る */
const IMAGE_FILE = /\.(jpe?g|png|gif|webp|heic|heif|bmp)$/i;

export async function readAttachment(file: File, id: number): Promise<Att> {
  if (file.type.startsWith("image/") || (!file.type && IMAGE_FILE.test(file.name))) {
    return { id, name: file.name, kind: "image", url: await readImage(file) };
  }
  if (file.type.startsWith("text/") || TEXT_FILE.test(file.name)) {
    const text = (await file.text()).slice(0, MAX_TEXT);
    return { id, name: file.name, kind: "file", text };
  }
  // PDF などは中身を読めないので、ファイル名だけ伝える
  return { id, name: file.name, kind: "file" };
}

/* ---------- 会話をAPIの形に変換 ---------- */

function textOf(m: Msg): string {
  let t = m.text;
  if (m.reply) t = `（「${m.reply.text}」への返信）\n${t}`;
  (m.atts ?? []).forEach((a) => {
    if (a.kind === "file") {
      t += a.text ? `\n\n--- ${a.name} ---\n${a.text}` : `\n\n[添付ファイル: ${a.name}（中身は読み取れません）]`;
    }
  });
  return t;
}

/**
 * 会話履歴を API 用に変換する。
 * 画像は「最後に画像を送った発言」の分だけを送る（最大5枚）。画像があれば hasImage を返す。
 */
export function toApiMessages(system: string, history: Msg[]): { messages: ApiMsg[]; hasImage: boolean } {
  const recent = history.filter((m) => !m.error && (m.text || (m.atts && m.atts.length))).slice(-30);
  const hasImgAtt = (m: Msg) => (m.atts ?? []).some((a) => a.kind === "image" && !!a.url);
  let lastImg = -1;
  for (let i = recent.length - 1; i >= 0; i--) {
    if (recent[i].role === "user" && hasImgAtt(recent[i])) {
      lastImg = i;
      break;
    }
  }
  let hasImage = false;
  const messages: ApiMsg[] = [{ role: "system", content: system }];
  recent.forEach((m, i) => {
    const text = textOf(m);
    if (i === lastImg) {
      const imgs = (m.atts ?? []).filter((a) => a.kind === "image" && a.url).slice(0, MAX_IMAGES);
      hasImage = true;
      messages.push({
        role: "user",
        content: [
          { type: "text", text: text || "この画像について教えてください" },
          ...imgs.map((a) => ({ type: "image_url" as const, image_url: { url: a.url! } })),
        ],
      });
      return;
    }
    const note = m.role === "user" && hasImgAtt(m) ? "\n[過去に添付した画像は省略されています]" : "";
    messages.push({ role: m.role, content: text + note });
  });
  return { messages, hasImage };
}
