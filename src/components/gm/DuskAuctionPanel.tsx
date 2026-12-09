import React, { useEffect, useMemo, useState } from 'react';
import { INITIAL_CHECKPOINTS } from '../../data/lore';
import { summarizeDuskAuction, type DuskHouseRecord } from '../../data/handbook';
import { audioFX } from '../../lib/audio';
import { Copy, RotateCcw } from 'lucide-react';

const DUSK_STORAGE_KEY = 'polar_gm_dusk_auctions_v2';

type NightKey = 'n1' | 'n2' | 'n3';

type AllNightsState = Record<NightKey, { bedsPerHouse: number; houses: DuskHouseRecord[] }>;

function createDefaultNight(beds = 4): { bedsPerHouse: number; houses: DuskHouseRecord[] } {
  return {
    bedsPerHouse: beds,
    houses: INITIAL_CHECKPOINTS.map((cp) => ({
      id: cp.id,
      name: `煙囪屋 ${cp.id}`,
      attendance: 0,
      minBid: 0,
      beds,
    })),
  };
}

function createDefaultAllNights(): AllNightsState {
  return {
    n1: createDefaultNight(4),
    n2: createDefaultNight(4),
    n3: createDefaultNight(4),
  };
}

export const DuskAuctionPanel: React.FC = () => {
  const [activeNight, setActiveNight] = useState<NightKey>('n1');
  const [nights, setNights] = useState<AllNightsState>(() => {
    try {
      const raw = localStorage.getItem(DUSK_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as AllNightsState;
    } catch {
      // ignore
    }
    return createDefaultAllNights();
  });
  const [copiedMsg, setCopiedMsg] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(DUSK_STORAGE_KEY, JSON.stringify(nights));
    } catch {
      // ignore
    }
  }, [nights]);

  const current = nights[activeNight];
  const summary = useMemo(() => summarizeDuskAuction(current.houses, 30), [current.houses]);

  const nightLabel =
    activeNight === 'n1' ? '第一晚 (Round 1)' : activeNight === 'n2' ? '第二晚 (Round 2)' : '第三晚 (Round 3 終夜)';

  const setBedsPerHouse = (beds: number) => {
    audioFX.playTick();
    setNights((prev) => ({
      ...prev,
      [activeNight]: {
        bedsPerHouse: beds,
        houses: prev[activeNight].houses.map((h) => ({ ...h, beds })),
      },
    }));
  };

  const adjustHouse = (id: number, field: 'attendance' | 'minBid', delta: number) => {
    audioFX.playTick();
    setNights((prev) => ({
      ...prev,
      [activeNight]: {
        ...prev[activeNight],
        houses: prev[activeNight].houses.map((h) =>
          h.id === id ? { ...h, [field]: Math.max(0, h[field] + delta) } : h,
        ),
      },
    }));
  };

  const resetCurrentNight = () => {
    audioFX.playTick();
    setNights((prev) => ({
      ...prev,
      [activeNight]: createDefaultNight(prev[activeNight].bedsPerHouse),
    }));
  };

  const copyMarketBroadcast = async () => {
    audioFX.playTick();
    const lines = current.houses.map(
      (h) =>
        `• 煙囪屋 ${h.id}：到場 ${h.attendance} 人（入住 ${Math.min(h.attendance, h.beds)}/${h.beds} 席）｜最低成交價 ${h.minBid} 薑餅幣`,
    );
    const text =
      `🌅【極地山村・${nightLabel} 破曉市場透明化廣播】\n` +
      lines.join('\n') +
      `\n📊 全場入住 ${summary.totalHoused} 人｜預估夜逃 ${summary.estimatedRoaming} 人｜均價 ${summary.avgMinBid} 幣`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg('已複製破曉市場行情廣播，可直接貼到群組！');
    } catch {
      setCopiedMsg(text);
    }
    setTimeout(() => setCopiedMsg(''), 3500);
  };

  return (
    <section className="space-y-3">
      {/* Night Selector + Beds Toggle */}
      <div className="rounded-2xl pv-gold-card p-3.5 space-y-3">
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'n1', label: '🔥 第 1 晚 (R1)' },
              { id: 'n2', label: '🔥 第 2 晚 (R2)' },
              { id: 'n3', label: '🔥 第 3 晚 (R3)' },
            ] as const
          ).map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => {
                audioFX.playTick();
                setActiveNight(n.id);
              }}
              className={`min-h-[40px] py-2 rounded-xl text-xs font-extrabold border ${
                activeNight === n.id
                  ? 'bg-gold-400 text-pine-950 border-gold-200'
                  : 'bg-pine-950/80 text-[#c7dbd2] border-gold-500/25'
              }`}
            >
              {n.label}
            </button>
          ))}
        </div>

        {/* Beds per house toggle (Standard 4 vs Omen "結界搖動" 3) */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-[#a5c1b5] font-bold">每屋床位上限：</span>
          <div className="flex gap-1.5">
            {[4, 3].map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setBedsPerHouse(b)}
                className={`px-3 py-1 rounded-lg text-xs font-bold border ${
                  current.bedsPerHouse === b
                    ? 'bg-emerald-500 text-pine-950 border-emerald-300'
                    : 'bg-pine-950 text-[#9bb8ab] border-white/15'
                }`}
              >
                {b === 4 ? '標準 4 席' : '噩兆 3 席'}
              </button>
            ))}
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-4 gap-1.5 text-center">
          <div className="rounded-xl bg-black/40 border border-white/10 p-2">
            <div className="text-[10px] text-[#9bb8ab]">總到場</div>
            <div className="font-mono text-base font-extrabold text-white">{summary.totalAttendance}</div>
          </div>
          <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/35 p-2">
            <div className="text-[10px] text-emerald-300">成功入住</div>
            <div className="font-mono text-base font-extrabold text-emerald-200">{summary.totalHoused}</div>
          </div>
          <div className="rounded-xl bg-crimson-900/65 border border-rose-500/40 p-2">
            <div className="text-[10px] text-rose-200">預估夜逃</div>
            <div className="font-mono text-base font-extrabold text-rose-100">{summary.estimatedRoaming}</div>
          </div>
          <div className="rounded-xl bg-black/40 border border-gold-500/35 p-2">
            <div className="text-[10px] text-gold-300">最低均價</div>
            <div className="font-mono text-base font-extrabold text-gold-200">{summary.avgMinBid}</div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void copyMarketBroadcast()}
          className="w-full min-h-[44px] py-2.5 rounded-xl bg-gradient-to-b from-gold-300 to-gold-500 text-pine-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow"
        >
          <Copy className="w-4 h-4" />
          <span>一鍵複製【{nightLabel}】破曉市場行情廣播</span>
        </button>
        {copiedMsg && <div className="text-xs text-emerald-300 font-bold text-center">{copiedMsg}</div>}
      </div>

      {/* 5 Chimney House Tactile Counters */}
      {current.houses.map((h) => {
        const housed = Math.min(h.attendance, h.beds);
        const rejected = Math.max(0, h.attendance - h.beds);
        return (
          <div key={h.id} className="rounded-2xl pv-gold-card p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-extrabold text-sm text-gold-200">🏠 {h.name}</div>
                <div className="text-[11px] text-[#8ea99d]">
                  {INITIAL_CHECKPOINTS[h.id - 1]?.location}
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-lg text-[11px] font-mono font-bold border ${
                  rejected > 0
                    ? 'bg-crimson-900/70 border-rose-400/50 text-rose-100'
                    : 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                }`}
              >
                入住 {housed}/{h.beds}｜落選 {rejected}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {/* Attendance Stepper */}
              <div className="rounded-xl bg-black/35 border border-white/10 p-2 space-y-1.5">
                <div className="text-[11px] font-bold text-[#a5c1b5] text-center">到場人數</div>
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => adjustHouse(h.id, 'attendance', -1)}
                    className="w-10 h-10 rounded-lg bg-pine-800 text-white font-extrabold text-lg active:scale-95"
                  >
                    −
                  </button>
                  <span className="font-mono text-xl font-extrabold text-white">{h.attendance}</span>
                  <button
                    type="button"
                    onClick={() => adjustHouse(h.id, 'attendance', 1)}
                    className="w-10 h-10 rounded-lg bg-gold-400 text-pine-950 font-extrabold text-lg active:scale-95"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Min Bid Stepper */}
              <div className="rounded-xl bg-black/35 border border-white/10 p-2 space-y-1.5">
                <div className="text-[11px] font-bold text-gold-300 text-center">最低成交價 (幣)</div>
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => adjustHouse(h.id, 'minBid', -1)}
                    className="w-10 h-10 rounded-lg bg-pine-800 text-white font-extrabold text-lg active:scale-95"
                  >
                    −
                  </button>
                  <span className="font-mono text-xl font-extrabold text-gold-200">{h.minBid}</span>
                  <button
                    type="button"
                    onClick={() => adjustHouse(h.id, 'minBid', 1)}
                    className="w-10 h-10 rounded-lg bg-gold-400 text-pine-950 font-extrabold text-lg active:scale-95"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })}

      <button
        type="button"
        onClick={resetCurrentNight}
        className="w-full py-2.5 rounded-xl bg-pine-900 border border-rose-500/40 text-xs font-bold text-rose-300 flex items-center justify-center gap-1.5"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        <span>清空【{nightLabel}】暗拍紀錄</span>
      </button>
    </section>
  );
};
