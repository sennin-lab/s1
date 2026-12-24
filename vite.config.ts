import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 依存は package.json に入っているものだけを使う（Tailwind などは使わない）
export default defineConfig({
  plugins: [react()],
});
