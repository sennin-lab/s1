import { GlassBtn } from "../components/GlassBtn";
import { Field } from "../components/ui";
import { Modal } from "../components/ui";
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

export function ProjectCard({
  p,
  i,
  chats,
  onNewChat,
  onOpenChat,
  onDelete,
}: {
  p: Project;
  i: number;
  chats: Chat[];
  onNewChat: (projectId: number) => void;
  onOpenChat: (id: number) => void;
  onDelete: (id: number) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="card-item" style={{ "--i": i } as CSSProperties}>
      <div className="card-top">
        <span className="tile tone-violet">
          <I.FolderIcon size={18} />
        </span>
        <span className="meta">{chats.length}件</span>
      </div>
      <b>{p.name}</b>
      <small>{p.desc}</small>
      <div className={`collapse ${open ? "open" : ""} proj-collapse`}>
        <div className="inner">
          {chats.length === 0 ? (
            <p className="proj-empty">まだチャットがありません</p>
          ) : (
            <ul className="proj-chats">
              {chats.map((c) => (
                <li key={c.id}>
                  <button onClick={() => onOpenChat(c.id)}>{c.title}</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="card-foot">
        <GlassBtn className="ghost-pill sm" onClick={() => setOpen((o) => !o)}>
          {open ? "閉じる" : "チャット一覧"}
        </GlassBtn>
        <div className="row-btns">
          <GlassBtn className="ghost-pill sm" onClick={() => onNewChat(p.id)}>
            チャットを開始
          </GlassBtn>
          <button className="icon-ghost" aria-label="プロジェクトを削除" title="削除" onClick={() => onDelete(p.id)}>
            <I.TrashIcon size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function ProjectsPage({
  projects,
  chats,
  onCreate,
  onDelete,
  onNewChat,
  onOpenChat,
  flash,
}: {
  projects: Project[];
  chats: Chat[];
  onCreate: (name: string, desc: string) => void;
  onDelete: (id: number) => void;
  onNewChat: (projectId: number) => void;
  onOpenChat: (id: number) => void;
  flash: (t: string) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const create = () => {
    const n = name.trim();
    if (!n) return;
    onCreate(n, desc.trim());
    flash(`「${n}」を作成しました`);
    setName("");
    setDesc("");
    setCreating(false);
  };

  return (
    <PageShell
      title="プロジェクト"
      desc="テーマごとにチャットをまとめます"
      action={
        <GlassBtn className="pill-btn sm" onClick={() => setCreating(true)}>
          <I.PlusIcon size={15} />
          <span>新規作成</span>
        </GlassBtn>
      }
    >
      {projects.length === 0 ? (
        <p className="page-empty">プロジェクトはまだありません</p>
      ) : (
        <div className="card-grid">
          {projects.map((p, i) => (
            <ProjectCard
              key={p.id}
              p={p}
              i={i}
              chats={chats.filter((c) => c.projectId === p.id)}
              onNewChat={onNewChat}
              onOpenChat={onOpenChat}
              onDelete={(id) => {
                onDelete(id);
                flash("プロジェクトを削除しました");
              }}
            />
          ))}
        </div>
      )}

      <Modal open={creating} title="プロジェクトを作成" onClose={() => setCreating(false)}>
        <Field label="名前">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例：旅行の計画" maxLength={30} autoFocus />
        </Field>
        <Field label="説明（任意）">
          <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="例：来年の春の旅行について" maxLength={60} />
        </Field>
        <div className="modal-actions">
          <GlassBtn className="ghost-pill sm" onClick={() => setCreating(false)}>
            キャンセル
          </GlassBtn>
          <GlassBtn className="pill-btn sm" disabled={!name.trim()} onClick={create}>
            作成する
          </GlassBtn>
        </div>
      </Modal>
    </PageShell>
  );
}

/* ---------- Bot ---------- */
