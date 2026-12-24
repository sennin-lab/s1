import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as RMouseEvent,
  type PointerEvent as RPointerEvent,
  type ReactNode,
  type TouchEvent,
  type WheelEvent as RWheelEvent,
} from "react";
import { createPortal } from "react-dom";
import { ThinkingOrb } from "thinking-orbs";
import { BorderBeam } from "border-beam";
import * as I from "../icons";
import { Setup, Splash } from "../Setup";
import { GLASS_CSS, GlassLayer } from "../components/liquid-glass/glass-layer";
import { applyEdits, buildContext, exportZip, loadZip, parseEdits, type Edit, type Files } from "../lib/codebase";
import {
  DEFAULT_SYSTEM,
  MODES,
  VISION_MODEL,
  checkKey,
  makeTitle,
  routeOf,
  type Route,
  readAttachment,
  streamChat,
  toApiMessages,
} from "../lib/api";
import {
  loadData,
  loadSettings,
  saveData,
  saveSettings,
  type Att,
  type Automation,
  type Chat,
  type Data,
  type LibraryItem,
  type Msg,
  type Plan,
  type Project,
  type ReplyRef,
  type Settings,
  type Usage,
  thisMonth,
} from "../lib/store";

/* ==========================================================
   型・定数
   ========================================================== */

/* 送信時に、入力欄の文字が右上へ「ぴゅっ」と飛んでいく。
   軌道は弧を描き、速度は両端でなめらかに変わる。連続したキーフレームを作って WAAPI で動かす */
export function flyGhost(text: string, from: HTMLElement | null) {
  if (!from) return;
  const r = from.getBoundingClientRect();
  const target = document.querySelector(".messages")?.getBoundingClientRect();
  const width = Math.min(r.width - 14, 420);
  const left = r.left + 14;
  const top = r.top + 9;
  const g = document.createElement("div");
  g.className = "ghost-send";
  g.textContent = text;
  g.style.left = `${left}px`;
  g.style.top = `${top}px`;
  g.style.width = `${width}px`;
  document.body.appendChild(g);

  // 変形の支点は右下（transform-origin）。その角を、吹き出しの右下から送った発言の右下へ運ぶ
  const h = g.offsetHeight;
  const ox = left + width;
  const oy = top + h;
  const ex = (target?.right ?? window.innerWidth) - 26;
  const ey = (target?.bottom ?? r.top) - 64;
  // 2次ベジェの制御点：水平は中ほど、垂直は上へ持ち上げて弧にする
  const cx = ox + (ex - ox) * 0.3;
  const cy = Math.min(oy, ey) - 90;

  const ease = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * t);
  const N = 40;
  const frames: Keyframe[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const u = ease(t);
    const bx = (1 - u) * (1 - u) * ox + 2 * (1 - u) * u * cx + u * u * ex;
    const by = (1 - u) * (1 - u) * oy + 2 * (1 - u) * u * cy + u * u * ey;
    const scale = 1 - 0.5 * u;
    const fade = t < 0.68 ? 1 : Math.max(0, 1 - (t - 0.68) / 0.32);
    frames.push({
      transform: `translate3d(${(bx - ox).toFixed(2)}px, ${(by - oy).toFixed(2)}px, 0) scale(${scale.toFixed(4)})`,
      opacity: fade.toFixed(3),
      filter: `blur(${(t * t * 3).toFixed(2)}px)`,
    });
  }
  g.animate(frames, { duration: 640, easing: "linear", fill: "forwards" }).onfinish = () => g.remove();
}
