import { GlassBtn } from "../components/GlassBtn";
import { BOTS } from "../constants";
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

export function BotsPage({ onStart }: { onStart: (botId: number) => void }) {
  return (
    <PageShell title="Bot" desc="目的に合わせた専用の Bot と話せます">
      <div className="card-grid">
        {BOTS.map((b, i) => (
          <div key={b.id} className="card-item" style={{ "--i": i } as CSSProperties}>
            <div className="card-top">
              <span className="tile tone-amber">
                <I.BotIcon size={18} />
              </span>
              <span className="tag">{b.tag}</span>
            </div>
            <b>{b.name}</b>
            <small>{b.desc}</small>
            <div className="card-foot">
              <span />
              <GlassBtn className="ghost-pill sm" onClick={() => onStart(b.id)}>
                話しかける
              </GlassBtn>
            </div>
          </div>
        ))}
      </div>
    </PageShell>
  );
}

/* ---------- プラン（表示のみ） ---------- */
