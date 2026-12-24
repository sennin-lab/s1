import { pipeline, env, TextStreamer } from
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.2";

// 配信元から読み込み、ブラウザのキャッシュを使う（index.html で保存したものを再利用）
env.allowLocalModels = false;
env.allowRemoteModels = true;
env.useBrowserCache = true;
env.backends.onnx.wasm.numThreads = 1;   // iPad Safari で安定させるため単一スレッド

const MODEL_ID = "senninsugar1/senninai-360m-ja";  // 自分のリポジトリに合わせる

// 思考レベルごとの設定（出力の長さ・参照する履歴の量）
const PRESETS = {
  slim:   { maxNew: 40,  hist: 2 },
  normal: { maxNew: 96,  hist: 4 },
  pro:    { maxNew: 160, hist: 6 },
  max:    { maxNew: 256, hist: 8 },
};

let generator = null;

self.onmessage = async (e) => {
  const { type, messages, mode } = e.data;

  if (type === "load") {
    try {
      generator = await pipeline("text-generation", MODEL_ID, {
        device: "wasm",
        dtype: "q4",
        // アップロードしたファイル名（onnx/decoder_model_merged_q4.onnx）に合わせる
        model_file_name: "decoder_model_merged",
        progress_callback: (p) => {
          if (p.status === "progress" && p.file) {
            self.postMessage({ type: "progress", text: p.file.split("/").pop() });
          }
        },
      });
      self.postMessage({ type: "ready" });
    } catch (err) {
      self.postMessage({ type: "error", message: String(err) });
    }
    return;
  }

  if (type === "generate") {
    try {
      const preset = PRESETS[mode] ?? PRESETS.normal;
      // system メッセージは常に残し、直近の履歴だけを渡す
      const trimmed = [messages[0], ...messages.slice(1).slice(-preset.hist)];

      const streamer = new TextStreamer(generator.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (text) => self.postMessage({ type: "token", text }),
      });

      await generator(trimmed, {
        max_new_tokens: preset.maxNew,
        do_sample: false,
        repetition_penalty: 1.1,
        streamer,
      });
      self.postMessage({ type: "done" });
    } catch (err) {
      self.postMessage({ type: "error", message: String(err) });
    }
  }
};
