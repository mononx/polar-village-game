import React, { useEffect, useState } from 'react';
import { verifyCardAuthenticity, verifyIdentityWithSkill, type CardCheckResult } from '../data/cards';
import { audioFX } from '../lib/audio';
import { ShieldAlert, ShieldCheck, Eye } from 'lucide-react';

export const VerifierPage: React.FC = () => {
  const [mode, setMode] = useState<'auth' | 'identity' | 'physical'>('auth');
  const [serial, setSerial] = useState('');
  const [authKey, setAuthKey] = useState('');
  const [result, setResult] = useState<CardCheckResult | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  // Interactive physical-card split-glyph slider (-50..+50)
  const [sliderPos, setSliderPos] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => window.clearInterval(id);
  }, []);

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
      setCooldownUntil(Date.now() + 3000);
    }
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
          支援「驗出偽造假卡」及配合查驗技能卡「提早揭露真實陣營」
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
                placeholder="輸入序號（Demo 真卡：PV-01 ~ PV-30）"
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
                  placeholder="輸入授權碼（Demo：SCAN-2026）"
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
                <span>
                  {!result.authentic
                    ? result.authValid === false
                      ? '授權密鑰無效'
                      : '偽造假卡警報！'
                    : result.faction === 'RED'
                    ? '紅隊・壞細路'
                    : result.faction === 'BLUE'
                    ? '藍隊・好細路'
                    : '官方認證真卡 ✓'}
                </span>
              </div>
              <p className="text-xs leading-relaxed opacity-95">{result.message}</p>
            </div>
          )}

          <div className="rounded-xl bg-pine-950/75 border border-pine-800 p-3 text-[11px] text-[#8ea99d] space-y-1">
            <div>• 系統以單向雜湊比對官方清冊，不於前端明文暴露完整名單。</div>
            <div>• Demo 測試卡號：<span className="font-mono text-gold-300">PV-01~PV-20</span>（紅隊）、<span className="font-mono text-sky-300">PV-21~PV-30</span>（藍隊）、<span className="font-mono text-rose-300">PV-99</span>（假卡）；授權碼：<span className="font-mono text-gold-300">SCAN-2026</span>。</div>
          </div>
        </section>
      ) : (
        /* Interactive Physical Card Alignment Guide (mirrors official PNG design!) */
        <section className="rounded-2xl pv-gold-card p-4 space-y-4">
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
        </section>
      )}
    </div>
  );
};
