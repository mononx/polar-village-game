import React, { useEffect, useState } from 'react';
import { BookOpen, Clock, KeyRound, Lock, Megaphone, RefreshCw, ScrollText, ShieldAlert } from 'lucide-react';
import {
  JAIL_BAIL_REQUIRED_COINS,
  JAIL_BASE_MINUTES,
  formatJailRemainingMMSS,
  getJailDisplayEndAtMs,
  isJailManualReleaseOnly,
} from '../lib/snitchSystem';
import { formatPlayerLabel } from '../lib/playerConfig';

export interface JailLockoutModalProps {
  cardSerial: string;
  exposedCount: number;
  jailCount: number;
  jailedAtMs?: number;
  jailEndAtMs?: number;
  jailManualEndAtMs?: number;
  bailPaidCoins?: number;
  jailPenaltyMinutes?: number;
  serverTimeOffsetMs?: number;
  onGoToInfo: (hash: '#/' | '#/clues' | '#/riddle') => void;
  onGoToAnnouncements: () => void;
  onRefreshJailStatus?: () => Promise<string | void>;
}

function formatClockHMS(ms?: number): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 8);
}

/**
 * Non-dismissible full-screen jail lockout overlay.
 * Enforces immediate UI lock across all interactive features until the Jailer
 * or Command GM releases the player (`isJailed: false`). Only read-only access
 * to 資訊查詢 (規則手冊 / 線索冊) and 公告欄 is permitted.
 */
export const JailLockoutModal: React.FC<JailLockoutModalProps> = ({
  cardSerial,
  jailCount,
  jailedAtMs,
  jailEndAtMs,
  jailManualEndAtMs,
  bailPaidCoins,
  jailPenaltyMinutes,
  serverTimeOffsetMs = 0,
  onGoToInfo,
  onGoToAnnouncements,
  onRefreshJailStatus,
}) => {
  const [serverNowMs, setServerNowMs] = useState<number>(() => Date.now() + serverTimeOffsetMs);
  const [refreshBusy, setRefreshBusy] = useState<boolean>(false);
  const [refreshFeedback, setRefreshFeedback] = useState<string>('');

  const handleRefresh = async () => {
    if (!onRefreshJailStatus || refreshBusy) return;
    setRefreshBusy(true);
    setRefreshFeedback('');
    try {
      const msg = await onRefreshJailStatus();
      if (typeof msg === 'string' && msg.trim()) {
        setRefreshFeedback(msg.trim());
      }
    } finally {
      setRefreshBusy(false);
    }
  };

  const effectiveEndMs = getJailDisplayEndAtMs({ jailEndAtMs, jailManualEndAtMs });
  const isManualReleaseOnly = isJailManualReleaseOnly({ jailEndAtMs, jailManualEndAtMs });

  useEffect(() => {
    if (effectiveEndMs === undefined) return;
    const tick = () => setServerNowMs(Date.now() + serverTimeOffsetMs);
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [effectiveEndMs, serverTimeOffsetMs]);

  const remainingMs = effectiveEndMs !== undefined ? Math.max(0, effectiveEndMs - serverNowMs) : null;
  const isTimeUp = remainingMs !== null && remainingMs <= 0;
  const missingCoins =
    bailPaidCoins !== undefined ? Math.max(0, JAIL_BAIL_REQUIRED_COINS - bailPaidCoins) : null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="jail-lockout-title"
      aria-describedby="jail-lockout-desc"
      className="fixed inset-0 z-[200] bg-[#140508]/95 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-md rounded-3xl bg-gradient-to-b from-[#3d0a14] via-[#24060d] to-[#160409] border-2 border-rose-400/85 shadow-[0_0_50px_rgba(225,29,72,0.5)] p-5 space-y-4 text-center">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-rose-950/90 border-2 border-rose-400/80 flex items-center justify-center shadow-[0_0_24px_rgba(244,63,94,0.45)]">
          <ShieldAlert className="w-9 h-9 text-rose-200 animate-pulse" aria-hidden="true" />
        </div>

        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-900/80 border border-rose-400/60 text-[11px] font-extrabold text-rose-100 tracking-wide">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>坐監封鎖中・互動功能已鎖定</span>
          </div>
          <h2
            id="jail-lockout-title"
            className="font-serif text-xl sm:text-2xl font-extrabold text-white leading-tight pt-1"
          >
            🚨 你已被收押「坐監」！
          </h2>
          <p
            id="jail-lockout-desc"
            className="text-xs sm:text-sm text-rose-100/95 leading-relaxed font-semibold"
          >
            系統判定你需要前往監獄「坐監」，在獄卒解除封鎖前無法進行任何行動。
          </p>
        </div>

        {/* Live Jail Sentence Countdown / Pending Timer Card */}
        {remainingMs !== null ? (
          <div
            className={`rounded-2xl border p-3.5 space-y-1.5 ${
              isTimeUp && !isManualReleaseOnly
                ? 'bg-emerald-950/75 border-emerald-400/70'
                : isTimeUp && isManualReleaseOnly
                ? 'bg-amber-950/75 border-amber-300/80'
                : 'bg-black/50 border-amber-400/60'
            }`}
          >
            <div className="flex items-center justify-center gap-1.5 text-[11px] font-extrabold text-amber-200">
              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                {isManualReleaseOnly
                  ? isTimeUp
                    ? '⏰ 10 分鐘倒數已結束・等待獄卒手動解鎖'
                    : '剩餘坐監時間（倒數完須由獄卒手動解鎖）'
                  : isTimeUp
                  ? '✅ 刑期已屆滿・自動放監中'
                  : '剩餘坐監時間（倒數完自動放監）'}
              </span>
            </div>
            <div
              className={`font-mono tabular-nums text-4xl font-extrabold tracking-wider ${
                isTimeUp && !isManualReleaseOnly ? 'text-emerald-200' : 'text-gold-200'
              }`}
            >
              {formatJailRemainingMMSS(remainingMs)}
            </div>
            <div className="text-[10.5px] font-mono text-rose-100/90 flex items-center justify-center gap-2 flex-wrap">
              <span>{isManualReleaseOnly ? `預計到期：${formatClockHMS(effectiveEndMs)}` : `預計釋放：${formatClockHMS(effectiveEndMs)}`}</span>
              {jailPenaltyMinutes && jailPenaltyMinutes > 0 ? (
                <span className="px-1.5 py-0.5 rounded bg-rose-900/80 border border-rose-400/50 text-amber-200 font-bold">
                  加罰 +{jailPenaltyMinutes} 分
                </span>
              ) : null}
            </div>
            {isManualReleaseOnly && (
              <div className="text-[10.5px] text-amber-200 font-bold leading-snug pt-0.5">
                倒數歸零後不會自動解鎖；請前往監獄向獄卒核對報到並結算 ${JAIL_BAIL_REQUIRED_COINS} 薑餅幣，由獄卒手動解鎖後恢復行動。
              </div>
            )}
            <div className="text-[10.5px] text-[#e8d5de] leading-snug pt-0.5">
              基本坐監 {JAIL_BASE_MINUTES} 分鐘｜結算 ${JAIL_BAIL_REQUIRED_COINS} 薑餅幣（每欠 $1 加罰 1 分鐘）
              {bailPaidCoins !== undefined && (
                <div className="font-mono font-bold text-gold-200 mt-0.5">
                  已結算：${bailPaidCoins} / ${JAIL_BAIL_REQUIRED_COINS}
                  {missingCoins && missingCoins > 0 ? `（欠 $${missingCoins}，+${missingCoins} 分）` : '（已結清）'}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border p-3.5 space-y-1.5 bg-black/50 border-amber-400/60">
            <div className="flex items-center justify-center gap-1.5 text-[11px] font-extrabold text-amber-200">
              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>⏳ 等待獄卒核對報到並啟動坐監計時</span>
            </div>
            <div className="text-[11px] text-rose-100/95 leading-relaxed">
              請先依規則前往監獄報到並結算薑餅幣；待翌日開局並由獄卒啟動倒數後，畫面才會開始顯示剩餘時間，倒數完自動放監。
            </div>
            {(bailPaidCoins !== undefined || (jailPenaltyMinutes && jailPenaltyMinutes > 0)) && (
              <div className="text-[10.5px] font-mono text-gold-200 flex items-center justify-center gap-2 flex-wrap pt-0.5">
                {bailPaidCoins !== undefined && (
                  <span className="font-bold">
                    已結算：${bailPaidCoins} / ${JAIL_BAIL_REQUIRED_COINS}
                    {missingCoins && missingCoins > 0 ? `（欠 $${missingCoins}，+${missingCoins} 分）` : '（已清）'}
                  </span>
                )}
                {jailPenaltyMinutes && jailPenaltyMinutes > 0 ? (
                  <span className="px-1.5 py-0.5 rounded bg-rose-900/80 border border-rose-400/50 text-amber-200 font-bold">
                    加罰 +{jailPenaltyMinutes} 分
                  </span>
                ) : null}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 text-left text-xs">
          <div className="rounded-xl bg-black/40 border border-rose-400/35 px-3 py-2.5">
            <div className="text-[10.5px] text-rose-200/80 font-bold">目前身分</div>
            <div className="font-mono font-extrabold text-white text-sm mt-0.5">
              {formatPlayerLabel(cardSerial)}
            </div>
          </div>
          <div className="rounded-xl bg-black/40 border border-rose-400/35 px-3 py-2.5">
            <div className="text-[10.5px] text-rose-200/80 font-bold">封鎖狀態</div>
            <div className="font-extrabold text-amber-200 text-sm mt-0.5 truncate">
              監獄封鎖中
            </div>
          </div>
          <div className="rounded-xl bg-black/40 border border-rose-400/35 px-3 py-2.5">
            <div className="text-[10.5px] text-rose-200/80 font-bold">入獄次數</div>
            <div className="font-mono font-extrabold text-rose-100 text-sm mt-0.5">
              第 {Math.max(1, jailCount)} 次
            </div>
          </div>
          <div className="rounded-xl bg-black/40 border border-rose-400/35 px-3 py-2.5">
            <div className="text-[10.5px] text-rose-200/80 font-bold">入獄時間</div>
            <div className="font-mono font-extrabold text-rose-100 text-sm mt-0.5">
              {formatClockHMS(jailedAtMs)}
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-rose-950/75 border border-rose-400/40 px-3.5 py-2.5 text-[11px] text-rose-100 leading-relaxed space-y-1">
          <div className="font-extrabold text-amber-200">
            ⛔ 已強制鎖死：進行任務／道具查詢與使用／陣營指認
          </div>
          <div>
            重新整理網頁（F5）仍會維持封鎖。請立即前往監獄向獄卒報到並結算薑餅幣；待獄卒啟動坐監倒數屆滿或手動解鎖後即可自動恢復。
          </div>
          <div className="font-mono text-[10.5px] text-emerald-200 pt-0.5">
            ⏳ 即時監聽獄卒解鎖狀態中…
          </div>
          {onRefreshJailStatus && (
            <div className="pt-1.5 space-y-1">
              <button
                type="button"
                disabled={refreshBusy}
                onClick={() => void handleRefresh()}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-900/75 hover:bg-emerald-800/80 border border-emerald-400/55 text-[11px] font-extrabold text-emerald-100 flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform disabled:opacity-55"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 shrink-0 ${refreshBusy ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{refreshBusy ? '正在重新連線並檢查…' : '🔄 重新檢查解鎖狀態'}</span>
              </button>
              {refreshFeedback && (
                <div className="text-[10.5px] font-bold text-amber-200">{refreshFeedback}</div>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2 pt-1">
          <div className="text-[11px] font-bold text-rose-200/90">
            坐監期間仍可使用終端破譯、掃描「獄 1–3」監獄字謎 QR 及查閱以下資訊：
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onGoToInfo('#/')}
              className="min-h-[46px] px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/25 text-xs font-extrabold text-white flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
            >
              <BookOpen className="w-4 h-4 text-gold-200 shrink-0" aria-hidden="true" />
              <span>規則手冊</span>
            </button>
            <button
              type="button"
              onClick={() => onGoToInfo('#/clues')}
              className="min-h-[46px] px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/25 text-xs font-extrabold text-white flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
            >
              <ScrollText className="w-4 h-4 text-gold-200 shrink-0" aria-hidden="true" />
              <span>線索冊</span>
            </button>
            <button
              type="button"
              onClick={() => onGoToInfo('#/riddle')}
              className="min-h-[46px] px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-300/50 text-xs font-extrabold text-amber-100 flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
            >
              <KeyRound className="w-4 h-4 text-amber-200 shrink-0" aria-hidden="true" />
              <span>終端破譯</span>
            </button>
            <button
              type="button"
              onClick={onGoToAnnouncements}
              className="min-h-[46px] px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/25 text-xs font-extrabold text-gold-200 flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
            >
              <Megaphone className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>公告欄</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
