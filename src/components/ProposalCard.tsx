/* ==========================================================
   コードの変更案（チャットの返答の下に出す）。
   適用するまでは、プロジェクトは変わらない。
   変更の前後（changes）は確認用に一時的に持つ。読み込み直したあとは、
   変更の指示（ops）だけで一覧・適用ができる。
   ========================================================== */
import { useState } from "react";
import * as I from "../icons";
import { GlassBtn } from "./GlassBtn";
import { Modal } from "./ui";
import type { Change, Msg, Proposal } from "../lib/store";
import type { Handlers } from "../types";

/** 変わった部分だけを「-」「+」で並べる（前後の同じ行は省く） */
function hunkOf(before: string, after: string): { removed: string[]; added: string[] } {
  const a = before.split("\n");
  const b = after.split("\n");
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  return { removed: a.slice(p, a.length - s), added: b.slice(p, b.length - s) };
}

function ChangeView({ c }: { c: Change }) {
  const { removed, added } = hunkOf(c.before, c.after);
  return (
    <div className="diff-block">
      <small className="diff-label">
        {c.isNew ? "＋ 新しいファイル" : "✎ 変更"}：{c.path}
      </small>
      <pre className="lib-body diff-pre">
        {removed.map((l, i) => (
          <span key={`r${i}`} className="diff-del">{`- ${l}\n`}</span>
        ))}
        {added.map((l, i) => (
          <span key={`a${i}`} className="diff-add">{`+ ${l}\n`}</span>
        ))}
        {removed.length === 0 && added.length === 0 && "（変更はありません）"}
      </pre>
    </div>
  );
}

/** 変更の指示から、触るファイルの一覧を作る（作成は ＋、変更は ✎） */
function pathsOf(p: Proposal): { path: string; isNew: boolean }[] {
  const seen = new Map<string, boolean>();
  p.ops.creates.forEach((c) => seen.set(c.path, true));
  p.ops.edits.forEach((e) => {
    if (!seen.has(e.path)) seen.set(e.path, false);
  });
  return [...seen].map(([path, isNew]) => ({ path, isNew }));
}

export function ProposalCard({ m, p, h }: { m: Msg; p: Proposal; h: Handlers }) {
  const [diffOpen, setDiffOpen] = useState(false);
  const pending = p.status === "pending";
  const paths = pathsOf(p);
  const count = paths.length;

  return (
    <div className={`proposal ${p.status}`}>
      <div className="proposal-head">
        <b>
          {pending && `変更案 ${count}件`}
          {p.status === "applied" && `適用しました（${p.appliedPaths?.length ?? 0}件）`}
          {p.status === "discarded" && "破棄しました"}
        </b>
        <span>{pending ? "適用するまで、プロジェクトは変わりません" : p.projectName}</span>
      </div>

      {pending && count > 0 && (
        <ul className="proposal-list">
          {paths.map(({ path, isNew }) => (
            <li key={path}>
              {isNew ? "＋ 新規 " : "✎ 変更 "}
              {path}
            </li>
          ))}
        </ul>
      )}
      {p.status === "applied" && (p.appliedPaths ?? []).length > 0 && (
        <ul className="proposal-list">
          {(p.appliedPaths ?? []).map((path) => (
            <li key={path}>✎ {path}</li>
          ))}
        </ul>
      )}

      {p.errors.length > 0 && (
        <ul className="proposal-errors">
          {p.errors.map((e, i) => (
            <li key={`${i}-${e}`}>⚠ {e}</li>
          ))}
        </ul>
      )}

      {p.prUrl && (
        <a className="proposal-link" href={p.prUrl} target="_blank" rel="noreferrer">
          <I.CodeIcon size={14} />
          <span>プルリクエストを開く</span>
        </a>
      )}

      {pending && (
        <div className="proposal-actions">
          <GlassBtn className="ghost-pill sm" onClick={() => h.onProposal(m.id, "discard")}>
            破棄
          </GlassBtn>
          {(p.changes ?? []).length > 0 && (
            <GlassBtn className="ghost-pill sm" onClick={() => setDiffOpen(true)}>
              変更を見る
            </GlassBtn>
          )}
          <GlassBtn className="pill-btn sm" disabled={count === 0} onClick={() => h.onProposal(m.id, "apply")}>
            適用する
          </GlassBtn>
        </div>
      )}

      {p.status === "applied" && (
        <div className="proposal-actions">
          <GlassBtn className="ghost-pill sm" onClick={() => h.onProposal(m.id, "zip")}>
            zipで書き出す
          </GlassBtn>
          {p.repo && !p.prUrl && (
            <GlassBtn className="pill-btn sm" disabled={(p.appliedPaths ?? []).length === 0} onClick={() => h.onProposal(m.id, "pr")}>
              GitHubにプルリクエストを作る
            </GlassBtn>
          )}
        </div>
      )}

      <Modal open={diffOpen} title="変更の内容" onClose={() => setDiffOpen(false)}>
        {(p.changes ?? []).map((c) => (
          <ChangeView key={c.path} c={c} />
        ))}
      </Modal>
    </div>
  );
}
