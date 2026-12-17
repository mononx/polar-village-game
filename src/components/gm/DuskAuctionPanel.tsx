import React, { useEffect, useMemo, useRef, useState } from 'react';
import { INITIAL_CHECKPOINTS } from '../../data/lore';
import { summarizeDuskAuction, type DuskHouseRecord, type StaffRoleId } from '../../data/handbook';
import { audioFX } from '../../lib/audio';
import {
  publishDuskBedsUpdate,
  publishDuskHouseUpdate,
  resetCloudDuskNight,
  subscribeDuskAuctions,
  type CloudDuskAuctions,
  type DuskNightKey,
  type LiveConnectionStatus,
  type StaffCloudRole,
} from '../../lib/liveSync';
import { AlertTriangle, Cloud, Copy, Flame, Home, Lock, RotateCcw } from 'lucide-react';
import { OFFICIAL_PLAYER_COUNT } from '../../lib/playerConfig';

const DUSK_STORAGE_KEY = 'polar_gm_dusk_auctions_v2';
const DUSK_ACTIVE_NIGHT_KEY = 'polar_gm_dusk_active_night_v1';

type NightKey = DuskNightKey;
type HouseId = 1 | 2 | 3 | 4 | 5;

type AllNightsState = Record<NightKey, { bedsPerHouse: 3 | 4; houses: DuskHouseRecord[] }>;
type CloudHouseMetaMap = Record<
  NightKey,
  Partial<Record<HouseId, { updatedAtMs: number; updatedBy?: string }>>
>;

export interface DuskAuctionPanelProps {
  syncConfigured?: boolean;
  liveStatus?: LiveConnectionStatus;
  cloudRole?: StaffCloudRole;
  roleId?: StaffRoleId;
  roleShortTag?: string;
  serverTimeOffsetMs?: number;
  onOpenCloudLogin?: () => void;
  onToast?: (msg: string) => void;
}

function createDefaultNight(beds: 3 | 4 = 4): { bedsPerHouse: 3 | 4; houses: DuskHouseRecord[] } {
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

function createEmptyMetaMap(): CloudHouseMetaMap {
  return { n1: {}, n2: {}, n3: {} };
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

function formatHHMM(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  return new Date(ms).toTimeString().slice(0, 5);
}

const NUMBER_INPUT_CLASS =
  'flex-1 min-w-0 min-h-[44px] px-2 rounded-xl bg-pine-950/95 border border-gold-500/30 text-center font-mono tabular-nums text-lg font-extrabold focus:outline-none focus:border-gold-300 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

export const DuskAuctionPanel: React.FC<DuskAuctionPanelProps> = ({
  syncConfigured = false,
  liveStatus = 'unconfigured',
  cloudRole = 'none',
  roleId = 'command',
  roleShortTag = '總控',
  serverTimeOffsetMs = 0,
  onOpenCloudLogin,
  onToast,
}) => {
  const [activeNight, setActiveNight] = useState<NightKey>(loadActiveNight);
  const [nights, setNights] = useState<AllNightsState>(() => {
    try {
      const raw = localStorage.getItem(DUSK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AllNightsState>;
        const defaults = createDefaultAllNights();
        return {
          n1: parsed.n1 ?? defaults.n1,
          n2: parsed.n2 ?? defaults.n2,
          n3: parsed.n3 ?? defaults.n3,
        };
      }
    } catch {
      // ignore
    }
    return createDefaultAllNights();
  });
  const [cloudMeta, setCloudMeta] = useState<CloudHouseMetaMap>(createEmptyMetaMap);
  const [cloudError, setCloudError] = useState('');
  const [copiedMsg, setCopiedMsg] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  // Input editing guards so incoming cloud updates never hijack active keyboard typing
  const [focusedCellKey, setFocusedCellKey] = useState<string | null>(null);
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const debounceTimersRef = useRef<Record<string, number>>({});

  const nightsRef = useRef<AllNightsState>(nights);
  nightsRef.current = nights;
  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const roleShortTagRef = useRef(roleShortTag);
  roleShortTagRef.current = roleShortTag;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  const isCloudStaff = syncConfigured && cloudRole !== 'none';
  const canResetNight = !syncConfigured || cloudRole === 'command';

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

  useEffect(() => {
    return () => {
      for (const timer of Object.values(debounceTimersRef.current)) {
        window.clearTimeout(timer);
      }
      debounceTimersRef.current = {};
    };
  }, []);

  // Real-time cloud subscription when authenticated staff or command
  useEffect(() => {
    if (!isCloudStaff) {
      setCloudError('');
      return;
    }

    return subscribeDuskAuctions({
      onData: (remote: CloudDuskAuctions | null) => {
        setCloudError('');
        if (!remote) {
          const emptyNights = createDefaultAllNights();
          nightsRef.current = emptyNights;
          setNights(emptyNights);
          setCloudMeta(createEmptyMetaMap());
          return;
        }

        const nextNights: AllNightsState = {
          n1: createDefaultNight(4),
          n2: createDefaultNight(4),
          n3: createDefaultNight(4),
        };
        const nextMeta: CloudHouseMetaMap = createEmptyMetaMap();

        for (const nk of ['n1', 'n2', 'n3'] as const) {
          const remoteNight = remote[nk];
          if (!remoteNight) continue;
          const beds: 3 | 4 = remoteNight.bedsPerHouse === 3 ? 3 : 4;
          nextNights[nk] = {
            bedsPerHouse: beds,
            houses: INITIAL_CHECKPOINTS.map((cp) => {
              const hid = cp.id as HouseId;
              const rh = remoteNight.houses?.[hid];
              if (rh) {
                nextMeta[nk][hid] = {
                  updatedAtMs: rh.updatedAtMs,
                  updatedBy: rh.updatedBy,
                };
              }
              return {
                id: cp.id,
                name: `煙囪屋 ${cp.id}`,
                attendance: rh?.attendance ?? 0,
                minBid: rh?.minBid ?? 0,
                beds,
              };
            }),
          };
        }

        nightsRef.current = nextNights;
        setNights(nextNights);
        setCloudMeta(nextMeta);
      },
      onError: (errMsg) => {
        setCloudError(errMsg);
      },
    });
  }, [isCloudStaff]);

  const current = nights[activeNight];
  const summary = useMemo(() => summarizeDuskAuction(current.houses, OFFICIAL_PLAYER_COUNT), [current.houses]);
  const totalBeds = useMemo(
    () => current.houses.reduce((acc, h) => acc + Math.max(0, h.beds), 0),
    [current.houses],
  );
  const isAttendanceOverflow = summary.totalAttendance > OFFICIAL_PLAYER_COUNT;
  const reportedCount = useMemo(
    () =>
      current.houses.filter((h) => {
        const hid = h.id as HouseId;
        const meta = cloudMeta[activeNight]?.[hid];
        return h.attendance > 0 || h.minBid > 0 || (meta?.updatedAtMs ?? 0) > 0;
      }).length,
    [current.houses, cloudMeta, activeNight],
  );

  const nightLabel =
    activeNight === 'n1' ? '第一晚（第一回合）' : activeNight === 'n2' ? '第二晚（第二回合）' : '第三晚（第三回合）';
  const shortNightLabel = activeNight === 'n1' ? '第1晚' : activeNight === 'n2' ? '第2晚' : '第3晚';

  const syncSingleHouseToCloud = (nightKey: NightKey, houseId: HouseId, attendance: number, minBid: number) => {
    if (!isCloudStaff) return;
    const nowMs = Date.now() + serverTimeOffsetRef.current;
    const by = roleShortTagRef.current;
    setCloudMeta((prev) => ({
      ...prev,
      [nightKey]: {
        ...prev[nightKey],
        [houseId]: { updatedAtMs: nowMs, updatedBy: by },
      },
    }));
    void publishDuskHouseUpdate({
      nightKey,
      houseId,
      attendance,
      minBid,
      updatedAtMs: nowMs,
      updatedBy: by,
    }).then((res) => {
      if (!res.ok) {
        setCloudError(res.error);
        onToastRef.current?.(res.error);
      } else {
        setCloudError('');
      }
    });
  };

  const setBedsPerHouse = (beds: 3 | 4) => {
    audioFX.playTick();
    const prev = nightsRef.current;
    const nextNights: AllNightsState = {
      ...prev,
      [activeNight]: {
        bedsPerHouse: beds,
        houses: prev[activeNight].houses.map((h) => ({ ...h, beds })),
      },
    };
    nightsRef.current = nextNights;
    setNights(nextNights);
    if (isCloudStaff) {
      const nowMs = Date.now() + serverTimeOffsetRef.current;
      void publishDuskBedsUpdate({
        nightKey: activeNight,
        bedsPerHouse: beds,
        updatedAtMs: nowMs,
        updatedBy: roleShortTagRef.current,
      }).then((res) => {
        if (!res.ok) {
          setCloudError(res.error);
          onToastRef.current?.(res.error);
        } else {
          setCloudError('');
        }
      });
    }
  };

  const clearHouseDebounce = (nightKey: NightKey, id: number) => {
    for (const field of ['attendance', 'minBid'] as const) {
      const cellKey = `${nightKey}:${id}:${field}`;
      const existing = debounceTimersRef.current[cellKey];
      if (existing !== undefined) {
        window.clearTimeout(existing);
        delete debounceTimersRef.current[cellKey];
      }
    }
  };

  const adjustHouse = (id: number, field: 'attendance' | 'minBid', delta: number) => {
    audioFX.playTick();
    clearHouseDebounce(activeNight, id);
    const maxVal = field === 'attendance' ? 99 : 999;
    const prev = nightsRef.current;
    const targetHouse = prev[activeNight].houses.find((h) => h.id === id);
    if (!targetHouse) return;
    const nextVal = Math.max(0, Math.min(maxVal, targetHouse[field] + delta));
    const nextAttendance = field === 'attendance' ? nextVal : targetHouse.attendance;
    const nextMinBid = field === 'minBid' ? nextVal : targetHouse.minBid;

    const cellKey = `${activeNight}:${id}:${field}`;
    if (focusedCellKey === cellKey) {
      setDraftValues((currDrafts) => ({ ...currDrafts, [cellKey]: String(nextVal) }));
    }

    const nextNights: AllNightsState = {
      ...prev,
      [activeNight]: {
        ...prev[activeNight],
        houses: prev[activeNight].houses.map((h) => (h.id === id ? { ...h, [field]: nextVal } : h)),
      },
    };
    nightsRef.current = nextNights;
    setNights(nextNights);

    syncSingleHouseToCloud(activeNight, id as HouseId, nextAttendance, nextMinBid);
  };

  const setHouseValue = (id: number, field: 'attendance' | 'minBid', rawValue: string) => {
    const cellKey = `${activeNight}:${id}:${field}`;
    setDraftValues((prev) => ({ ...prev, [cellKey]: rawValue }));

    const maxVal = field === 'attendance' ? 99 : 999;
    const parsed = rawValue === '' ? 0 : Math.floor(Number(rawValue));
    const safeVal = Number.isFinite(parsed) ? Math.max(0, Math.min(maxVal, parsed)) : 0;

    const prev = nightsRef.current;
    const targetHouse = prev[activeNight].houses.find((h) => h.id === id);
    const nextAttendance = field === 'attendance' ? safeVal : targetHouse?.attendance ?? 0;
    const nextMinBid = field === 'minBid' ? safeVal : targetHouse?.minBid ?? 0;

    const nextNights: AllNightsState = {
      ...prev,
      [activeNight]: {
        ...prev[activeNight],
        houses: prev[activeNight].houses.map((h) => (h.id === id ? { ...h, [field]: safeVal } : h)),
      },
    };
    nightsRef.current = nextNights;
    setNights(nextNights);

    if (isCloudStaff) {
      if (debounceTimersRef.current[cellKey] !== undefined) {
        window.clearTimeout(debounceTimersRef.current[cellKey]);
      }
      debounceTimersRef.current[cellKey] = window.setTimeout(() => {
        delete debounceTimersRef.current[cellKey];
        const latest = nightsRef.current[activeNight].houses.find((h) => h.id === id);
        if (latest) {
          syncSingleHouseToCloud(activeNight, id as HouseId, latest.attendance, latest.minBid);
        } else {
          syncSingleHouseToCloud(activeNight, id as HouseId, nextAttendance, nextMinBid);
        }
      }, 350);
    }
  };

  const handleCellBlur = (id: number, field: 'attendance' | 'minBid') => {
    const cellKey = `${activeNight}:${id}:${field}`;
    setFocusedCellKey((curr) => (curr === cellKey ? null : curr));
    setDraftValues((prev) => {
      if (!(cellKey in prev)) return prev;
      const next = { ...prev };
      delete next[cellKey];
      return next;
    });

    if (isCloudStaff && debounceTimersRef.current[cellKey] !== undefined) {
      window.clearTimeout(debounceTimersRef.current[cellKey]);
      delete debounceTimersRef.current[cellKey];
      const latest = nightsRef.current[activeNight].houses.find((h) => h.id === id);
      if (latest) {
        syncSingleHouseToCloud(activeNight, id as HouseId, latest.attendance, latest.minBid);
      }
    }
  };

  const handleResetTap = () => {
    if (!canResetNight) return;
    if (!confirmReset) {
      audioFX.playWarningTick();
      setConfirmReset(true);
      return;
    }
    audioFX.playTick();
    setConfirmReset(false);
    const prev = nightsRef.current;
    const beds = prev[activeNight].bedsPerHouse;
    const nextNights: AllNightsState = {
      ...prev,
      [activeNight]: createDefaultNight(beds),
    };
    nightsRef.current = nextNights;
    setNights(nextNights);
    setCloudMeta((currMeta) => ({ ...currMeta, [activeNight]: {} }));
    if (isCloudStaff) {
      const nowMs = Date.now() + serverTimeOffsetRef.current;
      void resetCloudDuskNight({
        nightKey: activeNight,
        bedsPerHouse: beds,
        updatedAtMs: nowMs,
        updatedBy: roleShortTagRef.current,
      }).then((res) => {
        if (!res.ok) {
          setCloudError(res.error);
          onToastRef.current?.(res.error);
        } else {
          setCloudError('');
          onToastRef.current?.(`已清空【${shortNightLabel}】全場雲端暗拍紀錄`);
        }
      });
    }
  };

  const copyMarketBroadcast = async () => {
    audioFX.playTick();
    const lines = current.houses.map(
      (h) =>
        `• 煙囪屋 ${h.id}：到場 ${h.attendance} 人（已入住 ${Math.min(h.attendance, h.beds)}/${h.beds} 位）｜最低成交價 ${h.minBid} 薑餅幣`,
    );
    const text =
      `🔥【極地山村・${nightLabel} 煙囪屋行情廣播】\n` +
      lines.join('\n') +
      `\n📊 全場已入住 ${summary.totalHoused} 人｜預計夜逃 ${summary.estimatedRoaming} 人｜最低均價 ${summary.avgMinBid} 幣`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg('已複製煙囪屋行情廣播，可直接貼到群組！');
    } catch {
      setCopiedMsg(text);
    }
    setTimeout(() => setCopiedMsg(''), 3500);
  };

  const isRoleHouse = (id: number): boolean => {
    if (roleId === 'cp_upper') return id === 1 || id === 2;
    if (roleId === 'cp_lower') return id >= 3 && id <= 5;
    return false;
  };

  return (
    <section className="space-y-3">
      {/* Night Selector + Cloud Collaboration Strip + Beds Toggle + KPI Summary */}
      <div className="rounded-2xl pv-gold-card pv-hero-plaque p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              aria-hidden="true"
              className="w-8 h-8 rounded-xl bg-gold-400/15 border border-gold-400/40 flex items-center justify-center text-gold-300 shrink-0"
            >
              <Flame className="w-4 h-4" />
            </span>
            <h2 className="font-serif text-base font-extrabold text-gold-200 tracking-wide truncate">
              煙囪屋暗拍總控
            </h2>
          </div>
          <span className="px-2.5 py-1 rounded-full pv-well border-gold-500/35 font-mono tabular-nums text-[11px] font-bold text-gold-200 shrink-0 whitespace-nowrap">
            {shortNightLabel}・共 {totalBeds} 床位
          </span>
        </div>

        {/* Cloud Real-Time Multi-Staff Collaboration Bar */}
        {syncConfigured &&
          (isCloudStaff ? (
            <div className="rounded-xl bg-emerald-950/70 border border-emerald-400/45 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 font-bold text-emerald-200 min-w-0">
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    liveStatus === 'offline' ? 'bg-amber-400' : 'bg-emerald-400 pv-live-dot'
                  }`}
                />
                <span className="truncate">
                  {liveStatus === 'offline'
                    ? '雲端訊號重連中，恢復後會自動同步'
                    : `雲端即時協作中（${cloudRole === 'command' ? '總控' : '關主'}）`}
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-black/35 border border-emerald-400/40 font-mono tabular-nums font-extrabold text-emerald-100 shrink-0 whitespace-nowrap">
                已回報 {reportedCount}/5 屋
              </span>
            </div>
          ) : (
            <div className="rounded-xl bg-sky-950/75 border border-sky-400/45 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-start gap-1.5 font-bold text-sky-100 min-w-0 leading-snug">
                <Lock className="w-3.5 h-3.5 text-sky-300 shrink-0 mt-0.5" aria-hidden="true" />
                <span>🔒 登入工作人員雲端帳號（關主或總控）後，即可即時同步與查看 5 間煙囪屋數據</span>
              </div>
              {onOpenCloudLogin && (
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    onOpenCloudLogin();
                  }}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl pv-btn-brass text-[11px] font-extrabold shrink-0 whitespace-nowrap flex items-center gap-1"
                >
                  <Cloud className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>☁️ 登入雲端同步</span>
                </button>
              )}
            </div>
          ))}

        {cloudError && (
          <div
            role="alert"
            className="rounded-xl bg-crimson-900/80 border border-rose-400/50 px-3 py-2 text-[11px] font-bold text-rose-100 text-center"
          >
            {cloudError}
          </div>
        )}

        {/* Recessed Segmented Night Switcher */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl pv-well" role="group" aria-label="切換暗拍回合">
          {(
            [
              { id: 'n1', label: '第1晚 R1' },
              { id: 'n2', label: '第2晚 R2' },
              { id: 'n3', label: '第3晚 R3' },
            ] as const
          ).map((n) => (
            <button
              key={n.id}
              type="button"
              aria-pressed={activeNight === n.id}
              onClick={() => {
                audioFX.playTick();
                setActiveNight(n.id);
              }}
              className={`min-h-[44px] py-2 px-1 rounded-lg text-xs font-extrabold border whitespace-nowrap transition-all active:scale-[0.98] ${
                activeNight === n.id
                  ? 'pv-btn-brass'
                  : 'bg-transparent text-[#c7dbd2] border-transparent hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              {n.label}
            </button>
          ))}
        </div>

        {/* Beds per house toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#b4cec2] font-bold whitespace-nowrap">每間煙囪屋床位：</span>
          <div className="inline-flex gap-1 p-1 rounded-xl pv-well" role="group" aria-label="每間煙囪屋床位數">
            {([4, 3] as const).map((b) => (
              <button
                key={b}
                type="button"
                aria-pressed={current.bedsPerHouse === b}
                onClick={() => setBedsPerHouse(b)}
                className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-extrabold border whitespace-nowrap transition-all active:scale-95 ${
                  current.bedsPerHouse === b
                    ? 'bg-emerald-500 text-pine-950 border-emerald-300 shadow'
                    : 'bg-transparent text-[#b4cec2] border-transparent hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                {b === 4 ? '正常 4 位' : '減床事件 3 位'}
              </button>
            ))}
          </div>
        </div>

        {/* Crystal-Clear Outdoor Summary Bar (2x2 on narrow phones, 4-col on sm+) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          <div
            className={`rounded-xl pv-well p-2.5 ${
              isAttendanceOverflow ? 'border-amber-400/70 bg-amber-950/35' : 'border-gold-500/25'
            }`}
          >
            <div className={`text-[11px] font-bold ${isAttendanceOverflow ? 'text-amber-300' : 'text-[#b4cec2]'}`}>
              已登記
            </div>
            <div
              className={`font-mono tabular-nums text-xl font-extrabold mt-0.5 ${
                isAttendanceOverflow ? 'text-amber-200' : 'text-[#f5f3ea]'
              }`}
            >
              {summary.totalAttendance}
              <span className="text-[11px] font-sans font-bold text-[#9bb8ab] ml-0.5">人</span>
            </div>
          </div>

          <div className="rounded-xl pv-well border-emerald-500/40 bg-emerald-950/35 p-2.5">
            <div className="text-[11px] font-bold text-emerald-300 whitespace-nowrap">
              入住 / {totalBeds} 床位
            </div>
            <div className="font-mono tabular-nums text-xl font-extrabold text-emerald-200 mt-0.5">
              {summary.totalHoused}
              <span className="text-[11px] font-sans font-bold text-emerald-300/80 ml-0.5">人</span>
            </div>
          </div>

          <div className="rounded-xl pv-well border-rose-500/40 bg-crimson-900/40 p-2.5">
            <div className="text-[11px] font-bold text-rose-200">預計露宿</div>
            <div className="font-mono tabular-nums text-xl font-extrabold text-rose-100 mt-0.5">
              {summary.estimatedRoaming}
              <span className="text-[11px] font-sans font-bold text-rose-200/80 ml-0.5">人</span>
            </div>
          </div>

          <div className="rounded-xl pv-well border-gold-500/40 p-2.5">
            <div className="text-[11px] font-bold text-gold-300">平均底價</div>
            <div className="font-mono tabular-nums text-xl font-extrabold text-gold-200 mt-0.5">
              {summary.avgMinBid}
              <span className="text-[11px] font-sans font-bold text-gold-300/80 ml-0.5">幣</span>
            </div>
          </div>
        </div>

        {/* Non-blocking Amber Warning Banner when total attendance exceeds OFFICIAL_PLAYER_COUNT */}
        {isAttendanceOverflow && (
          <div
            role="alert"
            className="rounded-xl bg-amber-950/80 border border-amber-400/60 px-3.5 py-2.5 flex items-start gap-2.5 text-xs font-bold text-amber-100 leading-relaxed pv-pop-in"
          >
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              ⚠️ 5 間煙囪屋合計人數達{' '}
              <strong className="font-mono tabular-nums text-amber-200">{summary.totalAttendance}</strong>{' '}
              人（超過全場 {OFFICIAL_PLAYER_COUNT} 人），請核對有否重複登記
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={() => void copyMarketBroadcast()}
          className="w-full min-h-[48px] py-2.5 px-3.5 rounded-xl pv-btn-brass font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>複製【{shortNightLabel}】煙囪屋行情廣播</span>
        </button>
        {copiedMsg && (
          <div role="status" aria-live="polite" className="text-xs text-emerald-300 font-bold text-center">
            {copiedMsg}
          </div>
        )}
      </div>

      {/* 5 Chimney House Tactile Counters */}
      {current.houses.map((h) => {
        const housed = Math.min(h.attendance, h.beds);
        const rejected = Math.max(0, h.attendance - h.beds);
        const hid = h.id as HouseId;
        const attendanceCellKey = `${activeNight}:${h.id}:attendance`;
        const minBidCellKey = `${activeNight}:${h.id}:minBid`;
        const attendanceInputId = `dusk-attendance-${activeNight}-${h.id}`;
        const minBidInputId = `dusk-minbid-${activeNight}-${h.id}`;
        const meta = cloudMeta[activeNight]?.[hid];
        const hasReported = h.attendance > 0 || h.minBid > 0 || (meta?.updatedAtMs ?? 0) > 0;
        const myStation = isRoleHouse(h.id);

        return (
          <div
            key={h.id}
            className={`rounded-2xl pv-gold-card p-3.5 space-y-3 ${
              myStation ? 'ring-1 ring-emerald-400/45' : ''
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-8 h-8 rounded-xl pv-well border-gold-500/30 flex items-center justify-center text-gold-300 shrink-0"
                >
                  <Home className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <div className="font-serif font-extrabold text-[15px] text-gold-200 truncate">
                      {h.name}
                    </div>
                    {myStation && (
                      <span className="px-1.5 py-0.5 rounded-md bg-emerald-950/90 border border-emerald-400/55 text-[10px] font-extrabold text-emerald-200 whitespace-nowrap">
                        📍 本崗位
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#b4cec2] truncate">
                    {INITIAL_CHECKPOINTS[h.id - 1]?.location}
                  </div>
                </div>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                <span
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono tabular-nums font-bold border whitespace-nowrap ${
                    rejected > 0
                      ? 'bg-crimson-900/75 border-rose-400/55 text-rose-100'
                      : 'bg-emerald-950/65 border-emerald-500/45 text-emerald-200'
                  }`}
                >
                  已入住 {housed}/{h.beds}｜落選 {rejected}
                </span>
                {isCloudStaff && (
                  <span
                    className={`text-[10px] font-mono tabular-nums font-bold whitespace-nowrap ${
                      hasReported ? 'text-emerald-300' : 'text-[#8ea99d]'
                    }`}
                  >
                    {hasReported
                      ? `已回報${meta?.updatedBy ? ` · ${meta.updatedBy}` : ''}${
                          meta?.updatedAtMs ? ` · ${formatHHMM(meta.updatedAtMs)}` : ''
                        }`
                      : '尚未回報'}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Attendance Stepper */}
              <div className="rounded-xl pv-well p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={attendanceInputId} className="text-xs font-bold text-[#b4cec2]">
                    到場人數
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-[#8ea99d]">
                    床位上限 {h.beds}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={`${h.name} 到場人數減 1`}
                    onClick={() => adjustHouse(h.id, 'attendance', -1)}
                    className="min-w-[44px] min-h-[44px] w-11 h-11 shrink-0 rounded-xl pv-btn-ghost font-mono text-lg font-extrabold flex items-center justify-center"
                  >
                    −
                  </button>
                  <input
                    id={attendanceInputId}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={99}
                    aria-label={`${h.name} 到場人數`}
                    value={
                      focusedCellKey === attendanceCellKey
                        ? (draftValues[attendanceCellKey] ?? String(h.attendance))
                        : String(h.attendance)
                    }
                    onFocus={(e) => {
                      setFocusedCellKey(attendanceCellKey);
                      setDraftValues((prev) => ({ ...prev, [attendanceCellKey]: String(h.attendance) }));
                      e.currentTarget.select();
                    }}
                    onBlur={() => handleCellBlur(h.id, 'attendance')}
                    onChange={(e) => setHouseValue(h.id, 'attendance', e.target.value)}
                    className={`${NUMBER_INPUT_CLASS} text-[#f5f3ea]`}
                  />
                  <button
                    type="button"
                    aria-label={`${h.name} 到場人數加 1`}
                    onClick={() => adjustHouse(h.id, 'attendance', 1)}
                    className="min-w-[44px] min-h-[44px] w-11 h-11 shrink-0 rounded-xl pv-btn-brass font-mono text-lg font-extrabold flex items-center justify-center"
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => adjustHouse(h.id, 'attendance', 5)}
                  className="w-full min-h-[44px] py-2 rounded-xl pv-btn-ghost font-mono tabular-nums text-xs font-extrabold"
                >
                  +5 人
                </button>
              </div>

              {/* Min Bid Stepper */}
              <div className="rounded-xl pv-well p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={minBidInputId} className="text-xs font-bold text-gold-300">
                    最低成交價（幣）
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-[#8ea99d]">薑餅幣</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={`${h.name} 最低成交價減 1`}
                    onClick={() => adjustHouse(h.id, 'minBid', -1)}
                    className="min-w-[44px] min-h-[44px] w-11 h-11 shrink-0 rounded-xl pv-btn-ghost font-mono text-lg font-extrabold flex items-center justify-center"
                  >
                    −
                  </button>
                  <input
                    id={minBidInputId}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={999}
                    aria-label={`${h.name} 最低成交價`}
                    value={
                      focusedCellKey === minBidCellKey
                        ? (draftValues[minBidCellKey] ?? String(h.minBid))
                        : String(h.minBid)
                    }
                    onFocus={(e) => {
                      setFocusedCellKey(minBidCellKey);
                      setDraftValues((prev) => ({ ...prev, [minBidCellKey]: String(h.minBid) }));
                      e.currentTarget.select();
                    }}
                    onBlur={() => handleCellBlur(h.id, 'minBid')}
                    onChange={(e) => setHouseValue(h.id, 'minBid', e.target.value)}
                    className={`${NUMBER_INPUT_CLASS} text-gold-200`}
                  />
                  <button
                    type="button"
                    aria-label={`${h.name} 最低成交價加 1`}
                    onClick={() => adjustHouse(h.id, 'minBid', 1)}
                    className="min-w-[44px] min-h-[44px] w-11 h-11 shrink-0 rounded-xl pv-btn-brass font-mono text-lg font-extrabold flex items-center justify-center"
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => adjustHouse(h.id, 'minBid', 5)}
                  className="w-full min-h-[44px] py-2 rounded-xl pv-btn-ghost font-mono tabular-nums text-xs font-extrabold"
                >
                  +5 幣
                </button>
              </div>
            </div>
          </div>
        );
      })}

      {canResetNight ? (
        <button
          type="button"
          onClick={handleResetTap}
          className={`w-full min-h-[48px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 border transition-colors active:scale-[0.98] ${
            confirmReset
              ? 'bg-crimson-700 border-amber-300 text-white shadow'
              : 'pv-btn-ghost border-rose-500/45 text-rose-200'
          }`}
        >
          <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{confirmReset ? '⚠️ 再點一次確認清空本晚紀錄' : `清空【${shortNightLabel}】暗拍紀錄`}</span>
        </button>
      ) : (
        <div className="rounded-xl pv-well border-white/15 px-3.5 py-2.5 text-[11px] font-bold text-[#a6c2b6] text-center leading-relaxed">
          清空整晚雲端紀錄由總控統一執行（關主可直接把單間屋調回 0）
        </div>
      )}
    </section>
  );
};

