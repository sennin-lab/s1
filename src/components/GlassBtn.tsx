/* ==========================================================
   ボタン。Liquid Glass 表示のときだけ、キット（GlassLayer）でガラスに描く。
   標準表示では今までどおりの <button> になる（見た目も動きも変わらない）。
   ========================================================== */
import type { ButtonHTMLAttributes } from "react";
import { useContext } from "react";
import { GlassCtx } from "../context";
import { GlassLayer } from "./liquid-glass/glass-layer";

export function GlassBtn({ children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const glass = useContext(GlassCtx);
  return (
    <button {...rest} data-glass-host={glass ? "" : undefined}>
      {glass && <GlassLayer material="clear" />}
      {children}
    </button>
  );
}
