import { useEffect, useRef, useState } from "react";
import { CACHE_NAME, DEFAULT_LEVEL, FILES, LEVELS, MODEL, SUGGESTIONS, SYSTEM, fileUrl, type Level } from "./model";

type Msg = { id: string; role: "user" | "assistant"; text: string };
type Chat = { id: string; title: string; messages: Msg[]; updated: number };
type DlItem = { file: string; state: "waiting" | "downloading" | "done" | "error"; got: number; total: number };
type Status = "checking" | "need-download" | "downloading" | "loading" | "ready" | "error";

const STORE_KEY = "s1pm.chats.v1";
const MAX_CHATS = 30;
const uid = () =>
  crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

// 画面に出すメッセージから、配布元の名前や通信先を伏せる
const hideSource = (s: string) =>
  s
    .split(MODEL.repo).join("（モデル）")
    .replace(/https?:\/\/\S+/g, "（通信先）")
    .replace(/huggingface\.co\S*/g, "（通信先）");

const loadChats = (): Chat[] => {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) ?? "[]");
    return Array.isArray(s) ? s.filter((c) => c && Array.isArray(c.messages)) : [];
  } catch {
    return [];
  }
};

async function isModelCached(): Promise<boolean> {
  if (!("caches" in window)) return false;
  const cache = await caches.open(CACHE_NAME);
  for (const f of FILES) if (!(await cache.match(fileUrl(f)))) return false;
  return true;
}

const hasGPU = () => "gpu" in navigator;

const loadLevel = (): string => {
  const id = localStorage.getItem("s1pm.level") ?? DEFAULT_LEVEL;
  return LEVELS.some((l) => l.id === id) ? id : DEFAULT_LEVEL;
};
const baseName = (p: string) => p.split("/").pop() ?? p;

export default function App() {
  const [chats, setChats] = useState<Chat[]>(loadChats);
  const [curId, setCurId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>("checking");
  const [statusMsg, setStatusMsg] = useState("");
  const [cached, setCached] = useState(false);
  const [queue, setQueue] = useState<DlItem[]>([]);
  const [input, setInput] = useState("");
  const [sideOpen, setSideOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [levelId, setLevelId] = useState<string>(loadLevel);
  const level: Level = LEVELS.find((l) => l.id === levelId) ?? LEVELS[1];

  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef<{ chatId: string; aId: string } | null>(null);
  const dlRunning = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);

  const cur = chats.find((c) => c.id === curId) ?? null;

  // 会話は端末に保存（上限 MAX_CHATS 件）
  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(chats.slice(0, MAX_CHATS)));
    } catch {
      /* 保存容量が足りないときは何もしない */
    }
  }, [chats]);

  useEffect(() => {
    localStorage.setItem("s1pm.level", levelId);
  }, [levelId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [cur?.messages.length, busy]);

  // 起動時：モデルが保存済みなら読み込む、なければダウンロードを促す
  useEffect(() => {
    let alive = true;
    isModelCached().then((ok) => {
      if (!alive) return;
      setCached(ok);
      if (ok) loadModel();
      else setStatus("need-download");
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onWorker = (d: { type: string; text?: string; message?: string }) => {
    switch (d.type) {
      case "ready":
        setStatus("ready");
        setStatusMsg("");
        break;
      case "token": {
        const p = pendingRef.current;
        if (!p) break;
        const piece = d.text ?? "";
        setChats((prev) =>
          prev.map((c) =>
            c.id !== p.chatId
              ? c
              : { ...c, messages: c.messages.map((m) => (m.id === p.aId ? { ...m, text: m.text + piece } : m)) },
          ),
        );
        break;
      }
      case "done":
        pendingRef.current = null;
        setBusy(false);
        break;
      case "error": {
        const p = pendingRef.current;
        if (p) {
          // 返答中のエラー
          pendingRef.current = null;
          setBusy(false);
          setChats((prev) =>
            prev.map((c) =>
              c.id !== p.chatId
                ? c
                : {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === p.aId && !m.text ? { ...m, text: "回答できませんでした。もう一度お試しください" } : m,
                    ),
                  },
            ),
          );
        } else {
          // 読み込みのエラー
          setStatus("error");
          setStatusMsg(hideSource(d.message ?? "読み込みに失敗しました"));
        }
        break;
      }
    }
  };

  const ensureWorker = () => {
    if (!workerRef.current) {
      const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent) => onWorker(e.data);
      workerRef.current = w;
    }
    return workerRef.current;
  };

  function loadModel() {
    setStatus("loading");
    setStatusMsg("読み込んでいます…");
    ensureWorker().postMessage({ type: "load", device: hasGPU() ? "webgpu" : "wasm" });
  }

  const setItem = (i: number, p: Partial<DlItem>) =>
    setQueue((q) => q.map((it, j) => (j === i ? { ...it, ...p } : it)));

  // ダウンロード（保存されたファイルは、オフラインでも読み込める）
  async function startDownload() {
    if (dlRunning.current) return;
    dlRunning.current = true;
    setQueue(FILES.map((f) => ({ file: f, state: "waiting", got: 0, total: 0 })));
    setStatus("downloading");
    setStatusMsg("ダウンロードしています…");
    let ok = true;
    try {
      const cache = await caches.open(CACHE_NAME);
      for (let i = 0; i < FILES.length; i++) {
        const url = fileUrl(FILES[i]);
        if (await cache.match(url)) {
          setItem(i, { state: "done" });
          continue;
        }
        setItem(i, { state: "downloading" });
        const res = await fetch(url);
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        const total = Number(res.headers.get("content-length")) || 0;
        const reader = res.body.getReader();
        const parts: Uint8Array[] = [];
        let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          parts.push(value);
          got += value.byteLength;
          setItem(i, { got, total });
        }
        await cache.put(
          url,
          new Response(new Blob(parts as BlobPart[]), {
            headers: { "Content-Type": res.headers.get("Content-Type") ?? "application/octet-stream" },
          }),
        );
        setItem(i, { state: "done", got, total: total || got });
      }
    } catch {
      ok = false;
      setQueue((q) => q.map((it) => (it.state === "downloading" ? { ...it, state: "error" } : it)));
      setStatusMsg("ダウンロードできませんでした。通信を確認して、もう一度お試しください");
    } finally {
      dlRunning.current = false;
    }
    if (ok) {
      setCached(true);
      loadModel();
    } else {
      setStatus("need-download");
    }
  }

  function send(text: string) {
    const t = text.trim();
    if (!t || busy) return;
    if (status !== "ready") {
      setStatusMsg(status === "need-download" ? "先にモデルをダウンロードしてください" : "準備ができるまでお待ちください");
      return;
    }
    const chatId = curId ?? uid();
    const aId = uid();
    const base: Chat = cur ?? { id: chatId, title: t.slice(0, 20), messages: [], updated: Date.now() };
    const history: Msg[] = [...base.messages, { id: uid(), role: "user", text: t }];
    const next: Chat = {
      ...base,
      messages: [...history, { id: aId, role: "assistant", text: "" }],
      updated: Date.now(),
    };
    setChats((prev) => [next, ...prev.filter((c) => c.id !== chatId)]);
    setCurId(chatId);
    setInput("");
    setBusy(true);
    pendingRef.current = { chatId, aId };
    ensureWorker().postMessage({
      type: "generate",
      preset: { maxNew: level.maxNew, hist: level.hist },
      messages: [
        { role: "system", content: SYSTEM },
        ...history.map((m) => ({ role: m.role, content: m.text })),
      ],
    });
  }

  function deleteChat(id: string) {
    setChats((prev) => prev.filter((c) => c.id !== id));
    if (curId === id) setCurId(null);
  }

  const canChat = status === "ready";

  function StatusCard() {
    if (status === "ready") return null;
    if (status === "need-download") {
      return (
        <div className="s1-card">
          <div className="s1-card-title">{MODEL.label} をダウンロード</div>
          <p>一度ダウンロードすると、この端末に保存され、オフラインでも使えます。</p>
          <div className="s1-row">
            <button className="s1-btn" onClick={startDownload}>
              ダウンロード
            </button>
          </div>
          {statusMsg && <p className="s1-err">{statusMsg}</p>}
        </div>
      );
    }
    if (status === "downloading" || status === "loading" || status === "checking") {
      return (
        <div className="s1-card">
          <div className="s1-card-title">{status === "downloading" ? "ダウンロード中" : "準備中"}</div>
          <p>{statusMsg || "しばらくお待ちください"}</p>
          {status === "downloading" && <QueueList />}
        </div>
      );
    }
    return (
      <div className="s1-card">
        <div className="s1-card-title">読み込みできませんでした</div>
        <p className="s1-err">{statusMsg}</p>
        <div className="s1-row">
          <button className="s1-btn ghost" onClick={() => (cached ? loadModel() : startDownload())}>
            もう一度試す
          </button>
        </div>
      </div>
    );
  }

  function QueueList() {
    if (queue.length === 0) return null;
    return (
      <ul className="s1-q">
        {queue.map((it) => {
          const pct = it.total ? Math.min(100, Math.round((it.got / it.total) * 100)) : it.state === "done" ? 100 : 0;
          const label =
            it.state === "done" ? "完了" : it.state === "downloading" ? "ダウンロード中" : it.state === "error" ? "失敗" : "待機中";
          return (
            <li key={it.file}>
              <div className="s1-qline">
                <span>{baseName(it.file)}</span>
                <span>{label}</span>
              </div>
              {it.state !== "waiting" && (
                <div className="s1-bar">
                  <span style={{ width: `${pct}%` }} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className={`shell${sideOpen ? " side-open" : ""}`}>
      <aside className="sidebar">
        <div className="side-top">
          <div className="brand">
            <div className="logo" aria-hidden="true">s1</div>
            <span className="label">{MODEL.label}</span>
          </div>
          <button
            className="new-chat"
            onClick={() => {
              setCurId(null);
              setSideOpen(false);
            }}
          >
            新しいチャット
          </button>
        </div>
        <div className="side-history">
          {chats.length === 0 && <div className="side-empty">まだ会話がありません</div>}
          {chats.map((c) => (
            <div key={c.id} className={`recent-row${c.id === curId ? " current" : ""}`}>
              <button
                className="recent-title"
                onClick={() => {
                  setCurId(c.id);
                  setSideOpen(false);
                }}
              >
                {c.title}
              </button>
              <button className="recent-more" aria-label="削除" onClick={() => deleteChat(c.id)}>
                ×
              </button>
            </div>
          ))}
        </div>
        <div className="side-foot">
          <button className="pill-btn" onClick={() => setSettingsOpen(true)}>
            設定
          </button>
        </div>
      </aside>

      <div className="scrim" onClick={() => setSideOpen(false)} />

      <main className="main">
        <header className="topbar">
          <button className="circle-btn menu-btn" aria-label="メニュー" onClick={() => setSideOpen((o) => !o)}>
            ≡
          </button>
          <div className="title">{cur?.title ?? MODEL.label}</div>
          <button className="pill-btn sm" onClick={() => setSettingsOpen(true)}>
            {level.label}
          </button>
        </header>

        <div className="messages">
          {!cur && (
            <div className="hero">
              <div className="hero-logo">s1</div>
              <div className="hero-sub">何を話しましょう？</div>
              <div className="chips">
                {SUGGESTIONS.map((s) => (
                  <button key={s} className="chip" disabled={!canChat} onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          <StatusCard />

          {cur?.messages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="msg user">
                <div className="bubble">{m.text}</div>
              </div>
            ) : m.text || !busy ? (
              <div key={m.id} className="msg assistant">
                <div className="answer">{m.text}</div>
              </div>
            ) : null,
          )}

          {busy && (
            <div className="msg thinking-row">
              <span className="s1-think">
                しこうちゅう<i /><i /><i />
              </span>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {statusMsg && canChat && <p className="s1-note" style={{ textAlign: "center" }}>{statusMsg}</p>}

        <div className="composer">
          <textarea
            value={input}
            placeholder={canChat ? "メッセージを入力" : "準備ができるまでお待ちください"}
            rows={1}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(input);
              }
            }}
          />
          <button className="send-btn" disabled={!canChat || busy || !input.trim()} onClick={() => send(input)} aria-label="送信">
            ↑
          </button>
        </div>
      </main>

      {settingsOpen && (
        <div className="s1-modal" onClick={() => setSettingsOpen(false)}>
          <div className="s1-modal-panel" onClick={(e) => e.stopPropagation()}>
            <h2>{MODEL.label}</h2>
            <h3 style={{ fontSize: 14, margin: "14px 0 6px" }}>返答の段階</h3>
            <div className="s1-levels">
              {LEVELS.map((l) => (
                <button
                  key={l.id}
                  className={`s1-level${l.id === levelId ? " on" : ""}`}
                  onClick={() => setLevelId(l.id)}
                  aria-pressed={l.id === levelId}
                >
                  <span className="s1-level-name">{l.label}{l.id === DEFAULT_LEVEL ? "（既定）" : ""}</span>
                  <span className="s1-note">{l.desc}</span>
                </button>
              ))}
            </div>
            <p className="s1-note">
              {cached ? "この端末に保存済みです。オフラインでも使えます" : "まだこの端末に保存されていません"}
            </p>
            <p className="s1-note">
              状態：
              {status === "ready" ? "使えます" : status === "downloading" ? "ダウンロード中" : status === "loading" ? "準備中" : status === "error" ? "読み込みできません" : "未準備"}
            </p>
            {!cached && (
              <div className="s1-row" style={{ marginTop: 12 }}>
                <button className="s1-btn" onClick={startDownload} disabled={status === "downloading"}>
                  ダウンロード
                </button>
              </div>
            )}
            {queue.length > 0 && (
              <>
                <h3 style={{ fontSize: 14, margin: "16px 0 0" }}>ダウンロードキュー</h3>
                <QueueList />
              </>
            )}
            <div className="s1-actions">
              <button className="s1-btn ghost" onClick={() => setSettingsOpen(false)}>
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
