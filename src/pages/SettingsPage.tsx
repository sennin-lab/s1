import { MODEL } from "../engine/model";
import { GlassBtn } from "../components/GlassBtn";
import { Field } from "../components/ui";
import { Modal } from "../components/ui";
import { PageShell } from "../components/ui";
import { QuotaInfo } from "../types";
import { QuotaMeter } from "./UsagePage";
import { SetGroup } from "../components/ui";
import { SetRow } from "../components/ui";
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

export function SettingsPage({
  settings,
  patch,
  flash,
  onClearHistory,
  onRedoSetup,
  quota,
}: {
  settings: Settings;
  quota: QuotaInfo | null;
  patch: (p: Partial<Settings>) => void;
  flash: (t: string) => void;
  onClearHistory: () => void;
  onRedoSetup: () => void;
}) {
  const [keyOpen, setKeyOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [newKey, setNewKey] = useState("");
  const [testing, setTesting] = useState(false);
  const [keyMsg, setKeyMsg] = useState("");
  const masked = settings.apiKey ? `${settings.apiKey.slice(0, 7)}…${settings.apiKey.slice(-4)}` : "";

  const saveKey = async () => {
    const k = newKey.trim();
    if (!k) return;
    setTesting(true);
    setKeyMsg("");
    try {
      await checkKey(k);
      patch({ apiKey: k, source: "own" });
      // 自分のキーをアカウントにも保存する（別の端末や文字起こしで使うため）
      void fetch("/api/groq-key", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: k }),
        credentials: "same-origin",
      }).catch(() => undefined);
      setKeyOpen(false);
      setNewKey("");
      flash("APIキーを保存しました");
    } catch (e) {
      setKeyMsg(e instanceof Error ? e.message : "接続できませんでした");
    } finally {
      setTesting(false);
    }
  };

  const toggleReply = async (v: boolean) => {
    if (v && typeof Notification !== "undefined" && Notification.permission === "default") {
      const r = await Notification.requestPermission();
      if (r !== "granted") flash("通知が許可されていません（ブラウザの設定で変更できます）");
    }
    patch({ notifyReply: v });
  };

  const toggleAuto = async (v: boolean) => {
    if (v && typeof Notification !== "undefined" && Notification.permission === "default") {
      const r = await Notification.requestPermission();
      if (r !== "granted") flash("通知が許可されていません（ブラウザの設定で変更できます）");
    }
    patch({ notifyAuto: v });
  };

  return (
    <PageShell title="設定" desc="表示・通知・データの設定を変更できます">
      <SetGroup title="プロフィール">
        <div className="set-row">
          <span className="row-text">
            <b>表示名</b>
          </span>
          <input className="row-input" value={settings.name} maxLength={20} placeholder="未設定" onChange={(e) => patch({ name: e.target.value })} />
        </div>
      </SetGroup>

      <SetGroup title="AI の利用先">
        <div className="src-pick">
          <button className={`src-card ${settings.source === "server" ? "on" : ""}`} onClick={() => patch({ source: "server" })}>
            <b>サーバー（無料枠）</b>
            <small>仙人アカウントで、1日5回まで使えます。APIキーは不要です。</small>
          </button>
          <button
            className={`src-card ${settings.source === "own" ? "on" : ""}`}
            onClick={() => {
              if (!settings.apiKey) setKeyOpen(true);
              else patch({ source: "own" });
            }}
          >
            <b>自分のAPIキー</b>
            <small>{settings.apiKey ? "Groqのキーを使います。回数の制限はありません。" : "キーの登録が必要です。登録すると制限なく使えます。"}</small>
          </button>
        </div>
        {settings.source === "server" && (
          <div className="src-meter">
            <QuotaMeter quota={quota} />
          </div>
        )}
      </SetGroup>
      <SetGroup title="接続">
        <SetRow
          label="既定のモデル"
          desc={`${MODES[settings.mode].model}`}
          right={
            <div className="seg mini">
              {MODES.map((m, i) => (
                <button key={m.label} className={settings.mode === i ? "on" : ""} onClick={() => patch({ mode: i })}>
                  {m.label}
                </button>
              ))}
            </div>
          }
        />
        <SetRow
          label="モデル"
          desc={`${MODEL.label}（${MODEL.desc}）。ダウンロードや切り替えができます`}
          onClick={() => window.dispatchEvent(new Event("s1pm:models"))}
        />
        <SetRow label="初期設定をやり直す" desc="名前・APIキー・モデルを選び直せます" onClick={onRedoSetup} />
      </SetGroup>

      <SetGroup title="一般">
        <SetRow label="言語" value="日本語" />
        <SetRow label="テーマ" value="ダーク" />
        <SetRow
          label="デザイン"
          desc={settings.design === "glass" ? "ガラスのように透けて見える質感にします" : "今の見た目です（初期設定）"}
          right={
            <div className="seg mini">
              <button className={settings.design === "classic" ? "on" : ""} onClick={() => patch({ design: "classic" })}>
                標準
              </button>
              <button className={settings.design === "glass" ? "on" : ""} onClick={() => patch({ design: "glass" })}>
                Liquid Glass
              </button>
            </div>
          }
        />
      </SetGroup>

      <SetGroup title="回答と音声">
        <SetRow
          label="回答を読み上げる"
          desc="音声チャットで、回答を声で聞けます"
          right={<Switch label="回答を読み上げる" on={settings.speak} onChange={(v) => patch({ speak: v })} />}
        />
      </SetGroup>

      <SetGroup title="通知">
        <SetRow
          label="新しい返信の通知"
          desc="ほかのタブを見ているときに知らせます"
          right={<Switch label="新しい返信の通知" on={settings.notifyReply} onChange={toggleReply} />}
        />
        <SetRow
          label="自動化の結果の通知"
          right={<Switch label="自動化の結果の通知" on={settings.notifyAuto} onChange={toggleAuto} />}
        />
      </SetGroup>

      <SetGroup title="データ">
        <SetRow
          label="チャット履歴を保存"
          desc="オフにすると、新しい会話は履歴に残りません"
          right={<Switch label="チャット履歴を保存" on={settings.saveHistory} onChange={(v) => patch({ saveHistory: v })} />}
        />
        <SetRow label="すべての履歴を削除" danger onClick={() => setClearOpen(true)} />
      </SetGroup>

      <Modal open={keyOpen} title="APIキーを変更" onClose={() => setKeyOpen(false)}>
        <Field label="新しいAPIキー">
          <input type="password" value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder="gsk_..." autoComplete="off" autoFocus />
        </Field>
        {keyMsg && <p className="setup-err">{keyMsg}</p>}
        <div className="modal-actions">
          <GlassBtn className="ghost-pill sm" onClick={() => setKeyOpen(false)}>
            キャンセル
          </GlassBtn>
          <GlassBtn className="pill-btn sm" disabled={!newKey.trim() || testing} onClick={saveKey}>
            {testing ? "確認中…" : "接続テストして保存"}
          </GlassBtn>
        </div>
      </Modal>

      <Modal open={clearOpen} title="すべての履歴を削除しますか？" onClose={() => setClearOpen(false)}>
        <p className="modal-text">チャットの履歴がすべて消えます。プロジェクトやライブラリは残ります。</p>
        <div className="modal-actions">
          <GlassBtn className="ghost-pill sm" onClick={() => setClearOpen(false)}>
            キャンセル
          </GlassBtn>
          <GlassBtn
            className="pill-btn sm danger-btn"
            onClick={() => {
              setClearOpen(false);
              onClearHistory();
              flash("履歴を削除しました");
            }}
          >
            削除する
          </GlassBtn>
        </div>
      </Modal>
    </PageShell>
  );
}

/* ---------- 使用状況 ---------- */
