import { GlassBtn } from "../components/GlassBtn";
import { PLANS } from "../constants";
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

export function PlansPage({ plan, onPlan }: { plan: Plan; onPlan: (p: Plan) => void }) {
  return (
    <PageShell title="プラン" desc="この版では課金は接続していません。区分の表示だけ切り替えられます">
      <div className="card-grid">
        {PLANS.map((p, i) => {
          const current = p.id === plan;
          return (
            <div key={p.id} className={`card-item plan-card ${current ? "current" : ""}`} style={{ "--i": i } as CSSProperties}>
              <div className="card-top">
                <span className="plan-name">{p.name}</span>
                {current && <span className="tag on-tag">利用中</span>}
              </div>
              <div className="plan-price">
                <b>{p.price}</b>
                <small>{p.note}</small>
              </div>
              <ul className="plan-items">
                {p.items.map((t) => (
                  <li key={t}>
                    <I.CheckIcon size={14} />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
              <div className="card-foot">
                <span />
                <GlassBtn className={`${current ? "ghost-pill" : "pill-btn"} sm`} disabled={current} onClick={() => onPlan(p.id)}>
                  {current ? "現在の区分" : "この区分にする"}
                </GlassBtn>
              </div>
            </div>
          );
        })}
      </div>
    </PageShell>
  );
}

/* ---------- 設定 ---------- */
