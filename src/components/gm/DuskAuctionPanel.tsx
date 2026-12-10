import React, { useEffect, useMemo, useState } from 'react';
import { INITIAL_CHECKPOINTS } from '../../data/lore';
import { summarizeDuskAuction, type DuskHouseRecord } from '../../data/handbook';
import { audioFX } from '../../lib/audio';
import { Copy, RotateCcw } from 'lucide-react';

const DUSK_STORAGE_KEY = 'polar_gm_dusk_auctions_v2';
const DUSK_ACTIVE_NIGHT_KEY = 'polar_gm_dusk_active_night_v1';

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

function loadActiveNight(): NightKey {
  try {
    const saved = localStorage.getItem(DUSK_ACTIVE_NIGHT_KEY);
    if (saved === 'n1' || saved === 'n2' || saved === 'n3') return saved;
  } catch {
    // ignore
  }
  return 'n1';
}

const NUMBER_INPUT_CLASS =
  'flex-1 min-w-0 h-11 px-0.5 rounded-lg bg-pine-950/90 border border-white/15 text-center font-mono text-lg font-extrabold focus:outline-none focus:border-gold-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

export const DuskAuctionPanel: React.FC = () => {
  const [activeNight, setActiveNight] = useState<NightKey>(loadActiveNight);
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
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(DUSK_ACTIVE_NIGHT_KEY, activeNight);
    } catch {
      // ignore
    }
    setConfirmReset(false);
  }, [activeNight]);

  useEffect(() => {
    try {
      localStorage.setItem(DUSK_STORAGE_KEY, JSON.stringify(nights));
    } catch {
      // ignore
    }
  }, [nights]);

  useEffect(() => {
    if (!confirmReset) return;
    const id = window.setTimeout(() => setConfirmReset(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmReset]);

  const current = nights[activeNight];
  const summary = useMemo(() => summarizeDuskAuction(current.houses, 30), [current.houses]);

  const nightLabel =
    activeNight === 'n1' ? '第一晚（第一回合）' : activeNight === 'n2' ? '第二晚（第二回合）' : '第三晚（第三回合）';
  const shortNightLabel = activeNight === 'n1' ? '第1晚' : activeNight === 'n2' ? '第2晚' : '第3晚';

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

  const setHouseValue = (id: number, field: 'attendance' | 'minBid', rawValue: string) => {
    const parsed = rawValue === '' ? 0 : Math.floor(Number(rawValue));
    const safeVal = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    setNights((prev) => ({
      ...prev,
      [activeNight]: {
        ...prev[activeNight],
        houses: prev[activeNight].houses.map((h) =>
          h.id === id ? { ...h, [field]: safeVal } : h,
        ),
      },
    }));
  };

  const handleResetTap = () => {
    if (!confirmReset) {
      audioFX.playWarningTick();
      setConfirmReset(true);
      return;
    }
    audioFX.playTick();
    setConfirmReset(false);
    setNights((prev) => ({
      ...prev,
      [activeNight]: createDefaultNight(prev[activeNight].bedsPerHouse),
    }));
  };

  const copyMarketBroadcast = async () => {
    audioFX.playTick();
    const lines = current.houses.map(
      (h) =>
        `• 煙囪屋 ${h.id}：到場 ${h.attendance} 人（已入住 ${Math.min(h.attendance, h.beds)}/${h.beds} 位）｜最低成交價 ${h.minBid} 薑餅幣`,
    );
    const text =
      `🌅【極地山村・${nightLabel} 破曉行情廣播】\n` +
      lines.join('\n') +
      `\n📊 全場已入住 ${summary.totalHoused} 人｜預計夜逃 ${summary.estimatedRoaming} 人｜最低均價 ${summary.avgMinBid} 幣`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg('已複製破曉行情廣播，可直接貼到群組！');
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
              { id: 'n1', label: '🔥 第1晚 R1' },
              { id: 'n2', label: '🔥 第2晚 R2' },
              { id: 'n3', label: '🔥 第3晚 R3' },
            ] as const
          ).map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => {
                audioFX.playTick();
                setActiveNight(n.id);
              }}
              className={`min-h-[44px] py-2 rounded-xl text-xs font-extrabold border whitespace-nowrap active:scale-[0.98] ${
                activeNight === n.id
                  ? 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                  : 'bg-pine-950/80 text-[#c7dbd2] border-gold-500/25'
              }`}
            >
              {n.label}
            </button>
          ))}
        </div>

        {/* Beds per house toggle */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-[#b5cdc3] font-bold whitespace-nowrap">每間煙囪屋床位：</span>
          <div className="flex gap-1.5">
            {[4, 3].map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setBedsPerHouse(b)}
                className={`min-h-[40px] px-2.5 py-1.5 rounded-xl text-xs font-extrabold border whitespace-nowrap active:scale-95 ${
                  current.bedsPerHouse === b
                    ? 'bg-emerald-500 text-pine-950 border-emerald-300 shadow'
                    : 'bg-pine-950 text-[#a5c1b5] border-white/15'
                }`}
              >
                {b === 4 ? '正常 4 位' : '減床事件 3 位'}
              </button>
            ))}
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-4 gap-1.5 text-center">
          <div className="rounded-xl bg-black/40 border border-white/10 p-2">
            <div className="text-[11px] text-[#9bb8ab]">總到場</div>
            <div className="font-mono text-base font-extrabold text-white">{summary.totalAttendance}</div>
          </div>
          <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/35 p-2">
            <div className="text-[11px] text-emerald-300">已入住</div>
            <div className="font-mono text-base font-extrabold text-emerald-200">{summary.totalHoused}</div>
          </div>
          <div className="rounded-xl bg-crimson-900/65 border border-rose-500/40 p-2">
            <div className="text-[11px] text-rose-200">預計夜逃</div>
            <div className="font-mono text-base font-extrabold text-rose-100">{summary.estimatedRoaming}</div>
          </div>
          <div className="rounded-xl bg-black/40 border border-gold-500/35 p-2">
            <div className="text-[11px] text-gold-300">最低均價</div>
            <div className="font-mono text-base font-extrabold text-gold-200">{summary.avgMinBid}</div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void copyMarketBroadcast()}
          className="w-full min-h-[44px] py-2.5 px-3 rounded-xl bg-gradient-to-b from-gold-300 to-gold-500 text-pine-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow whitespace-nowrap active:scale-[0.98]"
        >
          <Copy className="w-4 h-4 shrink-0" />
          <span>複製【{shortNightLabel}】破曉行情廣播</span>
        </button>
        {copiedMsg && <div className="text-xs text-emerald-300 font-bold text-center">{copiedMsg}</div>}
      </div>

      {/* 5 Chimney House Tactile Counters */}
      {current.houses.map((h) => {
        const housed = Math.min(h.attendance, h.beds);
        const rejected = Math.max(0, h.attendance - h.beds);
        return (
          <div key={h.id} className="rounded-2xl pv-gold-card p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-extrabold text-sm text-gold-200 truncate">🏠 {h.name}</div>
                <div className="text-[11px] text-[#9bb8ab] truncate">
                  {INITIAL_CHECKPOINTS[h.id - 1]?.location}
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-lg text-[11px] font-mono font-bold border whitespace-nowrap shrink-0 ${
                  rejected > 0
                    ? 'bg-crimson-900/70 border-rose-400/50 text-rose-100'
                    : 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                }`}
              >
                已入住 {housed}/{h.beds}｜落選 {rejected}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {/* Attendance Stepper */}
              <div className="rounded-xl bg-black/35 border border-white/10 p-1.5 space-y-1.5">
                <div className="text-[11px] font-bold text-[#a5c1b5] text-center">到場人數</div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`${h.name} 到場人數減 1`}
                    onClick={() => adjustHouse(h.id, 'attendance', -1)}
                    className="w-11 h-11 shrink-0 rounded-lg bg-pine-800 text-white font-extrabold text-lg active:scale-95 flex items-center justify-center"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    aria-label={`${h.name} 到場人數`}
                    value={h.attendance}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => setHouseValue(h.id, 'attendance', e.target.value)}
                    className={`${NUMBER_INPUT_CLASS} text-white`}
                  />
                  <button
                    type="button"
                    aria-label={`${h.name} 到場人數加 1`}
                    onClick={() => adjustHouse(h.id, 'attendance', 1)}
                    className="w-11 h-11 shrink-0 rounded-lg bg-gold-400 text-pine-950 font-extrabold text-lg active:scale-95 flex items-center justify-center"
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => adjustHouse(h.id, 'attendance', 5)}
                  className="w-full min-h-[36px] py-1 rounded-lg bg-gold-400/15 border border-gold-400/35 text-gold-200 font-mono text-xs font-extrabold active:scale-95"
                >
                  +5 人
                </button>
              </div>

              {/* Min Bid Stepper */}
              <div className="rounded-xl bg-black/35 border border-white/10 p-1.5 space-y-1.5">
                <div className="text-[11px] font-bold text-gold-300 text-center">最低成交價（幣）</div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`${h.name} 最低成交價減 1`}
                    onClick={() => adjustHouse(h.id, 'minBid', -1)}
                    className="w-11 h-11 shrink-0 rounded-lg bg-pine-800 text-white font-extrabold text-lg active:scale-95 flex items-center justify-center"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    aria-label={`${h.name} 最低成交價`}
                    value={h.minBid}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => setHouseValue(h.id, 'minBid', e.target.value)}
                    className={`${NUMBER_INPUT_CLASS} text-gold-200`}
                  />
                  <button
                    type="button"
                    aria-label={`${h.name} 最低成交價加 1`}
                    onClick={() => adjustHouse(h.id, 'minBid', 1)}
                    className="w-11 h-11 shrink-0 rounded-lg bg-gold-400 text-pine-950 font-extrabold text-lg active:scale-95 flex items-center justify-center"
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => adjustHouse(h.id, 'minBid', 5)}
                  className="w-full min-h-[36px] py-1 rounded-lg bg-gold-400/15 border border-gold-400/35 text-gold-200 font-mono text-xs font-extrabold active:scale-95"
                >
                  +5 幣
                </button>
              </div>
            </div>
          </div>
        );
      })}

      <button
        type="button"
        onClick={handleResetTap}
        className={`w-full min-h-[44px] py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 border transition-colors ${
          confirmReset
            ? 'bg-crimson-700 border-amber-300 text-white shadow'
            : 'bg-pine-900 border-rose-500/40 text-rose-300'
        }`}
      >
        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
        <span>{confirmReset ? '⚠️ 再點一次確認清空本晚紀錄' : `清空【${shortNightLabel}】暗拍紀錄`}</span>
      </button>
    </section>
  );
};
