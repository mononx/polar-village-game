import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioFX } from '../lib/audio';
import { isLiveSyncConfigured } from '../lib/firebaseConfig';
import type { PlayerIdentity } from '../lib/playerIdentity';
import {
  extractSecretScriptCode,
  redeemSecretScriptInCloud,
  subscribePlayerOwnedSecretScripts,
  type PlayerOwnedSecretScript,
} from '../lib/secretScripts';
import { QrScannerModal } from './QrScannerModal';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Lock,
  ScrollText,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';

export interface SecretScriptsPlayerSectionProps {
  identity: PlayerIdentity | null;
  initialScriptCode?: string;
  twistUnlocked: boolean;
  serverTimeOffsetMs?: number;
}

function formatClockHM(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 5);
}

export const SecretScriptsPlayerSection: React.FC<SecretScriptsPlayerSectionProps> = ({
  identity,
  initialScriptCode,
  twistUnlocked,
  serverTimeOffsetMs = 0,
}) => {
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);

  const [codeInput, setCodeInput] = useState<string>(() =>
    initialScriptCode ? extractSecretScriptCode(initialScriptCode) : '',
  );
  const [scannerOpen, setScannerOpen] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const [ownedScripts, setOwnedScripts] = useState<PlayerOwnedSecretScript[]>([]);
  const [syncError, setSyncError] = useState<string>('');
  const [expandedHash, setExpandedHash] = useState<string | null>(null);

  const serverTimeOffsetRef = useRef<number>(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const autoRedeemedKeyRef = useRef<string>('');
  const codeInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!initialScriptCode) return;
    const extracted = extractSecretScriptCode(initialScriptCode);
    if (extracted) {
      setCodeInput(extracted);
    }
  }, [initialScriptCode]);

  useEffect(() => {
    if (!identity || !syncConfigured) {
      setOwnedScripts([]);
      setSyncError('');
      return;
    }

    return subscribePlayerOwnedSecretScripts({
      onScripts: (scripts) => {
        setSyncError('');
        setOwnedScripts(scripts);
        if (scripts.length > 0) {
          setExpandedHash((curr) =>
            curr && scripts.some((s) => s.codeHash === curr) ? curr : scripts[0].codeHash,
          );
        } else {
          setExpandedHash(null);
        }
      },
      onError: (errMsg) => setSyncError(errMsg),
    });
  }, [identity, syncConfigured]);

  const executeRedeem = useCallback(
    async (rawCodeValue: string) => {
      if (!identity) {
        audioFX.playError();
        setFeedback({
          ok: false,
          message: '請先完成上方「玩家身分核對」，即可兌換實體證《幕後劇本》。',
        });
        return;
      }

      const extracted = extractSecretScriptCode(rawCodeValue);
      if (!extracted) {
        audioFX.playError();
        setFeedback({
          ok: false,
          message: '請掃描實體卡 QR 或輸入《幕後劇本》專屬代碼。',
        });
        codeInputRef.current?.focus();
        return;
      }

      setBusy(true);
      setFeedback(null);

      const res = await redeemSecretScriptInCloud({
        cardSerial: identity.cardSerial,
        playerName: identity.playerName,
        rawCode: extracted,
        nowMs: Date.now() + serverTimeOffsetRef.current,
      });

      setBusy(false);

      if (res.ok) {
        if (res.status === 'claimed') {
          audioFX.playVictory();
        } else {
          audioFX.playTick();
        }
        setOwnedScripts((prev) => {
          const rest = prev.filter((s) => s.codeHash !== res.script.codeHash);
          return [res.script, ...rest].sort(
            (a, b) => b.claimedAtMs - a.claimedAtMs || a.codeHash.localeCompare(b.codeHash),
          );
        });
        setExpandedHash(res.script.codeHash);
        setCodeInput('');
        setFeedback({ ok: true, message: res.message });
      } else {
        audioFX.playError();
        setFeedback({ ok: false, message: res.message });
      }
    },
    [identity],
  );

  useEffect(() => {
    if (!initialScriptCode || !identity || !syncConfigured) return;
    const extracted = extractSecretScriptCode(initialScriptCode);
    if (!extracted) return;
    const runKey = `${identity.cardSerial}:${extracted}`;
    if (autoRedeemedKeyRef.current === runKey) return;
    autoRedeemedKeyRef.current = runKey;
    void executeRedeem(extracted);
  }, [initialScriptCode, identity, syncConfigured, executeRedeem]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    audioFX.unlock();
    void executeRedeem(codeInput);
  };

  const handleQrScanned = (rawValue: string) => {
    audioFX.unlock();
    audioFX.playTick();
    setScannerOpen(false);
    const extracted = extractSecretScriptCode(rawValue);
    setCodeInput(extracted || rawValue.trim());
    void executeRedeem(rawValue);
  };

  const cardSurfaceClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellSurfaceClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';
  const subTextClass = twistUnlocked ? 'text-[#d5c3d1]' : 'text-[#b8d1c6]';

  const pendingExtractedInitial = initialScriptCode
    ? extractSecretScriptCode(initialScriptCode)
    : '';

  return (
    <section
      aria-labelledby="secret-scripts-heading"
      className={`rounded-2xl ${cardSurfaceClass} p-4 space-y-3.5`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="secret-scripts-heading"
          className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5 min-w-0"
        >
          <ScrollText className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
          <span className="truncate">🎭 實體證一次性《幕後劇本》</span>
        </h2>
        <span
          className={`px-2.5 py-0.5 rounded-full ${wellSurfaceClass} font-mono tabular-nums text-[11px] font-extrabold text-gold-200 shrink-0 whitespace-nowrap`}
        >
          已收藏 {ownedScripts.length} 份
        </span>
      </div>

      <p className={`text-xs leading-relaxed ${subTextClass}`}>
        在現場拾獲或獲發一次性實體劇本證時，掃描卡面 QR 或輸入專屬代碼即可獨享收藏；一經領取，他人掃碼或轉傳連結皆無法讀取。
      </p>

      {!identity ? (
        <div className={`rounded-xl ${wellSurfaceClass} p-3.5 text-center text-xs ${subTextClass} leading-relaxed space-y-1.5`}>
          <div>請先完成上方「玩家身分核對」，即可掃描實體證或輸入代碼兌換私有《幕後劇本》。</div>
          {pendingExtractedInitial && (
            <div className="inline-block px-2.5 py-1 rounded-lg bg-gold-400/15 border border-gold-400/45 text-[11px] font-bold text-gold-200">
              已偵測到劇本掃碼代碼（<span className="font-mono">{pendingExtractedInitial}</span>），綁定後將立即自動核對領取。
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Quick Camera QR Scan Button */}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              audioFX.unlock();
              audioFX.playTick();
              setScannerOpen(true);
            }}
            className="w-full min-h-[48px] px-4 py-2.5 rounded-xl pv-btn-ghost border-gold-400/50 text-gold-200 text-xs font-extrabold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>📷 掃描實體劇本證 QR</span>
          </button>

          {/* Manual Code Entry Form */}
          <form onSubmit={handleManualSubmit} className="space-y-2.5">
            <div className="space-y-1.5">
              <label htmlFor="secret-script-code-input" className="block text-xs font-extrabold text-gold-200">
                <span className="inline-flex items-center gap-1">
                  <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>或手動輸入劇本卡代碼／貼上連結</span>
                </span>
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  ref={codeInputRef}
                  id="secret-script-code-input"
                  name="scriptCode"
                  type="text"
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  enterKeyHint="done"
                  value={codeInput}
                  onChange={(e) => {
                    setCodeInput(e.target.value);
                    if (feedback) setFeedback(null);
                  }}
                  placeholder="輸入實體證代碼或貼上掃碼連結"
                  className={`flex-1 min-w-0 min-h-[48px] px-3.5 py-2.5 rounded-xl ${wellSurfaceClass} border border-gold-500/40 font-mono text-base sm:text-sm font-bold text-[#f5f3ea] placeholder:font-sans placeholder:font-normal placeholder:text-[#7c9b8d] focus:outline-none focus:border-gold-300`}
                />
                {codeInput.length > 0 && (
                  <button
                    type="button"
                    aria-label="清除劇本卡代碼"
                    onClick={() => {
                      audioFX.playTick();
                      setCodeInput('');
                    }}
                    className="w-12 h-12 shrink-0 rounded-xl pv-btn-ghost flex items-center justify-center text-[#dceae3]"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {feedback && (
              <div
                role={feedback.ok ? 'status' : 'alert'}
                className={`rounded-xl px-3.5 py-2.5 text-xs font-bold leading-relaxed border pv-pop-in ${
                  feedback.ok
                    ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-100'
                    : 'bg-crimson-900/80 border-rose-400/55 text-rose-100'
                }`}
              >
                {feedback.message}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl pv-btn-brass text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-55"
            >
              <Unlock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{busy ? '核對並鎖定領取資格中…' : '兌換私有《幕後劇本》'}</span>
            </button>
          </form>
        </div>
      )}

      {syncError && (
        <div
          role="alert"
          className="rounded-xl bg-amber-950/80 border border-amber-400/50 px-3 py-2 text-[11px] font-bold text-amber-100 leading-relaxed"
        >
          ⚠️ {syncError}
        </div>
      )}

      {/* Private Script Shelf */}
      <div className="pt-2 border-t border-white/10 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold text-gold-200 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-gold-300 shrink-0" aria-hidden="true" />
            <span>我的私有《幕後劇本》書架</span>
          </h3>
          {identity && (
            <span className="text-[11px] font-mono text-[#9bb8ab]">{identity.cardSerial} 專屬</span>
          )}
        </div>

        {!identity ? (
          <div className={`rounded-xl ${wellSurfaceClass} p-3.5 text-center text-[11px] ${subTextClass}`}>
            綁定村民證後，只有你本人成功領取的《幕後劇本》會保存在此。
          </div>
        ) : ownedScripts.length === 0 ? (
          <div className={`rounded-xl ${wellSurfaceClass} p-4 text-center space-y-1.5`}>
            <div className="w-9 h-9 mx-auto rounded-xl bg-black/35 border border-white/15 flex items-center justify-center text-gold-300">
              <Lock className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="text-xs font-extrabold text-gold-200">書架尚無《幕後劇本》</div>
            <p className={`text-[11px] leading-relaxed ${subTextClass}`}>
              成功掃描實體劇本卡並搶先領取後，全文會永久收藏於此，即使重開頁面亦可再次細閱。
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {ownedScripts.map((script) => {
              const isOpen = expandedHash === script.codeHash;
              return (
                <article
                  key={script.codeHash}
                  className={`rounded-2xl ${wellSurfaceClass} border border-gold-400/45 overflow-hidden`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => {
                      audioFX.playTick();
                      setExpandedHash((curr) => (curr === script.codeHash ? null : script.codeHash));
                    }}
                    className="w-full min-h-[54px] p-3.5 text-left flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-extrabold">
                        <span className="px-2 py-0.5 rounded bg-gold-400/20 border border-gold-400/50 text-gold-200">
                          {script.scriptTag}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-400/45 text-emerald-200">
                          已專屬鎖定
                        </span>
                        <span className="text-[#9bb8ab] font-mono tabular-nums">
                          {formatClockHM(script.claimedAtMs)} 領取
                        </span>
                      </div>
                      <div className="font-serif text-sm font-extrabold text-gold-100 leading-snug">
                        {script.scriptTitle}
                      </div>
                      {script.title && script.title !== script.scriptTitle && (
                        <div className={`text-[11px] truncate ${subTextClass}`}>
                          實體卡：{script.title}
                        </div>
                      )}
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-gold-300/80 shrink-0" aria-hidden="true" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="px-3.5 pb-3.5 pt-2.5 border-t border-white/10 pv-pop-in">
                      <div className="rounded-xl bg-black/35 border border-white/10 p-3 text-xs text-[#f5f3ea] leading-relaxed whitespace-pre-wrap break-words select-text">
                        {script.scriptBody}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      <QrScannerModal
        open={scannerOpen}
        title="📷 掃描實體證《幕後劇本》QR"
        subtitle="將鏡頭對準實體劇本卡上的二維碼；或直接在下方貼上劇本連結／代碼。"
        manualPlaceholder="貼上 #/script/... 連結或輸入代碼…"
        onClose={() => setScannerOpen(false)}
        onResult={handleQrScanned}
      />
    </section>
  );
};
