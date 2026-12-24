/* ==========================================================
   音声の文字起こし：Groq の Whisper（whisper-large-v3-turbo）へ中継する。
   サーバーのキーを使う回数は、1日 STT_LIMIT 回まで（文字起こしだけの枠）。
   ========================================================== */
import { groqKeyOf, readyDb, type DataEnv } from "./data";

export interface TranscribeEnv extends DataEnv {
  GROQ_API_KEY?: string;
}

const STT = "https://api.groq.com/openai/v1/audio/transcriptions";
const MODEL = "whisper-large-v3-turbo";
const STT_LIMIT = 30;
const MAX_FILE = 20 * 1024 * 1024;

const dayOf = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function takeSttRun(env: TranscribeEnv, sub: string): Promise<boolean> {
  const db = await readyDb(env);
  const rs = await db.execute({
    sql: `INSERT INTO usage_daily (sub, day, count) VALUES (?, ?, 1)
          ON CONFLICT(sub, day) DO UPDATE SET count = count + 1 WHERE usage_daily.count < ?
          RETURNING count`,
    args: [sub, `${dayOf()}:stt`, STT_LIMIT],
  });
  return rs.rows.length > 0;
}

/** POST /api/transcribe（multipart: file, source, language） */
export async function handleTranscribe(req: Request, env: TranscribeEnv, sub: string): Promise<Response> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > MAX_FILE + 1_000_000) return json({ error: { message: "音声ファイルが大きすぎます（20MBまで）" } }, 413);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json({ error: { message: "音声を読み取れませんでした" } }, 400);
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return json({ error: { message: "音声がありません" } }, 400);
  if (file.size > MAX_FILE) return json({ error: { message: "音声ファイルが大きすぎます（20MBまで）" } }, 413);

  let key = "";
  if (String(form.get("source")) === "own") {
    key = (await groqKeyOf(env, sub)) ?? "";
    if (!key) return json({ error: { message: "保存された自分のAPIキーがありません。設定から登録してください" } }, 400);
  } else {
    if (!(await takeSttRun(env, sub))) {
      return json({ error: { message: `今日の文字起こし（無料枠${STT_LIMIT}回）を使い切りました。明日また使えます` } }, 429);
    }
    key = env.GROQ_API_KEY ?? "";
    if (!key) return json({ error: { message: "運営のAPIキーが設定されていません" } }, 503);
  }

  const out = new FormData();
  out.append("file", file, file.name || "audio.webm");
  out.append("model", MODEL);
  out.append("response_format", "json");
  const lang = String(form.get("language") ?? "");
  if (lang) out.append("language", lang);

  const up = await fetch(STT, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: out });
  return new Response(up.body, {
    status: up.status,
    headers: { "Content-Type": up.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" },
  });
}
