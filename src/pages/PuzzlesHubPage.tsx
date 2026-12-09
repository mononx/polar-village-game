import React, { useState } from 'react';
import { QrCode, ArrowRight, ScanLine } from 'lucide-react';
import { findPuzzleRouteByCode } from '../data/physicalPuzzles';
import { verifyTwistCode } from '../lib/prng';
import { audioFX } from '../lib/audio';

interface PuzzlesHubPageProps {
  twistUnlocked: boolean;
  onNavigate: (hash: string) => void;
}

export const PuzzlesHubPage: React.FC<PuzzlesHubPageProps> = ({ twistUnlocked, onNavigate }) => {
  const [codeInput, setCodeInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    audioFX.unlock();
    const trimmed = codeInput.trim();
    if (!trimmed) {
      setErrorMsg('請先輸入實體題紙上的關卡代碼（例：S101、T201、逃R1.1）。');
      audioFX.playTick();
      return;
    }

    const match = findPuzzleRouteByCode(trimmed);
    if (match) {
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

    setErrorMsg('找不到對應關卡，請核對題紙編號（例：S101、T201、逃R1.1）或直接掃描題紙 QR Code。');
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
              📷 題紙掃碼 / 代碼直達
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
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-extrabold text-[#f5f3ea] leading-snug">
                  📷 請用手機原生相機掃描題紙 QR Code
                </h2>
              </div>
              <p className="text-[11px] font-semibold text-gold-300/80">
                本頁無內置鏡頭
              </p>
              <p className="text-xs leading-relaxed text-[#a8c4b8]">
                開啟手機原生相機掃描據點過膠題紙角落的 QR Code，即可直接開啟對應謎題的倒數與核銷畫面。
              </p>
            </div>
          </div>
        </section>

        {/* Compact Code Entry Fallback */}
        <section className={`rounded-2xl ${cardClass} p-4 space-y-3`}>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="puzzle-code-input" className="text-sm font-extrabold text-gold-300">
              ⌨️ 或輸入題紙代碼
            </label>
            <span className="text-[11px] text-[#8eada0]">不區分大小寫與空格</span>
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
                placeholder="例：S101、T201、逃R1.1"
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
                <span>進入關卡</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-rose-950/80 border border-rose-500/50 px-3 py-2 text-xs font-semibold text-rose-200">
                ⚠ {errorMsg}
              </div>
            )}
          </form>
        </section>
      </div>

      {/* 3-Step Visual Flow Footer */}
      <section className="rounded-2xl bg-pine-950/80 border border-gold-500/25 p-3">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-pine-900/70 border border-gold-500/20 py-2.5 px-1.5 space-y-1">
            <div className="text-lg leading-none">1️⃣</div>
            <div className="text-[11px] font-extrabold text-gold-200">掃碼/輸碼</div>
          </div>
          <div className="rounded-xl bg-pine-900/70 border border-gold-500/20 py-2.5 px-1.5 space-y-1">
            <div className="text-lg leading-none">2️⃣</div>
            <div className="text-[11px] font-extrabold text-gold-200">倒數作答</div>
          </div>
          <div className="rounded-xl bg-pine-900/70 border border-gold-500/20 py-2.5 px-1.5 space-y-1">
            <div className="text-lg leading-none">3️⃣</div>
            <div className="text-[11px] font-extrabold text-gold-200">關主核銷領獎</div>
          </div>
        </div>
      </section>
    </div>
  );
};
