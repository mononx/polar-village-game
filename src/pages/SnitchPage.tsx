import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Crown,
  IdCard,
  Lock,
  Send,
  Shield,
  ShieldAlert,
  Trophy,
  XCircle,
} from 'lucide-react';
import { isValidOfficialCardSerial } from '../data/cards';
import { audioFX } from '../lib/audio';
import { getFirebaseConfig, isLiveSyncConfigured } from '../lib/firebaseConfig';
import {
  getStaffCloudRole,
  subscribeStaffCloudAuth,
  type LiveConnectionStatus,
  type StaffCloudRole,
} from '../lib/liveSync';
import {
  bindPlayerCardInCloud,
  isValidCardSerialFormat,
  loadPlayerIdentity,
  normalizeCardSerial,
  renderQrDataUrl,
  savePlayerIdentity,
  type PlayerIdentity,
} from '../lib/playerIdentity';
import { OFFICIAL_CARD_RANGE_LABEL, formatPlayerLabel } from '../lib/playerConfig';
import { verifyGmPin } from '../lib/prng';
import {
  DEFAULT_SNITCH_CONFIG,
  buildSnitchRedeemQrPayload,
  claimSnitchRewardInCloud,
  submitSnitchAttemptInCloud,
  subscribePlayerSnitchStatus,
  subscribeSnitchConfig,
  subscribeSnitchRoster,
  validateSnitchPicksSelection,
  type ReportStatus,
  type SnitchConfig,
  type SnitchRosterEntry,
  type SnitchSubmissionRecord,
} from '../lib/snitchSystem';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';
import { BottomSheetModal } from '../components/ui/BottomSheetModal';
import { GmSnitchPanel } from '../components/gm/GmSnitchPanel';
import { EditableText } from '../components/EditableText';

export interface SnitchPageProps {
  isGmMode: boolean;
  twistUnlocked: boolean;
  serverTimeOffsetMs?: number;
  liveStatus?: LiveConnectionStatus;
  liveSyncError?: string;
  initialClaimCard?: string;
  initialClaimToken?: string;
  onClearInitialClaim?: () => void;
  onStatusChange?: (status: ReportStatus) => void;
  onBack: () => void;
  onGoToGmLogin?: () => void;
}

interface DraftPickRow {
  targetCard: string;
  guessedFaction: '' | 'red' | 'blue';
}

function createEmptyRows(count: number): DraftPickRow[] {
  return Array.from({ length: count }, () => ({ targetCard: '', guessedFaction: '' }));
}

export const SnitchPage: React.FC<SnitchPageProps> = ({
  isGmMode,
  twistUnlocked,
  serverTimeOffsetMs = 0,
  liveStatus = 'unconfigured',
  liveSyncError = '',
  initialClaimCard,
  initialClaimToken,
  onClearInitialClaim,
  onStatusChange,
  onBack,
  onGoToGmLogin,
}) => {
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);
  const firebaseCfg = useMemo(() => getFirebaseConfig(), []);
  const initialIdentity = useMemo(() => loadPlayerIdentity(), []);

  const [cloudRole, setCloudRole] = useState<StaffCloudRole>('none');
  const [identity, setIdentity] = useState<PlayerIdentity | null>(initialIdentity);
  const [draftSerial, setDraftSerial] = useState<string>(initialIdentity?.cardSerial ?? '');
  const [draftName, setDraftName] = useState<string>(initialIdentity?.playerName ?? '');
  const [identityError, setIdentityError] = useState<string>('');
  const [identityBusy, setIdentityBusy] = useState<boolean>(false);

  const [config, setConfig] = useState<SnitchConfig>({ ...DEFAULT_SNITCH_CONFIG });
  const [roster, setRoster] = useState<SnitchRosterEntry[]>([]);
  const [submission, setSubmission] = useState<SnitchSubmissionRecord | null>(null);
  const [hasAttemptOnly, setHasAttemptOnly] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string>('');

  const [rows, setRows] = useState<DraftPickRow[]>(() =>
    createEmptyRows(DEFAULT_SNITCH_CONFIG.requiredCount),
  );
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState<boolean>(false);
  const [submitBusy, setSubmitBusy] = useState<boolean>(false);
  const [formError, setFormError] = useState<string>('');

  const [legendQrUrl, setLegendQrUrl] = useState<string>('');
  const [redeemModalOpen, setRedeemModalOpen] = useState<boolean>(false);
  const [gmPinInput, setGmPinInput] = useState<string>('');
  const [gmPinErr, setGmPinErr] = useState<string>('');
  const [redeemBusy, setRedeemBusy] = useState<boolean>(false);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  useEffect(() => {
    if (!isGmMode || !syncConfigured) {
      setCloudRole('none');
      return;
    }
    return subscribeStaffCloudAuth((user) => {
      setCloudRole(getStaffCloudRole(user, firebaseCfg.defaultStaffEmail));
    });
  }, [isGmMode, syncConfigured, firebaseCfg.defaultStaffEmail]);

  useEffect(() => {
    return subscribeSnitchConfig({
      onConfig: (next) => {
        setConfig(next);
        setRows((prev) => {
          if (prev.length === next.requiredCount) return prev;
          const resized = createEmptyRows(next.requiredCount);
          for (let i = 0; i < Math.min(prev.length, resized.length); i += 1) {
            resized[i] = prev[i];
          }
          return resized;
        });
      },
      onError: (err) => setSyncError(err),
    });
  }, []);

  useEffect(() => {
    return subscribeSnitchRoster({
      onRoster: (next) => setRoster(next),
      onError: (err) => setSyncError(err),
    });
  }, []);

  useEffect(() => {
    if (isGmMode || !identity) {
      setSubmission(null);
      setHasAttemptOnly(false);
      return;
    }
    return subscribePlayerSnitchStatus(identity.cardSerial, {
      onStatus: (rec, attemptOnly) => {
        setSubmission(rec);
        setHasAttemptOnly(attemptOnly);
        onStatusChange?.(rec ? rec.reportStatus : 'unused');
      },
      onError: (err) => setSyncError(err),
    });
  }, [isGmMode, identity, onStatusChange]);

  const effectiveStatus: ReportStatus = submission?.reportStatus ?? (hasAttemptOnly ? 'failed' : 'unused');

  useEffect(() => {
    if (effectiveStatus !== 'won_unclaimed' || !submission?.redeemToken || !identity) {
      setLegendQrUrl('');
      return;
    }
    let cancelled = false;
    const payload = buildSnitchRedeemQrPayload(identity.cardSerial, submission.redeemToken);
    void renderQrDataUrl(payload, 220)
      .then((url) => {
        if (!cancelled) setLegendQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setLegendQrUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveStatus, submission?.redeemToken, identity]);

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';

  const handleBindIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (identityBusy) return;
    audioFX.unlock();
    const normSerial = normalizeCardSerial(draftSerial);
    const cleanName = draftName.trim().slice(0, 32);
    if (!isValidCardSerialFormat(normSerial) || !isValidOfficialCardSerial(normSerial)) {
      audioFX.playError();
      setIdentityError(`請輸入有效玩家數字編號（${OFFICIAL_CARD_RANGE_LABEL}）。`);
      return;
    }
    if (!cleanName) {
      audioFX.playError();
      setIdentityError('請輸入你的姓名／稱呼。');
      return;
    }
    setIdentityError('');
    setIdentityBusy(true);
    const bindRes = await bindPlayerCardInCloud({
      cardSerial: normSerial,
      playerName: cleanName,
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });
    if (!bindRes.ok) {
      setIdentityBusy(false);
      audioFX.playError();
      setIdentityError(bindRes.error);
      return;
    }
    setIdentityBusy(false);
    const saved: PlayerIdentity = { cardSerial: normSerial, playerName: cleanName };
    savePlayerIdentity(saved);
    setIdentity(saved);
    audioFX.playTick();
  };

  const handleOpenConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!identity || submitBusy || effectiveStatus !== 'unused') return;
    audioFX.unlock();
    const check = validateSnitchPicksSelection({
      picks: rows,
      requiredCount: config.requiredCount,
      selfCard: identity.cardSerial,
    });
    if (!check.ok) {
      audioFX.playError();
      setFormError(check.error);
      return;
    }
    setFormError('');
    audioFX.playWarningTick();
    setConfirmSubmitOpen(true);
  };

  const handleConfirmedSubmit = async () => {
    if (!identity || submitBusy) return;
    setConfirmSubmitOpen(false);
    setSubmitBusy(true);
    setFormError('');

    const res = await submitSnitchAttemptInCloud({
      cardSerial: identity.cardSerial,
      playerName: identity.playerName,
      picks: rows,
      requiredCount: config.requiredCount,
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });
    setSubmitBusy(false);

    if (!res.ok) {
      audioFX.playError();
      setFormError(res.error);
      if (res.existing) {
        setSubmission(res.existing);
        onStatusChange?.(res.existing.reportStatus);
      }
      return;
    }

    setSubmission(res.record);
    onStatusChange?.(res.record.reportStatus);
    if (res.outcome === 'won_unclaimed') {
      audioFX.playVictory();
    } else {
      audioFX.playError();
    }
  };

  const handleRedeemConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identity || redeemBusy) return;
    audioFX.unlock();
    if (!verifyGmPin(gmPinInput)) {
      audioFX.playError();
      setGmPinErr('工作人員確認密碼不正確，請由 GM 出面輸入核銷。');
      return;
    }
    setGmPinErr('');
    setRedeemBusy(true);
    const res = await claimSnitchRewardInCloud({
      cardSerial: identity.cardSerial,
      redeemedBy: 'GM現場密碼核銷',
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });
    setRedeemBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setGmPinErr(res.error);
      return;
    }
    audioFX.playVictory();
    setRedeemModalOpen(false);
    setGmPinInput('');
    setSubmission(res.record);
    onStatusChange?.('won_claimed');
  };

  const selectedElsewhere = (rowIndex: number) =>
    new Set(
      rows
        .map((r, i) => (i !== rowIndex ? normalizeCardSerial(r.targetCard) : ''))
        .filter(Boolean),
    );

  return (
    <div className="max-w-lg mx-auto px-3.5 pt-4 pb-8 space-y-4">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            onBack();
          }}
          className="min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center gap-1.5 shrink-0"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{isGmMode ? '返回 GM 控場台' : '返回'}</span>
        </button>

        <EditableText
          as="h1"
          copyKey="page__snitch__title"
          fallback="篤灰・陣營指認"
          className="font-serif text-lg font-extrabold text-gold-200 tracking-wide truncate"
        />

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-bold shrink-0 ${
            !syncConfigured
              ? `${wellClass} border-white/15 text-[#b8d1c6]`
              : liveStatus === 'connected'
              ? 'bg-emerald-950/80 border-emerald-400/55 text-emerald-200'
              : 'bg-amber-950/80 border-amber-400/55 text-amber-200'
          }`}
        >
          {isGmMode && <Shield className="w-3 h-3 text-gold-300" aria-hidden="true" />}
          <span>{isGmMode ? 'GM 管理' : '全場限 1 次'}</span>
        </span>
      </header>

      {(syncError || liveSyncError) && (
        <div
          role="alert"
          className="rounded-xl bg-crimson-900/80 border border-rose-400/55 px-3 py-2 text-xs font-bold text-rose-100 text-center"
        >
          {syncError || liveSyncError}
        </div>
      )}

      {isGmMode ? (
        <section className={`rounded-2xl ${cardClass} p-4`}>
          <GmSnitchPanel
            syncConfigured={syncConfigured}
            liveStatus={liveStatus}
            cloudRole={cloudRole}
            serverTimeOffsetMs={serverTimeOffsetMs}
            initialClaimCard={initialClaimCard}
            initialClaimToken={initialClaimToken}
            onClearInitialClaim={onClearInitialClaim}
            onOpenCloudLogin={onGoToGmLogin}
          />
        </section>
      ) : !identity ? (
        <section className={`rounded-2xl ${cardClass} p-4 space-y-3 text-xs`}>
          <div className="flex items-center gap-2 font-serif text-base font-extrabold text-gold-200">
            <IdCard className="w-5 h-5 text-gold-300" aria-hidden="true" />
            <span>輸入玩家數字編號與名字以使用【篤灰】</span>
          </div>
          <p className="text-[#b8d1c6] leading-relaxed">
            <EditableText
              copyKey="page__snitch__bind_desc"
              fallback="篤灰機會與你的玩家編號綁定並受雲端鎖定（全場限用 1 次）。換手機時輸入相同「數字編號＋名字」即可找回紀錄。"
            />
          </p>
          <form onSubmit={handleBindIdentity} className="space-y-2.5">
            <input
              type="text"
              inputMode="numeric"
              value={draftSerial}
              onChange={(e) => setDraftSerial(e.target.value)}
              placeholder={`輸入玩家數字編號（${OFFICIAL_CARD_RANGE_LABEL}，例如 5）`}
              className={`w-full min-h-[46px] px-3 py-2 rounded-xl ${wellClass} border border-gold-500/40 font-mono text-sm font-bold text-white`}
            />
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder="輸入你的姓名／暱稱"
              className={`w-full min-h-[46px] px-3 py-2 rounded-xl ${wellClass} border border-gold-500/40 text-sm font-bold text-white`}
            />
            {identityError && <div className="text-rose-300 font-bold">{identityError}</div>}
            <button
              type="submit"
              disabled={identityBusy}
              className="w-full min-h-[48px] rounded-xl pv-btn-brass font-extrabold text-sm"
            >
              {identityBusy ? '驗證登入中…' : '確認登入並進入'}
            </button>
          </form>
        </section>
      ) : (
        <>
          {/* Player Identity Pill */}
          <div className={`rounded-xl ${wellClass} px-3.5 py-2 flex items-center justify-between text-xs`}>
            <span className="font-mono font-extrabold text-gold-200">
              {formatPlayerLabel(identity.cardSerial)} · {identity.playerName}
            </span>
            <span className="text-[11px] font-bold text-[#a5c1b5]">
              {effectiveStatus === 'unused'
                ? '未使用（剩 1 次）'
                : effectiveStatus === 'won_unclaimed'
                ? '🏆 待領取 Legendary 獎勵'
                : effectiveStatus === 'won_claimed'
                ? '✅ 已完成兌獎'
                : '🔒 已失敗（機會用完）'}
            </span>
          </div>

          {/* STATE 1: unused -> Faction Identification Form */}
          {effectiveStatus === 'unused' && (
            <section className={`rounded-2xl ${cardClass} p-4 space-y-3.5 text-xs`}>
              <div className="text-center space-y-1.5">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-crimson-900/80 border border-rose-400/50 text-[10px] font-extrabold text-rose-100">
                  <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                  <span>全場限用 1 次・必須 {config.requiredCount} 位全部命中</span>
                </div>
                <h2 className="font-serif text-lg font-extrabold text-gold-200">
                  指認 {config.requiredCount} 位參加者所屬陣營
                </h2>
                <ChristmasGarlandDivider twistUnlocked={twistUnlocked} />
                <p className="text-[11px] text-[#cfe3da] leading-relaxed">
                  送出後系統不會公開個別對錯，只有「全部命中」才可解鎖傳說級道具兌獎資格。
                </p>
              </div>

              <form onSubmit={handleOpenConfirm} className="space-y-2.5">
                {rows.map((row, idx) => {
                  const excluded = selectedElsewhere(idx);
                  return (
                    <div key={idx} className={`rounded-xl ${wellClass} p-3 space-y-2 border border-white/10`}>
                      <div className="flex items-center justify-between text-[11px] font-bold text-gold-300">
                        <span>第 {idx + 1} 組指認對象</span>
                        {row.targetCard && row.guessedFaction && (
                          <span className="text-emerald-300">已填寫 ✓</span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          aria-label={`第 ${idx + 1} 位參加者`}
                          value={row.targetCard}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFormError('');
                            setRows((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, targetCard: val } : item)),
                            );
                          }}
                          className="min-h-[44px] px-2.5 py-2 rounded-xl bg-pine-950/95 border border-gold-500/35 text-xs font-bold text-white"
                        >
                          <option value="">選擇參加者編號…</option>
                          {roster
                            .filter((p) => p.cardSerial !== identity.cardSerial)
                            .map((p) => {
                              const alreadyPicked = excluded.has(p.cardSerial);
                              return (
                                <option key={p.cardSerial} value={p.cardSerial} disabled={alreadyPicked}>
                                  {formatPlayerLabel(p.cardSerial)}（{p.playerName}）{alreadyPicked ? '〔已選〕' : ''}
                                </option>
                              );
                            })}
                        </select>

                        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={`第 ${idx + 1} 位猜測陣營`}>
                          <button
                            type="button"
                            aria-pressed={row.guessedFaction === 'red'}
                            onClick={() => {
                              audioFX.playTick();
                              setFormError('');
                              setRows((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, guessedFaction: 'red' } : item)),
                              );
                            }}
                            className={`min-h-[44px] px-2 rounded-xl border text-xs font-extrabold transition-colors ${
                              row.guessedFaction === 'red'
                                ? 'bg-crimson-800 border-rose-300 text-white shadow'
                                : 'bg-black/35 border-white/15 text-[#cfe3da]'
                            }`}
                          >
                            🔴 紅隊
                          </button>
                          <button
                            type="button"
                            aria-pressed={row.guessedFaction === 'blue'}
                            onClick={() => {
                              audioFX.playTick();
                              setFormError('');
                              setRows((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, guessedFaction: 'blue' } : item)),
                              );
                            }}
                            className={`min-h-[44px] px-2 rounded-xl border text-xs font-extrabold transition-colors ${
                              row.guessedFaction === 'blue'
                                ? 'bg-navy-700 border-sky-300 text-white shadow'
                                : 'bg-black/35 border-white/15 text-[#cfe3da]'
                            }`}
                          >
                            🔵 藍隊
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {formError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-crimson-900/85 border border-rose-400/65 px-3 py-2 text-xs font-bold text-rose-100"
                  >
                    {formError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitBusy}
                  className="w-full min-h-[52px] px-4 py-3 rounded-xl pv-btn-brass text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-45"
                >
                  <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{submitBusy ? '保密驗證送出中…' : '確認送出（全場限 1 次）'}</span>
                </button>
              </form>
            </section>
          )}

          {/* STATE 2: won_unclaimed -> Legendary 傳說級道具兌獎畫面 */}
          {effectiveStatus === 'won_unclaimed' && submission && (
            <section
              aria-label="Legendary 傳說級道具兌獎畫面"
              className="rounded-3xl bg-gradient-to-b from-[#3d2506] via-[#261209] to-[#120914] border-2 border-gold-300/85 p-5 space-y-4 text-center shadow-[0_0_40px_rgba(245,196,81,0.28)] pv-pop-in"
            >
              <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-gold-400/25 border border-gold-300 text-xs font-mono font-extrabold tracking-[0.2em] text-gold-200 animate-pulse">
                <Crown className="w-4 h-4 text-gold-200" aria-hidden="true" />
                <span>LEGENDARY REWARD</span>
              </div>

              <div className="space-y-1">
                <h2 className="font-serif text-2xl font-extrabold text-gold-200 drop-shadow">
                  🏆 傳說級道具兌獎資格
                </h2>
                <p className="text-xs font-bold text-amber-100">
                  全部 {submission.requiredCount} 位陣營指認完全命中！
                </p>
              </div>

              <div className="rounded-2xl bg-black/45 border border-gold-400/50 p-3 space-y-1">
                <div className="text-[11px] text-[#d3c1cf]">獲獎參加者</div>
                <div className="font-serif text-base font-extrabold text-white">
                  {submission.cardSerial} ・ {submission.playerName}
                </div>
                {submission.redeemToken && (
                  <div className="font-mono text-sm font-extrabold text-gold-300 tracking-widest pt-1">
                    {submission.redeemToken}
                  </div>
                )}
              </div>

              {legendQrUrl && (
                <div className="space-y-1.5">
                  <img
                    src={legendQrUrl}
                    alt="Legendary 兌獎 QR Code"
                    className="w-48 h-48 mx-auto rounded-2xl border-4 border-gold-300 shadow-2xl"
                  />
                  <div className="text-[11px] font-bold text-gold-200">
                    請向現場工作人員 (GM) 出示此畫面與 QR Code 領取 Legendary 傳說級道具
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  setGmPinErr('');
                  setGmPinInput('');
                  setRedeemModalOpen(true);
                }}
                className="w-full min-h-[52px] px-4 py-3 rounded-xl pv-btn-brass text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg"
              >
                <Trophy className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>確認已向 GM 兌獎 / 核銷獎勵</span>
              </button>
            </section>
          )}

          {/* STATE 3: won_claimed */}
          {effectiveStatus === 'won_claimed' && (
            <section className={`rounded-2xl ${cardClass} border border-emerald-400/60 p-6 text-center space-y-3`}>
              <CheckCircle2 className="w-10 h-10 text-emerald-300 mx-auto" aria-hidden="true" />
              <h2 className="font-serif text-xl font-extrabold text-emerald-200">篤灰已完成兌獎</h2>
              <p className="text-xs text-[#cfe3da] leading-relaxed">
                你已成功猜中全部陣營並完成 Legendary 傳說級道具核銷領取，全場篤灰機會已圓滿結束。
              </p>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/80 border border-emerald-400/50 text-[11px] font-bold text-emerald-200">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>獎勵核銷已鎖定（重整不可重複領取）</span>
              </div>
            </section>
          )}

          {/* STATE 4: failed -> Strictly concise, ZERO partial clues */}
          {effectiveStatus === 'failed' && (
            <section className={`rounded-2xl ${cardClass} border border-rose-400/60 p-6 text-center space-y-3`}>
              <XCircle className="w-10 h-10 text-rose-300 mx-auto" aria-hidden="true" />
              <h2 className="font-serif text-xl font-extrabold text-rose-200">指認錯誤，篤灰失敗</h2>
              <p className="text-xs text-[#d5c3d1] leading-relaxed">
                機會已用完，無法再次提交或修改。為確保遊戲機密性，系統不會公佈任何個別指認結果。
              </p>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-crimson-900/80 border border-rose-400/50 text-[11px] font-bold text-rose-200">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>篤灰按鈕已鎖定停用</span>
              </div>
            </section>
          )}
        </>
      )}

      {/* Double Confirmation Dialog Before Sending */}
      <BottomSheetModal
        open={confirmSubmitOpen}
        onClose={() => setConfirmSubmitOpen(false)}
        variant={twistUnlocked ? 'twist' : 'gold'}
        emoji="⚠️"
        title="確定送出篤灰指認？"
        subtitle="篤灰全場只能使用一次，送出後無法修改"
      >
        <div className="space-y-3.5 text-xs">
          <div className="rounded-xl bg-amber-950/80 border border-amber-400/55 p-3 text-amber-100 flex items-start gap-2 leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong>篤灰全場只能使用一次，送出後無法修改</strong>，且必須全部 {config.requiredCount}{' '}
              位皆猜對才算成功！確定要立即送出嗎？
            </span>
          </div>

          <div className={`rounded-xl ${wellClass} p-3 space-y-1.5`}>
            {rows.map((r, i) => (
              <div key={i} className="flex items-center justify-between font-mono text-xs">
                <span className="text-gold-200 font-bold">
                  {i + 1}. {r.targetCard}
                </span>
                <span className={r.guessedFaction === 'red' ? 'text-rose-300 font-bold' : 'text-sky-300 font-bold'}>
                  {r.guessedFaction === 'red' ? '🔴 紅隊' : '🔵 藍隊'}
                </span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              autoFocus
              onClick={() => setConfirmSubmitOpen(false)}
              className="min-h-[46px] rounded-xl pv-btn-ghost font-extrabold"
            >
              返回檢查
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmedSubmit()}
              className="min-h-[46px] rounded-xl pv-btn-brass font-extrabold"
            >
              確定送出
            </button>
          </div>
        </div>
      </BottomSheetModal>

      {/* GM PIN Redemption Confirmation Modal */}
      <BottomSheetModal
        open={redeemModalOpen}
        onClose={() => setRedeemModalOpen(false)}
        variant="twist"
        emoji="🏆"
        title="GM 核銷 Legendary 獎勵"
        subtitle="請由工作人員確認發獎並輸入工作人員密碼"
      >
        <form onSubmit={(e) => void handleRedeemConfirm(e)} className="space-y-3.5 text-xs">
          <p className="text-[#d5c3d1] leading-relaxed">
            核銷完成後，此玩家的「篤灰」狀態會永久更新為已完成兌獎並關閉兌獎畫面。
          </p>
          <input
            type="password"
            inputMode="numeric"
            autoFocus
            maxLength={8}
            value={gmPinInput}
            onChange={(e) => {
              setGmPinInput(e.target.value);
              if (gmPinErr) setGmPinErr('');
            }}
            placeholder="請由 GM 輸入工作人員密碼"
            className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl pv-twist-well border border-gold-400/50 font-mono text-base tracking-[0.2em] text-white"
          />
          {gmPinErr && <div className="text-rose-300 font-bold">{gmPinErr}</div>}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setRedeemModalOpen(false)}
              className="min-h-[46px] rounded-xl pv-btn-ghost font-extrabold"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={redeemBusy}
              className="min-h-[46px] rounded-xl pv-btn-brass font-extrabold"
            >
              {redeemBusy ? '核銷中…' : '確認已向 GM 兌獎'}
            </button>
          </div>
        </form>
      </BottomSheetModal>
    </div>
  );
};
