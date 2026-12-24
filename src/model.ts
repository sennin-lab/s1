/*
 * モデルの設定。画面には表示名「s1 Pro Max」だけを出し、
 * 配布元の名前はこのファイル（ソースコード）の中にだけ置いています。
 */
export const MODEL = {
  label: "s1 Pro Max",
  repo: "senninsugar1/senninai-en",
  rev: "main",
};

export const CACHE_NAME = "transformers-cache";

export const FILES = [
  "config.json",
  "generation_config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "onnx/decoder_model_merged_q4.onnx",
];

export const fileUrl = (f: string) => `https://huggingface.co/${MODEL.repo}/resolve/${MODEL.rev}/${f}`;

export const SYSTEM = "You are s1 Pro Max, a helpful assistant. 日本語で聞かれたら日本語で、分かりやすく簡潔に答えてください。";

export const SUGGESTIONS = [
  "自己紹介してください",
  "光合成を簡単に説明して",
  "よく眠るコツを3つ教えて",
  "海についての短い詩を書いて",
];

/*
 * 返答の段階。どれも同じモデルを使い、返答の長さと参照する履歴の量が変わります。
 * 既定は normal です。
 */
export type Level = { id: string; label: string; desc: string; maxNew: number; hist: number };

export const LEVELS: Level[] = [
  { id: "slim", label: "s1 slim", desc: "短く手早く答えます", maxNew: 40, hist: 2 },
  { id: "normal", label: "s1 normal", desc: "ふつうの長さで答えます", maxNew: 96, hist: 4 },
  { id: "pro", label: "s1 pro", desc: "くわしく答えます", maxNew: 160, hist: 6 },
  { id: "max", label: "s1 max", desc: "長く、くわしく答えます", maxNew: 256, hist: 8 },
  { id: "promax", label: "s1 Pro Max", desc: "いちばん丁寧に答えます", maxNew: 256, hist: 8 },
];

export const DEFAULT_LEVEL = "normal";
