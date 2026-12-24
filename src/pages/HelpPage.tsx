import { FAQ } from "../constants";
import { PageShell } from "../components/ui";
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

export function HelpPage() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <PageShell title="ヘルプ" desc="よくある質問">
      <div className="set-card">
        {FAQ.map((f, i) => (
          <div key={f.q} className="faq">
            <button className="set-row faq-q" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
              <span className="row-text">
                <b>{f.q}</b>
              </span>
              <I.ChevronDownIcon size={15} className={`row-chev chev ${open === i ? "rot" : ""}`} />
            </button>
            <div className={`collapse ${open === i ? "open" : ""}`}>
              <div className="inner">
                <p className="faq-a">{f.a}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </PageShell>
  );
}
