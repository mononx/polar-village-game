import React, { useRef, useState } from 'react';
import { QrCode, ArrowLeft, ArrowRight, Camera, ScanLine, AlertCircle, Keyboard, Shield } from 'lucide-react';
import { extractTaskCodeFromScan, findPuzzleRouteByCode, isPostTwistPuzzle } from '../data/physicalPuzzles';
import { verifyTwistCode } from '../lib/prng';
import { extractStaffPassCode } from '../lib/staffCluePass';
import { audioFX } from '../lib/audio';
import { QrScannerModal } from '../components/QrScannerModal';
import { useSiteCopy } from '../context/SiteCopyContext';
import { EditableText } from '../components/EditableText';

interface PuzzlesHubPageProps {
  onNavigate: (hash: string) => void;
  twistUnlocked?: boolean;
  isGmMode?: boolean;
  isPlayerJailed?: boolean;
  showT000Entry?: boolean;
  onBack?: () => void;
}

export const PuzzlesHubPage: React.FC<PuzzlesHubPageProps> = ({
  onNavigate,
  twistUnlocked = false,
  isGmMode = false,
  isPlayerJailed = false,
  showT000Entry = true,
  onBack,
}) => {
  const { publicState } = useSiteCopy();
  const [codeInput, setCodeInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const codeInputRef = useRef<HTMLInputElement | null>(null);

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';

  const resolveAndOpenCode = (raw: string, fromScanner: boolean) => {
    const trimmed = raw.trim();
    if (isPlayerJailed && !isGmMode) {
      const jailedMatch = trimmed ? findPuzzleRouteByCode(trimmed, publicState.puzzles) : null;
      const jailedSlug = jailedMatch ? jailedMatch.route.replace(/^#\/(?:p|q)\//i, '') : '';
      if (jailedMatch && /^jail-0[1-3]$/i.test(jailedSlug)) {
        setScannerOpen(false);
        setErrorMsg(null);
        audioFX.playTick();
        onNavigate(jailedMatch.route);
        return;
      }
      setScannerOpen(false);
      setErrorMsg('🚨 你目前正在坐監封鎖期間，僅可掃描或輸入「獄 1–3」監獄字謎。');
      return;
    }
    if (!trimmed) {
      setErrorMsg('請先輸入任務識別碼或題目編號。');
      audioFX.playTick();
      return;
    }

    const staffPass = extractStaffPassCode(trimmed);
    if (staffPass) {
      setScannerOpen(false);
      setErrorMsg(null);
      audioFX.playTick();
      onNavigate(`#/clues?pass=${encodeURIComponent(staffPass)}`);
      return;
    }

    const match = findPuzzleRouteByCode(trimmed, publicState.puzzles);
    if (match) {
      const matchedSlug = match.route.replace(/^#\/(?:p|q)\//i, '');
      if (!twistUnlocked && !isGmMode && isPostTwistPuzzle(matchedSlug, publicState.puzzles)) {
        setScannerOpen(false);
        setErrorMsg('⏳ 此題目尚未開放，請核對目前回合的題紙編號！');
        audioFX.playError();
        navigator.vibrate?.(35);
        return;
      }
      setScannerOpen(false);
      setErrorMsg(null);
      audioFX.playTick();
      onNavigate(match.route);
      return;
    }

    const extracted = extractTaskCodeFromScan(trimmed);
    if (verifyTwistCode(extracted)) {
      setScannerOpen(false);
      setErrorMsg(null);
      audioFX.playTick();
      onNavigate(`#/awaken/${encodeURIComponent(extracted)}`);
      return;
    }

    setScannerOpen(false);
    if (fromScanner) {
      setCodeInput(extracted || trimmed);
    }
    setErrorMsg('找不到這個任務，請核對識別碼或題目編號');
    audioFX.playError();
    navigator.vibrate?.(35);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    audioFX.unlock();
    resolveAndOpenCode(codeInput, false);
  };

  return (
    <div className="max-w-lg mx-auto px-3.5 pt-4 pb-6 flex flex-col justify-between gap-4 min-h-[calc(100dvh-72px)]">
      <div className="space-y-3.5">
        {isGmMode && onBack && (
          <div className="rounded-xl bg-navy-900/90 border border-gold-400/50 px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1.5 font-extrabold text-gold-200">
              <Shield className="w-4 h-4 text-gold-300" aria-hidden="true" />
              <span>GM 身分保留中</span>
            </span>
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                onBack();
              }}
              className="min-h-[38px] px-3 py-1 rounded-lg pv-btn-brass text-xs font-extrabold flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>返回 GM 控場台</span>
            </button>
          </div>
        )}

        {/* Refined Almanac Header */}
        <header className="flex items-center justify-between gap-3 px-0.5">
          <div className="space-y-0.5">
            <EditableText
              as="div"
              copyKey="page__puzzles__eyebrow"
              fallback="聖誕極地山村・據點解謎入口"
              className="text-[11px] font-bold tracking-[0.18em] text-gold-300/90"
            />
            <EditableText
              as="h1"
              copyKey="page__puzzles__title"
              fallback="掃碼或輸入題目編號"
              className="font-serif text-[23px] font-extrabold text-gold-200 tracking-wide leading-tight"
            />
          </div>
          <div
            aria-hidden="true"
            className={`w-12 h-12 rounded-2xl ${cardClass} flex items-center justify-center text-gold-300 shrink-0`}
          >
            <QrCode className="w-6 h-6" strokeWidth={1.9} />
          </div>
        </header>

        {/* Interactive Camera QR Scan Card */}
        <section className={`rounded-2xl ${wellClass} p-4 space-y-3`}>
          <div className="flex items-start gap-3.5">
            <div
              aria-hidden="true"
              className="relative w-12 h-12 rounded-xl bg-pine-900/70 border border-gold-500/20 flex items-center justify-center text-gold-300 shrink-0"
            >
              <span className="absolute top-1.5 left-1.5 w-2.5 h-2.5 border-t-2 border-l-2 border-gold-300/75 rounded-tl-[2px]" />
              <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 border-t-2 border-r-2 border-gold-300/75 rounded-tr-[2px]" />
              <span className="absolute bottom-1.5 left-1.5 w-2.5 h-2.5 border-b-2 border-l-2 border-gold-300/75 rounded-bl-[2px]" />
              <span className="absolute bottom-1.5 right-1.5 w-2.5 h-2.5 border-b-2 border-r-2 border-gold-300/75 rounded-br-[2px]" />
              <ScanLine className="w-5 h-5" strokeWidth={2} />
            </div>
            <div className="space-y-1 min-w-0">
              <h2 className="text-sm font-extrabold text-[#f5f3ea] leading-snug">
                直接開啟相機掃描任務 QR Code / 通關入庫碼
              </h2>
              <EditableText
                as="p"
                copyKey="page__puzzles__scan_desc"
                fallback="對準題紙角落的 QR Code 掃描即可自動解析題號並進入限時作答畫面；通關後會顯示任務完成兌獎畫面（測試任務 T000 亦會自動寫入線索）。"
                className="text-xs leading-relaxed text-[#b4cec2]"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              audioFX.unlock();
              audioFX.playTick();
              setErrorMsg(null);
              setScannerOpen(true);
            }}
            className="w-full min-h-[52px] px-4 py-3 rounded-xl pv-btn-brass font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.98]"
          >
            <Camera className="w-5 h-5 shrink-0" strokeWidth={2.2} aria-hidden="true" />
            <span>開啟相機掃描 QR Code</span>
          </button>
        </section>

        {/* Primary Manual Code Entry Fallback Card */}
        <section className={`rounded-2xl ${cardClass} pv-hero-plaque p-4 space-y-3.5`}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label
              htmlFor="puzzle-code-input"
              className="inline-flex items-center gap-1.5 text-sm font-extrabold text-gold-200"
            >
              <Keyboard className="w-4 h-4 text-gold-300 shrink-0" />
              <span>無法掃碼？手動輸入識別碼／編號</span>
            </label>
            <span className="text-[11px] font-medium text-[#9fbdb0]">大小寫、空格皆可</span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex items-stretch gap-2 min-w-0">
              <input
                ref={codeInputRef}
                id="puzzle-code-input"
                type="text"
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                className={`flex-1 w-full min-w-0 min-h-[52px] px-3.5 py-2.5 rounded-xl ${wellClass} border border-gold-500/40 focus:border-gold-300 focus:outline-none font-mono text-base font-bold tracking-wider text-white placeholder:font-sans placeholder:text-[#658779] placeholder:font-normal placeholder:text-sm select-text`}
              />
              <button
                type="submit"
                className="min-h-[52px] px-4 rounded-xl pv-btn-brass font-extrabold text-sm flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
              >
                <span>開始此題</span>
                <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={2.4} />
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="pv-pop-in rounded-xl bg-crimson-900/80 border border-rose-400/55 px-3.5 py-2.5 flex items-start gap-2 text-xs font-semibold text-rose-100 leading-snug"
              >
                <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
          </form>

          {showT000Entry && (
            <button
              type="button"
              onClick={() => {
                audioFX.unlock();
                if (isPlayerJailed && !isGmMode) {
                  setErrorMsg('🚨 你目前正在坐監封鎖期間，禁止進行任何任務。');
                  audioFX.playError();
                  return;
                }
                audioFX.playTick();
                const t000 = findPuzzleRouteByCode('T000');
                if (t000) onNavigate(t000.route);
              }}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold text-gold-200 flex items-center justify-between gap-2"
            >
              <span>🧪 開始測試任務 T000（1+1 全流程測試）</span>
              <ArrowRight className="w-3.5 h-3.5 text-gold-300 shrink-0" aria-hidden="true" />
            </button>
          )}
        </section>
      </div>

      {/* Connected 3-Step Expedition Flow Stepper */}
      <section aria-label="解謎流程" className={`rounded-2xl ${wellClass} px-3.5 py-3.5`}>
        <div className="grid grid-cols-3 gap-2 relative">
          <div
            aria-hidden="true"
            className="absolute top-[13px] left-[17%] right-[17%] h-px bg-gradient-to-r from-gold-500/40 via-gold-300/60 to-gold-500/40"
          />
          {[
            { num: '1', label: '掃碼／輸編號' },
            { num: '2', label: '限時作答' },
            { num: '3', label: '找關主領獎' },
          ].map((step) => (
            <div key={step.num} className="relative z-10 flex flex-col items-center gap-1.5 text-center">
              <span className="w-7 h-7 rounded-full bg-pine-900 border border-gold-400/60 text-gold-200 font-mono text-xs font-extrabold flex items-center justify-center shadow-sm">
                {step.num}
              </span>
              <span className="text-[11px] font-extrabold text-[#dfece6] whitespace-nowrap">{step.label}</span>
            </div>
          ))}
        </div>
      </section>

      <QrScannerModal
        open={scannerOpen}
        title="📷 掃描任務 QR Code"
        subtitle="對準實體題紙上的 QR Code，辨識成功後會自動關閉相機並直接進入該題任務。"
        manualPlaceholder="或手動貼上任務連結／識別碼（例：4rhf46、逃1-1、T000）…"
        fallbackHintLabel="改用手動輸入題目編號"
        onClose={() => setScannerOpen(false)}
        onSwitchToManual={() => {
          setScannerOpen(false);
          window.setTimeout(() => {
            codeInputRef.current?.focus();
          }, 60);
        }}
        onResult={(raw) => {
          resolveAndOpenCode(raw, true);
        }}
      />
    </div>
  );
};
