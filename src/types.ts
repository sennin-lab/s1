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
import * as I from "./icons";
import { Setup, Splash } from "./Setup";
import { GLASS_CSS, GlassLayer } from "./components/liquid-glass/glass-layer";
import { applyEdits, buildContext, exportZip, loadZip, parseEdits, type Edit, type Files } from "./lib/codebase";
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
} from "./lib/api";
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
} from "./lib/store";

/* ==========================================================
   型・定数
   ========================================================== */

/* ==========================================================
   型・定数
   ========================================================== */
export type View = "chat" | "automation" | "library" | "projects" | "bots" | "plans" | "settings" | "usage" | "help" | "code";

export type VoicePhase = "idle" | "listening" | "thinking" | "speaking";

export type Anchor = { x: number; y: number; above: boolean };

export type MenuItem = { label: string; Icon: typeof I.CopyIcon; fn: () => void; danger?: boolean };

export type MenuState = { msg: Msg; x: number; y: number };

export type Tip = { text: string; id: number; role: "user" | "assistant"; x: number; y: number };

export type Account = { name: string; connected: boolean; plan: Plan };

export type Handlers = {
  onSend: (t: string, atts?: Att[]) => void;
  onStop: () => void;
  onMenu: (m: Msg, x: number, y: number) => void;
  onSaveEdit: (id: number, t: string) => void;
  onCancelEdit: () => void;
  onCopy: (t: string) => void;
  onShare: (t: string) => void;
  onRegen: (id: number) => void;
  onMode: (i: number) => void;
  onNotice: (t: string) => void;
  source: "own" | "server";
  onNeedKey: () => void;
  replyTo: ReplyRef | null;
  onClearReply: () => void;
  /** 変更案の操作（適用・破棄・zipで書き出し・プルリクエスト） */
  onProposal: (msgId: number, action: "apply" | "discard" | "zip" | "pr") => void;
  /** このチャットからプロジェクトを外す */
  onDetachCode: () => void;
};

export type MenuTarget = { chat: Chat; anchor: Anchor; step: "root" | "move" };

export type PendingAtt = Att & { leaving?: boolean };

export type CodeMsg = { id: number; role: "user" | "assistant"; text: string; error?: boolean };

export type PagesProps = {
  view: Exclude<View, "chat">;
  quota: QuotaInfo | null;
  data: Data;
  settings: Settings;
  patch: (p: Partial<Settings>) => void;
  setAutomations: (f: (xs: Automation[]) => Automation[]) => void;
  onRunAutomation: (a: Automation) => void;
  onCreateProject: (name: string, desc: string) => void;
  onDeleteProject: (id: number) => void;
  onNewChat: (projectId?: number | null, botId?: number | null) => void;
  onOpenChat: (id: number) => void;
  onDeleteLibrary: (id: number) => void;
  onClearHistory: () => void;
  onRedoSetup: () => void;
  onPlan: (p: Plan) => void;
  flash: (t: string) => void;
};

/* アカウントの確認（名前・メール・ポイント・今日の利用回数） */
export type MeInfo = { name?: string; email?: string; email_verified?: boolean; points?: number };

export type QuotaInfo = { used: number; limit: number; ownKey: boolean };

/* 仙人アカウントのログイン状態（null は確認中） */
export type AccountState = { loggedIn: boolean; name: string } | null;
