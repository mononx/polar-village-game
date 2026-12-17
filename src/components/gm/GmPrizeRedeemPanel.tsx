import React, { useEffect, useMemo, useRef, useState } from 'react';
import { audioFX } from '../../lib/audio';
import type { StaffCloudRole } from '../../lib/liveSync';
import { isValidCardSerialFormat, normalizeCardSerial } from '../../lib/playerIdentity';
import {
  normalizePrizeRecordKey,
  normalizeRedeemToken,
  parseRedeemQrValue,
  type PrizeRedemptionRecord,
} from '../../lib/prizeRedemption';
import {
  clearAllPrizeRedemptionsInCloud,
  confirmPrizeRedemptionInCloud,
  deletePrizeRedemptionInCloud,
  subscribeAllPrizeRedemptions,
} from '../../lib/prizeRedemptionGm';
import { formatMMSS } from '../../lib/storage';
import { QrScannerModal } from '../QrScannerModal';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cloud,
  Lock,
  QrCode,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';

export interface GmPrizeRedeemPanelProps {
  syncConfigured: boolean;
  cloudRole: StaffCloudRole;
  roleShortTag: string;
  actorEmail: string;
  serverTimeOffsetMs: number;
  initialRedeemKey?: string | null;
  initialRedeemToken?: string | null;
  onClearInitialRedeem?: () => void;
  onOpenCloudLogin: () => void;
  onToast?: (msg: string) => void;
}

type FilterStatus = 'all' | 'pending' | 'redeemed';

interface VerifyFeedback {
  kind: 'success' | 'conflict' | 'error';
  recordKey: string;
  message: string;
  detail?: string;
}

function formatClockHMS(ms?: number): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 8);
}

export const GmPrizeRedeemPanel: React.FC<GmPrizeRedeemPanelProps> = ({
  syncConfigured,
  cloudRole,
  roleShortTag,
  actorEmail,
  serverTimeOffsetMs,
  initialRedeemKey,
  initialRedeemToken,
  onClearInitialRedeem,
  onOpenCloudLogin,
  onToast,
}) => {
  const [records, setRecords] = useState<PrizeRedemptionRecord[]>([]);
  const [hasLoaded, setHasLoaded] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string>('');

  const [filterStatus, setFilterStatus] = useState<FilterStatus>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [scannedToken, setScannedToken] = useState<string>('');
  const [scannerOpen, setScannerOpen] = useState<boolean>(false);

  const [confirmBusy, setConfirmBusy] = useState<boolean>(false);
  const [verifyFeedback, setVerifyFeedback] = useState<VerifyFeedback | null>(null);
  const [scanError, setScanError] = useState<string>('');

  const [confirmClearAll, setConfirmClearAll] = useState<boolean>(false);
  const [clearBusy, setClearBusy] = useState<boolean>(false);
  const [confirmDeleteRecordKey, setConfirmDeleteRecordKey] = useState<string>('');
  const [deleteRecordBusy, setDeleteRecordBusy] = useState<boolean>(false);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  const isCloudStaff = syncConfigured && cloudRole !== 'none';
  const isCommand = cloudRole === 'command';

  // Subscribe to all prize redemption records when authenticated as staff or command
  useEffect(() => {
    if (!isCloudStaff) {
      setRecords([]);
      setHasLoaded(false);
      setSyncError('');
      return;
    }

    setHasLoaded(false);
    return subscribeAllPrizeRedemptions({
      onRecords: (list) => {
        setSyncError('');
        setHasLoaded(true);
        setRecords(list);
      },
      onError: (err) => {
        setHasLoaded(true);
        setSyncError(err);
      },
    });
  }, [isCloudStaff]);

  // Apply deep-linked initialRedeemKey / initialRedeemToken from #/gm?redeem=...&t=...
  useEffect(() => {
    if (!initialRedeemKey) return;
    const normKey = normalizePrizeRecordKey(initialRedeemKey) || initialRedeemKey.trim();
    if (!normKey) return;
    setSelectedKey(normKey);
    setScannedToken(initialRedeemToken ? normalizeRedeemToken(initialRedeemToken) : '');
    setFilterStatus('all');
    setScanError('');
    setVerifyFeedback(null);
  }, [initialRedeemKey, initialRedeemToken]);

  // Auto-cancel 2-tap clear-all confirmation after 4 seconds
  useEffect(() => {
    if (!confirmClearAll) return;
    const id = window.setTimeout(() => setConfirmClearAll(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmClearAll]);

  // Auto-cancel 2-tap single-record delete confirmation after 4 seconds
  useEffect(() => {
    if (!confirmDeleteRecordKey) return;
    const id = window.setTimeout(() => setConfirmDeleteRecordKey(''), 4000);
    return () => window.clearTimeout(id);
  }, [confirmDeleteRecordKey]);

  useEffect(() => {
    setConfirmDeleteRecordKey('');
  }, [selectedKey]);

  const counts = useMemo(() => {
    let pending = 0;
    let redeemed = 0;
    for (const r of records) {
      if (r.status === 'pending') pending += 1;
      else redeemed += 1;
    }
    return { total: records.length, pending, redeemed };
  }, [records]);

  const parsedFromSearch = useMemo(() => parseRedeemQrValue(searchQuery), [searchQuery]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (filterStatus !== 'all' && r.status !== filterStatus) return false;
      if (q) {
        const hay =
          `${r.recordKey} ${r.cardSerial} ${r.playerName} ${r.puzzleTitle} ${r.puzzleSlug} ${r.redeemToken}`.toLowerCase();
        if (parsedFromSearch && r.recordKey === parsedFromSearch.recordKey) return true;
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, filterStatus, searchQuery, parsedFromSearch]);

  const selectedRecord = useMemo(
    () => (selectedKey ? records.find((r) => r.recordKey === selectedKey) ?? null : null),
    [records, selectedKey],
  );

  if (!syncConfigured) {
    return (
      <div className="rounded-2xl pv-twist-well border border-amber-400/45 p-4 space-y-2 text-xs text-center">
        <div className="font-serif text-sm font-extrabold text-gold-200">
          尚未設定 Firebase 雲端資料庫
        </div>
        <p className="text-[#d3c1cf] leading-relaxed">
          接駁 Firebase Realtime Database 後，玩家通關後會即時產生一次性兌獎 QR Code，各據點關主可在此掃描並跨裝置核銷，徹底避免重複領獎。目前未設定雲端時，請直接於玩家通關畫面長按 1.5 秒發獎。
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
            為確保獎品核銷紀錄準確無誤，兌獎 QR Code 掃描與確認發獎功能僅開放予已登入的關主或總控帳號使用。
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            onOpenCloudLogin();
          }}
          className="w-full min-h-[48px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
        >
          <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>☁️ 登入關主／總控帳號進行兌獎核銷</span>
        </button>
      </div>
    );
  }

  const clearSelection = () => {
    setSelectedKey('');
    setScannedToken('');
    setVerifyFeedback(null);
    setScanError('');
    setConfirmDeleteRecordKey('');
    if (initialRedeemKey) {
      onClearInitialRedeem?.();
    }
  };

  const handleQrScanResult = (rawValue: string) => {
    setScannerOpen(false);
    setScanError('');
    setVerifyFeedback(null);
    setConfirmDeleteRecordKey('');

    const parsed = parseRedeemQrValue(rawValue);
    if (parsed) {
      audioFX.playTick();
      if (initialRedeemKey) {
        onClearInitialRedeem?.();
      }
      setSelectedKey(parsed.recordKey);
      setScannedToken(parsed.redeemToken ?? '');
      setFilterStatus('all');
      onToastRef.current?.(`已讀取兌獎代碼：${parsed.recordKey}`);
      return;
    }

    const asSerial = normalizeCardSerial(rawValue);
    if (isValidCardSerialFormat(asSerial)) {
      audioFX.playTick();
      setSearchQuery(asSerial);
      setFilterStatus('all');
      onToastRef.current?.(`已篩選村民證 ${asSerial} 的兌獎紀錄`);
      return;
    }

    audioFX.playError();
    setScanError('無法辨識掃描內容，請確認對準玩家通關畫面上的兌獎 QR Code 或輸入正確代碼（如 PV-03__tao-r1-1:ABCD2345）。');
  };

  const handleConfirmRedeem = async () => {
    if (!selectedRecord || confirmBusy) return;
    audioFX.unlock();
    setConfirmBusy(true);
    setVerifyFeedback(null);
    setScanError('');

    const res = await confirmPrizeRedemptionInCloud({
      recordKey: selectedRecord.recordKey,
      expectedToken: scannedToken || undefined,
      actorEmail,
      actorRoleTag: roleShortTag,
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });

    setConfirmBusy(false);

    if (res.ok) {
      audioFX.playVictory();
      navigator.vibrate?.([20, 35, 60]);
      setVerifyFeedback({
        kind: 'success',
        recordKey: res.record.recordKey,
        message: res.message,
        detail: `已為 ${res.record.cardSerial} ${res.record.playerName} 完成核銷（${res.record.puzzleTitle}）`,
      });
      onToastRef.current?.(res.message);
      return;
    }

    audioFX.playError();
    navigator.vibrate?.([40, 30, 60]);

    if (res.reason === 'already_redeemed') {
      const conflictMsg = res.message.includes('已被另一位')
        ? res.message
        : '⛔ 已被另一位 GM 核銷，已領獎唔好再派！';
      setVerifyFeedback({
        kind: 'conflict',
        recordKey: selectedRecord.recordKey,
        message: conflictMsg,
        detail: res.record
          ? `核銷人員：${res.record.redeemedByRole || res.record.redeemedByEmail || '現場關主'}・時間：${formatClockHMS(res.record.redeemedAtMs)}`
          : undefined,
      });
      onToastRef.current?.('⛔ 此紀錄已領獎，唔好再派！');
      return;
    }

    setVerifyFeedback({
      kind: 'error',
      recordKey: selectedRecord.recordKey,
      message: res.message,
    });
    onToastRef.current?.(res.message);
  };

  const handleDeleteRecordTap = async (recordKey: string) => {
    if (!isCommand || deleteRecordBusy) return;
    if (confirmDeleteRecordKey !== recordKey) {
      audioFX.playWarningTick();
      setConfirmDeleteRecordKey(recordKey);
      return;
    }
    setConfirmDeleteRecordKey('');
    setDeleteRecordBusy(true);
    const res = await deletePrizeRedemptionInCloud(recordKey);
    setDeleteRecordBusy(false);

    if (res.ok) {
      audioFX.playTick();
      clearSelection();
      onToastRef.current?.(`已刪除雲端兌獎紀錄 ${recordKey}（玩家現可重試）`);
    } else {
      audioFX.playError();
      setScanError(res.error);
      onToastRef.current?.(res.error);
    }
  };

  const handleClearAllTap = async () => {
    if (!isCommand || clearBusy) return;
    if (!confirmClearAll) {
      audioFX.playWarningTick();
      setConfirmClearAll(true);
      return;
    }
    setConfirmClearAll(false);
    setClearBusy(true);
    const res = await clearAllPrizeRedemptionsInCloud();
    setClearBusy(false);

    if (res.ok) {
      audioFX.playTick();
      clearSelection();
      onToastRef.current?.('已清空雲端全部謎題兌獎紀錄');
    } else {
      audioFX.playError();
      setScanError(res.error);
      onToastRef.current?.(res.error);
    }
  };

  const tokenMismatch =
    Boolean(selectedRecord && scannedToken) &&
    normalizeRedeemToken(scannedToken) !== selectedRecord!.redeemToken;

  const isSuccessForSelected =
    Boolean(selectedRecord) &&
    verifyFeedback?.kind === 'success' &&
    verifyFeedback.recordKey === selectedRecord!.recordKey;

  const isAlreadyRedeemedConflict =
    Boolean(selectedRecord) &&
    selectedRecord!.status === 'redeemed' &&
    !isSuccessForSelected;

  return (
    <div className="space-y-3 text-xs">
      {/* Primary QR Scan CTA */}
      <button
        type="button"
        onClick={() => {
          audioFX.unlock();
          audioFX.playTick();
          setScanError('');
          setScannerOpen(true);
        }}
        className="w-full min-h-[52px] px-4 py-3 rounded-2xl pv-btn-brass font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg"
      >
        <QrCode className="w-5 h-5 shrink-0" aria-hidden="true" />
        <span>📷 掃描玩家兌獎 QR Code</span>
      </button>

      {/* KPI Summary */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl pv-twist-well border-amber-400/40 p-2 text-center">
          <div className="text-[10px] font-bold text-amber-200">待兌獎</div>
          <div className="font-mono tabular-nums text-lg font-extrabold text-amber-100">
            {counts.pending}
          </div>
        </div>
        <div className="rounded-xl pv-twist-well border-emerald-400/40 p-2 text-center">
          <div className="text-[10px] font-bold text-emerald-200">已核銷</div>
          <div className="font-mono tabular-nums text-lg font-extrabold text-emerald-100">
            {counts.redeemed}
          </div>
        </div>
        <div className="rounded-xl pv-twist-well border-gold-500/30 p-2 text-center">
          <div className="text-[10px] font-bold text-[#d3c1cf]">總紀錄</div>
          <div className="font-mono tabular-nums text-lg font-extrabold text-gold-200">
            {counts.total}
          </div>
        </div>
      </div>

      {(syncError || scanError) && (
        <div
          role="alert"
          className="rounded-xl bg-crimson-900/85 border border-rose-400/60 px-3 py-2.5 text-xs font-bold text-rose-100 flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{scanError || syncError}</span>
        </div>
      )}

      {/* Selected Record Detail Card */}
      {selectedKey && (
        <div className="rounded-2xl pv-gold-card border-2 border-gold-400/60 p-3.5 space-y-3 pv-pop-in">
          <div className="flex items-center justify-between gap-2 border-b border-gold-500/25 pb-2">
            <div className="min-w-0">
              <div className="text-[10px] font-bold text-gold-300 uppercase tracking-wider">
                已鎖定兌獎紀錄
              </div>
              <div className="font-mono text-xs font-extrabold text-white truncate">
                {selectedKey}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                clearSelection();
              }}
              aria-label="關閉選取紀錄"
              className="w-11 h-11 rounded-xl pv-btn-ghost flex items-center justify-center text-gold-200 shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {!selectedRecord ? (
            <div className="rounded-xl bg-black/40 border border-rose-400/45 p-3.5 text-center space-y-1.5">
              <div className="font-extrabold text-rose-200">
                {hasLoaded
                  ? `雲端找不到紀錄「${selectedKey}」`
                  : '正在向雲端載入兌獎紀錄…'}
              </div>
              <p className="text-[11px] text-[#cbb8c6] leading-relaxed">
                {hasLoaded
                  ? '請確認玩家已完成通關並於手機上綁定正確村民證編號（PV-XX），或檢查編號是否輸入無誤。'
                  : '請稍候片刻。'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Top identity + status badge */}
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-gold-400/20 border border-gold-400/60 font-mono text-xs font-extrabold text-gold-200">
                      {selectedRecord.cardSerial}
                    </span>
                    <span className="font-extrabold text-sm text-white truncate">
                      {selectedRecord.playerName}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-[#e6f1ec]">
                    {selectedRecord.puzzleTitle}
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold border shrink-0 whitespace-nowrap ${
                    selectedRecord.status === 'redeemed'
                      ? 'bg-emerald-950/90 border-emerald-400/65 text-emerald-200'
                      : 'bg-amber-950/90 border-amber-400/70 text-amber-200'
                  }`}
                >
                  {selectedRecord.status === 'redeemed' ? '✅ 已領獎' : '⏳ 待兌獎'}
                </span>
              </div>

              {/* Reward box */}
              {selectedRecord.rewardText && (
                <div className="rounded-xl bg-pine-950/85 border border-gold-500/35 px-3 py-2 space-y-1">
                  <div className="text-[10px] font-extrabold text-gold-300">🎁 應發獎賞內容</div>
                  <div className="text-xs font-bold text-[#f5f3ea] leading-relaxed">
                    {selectedRecord.rewardText}
                  </div>
                </div>
              )}

              {/* Telemetry & Verification Code */}
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-xl pv-well px-2.5 py-2">
                  <div className="text-[#9bb8ab]">一次性核銷碼</div>
                  <div className="font-mono font-extrabold text-sm tracking-wider text-gold-200 mt-0.5">
                    {selectedRecord.redeemToken}
                  </div>
                </div>
                <div className="rounded-xl pv-well px-2.5 py-2">
                  <div className="text-[#9bb8ab]">通關用時 / 畫面狀態</div>
                  <div className="font-mono font-bold text-white mt-0.5 flex items-center gap-1 flex-wrap">
                    <span>{formatMMSS(selectedRecord.elapsedSec * 1000)}</span>
                    <span
                      className={
                        selectedRecord.reloadCount > 0 ? 'text-amber-300' : 'text-emerald-300'
                      }
                    >
                      {selectedRecord.reloadCount > 0
                        ? `⚠ 重整${selectedRecord.reloadCount}次`
                        : '✓ 正常'}
                    </span>
                  </div>
                </div>
              </div>

              {scannedToken && (
                <div
                  className={`rounded-xl px-3 py-2 text-[11px] font-bold flex items-center justify-between gap-2 border ${
                    tokenMismatch
                      ? 'bg-crimson-900/85 border-rose-400/70 text-rose-100'
                      : 'bg-emerald-950/75 border-emerald-400/45 text-emerald-200'
                  }`}
                >
                  <span>掃描核銷碼：{scannedToken}</span>
                  <span>{tokenMismatch ? '⚠️ 與雲端不符' : '✓ 核銷碼吻合'}</span>
                </div>
              )}

              {/* Verification Action Result / Conflict Alert */}
              {verifyFeedback?.recordKey === selectedRecord.recordKey &&
                verifyFeedback.kind === 'success' && (
                  <div
                    role="status"
                    className="rounded-xl bg-emerald-900/95 border-2 border-emerald-300 px-3.5 py-3 text-center space-y-1 shadow-lg pv-pop-in"
                  >
                    <div className="text-sm font-extrabold text-white flex items-center justify-center gap-1.5">
                      <CheckCircle2 className="w-5 h-5 text-emerald-200 shrink-0" aria-hidden="true" />
                      <span>{verifyFeedback.message}</span>
                    </div>
                    {verifyFeedback.detail && (
                      <div className="text-[11px] font-semibold text-emerald-100">
                        {verifyFeedback.detail}
                      </div>
                    )}
                  </div>
                )}

              {verifyFeedback?.recordKey === selectedRecord.recordKey &&
                verifyFeedback.kind === 'error' && (
                  <div
                    role="alert"
                    className="rounded-xl bg-crimson-900/90 border-2 border-rose-400 px-3.5 py-3 text-center text-xs font-extrabold text-rose-100 pv-pop-in"
                  >
                    {verifyFeedback.message}
                  </div>
                )}

              {(verifyFeedback?.kind === 'conflict' &&
                verifyFeedback.recordKey === selectedRecord.recordKey) ||
              isAlreadyRedeemedConflict ? (
                <div
                  role="alert"
                  className="rounded-xl bg-crimson-900 border-2 border-rose-300 px-3.5 py-3 text-center space-y-1 shadow-lg pv-pop-in"
                >
                  <div className="text-sm font-extrabold text-white tracking-wide">
                    ⛔ 已被另一位 GM 核銷，已領獎唔好再派！
                  </div>
                  <div className="text-[11px] font-bold text-rose-100">
                    已由 {selectedRecord.redeemedByRole || selectedRecord.redeemedByEmail || '現場關主'} 於{' '}
                    {formatClockHMS(selectedRecord.redeemedAtMs)} 完成核銷
                  </div>
                </div>
              ) : null}

              {/* Single-tap Confirm Button (only when pending) */}
              {selectedRecord.status === 'pending' && (
                <button
                  type="button"
                  disabled={confirmBusy || deleteRecordBusy}
                  onClick={() => void handleConfirmRedeem()}
                  className="w-full min-h-[54px] px-4 py-3 rounded-xl font-extrabold text-sm tracking-wide text-pine-950 bg-gradient-to-b from-emerald-300 via-emerald-400 to-emerald-500 border border-emerald-100/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_6px_18px_rgba(0,0,0,0.4)] flex items-center justify-center gap-2 active:scale-[0.985] disabled:opacity-55 transition-all"
                >
                  <ShieldCheck className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>{confirmBusy ? '雲端原子核銷中…' : '✅ 確認兌獎並核銷'}</span>
                </button>
              )}

              {isCommand && (
                <button
                  type="button"
                  disabled={deleteRecordBusy || confirmBusy}
                  onClick={() => void handleDeleteRecordTap(selectedRecord.recordKey)}
                  className={`w-full min-h-[44px] px-3 py-2 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 ${
                    confirmDeleteRecordKey === selectedRecord.recordKey
                      ? 'bg-crimson-700 border-amber-300 text-white shadow'
                      : 'pv-btn-ghost border-rose-500/45 text-rose-200'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {deleteRecordBusy
                      ? '刪除紀錄中…'
                      : confirmDeleteRecordKey === selectedRecord.recordKey
                      ? '⚠️ 再點一次確認刪除此筆紀錄（允許重挑）'
                      : '🗑️ 刪除此筆雲端紀錄（允許重新挑戰／補發）'}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Search & Filter */}
      <search className="space-y-2">
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="篩選兌獎狀態">
          {(
            [
              { id: 'all', label: `全部 (${counts.total})` },
              { id: 'pending', label: `待核銷 (${counts.pending})` },
              { id: 'redeemed', label: `已核銷 (${counts.redeemed})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filterStatus === f.id}
              onClick={() => {
                audioFX.playTick();
                setFilterStatus(f.id);
              }}
              className={`min-h-[44px] px-2 py-1.5 rounded-xl text-[11px] font-extrabold border whitespace-nowrap ${
                filterStatus === f.id ? 'pv-btn-brass' : 'pv-btn-ghost text-[#d3c1cf]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="space-y-1">
          <label htmlFor="gm-prize-search" className="block text-[11px] font-bold text-[#cbb8c6]">
            搜尋村民證編號、玩家姓名、題目或手動輸入兌獎代碼
          </label>
          <div className="relative flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-[#9e8d9a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="gm-prize-search"
                type="search"
                enterKeyHint="search"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="輸入 PV-03、姓名、或 PV-03__tao-r1-1:XXXX…"
                className="w-full min-h-[46px] pl-9 pr-3 py-2 rounded-xl pv-twist-well border border-white/15 text-base sm:text-xs font-bold text-[#f5f3ea] placeholder:font-normal placeholder:text-[#867682] focus:outline-none focus:border-gold-300"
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

        {parsedFromSearch && (
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              setSelectedKey(parsedFromSearch.recordKey);
              setScannedToken(parsedFromSearch.redeemToken ?? '');
              setVerifyFeedback(null);
              setScanError('');
            }}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1.5"
          >
            <span>🎯 直接開啟兌獎紀錄：{parsedFromSearch.recordKey}</span>
            {parsedFromSearch.redeemToken && (
              <span className="font-mono">({parsedFromSearch.redeemToken})</span>
            )}
          </button>
        )}
      </search>

      {/* Records List */}
      {filteredRecords.length === 0 ? (
        <div className="rounded-2xl pv-twist-well border border-white/10 p-5 text-center text-[#cbb8c6] space-y-1">
          <div className="font-bold text-gold-200">
            {records.length === 0 ? '目前尚無玩家提交兌獎紀錄' : '找不到符合條件的兌獎紀錄'}
          </div>
          <div className="text-[11px] leading-relaxed">
            玩家在手機完成謎題並綁定村民證編號後，系統會即時建立唯一兌獎紀錄並顯示於此清單。
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredRecords.map((rec) => {
            const isSelected = rec.recordKey === selectedKey;
            return (
              <button
                key={rec.recordKey}
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  setSelectedKey(rec.recordKey);
                  setScannedToken('');
                  setVerifyFeedback(null);
                  setScanError('');
                }}
                className={`w-full min-h-[58px] p-3 rounded-2xl text-left flex items-center justify-between gap-2.5 border transition-colors ${
                  isSelected
                    ? 'pv-gold-card border-gold-300 ring-1 ring-gold-300/60'
                    : 'pv-twist-well border-white/15 hover:border-gold-400/45'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-gold-400/20 border border-gold-400/50 font-mono text-[11px] font-extrabold text-gold-200 shrink-0">
                      {rec.cardSerial}
                    </span>
                    <span className="font-extrabold text-xs text-[#f5f3ea] truncate">
                      {rec.playerName}
                    </span>
                    {rec.reloadCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-950/85 border border-amber-400/50 text-[10px] font-bold text-amber-200">
                        ⚠ 重整{rec.reloadCount}次
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#cbb8c6] truncate">
                    {rec.puzzleTitle} ·{' '}
                    <span className="font-mono text-gold-200/90">{rec.redeemToken}</span>
                  </div>
                </div>

                <div className="shrink-0 text-right space-y-1">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border whitespace-nowrap ${
                      rec.status === 'redeemed'
                        ? 'bg-emerald-950/85 border-emerald-400/55 text-emerald-200'
                        : 'bg-amber-950/85 border-amber-400/60 text-amber-200'
                    }`}
                  >
                    {rec.status === 'redeemed' ? '✅ 已領獎' : '⏳ 待兌獎'}
                  </span>
                  <div className="font-mono tabular-nums text-[10px] text-[#9e8d9a] flex items-center justify-end gap-1">
                    <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>
                      {rec.status === 'redeemed' && rec.redeemedAtMs
                        ? `${rec.redeemedByRole || 'GM'} ${formatClockHMS(rec.redeemedAtMs)}`
                        : formatClockHMS(rec.createdAtMs)}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Command-Only 2-Tap Rehearsal Wipe */}
      {isCommand && (
        <div className="pt-2 border-t border-white/10">
          <button
            type="button"
            disabled={clearBusy || records.length === 0}
            onClick={() => void handleClearAllTap()}
            className={`w-full min-h-[46px] py-2.5 px-3 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 ${
              confirmClearAll
                ? 'bg-crimson-700 border-amber-300 text-white shadow'
                : 'pv-btn-ghost border-rose-500/45 text-rose-200'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {clearBusy
                ? '清空中…'
                : confirmClearAll
                ? '⚠️ 再點一次確認清空全部兌獎紀錄'
                : '🧹 清空全部兌獎紀錄'}
            </span>
          </button>
        </div>
      )}

      <QrScannerModal
        open={scannerOpen}
        title="📷 掃描玩家兌獎 QR Code"
        subtitle="請將相機對準玩家通關成功畫面上的兌獎二維碼，或於下方貼上核銷代碼。"
        manualPlaceholder="貼上 #/gm?redeem=... 連結或 PV-03__tao-r1-1:XXXX"
        onClose={() => setScannerOpen(false)}
        onResult={handleQrScanResult}
      />
    </div>
  );
};
