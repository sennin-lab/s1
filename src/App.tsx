import { GlassBtn } from "./components/GlassBtn";
import { Account } from "./types";
import { AccountModal } from "./pages/AccountModal";
import { AccountState } from "./types";
import { BOTS } from "./constants";
import { ChatScreen } from "./components/ChatScreen";
import { GlassCtx } from "./context";
import { Handlers } from "./types";
import { LOGIN_ERRORS } from "./constants";
import { Lightbox } from "./components/Lightbox";
import { MenuItem } from "./types";
import { MenuState } from "./types";
import { Modal } from "./components/ui";
import { NEW_TITLE } from "./constants";
import { PLAN_LABEL } from "./constants";
import { Pages } from "./pages/Pages";
import { Popover } from "./components/Popover";
import { PreviewCtx } from "./context";
import { QuotaInfo } from "./types";
import { Sidebar } from "./components/Sidebar";
import { Tip } from "./types";
import { VIEW_TITLE } from "./constants";
import { View } from "./types";
import { autoTitle } from "./lib/titles";
import { applyOps, downloadBlob, filesOf, loadProject, runCodeTurn, saveProject } from "./lib/project";
import { openPullRequest } from "./lib/github";
import { bump } from "./lib/ui-utils";
import { copyText } from "./lib/ui-utils";
import { isDesktop } from "./lib/ui-utils";
import { notify } from "./lib/ui-utils";
import { pad } from "./lib/ui-utils";
import { saveToAccount } from "./lib/account";
import { shortDate } from "./lib/ui-utils";
import { useOnline } from "./hooks/useOnline";
import { usePresence } from "./hooks/usePresence";
import { ymd } from "./lib/ui-utils";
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
import * as I from "./icons";
import { Setup, Splash } from "./Setup";
import { ModelGate } from "./engine/ModelGate";
import { GLASS_CSS, GlassLayer } from "./components/liquid-glass/glass-layer";
import { applyEdits, buildContext, exportZip, loadZip, parseEdits, type Edit, type Files } from "./lib/codebase";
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
} from "./lib/api";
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
  type Proposal,
  type Project,
  type ReplyRef,
  type Settings,
  type Usage,
  thisMonth,
} from "./lib/store";

/* ==========================================================
   型・定数
   ========================================================== */

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [data, setData] = useState<Data>(loadData);
  // ようこそのアニメーションは、この端末で最初に開いたときだけ表示する
  const SPLASH_KEY = "chatmockup.splashSeen.v1";
  const [splash, setSplash] = useState(() => {
    try {
      return localStorage.getItem(SPLASH_KEY) !== "1";
    } catch {
      return false;
    }
  });
  const finishSplash = () => {
    try {
      localStorage.setItem(SPLASH_KEY, "1");
    } catch {
      /* 保存できなくても、この回は通常どおり進める */
    }
    setSplash(false);
  };
  const [activeId, setActiveId] = useState(0);
  const [pendingProject, setPendingProject] = useState<number | null>(null);
  const [pendingBot, setPendingBot] = useState<number | null>(null);
  const [view, setView] = useState<View>("chat");
  const [runningId, setRunningId] = useState<number | null>(null);
  const [replyTo, setReplyTo] = useState<ReplyRef | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [sideOpen, setSideOpen] = useState(() => {
    const p = new URLSearchParams(window.location.search).get("side");
    return p === "1" || (p === null && isDesktop());
  });
  const [dragging, setDragging] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [focusId, setFocusId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [lightbox, setLightbox] = useState<Att | null>(null);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [toast, setToast] = useState<{ t: string; k: number } | null>(null);
  const online = useOnline();
  const offlineBar = usePresence(!online, 320);
  const [retryNote, setRetryNote] = useState(false);
  const [loginState, setLoginState] = useState<AccountState>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [engineReady, setEngineReady] = useState(false);
  const [quota, setQuota] = useState<QuotaInfo | null>(null);

  const shellRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<number | null>(null);
  const gesture = useRef<{ x0: number; y0: number; p0: number; decided: boolean; active: boolean; p: number } | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const wheelAt = useRef(0);
  const saveTimer = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runningRef = useRef<number | null>(null);
  const settingsRef = useRef(settings);
  const dataRef = useRef(data);
  const latest = useRef<{ runAutomation: (a: Automation, today: string) => void } | null>(null);
  const loginRef = useRef<AccountState>(null);

  settingsRef.current = settings;
  dataRef.current = data;
  loginRef.current = loginState;

  // 確認中は何も出さない。未ログインなら、新規登録（初期設定）から始める
  const needSetup = false;
  // APIキーがあるか、仙人アカウントで連携していれば使える
  const hasKey = true;

  /* 表示に使う「いま開いているチャット」（まだ送っていない新しいチャットは仮の箱で持つ） */
  const active: Chat =
    data.chats.find((c) => c.id === activeId) ?? {
      id: 0,
      title: NEW_TITLE,
      messages: [],
      projectId: pendingProject,
      botId: pendingBot,
      titled: false,
      updated: 0,
    };
  const account: Account = { name: settings.name, connected: !!loginState?.loggedIn, plan: settings.plan };

  /* ---- 保存 ---- */
  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => saveData(data, settings.saveHistory), 300);
  }, [data, settings.saveHistory]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (!isDesktop()) setSideOpen(false);
      setSearchOpen(false);
      setQuery("");
      setRenamingId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const flash = (t: string) => {
    setToast({ t, k: Date.now() });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 1600);
  };

  /* 仙人アカウントのログイン状態を確かめる。ログインに失敗して戻ってきた場合は、理由を出す */
  useEffect(() => {
    const err = new URLSearchParams(window.location.search).get("login_error");
    if (err) window.history.replaceState(null, "", "/");
    fetch("/api/me", { credentials: "same-origin" })
      .then(async (r) => {
        if (!r.ok) return null;
        const j = await r.json();
        if (j?.quota) setQuota(j.quota);
        return j?.user ? { loggedIn: true, name: String(j.user.name ?? "") } : null;
      })
      .catch(() => null)
      .then((a) => setLoginState(a ?? { loggedIn: false, name: "" }));
    if (err) window.setTimeout(() => flash(LOGIN_ERRORS[err] ?? "ログインできませんでした"), 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* 今日の利用量を取り直す（メーターの表示用） */
  const refreshQuota = () =>
    fetch("/api/me", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.quota) setQuota(j.quota);
      })
      .catch(() => undefined);

  const patchSettings = (p: Partial<Settings>) => setSettings((s) => ({ ...s, ...p }));

  const glass = settings.design === "glass";
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.design = glass ? "glass" : "classic";
    const old = document.getElementById("glass-css");
    if (glass && !old) {
      const tag = document.createElement("style");
      tag.id = "glass-css";
      tag.textContent = GLASS_CSS;
      document.head.appendChild(tag);
    } else if (!glass && old) {
      old.remove();
    }
  }, [glass]);
  const openSetup = () => patchSettings({ onboarded: false });

  /* ---- スワイプ：スマホは画面のどこからでも、PCはサイドバー上で ---- */
  const setP = (p: number) => shellRef.current?.style.setProperty("--p", String(p));

  const onTouchStart = (e: TouchEvent) => {
    if (isDesktop()) {
      const tg = e.target as HTMLElement;
      if (!tg.closest?.(".sidebar") || tg.closest?.("input, textarea")) return;
      const t = e.touches[0];
      swipe.current = { x: t.clientX, y: t.clientY };
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest?.("textarea, input, pre, .code, .pop, .modal")) return;
    const t = e.touches[0];
    gesture.current = { x0: t.clientX, y0: t.clientY, p0: sideOpen ? 1 : 0, decided: false, active: false, p: sideOpen ? 1 : 0 };
  };

  const onTouchMove = (e: TouchEvent) => {
    const g = gesture.current;
    if (!g) return;
    const t = e.touches[0];
    const dx = t.clientX - g.x0;
    const dy = t.clientY - g.y0;
    if (!g.decided) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      g.decided = true;
      const horizontal = Math.abs(dx) > Math.abs(dy);
      const correctDir = sideOpen ? dx < 0 : dx > 0;
      if (!horizontal || !correctDir) {
        gesture.current = null;
        return;
      }
      g.active = true;
      setDragging(true);
    }
    if (!g.active) return;
    const w = document.querySelector<HTMLElement>(".sidebar")?.offsetWidth || 316;
    g.p = Math.min(1, Math.max(0, g.p0 + dx / w));
    setP(g.p);
  };

  const onTouchEnd = (e: TouchEvent) => {
    if (isDesktop()) {
      const s = swipe.current;
      swipe.current = null;
      if (!s) return;
      const last = e.changedTouches[0];
      const dx = last.clientX - s.x;
      const dy = last.clientY - s.y;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) setSideOpen(dx > 0);
      return;
    }
    const g = gesture.current;
    gesture.current = null;
    if (!g || !g.active) return;
    const last = e.changedTouches[0];
    const dx = last.clientX - g.x0;
    const flick = Math.abs(dx) > 40 && (dx > 0) !== sideOpen;
    const open = flick ? !sideOpen : g.p > 0.4;
    setDragging(false);
    shellRef.current?.style.removeProperty("--p");
    setSideOpen(open);
  };

  /* PCでトラックパッドの横スワイプでも開閉する（サイドバー上で） */
  const onWheel = (e: RWheelEvent<HTMLDivElement>) => {
    if (!isDesktop()) return;
    if (!(e.target as HTMLElement).closest(".sidebar")) return;
    if (Math.abs(e.deltaX) < 24 || Math.abs(e.deltaX) < Math.abs(e.deltaY)) return;
    const now = Date.now();
    if (now - wheelAt.current < 700) return;
    wheelAt.current = now;
    setSideOpen(e.deltaX < 0);
  };

  /* ---- チャットの書き換え（すべて最新の状態に対して行う） ---- */
  const patchChat = (id: number, f: (c: Chat) => Chat) =>
    setData((d) => ({ ...d, chats: d.chats.map((c) => (c.id === id ? f(c) : c)) }));

  const patchMsg = (chatId: number, msgId: number, p: Partial<Msg>) =>
    patchChat(chatId, (c) => ({ ...c, messages: c.messages.map((m) => (m.id === msgId ? { ...m, ...p } : m)) }));

  const setTitle = (id: number, title: string, titled: boolean) => patchChat(id, (c) => (c.titled && !titled ? c : { ...c, title, titled }));

  const systemFor = (botId?: number | null) => BOTS.find((b) => b.id === botId)?.prompt ?? DEFAULT_SYSTEM;

  /* プロジェクト（zip・GitHub）を読んで、変更案を作る。返答は通常の返答と同じ場所に出す */
  const runCodeReply = async (
    chatId: number,
    history: Msg[],
    assistantId: number,
    codeId: string,
    opts: { retitle?: boolean; notice?: "reply" | "auto" },
  ) => {
    const s = settingsRef.current;
    const mode = MODES[s.mode] ?? MODES[0];
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    runningRef.current = chatId;
    setRunningId(chatId);
    const started = Date.now();
    const lastUser = [...history].reverse().find((m) => m.role === "user");
    const prior = history
      .filter((m) => m.id !== lastUser?.id && !m.error && m.text)
      .slice(-6)
      .map((m) => `${m.role === "user" ? "ユーザー" : "アシスタント"}: ${m.text.slice(0, 400)}`)
      .join("\n");

    let text = "";
    let failed = false;
    let proposal: Proposal | undefined;
    patchMsg(chatId, assistantId, { text: "プロジェクトを読んでいます…" });
    try {
      const p = await loadProject(codeId);
      if (!p) throw new Error("プロジェクトが見つかりません。zip か GitHub から、もう一度読み込んでください");
      const r = await runCodeTurn({
        route: routeOf(s),
        model: mode.model,
        name: p.name,
        files: filesOf(p),
        request: lastUser?.text || "このプロジェクトの内容を教えてください",
        history: prior,
        signal: ctrl.signal,
        onStatus: (t) => patchMsg(chatId, assistantId, { text: t }),
      });
      const hasOps = r.ops.edits.length + r.ops.creates.length > 0;
      text = r.message || (hasOps ? "変更案を作りました。内容を確かめて「適用する」を押してください" : "（返答がありませんでした）");
      if (hasOps) {
        proposal = {
          status: "pending",
          codeId,
          projectName: p.name,
          repo: p.repo,
          message: r.message,
          ops: r.ops,
          changes: r.changes,
          errors: r.errors,
        };
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        failed = true;
        text = `⚠ ${e instanceof Error ? e.message : "返答を作れませんでした"}`;
      }
    }

    abortRef.current = null;
    runningRef.current = null;
    setRunningId(null);

    const seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
    const finalText = text || (ctrl.signal.aborted ? "（停止しました）" : "（返答がありませんでした）");
    patchMsg(chatId, assistantId, { text: finalText, streaming: false, seconds, error: failed, proposal });

    if (!failed && opts.retitle) {
      const chat = dataRef.current.chats.find((c) => c.id === chatId);
      const userText = lastUser?.text ?? "";
      if (chat && !chat.titled && userText) {
        setTitle(chatId, userText.slice(0, 16), false);
        await autoTitle(routeOf(s), chatId, userText, finalText, setTitle);
      }
    }
    void refreshQuota();
    if (!failed && opts.notice === "reply" && s.notifyReply && document.hidden) {
      notify("返信が届きました", finalText.slice(0, 60));
    }
  };

  /* 変更案の操作：適用・破棄・zipで書き出し・GitHub のプルリクエスト */
  const proposalAction = async (msgId: number, action: "apply" | "discard" | "zip" | "pr") => {
    const chatId = active.id;
    const msg = active.messages.find((m) => m.id === msgId);
    const pr = msg?.proposal;
    if (!msg || !pr) return;
    const update = (f: Partial<Proposal>) => patchMsg(chatId, msgId, { proposal: { ...pr, ...f } });

    if (action === "discard") {
      update({ status: "discarded", changes: undefined });
      return;
    }
    const p = await loadProject(pr.codeId);
    if (!p) {
      flash("プロジェクトが見つかりません");
      return;
    }
    if (action === "zip") {
      downloadBlob(await exportZip(filesOf(p)), `${p.name}-edited.zip`);
      return;
    }
    if (action === "apply") {
      const r = applyOps(filesOf(p), pr.ops);
      if (r.changes.length === 0) {
        update({ errors: r.errors });
        flash("反映できる変更がありませんでした");
        return;
      }
      const saved = await saveProject({ ...p, files: [...r.files], updated: Date.now() });
      update({ status: "applied", changes: undefined, errors: r.errors, appliedPaths: r.changes.map((c) => c.path) });
      flash(saved ? `${r.changes.length}件のファイルに適用しました` : "適用しました（この端末に保存できないため、ページを閉じると消えます）");
      return;
    }
    if (action === "pr") {
      if (!p.repo) return;
      const f = filesOf(p);
      const files = (pr.appliedPaths ?? []).filter((x) => f.has(x)).map((path) => ({ path, content: f.get(path) ?? "" }));
      if (files.length === 0) {
        flash("プルリクエストにする変更がありません");
        return;
      }
      flash("プルリクエストを作っています…");
      try {
        const message = pr.message || "AIによる変更";
        const res = await openPullRequest({
          repo: p.repo,
          base: p.ref || undefined,
          branch: `ai-edit-${Date.now().toString(36)}`,
          title: message.split("\n")[0].slice(0, 80),
          body: `${message}\n\nチャットから作成しました。`,
          message,
          files,
        });
        update({ prUrl: res.url });
        flash("プルリクエストを作りました");
      } catch (e) {
        flash(e instanceof Error ? e.message : "プルリクエストを作れませんでした");
      }
    }
  };

  const detachCode = () => patchChat(active.id, (c) => ({ ...c, codeId: null, codeName: undefined }));

  /* 返答を作って、メッセージへ少しずつ流し込む */
  const runReply = async (
    chatId: number,
    history: Msg[],
    assistantId: number,
    system: string,
    opts: { retitle?: boolean; notice?: "reply" | "auto"; codeId?: string | null } = {},
  ) => {
    // プロジェクトがあるチャットは、プロジェクトに対して答える（大きなプロジェクトでも送る量を抑える）
    if (opts.codeId) return runCodeReply(chatId, history, assistantId, opts.codeId, opts);
    const s = settingsRef.current;
    const mode = MODES[s.mode] ?? MODES[0];
    const { messages, hasImage } = toApiMessages(system, history);
    // 画像があるときは、画像を読めるモデルを使う（そのときは思考表示なし）
    const model = hasImage ? VISION_MODEL : mode.model;
    const reasoning = !hasImage && mode.reasoning;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    runningRef.current = chatId;
    setRunningId(chatId);
    const started = Date.now();
    let text = "";
    let thought = "";
    let failed = false;

    try {
      await streamChat({
        route: routeOf(s),
        model,
        messages,
        reasoning,
        signal: ctrl.signal,
        onText: (t) => {
          text += t;
          patchMsg(chatId, assistantId, { text });
        },
        onReasoning: (t) => {
          thought += t;
          patchMsg(chatId, assistantId, { reasoning: thought });
        },
      });
    } catch (e) {
      const aborted = e instanceof DOMException && e.name === "AbortError";
      if (!aborted) {
        failed = true;
        text = `⚠ ${e instanceof Error ? e.message : "返答を作れませんでした"}`;
      }
    }

    abortRef.current = null;
    runningRef.current = null;
    setRunningId(null);

    const seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
    const finalText = text || (ctrl.signal.aborted ? "（停止しました）" : "（返答がありませんでした）");
    patchMsg(chatId, assistantId, {
      text: finalText,
      streaming: false,
      seconds,
      error: failed,
      reasoning: thought || undefined,
    });

    if (!failed && opts.retitle) {
      const chat = dataRef.current.chats.find((c) => c.id === chatId);
      const userText = [...history].reverse().find((x) => x.role === "user")?.text ?? "";
      if (chat && !chat.titled && userText) {
        setTitle(chatId, userText.slice(0, 16), false);
        await autoTitle(routeOf(s), chatId, userText, finalText, setTitle);
      }
    }

    void refreshQuota();
    if (!failed && opts.notice === "reply" && s.notifyReply && document.hidden) {
      notify("返信が届きました", finalText.slice(0, 60));
    }
    if (!failed && opts.notice === "auto" && s.notifyAuto) {
      notify("自動化の結果ができました", finalText.slice(0, 60));
    }
  };

  const newChat = (projectId: number | null = null, botId: number | null = null) => {
    setActiveId(0);
    setPendingProject(projectId);
    setPendingBot(botId);
    setView("chat");
    setEditingId(null);
    setFocusId(null);
    setReplyTo(null);
  };

  const send = (text: string, atts?: Att[], reply?: ReplyRef) => {
    if (!settingsRef.current.apiKey && !loginRef.current?.loggedIn) {
      openSetup();
      return;
    }
    if (runningRef.current !== null) return;
    const now = Date.now();
    const userMsg: Msg = { id: now, role: "user", text, atts, reply };
    const asstId = now + 1;
    const asst: Msg = { id: asstId, role: "assistant", text: "", streaming: true };
    const imgs = (atts ?? []).filter((a) => a.kind === "image").length;
    const isNew = active.id === 0 || !data.chats.some((c) => c.id === active.id);
    const chatId = isNew ? now : active.id;
    // 添付にプロジェクトがあれば、そのチャットはプロジェクトを扱う。なければ、今までのプロジェクトを引き継ぐ
    const proj = atts?.find((a) => a.kind === "project");
    const codeId = proj?.projectId ?? (isNew ? null : (active.codeId ?? null));
    const codeName = proj ? proj.name : isNew ? undefined : active.codeName;

    if (isNew) {
      const chat: Chat = {
        id: now,
        title: NEW_TITLE,
        messages: [userMsg, asst],
        projectId: pendingProject,
        botId: pendingBot,
        titled: false,
        updated: now,
        codeId,
        codeName,
      };
      setData((d) => ({ ...d, chats: [chat, ...d.chats], usage: bump(d.usage, 1, imgs) }));
      setActiveId(now);
      setPendingProject(null);
      setPendingBot(null);
    } else {
      setData((d) => ({
        ...d,
        chats: d.chats.map((c) =>
          c.id === chatId ? { ...c, messages: [...c.messages, userMsg, asst], updated: now, codeId, codeName } : c,
        ),
        usage: bump(d.usage, 1, imgs),
      }));
    }
    setFocusId(null);
    const prev = isNew ? [] : active.messages;
    void runReply(chatId, [...prev, userMsg], asstId, systemFor(active.botId), { retitle: !active.titled, notice: "reply", codeId });
  };

  const saveEdit = (msgId: number, text: string) => {
    if (!text || runningRef.current !== null) return;
    const idx = active.messages.findIndex((m) => m.id === msgId);
    if (idx < 0) return;
    const kept = [...active.messages.slice(0, idx), { ...active.messages[idx], text }];
    const asstId = Date.now() + 1;
    setEditingId(null);
    setData((d) => ({
      ...d,
      chats: d.chats.map((c) => (c.id === active.id ? { ...c, messages: [...kept, { id: asstId, role: "assistant", text: "", streaming: true }] } : c)),
      usage: bump(d.usage, 1, 0),
    }));
    void runReply(active.id, kept, asstId, systemFor(active.botId), { notice: "reply", codeId: active.codeId ?? null });
  };

  const regen = (assistantId: number) => {
    if (runningRef.current !== null) return;
    const idx = active.messages.findIndex((m) => m.id === assistantId);
    if (idx < 0) return;
    const history = active.messages.slice(0, idx);
    setData((d) => ({
      ...d,
      chats: d.chats.map((c) =>
        c.id === active.id
          ? {
              ...c,
              messages: c.messages.map((m) =>
                m.id === assistantId
                  ? { ...m, text: "", streaming: true, error: false, seconds: undefined, reasoning: undefined, proposal: undefined }
                  : m,
              ),
            }
          : c,
      ),
    }));
    flash("再生成しています");
    void runReply(active.id, history, assistantId, systemFor(active.botId), { notice: "reply", codeId: active.codeId ?? null });
  };

  const stop = () => abortRef.current?.abort();

  const copy = async (t: string) => {
    const ok = await copyText(t);
    flash(ok ? "コピーしました" : "コピーできませんでした");
  };

  const share = async (t: string) => {
    if (navigator.share) {
      try {
        await navigator.share({ text: t });
      } catch {
        /* 共有をキャンセルした */
      }
      return;
    }
    const ok = await copyText(t);
    flash(ok ? "共有用にコピーしました" : "共有できませんでした");
  };

  const removeMsg = (id: number) => {
    setData((d) => ({ ...d, chats: d.chats.map((c) => (c.id === active.id ? { ...c, messages: c.messages.filter((m) => m.id !== id) } : c)) }));
    flash("削除しました");
  };

  const toLibrary = (text: string) => {
    const kind = text.includes("```") ? "コード" : "文書";
    const title =
      (text.replace(/```[\s\S]*?```/g, "").split("\n").find((l) => l.trim()) ?? "無題")
        .replace(/[#*`]/g, "")
        .trim()
        .slice(0, 24) || "無題";
    setData((d) => ({ ...d, library: [{ id: Date.now(), kind, title, body: text, date: shortDate() }, ...d.library] }));
    flash("ライブラリに保存しました");
  };

  /* ---- 最近のチャットの「…」メニューの操作 ---- */
  const renameChat = (id: number, title: string | null) => {
    if (title !== null && title.trim()) {
      const t = title.trim();
      patchChat(id, (c) => ({ ...c, title: t, titled: true }));
    }
    setRenamingId(null);
  };

  const moveChat = (id: number, projectId: number | null) => {
    patchChat(id, (c) => ({ ...c, projectId }));
    const name = projectId === null ? null : data.projects.find((p) => p.id === projectId)?.name;
    flash(name ? `「${name}」に移動しました` : "プロジェクトから外しました");
  };

  const deleteChat = (id: number) => {
    setData((d) => ({ ...d, chats: d.chats.filter((c) => c.id !== id) }));
    if (activeId === id) setActiveId(0);
    setRenamingId(null);
    flash("削除しました");
  };

  /* ---- 自動化（開いている間、設定時刻に実行） ---- */
  const runAutomation = (a: Automation, today: string) => {
    if (runningRef.current !== null) return;
    const id = Date.now();
    const user: Msg = { id, role: "user", text: a.prompt };
    const asst: Msg = { id: id + 1, role: "assistant", text: "", streaming: true };
    setData((d) => ({
      ...d,
      chats: [{ id, title: NEW_TITLE, messages: [user, asst], titled: false, updated: id, projectId: null }, ...d.chats],
      automations: d.automations.map((x) => (x.id === a.id ? { ...x, lastDay: today } : x)),
    }));
    void runReply(id, [user], asst.id, DEFAULT_SYSTEM, { retitle: true, notice: "auto" });
  };
  latest.current = { runAutomation };

  useEffect(() => {
    // 開いた瞬間には実行しない。開いたあとに来た設定時刻だけを実行する（アクセスしただけでチャットが始まらないように）
    const boot = (() => {
      const n = new Date();
      return `${pad(n.getHours())}:${pad(n.getMinutes())}`;
    })();
    let armed = false;
    const tick = () => {
      const s = settingsRef.current;
      if (!s.apiKey || runningRef.current !== null) return;
      const now = new Date();
      const day = now.getDay();
      const hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
      if (hm !== boot) armed = true;
      if (!armed) return;
      const today = ymd(now);
      const due = dataRef.current.automations.find(
        (a) =>
          a.on &&
          a.time === hm &&
          a.lastDay !== today &&
          (a.freq === "毎日" || (a.freq === "平日" && day >= 1 && day <= 5) || (a.freq === "毎週金曜" && day === 5)),
      );
      if (due) latest.current?.runAutomation(due, today);
    };
    const t = window.setInterval(tick, 20000);
    return () => window.clearInterval(t);
  }, []);

  /* ---- 音声チャットの会話を、一つのチャットとして残す ---- */


  const handlers: Handlers = {
    source: settings.source,
    onSend: (t, atts) => {
      send(t, atts, replyTo ?? undefined);
      setReplyTo(null);
    },
    onStop: stop,
    onMenu: (m, x, y) => {
      setMenu({ msg: m, x, y });
      setMenuOpen(true);
    },
    onSaveEdit: saveEdit,
    onCancelEdit: () => setEditingId(null),
    onCopy: copy,
    onShare: share,
    onRegen: regen,
    onMode: (i) => patchSettings({ mode: i }),
    onNotice: flash,
    onNeedKey: openSetup,
    replyTo,
    onClearReply: () => setReplyTo(null),
    onProposal: (msgId, action) => void proposalAction(msgId, action),
    onDetachCode: detachCode,
  };

  const menuItems: MenuItem[] = menu
    ? menu.msg.role === "user"
      ? [
          { label: "返信", Icon: I.ReplyIcon, fn: () => setReplyTo({ id: menu.msg.id, role: menu.msg.role, text: menu.msg.text.slice(0, 160) }) },
          { label: "編集", Icon: I.EditIcon, fn: () => setEditingId(menu.msg.id) },
          { label: "コピー", Icon: I.CopyIcon, fn: () => copy(menu.msg.text) },
          { label: "削除", Icon: I.TrashIcon, fn: () => removeMsg(menu.msg.id), danger: true },
        ]
      : [
          { label: "返信", Icon: I.ReplyIcon, fn: () => setReplyTo({ id: menu.msg.id, role: menu.msg.role, text: menu.msg.text.slice(0, 160) }) },
          { label: "コピー", Icon: I.CopyIcon, fn: () => copy(menu.msg.text) },
          { label: "共有", Icon: I.ShareIcon, fn: () => share(menu.msg.text) },
          { label: "再生成", Icon: I.RefreshIcon, fn: () => regen(menu.msg.id) },
          { label: "ライブラリに保存", Icon: I.LibraryIcon, fn: () => toLibrary(menu.msg.text) },
          { label: "削除", Icon: I.TrashIcon, fn: () => removeMsg(menu.msg.id), danger: true },
        ]
    : [];

  const preview = (a: Att) => setLightbox(a);

  /* 文字を選ぶと、近くに「返信」が出る */
  useEffect(() => {
    const onSel = () => {
      const sel = window.getSelection();
      const an = sel?.anchorNode;
      const el = an instanceof Element ? an : an?.parentElement;
      const mEl = el?.closest<HTMLElement>("[data-mid]");
      const text = sel?.toString().trim() ?? "";
      const focusedField = document.activeElement?.matches("textarea, input");
      if (!sel || sel.isCollapsed || !text || !mEl || !mEl.closest(".messages") || focusedField) {
        setTip(null);
        return;
      }
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      setTip({
        text: text.slice(0, 160),
        id: Number(mEl.dataset.mid),
        role: mEl.classList.contains("user") ? "user" : "assistant",
        x: rect.left + rect.width / 2,
        y: rect.top,
      });
    };
    // スクロールしたら位置がずれるので消す
    const onScroll = () => setTip(null);
    document.addEventListener("selectionchange", onSel);
    document.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("selectionchange", onSel);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, []);

  const openResult = (chatId: number, msgId: number | null) => {
    setActiveId(chatId);
    setView("chat");
    setFocusId(msgId);
    setEditingId(null);
    setSearchOpen(false);
    setQuery("");
    if (!isDesktop()) setSideOpen(false);
  };

  const toggleSearch = () => {
    if (!searchOpen && isDesktop()) setSideOpen(true);
    setSearchOpen((s) => !s);
    setQuery("");
  };

  const logout = async () => {
    setLogoutOpen(false);
    await fetch("/auth/logout", { method: "POST" }).catch(() => undefined);
    setLoginState({ loggedIn: false, name: "" });
    patchSettings({ apiKey: "", onboarded: false });
    flash("ログアウトしました");
  };

  const clearHistory = () => {
    setData((d) => ({ ...d, chats: [] }));
    setActiveId(0);
  };

  const sorted = [...data.chats].sort((a, b) => b.updated - a.updated);

  return (
    <PreviewCtx.Provider value={preview}>
    <GlassCtx.Provider value={glass}>
      {!splash && <ModelGate onReady={() => setEngineReady(true)} />}
      {splash && <Splash onDone={finishSplash} />}
      {!splash && needSetup && (
        <Setup
          initial={settings}
          loggedIn={!!loginState?.loggedIn}
          accountName={loginState?.name ?? ""}
          onFinish={(s) => {
            setSettings(s);
            void saveToAccount(s);
            flash("準備できました");
          }}
        />
      )}

      <div
        ref={shellRef}
        className={`shell ${sideOpen ? "side-open" : ""} ${dragging ? "dragging" : ""}`}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        onWheel={onWheel}
      >
        <Sidebar
          open={sideOpen}
          searchOpen={searchOpen}
          onToggleSearch={toggleSearch}
          query={query}
          onQuery={setQuery}
          chats={sorted}
          activeId={active.id}
          onSelectChat={(id) => {
            setActiveId(id);
            setView("chat");
            setFocusId(null);
            setEditingId(null);
            setRenamingId(null);
            if (!isDesktop()) setSideOpen(false);
          }}
          onOpenResult={openResult}
          onToggle={() => setSideOpen((o) => !o)}
          onNew={() => {
            newChat();
            if (!isDesktop()) setSideOpen(false);
          }}
          view={view}
          onView={(v) => {
            setView(v);
            if (!isDesktop()) setSideOpen(false);
          }}
          projects={data.projects}
          renamingId={renamingId}
          onStartRename={(id) => setRenamingId(id)}
          onRename={renameChat}
          onMoveChat={moveChat}
          onDeleteChat={deleteChat}
          account={account}
          onLogout={() => setLogoutOpen(true)}
          onOpenAccount={() => setAccountOpen(true)}
        />
        <div className="scrim" onClick={() => setSideOpen(false)} aria-hidden="true" />

        <main className="panel">
          <header className="topbar">
            <GlassBtn className="circle-btn menu-btn" onClick={() => setSideOpen((o) => !o)} aria-label="サイドバーを開閉">
              <I.MenuIcon size={19} />
            </GlassBtn>
            <div className="title" key={view === "chat" ? active.title : view}>
              {view === "chat" ? active.title : VIEW_TITLE[view]}
            </div>
            <GlassBtn className="circle-btn" onClick={() => newChat()} aria-label="新しいチャット">
              <I.ComposeIcon size={18} />
            </GlassBtn>
          </header>

          {view === "chat" ? (
            <ChatScreen
              chat={active}
              busy={runningId === active.id}
              editingId={editingId}
              focusId={focusId}
              offline={!online}
              hasKey={hasKey}
              name={settings.name}
              mode={settings.mode}
              h={handlers}
            />
          ) : (
            <Pages
              view={view}
              quota={quota}
              data={data}
              settings={settings}
              patch={patchSettings}
              setAutomations={(f) => setData((d) => ({ ...d, automations: f(d.automations) }))}
              onRunAutomation={(a) => runAutomation(a, ymd(new Date()))}
              onCreateProject={(name, desc) =>
                setData((d) => ({
                  ...d,
                  projects: [...d.projects, { id: Date.now(), name, desc: desc || "チャットを整理するプロジェクト" }],
                }))
              }
              onDeleteProject={(id) =>
                setData((d) => ({
                  ...d,
                  projects: d.projects.filter((p) => p.id !== id),
                  chats: d.chats.map((c) => (c.projectId === id ? { ...c, projectId: null } : c)),
                }))
              }
              onNewChat={(pid, bid) => newChat(pid ?? null, bid ?? null)}
              onOpenChat={(id) => {
                setActiveId(id);
                setView("chat");
                setFocusId(null);
                setEditingId(null);
              }}
              onDeleteLibrary={(id) => setData((d) => ({ ...d, library: d.library.filter((x) => x.id !== id) }))}
              onClearHistory={clearHistory}
              onRedoSetup={openSetup}
              onPlan={(p) => {
                patchSettings({ plan: p });
                flash(`${PLAN_LABEL[p]}に変更しました（表示のみ）`);
              }}
              flash={flash}
            />
          )}
        </main>


        <Lightbox att={lightbox} onClose={() => setLightbox(null)} />

        <AccountModal open={accountOpen} onClose={() => setAccountOpen(false)} />

        <Modal open={logoutOpen} title="ログアウトしますか？" onClose={() => setLogoutOpen(false)}>
          <p className="modal-text">この端末からログアウトします。アカウントの履歴は残ります。</p>
          <div className="modal-actions">
            <GlassBtn className="ghost-pill sm" onClick={() => setLogoutOpen(false)}>
              キャンセル
            </GlassBtn>
            <GlassBtn className="pill-btn sm danger-btn" onClick={logout}>
              ログアウト
            </GlassBtn>
          </div>
        </Modal>

        {menu && (
          <Popover open={menuOpen} anchor={{ x: menu.x, y: menu.y, above: false }} width={190} onClose={() => setMenuOpen(false)} className="ctx-pop">
            {menuItems.map(({ label, Icon, fn, danger }) => (
              <button
                key={label}
                className={`pop-item ${danger ? "danger" : ""}`}
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  fn();
                }}
              >
                <span className="pop-icon">
                  <Icon size={16} />
                </span>
                <span>{label}</span>
              </button>
            ))}
          </Popover>
        )}

        {offlineBar.present && (
          <div className={`offline-bar ${offlineBar.leaving ? "leaving" : ""}`} role="alert">
            <span className="offline-icon">
              <I.WifiOffIcon size={17} />
            </span>
            <span className="offline-text">
              <b>ネットに繋がってないです</b>
              <small>{retryNote ? "まだ繋がっていません。繋げてからもう一度お試しください" : "繋げてください"}</small>
            </span>
            <button
              className="offline-btn"
              onClick={() => {
                if (navigator.onLine) return;
                setRetryNote(true);
              }}
            >
              再接続を確認
            </button>
          </div>
        )}

        {tip && (
          <div className="reply-tip" style={{ left: tip.x, top: tip.y }}>
            <button
              className="reply-tip-btn"
              onMouseDown={(e) => e.preventDefault()}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setReplyTo({ id: tip.id, role: tip.role, text: tip.text });
                setTip(null);
                window.getSelection()?.removeAllRanges();
              }}
            >
              <I.ReplyIcon size={15} />
              <span>返信</span>
            </button>
          </div>
        )}

        {toast && (
          <div className="toast" key={toast.k} role="status">
            {toast.t}
          </div>
        )}
      </div>
    </GlassCtx.Provider>
    </PreviewCtx.Provider>
  );
}
