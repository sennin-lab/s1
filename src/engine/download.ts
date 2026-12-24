/* ==========================================================
   モデルのダウンロード（ファイルを順に1つずつ、Cache に保存）。
   モデルごとに別々に保存するので、s1 と s1 Pro Max を別々に入れられる。
   保存済みならオフラインでも読み込める。
   ========================================================== */
import { CACHE_NAME, FILES, type ModelDef, fileUrl } from "./model";

export type DlItem = { file: string; state: "waiting" | "downloading" | "done" | "error"; got: number; total: number };

export async function isModelCached(def: ModelDef): Promise<boolean> {
  if (!def.repo || !("caches" in window)) return false;
  const cache = await caches.open(CACHE_NAME);
  for (const f of FILES) if (!(await cache.match(fileUrl(def, f)))) return false;
  return true;
}

export async function downloadModel(def: ModelDef, onQueue: (q: DlItem[]) => void): Promise<void> {
  if (!def.repo) throw new Error("準備中のモデルです");
  const q: DlItem[] = FILES.map((f) => ({ file: f, state: "waiting", got: 0, total: 0 }));
  const emit = () => onQueue(q.map((i) => ({ ...i })));
  emit();
  const cache = await caches.open(CACHE_NAME);
  for (let i = 0; i < FILES.length; i++) {
    const url = fileUrl(def, FILES[i]);
    if (await cache.match(url)) {
      q[i].state = "done";
      emit();
      continue;
    }
    q[i].state = "downloading";
    emit();
    try {
      const res = await fetch(url);
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const total = Number(res.headers.get("content-length")) || 0;
      const reader = res.body.getReader();
      const parts: Uint8Array[] = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got += value.byteLength;
        q[i].got = got;
        q[i].total = total;
        emit();
      }
      await cache.put(
        url,
        new Response(new Blob(parts as BlobPart[]), {
          headers: { "Content-Type": res.headers.get("Content-Type") ?? "application/octet-stream" },
        }),
      );
      q[i].state = "done";
      q[i].total = total || got;
      emit();
    } catch (err) {
      q[i].state = "error";
      emit();
      throw err;
    }
  }
}
