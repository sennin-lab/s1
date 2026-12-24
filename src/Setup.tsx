import { useEffect, useState, type CSSProperties } from "react";
import * as I from "./icons";
import { MODES, checkKey } from "./lib/api";
import type { Settings } from "./lib/store";

/* ==========================================================
   ウェルカムアニメーション（起動時に一度だけ流れる）
   ========================================================== */
export function Splash({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false);

  const finish = () => {
    setLeaving(true);
    window.setTimeout(onDone, 520);
  };

  useEffect(() => {
    const t = window.setTimeout(finish, 2600);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const word = "ようこそ".split("");
  return (
    <div className={`splash ${leaving ? "leaving" : ""}`} onClick={finish} role="dialog" aria-label="ようこそ">
      <div className="splash-mark">
        <span className="splash-ring" />
        <span className="splash-ring r2" />
        <I.LogoMark size={96} />
      </div>
      <p className="splash-word" aria-label="ようこそ">
        {word.map((c, i) => (
          <span key={i} style={{ "--i": i } as CSSProperties}>
            {c}
          </span>
        ))}
      </p>
      <small className="splash-skip">タップでスキップ</small>
    </div>
  );
}

/* ==========================================================
   初期設定（仙人アカウント → 名前 → APIキー → 既定のモデル）
   ========================================================== */
const STEPS = ["アカウント", "はじめに", "APIキー", "モデル"];

export function Setup({
  initial,
  loggedIn,
  accountName,
  onFinish,
}: {
  initial: Settings;
  loggedIn: boolean;
  accountName: string;
  onFinish: (s: Settings) => void;
}) {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [name, setName] = useState(initial.name || accountName);
  const [key, setKey] = useState(initial.apiKey);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [keyOk, setKeyOk] = useState(!!initial.apiKey);
  const [keyErr, setKeyErr] = useState("");
  const [mode, setMode] = useState(initial.mode);
  const [skipKey, setSkipKey] = useState(false);

  // アカウントの確認が遅れて届いたときは、名前の空欄に反映する
  useEffect(() => {
    if (!name && accountName) setName(accountName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountName]);

  const go = (n: number) => {
    setDir(n > step ? 1 : -1);
    setStep(n);
  };

  const test = async () => {
    const k = key.trim();
    if (!k) return;
    setTesting(true);
    setKeyErr("");
    try {
      await checkKey(k);
      setKeyOk(true);
    } catch (e) {
      setKeyOk(false);
      setKeyErr(e instanceof Error ? e.message : "接続できませんでした");
    } finally {
      setTesting(false);
    }
  };

  const finish = () => {
    onFinish({
      ...initial,
      name: name.trim(),
      apiKey: skipKey ? "" : key.trim(),
      source: skipKey ? "server" : "own",
      mode,
      onboarded: true,
    });
  };

  return (
    <div className="setup" role="dialog" aria-label="初期設定">
      <div className="setup-card">
        <div className="setup-top">
          <I.LogoMark size={44} />
          <div className="dots-steps" aria-label={`${step + 1} / ${STEPS.length}`}>
            {STEPS.map((s, i) => (
              <i key={s} className={i === step ? "on" : i < step ? "done" : ""} />
            ))}
          </div>
        </div>

        <div className="setup-body" key={step} style={{ "--dir": dir } as CSSProperties}>
          {step === 0 && (
            <>
              <h2>仙人アカウントで登録</h2>
              {!loggedIn ? (
                <>
                  <p className="setup-sub">
                    アカウントをお持ちの方はログイン、お持ちでない方は新規登録してください。登録したアカウントで、チャットの履歴を端末をまたいで使えます。
                  </p>
                  <a className="link-cta" href="/auth/login">
                    <I.UserIcon size={16} />
                    仙人アカウントで続ける
                  </a>
                </>
              ) : (
                <>
                  <p className="setup-sub">
                    <b>{accountName || "ユーザー"}</b> さんとして連携しています。次へ進んでください。
                  </p>
                  <p className="setup-ok">
                    <I.CheckIcon size={15} /> 連携済み
                  </p>
                </>
              )}
            </>
          )}

          {step === 1 && (
            <>
              <h2>はじめまして</h2>
              <p className="setup-sub">お名前を教えてください。あとから設定で変えられます。</p>
              <label className="field">
                <span>お名前（任意）</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例：たろう"
                  maxLength={20}
                  autoFocus
                />
              </label>
            </>
          )}

          {step === 2 && (
            <>
              <h2>APIキーを入れる</h2>
              <p className="setup-sub">
                回答には Groq の APIキーが必要です。
                <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer">
                  Groq でキーを作成
                </a>
                して、ここに貼り付けてください。キーはアカウントに暗号化して保存されます。
              </p>
              <label className="field">
                <span>APIキー</span>
                <input
                  type={showKey ? "text" : "password"}
                  value={key}
                  onChange={(e) => {
                    setKey(e.target.value);
                    setKeyOk(false);
                    setKeyErr("");
                  }}
                  placeholder="gsk_..."
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <div className="setup-row">
                <button className="ghost-pill sm" onClick={() => setShowKey((s) => !s)}>
                  {showKey ? "隠す" : "表示する"}
                </button>
                <button className="pill-btn sm" disabled={!key.trim() || testing} onClick={test}>
                  {testing ? "確認中…" : "接続テスト"}
                </button>
              </div>
              {keyOk && (
                <p className="setup-ok">
                  <I.CheckIcon size={15} /> 接続できました
                </p>
              )}
              {keyErr && <p className="setup-err">{keyErr}</p>}
              {!keyOk && !skipKey && (
                <button className="ghost-pill sm skip-key" onClick={() => setSkipKey(true)}>
                  今は入力せず、無料枠（1日5回）で始める
                </button>
              )}
              {skipKey && (
                <p className="setup-sub">無料枠（1日5回）で始めます。あとから設定でキーを入れられます。</p>
              )}
            </>
          )}

          {step === 3 && (
            <>
              <h2>使うモデルを選ぶ</h2>
              <p className="setup-sub">あとから入力欄の「モデル」で切り替えられます。</p>
              <div className="mode-pick">
                {MODES.map((m, i) => (
                  <button key={m.label} className={`mode-card ${mode === i ? "on" : ""}`} onClick={() => setMode(i)}>
                    <span className="mode-name">
                      <I.BoltIcon size={14} /> {m.label}
                    </span>
                    <small>{m.desc}</small>
                    <code>{m.model}</code>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="setup-nav">
          {step > 0 ? (
            <button className="ghost-pill sm" onClick={() => go(step - 1)}>
              戻る
            </button>
          ) : (
            <span />
          )}
          {step < STEPS.length - 1 ? (
            <button
              className="pill-btn sm"
              disabled={(step === 0 && !loggedIn) || (step === 2 && !keyOk && !skipKey)}
              onClick={() => go(step + 1)}
            >
              次へ
            </button>
          ) : (
            <button className="pill-btn sm" onClick={finish}>
              はじめる
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
