import { pipeline, env, TextStreamer } from
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.2";

env.allowLocalModels = false;
env.allowRemoteModels = true;
env.useBrowserCache = true;
env.backends.onnx.wasm.numThreads = 1;   // iPad Safari で安定させるため単一スレッド

const MODEL_ID = "senninsugar1/senninai-en";

// 思考レベルごとの設定（出力の長さ・参照する履歴の量）
const PRESETS = {
  slim:   { maxNew: 40,  hist: 2 },
  normal: { maxNew: 96,  hist: 4 },
  pro:    { maxNew: 160, hist: 6 },
  max:    { maxNew: 256, hist: 8 },
};

let generator = null;

// ChatML 形式のプロンプトを自分で組み立てる（tokenizer の chat_template に依存しない）
function buildPrompt(messages) {
  let s = "";
  for (const m of messages) {
    s += `<|im_start|>${m.role}\n${m.content}<|im_end|>\n`;
  }
  s += "<|im_start|>assistant\n";
  return s;
}

self.onmessage = async (e) => {
  const { type, messages, mode } = e.data;

  if (type === "load") {
    try {
      generator = await pipeline("text-generation", MODEL_ID, {
        device: "wasm",
        dtype: "q4",
        model_file_name: "decoder_model_merged",   // → onnx/decoder_model_merged_q4.onnx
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
      const trimmed = [messages[0], ...messages.slice(1).slice(-preset.hist)];
      const prompt = buildPrompt(trimmed);

      const streamer = new TextStreamer(generator.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (text) => self.postMessage({ type: "token", text }),
      });

      // 文字列のプロンプトを直接渡す（apply_chat_template を呼ばない）
      await generator(prompt, {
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
