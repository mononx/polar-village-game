import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, CheckCircle2, Clock, Sparkles } from 'lucide-react';
import { audioFX } from '../lib/audio';
import {
  settleItemEffectEventInCloud,
  type ItemEffectEventRecord,
} from '../lib/itemSystem';
import { BottomSheetModal } from './ui/BottomSheetModal';

export interface ItemEffectInboxModalProps {
  events: ItemEffectEventRecord[];
  playerCardSerial: string;
  serverTimeOffsetMs?: number;
  twistUnlocked?: boolean;
}

function formatClockHMS(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return '--:--:--';
  return new Date(ms).toTimeString().slice(0, 8);
}

export const ItemEffectInboxModal: React.FC<ItemEffectInboxModalProps> = ({
  events,
  playerCardSerial,
  serverTimeOffsetMs = 0,
  twistUnlocked = false,
}) => {
  const pendingEvents = useMemo(
    () => events.filter((ev) => ev.status === 'pending'),
    [events],
  );

  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [activeEventId, setActiveEventId] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [settleError, setSettleError] = useState<string>('');
  const [clockMs, setClockMs] = useState<number>(() => Date.now() + serverTimeOffsetMs);

  const seenIdsRef = useRef<Set<string>>(new Set());
  const settleLockRef = useRef<boolean>(false);
  const serverTimeOffsetRef = useRef<number>(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  useEffect(() => {
    seenIdsRef.current.clear();
    setModalOpen(false);
    setActiveEventId('');
    setSettleError('');
  }, [playerCardSerial]);

  useEffect(() => {
    setClockMs(Date.now() + serverTimeOffsetMs);
  }, [serverTimeOffsetMs]);

  useEffect(() => {
    if (!modalOpen) return;
    const id = window.setInterval(() => {
      setClockMs(Date.now() + serverTimeOffsetRef.current);
    }, 1000);
    return () => window.clearInterval(id);
  }, [modalOpen]);

  useEffect(() => {
    if (pendingEvents.length === 0) {
      setModalOpen(false);
      setActiveEventId('');
      setSettleError('');
      return;
    }

    let firstNewId = '';
    for (const ev of pendingEvents) {
      if (!seenIdsRef.current.has(ev.id)) {
        seenIdsRef.current.add(ev.id);
        if (!firstNewId) {
          firstNewId = ev.id;
        }
      }
    }

    if (firstNewId) {
      setActiveEventId(firstNewId);
      setSettleError('');
      setModalOpen(true);
      try {
        audioFX.unlock();
        audioFX.playVictory();
        navigator.vibrate?.([40, 30, 60]);
      } catch {
        // ignore browser autoplay / gesture blocks
      }
    } else if (activeEventId && !pendingEvents.some((ev) => ev.id === activeEventId)) {
      setActiveEventId(pendingEvents[0].id);
    }
  }, [pendingEvents, activeEventId]);

  const currentEvent = useMemo(() => {
    if (pendingEvents.length === 0) return null;
    return pendingEvents.find((ev) => ev.id === activeEventId) ?? pendingEvents[0];
  }, [pendingEvents, activeEventId]);

  if (pendingEvents.length === 0) {
    return null;
  }

  const handleSettle = async () => {
    if (!currentEvent || busy || settleLockRef.current) return;
    settleLockRef.current = true;
    setBusy(true);
    setSettleError('');
    try {
      audioFX.unlock();
    } catch {
      // ignore
    }

    try {
      const res = await settleItemEffectEventInCloud({
        eventId: currentEvent.id,
        mode: 'target_remote',
        targetCard: playerCardSerial,
        settlerCard: playerCardSerial,
        settlerLabel: `${playerCardSerial}（目標本人手機確認）`,
        nowMs: Date.now() + serverTimeOffsetRef.current,
      });

      if (!res.ok) {
        audioFX.playError();
        setSettleError(res.error);
        return;
      }

      audioFX.playVictory();
      const remaining = pendingEvents.filter((ev) => ev.id !== currentEvent.id);
      if (remaining.length > 0) {
        setActiveEventId(remaining[0].id);
      } else {
        setModalOpen(false);
        setActiveEventId('');
      }
    } finally {
      setBusy(false);
      settleLockRef.current = false;
    }
  };

  return (
    <>
      {/* Sticky top clickable alert bar across all player pages */}
      <div className="sticky top-0 z-30 px-3 pt-2 pointer-events-none">
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            setSettleError('');
            setActiveEventId(currentEvent?.id ?? pendingEvents[0].id);
            setModalOpen(true);
          }}
          className="pointer-events-auto w-full max-w-lg mx-auto rounded-xl bg-amber-950/95 border-2 border-amber-400/80 px-3.5 py-2.5 shadow-xl flex items-center justify-between gap-2 text-left text-xs text-amber-100 hover:brightness-110 active:scale-[0.99] transition-all"
        >
          <span className="flex items-center gap-2 min-w-0">
            <BellRing className="w-4 h-4 text-amber-300 shrink-0 animate-pulse" aria-hidden="true" />
            <span className="font-extrabold truncate">
              ⚡ 你有 {pendingEvents.length} 個待結算道具效果（{pendingEvents[0].itemName}）
            </span>
          </span>
          <span className="px-2 py-0.5 rounded-lg bg-amber-400 text-pine-950 font-extrabold text-[11px] shrink-0">
            查看結算
          </span>
        </button>
      </div>

      <BottomSheetModal
        open={modalOpen && Boolean(currentEvent)}
        onClose={() => setModalOpen(false)}
        variant={twistUnlocked ? 'twist' : 'gold'}
        emoji="⚡"
        title="收到道具效果通知"
        subtitle={
          pendingEvents.length > 1
            ? `目標玩家：${playerCardSerial}（待結算第 1 / ${pendingEvents.length} 筆）`
            : `目標玩家：${playerCardSerial}`
        }
      >
        {currentEvent && (
          <div className="space-y-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-950/85 border border-amber-400/60 text-amber-200 font-extrabold text-[11px]">
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>⚡ 道具已對你發動（第 {currentEvent.usedCountAfter}/{currentEvent.maxUses} 次）</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/45 border border-white/15 font-mono tabular-nums text-[10px] font-bold text-emerald-200 shrink-0">
                <Clock className="w-3 h-3" aria-hidden="true" />
                <span>即時 {formatClockHMS(clockMs)}</span>
              </span>
            </div>

            <div className="rounded-2xl pv-well border border-gold-400/45 p-3.5 space-y-2">
              <h3 className="font-serif text-lg font-extrabold text-gold-200 leading-snug">
                {currentEvent.itemName}
              </h3>
              {currentEvent.itemDescription && (
                <p className="text-xs text-[#eef4f1] leading-relaxed">
                  {currentEvent.itemDescription}
                </p>
              )}
              <div className="pt-2 border-t border-white/10 space-y-1 text-[11px] text-[#bfd7cd] font-mono">
                <div className="flex items-center justify-between gap-2">
                  <span>發動玩家：</span>
                  <strong className="text-white">
                    {currentEvent.anonymousActor || !currentEvent.actorCard
                      ? '匿名玩家'
                      : currentEvent.actorName}
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>使用時間：</span>
                  <strong className="text-white">{formatClockHMS(currentEvent.createdAtMs)}</strong>
                </div>
              </div>
            </div>

            {settleError && (
              <div
                role="alert"
                className="rounded-xl bg-crimson-900/85 border border-rose-400/60 px-3 py-2 text-xs font-bold text-rose-100"
              >
                {settleError}
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSettle()}
              className="w-full min-h-[50px] px-4 py-3 rounded-xl pv-btn-brass font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{busy ? '雲端確認結算中…' : '✅ 我已知悉並確認結算'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setModalOpen(false);
              }}
              className="w-full min-h-[42px] px-4 py-2 rounded-xl pv-btn-ghost font-bold text-xs text-[#cfe3da]"
            >
              稍後處理（保留頂部提醒）
            </button>
          </div>
        )}
      </BottomSheetModal>
    </>
  );
};
