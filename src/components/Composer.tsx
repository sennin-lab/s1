import { ATTACH_ITEMS } from "../constants";
import { Anchor } from "../types";
import { GlassCtx } from "../context";
import { Handlers } from "../types";
import { PendingAtt } from "../types";
import { Popover } from "./Popover";
import { PreviewCtx } from "../context";
import { flyGhost } from "../lib/ghost";
import { GithubSheet } from "./GithubSheet";
import { projectAtt, projectFromZip, saveProject } from "../lib/project";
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

export function Composer({
  busy,
  offline,
  hasKey,
  mode,
  h,
  onSend,
  onStop,
}: {
  busy: boolean;
  offline: boolean;
  hasKey: boolean;
  mode: number;
  h: Handlers;
  onSend: (t: string, atts?: Att[]) => void;
  onStop: () => void;
}) {
  const [text, setText] = useState("");
  const [atts, setAtts] = useState<PendingAtt[]>([]);
  const [plusOpen, setPlusOpen] = useState(false);
  const [plusAnchor, setPlusAnchor] = useState<Anchor>({ x: 0, y: 0, above: true });
  const [modeOpen, setModeOpen] = useState(false);
  const [modeAnchor, setModeAnchor] = useState<Anchor>({ x: 0, y: 0, above: true });
  const [ghOpen, setGhOpen] = useState(false);
  const glass = useContext(GlassCtx);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const plusRef = useRef<HTMLButtonElement>(null);
  const modeRef = useRef<HTMLButtonElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const zipRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const seq = useRef(0);
  const preview = useContext(PreviewCtx);
  const hasText = text.trim().length > 0;
  const canSend = hasText || atts.length > 0;

  // 返信先が決まったら、すぐ入力できるように入力欄へフォーカスする
  useEffect(() => {
    if (h.replyTo) taRef.current?.focus();
  }, [h.replyTo]);

  const resize = () => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 160)}px`;
  };

  const addFiles = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const files = Array.from(list).slice(0, 10);
    const made = await Promise.all(
      files.map(async (f) => {
        seq.current += 1;
        try {
          return await readAttachment(f, Date.now() + seq.current);
        } catch (e) {
          h.onNotice(e instanceof Error ? e.message : "ファイルを読めませんでした");
          return null;
        }
      }),
    );
    const ok = made.filter((a): a is Att => a !== null);
    if (ok.length) setAtts((xs) => [...xs, ...ok]);
  };

  const removeAtt = (id: number) => {
    setAtts((xs) => xs.map((a) => (a.id === id ? { ...a, leaving: true } : a)));
    window.setTimeout(() => setAtts((xs) => xs.filter((a) => a.id !== id)), 220);
  };

  const submit = () => {
    if (!hasKey) {
      h.onNeedKey();
      return;
    }
    const t = text.trim();
    if ((!t && atts.length === 0) || busy || pending.current || offline) return;
    pending.current = true;
    const sent: Att[] = atts.filter((a) => !a.leaving).map(({ leaving: _l, ...a }) => a);
    if (t) flyGhost(t, taRef.current);
    setText("");
    setAtts([]);
    requestAnimationFrame(resize);
    // 文字が飛んでいく途中で、メッセージ本体を表示する
    window.setTimeout(
      () => {
        onSend(t, sent.length > 0 ? sent : undefined);
        pending.current = false;
      },
      t ? 440 : 0,
    );
  };

  const inputs = { photo: photoRef, file: fileRef, camera: cameraRef, zip: zipRef } as const;

  /* zip を読み込み、プロジェクトとして端末に保存し、添付にする（中身はチャットに入れない） */
  const pickZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    h.onNotice("zipを読み込んでいます…");
    try {
      const p = await projectFromZip(f, f.name.replace(/\.zip$/i, ""));
      const saved = await saveProject(p);
      seq.current += 1;
      setAtts((xs) => [...xs, projectAtt(p, Date.now() + seq.current)]);
      h.onNotice(saved ? `${p.name} を読み込みました` : "読み込みました（この端末に保存できないため、ページを閉じると消えます）");
    } catch (err) {
      h.onNotice(err instanceof Error ? err.message : "zipを読み込めませんでした");
    }
  };

  const pickFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    void addFiles(e.target.files);
    e.target.value = "";
  };

  return (
    <footer className="composer">
        <BorderBeam size="md" colorVariant="mono" strength={0.45} active={busy} theme="dark">
          <div className={`card ${glass ? "is-glass" : ""}`} data-glass-host={glass ? "" : undefined}>
            {glass && <GlassLayer material="clear" tint={0.25} />}
            {h.replyTo && (
              <div className="reply-chip">
                <span className="reply-bar" />
                <div className="reply-text">
                  <b>{h.replyTo.role === "user" ? "あなたのメッセージに返信" : "アシスタントの回答に返信"}</b>
                  <small>{h.replyTo.text}</small>
                </div>
                <button className="reply-x" onClick={h.onClearReply} aria-label="返信を取り消す">
                  <I.CloseIcon size={10} />
                </button>
              </div>
            )}
            {atts.length > 0 && (
              <div className="att-tray">
                {atts.map((a) => (
                  <div key={a.id} className={`att-chip ${a.leaving ? "leaving" : ""}`}>
                    {a.kind === "image" && a.url ? (
                      <button className="att-thumb" onClick={() => preview(a)} aria-label={`${a.name}を拡大`}>
                        <img src={a.url} alt={a.name} />
                      </button>
                    ) : (
                      <span className="att-doc" title={a.text}>
                        {a.kind === "project" ? <I.FolderIcon size={18} /> : <I.FileIcon size={18} />}
                        <small>{a.name}</small>
                      </span>
                    )}
                    <button className="att-x" onClick={() => removeAtt(a.id)} aria-label="取り消す">
                      <I.CloseIcon size={10} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button
              ref={plusRef}
              className={`round plus ${plusOpen ? "is-open" : ""}`}
              aria-label="追加"
              aria-expanded={plusOpen}
              onClick={() => {
                const r = plusRef.current?.getBoundingClientRect();
                if (r) setPlusAnchor({ x: r.left, y: r.top, above: true });
                setPlusOpen((o) => !o);
              }}
            >
              <I.PlusIcon size={19} />
            </button>

            <textarea
              ref={taRef}
              rows={1}
              value={text}
              placeholder={offline ? "繋げてください" : hasKey ? "何でも聞いてください" : "APIキーを設定すると使えます"}
              onChange={(e) => {
                setText(e.target.value);
                resize();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
            />

            <div className="right">
              <button
                ref={modeRef}
                className="model"
                aria-haspopup="menu"
                aria-expanded={modeOpen}
                onClick={() => {
                  const r = modeRef.current?.getBoundingClientRect();
                  if (r) setModeAnchor({ x: r.left, y: r.top, above: true });
                  setModeOpen((o) => !o);
                }}
              >
                <I.BoltIcon size={13} />
                <span className="model-label">{MODES[mode].label}</span>
                <I.ChevronDownIcon size={13} className={`chev ${modeOpen ? "rot" : ""}`} />
              </button>

              <div className="swap">
                <button
                  className={`send-btn ${canSend || busy ? "" : "is-off"}`}
                  data-glass-host={glass ? "" : undefined}
                  onClick={busy ? onStop : submit}
                  disabled={!busy && (!canSend || offline)}
                  aria-label={busy ? "停止" : "送信"}
                  title={busy ? "停止" : "送信"}
                  tabIndex={canSend || busy ? 0 : -1}
                >
                  {glass && <GlassLayer material="tinted" />}
                  {busy ? <I.StopIcon size={16} /> : <I.ArrowUpIcon size={18} />}
                </button>
              </div>
            </div>
          </div>
        </BorderBeam>

      <input ref={photoRef} type="file" accept="image/*" multiple hidden onChange={pickFiles} />
      <input ref={fileRef} type="file" multiple hidden onChange={pickFiles} />
      <input ref={zipRef} type="file" accept=".zip,application/zip" hidden onChange={(e) => void pickZip(e)} />
      <GithubSheet
        open={ghOpen}
        onClose={() => setGhOpen(false)}
        onLoaded={(p) => {
          seq.current += 1;
          setAtts((xs) => [...xs, projectAtt(p, Date.now() + seq.current)]);
          h.onNotice(`${p.repo ?? p.name} を読み込みました`);
        }}
      />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={pickFiles} />

      <Popover open={plusOpen} anchor={plusAnchor} width={276} onClose={() => setPlusOpen(false)} className="menu-pop plus-pop">
        <div className="pop-title">添付</div>
        {ATTACH_ITEMS.map(({ label, desc, Icon, tone, pick }) => (
          <button
            key={label}
            className="pop-item rich"
            role="menuitem"
            onClick={() => {
              setPlusOpen(false);
              if (pick === "github") setGhOpen(true);
              else inputs[pick].current?.click();
            }}
          >
            <span className={`pop-icon tone-${tone}`}>
              <Icon size={18} />
            </span>
            <span className="pop-text">
              <b>{label}</b>
              <small>{desc}</small>
            </span>
          </button>
        ))}
      </Popover>

      <Popover open={modeOpen} anchor={modeAnchor} width={228} onClose={() => setModeOpen(false)} className="menu-pop">
        {MODES.map((m, i) => (
          <button
            key={m.label}
            className={`pop-item ${i === mode ? "sel" : ""}`}
            role="menuitemradio"
            aria-checked={i === mode}
            onClick={() => {
              h.onMode(i);
              setModeOpen(false);
            }}
          >
            <span className="pop-text">
              <b>{m.label}</b>
              <small>{m.desc}</small>
            </span>
            {i === mode && <I.CheckIcon size={16} />}
          </button>
        ))}
      </Popover>
    </footer>
  );
}

/* ==========================================================
   検索結果
   ========================================================== */
