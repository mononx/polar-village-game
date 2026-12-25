import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  IdCard,
  Lock,
  Send,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import { isValidOfficialCardSerial } from '../data/cards';
import { audioFX } from '../lib/audio';
import { getFirebaseConfig, isLiveSyncConfigured } from '../lib/firebaseConfig';
import { evaluateScheduleAt, type GameScheduleState } from '../lib/gameSchedule';
import {
  getStaffCloudRole,
  subscribeStaffCloudAuth,
  type LiveConnectionStatus,
  type StaffCloudRole,
} from '../lib/liveSync';
import {
  PLAYER_IDENTITY_EVENT,
  bindPlayerCardInCloud,
  isValidCardSerialFormat,
  loadPlayerIdentity,
  normalizeCardSerial,
  savePlayerIdentity,
  type PlayerIdentity,
} from '../lib/playerIdentity';
import { formatCardRangeLabel, formatPlayerLabel } from '../lib/playerConfig';
import {
  DEFAULT_SNITCH_CONFIG,
  JAIL_THRESHOLD,
  isCurrentPhaseDaytime,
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
import { FrontlineJailPanel } from '../components/gm/FrontlineJailPanel';
import { EditableText } from '../components/EditableText';

export interface SnitchPageProps {
  isGmMode: boolean;
  twistUnlocked: boolean;
  isPlayerJailed?: boolean;
  serverTimeOffsetMs?: number;
  liveStatus?: LiveConnectionStatus;
  liveSyncError?: string;
  gameSchedule?: GameScheduleState | null;
  liveStepIdx?: number | null;
  onStatusChange?: (status: ReportStatus) => void;
  onBack: () => void;
  onGoToGmLogin?: () => void;
  onNavigate?: (hash: string) => void;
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
  isPlayerJailed = false,
  serverTimeOffsetMs = 0,
  liveStatus = 'unconfigured',
  liveSyncError = '',
  gameSchedule = null,
  liveStepIdx = null,
  onStatusChange,
  onBack,
  onGoToGmLogin,
  onNavigate,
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

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  useEffect(() => {
    const syncIdentity = () => {
      const latest = loadPlayerIdentity();
      setIdentity(latest);
      setDraftSerial(latest?.cardSerial ?? '');
      setDraftName(latest?.playerName ?? '');
    };
    window.addEventListener(PLAYER_IDENTITY_EVENT, syncIdentity);
    window.addEventListener('storage', syncIdentity);
    return () => {
      window.removeEventListener(PLAYER_IDENTITY_EVENT, syncIdentity);
      window.removeEventListener('storage', syncIdentity);
    };
  }, []);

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
        const derived: ReportStatus = rec?.reportStatus === 'used' || attemptOnly ? 'used' : 'unused';
        onStatusChange?.(derived);
      },
      onError: (err) => setSyncError(err),
    });
  }, [isGmMode, identity, onStatusChange]);

  const effectiveStatus: ReportStatus =
    submission?.reportStatus === 'used' || hasAttemptOnly ? 'used' : 'unused';

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';

  const handleBindIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (identityBusy || identity || loadPlayerIdentity()) return;
    audioFX.unlock();

    const normSerial = normalizeCardSerial(draftSerial);
    const cleanName = draftName.trim().slice(0, 32);
    if (!isValidCardSerialFormat(normSerial) || !isValidOfficialCardSerial(normSerial)) {
      audioFX.playError();
      setIdentityError(`請輸入有效臨時村民證編號（${formatCardRangeLabel(config.playerCount)}，例如 1）。`);
      return;
    }
    if (!cleanName) {
      audioFX.playError();
      setIdentityError('請先輸入你的參加者名字／暱稱。');
      return;
    }

    setIdentityBusy(true);
    setIdentityError('');
    const nowMs = Date.now() + serverTimeOffsetRef.current;
    const res = await bindPlayerCardInCloud({
      cardSerial: normSerial,
      playerName: cleanName,
      nowMs,
    });
    setIdentityBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setIdentityError(res.error);
      return;
    }
    const next: PlayerIdentity = { cardSerial: normSerial, playerName: cleanName };
    savePlayerIdentity(next);
    setIdentity(next);
    audioFX.playTick();
  };

  const handleRowChange = (idx: number, patch: Partial<DraftPickRow>) => {
    setFormError('');
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const handlePrepareSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!identity || effectiveStatus !== 'unused' || isPlayerJailed) return;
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

  const handleConfirmSubmit = async () => {
    if (!identity || submitBusy || isPlayerJailed) return;
    audioFX.unlock();
    setSubmitBusy(true);
    setFormError('');
    const nowMs = Date.now() + serverTimeOffsetRef.current;
    const evalRes = gameSchedule ? evaluateScheduleAt(gameSchedule, nowMs) : null;
    const isDaytime = isCurrentPhaseDaytime({
      phaseId: evalRes?.currentPhase?.phaseId ?? null,
      phaseName: evalRes?.currentPhase?.phaseName ?? null,
      liveStepIdx,
    });

    const res = await submitSnitchAttemptInCloud({
      cardSerial: identity.cardSerial,
      playerName: identity.playerName,
      picks: rows,
      requiredCount: config.requiredCount,
      isDaytime,
      nowMs,
    });

    setSubmitBusy(false);
    setConfirmSubmitOpen(false);

    if (!res.ok) {
      audioFX.playError();
      if (res.existing) {
        setSubmission(res.existing);
        onStatusChange?.('used');
      }
      setFormError(res.error);
      return;
    }

    setSubmission(res.record);
    setHasAttemptOnly(false);
    onStatusChange?.('used');
    audioFX.playTick();
  };

  const selectableTargets = useMemo(() => {
    const rosterBySerial = new Map<string, string>();
    for (const entry of roster) {
      rosterBySerial.set(entry.cardSerial, entry.playerName);
    }
    return Array.from({ length: config.playerCount }, (_, i) => {
      const cardSerial = String(i + 1);
      return {
        cardSerial,
        playerName: rosterBySerial.get(cardSerial) || `村民 ${cardSerial}`,
      };
    }).filter((entry) => entry.cardSerial !== identity?.cardSerial);
  }, [roster, identity, config.playerCount]);

  if (isGmMode) {
    const isCommandCloud = !syncConfigured || cloudRole === 'command';
    return (
      <div className="max-w-lg mx-auto px-3.5 pt-4 pb-8 space-y-4">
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
            <span>返回控場台</span>
          </button>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gold-500/15 border border-gold-400/45 text-[10.5px] font-extrabold text-gold-200">
            <Shield className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isCommandCloud ? 'GM 陣營指認總覽' : '前線坐監控管'}</span>
          </span>
        </header>

        {isCommandCloud ? (
          <GmSnitchPanel
            syncConfigured={syncConfigured}
            liveStatus={liveStatus}
            cloudRole={cloudRole}
            serverTimeOffsetMs={serverTimeOffsetMs}
            hideMaintenanceSection
            onOpenCloudLogin={onGoToGmLogin}
            onNavigate={onNavigate}
          />
        ) : (
          <FrontlineJailPanel
            syncConfigured={syncConfigured}
            liveStatus={liveStatus}
            cloudRole={cloudRole}
            canRelease={cloudRole === 'jailer'}
            canForceJail={cloudRole === 'staff' || cloudRole === 'jailer'}
            actorLabel={cloudRole === 'jailer' ? '獄卒強制收押' : '關主強制收押'}
            serverTimeOffsetMs={serverTimeOffsetMs}
            onOpenCloudLogin={onGoToGmLogin}
          />
        )}
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto px-3.5 pt-4 pb-8 space-y-4">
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
          <span>返回首頁</span>
        </button>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-extrabold ${
            effectiveStatus === 'used'
              ? 'bg-crimson-950/85 border-rose-400/50 text-rose-200'
              : `${wellClass} border-gold-400/35 text-gold-200`
          }`}
        >
          {effectiveStatus === 'used' ? (
            <>
              <Lock className="w-3 h-3" aria-hidden="true" />
              <span>已使用（已鎖定）</span>
            </>
          ) : (
            <>
              <ShieldAlert className="w-3 h-3" aria-hidden="true" />
              <span>全場限用 1 次</span>
            </>
          )}
        </span>
      </header>

      <section className={`rounded-2xl ${cardClass} pv-hero-plaque p-4 space-y-2 text-center`}>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-950/60 border border-rose-400/40 text-[11px] font-extrabold text-rose-200">
          <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
          <span>陣營秘密指認・全場唯一一次機會</span>
        </div>
        <EditableText
          as="h1"
          copyKey="page__snitch__title"
          fallback="陣營指認"
          className="font-serif text-xl sm:text-2xl font-extrabold text-gold-200 tracking-wide"
        />
        <ChristmasGarlandDivider />
        <p className="text-xs text-[#c5dcd2] leading-relaxed">
          請秘密指認{' '}
          <span className="font-mono font-extrabold text-gold-200">{config.requiredCount}</span>{' '}
          位參加者及其陣營。送出後系統將在背景<span className="font-bold text-white">逐一核對</span>，不會向你透露猜中幾位或哪幾位對錯；被成功指證累計滿{' '}
          <span className="font-mono font-extrabold text-rose-200">{JAIL_THRESHOLD} 次</span>{' '}
          的參加者將立即觸發坐監封鎖。
        </p>
      </section>

      {(liveSyncError || syncError) && (
        <div
          role="alert"
          className="rounded-2xl bg-amber-950/80 border border-amber-400/50 px-3.5 py-2.5 text-xs text-amber-100 font-semibold flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{syncError || liveSyncError}</span>
        </div>
      )}

      {!identity ? (
        <section className={`rounded-2xl ${cardClass} p-4 space-y-3`}>
          <div className="flex items-center gap-2 font-serif text-base font-extrabold text-gold-200">
            <IdCard className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
            <span>先綁定你的臨時村民證編號</span>
          </div>
          <EditableText
            as="p"
            copyKey="page__snitch__bind_desc"
            fallback="為了確保每位參加者全場僅可使用 1 次陣營指認機會，並即時監聽坐監封鎖狀態，請先輸入你的數字編號與姓名。"
            className="text-xs text-[#c5dcd2] leading-relaxed"
          />

          <form onSubmit={(e) => void handleBindIdentity(e)} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="block font-bold text-gold-200">
                  臨時村民證編號（{formatCardRangeLabel(config.playerCount)}）
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={draftSerial}
                  onChange={(e) => {
                    setDraftSerial(e.target.value);
                    setIdentityError('');
                  }}
                  placeholder="例如：1"
                  className={`w-full min-h-[48px] px-3 py-2 rounded-xl ${wellClass} border border-gold-500/40 font-mono text-sm font-bold text-white`}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-bold text-gold-200">參加者名字／暱稱</span>
                <input
                  type="text"
                  maxLength={32}
                  value={draftName}
                  onChange={(e) => {
                    setDraftName(e.target.value);
                    setIdentityError('');
                  }}
                  placeholder="輸入你的名字"
                  className={`w-full min-h-[48px] px-3 py-2 rounded-xl ${wellClass} border border-gold-500/40 text-sm font-bold text-white`}
                />
              </label>
            </div>

            {identityError && (
              <div
                role="alert"
                className="rounded-xl bg-crimson-900/80 border border-rose-400/55 px-3 py-2 text-rose-100 font-bold"
              >
                {identityError}
              </div>
            )}

            <p className="text-[11px] font-bold text-amber-200/95 leading-snug">
              ⚠️ 綁定後無法自行更改身分，請確認號碼與姓名無誤。
            </p>

            <button
              type="submit"
              disabled={identityBusy}
              className="w-full min-h-[48px] rounded-xl pv-btn-brass font-extrabold text-sm disabled:opacity-50"
            >
              {identityBusy ? '綁定驗證中…' : '確認綁定並進入陣營指認'}
            </button>
          </form>
        </section>
      ) : (
        <>
          <div
            className={`rounded-xl ${wellClass} border border-gold-500/30 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs`}
          >
            <span className="text-[#c5dcd2]">
              舉報者：
              <span className="font-mono font-extrabold text-gold-200 ml-1">
                {formatPlayerLabel(identity.cardSerial)}
              </span>{' '}
              <span className="font-bold text-white">{identity.playerName}</span>
            </span>
            <span className="text-[10.5px] font-mono text-[#9dbab0]">已綁定</span>
          </div>

          {effectiveStatus === 'used' ? (
            <section
              className={`rounded-2xl ${cardClass} border border-emerald-400/50 p-5 text-center space-y-3`}
            >
              <div className="mx-auto w-14 h-14 rounded-2xl bg-emerald-950/80 border border-emerald-400/55 flex items-center justify-center text-emerald-200">
                <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
              </div>
              <h2 className="font-serif text-lg sm:text-xl font-extrabold text-gold-200">
                ✅ 指認情報已秘密送出，系統已完成核對。
              </h2>
              <p className="text-xs text-[#c5dcd2] leading-relaxed">
                為保護場上情報安全，系統不會顯示你猜中幾位或哪幾位目標的對錯結果。若你成功指證的對象累計被識破滿{' '}
                <span className="font-mono font-bold text-gold-200">{JAIL_THRESHOLD} 次</span>
                ，對方手機將立即觸發坐監封鎖。
              </p>
              {submission?.submittedAtMs ? (
                <div className="text-[11px] font-mono text-[#9dbab0]">
                  送出時間：{new Date(submission.submittedAtMs).toTimeString().slice(0, 8)}
                </div>
              ) : null}
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/15 text-[11px] font-bold text-[#cfe3da]">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>本場唯一一次陣營指認機會已使用，外層按鈕已鎖定</span>
              </div>
            </section>
          ) : (
            <form onSubmit={handlePrepareSubmit} className="space-y-3">
              {isPlayerJailed && (
                <div
                  role="alert"
                  className="rounded-xl bg-crimson-950/90 border border-rose-400/65 px-3.5 py-2.5 text-xs font-bold text-rose-100"
                >
                  🚨 你目前正在坐監封鎖期間，無法送出陣營指認。
                </div>
              )}

              <div className="space-y-2.5">
                {rows.map((row, idx) => {
                  const usedByOthers = new Set(
                    rows
                      .map((r, rIdx) => (rIdx === idx ? '' : r.targetCard))
                      .filter(Boolean),
                  );
                  return (
                    <div
                      key={idx}
                      className={`rounded-2xl ${cardClass} p-3.5 space-y-2.5 text-xs`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-serif text-sm font-extrabold text-gold-200">
                          指認對象 {idx + 1} / {config.requiredCount}
                        </span>
                        <span className="text-[10.5px] text-[#9ebbb0]">不可重複、不可選自己</span>
                      </div>

                      <select
                        aria-label={`指認對象 ${idx + 1}`}
                        disabled={isPlayerJailed || submitBusy}
                        value={row.targetCard}
                        onChange={(e) => handleRowChange(idx, { targetCard: e.target.value })}
                        className={`w-full min-h-[46px] px-3 py-2 rounded-xl ${wellClass} border border-gold-500/40 text-xs font-bold text-white`}
                      >
                        <option value="" className="bg-[#0a1b14] text-white">請選擇參加者編號與姓名…</option>
                        {selectableTargets.map((entry) => {
                          const disabled = usedByOthers.has(entry.cardSerial);
                          return (
                            <option
                              key={entry.cardSerial}
                              value={entry.cardSerial}
                              disabled={disabled}
                              className="bg-[#0a1b14] text-white"
                            >
                              {entry.cardSerial} 號・{entry.playerName}
                              {disabled ? '（已於其他組選取）' : ''}
                            </option>
                          );
                        })}
                      </select>

                      <div className="grid grid-cols-2 gap-2" role="group" aria-label={`猜測第 ${idx + 1} 位陣營`}>
                        <button
                          type="button"
                          disabled={isPlayerJailed || submitBusy}
                          aria-pressed={row.guessedFaction === 'red'}
                          onClick={() => {
                            audioFX.playTick();
                            handleRowChange(idx, { guessedFaction: 'red' });
                          }}
                          className={`min-h-[44px] rounded-xl border text-xs font-extrabold transition-all active:scale-[0.98] ${
                            row.guessedFaction === 'red'
                              ? 'bg-crimson-800 border-rose-300 text-white shadow'
                              : `${wellClass} border-white/15 text-[#cfe3da] hover:border-rose-400/50`
                          }`}
                        >
                          🔴 猜測紅隊
                        </button>
                        <button
                          type="button"
                          disabled={isPlayerJailed || submitBusy}
                          aria-pressed={row.guessedFaction === 'blue'}
                          onClick={() => {
                            audioFX.playTick();
                            handleRowChange(idx, { guessedFaction: 'blue' });
                          }}
                          className={`min-h-[44px] rounded-xl border text-xs font-extrabold transition-all active:scale-[0.98] ${
                            row.guessedFaction === 'blue'
                              ? 'bg-sky-800 border-sky-300 text-white shadow'
                              : `${wellClass} border-white/15 text-[#cfe3da] hover:border-sky-400/50`
                          }`}
                        >
                          🔵 猜測藍隊
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl bg-crimson-900/80 border border-rose-400/55 px-3.5 py-2.5 text-xs font-bold text-rose-100"
                >
                  {formError}
                </div>
              )}

              <button
                type="submit"
                disabled={isPlayerJailed || submitBusy}
                className="w-full min-h-[52px] rounded-2xl pv-btn-brass font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-45"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>送出秘密指認（全場限用 1 次）</span>
              </button>
            </form>
          )}
        </>
      )}

      <BottomSheetModal
        open={confirmSubmitOpen}
        onClose={() => {
          if (!submitBusy) setConfirmSubmitOpen(false);
        }}
        variant="twist"
        emoji="🕵️"
        title="確認送出秘密陣營指認？"
        subtitle="送出後立即鎖定，不可修改亦不會顯示對錯結果"
      >
        <div className="space-y-3 text-xs">
          <div className="rounded-xl bg-black/35 border border-rose-400/35 p-3 space-y-1.5 text-[#e4f2eb]">
            {rows.map((row, idx) => {
              const label =
                roster.find((r) => r.cardSerial === row.targetCard)?.playerName || `村民 ${row.targetCard}`;
              return (
                <div key={idx} className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold">
                    {idx + 1}. {formatPlayerLabel(row.targetCard)}・{label}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-extrabold border ${
                      row.guessedFaction === 'red'
                        ? 'bg-crimson-900/80 border-rose-400/55 text-rose-200'
                        : 'bg-sky-950/80 border-sky-400/55 text-sky-200'
                    }`}
                  >
                    {row.guessedFaction === 'red' ? '🔴 紅隊' : '🔵 藍隊'}
                  </span>
                </div>
              );
            })}
          </div>

          <p className="text-[#c5dcd2] leading-relaxed">
            每位參加者全場僅有 <span className="font-bold text-white">1 次</span> 陣營指認機會。送出後系統會在背景逐一核對這{' '}
            <span className="font-mono font-bold text-gold-200">{config.requiredCount}</span>{' '}
            位目標，但畫面<span className="font-bold text-rose-200">絕對不會透露猜中幾位或哪幾位對錯</span>；被成功指證累計滿{' '}
            <span className="font-mono font-bold text-gold-200">{JAIL_THRESHOLD} 次</span> 的玩家將觸發「坐監封鎖」。確定送出？
          </p>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={submitBusy}
              onClick={() => setConfirmSubmitOpen(false)}
              className="min-h-[46px] rounded-xl pv-btn-ghost font-extrabold text-xs text-[#cfe3da]"
            >
              再檢查一下
            </button>
            <button
              type="button"
              disabled={submitBusy}
              onClick={() => void handleConfirmSubmit()}
              className="min-h-[46px] rounded-xl bg-rose-700 hover:bg-rose-600 border border-rose-300 text-white font-extrabold text-xs disabled:opacity-50"
            >
              {submitBusy ? '秘密核對中…' : '確定送出並鎖定'}
            </button>
          </div>
        </div>
      </BottomSheetModal>
    </div>
  );
};
