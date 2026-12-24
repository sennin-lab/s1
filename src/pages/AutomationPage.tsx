import { GlassBtn } from "../components/GlassBtn";
import { FREQS } from "../constants";
import { Field } from "../components/ui";
import { Modal } from "../components/ui";
import { PageShell } from "../components/ui";
import { Switch } from "../components/ui";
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

export function AutomationPage({
  automations,
  setAutomations,
  onRun,
  flash,
}: {
  automations: Automation[];
  setAutomations: (f: (xs: Automation[]) => Automation[]) => void;
  onRun: (a: Automation) => void;
  flash: (t: string) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [freq, setFreq] = useState<Automation["freq"]>("毎日");
  const [time, setTime] = useState("08:00");

  const create = () => {
    const n = name.trim();
    if (!n) return;
    const id = Date.now();
    setAutomations((xs) => [{ id, name: n, prompt: prompt.trim() || n, freq, time, on: true }, ...xs]);
    setName("");
    setPrompt("");
    setCreating(false);
    flash("自動化を作成しました");
  };

  return (
    <PageShell
      title="自動化"
      desc="決まった時間に、AI が自動で質問に答えます（アプリを開いている間）"
      action={
        <GlassBtn className="pill-btn sm" onClick={() => setCreating(true)}>
          <I.PlusIcon size={15} />
          <span>新規作成</span>
        </GlassBtn>
      }
    >
      {automations.length === 0 ? (
        <p className="page-empty">自動化はまだありません</p>
      ) : (
        <div className="set-card">
          {automations.map((a, i) => (
            <div key={a.id} className="set-row" style={{ "--i": i } as CSSProperties}>
              <span className="row-icon">
                <I.AutomationIcon size={17} />
              </span>
              <span className="row-text">
                <b>{a.name}</b>
                <small>
                  {a.freq} {a.time} ・ {a.prompt}
                </small>
              </span>
              <GlassBtn className="ghost-pill sm" onClick={() => onRun(a)}>
                今すぐ
              </GlassBtn>
              <Switch
                label={a.name}
                on={a.on}
                onChange={(v) => setAutomations((xs) => xs.map((x) => (x.id === a.id ? { ...x, on: v } : x)))}
              />
            </div>
          ))}
        </div>
      )}

      <Modal open={creating} title="自動化を作成" onClose={() => setCreating(false)}>
        <Field label="名前">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例：毎朝のニュース" maxLength={30} autoFocus />
        </Field>
        <Field label="AIへの質問">
          <textarea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="例：今日の注目ニュースを3件、短くまとめて" />
        </Field>
        <Field label="頻度">
          <div className="seg">
            {FREQS.map((f) => (
              <button key={f} className={freq === f ? "on" : ""} onClick={() => setFreq(f)}>
                {f}
              </button>
            ))}
          </div>
        </Field>
        <Field label="時刻">
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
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

/* ---------- ライブラリ ---------- */
