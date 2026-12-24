import { GlassCtx } from "../context";
import { GlassBtn } from "./GlassBtn";
import { GlassSwitch } from "./GlassSwitch";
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

export function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const { present, leaving } = usePresence(open, 260);
  const glass = useContext(GlassCtx);

  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);

  if (!present) return null;
  return createPortal(
    <div className={`modal-root ${leaving ? "leaving" : ""}`}>
      <div className="modal-backdrop" onClick={onClose} />
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} data-glass-host={glass ? "" : undefined}>
        {glass && <GlassLayer material="tinted" />}
        <div className="modal-title">
          <h3>{title}</h3>
          <GlassBtn className="circle-btn sm" onClick={onClose} aria-label="閉じる">
            <I.CloseIcon size={16} />
          </GlassBtn>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <span>{label}</span>
      {children}
    </div>
  );
}

export function PageShell({ title, desc, action, children }: { title: string; desc: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="page-scroll">
      <div className="page-inner">
        <div className="page-head">
          <div className="page-head-text">
            <h2>{title}</h2>
            <p>{desc}</p>
          </div>
          {action}
        </div>
        {children}
      </div>
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  const glass = useContext(GlassCtx);
  if (glass) return <GlassSwitch on={on} onChange={onChange} label={label} />;
  return (
    <button role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? "on" : ""}`} onClick={() => onChange(!on)}>
      <span className="knob" />
    </button>
  );
}

export function SetGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="set-group">
      <h3>{title}</h3>
      <div className="set-card">{children}</div>
    </section>
  );
}

export function SetRow({
  label,
  desc,
  value,
  right,
  onClick,
  danger,
  Icon,
}: {
  label: string;
  desc?: string;
  value?: string;
  right?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
  Icon?: typeof I.GearIcon;
}) {
  const inner = (
    <>
      {Icon && (
        <span className="row-icon">
          <Icon size={17} />
        </span>
      )}
      <span className="row-text">
        <b>{label}</b>
        {desc && <small>{desc}</small>}
      </span>
      {value && <span className="row-value">{value}</span>}
      {right}
      {onClick && !right && <I.ChevronRightIcon size={16} className="row-chev" />}
    </>
  );
  const cls = `set-row ${danger ? "danger" : ""}`;
  return onClick ? (
    <button className={cls} onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

/* ---------- コード編集（zipを読み込み、AIに直してもらい、zipで書き出す） ---------- */
