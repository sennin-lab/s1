import { GlassBtn } from "./GlassBtn";
import { Account } from "../types";
import { Anchor } from "../types";
import { PLAN_LABEL } from "../constants";
import { Popover } from "./Popover";
import { View } from "../types";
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

/* アカウントのプルダウン（アバターの上に開く） */
export function AccountPop({
  open,
  anchor,
  onClose,
  onView,
  onOpenAccount,
  account,
  onLogout,
}: {
  open: boolean;
  anchor: Anchor;
  onClose: () => void;
  onView: (v: View) => void;
  onOpenAccount: () => void;
  account: Account;
  onLogout: () => void;
}) {
  const rows: { label: string; Icon: typeof I.GearIcon; view: View }[] = [
    { label: "設定", Icon: I.GearIcon, view: "settings" },
    { label: "使用状況", Icon: I.BoltIcon, view: "usage" },
    { label: "ヘルプ", Icon: I.HelpIcon, view: "help" },
  ];
  return (
    <Popover open={open} anchor={anchor} width={268} onClose={onClose} className="acct-pop">
      <div className="acct-head">
        <div className="acct-avatar">{(account.name || "ユ").slice(0, 1)}</div>
        <div className="acct-id">
          <b>{account.name || "ユーザー"}</b>
          <small>{account.connected ? "仙人アカウント 連携済み" : "未連携"}</small>
        </div>
      </div>

      {account.connected ? (
        <button
          className="pop-item"
          role="menuitem"
          onClick={() => {
            onOpenAccount();
            onClose();
          }}
        >
          <span className="pop-icon">
            <I.UserIcon size={16} />
          </span>
          <span>アカウントを確認</span>
        </button>
      ) : (
        <div className="link-card">
          <b>仙人アカウントと連携</b>
          <small>連携すると、チャットの履歴を端末をまたいで使えます。</small>
          <a className="link-cta" href="/auth/login">
            <I.UserIcon size={16} />
            仙人アカウントで連携
          </a>
        </div>
      )}

      <div className="plan">
        <div className="plan-text">
          <b>{PLAN_LABEL[account.plan]}</b>
          <small>表示用の区分です</small>
        </div>
        <GlassBtn
          className="pill-btn sm"
          onClick={() => {
            onView("plans");
            onClose();
          }}
        >
          {account.plan === "pro" ? "プランを確認" : "プランを見る"}
        </GlassBtn>
      </div>

      {rows.map(({ label, Icon, view }) => (
        <button
          key={label}
          className="pop-item"
          role="menuitem"
          onClick={() => {
            onView(view);
            onClose();
          }}
        >
          <span className="pop-icon">
            <Icon size={16} />
          </span>
          <span>{label}</span>
        </button>
      ))}

      {account.connected && (
        <>
          <div className="pop-sep" />
          <button
            className="pop-item danger"
            role="menuitem"
            onClick={() => {
              onClose();
              onLogout();
            }}
          >
            <span className="pop-icon">
              <I.LogoutIcon size={16} />
            </span>
            <span>ログアウト</span>
          </button>
        </>
      )}
    </Popover>
  );
}
