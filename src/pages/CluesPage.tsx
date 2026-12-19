import React, { useEffect, useMemo, useRef, useState } from 'react';
import { isValidOfficialCardSerial } from '../data/cards';
import { isLiveSyncConfigured } from '../lib/firebaseConfig';
import type { LiveClockState } from '../lib/gameClock';
import type { LiveConnectionStatus } from '../lib/liveSync';
import {
  DEFAULT_PLOT_CONFIG,
  TEST_TASK_T000_ID,
  isValidCardSerialFormat,
  normalizeCardSerial,
  readLocalCachedClues,
  redeemMissionClueInCloud,
  resolveEffectiveGameRound,
  saveLocalCachedClues,
  savePlayerClueProfileInCloud,
  subscribePlayerClueUnlocks,
  subscribePlotPublicState,
  type PlayerUnlockedClue,
  type PlotConfig,
  type PublicPlotMission,
} from '../lib/personalPlot';
import {
  BLACKBOX_MYSTERY_QUOTE,
  CLUE_CATEGORIES,
  TEST_CLUE_BUCKET_META,
  classifyClueCategory,
  groupUnlockedCluesByCategory,
  type ClueBucketKey,
} from '../lib/clueCategories';
import {
  PLAYER_IDENTITY_EVENT,
  bindPlayerCardInCloud,
  loadPlayerIdentity,
  savePlayerIdentity,
  type PlayerIdentity,
} from '../lib/playerIdentity';
import { OFFICIAL_CARD_RANGE_LABEL, formatPlayerLabel } from '../lib/playerConfig';
import { audioFX } from '../lib/audio';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';
import { SecretScriptsPlayerSection } from '../components/SecretScriptsPlayerSection';
import { EditableText } from '../components/EditableText';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  IdCard,
  KeyRound,
  ScrollText,
  Shield,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';

export interface CluesPageProps {
  twistUnlocked: boolean;
  liveClock: LiveClockState | null;
  liveStatus: LiveConnectionStatus;
  liveSyncError?: string;
  serverTimeOffsetMs: number;
  initialScriptCode?: string;
  isGmMode?: boolean;
  onBack?: () => void;
}

function formatClockHM(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 5);
}

export const CluesPage: React.FC<CluesPageProps> = ({
  twistUnlocked,
  liveClock,
  liveStatus,
  liveSyncError = '',
  serverTimeOffsetMs,
  initialScriptCode,
  isGmMode = false,
  onBack,
}) => {
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);
  const initialIdentity = useMemo(() => loadPlayerIdentity(), []);

  const [clueTab, setClueTab] = useState<'missions' | 'scripts'>(() =>
    initialScriptCode ? 'scripts' : 'missions',
  );
  const [identity, setIdentity] = useState<PlayerIdentity | null>(initialIdentity);
  const [editingIdentity, setEditingIdentity] = useState<boolean>(() => !initialIdentity);
  const [draftSerial, setDraftSerial] = useState<string>(initialIdentity?.cardSerial ?? '');
  const [draftName, setDraftName] = useState<string>(initialIdentity?.playerName ?? '');
  const [identityError, setIdentityError] = useState<string>('');
  const [bindBusy, setBindBusy] = useState<boolean>(false);

  const [config, setConfig] = useState<PlotConfig>({ ...DEFAULT_PLOT_CONFIG });
  const [missions, setMissions] = useState<PublicPlotMission[]>([]);
  const [unlockedClues, setUnlockedClues] = useState<PlayerUnlockedClue[]>(() =>
    initialIdentity ? readLocalCachedClues(initialIdentity.cardSerial) : [],
  );
  const [selectedMissionId, setSelectedMissionId] = useState<string>('');
  const [codeInput, setCodeInput] = useState<string>('');
  const [redeemBusy, setRedeemBusy] = useState<boolean>(false);
  const [redeemFeedback, setRedeemFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [plotSyncError, setPlotSyncError] = useState<string>('');
  const [unlockSyncError, setUnlockSyncError] = useState<string>('');
  const [expandedMissionId, setExpandedMissionId] = useState<string | null>(() =>
    initialIdentity ? readLocalCachedClues(initialIdentity.cardSerial)[0]?.missionId ?? null : null,
  );
  const [selectedCategory, setSelectedCategory] = useState<'ALL' | ClueBucketKey>('ALL');
  const [expandedCategories, setExpandedCategories] = useState<Record<ClueBucketKey, boolean>>(() => ({
    KEY: false,
    BOX: false,
    BLK: true,
    HIS: false,
    ESC: false,
    ID: false,
    WSH: false,
    TEST: true,
  }));

  const groupedClues = useMemo(() => groupUnlockedCluesByCategory(unlockedClues), [unlockedClues]);

  const visibleBuckets = useMemo(() => {
    const base: Array<{ key: ClueBucketKey; title: string; badgePrefix: string }> = [
      ...CLUE_CATEGORIES,
    ];
    if (groupedClues.TEST.length > 0) {
      base.push(TEST_CLUE_BUCKET_META);
    }
    if (selectedCategory === 'ALL') {
      return base;
    }
    return base.filter((b) => b.key === selectedCategory);
  }, [groupedClues.TEST.length, selectedCategory]);

  useEffect(() => {
    if (unlockedClues.length === 0) return;
    setExpandedCategories((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const clue of unlockedClues) {
        const key = classifyClueCategory(clue);
        if (!next[key]) {
          next[key] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [unlockedClues]);

  const serverTimeOffsetRef = useRef<number>(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const serialInputRef = useRef<HTMLInputElement | null>(null);
  const codeInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveRound = useMemo(
    () => resolveEffectiveGameRound(liveClock, twistUnlocked, config.currentRoundOverride),
    [liveClock, twistUnlocked, config.currentRoundOverride],
  );

  useEffect(() => {
    if (initialScriptCode) {
      setClueTab('scripts');
    }
  }, [initialScriptCode]);

  // Keep player identity reactive when updated in T000 or other views
  useEffect(() => {
    const syncIdentity = () => {
      const latest = loadPlayerIdentity();
      setIdentity((prev) => {
        if (!latest && !prev) return prev;
        if (latest && prev && latest.cardSerial === prev.cardSerial && latest.playerName === prev.playerName) {
          return prev;
        }
        return latest;
      });
      if (latest) {
        setDraftSerial(latest.cardSerial);
        setDraftName(latest.playerName);
        setEditingIdentity(false);
      }
    };
    window.addEventListener(PLAYER_IDENTITY_EVENT, syncIdentity);
    window.addEventListener('storage', syncIdentity);
    return () => {
      window.removeEventListener(PLAYER_IDENTITY_EVENT, syncIdentity);
      window.removeEventListener('storage', syncIdentity);
    };
  }, []);

  // Public plot config & active mission list (no clue bodies or codes in this listener)
  useEffect(() => {
    return subscribePlotPublicState({
      onConfig: (cfg) => {
        setPlotSyncError('');
        setConfig(cfg);
      },
      onMissions: (list) => {
        setPlotSyncError('');
        setMissions(list);
      },
      onError: setPlotSyncError,
    });
  }, []);

  // Subscribe only to this player's personal unlocked clue branch
  useEffect(() => {
    if (!identity) {
      setUnlockedClues([]);
      setUnlockSyncError('');
      return;
    }
    const cached = readLocalCachedClues(identity.cardSerial);
    setUnlockedClues(cached);
    setUnlockSyncError('');
    setExpandedMissionId((curr) => curr ?? cached[0]?.missionId ?? null);

    return subscribePlayerClueUnlocks(identity.cardSerial, {
      onClues: (remoteClues) => {
        setUnlockSyncError('');
        setUnlockedClues(remoteClues);
        saveLocalCachedClues(identity.cardSerial, remoteClues);
        if (remoteClues.length > 0) {
          setExpandedMissionId((curr) =>
            curr && remoteClues.some((c) => c.missionId === curr) ? curr : remoteClues[0].missionId,
          );
        }
      },
      onError: (errMsg) => {
        setUnlockSyncError(errMsg);
      },
    });
  }, [identity]);

  const visibleMissions = useMemo(
    () => missions.filter((m) => m.active && m.id !== TEST_TASK_T000_ID && (!m.requiresTwist || twistUnlocked)),
    [missions, twistUnlocked],
  );

  useEffect(() => {
    if (visibleMissions.length === 0) {
      setSelectedMissionId('');
      return;
    }
    if (!visibleMissions.some((m) => m.id === selectedMissionId)) {
      const nextPreferred =
        visibleMissions.find((m) => !unlockedClues.some((c) => c.missionId === m.id)) ??
        visibleMissions[0];
      setSelectedMissionId(nextPreferred.id);
    }
  }, [visibleMissions, selectedMissionId, unlockedClues]);

  const unlockedIdSet = useMemo(
    () => new Set(unlockedClues.map((c) => c.missionId)),
    [unlockedClues],
  );

  const selectedMission = useMemo(
    () => visibleMissions.find((m) => m.id === selectedMissionId) ?? visibleMissions[0] ?? null,
    [visibleMissions, selectedMissionId],
  );

  const handleBindIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bindBusy) return;
    audioFX.unlock();
    const normSerial = normalizeCardSerial(draftSerial);
    const cleanName = draftName.trim().slice(0, 32);

    if (!isValidCardSerialFormat(normSerial) || !isValidOfficialCardSerial(normSerial)) {
      audioFX.playError();
      setIdentityError(`玩家編號格式或名冊核對不正確，請輸入玩家數字編號（${OFFICIAL_CARD_RANGE_LABEL}，例如 5）。`);
      serialInputRef.current?.focus();
      return;
    }
    if (!cleanName) {
      audioFX.playError();
      setIdentityError('請輸入你的姓名或暱稱，以便工作人員對照進度。');
      return;
    }

    const nextIdentity: PlayerIdentity = {
      cardSerial: normSerial,
      playerName: cleanName,
    };

    const nowMs = Date.now() + serverTimeOffsetRef.current;
    setBindBusy(true);
    setIdentityError('');
    try {
      if (syncConfigured) {
        const cloudRes = await savePlayerClueProfileInCloud({
          cardSerial: normSerial,
          playerName: cleanName,
          updatedAtMs: nowMs,
        });
        if (!cloudRes.ok) {
          audioFX.playError();
          setIdentityError(cloudRes.error);
          return;
        }
      } else {
        const bindRes = await bindPlayerCardInCloud({
          cardSerial: normSerial,
          playerName: cleanName,
          nowMs,
        });
        if (!bindRes.ok) {
          audioFX.playError();
          setIdentityError(bindRes.error);
          return;
        }
      }
    } finally {
      setBindBusy(false);
    }

    setIdentityError('');
    setUnlockSyncError('');
    savePlayerIdentity(nextIdentity);
    setIdentity(nextIdentity);
    setDraftSerial(normSerial);
    setDraftName(cleanName);
    setEditingIdentity(false);
    setRedeemFeedback(null);
    audioFX.playTick();
  };

  const handleRedeemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    audioFX.unlock();
    if (!identity || !selectedMission) return;

    if (!codeInput.trim()) {
      audioFX.playError();
      setRedeemFeedback({
        ok: false,
        message: '請先輸入現場取得的任務驗證碼。',
      });
      codeInputRef.current?.focus();
      return;
    }

    setRedeemBusy(true);
    setRedeemFeedback(null);

    const res = await redeemMissionClueInCloud({
      cardSerial: identity.cardSerial,
      playerName: identity.playerName,
      mission: selectedMission,
      verificationCode: codeInput,
      effectiveRound,
      twistUnlocked,
      config,
      existingUnlockedClues: unlockedClues,
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });

    setRedeemBusy(false);

    if (res.ok) {
      if (res.status === 'unlocked') {
        audioFX.playVictory();
        setUnlockedClues((prev) => {
          const filtered = prev.filter((c) => c.missionId !== res.clue.missionId);
          const next = [res.clue, ...filtered].sort(
            (a, b) => b.unlockedAtMs - a.unlockedAtMs || a.missionId.localeCompare(b.missionId),
          );
          saveLocalCachedClues(identity.cardSerial, next);
          return next;
        });
      } else {
        audioFX.playTick();
      }
      const unlockedBucket = classifyClueCategory(res.clue);
      setExpandedCategories((prev) =>
        prev[unlockedBucket] ? prev : { ...prev, [unlockedBucket]: true },
      );
      setSelectedCategory((prev) =>
        prev === 'ALL' || prev === unlockedBucket ? prev : 'ALL',
      );
      setExpandedMissionId(res.clue.missionId);
      setCodeInput('');
      setRedeemFeedback({ ok: true, message: res.message });
    } else {
      audioFX.playError();
      setRedeemFeedback({ ok: false, message: res.message });
    }
  };

  const cardSurfaceClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellSurfaceClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';
  const subTextClass = twistUnlocked ? 'text-[#d5c3d1]' : 'text-[#b8d1c6]';

  return (
    <div className="relative z-10 max-w-lg mx-auto px-4 pt-5 pb-10 space-y-4">
      {isGmMode && onBack && (
        <div className="rounded-xl bg-navy-900/90 border border-gold-400/50 px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <span className="flex items-center gap-1.5 font-extrabold text-gold-200">
            <Shield className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            <span>GM 身分保留中</span>
          </span>
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              onBack();
            }}
            className="min-h-[38px] px-3 py-1 rounded-lg pv-btn-brass text-xs font-extrabold flex items-center gap-1 shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>返回 GM 控場台</span>
          </button>
        </div>
      )}

      {/* Hero Header */}
      <header className={`rounded-2xl ${cardSurfaceClass} pv-hero-plaque p-4 sm:p-5 text-center space-y-2.5`}>
        <div
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-extrabold tracking-wider ${
            twistUnlocked
              ? 'bg-crimson-900/75 border-rose-400/50 text-rose-100'
              : 'bg-pine-900/80 border-gold-400/45 text-gold-200'
          }`}
        >
          <ScrollText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>個人劇情檔案・專屬線索紀錄</span>
        </div>

        <EditableText
          as="h1"
          copyKey="page__clues__title"
          fallback="📖 我的個人線索簿"
          className="font-serif text-2xl font-extrabold text-gold-200 tracking-wide"
        />

        <ChristmasGarlandDivider />

        <p className={`text-xs leading-relaxed ${subTextClass}`}>
          <EditableText
            copyKey="page__clues__intro"
            fallback="完成現場指定任務並取得驗證碼後，在此核對身分與輸入驗證碼即可收藏你的專屬線索卡片。"
          />
        </p>

        <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5 text-[11px] font-bold">
          <span className={`px-2.5 py-1 rounded-full ${wellSurfaceClass} text-gold-200 font-mono tabular-nums`}>
            目前進度：第 {effectiveRound} 回合
          </span>
          <span
            className={`px-2.5 py-1 rounded-full border ${
              !syncConfigured
                ? 'bg-black/35 border-white/20 text-[#b4cec2]'
                : liveStatus === 'connected'
                ? 'bg-emerald-950/80 border-emerald-400/50 text-emerald-200'
                : 'bg-amber-950/75 border-amber-400/45 text-amber-200'
            }`}
          >
            {!syncConfigured
              ? '離線模式'
              : liveStatus === 'connected'
              ? '☁️ 雲端已連線'
              : liveStatus === 'offline'
              ? '☁️ 已離線'
              : '☁️ 連線中'}
          </span>
          {config.finalClueOpen && (
            <span className="px-2.5 py-1 rounded-full bg-gold-400/20 border border-gold-300/60 text-gold-200">
              🗝️ 最終兌換已開放
            </span>
          )}
        </div>
      </header>

      {(liveSyncError || plotSyncError) && (
        <div
          role="alert"
          className="rounded-xl bg-amber-950/85 border border-amber-400/55 px-3 py-2 text-xs font-bold text-amber-100 text-center"
        >
          ⚠️ {liveSyncError || plotSyncError}
        </div>
      )}

      {/* Section 1: Player Identity Binding */}
      <section aria-labelledby="clue-identity-heading" className={`rounded-2xl ${cardSurfaceClass} p-4 space-y-3`}>
        <div className="flex items-center justify-between gap-2">
          <h2
            id="clue-identity-heading"
            className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5"
          >
            <IdCard className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            <span>玩家身分核對</span>
          </h2>
          {identity && !editingIdentity && (
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setDraftSerial(identity.cardSerial);
                setDraftName(identity.playerName);
                setIdentityError('');
                setEditingIdentity(true);
              }}
              className="min-h-[44px] px-3 py-1.5 rounded-xl pv-btn-ghost text-xs font-extrabold text-gold-200 shrink-0"
            >
              更改身分
            </button>
          )}
        </div>

        {identity && !editingIdentity ? (
          <div className={`rounded-xl ${wellSurfaceClass} px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs`}>
            <div className="min-w-0 flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-lg bg-gold-400/20 border border-gold-400/50 font-mono font-extrabold text-gold-200 shrink-0">
                {formatPlayerLabel(identity.cardSerial)}
              </span>
              <span className="font-extrabold text-[#f5f3ea] truncate">{identity.playerName}</span>
            </div>
            <span className="text-[11px] font-bold text-emerald-300 shrink-0 whitespace-nowrap">
              ✓ 已綁定
            </span>
          </div>
        ) : (
          <form onSubmit={(e) => void handleBindIdentity(e)} className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="clue-card-serial" className="block text-xs font-extrabold text-gold-200">
                玩家數字編號（{OFFICIAL_CARD_RANGE_LABEL}） <span aria-hidden="true" className="text-rose-300">*</span>
              </label>
              <input
                ref={serialInputRef}
                id="clue-card-serial"
                name="cardSerial"
                type="text"
                inputMode="numeric"
                required
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                aria-invalid={identityError ? 'true' : undefined}
                aria-describedby="clue-card-help"
                value={draftSerial}
                onChange={(e) => {
                  setDraftSerial(e.target.value);
                  if (identityError) setIdentityError('');
                }}
                placeholder="輸入數字編號（1–40，例如 5）"
                className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl ${wellSurfaceClass} border font-mono text-base sm:text-sm font-bold text-[#f5f3ea] placeholder:font-sans placeholder:font-normal placeholder:text-[#7c9b8d] focus:outline-none focus:border-gold-300`}
              />
              <span id="clue-card-help" className={`block text-[11px] ${subTextClass}`}>
                請輸入你的玩家數字編號（{OFFICIAL_CARD_RANGE_LABEL}）。換手機或清快取？輸入原本的「數字編號＋相同名字」即可無縫找回帳號。
              </span>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="clue-player-name" className="block text-xs font-extrabold text-gold-200">
                玩家姓名／暱稱 <span aria-hidden="true" className="text-rose-300">*</span>
              </label>
              <input
                id="clue-player-name"
                name="playerName"
                type="text"
                required
                autoComplete="name"
                enterKeyHint="done"
                maxLength={32}
                value={draftName}
                onChange={(e) => {
                  setDraftName(e.target.value);
                  if (identityError) setIdentityError('');
                }}
                placeholder="輸入你的名字或組內稱呼"
                className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl ${wellSurfaceClass} border text-base sm:text-sm font-bold text-[#f5f3ea] placeholder:font-normal placeholder:text-[#7c9b8d] focus:outline-none focus:border-gold-300`}
              />
            </div>

            {identityError && (
              <div
                role="alert"
                className="rounded-xl bg-crimson-900/80 border border-rose-400/55 px-3 py-2 text-xs font-bold text-rose-100 leading-relaxed"
              >
                {identityError}
              </div>
            )}

            <div className="flex gap-2">
              {identity && (
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setIdentityError('');
                    setEditingIdentity(false);
                  }}
                  className="min-h-[48px] px-4 py-2.5 rounded-xl pv-btn-ghost text-xs font-extrabold shrink-0"
                >
                  取消
                </button>
              )}
              <button
                type="submit"
                disabled={bindBusy}
                className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl pv-btn-brass text-sm font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-55"
              >
                <IdCard className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{bindBusy ? '綁定驗證中…' : '確認綁定身份'}</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Sub-tab Switcher: Task Missions vs Tool-H Private Scripts */}
      <div
        role="tablist"
        aria-label="線索簿模式切換"
        className={`grid grid-cols-2 gap-1.5 p-1 rounded-2xl ${wellSurfaceClass}`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={clueTab === 'missions'}
          onClick={() => {
            audioFX.playTick();
            setClueTab('missions');
          }}
          className={`min-h-[44px] py-2 px-2 rounded-xl text-xs font-extrabold border whitespace-nowrap transition-colors ${
            clueTab === 'missions'
              ? 'pv-btn-brass'
              : `bg-transparent border-transparent ${subTextClass} hover:text-white`
          }`}
        >
          📖 任務線索 ({unlockedClues.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={clueTab === 'scripts'}
          onClick={() => {
            audioFX.playTick();
            setClueTab('scripts');
          }}
          className={`min-h-[44px] py-2 px-2 rounded-xl text-xs font-extrabold border whitespace-nowrap transition-colors ${
            clueTab === 'scripts'
              ? 'pv-btn-brass'
              : `bg-transparent border-transparent ${subTextClass} hover:text-white`
          }`}
        >
          🔐 私有劇本
        </button>
      </div>

      {clueTab === 'scripts' ? (
        <SecretScriptsPlayerSection
          identity={identity}
          initialScriptCode={initialScriptCode}
          twistUnlocked={twistUnlocked}
          serverTimeOffsetMs={serverTimeOffsetMs}
        />
      ) : (
        <>
          {/* Section 2: Task Selection & Code Verification */}
          <section aria-labelledby="clue-redeem-heading" className={`rounded-2xl ${cardSurfaceClass} p-4 space-y-3`}>
        <h2
          id="clue-redeem-heading"
          className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5"
        >
          <KeyRound className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
          <span>輸入任務驗證碼</span>
        </h2>

        {!identity ? (
          <div className={`rounded-xl ${wellSurfaceClass} p-4 text-center text-xs ${subTextClass} leading-relaxed`}>
            請先完成上方「玩家身分核對」，即可選擇現場任務並輸入驗證碼領取線索卡片。
          </div>
        ) : visibleMissions.length === 0 ? (
          <div className={`rounded-xl ${wellSurfaceClass} p-4 text-center text-xs ${subTextClass} leading-relaxed`}>
            {syncConfigured
              ? '目前尚未公佈現場個人劇情任務，請留意工作人員指示或廣播通知。'
              : '尚未連接雲端資料庫，暫時無法讀取線上任務清單。'}
          </div>
        ) : (
          <form onSubmit={(e) => void handleRedeemSubmit(e)} className="space-y-3.5">
            <div className="space-y-1.5">
              <label htmlFor="clue-mission-select" className="block text-xs font-extrabold text-gold-200">
                ① 選擇現場任務
              </label>
              <select
                id="clue-mission-select"
                name="missionId"
                value={selectedMission?.id ?? ''}
                onChange={(e) => {
                  audioFX.playTick();
                  setSelectedMissionId(e.target.value);
                  setRedeemFeedback(null);
                }}
                className={`w-full min-h-[48px] px-3 py-2.5 rounded-xl ${wellSurfaceClass} border border-gold-500/40 text-base sm:text-xs font-bold text-[#f5f3ea] focus:outline-none focus:border-gold-300`}
              >
                {visibleMissions.map((m) => {
                  const isDone = unlockedIdSet.has(m.id);
                  const isPendingOpen =
                    effectiveRound < m.minRound || (m.requiresFinalOpen && !config.finalClueOpen);
                  const suffix = isDone ? '（已解鎖 ✓）' : isPendingOpen ? '（尚未開放）' : '';
                  return (
                    <option key={m.id} value={m.id}>
                      [第 {m.minRound} 回合] {m.title}
                      {suffix}
                    </option>
                  );
                })}
              </select>
            </div>

            {selectedMission && (
              <div className={`rounded-xl ${wellSurfaceClass} p-3 space-y-2 text-xs`}>
                {selectedMission.subtitle && (
                  <p className={`${subTextClass} leading-relaxed`}>{selectedMission.subtitle}</p>
                )}
                <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                  <span
                    className={`px-2 py-0.5 rounded-md border ${
                      effectiveRound >= selectedMission.minRound
                        ? 'bg-emerald-950/80 border-emerald-400/50 text-emerald-200'
                        : 'bg-amber-950/75 border-amber-400/45 text-amber-200'
                    }`}
                  >
                    第 {selectedMission.minRound} 回合起開放
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-black/35 border border-white/15 text-[#dceae3]">
                    {selectedMission.targetScope === 'all'
                      ? '全體村民適用'
                      : selectedMission.targetScope === 'cards'
                      ? '指定身分資格核對'
                      : '陣營專屬資格核對'}
                  </span>
                  {selectedMission.requiresFinalOpen && (
                    <span
                      className={`px-2 py-0.5 rounded-md border ${
                        config.finalClueOpen
                          ? 'bg-emerald-950/80 border-emerald-400/50 text-emerald-200'
                          : 'bg-crimson-900/75 border-rose-400/45 text-rose-200'
                      }`}
                    >
                      {config.finalClueOpen ? '🔓 最終兌換已開放' : '🔒 待工作人員開放'}
                    </span>
                  )}
                  {unlockedIdSet.has(selectedMission.id) && (
                    <span className="px-2 py-0.5 rounded-md bg-gold-400/20 border border-gold-300/60 text-gold-200">
                      ✅ 你已收藏此線索
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="clue-code-input" className="block text-xs font-extrabold text-gold-200">
                ② 輸入任務驗證碼
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  ref={codeInputRef}
                  id="clue-code-input"
                  name="verificationCode"
                  type="text"
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  enterKeyHint="done"
                  value={codeInput}
                  onChange={(e) => {
                    setCodeInput(e.target.value);
                    if (redeemFeedback) setRedeemFeedback(null);
                  }}
                  placeholder="輸入現場取得之驗證碼（不分大小寫）"
                  className={`flex-1 min-w-0 min-h-[48px] px-3.5 py-2.5 rounded-xl ${wellSurfaceClass} border border-gold-500/40 font-mono text-base sm:text-sm font-bold text-[#f5f3ea] placeholder:font-sans placeholder:font-normal placeholder:text-[#7c9b8d] focus:outline-none focus:border-gold-300`}
                />
                {codeInput.length > 0 && (
                  <button
                    type="button"
                    aria-label="清除驗證碼"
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

            {redeemFeedback && (
              <div
                role={redeemFeedback.ok ? 'status' : 'alert'}
                className={`rounded-xl px-3.5 py-2.5 text-xs font-bold leading-relaxed border pv-pop-in ${
                  redeemFeedback.ok
                    ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-100'
                    : 'bg-crimson-900/80 border-rose-400/55 text-rose-100'
                }`}
              >
                {redeemFeedback.message}
              </div>
            )}

            <button
              type="submit"
              disabled={redeemBusy}
              className="w-full min-h-[50px] px-4 py-3 rounded-xl pv-btn-brass text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-55"
            >
              <Unlock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{redeemBusy ? '核對驗證碼與資格中…' : '提交驗證碼解鎖線索'}</span>
            </button>
          </form>
        )}
      </section>

      {/* Section 3: Known Clues Vault (7-Category Partitioned View, Zero-Spoiler) */}
      <section aria-labelledby="clue-vault-heading" className={`rounded-2xl ${cardSurfaceClass} p-4 space-y-3`}>
        <div className="flex items-center justify-between gap-2">
          <h2
            id="clue-vault-heading"
            className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5"
          >
            <Sparkles className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            <span>已知線索</span>
          </h2>
          <span
            className={`px-2.5 py-0.5 rounded-full ${wellSurfaceClass} font-mono tabular-nums text-[11px] font-extrabold text-gold-200 whitespace-nowrap`}
          >
            已解鎖 {unlockedClues.length} 條
          </span>
        </div>

        {unlockSyncError && (
          <div
            role="alert"
            className="rounded-xl bg-amber-950/80 border border-amber-400/50 px-3 py-2 text-[11px] font-bold text-amber-100 leading-relaxed"
          >
            ⚠️ {unlockSyncError}
          </div>
        )}

        {!identity ? (
          <div className={`rounded-xl ${wellSurfaceClass} p-4 text-center text-xs ${subTextClass} leading-relaxed`}>
            綁定村民證編號後，此處只會顯示你本人已成功解鎖並記錄的專屬線索卡片。
          </div>
        ) : (
          <div className="space-y-3">
            {/* 7-Category Filter Tabs */}
            <div
              role="tablist"
              aria-label="線索分類篩選"
              className="flex flex-wrap gap-1.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === 'ALL'}
                onClick={() => {
                  audioFX.playTick();
                  setSelectedCategory('ALL');
                }}
                className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border whitespace-nowrap transition-colors ${
                  selectedCategory === 'ALL'
                    ? 'pv-btn-brass'
                    : `${wellSurfaceClass} border-gold-500/30 text-[#cfe3da] hover:text-white`
                }`}
              >
                全部分類（{unlockedClues.length}）
              </button>

              {CLUE_CATEGORIES.map((cat) => {
                const count = groupedClues[cat.key].length;
                const isSelected = selectedCategory === cat.key;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-label={`${cat.title} — 已獲得 ${count} 條`}
                    onClick={() => {
                      audioFX.playTick();
                      setSelectedCategory(cat.key);
                      setExpandedCategories((prev) => ({ ...prev, [cat.key]: true }));
                    }}
                    className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border whitespace-nowrap transition-colors inline-flex items-center gap-1 ${
                      isSelected
                        ? 'pv-btn-brass'
                        : `${wellSurfaceClass} border-gold-500/30 text-[#cfe3da] hover:text-white`
                    }`}
                  >
                    <span>{cat.shortLabel}</span>
                    <span className="font-mono tabular-nums opacity-85">({count})</span>
                  </button>
                );
              })}

              {groupedClues.TEST.length > 0 && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === 'TEST'}
                  aria-label={`${TEST_CLUE_BUCKET_META.title} — 已獲得 ${groupedClues.TEST.length} 條`}
                  onClick={() => {
                    audioFX.playTick();
                    setSelectedCategory('TEST');
                    setExpandedCategories((prev) => ({ ...prev, TEST: true }));
                  }}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border whitespace-nowrap transition-colors inline-flex items-center gap-1 ${
                    selectedCategory === 'TEST'
                      ? 'pv-btn-brass'
                      : `${wellSurfaceClass} border-gold-500/30 text-[#cfe3da] hover:text-white`
                  }`}
                >
                  <span>🧪 測試線索</span>
                  <span className="font-mono tabular-nums opacity-85">
                    ({groupedClues.TEST.length})
                  </span>
                </button>
              )}
            </div>

            {/* Partitioned Category Accordions */}
            <div className="space-y-2.5">
              {visibleBuckets.map((bucket) => {
                const catClues = groupedClues[bucket.key];
                const isCatExpanded =
                  selectedCategory !== 'ALL' || Boolean(expandedCategories[bucket.key]);

                return (
                  <div
                    key={bucket.key}
                    className={`rounded-2xl ${wellSurfaceClass} border border-gold-400/40 overflow-hidden`}
                  >
                    <button
                      type="button"
                      aria-expanded={isCatExpanded}
                      onClick={() => {
                        audioFX.playTick();
                        if (selectedCategory !== 'ALL') return;
                        setExpandedCategories((prev) => ({
                          ...prev,
                          [bucket.key]: !prev[bucket.key],
                        }));
                      }}
                      className="w-full min-h-[50px] px-3.5 py-2.5 text-left flex items-center justify-between gap-2 bg-black/20"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-gold-400/15 border border-gold-400/45 font-mono text-[10px] font-extrabold text-gold-200 shrink-0">
                          {bucket.badgePrefix}
                        </span>
                        <span className="font-serif text-sm font-extrabold text-gold-100 leading-snug truncate">
                          {bucket.title} — 已獲得 {catClues.length} 條
                        </span>
                      </div>
                      {isCatExpanded ? (
                        <ChevronUp className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-gold-300/80 shrink-0" aria-hidden="true" />
                      )}
                    </button>

                    {isCatExpanded && (
                      <div className="px-3 pb-3 pt-2.5 border-t border-gold-500/20 space-y-2.5">
                        {bucket.key === 'BLK' && (
                          <blockquote className="rounded-xl bg-gradient-to-br from-gold-400/15 via-black/45 to-amber-500/10 border border-gold-300/45 shadow-[0_0_18px_rgba(245,208,110,0.14)] px-3.5 py-3 text-xs italic leading-relaxed text-gold-100/95 tracking-wide">
                            {BLACKBOX_MYSTERY_QUOTE}
                          </blockquote>
                        )}

                        {catClues.length === 0 ? (
                          <div className={`rounded-xl bg-black/25 border border-white/10 px-3 py-3.5 text-center text-xs ${subTextClass}`}>
                            尚未獲得此類線索
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {catClues.map((clue) => {
                              const isExpanded = expandedMissionId === clue.missionId;
                              return (
                                <article
                                  key={clue.missionId}
                                  className="rounded-xl bg-black/30 border border-gold-400/35 overflow-hidden"
                                >
                                  <button
                                    type="button"
                                    aria-expanded={isExpanded}
                                    onClick={() => {
                                      audioFX.playTick();
                                      setExpandedMissionId((curr) =>
                                        curr === clue.missionId ? null : clue.missionId,
                                      );
                                    }}
                                    className="w-full min-h-[54px] p-3 text-left flex items-center justify-between gap-2.5"
                                  >
                                    <div className="min-w-0 flex-1 space-y-1">
                                      <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-extrabold">
                                        {clue.clueTag && (
                                          <span className="px-2 py-0.5 rounded bg-gold-400/20 border border-gold-400/50 text-gold-200">
                                            {clue.clueTag}
                                          </span>
                                        )}
                                        <span className="px-2 py-0.5 rounded bg-black/35 border border-white/15 text-[#dceae3] font-mono tabular-nums">
                                          第 {clue.unlockedRound} 回合
                                        </span>
                                        <span className="text-[#9bb8ab] font-mono tabular-nums">
                                          {formatClockHM(clue.unlockedAtMs)} 解鎖
                                        </span>
                                      </div>
                                      <div className="font-serif text-sm font-extrabold text-gold-100 leading-snug">
                                        {clue.clueTitle}
                                      </div>
                                      {clue.missionTitle && (
                                        <div className={`text-[11px] truncate ${subTextClass}`}>
                                          來源：{clue.missionTitle}
                                        </div>
                                      )}
                                    </div>
                                    {isExpanded ? (
                                      <ChevronUp className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                                    ) : (
                                      <ChevronDown className="w-4 h-4 text-gold-300/80 shrink-0" aria-hidden="true" />
                                    )}
                                  </button>

                                  {isExpanded && (
                                    <div className="px-3 pb-3 pt-2 border-t border-white/10 pv-pop-in">
                                      <div className="rounded-xl bg-black/35 border border-white/10 p-3 text-xs text-[#f5f3ea] leading-relaxed whitespace-pre-wrap break-words select-text">
                                        {clue.clueBody}
                                      </div>
                                    </div>
                                  )}
                                </article>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
        </>
      )}
    </div>
  );
};
