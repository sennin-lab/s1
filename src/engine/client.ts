/* ==========================================================
   s1 エンジン（ブラウザ内推論）との通信。
   Worker は1つだけ作り、返答は順番に1件ずつ処理する。
   ========================================================== */

type Preset = { maxNew: number; hist: number };

let worker: Worker | null = null;
let loaded = false;
let loadPromise: Promise<void> | null = null;
let loadRes: (() => void) | null = null;
let loadRej: ((e: Error) => void) | null = null;
let active: { onToken: (t: string) => void; res: () => void; rej: (e: Error) => void } | null = null;
let chain: Promise<void> = Promise.resolve();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL("./s1.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent) => {
      const d = e.data;
      if (d.type === "ready") {
        loaded = true;
        loadRes?.();
        loadRes = loadRej = null;
      } else if (d.type === "token") {
        active?.onToken(d.text);
      } else if (d.type === "done") {
        const a = active;
        active = null;
        a?.res();
      } else if (d.type === "error") {
        const err = new Error(d.message);
        if (active) {
          const a = active;
          active = null;
          a.rej(err);
        } else {
          loadRej?.(err);
          loadRes = loadRej = null;
          loadPromise = null;
        }
      }
    };
  }
  return worker;
}

export const isEngineReady = () => loaded;

/** モデルを読み込む（保存済みのファイルを使う） */
export function loadEngine(repo: string, device: "wasm" | "webgpu"): Promise<void> {
  if (loaded) return Promise.resolve();
  if (!loadPromise) {
    loadPromise = new Promise<void>((res, rej) => {
      loadRes = res;
      loadRej = rej;
    });
    getWorker().postMessage({ type: "load", repo, device });
  }
  return loadPromise;
}

/** 返答を作る。少しずつ onToken に渡す */
export function generate(
  messages: { role: string; content: string }[],
  preset: Preset,
  onToken: (t: string) => void,
): Promise<void> {
  const run = () =>
    new Promise<void>((res, rej) => {
      if (!loaded) {
        rej(new Error("モデルがまだ読み込まれていません"));
        return;
      }
      active = { onToken, res, rej };
      getWorker().postMessage({ type: "generate", messages, preset });
    });
  const p = chain.then(run, run);
  chain = p.then(
    () => {},
    () => {},
  );
  return p;
}
