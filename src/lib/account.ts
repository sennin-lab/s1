import type { Settings } from "./store";

/* 設定の内容を、仙人アカウント側（Turso）にも保存する */
export async function saveToAccount(s: Settings) {
  const json = { "Content-Type": "application/json" };
  try {
    await fetch("/api/settings", {
      method: "PUT",
      headers: json,
      body: JSON.stringify({
        name: s.name,
        mode: s.mode,
        speak: s.speak,
        notifyReply: s.notifyReply,
        notifyAuto: s.notifyAuto,
        saveHistory: s.saveHistory,
        plan: s.plan,
        source: s.source,
      }),
    });
    if (s.apiKey) {
      await fetch("/api/groq-key", { method: "PUT", headers: json, body: JSON.stringify({ key: s.apiKey }) });
    }
  } catch {
    /* 通信に失敗しても、この端末では使い続けられる */
  }
}
