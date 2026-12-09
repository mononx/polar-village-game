import React, { useState } from 'react';
import {
  ASYMMETRIC_CONTROL_TABLE,
  INITIAL_CHECKPOINTS,
  SPECIAL_LOCATIONS,
} from '../data/lore';
import { verifyTwistCode } from '../lib/prng';
import { audioFX } from '../lib/audio';
import { Lock, MapPin, Sparkles, Unlock } from 'lucide-react';

interface HomePageProps {
  twistUnlocked: boolean;
  onUnlockTwist: () => void;
  onRelockTwist: () => void;
  onNavigate: (hash: string) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  twistUnlocked,
  onUnlockTwist,
  onRelockTwist,
  onNavigate,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [codeErr, setCodeErr] = useState(false);

  const handleTwistSubmit = () => {
    audioFX.unlock();
    if (verifyTwistCode(codeInput)) {
      setCodeErr(false);
      setCodeInput('');
      audioFX.playTwistReveal();
      navigator.vibrate?.([30, 40, 80]);
      onUnlockTwist();
    } else {
      setCodeErr(true);
      audioFX.playError();
    }
  };

  return (
    <div className="max-w-lg mx-auto px-4 pt-5 pb-8 space-y-5">
      {/* Luxury Polar Village Banner (Matches Official Emerald & Gold ID Card) */}
      <section className="rounded-2xl pv-gold-card p-5 text-center space-y-3 relative overflow-hidden">
        <div className="text-xs font-bold tracking-[0.22em] text-gold-400">
          中大棋會・聖誕聯歡大型戶外實境解謎
        </div>
        <h1 className="text-3xl font-extrabold tracking-wider text-gold-200">聖誕極地山村</h1>
        <div className="pv-gold-divider" />
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold border bg-pine-950/80 border-gold-500/40 text-gold-300">
          <span>{twistUnlocked ? '🔥' : '❄'}</span>
          <span>
            {twistUnlocked ? '階段三至四・真相已解封（紅藍終局對決）' : '階段一至二・失憶探索期（公開手冊）'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-2">
          <button
            type="button"
            onClick={() => onNavigate('#/puzzles')}
            className="py-3 px-3 rounded-xl font-extrabold text-sm text-pine-950 bg-gradient-to-b from-gold-300 to-gold-500 shadow-lg active:scale-[0.98]"
          >
            🧩 進入網頁謎題
          </button>
          <button
            type="button"
            onClick={() => onNavigate('#/verify')}
            className="py-3 px-3 rounded-xl font-bold text-sm text-gold-200 bg-pine-900 border border-gold-500/45 active:scale-[0.98]"
          >
            🛡 證件防偽檢測
          </button>
        </div>
      </section>

      {/* Story Section: Public R1-2 vs Midgame Twist R3-4 */}
      {!twistUnlocked ? (
        <section className="rounded-2xl pv-gold-card p-4 space-y-3">
          <h2 className="text-base font-extrabold text-gold-300 flex items-center gap-2">
            <Sparkles className="w-4 h-4" />
            <span>公開世界觀背景</span>
          </h2>
          <p className="text-xs leading-relaxed text-[#d7e6df]">
            你們一覺醒來全數失憶，發現自己被困於與世隔絕的<strong className="text-gold-200">「極地山村」</strong>。
            傳說山村由冷酷的「血腥老翁」統治，每逢入夜，長有鹿角的恐怖<strong className="text-rose-300">「溫迪哥部隊」</strong>便會傾巢而出巡邏村落，捕殺流落街頭之人。
          </p>
          <p className="text-xs leading-relaxed text-[#b5cdc3]">
            日間（30 分鐘）探索中大校園 5 個據點破解謎題、賺取「薑餅幣」與技能卡；黃昏（8 分鐘）於煙囪屋暗拍搶奪每屋僅 4 席的安全床位；夜間（10 分鐘）避開溫迪哥部隊「1x 閃光燈拍照＋叫名」追捕——設法尋回失去的記憶並找出逃離山村的方法！
          </p>

          <div className="rounded-xl bg-pine-950/90 border border-gold-500/35 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-gold-300">
              <Lock className="w-3.5 h-3.5" />
              <span>中場反轉解封暗號（Round 2 完結後由司令台廣播）</span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleTwistSubmit()}
                placeholder="輸入司令台廣播暗號（如 AWAKEN）"
                className="flex-1 px-3 py-2 rounded-lg bg-pine-900 border border-gold-500/40 font-mono text-xs text-white focus:outline-none focus:border-gold-300"
              />
              <button
                type="button"
                onClick={handleTwistSubmit}
                className="px-4 py-2 rounded-lg bg-gold-400 text-pine-950 text-xs font-extrabold shrink-0"
              >
                解封
              </button>
            </div>
            {codeErr && <div className="text-xs text-rose-400 font-semibold">暗號不符，請留意司令台單向廣播群組！</div>}
          </div>
        </section>
      ) : (
        <section className="rounded-2xl bg-[#180d17]/95 border border-rose-500/45 p-4 space-y-4 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-rose-300 flex items-center gap-2 min-w-0">
              <Unlock className="w-4 h-4 shrink-0" />
              <span>㊙️ 中場反轉・極地惡童感化村真相</span>
            </h2>
            <button
              type="button"
              onClick={onRelockTwist}
              className="text-[11px] px-2.5 py-1 rounded bg-white/10 text-[#c9b7c5] whitespace-nowrap shrink-0"
            >
              切回 R1–2
            </button>
          </div>

          <div className="space-y-2 text-xs leading-relaxed text-[#ecdce6]">
            <p>
              「極地山村」實為聖誕老人設立的<strong className="text-gold-300">「極地惡童感化村」</strong>，專門收容史上最頑劣的「壞細路」。「溫迪哥部隊」實為忠心耿耿的神聖馴鹿巡邏隊；你們日間破解機關，其實一直在破壞鎮壓惡魔的結界！
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="rounded-xl bg-crimson-900/75 border border-rose-500/60 p-2.5">
                <div className="font-extrabold text-rose-200">紅隊・壞細路（20人）</div>
                <div className="text-[11px] text-rose-100/85 mt-0.5">
                  拉低據點結界（−）並搶奪 Round 4 大學站「極地雪橇」座位逃離山村！
                </div>
              </div>
              <div className="rounded-xl bg-navy-900/85 border border-sky-400/60 p-2.5">
                <div className="font-extrabold text-sky-200">藍隊・好細路（10人）</div>
                <div className="text-[11px] text-sky-100/85 mt-0.5">
                  少數派洗心者：加固據點封印（＋），守住 ≥3 個據點即可全員勝利！
                </div>
              </div>
            </div>
          </div>

          {/* Asymmetric Control Efficiency Table */}
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-gold-300">Round 3–4 暗箱封印佔點效率表（各據點由 +1 起步，範圍 −5 至 +5）</div>
            <div className="space-y-1">
              {ASYMMETRIC_CONTROL_TABLE.map((row) => (
                <div key={row.role} className="rounded-lg bg-black/35 border border-white/10 p-2 text-xs">
                  <div className="flex items-center justify-between font-bold">
                    <span className="text-gold-200">{row.role}</span>
                    <span className="font-mono text-emerald-300">{row.effect}</span>
                  </div>
                  <div className="text-[11px] text-[#cbb8c6] mt-0.5">
                    消耗：{row.cost}｜{row.note}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Round 4 Sled Seats */}
          <div className="rounded-xl bg-black/40 border border-gold-500/35 p-3 space-y-1.5 text-xs">
            <div className="font-bold text-gold-300">🛷 Round 4 大學站「極地雪橇」登車規則</div>
            <div className="text-[#dfd0da]">
              驗票門檻：出示 <strong>2 件雪橇部件</strong>（每缺 1 件可以 <strong>8 枚薑餅幣</strong>折抵，全無部件需 16 幣）。
            </div>
            <div className="grid grid-cols-4 gap-1 text-center font-mono text-[11px] pt-1">
              <div className="rounded bg-white/5 p-1.5"><div className="text-[#a895a3]">紅0點</div><div className="font-bold text-gold-300">3 席</div></div>
              <div className="rounded bg-white/5 p-1.5"><div className="text-[#a895a3]">紅1點</div><div className="font-bold text-gold-300">8 席</div></div>
              <div className="rounded bg-white/5 p-1.5"><div className="text-[#a895a3]">紅2點</div><div className="font-bold text-gold-300">14 席</div></div>
              <div className="rounded bg-crimson-800/70 p-1.5"><div className="text-rose-200">紅≥3點</div><div className="font-bold text-white">無限</div></div>
            </div>
          </div>
        </section>
      )}

      {/* CUHK 5 Checkpoints & Official Shortcuts */}
      <section className="rounded-2xl pv-gold-card p-4 space-y-3">
        <h2 className="text-base font-extrabold text-gold-300 flex items-center gap-2">
          <MapPin className="w-4 h-4" />
          <span>極地山村輿圖（中大 5 據點與設施）</span>
        </h2>
        <div className="space-y-1.5 text-xs">
          {INITIAL_CHECKPOINTS.map((cp) => (
            <div key={cp.id} className="rounded-xl bg-pine-950/80 border border-pine-700/80 px-3 py-2 flex items-start justify-between gap-2">
              <div>
                <div className="font-bold text-[#edf6f2]">{cp.name}</div>
                <div className="text-[#9bb8ab] mt-0.5">{cp.location}</div>
              </div>
              {cp.id <= 2 && (
                <span className="px-2 py-0.5 rounded bg-gold-500/20 border border-gold-400/50 text-[10px] font-bold text-gold-300 shrink-0">
                  上山 +1 幣
                </span>
              )}
            </div>
          ))}
          {SPECIAL_LOCATIONS.map((loc) => (
            <div key={loc.name} className="rounded-xl bg-pine-900/90 border border-gold-500/35 px-3 py-2">
              <div className="font-bold text-gold-200">{loc.name}</div>
              <div className="text-[#b5cdc3]">{loc.location}</div>
              <div className="text-[11px] text-[#8ea99d] mt-0.5">{loc.note}</div>
            </div>
          ))}
        </div>

        <div className="rounded-xl bg-pine-950/75 border border-pine-800 p-3 text-xs text-[#a5c1b5] space-y-1">
          <div><strong className="text-gold-300">校巴禁令：</strong>全程嚴禁乘搭校巴。</div>
          <div><strong className="text-gold-300">官方捷徑：</strong>小橋流水、龐萬倫－蒙民偉電梯線、五低－保健梯（日間全面開放，夜間封鎖）。</div>
          <div><strong className="text-gold-300">棄權懲罰：</strong>謎題逾時無懲罰；中途自願放棄離場須強制領取 1 張「煤炭卡」。</div>
        </div>
      </section>
    </div>
  );
};
