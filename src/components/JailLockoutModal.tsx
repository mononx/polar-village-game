import React from 'react';
import { BookOpen, Lock, Megaphone, ScrollText, ShieldAlert } from 'lucide-react';
import { JAIL_THRESHOLD } from '../lib/snitchSystem';
import { formatPlayerLabel } from '../lib/playerConfig';

export interface JailLockoutModalProps {
  cardSerial: string;
  exposedCount: number;
  jailCount: number;
  jailedAtMs?: number;
  jailedBy?: string;
  onGoToInfo: (hash: '#/' | '#/clues') => void;
  onGoToAnnouncements: () => void;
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
  exposedCount,
  jailCount,
  jailedAtMs,
  jailedBy,
  onGoToInfo,
  onGoToAnnouncements,
}) => {
  const isForced = Boolean(jailedBy && jailedBy.trim());
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="jail-lockout-title"
      aria-describedby="jail-lockout-desc"
      className="fixed inset-0 z-[70] bg-[#140508]/95 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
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
            {isForced ? '🚨 你已被獄卒強制收押「坐監」！' : '🚨 你的陣營已被多人識破！'}
          </h2>
          <p
            id="jail-lockout-desc"
            className="text-xs sm:text-sm text-rose-100/95 leading-relaxed font-semibold"
          >
            {isForced
              ? '獄卒已啟動強制坐監封鎖，請立即前往監獄報到，在獄卒解除封鎖前無法進行任何行動。'
              : '系統判定你需要前往監獄「坐監」，在獄卒解除封鎖前無法進行任何行動。'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 text-left text-xs">
          <div className="rounded-xl bg-black/40 border border-rose-400/35 px-3 py-2.5">
            <div className="text-[10.5px] text-rose-200/80 font-bold">目前身分</div>
            <div className="font-mono font-extrabold text-white text-sm mt-0.5">
              {formatPlayerLabel(cardSerial)}
            </div>
          </div>
          {isForced ? (
            <div className="rounded-xl bg-black/40 border border-rose-400/35 px-3 py-2.5">
              <div className="text-[10.5px] text-rose-200/80 font-bold">收押方式</div>
              <div className="font-extrabold text-amber-200 text-sm mt-0.5 truncate">
                {jailedBy}
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-black/40 border border-rose-400/35 px-3 py-2.5">
              <div className="text-[10.5px] text-rose-200/80 font-bold">累計被成功指證</div>
              <div className="font-mono font-extrabold text-amber-200 text-sm mt-0.5">
                {exposedCount} 次（門檻 {JAIL_THRESHOLD}）
              </div>
            </div>
          )}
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
            ⛔ 已強制鎖死：進行任務／道具查詢與使用／篤灰／暗號輸入
          </div>
          <div>
            重新整理網頁（F5）仍會維持封鎖。請立即前往監獄向獄卒報到，待獄卒按下「一鍵解鎖」後，畫面會自動恢復所有功能。
          </div>
          <div className="font-mono text-[10.5px] text-emerald-200 pt-0.5">
            ⏳ 即時監聽獄卒解鎖狀態中…
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <div className="text-[11px] font-bold text-rose-200/90">
            坐監期間僅可唯讀查閱以下資訊：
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
          </div>
          <button
            type="button"
            onClick={onGoToAnnouncements}
            className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/25 text-xs font-extrabold text-gold-200 flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
          >
            <Megaphone className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>查看公告欄（唯讀）</span>
          </button>
        </div>
      </div>
    </div>
  );
};
