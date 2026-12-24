/* ==========================================================
   GitHub のリポジトリを読み込む画面（チャットの「＋」と、コード編集の両方から開く）。
   トークンは任意。公開リポジトリは要らず、非公開やプルリクエストに必要。
   ========================================================== */
import { useEffect, useState } from "react";
import { GlassBtn } from "./GlassBtn";
import { Field, Modal } from "./ui";
import { githubStatus, loadRepoProject, removeGithubToken, saveGithubToken } from "../lib/github";
import type { StoredProject } from "../lib/project";

export function GithubSheet({
  open,
  onClose,
  onLoaded,
}: {
  open: boolean;
  onClose: () => void;
  onLoaded: (p: StoredProject) => void;
}) {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [token, setToken] = useState("");
  const [repo, setRepo] = useState("");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState<"" | "token" | "load">("");
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    setErr("");
    setNote("");
    setToken("");
    githubStatus()
      .then((s) => setConnected(s.connected))
      .catch(() => setConnected(false));
  }, [open]);

  const saveToken = async () => {
    setBusy("token");
    setErr("");
    try {
      const r = await saveGithubToken(token.trim());
      setConnected(true);
      setToken("");
      setNote(r.login ? `GitHub（${r.login}）と連携しました` : "GitHub と連携しました");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "連携できませんでした");
    } finally {
      setBusy("");
    }
  };

  const forget = async () => {
    setErr("");
    try {
      await removeGithubToken();
      setConnected(false);
      setNote("連携を解除しました");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "解除できませんでした");
    }
  };

  const load = async () => {
    const r = repo.trim();
    if (!r) return;
    setBusy("load");
    setErr("");
    try {
      const p = await loadRepoProject(r, ref.trim());
      onLoaded(p);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "読み込めませんでした");
    } finally {
      setBusy("");
    }
  };

  return (
    <Modal open={open} title="GitHubのリポジトリ" onClose={onClose}>
      <p className="modal-text">owner/repo の形で入力すると、中身を読み込みます。公開リポジトリならトークンは要りません。</p>
      <Field label="リポジトリ（owner/repo）">
        <input
          value={repo}
          placeholder="例：octocat/hello-world"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => setRepo(e.target.value)}
        />
      </Field>
      <Field label="ブランチ（空なら既定のブランチ）">
        <input value={ref} placeholder="例：main" autoCapitalize="off" autoCorrect="off" spellCheck={false} onChange={(e) => setRef(e.target.value)} />
      </Field>
      <div className="modal-actions">
        <GlassBtn className="pill-btn sm" disabled={!repo.trim() || !!busy} onClick={() => void load()}>
          {busy === "load" ? "読み込んでいます…" : "読み込む"}
        </GlassBtn>
      </div>

      <details className="gh-token" open={connected === false}>
        <summary>{connected ? "GitHub と連携中（トークンは端末に残りません）" : "トークン（非公開のリポジトリとプルリクエストに必要）"}</summary>
        {connected ? (
          <div className="modal-actions">
            <GlassBtn className="ghost-pill sm" onClick={() => void forget()}>
              連携を解除
            </GlassBtn>
          </div>
        ) : (
          <>
            <Field label="アクセストークン（contents と pull requests の書き込み）">
              <input
                type="password"
                value={token}
                placeholder="github_pat_… または ghp_…"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                onChange={(e) => setToken(e.target.value)}
              />
            </Field>
            <div className="modal-actions">
              <GlassBtn className="pill-btn sm" disabled={!token.trim() || !!busy} onClick={() => void saveToken()}>
                {busy === "token" ? "確かめています…" : "連携する"}
              </GlassBtn>
            </div>
          </>
        )}
      </details>

      {note && <p className="gh-note">{note}</p>}
      {err && <p className="gh-err">⚠ {err}</p>}
    </Modal>
  );
}
