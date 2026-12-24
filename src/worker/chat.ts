/* ==========================================================
   AI の応答を Groq から中継する /api/chat。
   - 自分の Groq APIキーを保存している人は、そのキーを使い、回数制限はない
   - それ以外は、運営のキー（GROQ_API_KEY）を、1日 FREE_LIMIT 回まで使える
   日付は日本時間で数える。
   ========================================================== */
import { groqKeyOf, readyDb, type DataEnv } from "./data";

export interface ChatEnv extends DataEnv {
  /** wrangler secret put GROQ_API_KEY（運営のキー） */
  GROQ_API_KEY?: string;
}

const GROQ = "https://api.groq.com/openai/v1/chat/completions";
const FREE_LIMIT = 5;
/** 画像を読むモデル（画像つきの送信だけで使う） */
const VISION_MODEL = "qwen/qwen3.8-27b";
/** 返答の上限（トークン）。Groq の出力上限（OTPM）を超えないよう、必ずこの値以下にする */
const MAX_OUTPUT_TOKENS = 800;
const MAX_BODY = 8_000_000;
/** 中継を許可するモデル（クライアントから任意のモデルを使わせない） */
const ALLOWED_MODELS = ["openai/gpt-oss-20b", "openai/gpt-oss-120b", VISION_MODEL];

const dayOf = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

/** 今日の無料回数を1つ使う。上限に達していたら false */
async function takeFreeRun(env: ChatEnv, sub: string): Promise<boolean> {
  const db = await readyDb(env);
  const rs = await db.execute({
    sql: `INSERT INTO usage_daily (sub, day, count) VALUES (?, ?, 1)
          ON CONFLICT(sub, day) DO UPDATE SET count = count + 1 WHERE usage_daily.count < ?
          RETURNING count`,
    args: [sub, dayOf(), FREE_LIMIT],
  });
  return rs.rows.length > 0;
}

/** 今日の利用状況（アカウントの画面で表示する） */
export async function accountStatus(env: ChatEnv, sub: string): Promise<{ used: number; limit: number; ownKey: boolean }> {
  const db = await readyDb(env);
  const u = await db.execute({ sql: "SELECT count FROM usage_daily WHERE sub = ? AND day = ?", args: [sub, dayOf()] });
  const k = await db.execute({ sql: "SELECT groq_key_enc FROM user_settings WHERE sub = ?", args: [sub] });
  return {
    used: Number(u.rows[0]?.count ?? 0),
    limit: FREE_LIMIT,
    ownKey: !!k.rows[0]?.groq_key_enc,
  };
}

/** POST /api/chat：Groq へ中継する（ストリーミングはそのまま返す） */
export async function handleChat(req: Request, env: ChatEnv, sub: string): Promise<Response> {
  const text = await req.text();
  if (text.length > MAX_BODY) return json({ error: { message: "送信内容が大きすぎます" } }, 413);

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: { message: "不正なリクエストです" } }, 400);
  }
  const model = String(body.model ?? "");
  if (!ALLOWED_MODELS.includes(model) || !Array.isArray(body.messages)) {
    return json({ error: { message: "不正なリクエストです" } }, 400);
  }

  const stream = body.stream !== false;
  const payload: Record<string, unknown> = { model, messages: body.messages, stream, temperature: 0.7 };
  // 指定がなければ上限を入れ、指定があっても上限を超えないようにする
  const asked = typeof body.max_tokens === "number" ? body.max_tokens : MAX_OUTPUT_TOKENS;
  payload.max_tokens = Math.min(asked, MAX_OUTPUT_TOKENS);
  if (body.reasoning_format === "parsed") payload.reasoning_format = "parsed";
  // 考える量（gpt-oss）。コード編集は、考える分が上限（max_tokens）を使わないように低くする
  if (["low", "medium", "high"].includes(String(body.reasoning_effort))) payload.reasoning_effort = body.reasoning_effort;

  // 利用先：own は保存した自分のキー（制限なし）、server は運営のキー（1日の無料回数）
  let key = "";
  if (body.source === "own") {
    key = (await groqKeyOf(env, sub)) ?? "";
    if (!key) return json({ error: { message: "保存された自分のAPIキーがありません。設定から登録してください" } }, 400);
  } else {
    // 運営のキーを数えるのは、ストリーミングの応答（チャット・音声）だけ。タイトル作成などは数えない
    if (stream && !(await takeFreeRun(env, sub))) {
      return json(
        { error: { message: `今日の無料回数（${FREE_LIMIT}回）を使い切りました。明日また使えます。自分のGroq APIキーを使うと、制限なく使えます` } },
        429,
      );
    }
    key = env.GROQ_API_KEY ?? "";
    if (!key) return json({ error: { message: "運営のAPIキーが設定されていません" } }, 503);
  }

  const up = await fetch(GROQ, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return new Response(up.body, {
    status: up.status,
    headers: { "Content-Type": up.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" },
  });
}
