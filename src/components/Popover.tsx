import { Anchor } from "../types";
import { usePresence } from "../hooks/usePresence";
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
import { GlassCtx } from "../context";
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

/* ドロップダウン：body直下に描画し、開閉どちらもアニメーションする */
export function Popover({
  open,
  anchor,
  width = 220,
  onClose,
  className = "",
  children,
}: {
  open: boolean;
  anchor: Anchor;
  width?: number;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const { present, leaving } = usePresence(open, 200);
  const ref = useRef<HTMLDivElement>(null);
  const glass = useContext(GlassCtx);
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden", left: 0, top: 0, width });

  useLayoutEffect(() => {
    if (!present) return;
    const el = ref.current;
    if (!el) return;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.min(Math.max(10, anchor.x), vw - width - 10);
    let top = anchor.above ? anchor.y - h - 8 : anchor.y + 8;
    if (anchor.above && top < 10) top = anchor.y + 8;
    if (!anchor.above && top + h > vh - 10) top = anchor.y - h - 8;
    top = Math.min(Math.max(10, top), vh - h - 10);
    setStyle({ left, top, width });
  }, [anchor, width, present]);

  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    // キャプチャ段階で受けて、途中の要素に止められないようにする
    document.addEventListener("keydown", k, true);
    return () => document.removeEventListener("keydown", k, true);
  }, [open, onClose]);

  if (!present) return null;

  return createPortal(
    <>
      <div
        className={`pop-backdrop ${leaving ? "leaving" : ""}`}
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />
      <div
        ref={ref}
        className={`pop ${className} ${leaving ? "leaving" : ""}`}
        style={style}
        role="menu"
        data-glass-host={glass ? "" : undefined}
      >
        {glass && <GlassLayer material="tinted" />}
        {children}
      </div>
    </>,
    document.body,
  );
}
