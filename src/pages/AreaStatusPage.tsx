import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Clock, Shield } from 'lucide-react';
import {
  fetchPublicAreaControlOnce,
  formatClockHHMM,
  formatCountdownMinSecZh,
  getNextTenMinuteBoundaryMs,
  getTenMinuteSlotIndex,
  type CheckpointId,
  type PublicAreaControlState,
} from '../lib/areaControlSync';
import { isLiveSyncConfigured } from '../lib/firebaseConfig';
import type { LiveConnectionStatus } from '../lib/liveSync';
import {
  CHECKPOINT_MAX_BARRIER,
  clampBarrier,
  getBarrierProgressPercent,
  type CheckpointState,
} from '../lib/scoring';
import { audioFX } from '../lib/audio';
import { useSiteCopy } from '../context/SiteCopyContext';
import { resolveCheckpoints } from '../lib/siteCopy';
import { EditableText } from '../components/EditableText';

const GM_CP_STORAGE = 'polar_gm_checkpoints_v1';
const GM_AREA_DECREE_STORAGE = 'polar_gm_area_decree_v1';
const GM_AREA_DECREE_TARGET_STORAGE = 'polar_gm_area_decree_target_v1';

export interface AreaStatusPageProps {
  twistUnlocked: boolean;
  liveStatus?: LiveConnectionStatus;
  liveSyncError?: string;
  serverTimeOffsetMs?: number;
  isGmMode?: boolean;
  onBack: () => void;
}

function readLocalFallbackPublicArea(): PublicAreaControlState {
  const barriers: Record<CheckpointId, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let decreeFlipId: number | null = null;
  let decreeTargetTeam: 'blue' | 'red' = 'blue';
  try {
    const rawCp = localStorage.getItem(GM_CP_STORAGE);
    if (rawCp) {
      const parsed = JSON.parse(rawCp) as CheckpointState[];
      if (Array.isArray(parsed)) {
        for (const cp of parsed) {
          const id = cp.id as CheckpointId;
          if (id >= 1 && id <= 5) {
            barriers[id] = clampBarrier(cp.barrier);
          }
        }
      }
    }
    const rawDecree = localStorage.getItem(GM_AREA_DECREE_STORAGE);
    if (rawDecree) {
      const n = Number(rawDecree);
      if (n >= 1 && n <= 5) decreeFlipId = n;
    }
    const rawTarget = localStorage.getItem(GM_AREA_DECREE_TARGET_STORAGE);
    if (rawTarget === 'red' || rawTarget === 'blue') {
      decreeTargetTeam = rawTarget;
    }
  } catch {
    // ignore storage fallback errors
  }
  return {
    barriers,
    decreeFlipId,
    decreeTargetTeam,
    updatedAtMs: 0,
  };
}

export const AreaStatusPage: React.FC<AreaStatusPageProps> = ({
  twistUnlocked,
  liveStatus = 'unconfigured',
  liveSyncError = '',
  serverTimeOffsetMs = 0,
  isGmMode = false,
  onBack,
}) => {
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);
  const { publicState } = useSiteCopy();

  const serverTimeOffsetRef = useRef<number>(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const lastSlotRef = useRef<number>(
    getTenMinuteSlotIndex(Date.now() + serverTimeOffsetMs),
  );

  const [cloudPublic, setCloudPublic] = useState<PublicAreaControlState | null>(() =>
    syncConfigured ? null : readLocalFallbackPublicArea(),
  );
  const [syncError, setSyncError] = useState<string>('');
  const [tickNowMs, setTickNowMs] = useState<number>(() => Date.now() + serverTimeOffsetMs);
  const [lastFetchedAtMs, setLastFetchedAtMs] = useState<number>(
    () => Date.now() + serverTimeOffsetMs,
  );
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const refreshSnapshot = useCallback(async () => {
    const fetchNow = Date.now() + serverTimeOffsetRef.current;
    if (!syncConfigured) {
      setCloudPublic(readLocalFallbackPublicArea());
      setLastFetchedAtMs(fetchNow);
      return;
    }
    setIsRefreshing(true);
    const res = await fetchPublicAreaControlOnce();
    setIsRefreshing(false);
    const doneNow = Date.now() + serverTimeOffsetRef.current;
    setLastFetchedAtMs(doneNow);
    if (!res.ok) {
      if (res.permissionDenied && !isGmMode) {
        setSyncError('據點現況將於第三回合反轉正式解封後開放查看（若總控尚未開啟全場反轉，請稍候再試）。');
      } else {
        setSyncError(res.error);
      }
      return;
    }
    setSyncError('');
    setCloudPublic(res.state);
  }, [syncConfigured, isGmMode]);

  useEffect(() => {
    if (!twistUnlocked && !isGmMode) return;
    const initNow = Date.now() + serverTimeOffsetRef.current;
    lastSlotRef.current = getTenMinuteSlotIndex(initNow);
    void refreshSnapshot();
  }, [refreshSnapshot, twistUnlocked, isGmMode]);

  useEffect(() => {
    if (!twistUnlocked && !isGmMode) return;
    const checkBoundary = () => {
      const now = Date.now() + serverTimeOffsetRef.current;
      setTickNowMs(now);
      const currentSlot = getTenMinuteSlotIndex(now);
      if (currentSlot > lastSlotRef.current) {
        lastSlotRef.current = currentSlot;
        void refreshSnapshot();
      }
    };
    checkBoundary();
    const timer = window.setInterval(checkBoundary, 1000);
    return () => window.clearInterval(timer);
  }, [serverTimeOffsetMs, refreshSnapshot, twistUnlocked, isGmMode]);

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';

  const checkpoints = useMemo(
    () =>
      resolveCheckpoints(publicState).map((cp) => {
        const id = cp.id as CheckpointId;
        const barrier = cloudPublic ? clampBarrier(cloudPublic.barriers[id] ?? cp.barrier) : cp.barrier;
        return { ...cp, barrier };
      }),
    [cloudPublic, publicState],
  );

  const decreeFlipId = cloudPublic?.decreeFlipId ?? null;
  const decreeTargetTeam = cloudPublic?.decreeTargetTeam ?? 'blue';
  const displayedError = syncError || liveSyncError;
  const nextBoundaryMs = getNextTenMinuteBoundaryMs(tickNowMs);
  const nextRefreshRemainingMs = Math.max(0, nextBoundaryMs - tickNowMs);

  if (!twistUnlocked && !isGmMode) {
    return null;
  }

  return (
    <div className="max-w-lg mx-auto px-3.5 pt-4 pb-8 space-y-3.5">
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
          copyKey="page__area__title"
          fallback="據點現況"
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
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full ${
              !syncConfigured
                ? 'bg-[#84a697]'
                : liveStatus === 'connected'
                ? 'bg-emerald-400'
                : 'bg-amber-400'
            }`}
          />
          <span>
            {!syncConfigured
              ? '每 10 分鐘更新'
              : liveStatus === 'connected'
              ? '每 10 分鐘同步'
              : liveStatus === 'offline'
              ? '已離線'
              : '連線中'}
          </span>
        </span>
      </header>

      {/* Anti-confusion 10-minute refresh notice banner */}
      <section
        aria-label="據點分數更新排程"
        className={`rounded-2xl ${cardClass} p-3.5 space-y-1.5 text-xs`}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 font-extrabold text-gold-200">
            <Clock className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            <span className="font-mono tabular-nums">
              上次更新時間：{formatClockHHMM(lastFetchedAtMs)}
            </span>
          </div>
          <span className="px-2.5 py-0.5 rounded-full pv-well border border-gold-400/40 font-mono tabular-nums text-[11px] font-bold text-emerald-200 shrink-0">
            {isRefreshing
              ? '同步最新數據中…'
              : `距離下次更新還有 ${formatCountdownMinSecZh(nextRefreshRemainingMs)}`}
          </span>
        </div>
        <p className="text-[11px] leading-relaxed text-[#b7cfc4]">
          據點戰況每 10 分鐘整點（00、10、20、30、40、50 分）自動向伺服器更新最新分數，期間畫面維持靜止屬正常設計。
        </p>
      </section>

      {displayedError && (
        <div
          role="alert"
          className="rounded-xl bg-crimson-900/80 border border-rose-400/50 px-3 py-2 text-xs font-bold text-rose-100 text-center"
        >
          {displayedError}
        </div>
      )}

      {/* Strictly 4 items per checkpoint: 1. 據點名稱 2. 據點地點 3. 據點分數 Bar 4. 右上角概況 */}
      <section aria-label="據點現況" className="space-y-3">
        {checkpoints.map((cp) => {
          const pct = getBarrierProgressPercent(cp.barrier);
          const flipped = decreeFlipId === cp.id;
          const effectiveOwner: 'blue' | 'red' | 'neutral' = flipped
            ? cp.barrier < 0
              ? 'blue'
              : cp.barrier > 0
              ? 'red'
              : decreeTargetTeam
            : cp.barrier > 0
            ? 'blue'
            : cp.barrier < 0
            ? 'red'
            : 'neutral';

          const statusBadgeClass =
            effectiveOwner === 'blue'
              ? 'bg-navy-900/95 border-sky-400/70 text-sky-200'
              : effectiveOwner === 'red'
              ? 'bg-crimson-900/95 border-rose-400/70 text-rose-200'
              : `${wellClass} border-gold-500/30 text-[#b4cec2]`;

          const statusText =
            cp.barrier > 0
              ? `+${cp.barrier} 藍領先`
              : cp.barrier < 0
              ? `${cp.barrier} 紅領先`
              : '0 中立';

          return (
            <div key={cp.id} className={`rounded-2xl ${cardClass} p-3.5 space-y-3 text-xs`}>
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0 space-y-0.5">
                  {/* 1. 據點名稱 */}
                  <h2 className="font-serif font-extrabold text-[15px] text-gold-200 truncate">
                    {cp.name}
                  </h2>
                  {/* 2. 據點地點 */}
                  <p className="text-[11px] text-[#b4cec2] leading-snug">{cp.location}</p>
                </div>

                {/* 4. 右上角概況 */}
                <span
                  className={`min-h-[36px] px-2.5 py-1 rounded-xl font-mono tabular-nums font-extrabold text-xs border flex items-center justify-center shrink-0 whitespace-nowrap ${statusBadgeClass}`}
                >
                  {flipped ? `${cp.barrier > 0 ? `+${cp.barrier}` : cp.barrier}（手令改歸${effectiveOwner === 'blue' ? '藍' : '紅'}）` : statusText}
                </span>
              </div>

              {/* 3. 據點分數 Bar */}
              <div className="space-y-1.5">
                <div className={`rounded-full ${wellClass} p-[3px]`}>
                  <div className="relative h-4 w-full rounded-full overflow-hidden bg-gradient-to-r from-rose-700 via-pine-700 to-sky-600">
                    <div
                      aria-hidden="true"
                      className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[2px] bg-white/45"
                    />
                    <div
                      style={{ left: `clamp(0px, calc(${pct}% - 8px), calc(100% - 16px))` }}
                      className="absolute top-0 w-4 h-4 rounded-full bg-gold-200 ring-2 ring-pine-950/85 shadow transition-[left] duration-150"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#9bb8ab] px-0.5">
                  <span className="text-rose-300/90">−{CHECKPOINT_MAX_BARRIER}</span>
                  <span>0 中立</span>
                  <span className="text-sky-300/90">+{CHECKPOINT_MAX_BARRIER}</span>
                </div>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
};
