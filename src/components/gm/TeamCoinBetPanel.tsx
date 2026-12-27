import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Coins,
  Lock,
  Plus,
  QrCode,
  Search,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
// @ts-expect-error qrcode has no bundled TypeScript declaration file
import QRCode from 'qrcode';
import { audioFX } from '../../lib/audio';
import type { CheckpointId } from '../../lib/areaControlSync';
import {
  MAX_BET_COINS,
  MAX_TEAM_BET_SIZE,
  MIN_BET_COINS,
  STAFF_CONFIDENTIAL_BET_DONE_MSG,
  clearBaseBetQueueEntriesInCloud,
  computeStickerGuidanceForStaff,
  createEmptyBetQueuesByBase,
  formatClockHMS,
  formatRemainingMMSS,
  getMinCoinsForBet,
  subscribeBaseBetQueuesForStaff,
  submitTeamCoinBet,
  type BaseSystemConfig,
  type BetQueuesByBase,
  type CooldownsByBase,
  type EffectiveFaction,
  type PlayerFactionOverride,
  type PlayerJailStatus,
} from '../../lib/baseSystem';
import {
  OFFICIAL_PLAYER_COUNT,
  getAllOfficialCardSerials,
  toPlayerProfileKey,
} from '../../lib/playerConfig';
import type { StaffCloudRole } from '../../lib/liveSync';
import { BottomSheetModal } from '../ui/BottomSheetModal';
import { PlayerNumberKeypad } from './PlayerNumberKeypad';

const STAFF_ASSIGNED_BASE_KEY = 'polar_staff_selected_base_v1';
const CHECKPOINT_IDS: readonly CheckpointId[] = [1, 2, 3, 4, 5];
const QUICK_COIN_PRESETS = [2, 3, 4, 6, 9] as const;

export interface TeamBetBoundPlayer {
  serial: string;
  name: string;
}

export interface TeamBetNameResolveResult {
  matched: TeamBetBoundPlayer[];
  ambiguous: string[];
  notFound: string[];
}

export function resolveTeamBetNameTokens(
  rawInput: string,
  boundPlayers: TeamBetBoundPlayer[],
): TeamBetNameResolveResult {
  const tokens = rawInput
    .split(/[,，、;\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const matched: TeamBetBoundPlayer[] = [];
  const seen = new Set<string>();
  const ambiguous: string[] = [];
  const notFound: string[] = [];

  for (const token of tokens) {
    const lower = token.toLowerCase();
    const exact = boundPlayers.filter((p) => p.name.toLowerCase() === lower);
    if (exact.length === 1) {
      if (!seen.has(exact[0].serial)) {
        seen.add(exact[0].serial);
        matched.push(exact[0]);
      }
      continue;
    }
    if (exact.length > 1) {
      ambiguous.push(token);
      continue;
    }

    const partial = boundPlayers.filter((p) => p.name.toLowerCase().includes(lower));
    if (partial.length === 1) {
      if (!seen.has(partial[0].serial)) {
        seen.add(partial[0].serial);
        matched.push(partial[0]);
      }
      continue;
    }
    if (partial.length > 1) {
      ambiguous.push(token);
      continue;
    }

    notFound.push(token);
  }

  return { matched, ambiguous, notFound };
}

function loadSavedAssignedBase(): CheckpointId {
  try {
    const raw = Number(localStorage.getItem(STAFF_ASSIGNED_BASE_KEY));
    if (raw === 1 || raw === 2 || raw === 3 || raw === 4 || raw === 5) return raw;
  } catch {
    // ignore
  }
  return 1;
}

export interface TeamCoinBetPanelProps {
  syncConfigured: boolean;
  cloudRole: StaffCloudRole;
  roleShortTag: string;
  actorEmail?: string;
  serverTimeOffsetMs: number;
  totalPlayers?: number;
  config: BaseSystemConfig;
  cooldowns: CooldownsByBase;
  jailStatusMap: Record<string, PlayerJailStatus>;
  playerNamesMap: Record<string, string>;
  checkpointNamesMap: Map<number, { name: string; location: string }>;
  gmFactionsMap?: Record<string, EffectiveFaction>;
  overridesMap?: Record<string, PlayerFactionOverride>;
  preferredBaseId?: CheckpointId | null;
  onBetCommitted?: (stickersCount: number) => void;
  onToast?: (msg: string) => void;
}

/**
 * 現場關主 / 總控共用「組隊投幣機」。
 * 支援 1–5 人（純姓名搜尋與點選）、輸入投入薑餅幣數量、選擇是否存在「紅鼻隊長」（上限外額外 +1 格）。
 * 換算率（藍單人 2幣/格、1–2人 3幣/格、3–5人 2幣/格）與移動方向（藍 / 紅）
 * 由系統後台依真實有效陣營（含生效中之轉身份道具）自動判定結算，前線畫面嚴格保密。
 */
export const TeamCoinBetPanel: React.FC<TeamCoinBetPanelProps> = ({
  syncConfigured,
  cloudRole,
  roleShortTag,
  actorEmail,
  serverTimeOffsetMs,
  totalPlayers = OFFICIAL_PLAYER_COUNT,
  config,
  cooldowns,
  jailStatusMap,
  playerNamesMap,
  checkpointNamesMap,
  gmFactionsMap,
  overridesMap,
  preferredBaseId = null,
  onBetCommitted,
  onToast,
}) => {
  const [selectedBaseId, setSelectedBaseId] = useState<CheckpointId>(
    () => preferredBaseId ?? loadSavedAssignedBase(),
  );
  const [selectedSerials, setSelectedSerials] = useState<string[]>([]);
  const [playerInputText, setPlayerInputText] = useState('');
  const [coinsInput, setCoinsInput] = useState<number>(3);
  const [hasRedNoseCaptain, setHasRedNoseCaptain] = useState<boolean>(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [serverNowMs, setServerNowMs] = useState<number>(() => Date.now() + serverTimeOffsetMs);
  const [betQueues, setBetQueues] = useState<BetQueuesByBase>(createEmptyBetQueuesByBase);
  const [queueQrOpen, setQueueQrOpen] = useState(false);
  const [queueQrUrl, setQueueQrUrl] = useState('');
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [keypadInput, setKeypadInput] = useState('');

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  const isCallerCommand = !syncConfigured || cloudRole === 'command';
  const canOperate = !syncConfigured || cloudRole === 'staff' || cloudRole === 'command';
  const allSerials = useMemo(() => getAllOfficialCardSerials(totalPlayers), [totalPlayers]);

  useEffect(() => {
    if (preferredBaseId && preferredBaseId !== selectedBaseId) {
      setSelectedBaseId(preferredBaseId);
      setSelectedSerials([]);
      setStatusBanner(null);
    }
  }, [preferredBaseId]);

  useEffect(() => {
    if (!canOperate) return;
    return subscribeBaseBetQueuesForStaff((queues) => {
      setBetQueues(queues);
    });
  }, [canOperate]);

  useEffect(() => {
    if (!queueQrOpen) return;
    const baseUrl = `${window.location.origin}${window.location.pathname}#/bet/${selectedBaseId}`;
    let cancelled = false;
    QRCode.toDataURL(baseUrl, {
      width: 280,
      margin: 2,
      color: { dark: '#061a14', light: '#ffffff' },
    })
      .then((url: string) => {
        if (!cancelled) setQueueQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQueueQrUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [queueQrOpen, selectedBaseId]);

  useEffect(() => {
    try {
      localStorage.setItem(STAFF_ASSIGNED_BASE_KEY, String(selectedBaseId));
    } catch {
      // ignore
    }
  }, [selectedBaseId]);

  useEffect(() => {
    const tick = () => setServerNowMs(Date.now() + serverTimeOffsetRef.current);
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [serverTimeOffsetMs]);

  // Clear selection if a selected player enters jail, cooldown, or exceeds dynamic totalPlayers
  useEffect(() => {
    const baseCds = cooldowns[selectedBaseId] ?? {};
    setSelectedSerials((prev) =>
      prev.filter((serial) => {
        if (Number(serial) > totalPlayers) return false;
        const pid = toPlayerProfileKey(serial);
        if (jailStatusMap[pid]?.isJailed === true) return false;
        const cd = baseCds[pid];
        if (cd && cd.cooldownEndAt > serverNowMs) return false;
        return true;
      }),
    );
  }, [selectedBaseId, cooldowns, jailStatusMap, serverNowMs, totalPlayers]);

  const baseCooldowns = cooldowns[selectedBaseId] ?? {};
  const activeBaseInfo = checkpointNamesMap.get(selectedBaseId);

  const cooldownCountByBase = useMemo<Record<CheckpointId, number>>(() => {
    const counts: Record<CheckpointId, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const id of CHECKPOINT_IDS) {
      const cds = cooldowns[id] ?? {};
      let n = 0;
      for (const s of allSerials) {
        const pid = toPlayerProfileKey(s);
        if (jailStatusMap[pid]?.isJailed === true) continue;
        const cd = cds[pid];
        if (cd && cd.cooldownEndAt > serverNowMs) n += 1;
      }
      counts[id] = n;
    }
    return counts;
  }, [allSerials, cooldowns, jailStatusMap, serverNowMs]);

  const boundPlayers = useMemo<TeamBetBoundPlayer[]>(() => {
    const out: TeamBetBoundPlayer[] = [];
    for (const serial of allSerials) {
      const name = playerNamesMap[serial]?.trim();
      if (name) {
        out.push({ serial, name });
      }
    }
    return out;
  }, [allSerials, playerNamesMap]);

  const duplicateNameSet = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of boundPlayers) {
      const key = p.name.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const dupes = new Set<string>();
    for (const [k, cnt] of counts.entries()) {
      if (cnt > 1) dupes.add(k);
    }
    return dupes;
  }, [boundPlayers]);

  const getDisplayName = (serial: string): string => {
    const raw = playerNamesMap[serial]?.trim();
    if (!raw) return '未命名玩家';
    if (duplicateNameSet.has(raw.toLowerCase())) {
      return `${raw} (#${serial})`;
    }
    return raw;
  };

  const filteredBoundPlayers = useMemo(() => {
    const q = playerInputText.trim().toLowerCase();
    if (!q) return boundPlayers;
    // If the user typed comma-separated names, filter by the last segment being typed
    const segments = q.split(/[,，、;\n]+/).map((s) => s.trim()).filter(Boolean);
    const activeToken = segments.length > 0 ? segments[segments.length - 1] : q;
    return boundPlayers.filter((p) => p.name.toLowerCase().includes(activeToken));
  }, [boundPlayers, playerInputText]);

  const { eligibleCount, activeCooldownCount, jailedCount } = useMemo(() => {
    let eligible = 0;
    let cooling = 0;
    let jailed = 0;
    for (const p of boundPlayers) {
      const pid = toPlayerProfileKey(p.serial);
      if (jailStatusMap[pid]?.isJailed === true) {
        jailed += 1;
        continue;
      }
      const cd = baseCooldowns[pid];
      if (cd && cd.cooldownEndAt > serverNowMs) {
        cooling += 1;
        continue;
      }
      eligible += 1;
    }
    return { eligibleCount: eligible, activeCooldownCount: cooling, jailedCount: jailed };
  }, [boundPlayers, baseCooldowns, jailStatusMap, serverNowMs]);

  const safeCoinsDisplay = Number.isFinite(coinsInput)
    ? Math.max(0, Math.min(MAX_BET_COINS, Math.floor(coinsInput)))
    : 0;

  const stickerGuide = useMemo(
    () =>
      computeStickerGuidanceForStaff(
        selectedSerials.length,
        safeCoinsDisplay,
        hasRedNoseCaptain,
      ),
    [selectedSerials.length, safeCoinsDisplay, hasRedNoseCaptain],
  );

  const togglePlayer = (serial: string) => {
    if (!canOperate || submitting) return;
    const pid = toPlayerProfileKey(serial);
    const displayName = getDisplayName(serial);
    if (jailStatusMap[pid]?.isJailed === true) {
      audioFX.playError();
      setStatusBanner({ ok: false, text: `${displayName} 目前坐監中，無法參與組隊` });
      return;
    }
    const cd = baseCooldowns[pid];
    if (cd && cd.cooldownEndAt > serverNowMs) {
      audioFX.playError();
      const rem = formatRemainingMMSS(cd.cooldownEndAt - serverNowMs);
      setStatusBanner({ ok: false, text: `${displayName} 尚在冷卻中（剩餘 ${rem}），無法參與組隊` });
      return;
    }
    audioFX.playTick();
    setStatusBanner(null);
    const willAdd = !selectedSerials.includes(serial) && selectedSerials.length < MAX_TEAM_BET_SIZE;
    setSelectedSerials((prev) => {
      if (prev.includes(serial)) {
        return prev.filter((item) => item !== serial);
      }
      if (prev.length >= MAX_TEAM_BET_SIZE) {
        setStatusBanner({
          ok: false,
          text: `單次組隊投幣上限為 ${MAX_TEAM_BET_SIZE} 人，請先取消其中一位玩家。`,
        });
        return prev;
      }
      return [...prev, serial].sort((a, b) => Number(a) - Number(b));
    });
    if (willAdd && playerInputText.trim()) {
      setPlayerInputText('');
    }
  };

  const handleApplyPlayerInput = () => {
    if (!canOperate || submitting) return;
    if (!playerInputText.trim()) {
      audioFX.playError();
      setStatusBanner({ ok: false, text: '請先輸入玩家姓名，例如：小明, 小華' });
      return;
    }

    const { matched, ambiguous, notFound } = resolveTeamBetNameTokens(
      playerInputText,
      boundPlayers,
    );

    if (matched.length === 0) {
      audioFX.playError();
      if (ambiguous.length > 0) {
        setStatusBanner({
          ok: false,
          text: `「${ambiguous.join('、')}」符合多位玩家，請直接從下方清單點選。`,
        });
      } else {
        setStatusBanner({
          ok: false,
          text: `找不到玩家「${notFound.join('、')}」，請確認該玩家已完成身分綁定。`,
        });
      }
      return;
    }

    const next = [...selectedSerials];
    const blockedMsgs: string[] = [];

    for (const player of matched) {
      if (next.includes(player.serial)) continue;
      const pid = toPlayerProfileKey(player.serial);
      const label = getDisplayName(player.serial);
      if (jailStatusMap[pid]?.isJailed === true) {
        blockedMsgs.push(`${label} 坐監中`);
        continue;
      }
      const cd = baseCooldowns[pid];
      if (cd && cd.cooldownEndAt > serverNowMs) {
        const rem = formatRemainingMMSS(cd.cooldownEndAt - serverNowMs);
        blockedMsgs.push(`${label} 冷卻中（${rem}）`);
        continue;
      }
      if (next.length >= MAX_TEAM_BET_SIZE) {
        blockedMsgs.push(`超過上限 ${MAX_TEAM_BET_SIZE} 人`);
        break;
      }
      next.push(player.serial);
    }

    if (ambiguous.length > 0) {
      blockedMsgs.push(`「${ambiguous.join('、')}」符合多位請手動點選`);
    }
    if (notFound.length > 0) {
      blockedMsgs.push(`查無「${notFound.join('、')}」`);
    }

    next.sort((a, b) => Number(a) - Number(b));
    setSelectedSerials(next);
    setPlayerInputText('');

    if (blockedMsgs.length > 0) {
      audioFX.playError();
      setStatusBanner({ ok: false, text: `已加入可用玩家，略過：${blockedMsgs.join('、')}` });
    } else {
      audioFX.playTick();
      setStatusBanner(null);
    }
  };

  const handleOpenConfirm = () => {
    if (!canOperate || submitting) return;
    if (selectedSerials.length < 1) {
      audioFX.playError();
      setStatusBanner({ ok: false, text: `請先點選或輸入 1 至 ${MAX_TEAM_BET_SIZE} 位玩家姓名。` });
      return;
    }
    const minCoins = getMinCoinsForBet(selectedSerials.length, hasRedNoseCaptain);
    if (
      !Number.isFinite(coinsInput) ||
      Math.floor(coinsInput) !== coinsInput ||
      coinsInput < minCoins ||
      coinsInput > MAX_BET_COINS
    ) {
      audioFX.playError();
      setStatusBanner({
        ok: false,
        text:
          selectedSerials.length === 2 && !hasRedNoseCaptain
            ? `2 人組隊每 3 枚推 1 格，至少需投入 ${minCoins} 枚薑餅幣。`
            : `請至少投入 ${minCoins} 枚薑餅幣（上限 ${MAX_BET_COINS} 枚）。`,
      });
      return;
    }
    audioFX.playTick();
    setStatusBanner(null);
    setConfirmOpen(true);
  };

  const handleCommitBet = async () => {
    if (!canOperate || submitting || selectedSerials.length < 1) return;
    audioFX.playTick();
    setSubmitting(true);
    setStatusBanner(null);
    const coinsToCommit = safeCoinsDisplay;
    const redNose = hasRedNoseCaptain;

    const res = await submitTeamCoinBet({
      baseId: selectedBaseId,
      cardSerials: selectedSerials,
      coins: coinsToCommit,
      maxPlayerCount: totalPlayers,
      playerNamesMap,
      hasRedNoseCaptain: redNose,
      serverNowMs: Date.now() + serverTimeOffsetRef.current,
      actorRoleTag: roleShortTag,
      actorEmail,
      callerIsCommand: isCallerCommand,
      gmFactionsMap:
        isCallerCommand && gmFactionsMap && Object.keys(gmFactionsMap).length > 0
          ? gmFactionsMap
          : undefined,
      overridesMap: isCallerCommand ? overridesMap : undefined,
    });

    setSubmitting(false);
    setConfirmOpen(false);

    if (!res.ok) {
      audioFX.playError();
      setStatusBanner({ ok: false, text: res.error });
      onToast?.(res.error);
      return;
    }

    audioFX.playVictory();
    const committedSerials = [...selectedSerials];
    setSelectedSerials([]);
    setHasRedNoseCaptain(false);
    setCoinsInput(3);
    void clearBaseBetQueueEntriesInCloud({
      baseId: selectedBaseId,
      cardSerials: committedSerials,
    });
    // 保密防洩漏：絕不顯示方向、換算率或陣營字眼，系統後台自動結算
    setStatusBanner({ ok: true, text: STAFF_CONFIDENTIAL_BET_DONE_MSG });
    onBetCommitted?.(stickerGuide.exact ?? stickerGuide.generalStickers);
    onToast?.(STAFF_CONFIDENTIAL_BET_DONE_MSG);
  };

  return (
    <div className="rounded-2xl pv-twist-card pv-hero-plaque p-3.5 space-y-3 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <h3 className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center gap-1.5">
            <Coins className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            <span>組隊投幣機（上限 {MAX_TEAM_BET_SIZE} 人）</span>
          </h3>
          <p className="text-[11px] text-[#d5c3d1] leading-snug">
            選據點與 1–{MAX_TEAM_BET_SIZE} 人 → 填投入薑餅幣 → 選紅鼻隊長 → 系統保密自動結算
          </p>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-black/35 border border-gold-400/40 font-mono tabular-nums text-[10px] font-extrabold text-gold-200 shrink-0 whitespace-nowrap">
          可投 {eligibleCount}｜冷卻 {activeCooldownCount}｜坐監 {jailedCount}
        </span>
      </div>

      {/* Step 1: Assigned Checkpoint Selector (Persisted locally, independent cooldown per base) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-bold text-gold-300">① 駐守據點（各據點獨立計算冷卻）</span>
          <span className="text-[#d5c3d1] truncate">
            {activeBaseInfo?.name ?? `據點 ${selectedBaseId}`}
          </span>
        </div>
        <div
          role="group"
          aria-label="選擇駐守據點"
          className="grid grid-cols-5 gap-1 p-1 rounded-xl pv-twist-well"
        >
          {CHECKPOINT_IDS.map((id) => {
            const active = selectedBaseId === id;
            const cdCnt = cooldownCountByBase[id] ?? 0;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  audioFX.playTick();
                  setSelectedBaseId(id);
                  setSelectedSerials([]);
                  setStatusBanner(null);
                }}
                className={`min-h-[46px] px-0.5 py-1 rounded-lg border flex flex-col items-center justify-center leading-tight transition-all active:scale-95 ${
                  active
                    ? 'pv-btn-brass'
                    : 'bg-transparent text-[#d5c3d1] border-transparent hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                <span className="font-mono tabular-nums text-[11.5px] font-extrabold">據點{id}</span>
                <span
                  className={`font-mono tabular-nums text-[9px] mt-0.5 ${
                    active
                      ? 'text-pine-950/85 font-bold'
                      : cdCnt > 0
                      ? 'text-amber-300 font-bold'
                      : 'text-emerald-300/80'
                  }`}
                >
                  {cdCnt > 0 ? `${cdCnt}冷卻` : '全可投'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Self-Service Checkpoint Bet Queue (One-Tap Load + QR Code) */}
      {(() => {
        const queuedEntries = Object.values(betQueues[selectedBaseId] ?? {}).sort(
          (a, b) => a.joinedAtMs - b.joinedAtMs,
        );
        const eligibleQueued = queuedEntries.filter((entry) => {
          const pid = toPlayerProfileKey(entry.cardSerial);
          if (jailStatusMap[pid]?.isJailed === true) return false;
          const cd = baseCooldowns[pid];
          if (cd && cd.cooldownEndAt > serverNowMs) return false;
          return Number(entry.cardSerial) >= 1 && Number(entry.cardSerial) <= totalPlayers;
        });

        return (
          <div className="rounded-xl bg-emerald-950/55 border border-emerald-400/40 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-200">
                <Users className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
                <span>⚡ 據點 {selectedBaseId} 玩家自助排隊</span>
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-900/90 border border-emerald-400/45 font-mono text-[10px] text-emerald-100">
                  {queuedEntries.length} 人
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {eligibleQueued.length > 0 && (
                  <button
                    type="button"
                    disabled={!canOperate || submitting}
                    onClick={() => {
                      audioFX.playTick();
                      const picked = eligibleQueued
                        .slice(0, MAX_TEAM_BET_SIZE)
                        .map((e) => e.cardSerial)
                        .sort((a, b) => Number(a) - Number(b));
                      setSelectedSerials(picked);
                      setStatusBanner({
                        ok: true,
                        text: `已一鍵帶入 ${picked.length} 位自助排隊玩家，核對實體薑餅幣後即可確認！`,
                      });
                    }}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg pv-btn-brass text-[11px] font-extrabold active:scale-95 disabled:opacity-45"
                  >
                    ✅ 一鍵帶入隊伍 ({Math.min(eligibleQueued.length, MAX_TEAM_BET_SIZE)})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setQueueQrOpen(true);
                  }}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg pv-well border border-gold-400/45 text-[11px] font-extrabold text-gold-200 inline-flex items-center gap-1 active:scale-95"
                >
                  <QrCode className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>排隊 QR</span>
                </button>
              </div>
            </div>

            {queuedEntries.length === 0 ? (
              <div className="text-[11px] text-[#9ec4b5]">
                尚無玩家掃描本據點排隊 QR；點右上「排隊 QR」給玩家掃碼，即可自動列出待確認隊員。
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {queuedEntries.map((entry) => {
                  const pid = toPlayerProfileKey(entry.cardSerial);
                  const jailed = jailStatusMap[pid]?.isJailed === true;
                  const cd = baseCooldowns[pid];
                  const onCd = Boolean(cd && cd.cooldownEndAt > serverNowMs);
                  const isPicked = selectedSerials.includes(entry.cardSerial);
                  return (
                    <button
                      key={entry.cardSerial}
                      type="button"
                      disabled={jailed || onCd || !canOperate || submitting}
                      onClick={() => togglePlayer(entry.cardSerial)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 transition-all disabled:opacity-50 ${
                        jailed
                          ? 'bg-crimson-950/75 border-rose-400/50 text-rose-200'
                          : onCd
                          ? 'bg-amber-950/75 border-amber-400/50 text-amber-200'
                          : isPicked
                          ? 'bg-gold-400 text-pine-950 border-gold-200 font-extrabold'
                          : 'bg-pine-950/85 border-emerald-400/45 text-emerald-100 hover:border-gold-300'
                      }`}
                    >
                      <span className="font-mono">#{entry.cardSerial}</span>
                      <span>{playerNamesMap[pid] || entry.playerName}</span>
                      <span className="font-mono text-[9.5px] opacity-80">
                        {jailed ? '🔒坐監' : onCd ? '⏳冷卻' : formatClockHMS(entry.joinedAtMs).slice(0, 5)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Step 2: Player Name Search + Selected Chips */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <label htmlFor="team-bet-player-input" className="block text-[11px] font-bold text-gold-300">
            ② 搜尋或點選投幣玩家（1～{MAX_TEAM_BET_SIZE} 人・本據點冷卻{' '}
            <span className="font-mono tabular-nums">{config.cooldownMinutes}</span> 分）
          </label>
          <button
            type="button"
            disabled={!canOperate || submitting}
            onClick={() => {
              audioFX.playTick();
              setKeypadOpen((v) => !v);
            }}
            className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[10.5px] font-extrabold transition-colors disabled:opacity-45 ${
              keypadOpen
                ? 'bg-gold-400 text-pine-950 border-gold-200'
                : 'pv-twist-well border-gold-500/35 text-gold-200'
            }`}
          >
            {keypadOpen ? '⌨️ 收起九宮格' : '⌨️ 單手九宮格'}
          </button>
        </div>

        {keypadOpen && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-pine-950/85 border border-gold-500/30 font-mono text-xs">
              <span className="text-[#9ebbb0]">快速點選編號加入 (1–{totalPlayers})：</span>
              <strong className="text-base text-gold-200">{keypadInput || '—'}</strong>
            </div>
            <PlayerNumberKeypad
              value={keypadInput}
              onChange={setKeypadInput}
              submitLabel="加入隊伍"
              disabled={!canOperate || submitting}
              onSubmit={() => {
                const n = Number(keypadInput);
                if (!Number.isInteger(n) || n < 1 || n > totalPlayers) {
                  audioFX.playError();
                  setStatusBanner({ ok: false, text: `請輸入 1 至 ${totalPlayers} 之間的玩家編號。` });
                  return;
                }
                togglePlayer(String(n));
                setKeypadInput('');
              }}
            />
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-3.5 h-3.5 text-[#8ea99d] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="team-bet-player-input"
              type="text"
              inputMode="text"
              value={playerInputText}
              onChange={(e) => setPlayerInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleApplyPlayerInput();
                }
              }}
              placeholder="搜尋或輸入玩家姓名（點下方姓名即可加入）"
              disabled={!canOperate || submitting}
              className="w-full min-h-[42px] pl-8 pr-8 rounded-xl bg-pine-950/90 border border-gold-500/35 text-xs text-white placeholder:text-[#7f9c90] focus:outline-none focus:border-gold-300 disabled:opacity-50"
            />
            {playerInputText && (
              <button
                type="button"
                aria-label="清除搜尋文字"
                onClick={() => setPlayerInputText('')}
                className="w-7 h-7 rounded-lg text-[#9eb9ad] hover:text-white flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <button
            type="button"
            disabled={!canOperate || submitting || !playerInputText.trim()}
            onClick={handleApplyPlayerInput}
            className="min-h-[42px] px-3.5 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center gap-1 shrink-0 disabled:opacity-45"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>加入</span>
          </button>
        </div>

        <div className="rounded-xl pv-well px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            <span className="text-[11px] font-bold text-[#b4cec2]">已選：</span>
            {selectedSerials.length === 0 ? (
              <span className="text-[11px] text-[#8ea99d]">
                尚未選擇（上限 {MAX_TEAM_BET_SIZE} 人）
              </span>
            ) : (
              selectedSerials.map((serial) => (
                <button
                  key={serial}
                  type="button"
                  onClick={() => togglePlayer(serial)}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gold-400/20 border border-gold-300/60 text-[11px] font-extrabold text-gold-100 active:scale-95"
                >
                  <span>{getDisplayName(serial)}</span>
                  <span aria-hidden="true">×</span>
                </button>
              ))
            )}
          </div>
          {selectedSerials.length > 0 && (
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setSelectedSerials([]);
              }}
              className="text-[11px] font-bold text-[#c7dbd2] hover:text-white underline underline-offset-2 shrink-0"
            >
              清空
            </button>
          )}
        </div>
      </div>

      {/* Status Banner (Strictly Confidential!) */}
      {statusBanner && (
        <div
          role={statusBanner.ok ? 'status' : 'alert'}
          aria-live="polite"
          className={`rounded-xl px-3.5 py-2.5 border text-xs font-extrabold flex items-center gap-2 ${
            statusBanner.ok
              ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-100'
              : 'bg-crimson-950/90 border-rose-400/70 text-rose-100'
          }`}
        >
          {statusBanner.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
          ) : (
            <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
          )}
          <span className="leading-snug">{statusBanner.text}</span>
        </div>
      )}

      {/* Per-base Summary Bar & Legend */}
      <div className="space-y-1.5">
        <div className="rounded-lg bg-black/30 border border-white/10 px-2.5 py-1.5 text-[10.5px] font-bold text-[#dceae3] font-mono tabular-nums text-center">
          目前檢視：據點 {selectedBaseId}（獨立冷卻）｜可投 {eligibleCount}｜冷卻 {activeCooldownCount}｜坐監 {jailedCount}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-bold text-[#c7dbd2] px-0.5">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
            可參與
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-zinc-500" aria-hidden="true" />
            本據點冷卻中（MM:SS）
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-rose-500" aria-hidden="true" />
            坐監中（禁用）
          </span>
        </div>
      </div>

      {/* Bound Players Pure-Name Grid */}
      {boundPlayers.length === 0 ? (
        <div className="rounded-xl pv-well px-3.5 py-5 text-center text-[11px] text-[#9cb6aa]">
          尚無已綁定姓名的玩家，請先請玩家完成身分綁定。
        </div>
      ) : filteredBoundPlayers.length === 0 ? (
        <div className="rounded-xl pv-well px-3.5 py-4 text-center text-[11px] text-[#9cb6aa]">
          找不到符合「{playerInputText.trim()}」的玩家姓名。
        </div>
      ) : (
        <div
          role="group"
          aria-label={`據點 ${selectedBaseId} 玩家姓名投幣選單`}
          className="grid grid-cols-2 sm:grid-cols-3 gap-1.5"
        >
          {filteredBoundPlayers.map((player) => {
            const { serial } = player;
            const displayName = getDisplayName(serial);
            const pid = toPlayerProfileKey(serial);
            const isJailed = jailStatusMap[pid]?.isJailed === true;
            const cd = baseCooldowns[pid];
            const remainingMs = cd ? cd.cooldownEndAt - serverNowMs : 0;
            const isCooling = !isJailed && remainingMs > 0;
            const isSelected = selectedSerials.includes(serial);
            const lastTimeShort = cd?.betTimeText ? cd.betTimeText : '';

            return (
              <button
                key={serial}
                type="button"
                disabled={isJailed || isCooling || !canOperate}
                aria-pressed={isSelected}
                title={`${displayName}${lastTimeShort ? `・據點${selectedBaseId}上次 ${lastTimeShort}` : ''}`}
                onClick={() => togglePlayer(serial)}
                className={`min-h-[50px] px-2.5 py-1.5 rounded-xl border flex flex-col items-center justify-center leading-tight transition-all ${
                  isJailed
                    ? 'bg-crimson-950/90 border-rose-500/70 text-rose-200 cursor-not-allowed'
                    : isCooling
                    ? 'bg-zinc-900/80 border-zinc-600/50 text-zinc-400 cursor-not-allowed opacity-80'
                    : isSelected
                    ? 'bg-gold-400 text-pine-950 border-gold-200 shadow-md ring-2 ring-gold-300/60 scale-[1.02]'
                    : 'bg-emerald-950/65 border-emerald-500/45 text-emerald-100 hover:bg-emerald-900/75 active:scale-95'
                }`}
              >
                <span className="text-[12.5px] font-extrabold leading-snug max-w-full truncate">
                  {displayName}
                </span>
                {isJailed ? (
                  <span className="text-[9.5px] font-extrabold text-rose-300 mt-0.5 flex items-center gap-0.5">
                    <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                    坐監
                  </span>
                ) : isCooling ? (
                  <span className="font-mono tabular-nums text-[9.5px] font-extrabold text-amber-300 mt-0.5 flex items-center gap-0.5">
                    <Clock className="w-2.5 h-2.5" aria-hidden="true" />
                    {formatRemainingMMSS(remainingMs)}
                  </span>
                ) : lastTimeShort ? (
                  <span
                    className={`font-mono tabular-nums text-[9px] mt-0.5 leading-none ${
                      isSelected ? 'text-pine-900/80 font-bold' : 'text-emerald-300/85'
                    }`}
                  >
                    上次 {lastTimeShort.slice(0, 5)}
                  </span>
                ) : (
                  <span
                    className={`text-[9px] mt-0.5 leading-none ${
                      isSelected ? 'text-pine-900/80 font-bold' : 'text-emerald-400/75'
                    }`}
                  >
                    可投
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Step 3: Gingerbread Coins Input (Confidential — NEVER reveals effective rate/steps/direction!) */}
      <div className="space-y-2 pt-1.5 border-t border-white/10">
        <label htmlFor="team-bet-coins-input" className="block text-[11px] font-bold text-gold-300">
          ③ 投入「薑餅幣」數量（每「付費」推動 1 格派發 2 張統一金色貼紙）
        </label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!canOperate || submitting || safeCoinsDisplay <= MIN_BET_COINS}
            aria-label="薑餅幣減 1"
            onClick={() => {
              audioFX.playTick();
              setCoinsInput((v) => Math.max(MIN_BET_COINS, Math.floor(v) - 1));
            }}
            className="min-w-[44px] min-h-[44px] rounded-xl pv-btn-ghost font-mono text-lg font-extrabold flex items-center justify-center shrink-0 disabled:opacity-40"
          >
            −
          </button>
          <input
            id="team-bet-coins-input"
            type="number"
            inputMode="numeric"
            min={MIN_BET_COINS}
            max={MAX_BET_COINS}
            value={coinsInput}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === '') {
                setCoinsInput(0);
                return;
              }
              const parsed = Math.floor(Number(raw));
              if (Number.isFinite(parsed)) {
                setCoinsInput(Math.max(0, Math.min(MAX_BET_COINS, parsed)));
              }
            }}
            disabled={!canOperate || submitting}
            className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-pine-950/90 border border-gold-500/40 text-center font-mono tabular-nums text-base font-extrabold text-gold-200 focus:outline-none focus:border-gold-300 disabled:opacity-50 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          <button
            type="button"
            disabled={!canOperate || submitting || safeCoinsDisplay >= MAX_BET_COINS}
            aria-label="薑餅幣加 1"
            onClick={() => {
              audioFX.playTick();
              setCoinsInput((v) => Math.min(MAX_BET_COINS, Math.floor(v) + 1));
            }}
            className="min-w-[44px] min-h-[44px] rounded-xl pv-btn-brass font-mono text-lg font-extrabold flex items-center justify-center shrink-0 disabled:opacity-40"
          >
            +
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_COIN_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={!canOperate || submitting}
              onClick={() => {
                audioFX.playTick();
                setCoinsInput(preset);
              }}
              className={`flex-1 min-w-[48px] min-h-[34px] px-2 rounded-lg border font-mono tabular-nums text-[11px] font-extrabold transition-all active:scale-95 disabled:opacity-45 ${
                safeCoinsDisplay === preset
                  ? 'bg-gold-400 text-pine-950 border-gold-200'
                  : 'pv-well border-white/15 text-[#dceae3] hover:border-gold-400/50'
              }`}
            >
              {preset} 幣
            </button>
          ))}
        </div>
        <div className="rounded-lg bg-black/30 border border-white/10 px-2.5 py-2 text-[10.5px] text-[#cfe3da] leading-relaxed">
          3–5 人：每 2 枚薑餅幣推 1 格｜1–2 人：每 3 枚薑餅幣推 1 格｜藍隊單人：每 2 枚薑餅幣推 1 格（單次上限 3 格；紅鼻隊長額外 +1 格）。每「付費」推動 1 格派發 2 張統一金色貼紙；紅鼻隊長額外 +1 格為免費推動不計貼紙。
        </div>
      </div>

      {/* Step 4: Red-Nose Captain Toggle (+1 progress step above cap) */}
      <div className="space-y-1.5 pt-1 border-t border-white/10">
        <div className="text-[11px] font-bold text-gold-300">
          ④ 是否存在紅鼻隊長？（上限外額外 +1 格）
        </div>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="是否存在紅鼻隊長">
          <button
            type="button"
            disabled={!canOperate || submitting}
            aria-pressed={!hasRedNoseCaptain}
            onClick={() => {
              audioFX.playTick();
              setHasRedNoseCaptain(false);
            }}
            className={`min-h-[44px] rounded-xl border text-xs font-extrabold flex items-center justify-center transition-all active:scale-95 ${
              !hasRedNoseCaptain
                ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-100 shadow'
                : 'pv-well border-white/15 text-[#b4cec2] hover:text-white'
            }`}
          >
            無紅鼻隊長
          </button>
          <button
            type="button"
            disabled={!canOperate || submitting}
            aria-pressed={hasRedNoseCaptain}
            onClick={() => {
              audioFX.playTick();
              setHasRedNoseCaptain(true);
            }}
            className={`min-h-[44px] rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1 transition-all active:scale-95 ${
              hasRedNoseCaptain
                ? 'bg-amber-600/90 border-gold-200 text-pine-950 shadow ring-2 ring-gold-300/60'
                : 'pv-well border-amber-400/35 text-amber-200 hover:bg-amber-950/50'
            }`}
          >
            <span>🦌 有紅鼻隊長（上限外 +1 格）</span>
          </button>
        </div>
      </div>

      {/* Primary Action Button (Strictly Confidential: zero direction/faction/rate/steps!) */}
      <button
        type="button"
        disabled={!canOperate || submitting || selectedSerials.length === 0}
        onClick={handleOpenConfirm}
        className="w-full min-h-[50px] py-3 px-4 rounded-xl pv-btn-brass font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-45"
      >
        <Coins className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="font-mono tabular-nums">
          確認登記投幣（{selectedSerials.length}/{MAX_TEAM_BET_SIZE} 人・{safeCoinsDisplay} 幣
          {hasRedNoseCaptain ? '・紅鼻+1' : ''}）
        </span>
      </button>

      {/* Unified Jail Sync Notice (Read-only; replaces duplicate jail toggle drawer) */}
      <div className="pt-1.5 border-t border-white/10 text-[10.5px] text-[#bfd7cd] leading-snug flex items-start gap-1.5">
        <Lock className="w-3.5 h-3.5 text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
        <span>坐監名單已自動同步全場監獄系統（坐監者自動禁用投幣；收押／放監請於上方監獄面板操作）。</span>
      </div>

      {/* Secondary Confirmation Modal (Zero faction/direction/rate leakage!) */}
      <BottomSheetModal
        open={confirmOpen}
        onClose={() => {
          if (!submitting) setConfirmOpen(false);
        }}
        variant="twist"
        emoji="💰"
        title="確認登記投幣"
        subtitle={`據點 ${selectedBaseId}・送出後由系統自動判定方向與格數並保密結算`}
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-xl pv-twist-well border-gold-400/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#d5c3d1] font-bold">駐守據點</span>
              <span className="font-serif font-extrabold text-gold-200">
                {activeBaseInfo?.name ?? `據點 ${selectedBaseId}`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#d5c3d1] font-bold">參與人數</span>
              <span className="font-mono tabular-nums font-extrabold text-white text-sm">
                {selectedSerials.length} 人
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#d5c3d1] font-bold">投入薑餅幣</span>
              <span className="font-mono tabular-nums font-extrabold text-gold-100 text-base">
                {safeCoinsDisplay} 枚
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#d5c3d1] font-bold">紅鼻隊長</span>
              <span className="font-extrabold text-gold-200">
                {hasRedNoseCaptain ? '🦌 有（上限外額外 +1 格）' : '無'}
              </span>
            </div>
            <div className="rounded-lg bg-black/25 border border-gold-400/25 px-3 py-2 text-[11px] text-[#e7d8e4] leading-relaxed">
              方向與推動格數將由系統後台依真實陣營保密自動結算。
            </div>
            <div className="space-y-1.5 pt-1 border-t border-white/10">
              <div className="text-[11px] text-[#d5c3d1] font-bold">參與玩家</div>
              <div className="flex flex-wrap gap-1.5">
                {selectedSerials.map((s) => (
                  <span
                    key={s}
                    className="px-2.5 py-1 rounded-full bg-gold-400/20 border border-gold-300/60 font-extrabold text-gold-100"
                  >
                    {getDisplayName(s)}
                  </span>
                ))}
              </div>
            </div>
            <div className="rounded-lg bg-black/30 border border-white/10 px-3 py-2 text-[11px] text-[#cfe3da] leading-relaxed">
              確認後將僅鎖定上述成員於{' '}
              <strong className="font-mono text-gold-200">據點 {selectedBaseId}</strong> 的{' '}
              <strong className="font-mono text-gold-200">{config.cooldownMinutes} 分鐘</strong>{' '}
              獨立冷卻（不影響其他據點），請於完成後
              {stickerGuide.exact !== null ? (
                <>
                  統一派發{' '}
                  <strong className="font-mono text-gold-200">
                    {stickerGuide.exact} 張金色榮譽貼紙
                  </strong>
                  （付費推動 {stickerGuide.paidStepsExact} 格 × 2 張
                  {hasRedNoseCaptain ? '；紅鼻隊長額外 +1 格不計貼紙' : ''}）。
                </>
              ) : (
                <>
                  依每「付費」推動 1 格派發 2 張統一金色貼紙（一般單人每 3 幣/格：派{' '}
                  <strong className="font-mono text-gold-200">
                    {stickerGuide.generalStickers} 張
                  </strong>
                  ；藍隊單人每 2 幣/格：派{' '}
                  <strong className="font-mono text-gold-200">
                    {stickerGuide.soloBlueStickers} 張
                  </strong>
                  ）。
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setConfirmOpen(false)}
              className="min-h-[48px] rounded-xl pv-btn-ghost font-extrabold text-xs disabled:opacity-50"
            >
              返回修改
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleCommitBet()}
              className="min-h-[48px] rounded-xl pv-btn-brass font-extrabold text-sm disabled:opacity-50"
            >
              {submitting ? '登記中…' : '確定登記'}
            </button>
          </div>
        </div>
      </BottomSheetModal>

      <BottomSheetModal
        open={queueQrOpen}
        onClose={() => setQueueQrOpen(false)}
        title={`📱 據點 ${selectedBaseId} 自助投幣排隊 QR`}
      >
        <div className="space-y-3 text-center pb-2">
          <div className="text-xs text-[#c7ddd3] leading-relaxed">
            請玩家用手機掃描此 QR Code 加入「{activeBaseInfo?.name ?? `據點 ${selectedBaseId}`}」自助排隊，
            你只需核對實體薑餅幣並按「✅ 一鍵帶入隊伍」確認即可。
          </div>
          <div className="inline-flex flex-col items-center p-4 rounded-2xl bg-white shadow-lg">
            {queueQrUrl ? (
              <img
                src={queueQrUrl}
                alt={`據點 ${selectedBaseId} 自助投幣排隊 QR Code`}
                className="w-56 h-56"
              />
            ) : (
              <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-600">
                產生 QR 中…
              </div>
            )}
            <div className="mt-2 font-mono text-xs font-extrabold text-pine-950">
              據點 {selectedBaseId} · {activeBaseInfo?.name ?? `據點 ${selectedBaseId}`}
            </div>
          </div>
        </div>
      </BottomSheetModal>
    </div>
  );
};
