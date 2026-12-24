import { Handlers } from "../types";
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

export const isDesktop = () => window.matchMedia("(min-width: 900px)").matches;

export const copyText = async (t: string) => {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    return false;
  }
};

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const pad = (n: number) => String(n).padStart(2, "0");

export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const shortDate = () => {
  const d = new Date();
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

/* ブラウザの通知（許可されているときだけ出す） */
export const notify = (title: string, body: string) => {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    new Notification(title, { body });
  } catch {
    /* 通知が出せなくても止まらない */
  }
};

export const bump = (u: Usage, sent: number, images: number, voiceSec = 0): Usage => ({
  ...u,
  sent: u.sent + sent,
  images: u.images + images,
  voiceSec: u.voiceSec + voiceSec,
});

/* 返信元の発言へ移動して、少しだけ光らせる */
export function jumpTo(id: number) {
  const el = document.querySelector<HTMLElement>(`.messages [data-mid="${id}"]`);
  if (!el) return;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.classList.add("flash");
  window.setTimeout(() => el.classList.remove("flash"), 1500);
}

/* メニューを開くとき、ダブルクリックで選んだ単語の選択は解除する */
export const openMenuFor = (h: Handlers, m: Msg, x: number, y: number) => {
  window.getSelection()?.removeAllRanges();
  h.onMenu(m, x, y);
};

export function snip(text: string, q: string) {
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return text.slice(0, 60);
  const start = Math.max(0, idx - 24);
  return (start > 0 ? "…" : "") + text.slice(start, idx + q.length + 40) + (idx + q.length + 40 < text.length ? "…" : "");
}
