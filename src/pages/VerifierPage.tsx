import React, { useEffect, useState } from 'react';
import { verifyCardAuthenticity, verifyIdentityWithSkill, type CardCheckResult } from '../data/cards';
import { audioFX } from '../lib/audio';
import { ShieldAlert, ShieldCheck, Eye } from 'lucide-react';

const VERIFIER_CD_STORAGE_KEY = 'polar_verifier_cd_until_v1';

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

export const VerifierPage: React.FC<VerifierPageProps> = ({ twistUnlocked = false }) => {
  const [mode, setMode] = useState<'auth' | 'identity' | 'physical'>('auth');
  const [serial, setSerial] = useState('');
  const [authKey, setAuthKey] = useState('');
  const [result, setResult] = useState<CardCheckResult | null>(null);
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

  const handleCheck = () => {
    if (cdRem > 0) return;
    audioFX.unlock();
    const res =
      mode === 'auth'
        ? verifyCardAuthenticity(serial)
        : verifyIdentityWithSkill(serial, authKey);

    setResult(res);
    if (res.authentic) {
      audioFX.playPunch(true);
      navigator.vibrate?.(16);
    } else {
      audioFX.playError();
      navigator.vibrate?.([30, 40, 30]);
      const until = Date.now() + 3000;
      setCooldownUntil(until);
      setNowMs(Date.now());
      writePersistedCooldown(until);
    }
  };

  const renderResultHeading = (res: CardCheckResult): string => {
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

  const renderResultMessage = (res: CardCheckResult): string => {
    if (res.authentic && res.faction && twistUnlocked) {
      const norm = serial.trim().toUpperCase();
      return res.faction === 'RED'
        ? `真身顯現：「${norm}」隸屬【紅隊・壞細路（聖誕惡魔爪牙）】。`
        : `真身顯現：「${norm}」隸屬【藍隊・好細路（洗心者）】。`;
    }
    return res.message;
  };

  return (
    <div className="max-w-lg mx-auto px-4 pt-5 pb-8 space-y-5">
      {/* Luxury ID Verifier Header (Matches Official 極地山村_證件防偽檢測器.png) */}
      <section className="rounded-2xl pv-gold-card p-5 text-center space-y-2.5 border-2 border-gold-400/55">
        <div className="text-[11px] font-mono tracking-[0.2em] text-gold-400">
          ISO/IEC 7810 ID-1 數碼防偽校驗系統
        </div>
        <h1 className="text-2xl font-extrabold tracking-widest text-gold-200">證件防偽檢測器</h1>
        <div className="pv-gold-divider" />
        <p className="text-xs text-[#a5c1b5]">
          支援「驗出偽造假卡」及配合查驗技能卡進行「陣營查驗」
        </p>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1.5 pt-2">
          {[
            { id: 'auth' as const, label: '驗出假卡' },
            { id: 'identity' as const, label: '查驗陣營' },
            { id: 'physical' as const, label: '實體對位法' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setMode(t.id);
                setResult(null);
              }}
              className={`py-2 rounded-xl text-xs font-bold border transition-colors ${
                mode === t.id
                  ? 'bg-gold-400 text-pine-950 border-gold-300'
                  : 'bg-pine-950/80 text-[#a5c1b5] border-gold-500/25'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>

      {mode !== 'physical' ? (
        <section className="rounded-2xl pv-gold-card p-4 space-y-4">
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-gold-300 mb-1.5">
                臨時村民證／卡牌序號
              </label>
              <input
                type="text"
                value={serial}
                onChange={(e) => setSerial(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCheck()}
                placeholder="輸入證件或卡牌序號"
                autoComplete="off"
                className="w-full px-3.5 py-3 rounded-xl bg-pine-950 border border-gold-500/40 font-mono text-sm uppercase text-white tracking-wider focus:outline-none focus:border-gold-300"
              />
            </div>

            {mode === 'identity' && (
              <div>
                <label className="block text-xs font-bold text-gold-300 mb-1.5">
                  查驗技能授權密鑰（情報紫袋技能卡專用）
                </label>
                <input
                  type="password"
                  value={authKey}
                  onChange={(e) => setAuthKey(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCheck()}
                  placeholder="輸入技能卡授權密鑰"
                  autoComplete="off"
                  className="w-full px-3.5 py-3 rounded-xl bg-pine-950 border border-gold-500/40 font-mono text-sm text-white tracking-wider focus:outline-none focus:border-gold-300"
                />
              </div>
            )}

            <button
              type="button"
              disabled={cdRem > 0}
              onClick={handleCheck}
              className="w-full py-3.5 rounded-xl font-extrabold text-sm text-pine-950 bg-gradient-to-b from-gold-300 to-gold-500 disabled:opacity-45 active:scale-[0.98]"
            >
              {cdRem > 0
                ? `防窮舉冷卻中 ${(cdRem / 1000).toFixed(1)}s`
                : mode === 'auth'
                ? '🛡 立即驗證真偽'
                : '👁 啟動陣營查驗'}
            </button>
          </div>

          {result && (
            <div
              className={`pv-pop-in rounded-xl p-4 border-2 space-y-2 ${
                !result.authentic
                  ? 'bg-crimson-900/75 border-rose-400 text-rose-100'
                  : result.faction === 'RED'
                  ? 'bg-crimson-900/85 border-gold-400 text-rose-100'
                  : result.faction === 'BLUE'
                  ? 'bg-navy-900/90 border-sky-400 text-sky-100'
                  : 'bg-emerald-950/85 border-emerald-400 text-emerald-100'
              }`}
            >
              <div className="flex items-center gap-2 font-extrabold text-base">
                {!result.authentic ? (
                  <ShieldAlert className="w-5 h-5 text-rose-300 shrink-0" />
                ) : result.faction ? (
                  <Eye className="w-5 h-5 text-gold-300 shrink-0" />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-emerald-300 shrink-0" />
                )}
                <span>{renderResultHeading(result)}</span>
              </div>
              <p className="text-xs leading-relaxed opacity-95">{renderResultMessage(result)}</p>
            </div>
          )}

          <div className="rounded-xl bg-pine-950/75 border border-pine-800 p-3 text-[11px] text-[#8ea99d] space-y-1">
            <div>• 系統以單向雜湊比對官方清冊，不於前端明文暴露完整名單。</div>
            <div>• 驗證失敗將啟動防窮舉冷卻，請先確認證件編號與技能授權密鑰。</div>
          </div>
        </section>
      ) : (
        /* Interactive Physical Card Alignment Guide */
        <section className="rounded-2xl pv-gold-card p-4 space-y-4">
          {twistUnlocked ? (
            <>
              <div className="text-xs text-[#c7ddd3] leading-relaxed">
                實體道具「證件防偽檢測器」採用雙金菱錯位暗紋設計：將「臨時村民證」底邊貼齊檢測卡頂邊，左右滑動對齊雙金菱 ◆ 即可拼合 <strong className="text-rose-300">RED</strong>（左槽）或 <strong className="text-sky-300">BLUE</strong>（右槽）金字真身！
              </div>

              <div className="rounded-xl bg-pine-950 border border-gold-500/50 p-3 space-y-2 overflow-hidden">
                <div className="text-center text-[11px] text-gold-300 font-bold">
                  拖動下方滑桿體驗「左槽 RED / 右槽 BLUE」實體對位效果
                </div>
                <div className="relative h-16 rounded-lg bg-[#05110d] border border-gold-500/35 flex items-center justify-center overflow-hidden">
                  <div
                    style={{ transform: `translateX(${sliderPos}%)` }}
                    className="transition-transform duration-75 font-mono text-3xl font-extrabold tracking-[0.28em] text-gold-300"
                  >
                    {sliderPos <= -20 ? '◆ R E D ◆' : sliderPos >= 20 ? '◆ B L U E ◆' : '▚ ▞ ▚ ▞ ▚'}
                  </div>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={40}
                  value={sliderPos}
                  onChange={(e) => setSliderPos(Number(e.target.value))}
                  className="w-full accent-[#dfb860]"
                />
                <div className="flex justify-between text-[11px] font-bold">
                  <span className="text-rose-300">◀ 左槽對位區（RED）</span>
                  <span className="text-sky-300">右槽對位區（BLUE）▶</span>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="text-xs text-[#c7ddd3] leading-relaxed">
                將村民證底邊貼齊檢測卡頂邊，對齊雙金菱 ◆ 驗證官方暗紋。左右滑動至對應對位槽即可辨識隱藏防偽刻紋。
              </div>

              <div className="rounded-xl bg-pine-950 border border-gold-500/50 p-3 space-y-2 overflow-hidden">
                <div className="text-center text-[11px] text-gold-300 font-bold">
                  拖動下方滑桿模擬「雙金菱 ◆ 官方暗紋」對位效果
                </div>
                <div className="relative h-16 rounded-lg bg-[#05110d] border border-gold-500/35 flex items-center justify-center overflow-hidden">
                  <div
                    style={{ transform: `translateX(${sliderPos}%)` }}
                    className="transition-transform duration-75 font-mono text-2xl font-extrabold tracking-[0.22em] text-gold-300"
                  >
                    {sliderPos <= -20
                      ? '◆ 左槽暗紋 ◆'
                      : sliderPos >= 20
                      ? '◆ 右槽暗紋 ◆'
                      : '▚ ▞ ▚ ▞ ▚'}
                  </div>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={40}
                  value={sliderPos}
                  onChange={(e) => setSliderPos(Number(e.target.value))}
                  className="w-full accent-[#dfb860]"
                />
                <div className="flex justify-between text-[11px] font-bold text-[#a5c1b5]">
                  <span>◀ 左槽對位區</span>
                  <span>右槽對位區 ▶</span>
                </div>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
};
