import { AssistantMessage } from "./Messages";
import { Composer } from "./Composer";
import { Handlers } from "../types";
import { Hero } from "./Hero";
import { UserMessage } from "./Messages";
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

export function ChatScreen({
  chat,
  busy,
  editingId,
  focusId,
  offline,
  hasKey,
  name,
  mode,
  h,
}: {
  chat: Chat;
  busy: boolean;
  editingId: number | null;
  focusId: number | null;
  offline: boolean;
  hasKey: boolean;
  name: string;
  mode: number;
  h: Handlers;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const last = chat.messages[chat.messages.length - 1];

  useEffect(() => {
    const el = scrollRef.current;
    el?.scrollTo({ top: el.scrollHeight, behavior: last?.streaming ? "auto" : "smooth" });
  }, [chat.messages.length, last?.text, last?.streaming]);

  // 検索結果から開いた時、その発言へ移動して少し光らせる
  useEffect(() => {
    if (focusId === null) return;
    const el = scrollRef.current?.querySelector<HTMLElement>(`[data-mid="${focusId}"]`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add("flash");
    const t = window.setTimeout(() => el.classList.remove("flash"), 1500);
    return () => window.clearTimeout(t);
  }, [focusId, chat.id]);

  return (
    <>
      {chat.codeId && (
        <div className="code-bar" role="status">
          <I.FolderIcon size={15} />
          <span>
            プロジェクト：<b>{chat.codeName ?? "プロジェクト"}</b>
          </span>
          <button onClick={h.onDetachCode}>外す</button>
        </div>
      )}
      <div className="messages" ref={scrollRef}>
        {chat.messages.length === 0 && <Hero name={name} onPick={(s) => h.onSend(s)} />}

        {chat.messages.map((m) =>
          m.role === "user" ? (
            <UserMessage key={m.id} m={m} editing={editingId === m.id} h={h} />
          ) : (
            <AssistantMessage key={m.id} m={m} h={h} />
          ),
        )}
      </div>

      <Composer
        busy={busy}
        offline={offline}
        hasKey={hasKey}
        mode={mode}
        h={h}
        onSend={h.onSend}
        onStop={h.onStop}
      />
    </>
  );
}

/* ==========================================================
   音声チャット（音声認識 → AI → 読み上げ）
   ========================================================== */
