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

/* ダブルタップ（スマホ）・ダブルクリック（PC）・右クリックで、メッセージのメニューを開く */
export function useDoubleTap(onDouble: (x: number, y: number) => void) {
  const last = useRef<{ t: number; x: number; y: number } | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  return {
    onPointerDown: (e: RPointerEvent) => {
      start.current = { x: e.clientX, y: e.clientY };
      moved.current = false;
    },
    onPointerMove: (e: RPointerEvent) => {
      const st = start.current;
      if (st && Math.hypot(e.clientX - st.x, e.clientY - st.y) > 10) moved.current = true;
    },
    onPointerUp: (e: RPointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      // 文字をドラッグして選んだときは、メニューを開かない
      if (moved.current) {
        last.current = null;
        return;
      }
      // ボタンやコードの中のタップは、普段どおり操作させる
      if ((e.target as HTMLElement).closest?.("button, a, textarea, input, pre, .code")) return;
      const now = Date.now();
      const prev = last.current;
      if (prev && now - prev.t < 320 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 40) {
        last.current = null;
        onDouble(e.clientX, e.clientY);
      } else {
        last.current = { t: now, x: e.clientX, y: e.clientY };
      }
    },
    onContextMenu: (e: RMouseEvent) => {
      e.preventDefault();
      onDouble(e.clientX, e.clientY);
    },
  };
}
