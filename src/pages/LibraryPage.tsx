import { GlassBtn } from "../components/GlassBtn";
import { KIND_ICON } from "../constants";
import { LIB_KINDS } from "../constants";
import { Modal } from "../components/ui";
import { PageShell } from "../components/ui";
import { copyText } from "../lib/ui-utils";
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

export function LibraryPage({ library, onDelete, flash }: { library: LibraryItem[]; onDelete: (id: number) => void; flash: (t: string) => void }) {
  const [kind, setKind] = useState("すべて");
  const [q, setQ] = useState("");
  const [cur, setCur] = useState<LibraryItem | null>(null);
  const [showCur, setShowCur] = useState(false);
  const list = library.filter((x) => (kind === "すべて" || x.kind === kind) && x.title.includes(q.trim()));

  return (
    <PageShell title="ライブラリ" desc="回答メニューの「ライブラリに保存」で、ここに集まります">
      <label className="lib-search">
        <I.SearchIcon size={16} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ライブラリを検索" />
      </label>
      <div className="tabs-row">
        {LIB_KINDS.map((k) => (
          <button key={k} className={`tab ${kind === k ? "on" : ""}`} onClick={() => setKind(k)}>
            {k}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="page-empty">{library.length === 0 ? "まだ保存したものはありません" : "該当するものがありません"}</p>
      ) : (
        <div className="card-grid">
          {list.map((x, i) => {
            const Icon = KIND_ICON[x.kind] ?? I.FileIcon;
            return (
              <button
                key={x.id}
                className="card-item"
                style={{ "--i": i } as CSSProperties}
                onClick={() => {
                  setCur(x);
                  setShowCur(true);
                }}
              >
                <span className="tile tone-blue">
                  <Icon size={18} />
                </span>
                <b>{x.title}</b>
                <small>
                  {x.kind} ・ {x.date}
                </small>
              </button>
            );
          })}
        </div>
      )}

      <Modal open={showCur} title={cur?.title ?? ""} onClose={() => setShowCur(false)}>
        {cur && (
          <>
            <div className="lib-body">{cur.body}</div>
            <div className="modal-actions">
              <GlassBtn
                className="ghost-pill sm"
                onClick={async () => {
                  flash((await copyText(cur.body)) ? "コピーしました" : "コピーできませんでした");
                }}
              >
                コピー
              </GlassBtn>
              <GlassBtn
                className="pill-btn sm danger-btn"
                onClick={() => {
                  onDelete(cur.id);
                  setShowCur(false);
                  flash("削除しました");
                }}
              >
                削除
              </GlassBtn>
            </div>
          </>
        )}
      </Modal>
    </PageShell>
  );
}

/* ---------- プロジェクト ---------- */
