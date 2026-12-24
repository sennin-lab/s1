import { PageShell } from "../components/ui";
import { QuotaInfo } from "../types";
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

export function UsagePage({ usage, chatCount, quota }: { usage: Usage; chatCount: number; quota: QuotaInfo | null }) {
  return (
    <PageShell title="使用状況" desc={`${usage.month} の利用量`}>
      <QuotaMeter quota={quota} />
      <div className="stat-grid">
        {[
          [String(usage.sent), "送った質問"],
          [`${Math.round(usage.voiceSec / 60)}分`, "音声チャット"],
          [String(usage.images), "画像の添付"],
          [String(chatCount), "チャット数"],
        ].map(([n, l]) => (
          <div key={l} className="stat">
            <b>{n}</b>
            <small>{l}</small>
          </div>
        ))}
      </div>
      <p className="usage-note">Groq 側の利用量の上限は、Groq のコンソールで確認できます。</p>
    </PageShell>
  );
}

/* ---------- ヘルプ ---------- */

/* 今日の利用量（残り回数のメーター） */
export function QuotaMeter({ quota }: { quota: QuotaInfo | null }) {
  if (!quota) return <p className="meter-note">仙人アカウントに連携すると、今日の利用量を確認できます。</p>;
  if (quota.ownKey) {
    return (
      <div className="meter-card">
        <div className="meter-top">
          <b>自分のAPIキー</b>
          <span>制限なし</span>
        </div>
        <div className="meter">
          <span style={{ width: "100%" }} className="ok" />
        </div>
        <small>自分のGroq APIキーを使うと、回数の制限はありません。</small>
      </div>
    );
  }
  const left = Math.max(0, quota.limit - quota.used);
  const pct = Math.min(100, Math.round((quota.used / quota.limit) * 100));
  const tone = left === 0 ? "full" : pct >= 60 ? "warn" : "ok";
  return (
    <div className="meter-card">
      <div className="meter-top">
        <b>今日のサーバー利用</b>
        <span>
          残り {left} / {quota.limit} 回
        </span>
      </div>
      <div className="meter">
        <span style={{ width: `${pct}%` }} className={tone} />
      </div>
      <small>
        {left === 0
          ? "今日の無料回数を使い切りました。毎日0:00（日本時間）に戻ります。自分のAPIキーを使うと続けられます。"
          : "毎日0:00（日本時間）にリセットされます。"}
      </small>
    </div>
  );
}

export function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="info-row">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}
