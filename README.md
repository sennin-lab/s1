# Liquid Glass UI — 組み込みキット

Liquid Glass の部品（React 19 + Tailwind CSS v4）を、ほかのアプリに組み込みやすい形にまとめたものです。
部品のソースと全デモは元のリポジトリ（https://github.com/bilalgursen/liquid-glass、MIT）から、一切書き換えずに取り込んでいます。

## 中身

```
liquid-glass-kit/
├─ src/
│  ├─ components/liquid-glass/   部品本体（これを自分のアプリにコピーする）
│  ├─ docs/demos/                全デモ（使い方の例）
│  ├─ styles.css                 テーマ変数（ライト / ダーク）
│  ├─ kit.css                    デモページ用の背景と文字色
│  ├─ App.tsx                    全デモを並べたページ
│  └─ main.tsx                   エントリ
├─ index.html                    OS のダーク / ライトに合わせる初期化を含む
├─ vite.config.ts                @/ エイリアス、Tailwind、React
├─ tsconfig.json
├─ package.json
└─ standalone/                   1 ファイルで開ける HTML（インストール不要）
   ├─ liquid-glass-all-components.html
   └─ rangeslider.html
```

## 既存のアプリへの組み込み手順

1. **部品をコピーする**
   `src/components/liquid-glass/` をそのまま自分のプロジェクトの `src/components/` 以下にコピーします。ファイルは書き換えないでください。

2. **依存を入れる**（ここに書いたバージョンは、元のリポジトリと同じです）
   ```bash
   npm install react@^19.2.8 react-dom@^19.2.8 @ui-sdk/core@0.1.0-beta.13 @ui-sdk/react@0.1.0-beta.13 @hugeicons/react@^1.1.10 @hugeicons/core-free-icons@^4.4.0
   npm install -D tailwindcss@^4.3.3 @tailwindcss/vite@^4.3.3
   ```
   `@ui-sdk` はベータ版なので、バージョンを固定してください。

3. **テーマ変数を読み込む**
   `src/styles.css` をアプリの CSS に取り込みます。`@import 'tailwindcss';` を含むので、Tailwind の設定もこのファイルで済みます。

4. **`@/` エイリアスを設定する**
   部品の中の import は `@/components/...` の形を使うので、`vite.config.ts` と `tsconfig.json` の両方で `@/` を `src/` に向けてください。Next.js などを使う場合は、同じ意味の paths 設定を入れてください。

5. **OS のテーマに合わせる**
   `index.html` の `<head>` にある短いスクリプトを、そのままアプリの `<head>` に入れます。
   これは `<html data-theme>` を OS の設定（`prefers-color-scheme`）に合わせ、描画の前に設定します。部品はこの属性を見て配色を決めます。

6. **部品を使う**
   ```tsx
   import { useState } from 'react'
   import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider'
   import { GlassButton } from '@/components/liquid-glass/glass-button'

   export default function Example() {
     const [volume, setVolume] = useState(60)
     return (
       <div className="flex flex-col gap-4 w-full max-w-sm">
         <RangeSlider label="Volume" value={volume} onChange={setVolume} />
         <GlassButton>保存</GlassButton>
       </div>
     )
   }
   ```
   各部品の使い方は `src/docs/demos/` の対応するファイルを見てください。`src/components/liquid-glass/index.ts` にある部品もまとめて import できます。

## このプロジェクトを動かす

```bash
npm install
npm run dev        # 開発サーバー
npm run build      # 本番ビルド（dist/ に出力）
npm run typecheck  # 型チェック
```

`standalone/` の HTML は、ブラウザで直接開くだけで動きます。外部のサーバーや npm は不要です。

## 注意

- `src/components/liquid-glass/` は WebGL2 を使います。WebGL2 が使えない環境では、通常の CSS の見た目に切り替わります。
- デモの文言、データ、リンクは例です。自分のアプリでは書き換えてください。
- ライセンスは MIT です（`LICENSE`）。

