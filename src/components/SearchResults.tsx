import type { CSSProperties } from "react";
import * as I from "../icons";
import type { Chat, Msg } from "../lib/store";
import { snip } from "../lib/ui-utils";
import { Highlight } from "./Highlight";

export function SearchResults({ q, chats, onOpen }: { q: string; chats: Chat[]; onOpen: (chatId: number, msgId: number | null) => void }) {
  const term = q.trim();
  const items: { chat: Chat; msg: Msg | null }[] = [];
  if (term) {
    chats.forEach((c) => {
      if (c.title.includes(term)) items.push({ chat: c, msg: null });
      c.messages.forEach((m) => {
        if (m.text.toLowerCase().includes(term.toLowerCase())) items.push({ chat: c, msg: m });
      });
    });
  }

  return (
    <section className="results">
      <div className="results-head">
        <h2>{term ? <>「{term}」の検索結果</> : "検索"}</h2>
        {term && <span>{items.length}件</span>}
      </div>

      {!term && (
        <div className="results-empty">
          <div className="results-icon">
            <I.SearchIcon size={22} />
          </div>
          <p>キーワードを入力してください</p>
          <small>チャットのタイトルと会話の中から探せます</small>
        </div>
      )}

      {term && items.length === 0 && (
        <div className="results-empty">
          <div className="results-icon">
            <I.SearchIcon size={22} />
          </div>
          <p>一致する結果はありません</p>
          <small>別の言葉で試してみてください</small>
        </div>
      )}

      <ul className="results-list">
        {items.map((it, i) => (
          <li key={`${it.chat.id}-${it.msg?.id ?? "title"}`}>
            <button className="result" style={{ "--i": i } as CSSProperties} onClick={() => onOpen(it.chat.id, it.msg?.id ?? null)}>
              <span className="result-top">
                <span className="result-title">
                  <Highlight text={it.chat.title} q={term} />
                </span>
                {it.msg ? (
                  <span className={`result-role ${it.msg.role}`}>{it.msg.role === "user" ? "あなた" : "アシスタント"}</span>
                ) : (
                  <span className="result-role">タイトル</span>
                )}
              </span>
              {it.msg && (
                <span className="result-snip">
                  <Highlight text={snip(it.msg.text, term)} q={term} />
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ==========================================================
   チャット画面
   ========================================================== */
