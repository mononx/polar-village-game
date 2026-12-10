import React, { useState } from 'react';
import { QrCode, ArrowRight, ScanLine } from 'lucide-react';
import { findPuzzleRouteByCode } from '../data/physicalPuzzles';
import { verifyTwistCode } from '../lib/prng';
import { audioFX } from '../lib/audio';

interface PuzzlesHubPageProps {
  onNavigate: (hash: string) => void;
  twistUnlocked?: boolean;
}

const POST_TWIST_YUAN_ROUTE_RE = /^#\/(?:p|q)\/yuan-r[34]-/i;

export const PuzzlesHubPage: React.FC<PuzzlesHubPageProps> = ({
  onNavigate,
  twistUnlocked = false,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    audioFX.unlock();
    const trimmed = codeInput.trim();
    if (!trimmed) {
      setErrorMsg('請先輸入題紙上的題目編號（例：S101、T201、逃R1.1）。');
      audioFX.playTick();
      return;
    }

    const match = findPuzzleRouteByCode(trimmed);
    if (match) {
      if (!twistUnlocked && POST_TWIST_YUAN_ROUTE_RE.test(match.route)) {
        setErrorMsg('⏳ 此題目尚未開放，請核對目前回合的題紙編號！');
        audioFX.playError();
        navigator.vibrate?.(35);
        return;
      }
      setErrorMsg(null);
      audioFX.playTick();
      onNavigate(match.route);
      return;
    }

    if (verifyTwistCode(trimmed)) {
      setErrorMsg(null);
      audioFX.playTick();
      onNavigate(`#/awaken/${encodeURIComponent(trimmed)}`);
      return;
    }

    setErrorMsg('找不到這道題目，請核對題紙上的編號（例：S101、T201、逃R1.1）或直接用手機相機掃描 QR Code。');
    audioFX.playError();
    navigator.vibrate?.(35);
  };

  return (
    <div className="max-w-lg mx-auto px-3.5 pt-4 pb-6 flex flex-col justify-between gap-3.5 min-h-[calc(100dvh-70px)]">
      <div className="space-y-3.5">
        {/* Compact Festive Header */}
        <header className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold tracking-wider text-gold-300/90">
              🎄 聖誕極地山村・據點解謎入口
            </div>
            <h1 className="text-2xl font-extrabold text-gold-200 tracking-tight">
              📷 掃碼或輸入題目編號
            </h1>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-pine-900/90 border border-gold-400/40 flex items-center justify-center text-gold-300 shrink-0 shadow-inner">
            <QrCode className="w-6 h-6" />
          </div>
        </header>

        {/* Informational QR Scan Guidance Card (non-interactive) */}
        <section className="rounded-2xl bg-pine-950/75 border border-gold-500/25 p-4 space-y-2.5">
          <div className="flex items-start gap-3">
            <div
              aria-hidden="true"
              className="w-11 h-11 rounded-xl bg-pine-900/80 border border-gold-500/25 flex items-center justify-center text-gold-300/85 shrink-0"
            >
              <ScanLine className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <h2 className="text-sm font-extrabold text-[#f5f3ea] leading-snug">
                領取題紙後，直接用手機相機掃描題紙上的 QR Code
              </h2>
              <p className="text-[11px] font-semibold text-gold-300/85">
                本頁不設內置相機，請打開手機原裝相機掃描
              </p>
              <p className="text-xs leading-relaxed text-[#b6cfc4]">
                對準題紙角落的 QR Code 即可直接進入限時作答畫面，答對後再給關主確認領獎。
              </p>
            </div>
          </div>
        </section>

        {/* Compact Code Entry Fallback */}
        <section className={`rounded-2xl ${cardClass} p-4 space-y-3`}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label htmlFor="puzzle-code-input" className="text-sm font-extrabold text-gold-300">
              ⌨️ 無法掃碼？直接輸入題目編號
            </label>
            <span className="text-[11px] text-[#9bb8ab]">大小寫、空格皆可</span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-2.5">
            <div className="flex items-stretch gap-2 min-w-0">
              <input
                id="puzzle-code-input"
                type="text"
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="例：S101、逃R1.1"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="flex-1 w-full min-w-0 min-h-[50px] px-3 py-2.5 rounded-xl bg-pine-950/95 border border-gold-500/45 focus:border-gold-300 focus:outline-none text-base font-bold tracking-wider text-white placeholder:text-[#5d7d70] placeholder:font-normal placeholder:text-sm select-text"
              />
              <button
                type="submit"
                className="min-h-[50px] px-3.5 rounded-xl bg-gradient-to-b from-gold-300 to-gold-500 text-pine-950 font-extrabold text-sm flex items-center justify-center gap-1 shrink-0 whitespace-nowrap shadow-[0_4px_16px_rgba(223,184,96,0.28)] active:scale-[0.97]"
              >
                <span>開始此題</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-rose-950/80 border border-rose-500/50 px-3 py-2 text-xs font-semibold text-rose-200">
                {errorMsg.startsWith('⏳') ? errorMsg : `⚠ ${errorMsg}`}
              </div>
            )}
          </form>
        </section>
      </div>

      {/* 3-Step Visual Flow Footer */}
      <section className="rounded-2xl bg-pine-950/80 border border-gold-500/25 p-3">
        <div className="grid grid-cols-3 gap-1.5 text-center">
          <div className="rounded-xl bg-pine-900/70 border border-gold-500/20 py-2.5 px-1">
            <div className="text-xs font-extrabold text-gold-200 whitespace-nowrap">① 掃碼／輸編號</div>
          </div>
          <div className="rounded-xl bg-pine-900/70 border border-gold-500/20 py-2.5 px-1">
            <div className="text-xs font-extrabold text-gold-200 whitespace-nowrap">② 限時作答</div>
          </div>
          <div className="rounded-xl bg-pine-900/70 border border-gold-500/20 py-2.5 px-1">
            <div className="text-xs font-extrabold text-gold-200 whitespace-nowrap">③ 找關主領獎</div>
          </div>
        </div>
      </section>
    </div>
  );
};
