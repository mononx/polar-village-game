import React, { useEffect, useState } from 'react';
import { verifyCardAuthenticity, verifyIdentityWithSkill, type CardCheckResult } from '../data/cards';
import { audioFX } from '../lib/audio';
import { ShieldAlert, ShieldCheck, Eye, KeyRound, Hash, SlidersHorizontal, Lock } from 'lucide-react';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';

const VERIFIER_CD_STORAGE_KEY = 'polar_verifier_cd_until_v1';
const VERIFIER_CD_TOTAL_MS = 3000;

function readPersistedCooldown(): number {
  try {
    const raw = localStorage.getItem(VERIFIER_CD_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > Date.now() ? parsed : 0;
  } catch {
    return 0;
  }
}

function writePersistedCooldown(untilMs: number): void {
  try {
    if (untilMs > Date.now()) {
      localStorage.setItem(VERIFIER_CD_STORAGE_KEY, String(untilMs));
    } else {
      localStorage.removeItem(VERIFIER_CD_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export interface VerifierPageProps {
  twistUnlocked?: boolean;
}

type VerifiedCardResult = CardCheckResult & {
  checkedSerial: string;
};

export const VerifierPage: React.FC<VerifierPageProps> = ({ twistUnlocked = false }) => {
  const [mode, setMode] = useState<'auth' | 'identity' | 'physical'>('auth');
  const [serial, setSerial] = useState('');
  const [authKey, setAuthKey] = useState('');
  const [result, setResult] = useState<VerifiedCardResult | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState<number>(() => readPersistedCooldown());
  const [nowMs, setNowMs] = useState(() => Date.now());
  // Interactive physical-card split-glyph slider (-40..+40)
  const [sliderPos, setSliderPos] = useState(0);

  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now >= cooldownUntil) {
        window.clearInterval(id);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [cooldownUntil]);

  const cdRem = cooldownUntil > nowMs ? cooldownUntil - nowMs : 0;
  const cdPct = Math.min(100, Math.max(0, (cdRem / VERIFIER_CD_TOTAL_MS) * 100));

  const handleCheck = () => {
    if (cdRem > 0) return;
    audioFX.unlock();
    const checkedSerial = serial.trim().toUpperCase();
    const res =
      mode === 'auth'
        ? verifyCardAuthenticity(serial)
        : verifyIdentityWithSkill(serial, authKey);

    setResult({ ...res, checkedSerial });
    if (res.authentic) {
      audioFX.playPunch(true);
      navigator.vibrate?.(16);
    } else {
      audioFX.playError();
      navigator.vibrate?.([30, 40, 30]);
      const until = Date.now() + VERIFIER_CD_TOTAL_MS;
      setCooldownUntil(until);
      setNowMs(Date.now());
      writePersistedCooldown(until);
    }
  };

  const renderResultHeading = (res: VerifiedCardResult): string => {
    if (!res.authentic) {
      return res.authValid === false ? '授權密鑰無效' : '偽造假卡警報！';
    }
    if (res.faction === 'RED') {
      return twistUnlocked ? '紅隊・壞細路（聖誕惡魔爪牙）' : '紅隊陣營';
    }
    if (res.faction === 'BLUE') {
      return twistUnlocked ? '藍隊・好細路（洗心者）' : '藍隊陣營';
    }
    return '官方認證真卡 ✓';
  };

  const renderResultMessage = (res: VerifiedCardResult): string => {
    if (res.authentic && res.faction && twistUnlocked) {
      return res.faction === 'RED'
        ? `真身顯現：「${res.checkedSerial}」隸屬【紅隊・壞細路（聖誕惡魔爪牙）】。`
        : `真身顯現：「${res.checkedSerial}」隸屬【藍隊・好細路（洗心者）】。`;
    }
    return res.message;
  };

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';
  const alignedLeft = sliderPos <= -20;
  const alignedRight = sliderPos >= 20;

  return (
    <div className="max-w-lg mx-auto px-3.5 pt-4 pb-8 space-y-4">
      {/* Engraved ISO/IEC 7810 ID-1 Terminal Header */}
      <section className={`rounded-2xl ${cardClass} pv-hero-plaque p-5 text-center space-y-2.5 border border-gold-400/45`}>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/35 border border-gold-500/30 text-[10px] font-mono font-bold tracking-[0.18em] text-gold-300">
          <Lock className="w-3 h-3" />
          <span>ISO/IEC 7810 ID-1 數碼防偽校驗</span>
        </div>
        <h1 className="font-serif text-[25px] font-extrabold tracking-[0.12em] text-gold-200 leading-tight">
          證件防偽檢測器
        </h1>
        <ChristmasGarlandDivider twistUnlocked={twistUnlocked} />
        <p className="text-xs text-[#b4cec2] leading-relaxed">
          支援「驗出偽造假卡」及配合查驗技能卡進行「陣營查驗」
        </p>

        {/* Recessed Segmented Control */}
        <div className={`grid grid-cols-3 gap-1 p-1 rounded-xl ${wellClass}`}>
          {[
            { id: 'auth' as const, label: '驗出假卡' },
            { id: 'identity' as const, label: '查驗陣營' },
            { id: 'physical' as const, label: '實體對位法' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={mode === t.id}
              onClick={() => {
                audioFX.playTick();
                setMode(t.id);
                setResult(null);
              }}
              className={`min-h-[44px] py-2 px-1 rounded-lg text-xs font-extrabold transition-all active:scale-[0.97] ${
                mode === t.id
                  ? 'bg-gold-400 text-pine-950 shadow-sm'
                  : 'text-[#a5c1b5] hover:text-[#edf6f2]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>

      {mode !== 'physical' ? (
        <section className={`rounded-2xl ${cardClass} p-4 space-y-4`}>
          <div className="space-y-3.5">
            <div>
              <label
                htmlFor="verifier-serial-input"
                className="flex items-center gap-1.5 text-xs font-extrabold text-gold-300 mb-1.5"
              >
                <Hash className="w-3.5 h-3.5" />
                <span>臨時村民證／卡牌序號</span>
              </label>
              <input
                id="verifier-serial-input"
                type="text"
                value={serial}
                onChange={(e) => {
                  setSerial(e.target.value);
                  if (result) setResult(null);
                }}
                onKeyDown={(e) => e.key === 'Enter' && handleCheck()}
                placeholder="輸入證件或卡牌序號"
                autoComplete="off"
                className={`w-full min-h-[50px] px-3.5 py-3 rounded-xl ${wellClass} border border-gold-500/35 font-mono text-base font-bold uppercase text-white tracking-[0.14em] placeholder:font-sans placeholder:tracking-normal placeholder:font-normal placeholder:text-sm placeholder:text-[#658779] focus:outline-none focus:border-gold-300`}
              />
            </div>

            {mode === 'identity' && (
              <div className="pv-pop-in">
                <label
                  htmlFor="verifier-authkey-input"
                  className="flex items-center gap-1.5 text-xs font-extrabold text-gold-300 mb-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>查驗技能授權密鑰（情報紫袋技能卡專用）</span>
                </label>
                <input
                  id="verifier-authkey-input"
                  type="password"
                  value={authKey}
                  onChange={(e) => {
                    setAuthKey(e.target.value);
                    if (result) setResult(null);
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && handleCheck()}
                  placeholder="輸入技能卡授權密鑰"
                  autoComplete="off"
                  className={`w-full min-h-[50px] px-3.5 py-3 rounded-xl ${wellClass} border border-gold-500/35 font-mono text-base text-white tracking-widest placeholder:font-sans placeholder:tracking-normal placeholder:text-sm placeholder:text-[#658779] focus:outline-none focus:border-gold-300`}
                />
              </div>
            )}

            <div className="space-y-2">
              <button
                type="button"
                disabled={cdRem > 0}
                onClick={handleCheck}
                className="w-full min-h-[52px] py-3 px-4 rounded-xl pv-btn-brass font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-45"
              >
                {cdRem > 0 ? (
                  <span className="font-mono tabular-nums">
                    防窮舉冷卻中 {(cdRem / 1000).toFixed(1)}s
                  </span>
                ) : mode === 'auth' ? (
                  <>
                    <ShieldCheck className="w-4 h-4" strokeWidth={2.4} />
                    <span>立即驗證真偽</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-4 h-4" strokeWidth={2.4} />
                    <span>啟動陣營查驗</span>
                  </>
                )}
              </button>

              {cdRem > 0 && (
                <div className="h-1.5 w-full rounded-full bg-black/50 overflow-hidden border border-amber-400/30">
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 to-rose-400 transition-[width] duration-100 ease-linear"
                    style={{ width: `${cdPct}%` }}
                  />
                </div>
              )}
            </div>
          </div>

          {result && (
            <div
              role="status"
              className={`pv-pop-in rounded-2xl p-4 border-2 space-y-2 shadow-lg ${
                !result.authentic
                  ? 'bg-crimson-900/80 border-rose-400/80 text-rose-50'
                  : result.faction === 'RED'
                  ? 'bg-crimson-900/85 border-gold-400/85 text-rose-50'
                  : result.faction === 'BLUE'
                  ? 'bg-navy-900/90 border-sky-400/85 text-sky-50'
                  : 'bg-emerald-950/90 border-emerald-400/80 text-emerald-50'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-black/30 border border-white/15 flex items-center justify-center shrink-0">
                  {!result.authentic ? (
                    <ShieldAlert className="w-5 h-5 text-rose-300" />
                  ) : result.faction ? (
                    <Eye className="w-5 h-5 text-gold-300" />
                  ) : (
                    <ShieldCheck className="w-5 h-5 text-emerald-300" />
                  )}
                </div>
                <div className="font-serif font-extrabold text-base tracking-wide">
                  {renderResultHeading(result)}
                </div>
              </div>
              <p className="text-xs leading-relaxed opacity-95 pl-0.5">{renderResultMessage(result)}</p>
            </div>
          )}

          <div className={`rounded-xl ${wellClass} px-3.5 py-2.5 text-[11px] text-[#9ab7aa] space-y-1 leading-relaxed`}>
            <div>• 系統以單向雜湊比對官方清冊，不於前端明文暴露完整名單。</div>
            <div>• 驗證失敗將啟動 3 秒防窮舉冷卻，請核對證件編號與授權密鑰。</div>
          </div>
        </section>
      ) : (
        /* Interactive Physical Card Alignment Guide */
        <section className={`rounded-2xl ${cardClass} p-4 space-y-4`}>
          <div className="flex items-center gap-2 text-xs font-extrabold text-gold-300">
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span>雙金菱錯位暗紋對位模擬</span>
          </div>

          {twistUnlocked ? (
            <>
              <p className="text-xs text-[#d6e7e0] leading-relaxed">
                實體道具「證件防偽檢測器」採用雙金菱錯位暗紋設計：將「臨時村民證」底邊貼齊檢測卡頂邊，左右滑動對齊雙金菱 ◆ 即可拼合 <strong className="text-rose-300">RED</strong>（左槽）或 <strong className="text-sky-300">BLUE</strong>（右槽）金字真身。
              </p>

              <div className={`rounded-xl ${wellClass} p-3.5 space-y-3 overflow-hidden`}>
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className={alignedLeft ? 'text-rose-300' : 'text-[#8ea99d]'}>
                    {alignedLeft ? '◆ 已對齊左槽 RED' : '左槽對位區（RED）'}
                  </span>
                  <span className={alignedRight ? 'text-sky-300' : 'text-[#8ea99d]'}>
                    {alignedRight ? '已對齊右槽 BLUE ◆' : '右槽對位區（BLUE）'}
                  </span>
                </div>

                {/* Calibrated Inspection Window */}
                <div
                  className={`relative h-20 rounded-xl bg-[#040c09] border flex items-center justify-center overflow-hidden transition-colors ${
                    alignedLeft
                      ? 'border-rose-400/75'
                      : alignedRight
                      ? 'border-sky-400/75'
                      : 'border-gold-500/35'
                  }`}
                >
                  {/* Fixed center diamond reticle markers */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 top-1 flex justify-between px-4 text-[10px] font-mono text-gold-400/45"
                  >
                    <span>◆ -20</span>
                    <span>0</span>
                    <span>+20 ◆</span>
                  </div>
                  <div
                    style={{ transform: `translateX(${(sliderPos * 0.35).toFixed(1)}%)` }}
                    className={`transition-transform duration-75 font-mono text-xl sm:text-2xl font-extrabold tracking-[0.16em] sm:tracking-[0.22em] whitespace-nowrap ${
                      alignedLeft
                        ? 'text-rose-200'
                        : alignedRight
                        ? 'text-sky-200'
                        : 'text-gold-300/85'
                    }`}
                  >
                    {alignedLeft ? '◆ R E D ◆' : alignedRight ? '◆ B L U E ◆' : '▚ ▞ ▚ ▞ ▚'}
                  </div>
                </div>

                <input
                  type="range"
                  aria-label="左右滑動體驗雙金菱實體對位"
                  min={-40}
                  max={40}
                  value={sliderPos}
                  onChange={(e) => setSliderPos(Number(e.target.value))}
                  className="w-full h-11 accent-[#dfb860] cursor-pointer"
                />
                <div className="text-center text-[11px] text-gold-300/90 font-semibold">
                  左右拖動滑桿至兩端槽位，體驗暗紋拼合效果
                </div>
              </div>
            </>
          ) : (
            <>
              <p className="text-xs text-[#d6e7e0] leading-relaxed">
                將村民證底邊貼齊檢測卡頂邊，對齊雙金菱 ◆ 驗證官方暗紋。左右滑動至對應對位槽即可辨識隱藏防偽刻紋。
              </p>

              <div className={`rounded-xl ${wellClass} p-3.5 space-y-3 overflow-hidden`}>
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className={alignedLeft ? 'text-gold-200' : 'text-[#8ea99d]'}>
                    {alignedLeft ? '◆ 左槽對位完成' : '◀ 左槽對位區'}
                  </span>
                  <span className={alignedRight ? 'text-gold-200' : 'text-[#8ea99d]'}>
                    {alignedRight ? '右槽對位完成 ◆' : '右槽對位區 ▶'}
                  </span>
                </div>

                <div
                  className={`relative h-20 rounded-xl bg-[#040c09] border flex items-center justify-center overflow-hidden transition-colors ${
                    alignedLeft || alignedRight ? 'border-gold-300/80' : 'border-gold-500/35'
                  }`}
                >
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 top-1 flex justify-between px-4 text-[10px] font-mono text-gold-400/45"
                  >
                    <span>◆ -20</span>
                    <span>0</span>
                    <span>+20 ◆</span>
                  </div>
                  <div
                    style={{ transform: `translateX(${(sliderPos * 0.35).toFixed(1)}%)` }}
                    className="transition-transform duration-75 font-mono text-xl sm:text-2xl font-extrabold tracking-[0.16em] sm:tracking-[0.22em] whitespace-nowrap text-gold-200"
                  >
                    {alignedLeft ? '◆ 左槽暗紋 ◆' : alignedRight ? '◆ 右槽暗紋 ◆' : '▚ ▞ ▚ ▞ ▚'}
                  </div>
                </div>

                <input
                  type="range"
                  aria-label="左右滑動模擬官方暗紋對位"
                  min={-40}
                  max={40}
                  value={sliderPos}
                  onChange={(e) => setSliderPos(Number(e.target.value))}
                  className="w-full h-11 accent-[#dfb860] cursor-pointer"
                />
                <div className="text-center text-[11px] text-gold-300/90 font-semibold">
                  左右拖動滑桿模擬「雙金菱 ◆ 官方暗紋」對位效果
                </div>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
};
