/* ==========================================================
   テストの実行：npm test
   - engine.test.ts：プロジェクトの読み込み・返答の読み取り・変更の適用・文脈の上限（モデルAPIは偽物）
   - github.test.ts：GitHub 連携の API（GitHub は偽物、トークンの暗号化は本物）
   ========================================================== */
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const fakeData = path.join(here, "fake-data.ts");
// worker の "./data"（Turso に保存する部分）だけを、テスト用の表に差し替える
const useFakeData = {
  name: "fake-data",
  setup(b) {
    b.onResolve({ filter: /^\.\/data$/ }, () => ({ path: fakeData }));
  },
};

let failed = false;
for (const name of ["engine", "github"]) {
  const out = path.join(here, `.${name}.test.mjs`);
  await build({
    entryPoints: [path.join(here, `${name}.test.ts`)],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: out,
    plugins: [useFakeData],
    logLevel: "warning",
    banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" },
  });
  try {
    console.log(`\n== ${name}`);
    console.log(execFileSync(process.execPath, [out], { encoding: "utf8" }));
  } catch (e) {
    failed = true;
    console.log(e.stdout ?? "", e.stderr ?? "");
  } finally {
    rmSync(out, { force: true });
  }
}
process.exit(failed ? 1 : 0);
