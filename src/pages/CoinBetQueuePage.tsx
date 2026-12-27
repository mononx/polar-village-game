import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Coins, LogOut, ShieldAlert } from 'lucide-react';
import { INITIAL_CHECKPOINTS } from '../data/lore';
import { audioFX } from '../lib/audio';
import type { CheckpointId } from '../lib/areaControlSync';
import {
  formatClockHMS,
  joinBaseBetQueueInCloud,
  leaveBaseBetQueueInCloud,
  subscribePlayerBetQueueEntry,
  type BetQueueEntry,
} from '../lib/baseSystem';
import {
  PLAYER_IDENTITY_EVENT,
  loadPlayerIdentity,
  type PlayerIdentity,
} from '../lib/playerIdentity';

export interface CoinBetQueuePageProps {
  baseId: CheckpointId;
  isPlayerJailed?: boolean;
  serverTimeOffsetMs?: number;
  onBack: () => void;
}

export const CoinBetQueuePage: React.FC<CoinBetQueuePageProps> = ({
  baseId,
  isPlayerJailed = false,
  serverTimeOffsetMs = 0,
  onBack,
}) => {
  const [identity, setIdentity] = useState<PlayerIdentity | null>(() => loadPlayerIdentity());
  const [entry, setEntry] = useState<BetQueueEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const cpMeta = INITIAL_CHECKPOINTS.find((c) => c.id === baseId) ?? INITIAL_CHECKPOINTS[0];

  useEffect(() => {
    const syncId = () => setIdentity(loadPlayerIdentity());
    window.addEventListener(PLAYER_IDENTITY_EVENT, syncId);
    window.addEventListener('storage', syncId);
    return () => {
      window.removeEventListener(PLAYER_IDENTITY_EVENT, syncId);
      window.removeEventListener('storage', syncId);
    };
  }, []);

  useEffect(() => {
    if (!identity?.cardSerial) {
      setEntry(null);
      return;
    }
    return subscribePlayerBetQueueEntry(baseId, identity.cardSerial, (next) => {
      setEntry(next);
    });
  }, [baseId, identity?.cardSerial]);

  const handleJoin = async () => {
    if (!identity?.cardSerial || busy || isPlayerJailed) return;
    audioFX.playTick();
    setBusy(true);
    setFeedback(null);
    const res = await joinBaseBetQueueInCloud({
      baseId,
      cardSerial: identity.cardSerial,
      playerName: identity.playerName,
      nowMs: Date.now() + serverTimeOffsetMs,
    });
    setBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, text: res.error });
      return;
    }
    audioFX.playVictory();
    setEntry(res.entry);
    setFeedback({
      ok: true,
      text: '已加入此據點投幣排隊！請把實體薑餅幣交給現場關主，關主一鍵確認即完成。',
    });
  };

  const handleLeave = async () => {
    if (!identity?.cardSerial || busy) return;
    audioFX.playTick();
    setBusy(true);
    setFeedback(null);
    const res = await leaveBaseBetQueueInCloud({
      baseId,
      cardSerial: identity.cardSerial,
    });
    setBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, text: res.error });
      return;
    }
    setEntry(null);
    setFeedback({ ok: true, text: '已離開此據點投幣排隊。' });
  };

  return (
    <div className="min-h-screen px-4 py-5 max-w-md mx-auto space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            onBack();
          }}
          className="min-h-[42px] px-3 py-1.5 rounded-xl pv-btn-ghost text-xs font-extrabold inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>返回首頁</span>
        </button>
        <span className="px-2.5 py-1 rounded-full pv-well border border-gold-400/40 font-mono text-[11px] font-extrabold text-gold-200">
          據點 #{baseId} 自助投幣排隊
        </span>
      </div>

      <section className="rounded-2xl pv-gold-card p-5 space-y-4">
        <div className="text-center space-y-1">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gold-500/15 border border-gold-400/50 text-gold-200 mb-1">
            <Coins className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="font-serif text-xl font-extrabold text-gold-200">
            據點 {baseId}・{cpMeta?.name ?? `據點 ${baseId}`}
          </h1>
          <p className="text-xs text-[#b7cfc4]">
            自助加入本據點組隊投幣佇列，關主核對實體薑餅幣後即可一鍵確認
          </p>
        </div>

        {!identity?.cardSerial ? (
          <div className="rounded-xl bg-amber-950/75 border border-amber-400/55 p-4 text-xs text-amber-100 space-y-2.5 text-center">
            <div className="font-extrabold">尚未綁定村民身分</div>
            <p className="text-[11px] text-amber-200/90">
              請先返回首頁輸入你的數字編號與姓名，完成綁定後即可自助排隊投幣。
            </p>
            <button
              type="button"
              onClick={onBack}
              className="w-full min-h-[44px] rounded-xl pv-btn-brass text-xs font-extrabold"
            >
              前往首頁綁定身分
            </button>
          </div>
        ) : isPlayerJailed ? (
          <div className="rounded-xl bg-crimson-950/85 border border-rose-400/65 p-4 text-xs text-rose-100 flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <div className="font-extrabold">你目前正在坐監中</div>
              <p className="text-[11px] text-rose-200/90">
                坐監期間無法參與據點投幣，請待釋放後再試。
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl pv-well border border-gold-500/35 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
              <span className="text-[#b8d1c6] font-bold">目前身分</span>
              <span className="font-mono font-extrabold text-white">
                #{identity.cardSerial} {identity.playerName}
              </span>
            </div>

            {entry ? (
              <div className="rounded-2xl bg-emerald-950/80 border-2 border-emerald-400/75 p-4 space-y-3 text-center">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-900/90 border border-emerald-300/60 text-xs font-extrabold text-emerald-100">
                  <CheckCircle2 className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                  <span>✅ 已在據點 {baseId} 排隊中</span>
                </div>
                <div className="text-[11px] font-mono text-emerald-200">
                  加入時間：{formatClockHMS(entry.joinedAtMs)}
                </div>
                <p className="text-xs text-[#d6ece2] leading-relaxed">
                  請把實體薑餅幣交給現場關主，關主確認收幣後即會自動完成登記並清空排隊。
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLeave()}
                  className="w-full min-h-[44px] rounded-xl pv-btn-ghost border border-white/20 text-xs font-extrabold text-[#d4e7de] inline-flex items-center justify-center gap-1.5 disabled:opacity-45"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>{busy ? '處理中…' : '暫時離開排隊'}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleJoin()}
                className="w-full min-h-[54px] rounded-2xl pv-btn-brass text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition-transform disabled:opacity-45"
              >
                <Coins className="w-5 h-5" aria-hidden="true" />
                <span>{busy ? '加入排隊中…' : `🪙 加入據點 ${baseId} 投幣排隊`}</span>
              </button>
            )}
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className={`rounded-xl px-3 py-2.5 text-xs font-bold border ${
              feedback.ok
                ? 'bg-emerald-950/75 border-emerald-400/50 text-emerald-100'
                : 'bg-crimson-900/80 border-rose-400/60 text-rose-100'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </section>
    </div>
  );
};
