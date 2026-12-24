import { Account } from "../types";
import { AccountPop } from "./AccountPop";
import { Anchor } from "../types";
import { MenuTarget } from "../types";
import { NAV } from "../constants";
import { Popover } from "./Popover";
import { SearchResults } from "./SearchResults";
import { View } from "../types";
import { isDesktop } from "../lib/ui-utils";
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
import { GlassCtx } from "../context";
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

export function RecentRow({
  chat,
  i,
  active,
  menuOn,
  renaming,
  tab,
  onSelect,
  onMore,
  onRename,
}: {
  chat: Chat;
  i: number;
  active: boolean;
  menuOn: boolean;
  renaming: boolean;
  tab: number;
  onSelect: (id: number) => void;
  onMore: (chat: Chat, r: DOMRect) => void;
  onRename: (id: number, title: string | null) => void;
}) {
  const [draft, setDraft] = useState(chat.title);
  const done = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!renaming) return;
    done.current = false;
    setDraft(chat.title);
    const t = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 40);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renaming]);

  const commit = (value: string | null) => {
    if (done.current) return;
    done.current = true;
    onRename(chat.id, value);
  };

  if (renaming) {
    return (
      <li className="recent-row">
        <input
          ref={inputRef}
          className="recent-rename"
          value={draft}
          maxLength={40}
          aria-label="チャット名"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") commit(draft.trim() || chat.title);
            if (e.key === "Escape") commit(null);
          }}
          onBlur={() => commit(draft.trim() || chat.title)}
        />
      </li>
    );
  }

  return (
    <li className={`recent-row ${menuOn ? "menu-on" : ""}`}>
      <button
        className={`recent-item ${active ? "active" : ""}`}
        style={{ "--i": i } as CSSProperties}
        onClick={() => onSelect(chat.id)}
        tabIndex={tab}
        title={chat.title}
      >
        <span className="recent-title">{chat.title}</span>
      </button>
      <button
        ref={moreRef}
        className="recent-more"
        aria-label="チャットのメニュー"
        tabIndex={tab}
        onClick={() => {
          if (moreRef.current) onMore(chat, moreRef.current.getBoundingClientRect());
        }}
      >
        <I.MoreIcon size={16} />
      </button>
    </li>
  );
}

export function Sidebar({
  open,
  searchOpen,
  onToggleSearch,
  query,
  onQuery,
  chats,
  activeId,
  onSelectChat,
  onOpenResult,
  onNew,
  onToggle,
  view,
  onView,
  projects,
  renamingId,
  onStartRename,
  onRename,
  onMoveChat,
  onDeleteChat,
  account,
  onLogout,
  onOpenAccount,
}: {
  open: boolean;
  onOpenAccount: () => void;
  searchOpen: boolean;
  onToggleSearch: () => void;
  query: string;
  onQuery: (q: string) => void;
  chats: Chat[];
  activeId: number;
  onSelectChat: (id: number) => void;
  onOpenResult: (chatId: number, msgId: number | null) => void;
  onNew: () => void;
  onToggle: () => void;
  view: View;
  onView: (v: View) => void;
  projects: Project[];
  renamingId: number | null;
  onStartRename: (id: number) => void;
  onRename: (id: number, title: string | null) => void;
  onMoveChat: (id: number, projectId: number | null) => void;
  onDeleteChat: (id: number) => void;
  account: Account;
  onLogout: () => void;
}) {
  const glass = useContext(GlassCtx);
  const inputRef = useRef<HTMLInputElement>(null);
  const avatarRef = useRef<HTMLButtonElement>(null);
  const morphTimer = useRef<number | null>(null);
  const [morph, setMorph] = useState(false);
  const [acctOpen, setAcctOpen] = useState(false);
  const [acctAnchor, setAcctAnchor] = useState<Anchor>({ x: 0, y: 0, above: true });
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!searchOpen) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 320);
    return () => window.clearTimeout(t);
  }, [searchOpen]);

  useEffect(() => {
    return () => {
      if (morphTimer.current) window.clearTimeout(morphTimer.current);
    };
  }, []);

  const tab = open ? 0 : -1;

  // ロゴを押すと開閉し、その間ロゴが矢印に変わってから戻る
  const onLogo = () => {
    setMorph(true);
    if (morphTimer.current) window.clearTimeout(morphTimer.current);
    morphTimer.current = window.setTimeout(() => setMorph(false), 650);
    onToggle();
  };

  const openAccount = () => {
    const r = avatarRef.current?.getBoundingClientRect();
    if (r) setAcctAnchor({ x: r.left, y: r.top, above: true });
    setAcctOpen((o) => !o);
  };

  const openMore = (chat: Chat, r: DOMRect) => {
    setMenu({ chat, anchor: { x: r.right - 220, y: r.bottom + 6, above: false }, step: "root" });
    setMenuOpen(true);
  };

  return (
    <aside
      className="sidebar"
      aria-hidden={!open}
      onClick={(e) => {
        // PCでは、サイドバーの何もない場所をタップしても開閉する
        if (!isDesktop()) return;
        const t = e.target as HTMLElement;
        if (t.closest("button, input, textarea, .pop, .pop-backdrop, .modal-root, .search-morph, .results")) return;
        onToggle();
      }}
    >
      <div className="brand">
        <button
          className={`logo-tile logo-btn ${morph ? "morph" : ""} ${open ? "" : "closed"}`}
          onClick={onLogo}
          aria-label={open ? "サイドバーを閉じる" : "サイドバーを開く"}
          aria-expanded={open}
          title={open ? "サイドバーを閉じる" : "サイドバーを開く"}
        >
          <span className="logo-face">
            <I.LogoMark size={36} />
          </span>
          <span className="logo-arrow" aria-hidden="true">
            <I.ChevronLeftIcon size={22} />
          </span>
        </button>
      </div>

      <div className="side-top">
        <div
          className={`search-morph ${searchOpen ? "open" : ""}`}
          data-glass-host={glass ? "" : undefined}
          onClick={() => {
            if (!searchOpen) onToggleSearch();
          }}
        >
          {glass && <GlassLayer material="clear" />}
          <button
            className="search-trigger"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSearch();
            }}
            aria-label={searchOpen ? "検索を閉じる" : "検索"}
            aria-expanded={searchOpen}
            tabIndex={tab}
          >
            {searchOpen ? <I.CloseIcon size={18} /> : <I.SearchIcon size={18} />}
          </button>
          <input
            ref={inputRef}
            className="search-input"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="チャットを検索"
            tabIndex={searchOpen ? 0 : -1}
          />
          <button
            className={`search-clear ${query ? "show" : ""}`}
            onClick={() => onQuery("")}
            aria-label="入力を消す"
            tabIndex={searchOpen && query ? 0 : -1}
          >
            <I.CloseIcon size={13} />
          </button>
        </div>
      </div>

      <div className="side-mid">
        {searchOpen ? (
          <SearchResults q={query} chats={chats} onOpen={onOpenResult} />
        ) : (
          <>
            <nav className="side-nav">
              {NAV.map(({ label, Icon, view: nv }, i) => (
                <button
                  key={label}
                  className={`nav-item ${view === nv ? "active" : ""}`}
                  title={label}
                  style={{ "--i": i } as CSSProperties}
                  tabIndex={tab}
                  onClick={() => onView(nv)}
                >
                  <Icon size={20} />
                  <span className="label">{label}</span>
                </button>
              ))}
            </nav>

            <div className="side-history">
              <div className="recent-label">最近のチャット</div>
              {chats.length === 0 && <p className="side-empty">まだチャットがありません</p>}
              <ul className="recent">
                {chats.map((c, i) => (
                  <RecentRow
                    key={c.id}
                    chat={c}
                    i={i}
                    active={c.id === activeId}
                    menuOn={menuOpen && menu?.chat.id === c.id}
                    renaming={renamingId === c.id}
                    tab={tab}
                    onSelect={onSelectChat}
                    onMore={openMore}
                    onRename={onRename}
                  />
                ))}
              </ul>
            </div>
          </>
        )}
      </div>

      <div className="side-foot">
        <button ref={avatarRef} className="avatar" aria-label="アカウント" aria-expanded={acctOpen} onClick={openAccount} tabIndex={tab}>
          <I.UserIcon size={20} />
        </button>
        <button className="new-chat" onClick={onNew} tabIndex={tab} title="新しいチャット">
          <I.ComposeIcon size={18} />
          <span className="label">新しいチャット</span>
        </button>
      </div>

      <AccountPop
        open={acctOpen}
        anchor={acctAnchor}
        onClose={() => setAcctOpen(false)}
        onView={onView}
        onOpenAccount={onOpenAccount}
        account={account}
        onLogout={onLogout}
      />

      {menu && (
        <Popover key={`${menu.chat.id}-${menu.step}`} open={menuOpen} anchor={menu.anchor} width={228} onClose={() => setMenuOpen(false)} className="menu-pop recent-pop">
          {menu.step === "root" ? (
            <>
              <button
                className="pop-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onStartRename(menu.chat.id);
                }}
              >
                <span className="pop-icon">
                  <I.EditIcon size={16} />
                </span>
                <span>名前を編集</span>
              </button>
              <button className="pop-item" role="menuitem" onClick={() => setMenu({ ...menu, step: "move" })}>
                <span className="pop-icon">
                  <I.FolderIcon size={16} />
                </span>
                <span className="pop-name">プロジェクトに移動</span>
                <I.ChevronRightIcon size={15} />
              </button>
              <div className="pop-sep" />
              <button
                className="pop-item danger"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onDeleteChat(menu.chat.id);
                }}
              >
                <span className="pop-icon">
                  <I.TrashIcon size={16} />
                </span>
                <span>削除</span>
              </button>
            </>
          ) : (
            <>
              <div className="pop-title">移動先</div>
              {projects.length === 0 && <p className="pop-empty">プロジェクトがありません</p>}
              {projects.map((p) => (
                <button
                  key={p.id}
                  className="pop-item"
                  role="menuitemradio"
                  aria-checked={menu.chat.projectId === p.id}
                  onClick={() => {
                    setMenuOpen(false);
                    onMoveChat(menu.chat.id, p.id);
                  }}
                >
                  <span className="pop-icon">
                    <I.FolderIcon size={16} />
                  </span>
                  <span className="pop-name">{p.name}</span>
                  {menu.chat.projectId === p.id && <I.CheckIcon size={16} />}
                </button>
              ))}
              {menu.chat.projectId != null && (
                <button
                  className="pop-item"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onMoveChat(menu.chat.id, null);
                  }}
                >
                  <span className="pop-icon">
                    <I.CloseIcon size={14} />
                  </span>
                  <span>プロジェクトから外す</span>
                </button>
              )}
              <div className="pop-sep" />
              <button className="pop-item" role="menuitem" onClick={() => setMenu({ ...menu, step: "root" })}>
                <span className="pop-icon">
                  <I.ChevronRightIcon size={15} className="flip" />
                </span>
                <span>戻る</span>
              </button>
            </>
          )}
        </Popover>
      )}
    </aside>
  );
}

/* ==========================================================
   入力欄（1行バー・ドロップダウン・送信・停止）
   ========================================================== */
