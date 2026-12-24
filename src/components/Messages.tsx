import { GlassBtn } from "./GlassBtn";
import { Formatted } from "./Formatted";
import { ProposalCard } from "./ProposalCard";
import { Handlers } from "../types";
import { ORB_STATE } from "../constants";
import { PreviewCtx } from "../context";
import { jumpTo } from "../lib/ui-utils";
import { openMenuFor } from "../lib/ui-utils";
import { useDoubleTap } from "../hooks/useDoubleTap";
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

export function AttGrid({ atts }: { atts: Att[] }) {
  const preview = useContext(PreviewCtx);
  return (
    <div className="att-grid">
      {atts.map((a, i) =>
        a.kind === "image" && a.url ? (
          <button key={a.id} className="att-img" style={{ "--i": i } as CSSProperties} onClick={() => preview(a)} aria-label={`${a.name}を拡大`}>
            <img src={a.url} alt={a.name} />
          </button>
        ) : (
          <span key={a.id} className="att-file-pill" style={{ "--i": i } as CSSProperties}>
            {a.kind === "project" ? <I.FolderIcon size={15} /> : <I.FileIcon size={15} />}
            <span>{a.name}</span>
          </span>
        ),
      )}
    </div>
  );
}

export function UserMessage({ m, editing, h }: { m: Msg; editing: boolean; h: Handlers }) {
  const [draft, setDraft] = useState(m.text);
  const dt = useDoubleTap((x, y) => openMenuFor(h, m, x, y));

  useEffect(() => {
    if (editing) setDraft(m.text);
  }, [editing, m.text]);

  if (editing) {
    return (
      <div className="msg user editing" data-mid={m.id}>
        <textarea
          autoFocus
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") h.onCancelEdit();
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && draft.trim()) h.onSaveEdit(m.id, draft.trim());
          }}
        />
        <div className="edit-actions">
          <GlassBtn className="ghost-pill sm" onClick={h.onCancelEdit}>
            キャンセル
          </GlassBtn>
          <GlassBtn className="pill-btn sm" disabled={!draft.trim()} onClick={() => h.onSaveEdit(m.id, draft.trim())}>
            保存して送信
          </GlassBtn>
        </div>
      </div>
    );
  }

  return (
    <div className="msg user" data-mid={m.id} {...dt}>
      {m.reply && (
        <button className="msg-quote" onClick={() => jumpTo(m.reply!.id)}>
          <b>{m.reply.role === "user" ? "あなたのメッセージ" : "アシスタントの回答"}</b>
          <span>{m.reply.text}</span>
        </button>
      )}
      {m.atts && m.atts.length > 0 && <AttGrid atts={m.atts} />}
      {m.text}
    </div>
  );
}

export function AssistantMessage({ m, h }: { m: Msg; h: Handlers }) {
  const [open, setOpen] = useState(false);
  const [vote, setVote] = useState<null | "up" | "down">(null);
  const dt = useDoubleTap((x, y) => openMenuFor(h, m, x, y));

  // 返答が届くまでは、考え中の表示だけを出す
  if (m.streaming && !m.text && !m.reasoning) {
    return (
      <div className="msg thinking-row" data-mid={m.id} {...dt}>
        <ThinkingOrb state={ORB_STATE.searching} size={20} theme="dark" />
        <span>考えています</span>
        <span className="dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </div>
    );
  }

  const done = !m.streaming;
  return (
    <div className={`msg assistant ${m.error ? "error" : ""}`} data-mid={m.id} {...dt}>
      {m.reasoning && (
        <>
          <button className="thought" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            <I.BulbIcon size={15} />
            <span>{m.seconds !== undefined && done ? `考えた時間: ${m.seconds}s` : "考えています…"}</span>
            <I.ChevronRightIcon size={15} className={`chev ${open ? "rot" : ""}`} />
          </button>
          <div className={`collapse ${open ? "open" : ""}`}>
            <div className="inner">
              <p className="thought-body">{m.reasoning}</p>
            </div>
          </div>
        </>
      )}
      <div className="answer">
        <Formatted text={m.text} />
        {m.streaming && <span className="caret" />}
      </div>

      {done && m.proposal && <ProposalCard m={m} p={m.proposal} h={h} />}

      {done && (
        <div className="actions">
          <button className="act" aria-label="コピー" title="コピー" onClick={() => h.onCopy(m.text)}>
            <I.CopyIcon size={16} />
          </button>
          <button className="act" aria-label="共有" title="共有" onClick={() => h.onShare(m.text)}>
            <I.ShareIcon size={16} />
          </button>
          <button className="act" aria-label="再生成" title="再生成" onClick={() => h.onRegen(m.id)}>
            <I.RefreshIcon size={16} />
          </button>
          <button
            className={`act ${vote === "up" ? "on" : ""}`}
            aria-label="良い回答"
            title="良い回答"
            onClick={() => setVote((v) => (v === "up" ? null : "up"))}
          >
            <I.ThumbUpIcon size={16} />
          </button>
          <button
            className={`act ${vote === "down" ? "on" : ""}`}
            aria-label="改善が必要"
            title="改善が必要"
            onClick={() => setVote((v) => (v === "down" ? null : "down"))}
          >
            <I.ThumbDownIcon size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
