import { pipeline, env, TextStreamer } from "@huggingface/transformers";
import { MODEL } from "./model";

env.allowLocalModels = false;
env.allowRemoteModels = true;
env.useBrowserCache = true;

const ctx = self as any;
let generator: any = null;

// ChatML 形式のプロンプトを組み立てる
function buildPrompt(messages: { role: string; content: string }[]) {
  let s = "";
  for (const m of messages) s += `<|im_start|>${m.role}\n${m.content}<|im_end|>\n`;
  return s + "<|im_start|>assistant\n";
}

ctx.onmessage = async (e: MessageEvent) => {
  const d = e.data;

  if (d.type === "load") {
    const useGPU = d.device === "webgpu";
    try {
      generator = await pipeline("text-generation", MODEL.repo, {
        device: useGPU ? "webgpu" : "wasm",
        dtype: "q4",
        model_file_name: "decoder_model_merged",
      } as any);
      ctx.postMessage({ type: "ready" });
    } catch (err) {
      generator = null;
      ctx.postMessage({ type: "error", message: String(err) });
    }
    return;
  }

  if (d.type === "generate") {
    try {
      if (!generator) throw new Error("モデルが読み込まれていません");
      const preset = d.preset ?? { maxNew: 96, hist: 4 };
      const msgs = [d.messages[0], ...d.messages.slice(1).slice(-preset.hist)];
      const streamer = new TextStreamer(generator.tokenizer, {
        skip_prompt: true,
        decode_kwargs: { skip_special_tokens: true },
        callback_function: (text: string) => ctx.postMessage({ type: "token", text }),
      });
      await generator(buildPrompt(msgs), {
        max_new_tokens: preset.maxNew,
        do_sample: false,
        repetition_penalty: 1.1,
        streamer,
      });
      ctx.postMessage({ type: "done" });
    } catch (err) {
      ctx.postMessage({ type: "error", message: String(err) });
    }
  }
};
