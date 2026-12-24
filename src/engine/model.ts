/*
 * モデルの設定。s1 と s1 Pro Max は別のモデルで、それぞれ別にダウンロードします。
 * repo が null のモデルは「準備中」として、ダウンロードできません。
 */
export type ModelId = "s1" | "promax";

export type ModelDef = {
  id: ModelId;
  label: string;
  /** Hugging Face のリポジトリ名（ダウンロード元）。未設定なら null */
  repo: string | null;
  rev: string;
  desc: string;
};

export const MODELS: ModelDef[] = [
  { id: "s1", label: "s1", repo: "senninsugar1/senninai-en", rev: "main", desc: "ふつうに使えるモデル" },
  { id: "promax", label: "s1 Pro Max", repo: null, rev: "main", desc: "より丁寧に答えるモデル" },
];

/** モデルごとに必要なファイル（どちらも同じ形式） */
export const FILES = [
  "config.json",
  "generation_config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "onnx/decoder_model_merged_q4.onnx",
];

export const CACHE_NAME = "transformers-cache";

export const modelDef = (id: ModelId): ModelDef => MODELS.find((m) => m.id === id) ?? MODELS[0];

/** 選んでいるモデル（端末に保存。既定は s1） */
export const activeModelId = (): ModelId => {
  const v = localStorage.getItem("s1pm.model");
  return v === "promax" ? "promax" : "s1";
};

export const setActiveModelId = (id: ModelId) => localStorage.setItem("s1pm.model", id);

/** 今選んでいるモデル */
export const MODEL = modelDef(activeModelId());

export const fileUrl = (def: ModelDef, f: string) => `https://huggingface.co/${def.repo}/resolve/${def.rev}/${f}`;

export const SYSTEM = "You are s1, a helpful assistant. 日本語で聞かれたら日本語で、分かりやすく簡潔に答えてください。";

export const SUGGESTIONS = [
  "自己紹介してください",
  "光合成を簡単に説明して",
  "よく眠るコツを3つ教えて",
  "海についての短い詩を書いて",
];

/*
 * 返答の段階。どのモデルも、同じ4段階（slim / normal / pro / max）を使います。
 * 返答の長さと、参照する履歴の量だけが違います。既定は normal です。
 */
export type Level = { id: string; label: string; desc: string; maxNew: number; hist: number };

const PRESETS = [
  { id: "slim", name: "slim", desc: "短く手早く答えます", maxNew: 40, hist: 2 },
  { id: "normal", name: "normal", desc: "ふつうの長さで答えます", maxNew: 96, hist: 4 },
  { id: "pro", name: "pro", desc: "くわしく答えます", maxNew: 160, hist: 6 },
  { id: "max", name: "max", desc: "長く、くわしく答えます", maxNew: 256, hist: 8 },
];

/** 選んでいるモデルの段階 */
export const LEVELS: Level[] = PRESETS.map((p) => ({
  id: p.id,
  label: `${MODEL.label} ${p.name}`,
  desc: p.desc,
  maxNew: p.maxNew,
  hist: p.hist,
}));

export const DEFAULT_LEVEL = "normal";
