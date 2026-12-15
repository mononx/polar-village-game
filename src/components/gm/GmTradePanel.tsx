import React, { useEffect, useMemo, useState } from 'react';
import { audioFX } from '../../lib/audio';
import type { LiveConnectionStatus, StaffCloudRole } from '../../lib/liveSync';
import { normalizeCardSerial } from '../../lib/playerIdentity';
import {
  clampTradeCoins,
  generateTradePropId,
  type TradeCodeEntry,
  type TradeProp,
  type TradeRecord,
  type TradeStatus,
  type TradeWallet,
} from '../../lib/tradeSystem';
import {
  adjustPlayerWalletCoinsInCloud,
  clearAllTradeSystemInCloud,
  clearTradeLogsAndCodesInCloud,
  deleteTradePropInCloud,
  saveTradePropInCloud,
  seedDemoTradeSystemInCloud,
  setPlayerWalletCoinsInCloud,
  subscribeGmTradeSystem,
} from '../../lib/tradeSystemGm';
import {
  ArrowLeftRight,
  Backpack,
  CheckCircle2,
  Cloud,
  Coins,
  Edit3,
  History,
  Lock,
  Minus,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';

export interface GmTradePanelProps {
  syncConfigured: boolean;
  liveStatus: LiveConnectionStatus;
  cloudRole: StaffCloudRole;
  roleShortTag: string;
  serverTimeOffsetMs: number;
  onOpenCloudLogin?: () => void;
  onToast?: (msg: string) => void;
}

interface PropDraftForm {
  id: string;
  isNew: boolean;
  name: string;
  description: string;
  holderCard: string;
  active: boolean;
}

const OFFICIAL_CARD_SERIAL_OPTIONS: string[] = Array.from(
  { length: 30 },
  (_, idx) => `PV-${String(idx + 1).padStart(2, '0')}`,
);

function createEmptyPropDraft(): PropDraftForm {
  return {
    id: generateTradePropId('prop'),
    isNew: true,
    name: '',
    description: '',
    holderCard: '',
    active: true,
  };
}

function draftFromProp(p: TradeProp): PropDraftForm {
  return {
    id: p.id,
    isNew: false,
    name: p.name,
    description: p.description,
    holderCard: p.holderCard,
    active: p.active,
  };
}

function formatClockHMS(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 8);
}

export const GmTradePanel: React.FC<GmTradePanelProps> = ({
  syncConfigured,
  liveStatus,
  cloudRole,
  serverTimeOffsetMs,
  onOpenCloudLogin,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<'logs' | 'props' | 'wallets'>('logs');
  const [wallets, setWallets] = useState<TradeWallet[]>([]);
  const [propsList, setPropsList] = useState<TradeProp[]>([]);
  const [trades, setTrades] = useState<TradeRecord[]>([]);
  const [codes, setCodes] = useState<TradeCodeEntry[]>([]);
  const [syncError, setSyncError] = useState<string>('');
  const [localError, setLocalError] = useState<string>('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Filters & search
  const [statusFilter, setStatusFilter] = useState<'all' | TradeStatus>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Prop editor
  const [editingProp, setEditingProp] = useState<PropDraftForm | null>(null);
  const [confirmDeletePropId, setConfirmDeletePropId] = useState<string | null>(null);

  // Wallet editor
  const [walletCardSerial, setWalletCardSerial] = useState<string>('PV-03');
  const [walletCoinsInput, setWalletCoinsInput] = useState<string>('10');

  // Clear confirmations
  const [confirmClearLogs, setConfirmClearLogs] = useState<boolean>(false);
  const [confirmClearAll, setConfirmClearAll] = useState<boolean>(false);

  const isCommand = cloudRole === 'command';
  const isStaff = cloudRole === 'command' || cloudRole === 'staff';

  useEffect(() => {
    if (!syncConfigured || !isStaff) {
      setWallets([]);
      setPropsList([]);
      setTrades([]);
      setCodes([]);
      setSyncError('');
      return;
    }
    return subscribeGmTradeSystem({
      onWallets: (w) => {
        setSyncError('');
        setWallets(w);
      },
      onProps: (p) => {
        setSyncError('');
        setPropsList(p);
      },
      onTrades: (t) => {
        setSyncError('');
        setTrades(t);
      },
      onCodes: (c) => {
        setSyncError('');
        setCodes(c);
      },
      onError: (err) => setSyncError(err),
    });
  }, [syncConfigured, isStaff]);

  useEffect(() => {
    if (!confirmDeletePropId) return;
    const id = window.setTimeout(() => setConfirmDeletePropId(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmDeletePropId]);

  useEffect(() => {
    if (!confirmClearLogs) return;
    const id = window.setTimeout(() => setConfirmClearLogs(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmClearLogs]);

  useEffect(() => {
    if (!confirmClearAll) return;
    const id = window.setTimeout(() => setConfirmClearAll(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmClearAll]);

  const tradeStats = useMemo(() => {
    let pending = 0;
    let completed = 0;
    for (const t of trades) {
      if (t.status === 'pending') pending += 1;
      if (t.status === 'completed') completed += 1;
    }
    return {
      total: trades.length,
      pending,
      completed,
      activeCodes: codes.filter((c) => !c.used).length,
    };
  }, [trades, codes]);

  const filteredTrades = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return trades.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (q) {
        const hay = `${t.fromCard} ${t.fromName} ${t.toCard} ${t.toName} ${t.propName} ${t.code}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [trades, statusFilter, searchQuery]);

  if (!syncConfigured) {
    return (
      <div className="rounded-2xl pv-twist-well border border-amber-400/45 p-4 space-y-2 text-xs text-center">
        <div className="font-serif text-sm font-extrabold text-gold-200">
          尚未設定 Firebase 雲端資料庫
        </div>
        <p className="text-[#d3c1cf] leading-relaxed">
          接駁 Firebase Realtime Database 後，即可即時監控玩家間的秘密道具交易流向與管理村民交易錢包。
        </p>
      </div>
    );
  }

  if (cloudRole === 'none') {
    return (
      <div className="rounded-2xl pv-twist-well border border-sky-400/45 p-4 space-y-3 text-xs text-center">
        <div className="w-11 h-11 mx-auto rounded-2xl bg-sky-950/80 border border-sky-400/50 flex items-center justify-center text-sky-200">
          <Lock className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <div className="font-serif text-sm font-extrabold text-gold-200">
            須登入工作人員雲端帳號
          </div>
          <p className="text-[#d3c1cf] leading-relaxed">
            為保障玩家交易紀錄與道具流向隱私，秘密交易監控台僅開放予已登入的總控與關主查看。
          </p>
        </div>
        {onOpenCloudLogin && (
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              onOpenCloudLogin();
            }}
            className="w-full min-h-[48px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
          >
            <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>☁️ 登入工作人員帳號查看交易系統</span>
          </button>
        )}
      </div>
    );
  }

  const handleSeedDemo = async () => {
    if (!isCommand) return;
    audioFX.playTick();
    setBusyKey('seed-demo');
    setLocalError('');
    const res = await seedDemoTradeSystemInCloud({
      nowMs: Date.now() + serverTimeOffsetMs,
    });
    setBusyKey(null);
    if (res.ok) {
      audioFX.playVictory();
      onToast?.('✨ 已載入示範秘密道具與村民錢包（PV-03、PV-07、PV-11、PV-15）！');
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleSaveProp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCommand || !editingProp) return;
    audioFX.unlock();
    setBusyKey('save-prop');
    setLocalError('');
    const res = await saveTradePropInCloud({
      id: editingProp.id,
      name: editingProp.name,
      description: editingProp.description,
      holderCard: editingProp.holderCard,
      active: editingProp.active,
      updatedAtMs: Date.now() + serverTimeOffsetMs,
    });
    setBusyKey(null);
    if (res.ok) {
      audioFX.playVictory();
      const savedName = editingProp.name.trim();
      setEditingProp(null);
      onToast?.(`✅ 已儲存秘密道具「${savedName}」`);
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleTogglePropActive = async (prop: TradeProp) => {
    if (!isCommand) return;
    audioFX.playTick();
    setBusyKey(`toggle:${prop.id}`);
    setLocalError('');
    const res = await saveTradePropInCloud({
      ...prop,
      active: !prop.active,
      updatedAtMs: Date.now() + serverTimeOffsetMs,
    });
    setBusyKey(null);
    if (res.ok) {
      onToast?.(!prop.active ? `✅ 已啟用道具「${prop.name}」` : `⏸ 已停用道具「${prop.name}」`);
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleDeleteProp = async (prop: TradeProp) => {
    if (!isCommand) return;
    if (confirmDeletePropId !== prop.id) {
      audioFX.playWarningTick();
      setConfirmDeletePropId(prop.id);
      return;
    }
    setConfirmDeletePropId(null);
    setBusyKey(`del:${prop.id}`);
    setLocalError('');
    const res = await deleteTradePropInCloud(prop.id);
    setBusyKey(null);
    if (res.ok) {
      audioFX.playTick();
      onToast?.(`已刪除道具「${prop.name}」`);
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleSetWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCommand) return;
    audioFX.unlock();
    const coins = clampTradeCoins(Number(walletCoinsInput), 9999);
    const serial = normalizeCardSerial(walletCardSerial);
    setBusyKey('set-wallet');
    setLocalError('');
    const res = await setPlayerWalletCoinsInCloud({
      cardSerial: serial,
      coins,
      nowMs: Date.now() + serverTimeOffsetMs,
    });
    setBusyKey(null);
    if (res.ok) {
      audioFX.playVictory();
      onToast?.(`✅ 已設定 ${serial} 錢包餘額為 ${coins} 枚薑餅幣`);
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleAdjustWallet = async (cardSerial: string, delta: number) => {
    if (!isCommand) return;
    audioFX.playTick();
    setBusyKey(`adj:${cardSerial}`);
    setLocalError('');
    const res = await adjustPlayerWalletCoinsInCloud({
      cardSerial,
      delta,
      nowMs: Date.now() + serverTimeOffsetMs,
    });
    setBusyKey(null);
    if (res.ok) {
      onToast?.(`🪙 ${cardSerial} 餘額更新為 ${res.nextCoins} 枚`);
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleClearLogsOnly = async () => {
    if (!isCommand) return;
    if (!confirmClearLogs) {
      audioFX.playWarningTick();
      setConfirmClearLogs(true);
      return;
    }
    setConfirmClearLogs(false);
    setBusyKey('clear-logs');
    setLocalError('');
    const res = await clearTradeLogsAndCodesInCloud();
    setBusyKey(null);
    if (res.ok) {
      audioFX.playTick();
      onToast?.('🗑️ 已清空交易紀錄與一次性交易碼（保留道具與錢包）');
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleClearAll = async () => {
    if (!isCommand) return;
    if (!confirmClearAll) {
      audioFX.playWarningTick();
      setConfirmClearAll(true);
      return;
    }
    setConfirmClearAll(false);
    setBusyKey('clear-all');
    setLocalError('');
    const res = await clearAllTradeSystemInCloud();
    setBusyKey(null);
    if (res.ok) {
      audioFX.playTick();
      onToast?.('🧹 已完全清空交易系統資料（錢包、道具、交易碼與紀錄）');
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Live Cloud Status Strip */}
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
              ? '雲端訊號重連中，恢復後自動同步'
              : isCommand
              ? '總控管理模式（即時交易流向＋錢包道具調度）'
              : '關主檢視模式（即時查看成交紀錄與道具持有人）'}
          </span>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-black/35 border border-emerald-400/40 font-mono tabular-nums font-extrabold text-emerald-100 shrink-0 whitespace-nowrap">
          已成交 {tradeStats.completed} 筆
        </span>
      </div>

      {(syncError || localError) && (
        <div
          role="alert"
          className="rounded-xl bg-crimson-900/80 border border-rose-400/50 px-3 py-2 text-[11px] font-bold text-rose-100 text-center"
        >
          {localError || syncError}
        </div>
      )}

      {/* 3-Col KPI */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl pv-twist-well border border-gold-500/35 p-2.5 text-center">
          <div className="text-[10.5px] font-bold text-[#d3c1cf]">交易總筆數</div>
          <div className="font-mono tabular-nums text-base font-extrabold text-gold-200 mt-0.5">
            {tradeStats.total}
            {tradeStats.pending > 0 && (
              <span className="text-[10.5px] text-amber-300 ml-1">({tradeStats.pending}待)</span>
            )}
          </div>
        </div>
        <div className="rounded-xl pv-twist-well border border-emerald-400/35 p-2.5 text-center">
          <div className="text-[10.5px] font-bold text-emerald-200">上架道具</div>
          <div className="font-mono tabular-nums text-base font-extrabold text-emerald-100 mt-0.5">
            {propsList.length} 件
          </div>
        </div>
        <div className="rounded-xl pv-twist-well border border-sky-400/35 p-2.5 text-center">
          <div className="text-[10.5px] font-bold text-sky-200">建檔錢包</div>
          <div className="font-mono tabular-nums text-base font-extrabold text-sky-100 mt-0.5">
            {wallets.length} 戶
          </div>
        </div>
      </div>

      {/* Command Quick Demo Seeder */}
      {isCommand && (
        <button
          type="button"
          disabled={busyKey === 'seed-demo'}
          onClick={() => void handleSeedDemo()}
          className="w-full min-h-[46px] px-3.5 py-2 rounded-xl pv-btn-ghost border-gold-400/45 text-gold-200 font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{busyKey === 'seed-demo' ? '載入示範資料中…' : '✨ 載入示範道具與錢包'}</span>
        </button>
      )}

      {/* 3-Tab Switcher */}
      <div
        className="grid grid-cols-3 gap-1 p-1 rounded-xl pv-twist-well"
        role="tablist"
        aria-label="交易管理功能切換"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'logs'}
          onClick={() => {
            audioFX.playTick();
            setSubTab('logs');
          }}
          className={`min-h-[44px] py-2 px-1.5 rounded-lg text-[11px] font-extrabold border whitespace-nowrap transition-colors ${
            subTab === 'logs'
              ? 'pv-btn-brass'
              : 'bg-transparent border-transparent text-[#d3c1cf] hover:text-white'
          }`}
        >
          📜 交易紀錄 ({trades.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'props'}
          onClick={() => {
            audioFX.playTick();
            setSubTab('props');
          }}
          className={`min-h-[44px] py-2 px-1.5 rounded-lg text-[11px] font-extrabold border whitespace-nowrap transition-colors ${
            subTab === 'props'
              ? 'pv-btn-brass'
              : 'bg-transparent border-transparent text-[#d3c1cf] hover:text-white'
          }`}
        >
          🎒 道具持有人 ({propsList.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'wallets'}
          onClick={() => {
            audioFX.playTick();
            setSubTab('wallets');
          }}
          className={`min-h-[44px] py-2 px-1.5 rounded-lg text-[11px] font-extrabold border whitespace-nowrap transition-colors ${
            subTab === 'wallets'
              ? 'pv-btn-brass'
              : 'bg-transparent border-transparent text-[#d3c1cf] hover:text-white'
          }`}
        >
          🪙 村民錢包 ({wallets.length})
        </button>
      </div>

      {/* TAB 1: Live Trade Log */}
      {subTab === 'logs' && (
        <div className="space-y-3">
          <search className="space-y-2">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="按交易狀態篩選">
              {(
                [
                  { id: 'all', label: `全部 (${trades.length})` },
                  { id: 'pending', label: '⏳ 待確認' },
                  { id: 'completed', label: '✅ 已成交' },
                  { id: 'rejected', label: '✕ 已拒絕' },
                  { id: 'expired', label: '⌛ 已逾時' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={statusFilter === opt.id}
                  onClick={() => {
                    audioFX.playTick();
                    setStatusFilter(opt.id);
                  }}
                  className={`min-h-[40px] px-2.5 py-1 rounded-xl text-[11px] font-extrabold border whitespace-nowrap ${
                    statusFilter === opt.id ? 'pv-btn-brass' : 'pv-btn-ghost text-[#d3c1cf]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <label htmlFor="gm-trade-log-search" className="block text-[11px] font-bold text-[#cbb8c6]">
                搜尋村民證號、玩家姓名或道具名稱
              </label>
              <div className="relative flex items-center gap-1.5">
                <div className="relative flex-1 min-w-0">
                  <Search
                    className="w-4 h-4 text-[#9e8d9a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="gm-trade-log-search"
                    type="search"
                    enterKeyHint="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="輸入證號、名字或道具名…"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl pv-twist-well border border-white/15 text-base sm:text-xs font-bold text-[#f5f3ea] placeholder:text-[#867682] focus:outline-none focus:border-gold-300"
                  />
                </div>
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="清除搜尋"
                    onClick={() => setSearchQuery('')}
                    className="w-11 h-11 shrink-0 rounded-xl pv-btn-ghost flex items-center justify-center text-[#d3c1cf]"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </search>

          {filteredTrades.length === 0 ? (
            <div className="rounded-2xl pv-twist-well border border-white/10 p-5 text-center text-[#cbb8c6] space-y-1">
              <div className="font-bold text-gold-200 flex items-center justify-center gap-1.5">
                <History className="w-4 h-4" aria-hidden="true" />
                <span>{trades.length === 0 ? '尚無任何玩家交易紀錄' : '找不到符合條件的交易紀錄'}</span>
              </div>
              <div className="text-[11px]">
                玩家於「💱 交易台（#/trade）」完成掃碼確認後，每筆轉手流向會即時顯示於此。
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredTrades.map((t) => {
                const badge =
                  t.status === 'completed'
                    ? { label: '✅ 已成交', cls: 'bg-emerald-950/85 border-emerald-400/50 text-emerald-200' }
                    : t.status === 'pending'
                    ? { label: '⏳ 待確認', cls: 'bg-sky-950/85 border-sky-400/50 text-sky-200' }
                    : t.status === 'expired'
                    ? { label: '⌛ 已逾時', cls: 'bg-amber-950/85 border-amber-400/50 text-amber-200' }
                    : { label: '✕ 已拒絕', cls: 'bg-crimson-900/80 border-rose-400/50 text-rose-200' };

                return (
                  <article
                    key={t.id}
                    className="rounded-2xl pv-twist-well border border-gold-500/30 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-extrabold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className="font-mono text-[10.5px] text-[#cbb8c6]">#{t.code}</span>
                      </div>
                      <span className="font-mono tabular-nums text-[10.5px] text-[#a896a4]">
                        {formatClockHMS(t.completedAtMs ?? t.createdAtMs)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap font-extrabold text-xs text-[#f5f3ea]">
                      <span className="px-1.5 py-0.5 rounded bg-black/40 border border-white/15 font-mono text-gold-200">
                        {t.fromCard}
                      </span>
                      <span>{t.fromName}</span>
                      <ArrowLeftRight className="w-3.5 h-3.5 text-gold-300 shrink-0" aria-hidden="true" />
                      <span className="px-1.5 py-0.5 rounded bg-black/40 border border-white/15 font-mono text-gold-200">
                        {t.toCard}
                      </span>
                      <span>{t.toName}</span>
                    </div>

                    <div className="text-[11px] text-[#d5c3d1]">
                      道具：<span className="font-bold text-gold-100">{t.propName}</span> · 交換金幣：
                      <span className="font-mono font-bold text-gold-200">{t.coinsAmount} 枚</span>
                    </div>

                    {t.failReason && (
                      <div className="text-[11px] text-rose-200 font-bold">
                        原因：{t.failReason}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {isCommand && (trades.length > 0 || codes.length > 0) && (
            <button
              type="button"
              disabled={busyKey === 'clear-logs'}
              onClick={() => void handleClearLogsOnly()}
              className={`w-full min-h-[44px] py-2 px-3 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 ${
                confirmClearLogs
                  ? 'bg-crimson-700 border-amber-300 text-white shadow'
                  : 'pv-btn-ghost border-amber-400/45 text-amber-200'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                {busyKey === 'clear-logs'
                  ? '清除中…'
                  : confirmClearLogs
                  ? '⚠️ 再點一次確認清除交易紀錄（保留道具與錢包）'
                  : '🗑️ 僅清除交易紀錄與交易碼（保留道具與錢包）'}
              </span>
            </button>
          )}
        </div>
      )}

      {/* TAB 2: Props & Holders CRUD */}
      {subTab === 'props' && (
        <div className="space-y-3">
          {isCommand && !editingProp && (
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setLocalError('');
                setEditingProp(createEmptyPropDraft());
              }}
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>＋ 新增秘密道具並指派持有人</span>
            </button>
          )}

          {isCommand && editingProp && (
            <form
              onSubmit={(e) => void handleSaveProp(e)}
              aria-labelledby="gm-trade-prop-form-title"
              className="rounded-2xl pv-twist-well border border-gold-400/60 p-3.5 space-y-3 pv-pop-in"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 id="gm-trade-prop-form-title" className="font-serif text-sm font-extrabold text-gold-200">
                  {editingProp.isNew ? '✨ 新增秘密道具' : '✏️ 編輯秘密道具／更改持有人'}
                </h3>
                <button
                  type="button"
                  aria-label="關閉道具編輯視窗"
                  onClick={() => {
                    audioFX.playTick();
                    setEditingProp(null);
                  }}
                  className="w-11 h-11 rounded-xl pv-btn-ghost flex items-center justify-center text-[#d3c1cf]"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-1">
                <label htmlFor="gm-prop-name" className="block text-[11px] font-extrabold text-gold-200">
                  道具名稱 *
                </label>
                <input
                  id="gm-prop-name"
                  name="propName"
                  type="text"
                  required
                  maxLength={60}
                  value={editingProp.name}
                  onChange={(e) => setEditingProp({ ...editingProp, name: e.target.value })}
                  placeholder="例如：銅製雪夜鈴鐺"
                  className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/40 border border-white/20 text-base sm:text-xs font-bold text-[#f5f3ea] focus:outline-none focus:border-gold-300"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="gm-prop-desc" className="block text-[11px] font-extrabold text-gold-200">
                  道具說明（僅持有人於交易台可見）
                </label>
                <textarea
                  id="gm-prop-desc"
                  name="propDescription"
                  rows={2}
                  maxLength={240}
                  value={editingProp.description}
                  onChange={(e) => setEditingProp({ ...editingProp, description: e.target.value })}
                  placeholder="說明用途或談判價值…"
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/20 text-base sm:text-xs text-[#f5f3ea] focus:outline-none focus:border-gold-300"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="gm-prop-holder" className="block text-[11px] font-extrabold text-gold-200">
                  目前持有人村民證編號（留空表示尚未發出）
                </label>
                <select
                  id="gm-prop-holder"
                  name="holderCard"
                  value={editingProp.holderCard}
                  onChange={(e) => setEditingProp({ ...editingProp, holderCard: e.target.value })}
                  className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/40 border border-gold-500/45 font-mono text-base sm:text-xs font-bold text-gold-200 focus:outline-none focus:border-gold-300"
                >
                  <option value="">（尚未指定／庫存中）</option>
                  {OFFICIAL_CARD_SERIAL_OPTIONS.map((serial) => (
                    <option key={serial} value={serial}>
                      {serial}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 min-h-[44px] rounded-xl bg-black/30 px-3 py-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingProp.active}
                  onChange={(e) => setEditingProp({ ...editingProp, active: e.target.checked })}
                  className="accent-[#dfb860] w-4 h-4 shrink-0"
                />
                <span className="font-bold text-[#f5f3ea]">✅ 啟用此道具（允許玩家交易轉手）</span>
              </label>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setEditingProp(null);
                  }}
                  className="min-h-[48px] px-4 py-2 rounded-xl pv-btn-ghost font-extrabold text-xs"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={busyKey === 'save-prop'}
                  className="flex-1 min-h-[48px] px-4 py-2 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{busyKey === 'save-prop' ? '儲存中…' : '💾 儲存道具設定'}</span>
                </button>
              </div>
            </form>
          )}

          {propsList.length === 0 ? (
            <div className="rounded-2xl pv-twist-well border border-white/10 p-5 text-center text-[#cbb8c6] space-y-1">
              <div className="font-bold text-gold-200 flex items-center justify-center gap-1.5">
                <Backpack className="w-4 h-4" aria-hidden="true" />
                <span>尚未建立任何秘密道具</span>
              </div>
              <div className="text-[11px]">
                {isCommand
                  ? '可點擊上方「✨ 載入示範道具與錢包」或「＋ 新增秘密道具」快速建立。'
                  : '請等待總控新增或指派秘密道具。'}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {propsList.map((prop) => (
                <article
                  key={prop.id}
                  className={`rounded-2xl pv-twist-well border p-3.5 space-y-2 ${
                    prop.active ? 'border-gold-500/35' : 'border-white/15 opacity-75'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-extrabold">
                        <span className="px-2 py-0.5 rounded bg-gold-400/20 border border-gold-400/50 text-gold-200 font-mono">
                          {prop.holderCard ? `持有人：${prop.holderCard}` : '未指派持有人'}
                        </span>
                        {!prop.active && (
                          <span className="px-2 py-0.5 rounded bg-black/50 border border-white/20 text-[#9e8d9a]">
                            已停用
                          </span>
                        )}
                      </div>
                      <h4 className="font-serif text-sm font-extrabold text-gold-100">{prop.name}</h4>
                      {prop.description && (
                        <p className="text-[11px] text-[#cbb8c6] leading-relaxed">{prop.description}</p>
                      )}
                    </div>
                  </div>

                  {isCommand && (
                    <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => {
                          audioFX.playTick();
                          setLocalError('');
                          setEditingProp(draftFromProp(prop));
                        }}
                        className="min-h-[44px] px-2 py-1.5 rounded-xl pv-btn-ghost text-[11px] font-extrabold text-gold-200 flex items-center justify-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>編輯／過戶</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `toggle:${prop.id}`}
                        onClick={() => void handleTogglePropActive(prop)}
                        className="min-h-[44px] px-2 py-1.5 rounded-xl pv-btn-ghost text-[11px] font-extrabold text-[#e2d3df] disabled:opacity-50"
                      >
                        {prop.active ? '暫停交易' : '恢復啟用'}
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `del:${prop.id}`}
                        onClick={() => void handleDeleteProp(prop)}
                        className={`min-h-[44px] px-2 py-1.5 rounded-xl border text-[11px] font-extrabold flex items-center justify-center gap-1 transition-colors disabled:opacity-50 ${
                          confirmDeletePropId === prop.id
                            ? 'bg-crimson-700 border-amber-300 text-white shadow'
                            : 'pv-btn-ghost border-rose-500/40 text-rose-200'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{confirmDeletePropId === prop.id ? '確認刪除' : '刪除'}</span>
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Wallets CRUD */}
      {subTab === 'wallets' && (
        <div className="space-y-3">
          {isCommand && (
            <form
              onSubmit={(e) => void handleSetWallet(e)}
              aria-labelledby="gm-wallet-form-title"
              className="rounded-2xl pv-twist-well border border-gold-400/50 p-3.5 space-y-3"
            >
              <h3 id="gm-wallet-form-title" className="font-serif text-sm font-extrabold text-gold-200 flex items-center gap-1.5">
                <Coins className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                <span>設定／初始化村民交易錢包</span>
              </h3>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label htmlFor="gm-wallet-serial" className="block text-[11px] font-extrabold text-gold-200">
                    村民證編號 *
                  </label>
                  <select
                    id="gm-wallet-serial"
                    name="cardSerial"
                    value={walletCardSerial}
                    onChange={(e) => setWalletCardSerial(e.target.value)}
                    className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/40 border border-gold-500/45 font-mono text-base sm:text-xs font-bold text-gold-200 focus:outline-none focus:border-gold-300"
                  >
                    {OFFICIAL_CARD_SERIAL_OPTIONS.map((serial) => (
                      <option key={serial} value={serial}>
                        {serial}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="gm-wallet-coins" className="block text-[11px] font-extrabold text-gold-200">
                    設定薑餅幣（枚）*
                  </label>
                  <input
                    id="gm-wallet-coins"
                    name="coins"
                    type="text"
                    required
                    inputMode="numeric"
                    value={walletCoinsInput}
                    onChange={(e) => setWalletCoinsInput(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="例如：10"
                    className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/40 border border-white/20 font-mono text-base sm:text-xs font-bold text-[#f5f3ea] focus:outline-none focus:border-gold-300"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busyKey === 'set-wallet'}
                className="w-full min-h-[46px] px-4 py-2 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{busyKey === 'set-wallet' ? '寫入中…' : '💾 儲存錢包餘額'}</span>
              </button>
            </form>
          )}

          {wallets.length === 0 ? (
            <div className="rounded-2xl pv-twist-well border border-white/10 p-5 text-center text-[#cbb8c6] space-y-1">
              <div className="font-bold text-gold-200">尚無已建立的村民交易錢包</div>
              <div className="text-[11px]">
                {isCommand
                  ? '可使用上方表單為指定村民證入帳薑餅幣，或點擊「✨ 載入示範道具與錢包」。'
                  : '請等待總控建立或配發玩家初始薑餅幣。'}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {wallets.map((w) => (
                <div
                  key={w.cardSerial}
                  className="rounded-xl pv-twist-well border border-gold-500/30 px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-gold-400/20 border border-gold-400/50 font-mono text-xs font-extrabold text-gold-200 shrink-0">
                      {w.cardSerial}
                    </span>
                    <span className="font-mono tabular-nums text-sm font-extrabold text-[#f5f3ea]">
                      {w.coins} 枚
                    </span>
                  </div>

                  {isCommand && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`減少 ${w.cardSerial} 1 枚金幣`}
                        disabled={busyKey === `adj:${w.cardSerial}` || w.coins <= 0}
                        onClick={() => void handleAdjustWallet(w.cardSerial, -1)}
                        className="w-10 h-10 rounded-lg pv-btn-ghost flex items-center justify-center disabled:opacity-40"
                      >
                        <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`增加 ${w.cardSerial} 1 枚金幣`}
                        disabled={busyKey === `adj:${w.cardSerial}`}
                        onClick={() => void handleAdjustWallet(w.cardSerial, 1)}
                        className="w-10 h-10 rounded-lg pv-btn-ghost flex items-center justify-center disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `adj:${w.cardSerial}`}
                        onClick={() => void handleAdjustWallet(w.cardSerial, 5)}
                        className="min-h-[40px] px-2.5 rounded-lg pv-btn-ghost text-[11px] font-extrabold text-gold-200 disabled:opacity-40"
                      >
                        +5
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Command Rehearsal Full Reset */}
      {isCommand && (
        <div className="pt-2 border-t border-white/10">
          <button
            type="button"
            disabled={
              busyKey === 'clear-all' ||
              (wallets.length === 0 && propsList.length === 0 && trades.length === 0 && codes.length === 0)
            }
            onClick={() => void handleClearAll()}
            className={`w-full min-h-[44px] py-2 px-3 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 ${
              confirmClearAll
                ? 'bg-crimson-700 border-amber-300 text-white shadow'
                : 'pv-btn-ghost border-rose-500/45 text-rose-200'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {busyKey === 'clear-all'
                ? '清空中…'
                : confirmClearAll
                ? '⚠️ 再點一次確認清空全部交易系統（錢包、道具、紀錄）'
                : '🧹 清空全部交易系統紀錄（彩排重設）'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
