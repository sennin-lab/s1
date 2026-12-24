import JSZip from "jszip";
import { applyOps, CONTEXT_CHARS, parseCodeReply, projectFromZip, runCodeTurn, filesOf, type StoredProject } from "../src/lib/project";

let failures = 0;
const ok = (cond: unknown, name: string, extra?: unknown) => {
  if (cond) console.log("PASS", name);
  else { failures++; console.log("FAIL", name, extra ?? ""); }
};

// 1. parseCodeReply
{
  const p = parseCodeReply('説明です。{"message":"直しました","edits":[{"path":"src/a.ts","search":"x","replace":"y"}],"create":[]}');
  ok(p.ops.edits.length === 1 && p.message === "直しました" && !p.truncated, "parse: edits with leading prose");
  const q = parseCodeReply("こんにちは。ここは質問への答えです。");
  ok(q.message.startsWith("こんにちは") && q.ops.edits.length === 0 && !q.truncated, "parse: plain prose becomes message");
  const t = parseCodeReply('{"message":"途中","edits":[{"path":"a.ts","search":"abc');
  ok(t.truncated && t.ops.edits.length === 0, "parse: truncated JSON is flagged");
  const n = parseCodeReply('{"need":["src/a.ts", "b.ts"]}');
  ok(n.need.length === 2 && n.ops.edits.length === 0, "parse: need list");
  const bad = parseCodeReply('{"edits":[{"path":"a.ts","search":1}]}');
  ok(bad.ops.edits.length === 0, "parse: invalid edit items are dropped");
}

// 2. applyOps
{
  const base = new Map([["src/a.ts", "const a = 1;\nconst b = 2;\n"]]);
  const r1 = applyOps(base, { edits: [{ path: "src/a.ts", search: "const b = 2;", replace: "const b = 3;" }], creates: [] });
  ok(r1.changes.length === 1 && r1.files.get("src/a.ts") === "const a = 1;\nconst b = 3;\n" && r1.errors.length === 0, "apply: single match");
  const r2 = applyOps(base, { edits: [{ path: "src/a.ts", search: "nothing", replace: "x" }], creates: [] });
  ok(r2.errors.length === 1 && r2.changes.length === 0, "apply: no match is reported");
  const dup = new Map([["a.ts", "x\nx\n"]]);
  const r3 = applyOps(dup, { edits: [{ path: "a.ts", search: "x", replace: "y" }], creates: [] });
  ok(r3.errors.length === 1 && r3.files.get("a.ts") === "x\nx\n", "apply: multiple matches are refused");
  const r4 = applyOps(base, { edits: [{ path: "src/a.ts", search: "const a = 1;", replace: "const a = '$&$1';" }], creates: [] });
  ok(r4.files.get("src/a.ts")!.startsWith("const a = '$&$1';"), "apply: $ patterns are literal");
  const r5 = applyOps(base, { edits: [{ path: "new.ts", search: "export", replace: "y" }], creates: [{ path: "new.ts", content: "export const z = 1;\n" }] });
  ok(r5.files.get("new.ts") === "y const z = 1;\n" && r5.errors.length === 0, "apply: create runs before edit (edit then applies to it)");
  const r6 = applyOps(base, { edits: [], creates: [{ path: "../evil.ts", content: "x" }] });
  ok(r6.errors.length === 1 && !r6.files.has("../evil.ts"), "apply: path traversal refused");
}

// 3. projectFromZip
{
  const z = new JSZip();
  z.file("repo-abc123/src/a.ts", "export const a = 1;\n");
  z.file("repo-abc123/node_modules/x/index.js", "bad");
  z.file("repo-abc123/logo.png", "PNGDATA");
  z.file("repo-abc123/bin.dat", "ab\u0000cd");
  z.folder("repo-abc123/empty");
  const blob = new Blob([await z.generateAsync({ type: "uint8array" })]);
  const p = await projectFromZip(blob, "repo");
  ok(p.files.length === 1 && p.files[0][0] === "src/a.ts", "zip: strips top folder, skips node_modules/binary", p.files);
  ok(p.skipped === 3, "zip: skipped count", p.skipped);
}

// 4. runCodeTurn with a big project and a mocked model API
const sse = (content: string) =>
  `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n`;

const sent: string[] = [];
const replies: string[] = [];
(globalThis as any).fetch = async (_url: string, init: { body: string }) => {
  const body = JSON.parse(init.body);
  sent.push(body.messages[1].content);
  const reply = replies.shift() ?? '{"message":"","edits":[],"create":[]}';
  return new Response(sse(reply), { status: 200, headers: { "content-type": "text/event-stream" } });
};

{
  const files = new Map<string, string>();
  for (let i = 0; i < 400; i++) {
    files.set(`src/file${i}.ts`, `// file ${i}\n` + "export const v = 'filler';\n".repeat(300) + `export const target${i} = ${i};\n`);
  }
  // 巨大な1ファイル（window 表示の確認）
  files.set("src/huge.ts", Array.from({ length: 20000 }, (_, i) => `line ${i} foo`).join("\n") + "\nconst marker = 'needle_here';\n");
  const total = [...files.values()].reduce((s, v) => s + v.length, 0);
  console.log("  project size chars:", total, "files:", files.size);

  replies.push('{"message":"file12 を直します","edits":[{"path":"src/file12.ts","search":"export const target12 = 12;","replace":"export const target12 = 120;"}],"create":[]}');
  sent.length = 0;
  const r = await runCodeTurn({
    route: { apiKey: "", source: "server" },
    model: "openai/gpt-oss-20b",
    name: "big",
    files,
    request: "src/file12.ts の target12 を 120 に直して",
    history: "",
  });
  const prompt = sent[0];
  ok(sent.length === 1, "turn: one call when no need");
  ok(prompt.includes("===== FILE: src/file12.ts ====="), "turn: named file is included first");
  ok(prompt.length < CONTEXT_CHARS + 8000, "turn: prompt stays within budget", prompt.length);
  ok(r.changes.length === 1 && r.changes[0].after.includes("target12 = 120"), "turn: edit proposed and applied in memory");
  ok(r.errors.length === 0 && r.message === "file12 を直します", "turn: message returned");
  console.log("  prompt chars:", prompt.length);

  // need 経由で、載っていないファイルを読み直す
  sent.length = 0;
  replies.push('{"need":["huge.ts"]}');
  replies.push('{"message":"marker を見ました","edits":[],"create":[]}');
  const r2 = await runCodeTurn({
    route: { apiKey: "", source: "server" },
    model: "m",
    name: "big",
    files,
    request: "huge.ts の needle_here はどこ？",
    history: "",
  });
  ok(sent.length === 2, "need: second round happens", sent.length);
  ok(sent[1].includes("===== FILE: src/huge.ts =====") && sent[1].includes("中略"), "need: huge file shown as windows in round 2");
  ok(sent[1].includes("needle_here"), "need: matching line kept in window");
  ok(r2.message === "marker を見ました", "need: final message");

  // 途中で切れた返答
  sent.length = 0;
  replies.push('{"message":"途中","edits":[{"path":"src/file1.ts","search":"abc');
  const r3 = await runCodeTurn({ route: { apiKey: "", source: "server" }, model: "m", name: "x", files, request: "質問", history: "" });
  ok(r3.truncated && r3.message.startsWith("⚠"), "turn: truncated reply is reported");
}

// 5. filesOf round trip
ok(filesOf({ files: [["a", "1"]] } as unknown as StoredProject).get("a") === "1", "filesOf");

console.log(failures === 0 ? "ALL PASSED" : `${failures} FAILED`);
process.exit(failures ? 1 : 0);
