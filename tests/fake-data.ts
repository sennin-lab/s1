// テスト用：Turso の代わりに、メモリ上の表で動かす。暗号化は本物の実装をそのまま使う。
const table = new Map<string, { github_enc: string | null }>();
export const readyDb = async () => ({
  execute: async ({ sql, args }: { sql: string; args: unknown[] }) => {
    if (sql.startsWith("SELECT github_enc")) {
      const r = table.get(String(args[0]));
      return { rows: r ? [{ github_enc: r.github_enc }] : [] };
    }
    if (sql.includes("VALUES (?, NULL, ?)")) {
      table.set(String(args[0]), { github_enc: null });
      return { rows: [] };
    }
    if (sql.startsWith("INSERT INTO user_secrets")) {
      table.set(String(args[0]), { github_enc: String(args[1]) });
      return { rows: [] };
    }
    throw new Error("unexpected sql: " + sql);
  },
});
export async function sealSecret(secret: string, purpose: string, plain: string) {
  const enc = new TextEncoder();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(`${purpose}:${secret}`));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plain)));
  const out = new Uint8Array(12 + ct.length); out.set(iv, 0); out.set(ct, 12);
  return Buffer.from(out).toString("base64url");
}
export async function openSecret(secret: string, purpose: string, token: string) {
  const raw = new Uint8Array(Buffer.from(token, "base64url"));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${purpose}:${secret}`));
  const key = await crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, key, raw.slice(12)));
}
export type DataEnv = { TURSO_AUTH_TOKEN: string; SESSION_SECRET: string };
