import { useState } from "react";
import { GlassBtn } from "../components/GlassBtn";
import { GithubSheet } from "../components/GithubSheet";
import { Formatted } from "../components/Formatted";
import { Modal, PageShell } from "../components/ui";
import * as I from "../icons";
import { exportZip } from "../lib/codebase";
import type { Route } from "../lib/api";
import { applyOps, downloadBlob, filesOf, projectFromZip, runCodeTurn, saveProject, summaryOf, type StoredProject } from "../lib/project";
import type { Change, ProposalOps } from "../lib/store";
import type { CodeMsg } from "../types";

/* ==========================================================
   コード編集：zip（または GitHub）のプロジェクトを開き、AI に直してもらう。
   中身の扱いはチャットと同じ（lib/project.ts）。ここでは画面だけを持つ。
   ========================================================== */

type Pending = { message: string; ops: ProposalOps; changes: Change[]; errors: string[] };

export function CodePage({ route, model, flash }: { route: Route; model: string; flash: (t: string) => void }) {
  const [proj, setProj] = useState<StoredProject | null>(null);
  const [loading, setLoading] = useState(false);
  const [ghOpen, setGhOpen] = useState(false);
  const [msgs, setMsgs] = useState<CodeMsg[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [diffPath, setDiffPath] = useState<string | null>(null);
  const [viewPath, setViewPath] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const open = (p: StoredProject) => {
    setProj(p);
    setMsgs([]);
    setPending(null);
  };

  const openZip = async (f: File) => {
    setLoading(true);
    try {
      const p = await projectFromZip(f, f.name.replace(/\.zip$/i, ""));
      await saveProject(p);
      open(p);
    } catch (e) {
      flash(e instanceof Error ? e.message : "zipを読み込めませんでした");
    } finally {
      setLoading(false);
    }
  };

  const send = async () => {
    const text = draft.trim();
    if (!proj || !text || busy) return;
    setDraft("");
    setBusy(true);
    setPending(null);
    const uid = Date.now();
    const aid = uid + 1;
    const history = msgs
      .slice(-6)
      .map((m) => `${m.role === "user" ? "ユーザー" : "アシスタント"}: ${m.text.slice(0, 400)}`)
      .join("\n");
    setMsgs((m) => [...m, { id: uid, role: "user", text }, { id: aid, role: "assistant", text: "考えています…" }]);
    try {
      const r = await runCodeTurn({
        route,
        model,
        name: proj.name,
        files: filesOf(proj),
        request: text,
        history,
        onStatus: (t) => setMsgs((m) => m.map((x) => (x.id === aid ? { ...x, text: t } : x))),
      });
      const hasOps = r.ops.edits.length + r.ops.creates.length > 0;
      setMsgs((m) =>
        m.map((x) =>
          x.id === aid ? { ...x, text: r.message || (hasOps ? "変更案を作りました" : "（返答がありませんでした）"), error: r.truncated } : x,
        ),
      );
      if (hasOps) setPending({ message: r.message, ops: r.ops, changes: r.changes, errors: r.errors });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "変更案を作れませんでした";
      setMsgs((m) => m.map((x) => (x.id === aid ? { ...x, text: `⚠ ${msg}`, error: true } : x)));
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!proj || !pending) return;
    const r = applyOps(filesOf(proj), pending.ops);
    if (r.changes.length === 0) {
      setPending({ ...pending, errors: r.errors });
      flash("反映できる変更がありませんでした");
      return;
    }
    const next: StoredProject = { ...proj, files: [...r.files], updated: Date.now() };
    setProj(next);
    await saveProject(next);
    setPending(null);
    flash(`${r.changes.length}件のファイルに適用しました`);
  };

  const download = async () => {
    if (!proj) return;
    const blob = await exportZip(filesOf(proj));
    downloadBlob(blob, `${proj.name}-edited.zip`);
  };

  const diff = pending?.changes.find((c) => c.path === diffPath) ?? null;
  const viewing = proj && viewPath ? (proj.files.find(([p]) => p === viewPath)?.[1] ?? "") : "";

  return (
    <PageShell title="コード編集" desc="zipまたはGitHubのリポジトリを読み込み、AIに依頼して修正します。変更は適用してから反映されます（依頼には、AIの利用回数を使います）">
      {!proj ? (
        <div className="code-start">
          <label className="zip-drop">
            <input
              type="file"
              accept=".zip,application/zip"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void openZip(f);
              }}
            />
            <I.FolderIcon size={28} />
            <b>zipを選ぶ</b>
            <small>{loading ? "読み込んでいます…" : "ソースコードのzipを選んでください（60MBまで・テキストのファイルだけを対象にします）"}</small>
          </label>
          <GlassBtn className="ghost-pill sm" onClick={() => setGhOpen(true)}>
            GitHubのリポジトリを読み込む
          </GlassBtn>
        </div>
      ) : (
        <>
          <div className="code-head2">
            <div className="code-name">
              <b>{proj.name}</b>
              <small>{summaryOf(proj)}</small>
            </div>
            <div className="row-btns">
              <GlassBtn className="ghost-pill sm" onClick={() => setProj(null)}>
                別のプロジェクト
              </GlassBtn>
              <GlassBtn className="pill-btn sm" onClick={() => void download()}>
                zipを書き出す
              </GlassBtn>
            </div>
          </div>

          {pending && (
            <div className="meter-card">
              <div className="meter-top">
                <b>変更案 {pending.changes.length}件</b>
                <span>適用するまで、プロジェクトは変わりません</span>
              </div>
              <ul className="proj-chats">
                {pending.changes.map((c) => (
                  <li key={c.path}>
                    <button onClick={() => setDiffPath(c.path)}>
                      {c.isNew ? "＋ 新規 " : "✎ 変更 "}
                      {c.path}
                    </button>
                  </li>
                ))}
              </ul>
              {pending.errors.length > 0 && (
                <ul className="proposal-errors">
                  {pending.errors.map((e, i) => (
                    <li key={`${i}-${e}`}>⚠ {e}</li>
                  ))}
                </ul>
              )}
              <div className="modal-actions">
                <GlassBtn className="ghost-pill sm" onClick={() => setPending(null)}>
                  破棄
                </GlassBtn>
                <GlassBtn className="pill-btn sm" disabled={pending.changes.length === 0} onClick={() => void apply()}>
                  適用する
                </GlassBtn>
              </div>
            </div>
          )}

          <div className="code-chat">
            {msgs.length === 0 && <p className="page-empty">どこをどう直したいか、日本語で書いてください</p>}
            {msgs.map((m) => (
              <div key={m.id} className={`msg ${m.role} ${m.error ? "error" : ""}`}>
                {m.role === "assistant" ? <Formatted text={m.text} /> : m.text}
              </div>
            ))}
          </div>

          <div className="code-input">
            <textarea
              rows={2}
              value={draft}
              placeholder="例：ログイン画面のボタンの色を青にして"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
              }}
            />
            <GlassBtn className="pill-btn sm" disabled={busy || !draft.trim()} onClick={() => void send()}>
              {busy ? "作成中…" : "依頼する"}
            </GlassBtn>
          </div>

          <details className="file-tree">
            <summary>ファイル一覧（{proj.files.length}）</summary>
            <input className="tree-q" value={q} placeholder="絞り込み" onChange={(e) => setQ(e.target.value)} />
            <ul>
              {proj.files
                .map(([p]) => p)
                .filter((p) => p.includes(q))
                .slice(0, 300)
                .map((p) => (
                  <li key={p}>
                    <button onClick={() => setViewPath(p)}>{p}</button>
                  </li>
                ))}
            </ul>
          </details>
        </>
      )}

      <GithubSheet open={ghOpen} onClose={() => setGhOpen(false)} onLoaded={(p) => open(p)} />

      <Modal open={!!diff} title={diff?.path ?? ""} onClose={() => setDiffPath(null)}>
        {diff && (
          <>
            <p className="modal-text">{diff.isNew ? "新しいファイルです。" : "変更前と変更後を比べられます。"}</p>
            {!diff.isNew && (
              <>
                <small className="diff-label">変更前</small>
                <pre className="lib-body diff-pre">{diff.before}</pre>
              </>
            )}
            <small className="diff-label">{diff.isNew ? "内容" : "変更後"}</small>
            <pre className="lib-body diff-pre">{diff.after}</pre>
          </>
        )}
      </Modal>

      <Modal open={!!viewPath} title={viewPath ?? ""} onClose={() => setViewPath(null)}>
        <pre className="lib-body diff-pre">{viewing}</pre>
      </Modal>
    </PageShell>
  );
}
