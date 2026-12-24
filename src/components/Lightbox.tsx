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

export function Lightbox({ att, onClose }: { att: Att | null; onClose: () => void }) {
  const [last, setLast] = useState<Att | null>(att);
  const [zoom, setZoom] = useState(false);
  const { present, leaving } = usePresence(!!att, 240);
  if (att && att !== last) {
    setLast(att);
    setZoom(false);
  }

  useEffect(() => {
    if (!att) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [att, onClose]);

  if (!present || !last) return null;
  const isImg = last.kind === "image" && !!last.url;

  return createPortal(
    <div className={`lightbox ${leaving ? "leaving" : ""}`} role="dialog" aria-modal="true" aria-label={last.name}>
      <div
        className={`lb-stage ${zoom ? "zoomed" : ""}`}
        onClick={(e) => {
          // 画像をタップで拡大・縮小、それ以外の場所をタップで閉じる
          if (isImg && e.target instanceof HTMLImageElement) setZoom((z) => !z);
          else onClose();
        }}
      >
        {isImg ? (
          <img src={last.url} alt={last.name} draggable={false} />
        ) : (
          <div className="lb-file">
            <I.FileIcon size={44} />
            <b>{last.name}</b>
          </div>
        )}
      </div>
      <button className="lb-close" onClick={onClose} aria-label="閉じる">
        <I.CloseIcon size={13} />
      </button>
      <p className="lb-hint">{isImg ? (zoom ? "タップで元に戻す" : "画像をタップで拡大") : ""}</p>
    </div>,
    document.body,
  );
}
