import { useEffect, useState } from "react";
import { MODEL, MODELS, type ModelId, modelDef, setActiveModelId } from "./model";
import { type DlItem, downloadModel, isModelCached } from "./download";
import { loadEngine } from "./client";
import "./gate.css";

type Per = { cached: boolean; queue: DlItem[]; err: string };
const empty: Per = { cached: false, queue: [], err: "" };
const device = () => ("gpu" in navigator ? "webgpu" : "wasm") as "webgpu" | "wasm";

/*
 * モデルの選択とダウンロード。
 * - 選んだモデルが保存済みなら、そのまま読み込む
 * - 未保存なら、このカードでダウンロードを案内する
 * - 設定画面の「モデル」からいつでも開ける（window の "s1pm:models" イベント）
 */
export function ModelGate({ onReady }: { onReady: () => void }) {
  const [checked, setChecked] = useState(false);
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<ModelId | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [per, setPer] = useState<Record<ModelId, Per>>({ s1: empty, promax: empty });

  const refresh = async () => {
    const s1 = await isModelCached(modelDef("s1"));
    const promax = await isModelCached(modelDef("promax"));
    setPer((p) => ({ s1: { ...p.s1, cached: s1 }, promax: { ...p.promax, cached: promax } }));
  };

  const startLoad = (id: ModelId) => {
    const def = modelDef(id);
    if (!def.repo) return;
    setLoadErr("");
    loadEngine(def.repo, device())
      .then(() => {
        setReady(true);
        setOpen(false);
        onReady();
      })
      .catch((e) => setLoadErr(String(e?.message ?? e).split(def.repo as string).join("（モデル）")));
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      const ok = await isModelCached(MODEL);
      if (!alive) return;
      await refresh();
      if (ok && MODEL.repo) startLoad(MODEL.id);
      else setOpen(true);
      setChecked(true);
    })();
    const show = () => {
      setOpen(true);
      void refresh();
    };
    window.addEventListener("s1pm:models", show);
    return () => {
      alive = false;
      window.removeEventListener("s1pm:models", show);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const download = async (id: ModelId) => {
    const def = modelDef(id);
    setBusy(id);
    setPer((p) => ({ ...p, [id]: { ...p[id], err: "", queue: [] } }));
    try {
      await downloadModel(def, (q) => setPer((p) => ({ ...p, [id]: { ...p[id], queue: q } })));
      await refresh();
    } catch {
      setPer((p) => ({
        ...p,
        [id]: { ...p[id], err: "ダウンロードできませんでした。通信を確認して、もう一度お試しください" },
      }));
    } finally {
      setBusy(null);
    }
  };

  const use = (id: ModelId) => {
    if (id === MODEL.id) {
      startLoad(id);
      return;
    }
    // 段階の一覧は起動時に決まるので、切り替えたら読み直す
    setActiveModelId(id);
    window.location.reload();
  };

  if (!checked) return null;
  if (ready && !open) return null;

  return (
    <div className="s1-gate">
      <div className="s1-gate-card">
        <div className="s1-gate-title">モデルを選ぶ</div>
        <p>s1 と s1 Pro Max は別のモデルです。それぞれ別にダウンロードできます。</p>

        {MODELS.map((def) => {
          const st = per[def.id];
          const isBusy = busy === def.id;
          return (
            <div key={def.id} className="s1-gate-model">
              <div className="s1-gate-line">
                <strong>{def.label}</strong>
                <span>{!def.repo ? "準備中" : st.cached ? "保存済み" : "未ダウンロード"}</span>
              </div>
              <p>{def.desc}</p>

              {isBusy && (
                <ul className="s1-gate-q">
                  {st.queue.map((it) => {
                    const pct = it.total ? Math.min(100, Math.round((it.got / it.total) * 100)) : it.state === "done" ? 100 : 0;
                    const label = { waiting: "待機中", downloading: "ダウンロード中", done: "完了", error: "失敗" }[it.state];
                    return (
                      <li key={it.file}>
                        <div className="s1-gate-line">
                          <span>{it.file.split("/").pop()}</span>
                          <span>{label}</span>
                        </div>
                        {it.state !== "waiting" && (
                          <div className="s1-gate-bar">
                            <span style={{ width: `${pct}%` }} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {st.err && <p className="s1-gate-err">{st.err}</p>}

              <div className="s1-gate-row">
                {def.repo && !st.cached && (
                  <button className="s1-gate-btn" disabled={busy !== null} onClick={() => void download(def.id)}>
                    ダウンロード
                  </button>
                )}
                {st.cached && (
                  <button className="s1-gate-btn" disabled={busy !== null} onClick={() => use(def.id)}>
                    このモデルを使う
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {loadErr && <p className="s1-gate-err">{loadErr}</p>}
        {ready && (
          <button className="s1-gate-btn ghost" onClick={() => setOpen(false)}>
            閉じる
          </button>
        )}
      </div>
    </div>
  );
}
