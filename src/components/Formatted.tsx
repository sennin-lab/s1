import { copyText } from "../lib/ui-utils";
import katex from "katex";
import "katex/dist/katex.min.css";
import "../math.css";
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

export function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="code">
      <div className="code-head">
        <span className="code-title">
          <I.CodeIcon size={15} /> コード
        </span>
        <button
          className="copy"
          aria-label="コピー"
          onClick={async () => {
            await copyText(code);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <I.CheckIcon size={16} /> : <I.CopyIcon size={16} />}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

/* LaTeX の数式を KaTeX で HTML にする。書き方が崩れていても、画面が壊れないようにする */
export function math(tex: string, display: boolean): string {
  try {
    return katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: "ignore" });
  } catch {
    return tex.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
}

/* **太字**・`コード`・$数式$ を見た目に反映する */
export function inline(text: string): ReactNode[] {
  return text
    .split(/(\*\*[^*]+\*\*|`[^`]+`|\$(?!\s)[^$\n]+?(?<!\s)\$)/g)
    .filter(Boolean)
    .map((p, i) => {
      if (p.startsWith("**") && p.endsWith("**") && p.length > 4) return <b key={i}>{p.slice(2, -2)}</b>;
      if (p.startsWith("`") && p.endsWith("`") && p.length > 2) return <code key={i} className="inline-code">{p.slice(1, -1)}</code>;
      if (p.startsWith("$") && p.endsWith("$") && p.length > 2)
        return <span key={i} className="math-inline" dangerouslySetInnerHTML={{ __html: math(p.slice(1, -1), false) }} />;
      return <span key={i}>{p}</span>;
    });
}

/* 表の行（| a | b |）を、セルの配列にする */
export function splitRow(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

/* 表の区切り行（|---|---|）かどうか */
export function isSep(line: string): boolean {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);
}

/* 数式ブロックの間の文章：段落・箇条書き・見出し・表 */
function renderLines(part: string): ReactNode[] {
  const lines = part.split("\n");
  const out: ReactNode[] = [];
  let list = null as { ordered: boolean; items: string[] } | null;
  const flush = () => {
    if (!list) return;
    const L: { ordered: boolean; items: string[] } = list;
    const items = L.items.map((t, j) => <li key={j}>{inline(t)}</li>);
    out.push(L.ordered ? <ol key={out.length}>{items}</ol> : <ul key={out.length}>{items}</ul>);
    list = null;
  };
  for (let k = 0; k < lines.length; k++) {
    const ln = lines[k];
    if (ln.trim().startsWith("|") && k + 1 < lines.length && isSep(lines[k + 1])) {
      flush();
      const head = splitRow(ln);
      const rows: string[][] = [];
      k += 2;
      while (k < lines.length && lines[k].trim().startsWith("|")) {
        rows.push(splitRow(lines[k]));
        k++;
      }
      k -= 1;
      out.push(
        <div className="table-wrap" key={out.length}>
          <table>
            <thead>
              <tr>
                {head.map((c, j) => (
                  <th key={j}>{inline(c)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {head.map((_, j) => (
                    <td key={j}>{inline(r[j] ?? "")}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const b = ln.match(/^\s*[-*]\s+(.*)/);
    const o = ln.match(/^\s*\d+[.)]\s+(.*)/);
    const hd = ln.match(/^#{1,3}\s+(.*)/);
    if (b || o) {
      const ordered = !!o;
      if (!list || list.ordered !== ordered) {
        flush();
        list = { ordered, items: [] };
      }
      list.items.push((b ?? o)![1]);
      continue;
    }
    flush();
    if (hd) out.push(<h4 key={out.length}>{inline(hd[1])}</h4>);
    else if (ln.trim()) out.push(<p key={out.length}>{inline(ln.trim())}</p>);
  }
  flush();
  return out;
}

/* 回答の文章：段落・箇条書き・見出し・表・コードブロック・数式 */
export function Formatted({ text }: { text: string }) {
  const parts = text.split(/```[\w-]*\n?/);
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 1) return <CodeBlock key={i} code={part.replace(/\n$/, "")} />;
        // 「$$…$$」の数式は中央にブロックで出し、その間の文章は行ごとに整える
        return (
          <Fragment key={i}>
            {part.split(/\$\$([\s\S]+?)\$\$/).map((seg, j) =>
              j % 2 === 1 ? (
                <div className="math-block" key={j} dangerouslySetInnerHTML={{ __html: math(seg.trim(), true) }} />
              ) : (
                <Fragment key={j}>{renderLines(seg)}</Fragment>
              ),
            )}
          </Fragment>
        );
      })}
    </>
  );
}

/* ==========================================================
   メッセージ
   ========================================================== */
