import { GlassBtn } from "../components/GlassBtn";
import { InfoRow } from "./UsagePage";
import { MeInfo } from "../types";
import { Modal } from "../components/ui";
import { QuotaInfo } from "../types";
import { QuotaMeter } from "./UsagePage";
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

export function AccountModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [info, setInfo] = useState<MeInfo | null>(null);
  const [quota, setQuota] = useState<QuotaInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const load = () => {
    setLoading(true);
    setErr("");
    fetch("/api/me", { credentials: "same-origin" })
      .then(async (r) => {
        const j = await r.json().catch(() => null);
        if (!r.ok || !j?.ok) throw new Error("アカウント情報を取得できませんでした");
        setInfo(j.user);
        setQuota(j.quota ?? null);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "取得できませんでした"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (open) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Modal open={open} title="アカウント" onClose={onClose}>
      {loading && <p className="modal-text">読み込んでいます…</p>}
      {err && <p className="setup-err">{err}</p>}
      {info && (
        <div className="acct-detail">
          <InfoRow label="名前" value={info.name || "未設定"} />
          <InfoRow
            label="メール"
            value={info.email ? `${info.email}${info.email_verified ? "（確認済み）" : "（未確認）"}` : "—"}
          />
          <InfoRow label="ポイント" value={info.points !== undefined ? `${info.points.toLocaleString()} pt` : "—"} />
          <QuotaMeter quota={quota} />
        </div>
      )}
      <div className="modal-actions">
        <GlassBtn className="ghost-pill sm" onClick={load} disabled={loading}>
          更新
        </GlassBtn>
        <GlassBtn className="pill-btn sm" onClick={onClose}>
          閉じる
        </GlassBtn>
      </div>
    </Modal>
  );
}
