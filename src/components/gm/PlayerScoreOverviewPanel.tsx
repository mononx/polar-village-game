import React, { useEffect, useMemo, useState } from 'react';
import { audioFX } from '../../lib/audio';
import {
  clearAllPlayerScoresInCloud,
  deletePlayerScoreInCloud,
  evaluateSubmittedPlayerScore,
  sortEvaluatedPlayerScores,
  updateOfficialWinnerInCloud,
  updateScoreReviewInCloud,
  type CloudPlayerScore,
  type CloudScoreReview,
  type CloudScoreReviewsState,
  type EvaluatedPlayerScore,
  type LiveConnectionStatus,
  type OfficialWinnerMode,
  type StaffCloudRole,
} from '../../lib/liveSync';
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Lock,
  Search,
  Trash2,
  X,
} from 'lucide-react';

type ScoreFilterKind = 'all' | 'main' | 'red' | 'blue' | 'pending';

export interface PlayerScoreOverviewPanelProps {
  syncConfigured: boolean;
  liveStatus: LiveConnectionStatus;
  cloudRole: StaffCloudRole;
  roleShortTag: string;
  serverTimeOffsetMs: number;
  scores: CloudPlayerScore[];
  reviews: CloudScoreReviewsState;
  syncError: string;
  onOpenCloudLogin: () => void;
  onToast?: (msg: string) => void;
}

function formatClockHMS(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 8);
}

export const PlayerScoreOverviewPanel: React.FC<PlayerScoreOverviewPanelProps> = ({
  syncConfigured,
  liveStatus,
  cloudRole,
  roleShortTag,
  serverTimeOffsetMs,
  scores,
  reviews,
  syncError,
  onOpenCloudLogin,
  onToast,
}) => {
  const [filterKind, setFilterKind] = useState<ScoreFilterKind>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [localError, setLocalError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const id = window.setTimeout(() => setConfirmDeleteId(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmDeleteId]);

  useEffect(() => {
    if (!confirmClearAll) return;
    const id = window.setTimeout(() => setConfirmClearAll(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmClearAll]);

  const evaluatedSorted = useMemo(() => {
    const list = scores.map((entry) =>
      evaluateSubmittedPlayerScore(entry, reviews.players[entry.playerId], reviews.officialWinner),
    );
    return sortEvaluatedPlayerScores(list);
  }, [scores, reviews]);

  const rankMap = useMemo(() => {
    const map = new Map<string, number>();
    let rank = 1;
    for (const item of evaluatedSorted) {
      if (item.score.eligibleForMainRanking) {
        map.set(item.entry.playerId, rank);
        rank += 1;
      }
    }
    return map;
  }, [evaluatedSorted]);

  const kpi = useMemo(() => {
    let verifiedCount = 0;
    const redList: EvaluatedPlayerScore[] = [];
    const blueList: EvaluatedPlayerScore[] = [];
    for (const item of evaluatedSorted) {
      if (item.verified) verifiedCount += 1;
      if (item.effectiveFaction === 'red') redList.push(item);
      else blueList.push(item);
    }
    const redTop =
      redList.length > 0 ? Math.max(...redList.map((i) => i.score.finalScore)) : null;
    const blueTop =
      blueList.length > 0 ? Math.max(...blueList.map((i) => i.score.finalScore)) : null;
    const leader =
      evaluatedSorted.find((i) => i.score.eligibleForMainRanking) ?? evaluatedSorted[0] ?? null;

    return {
      total: evaluatedSorted.length,
      verifiedCount,
      redCount: redList.length,
      redTop,
      blueCount: blueList.length,
      blueTop,
      leader,
    };
  }, [evaluatedSorted]);

  const secretClaimSummary = useMemo(() => {
    const santaHolders = evaluatedSorted.filter((i) => i.review?.wokeSanta);
    const redNoseHolders = evaluatedSorted.filter(
      (i) => i.review?.redNoseFromRed || i.review?.redNoseFromBlue,
    );
    return { santaHolders, redNoseHolders };
  }, [evaluatedSorted]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return evaluatedSorted.filter((item) => {
      if (filterKind === 'main' && !item.score.eligibleForMainRanking) return false;
      if (filterKind === 'red' && item.effectiveFaction !== 'red') return false;
      if (filterKind === 'blue' && item.effectiveFaction !== 'blue') return false;
      if (filterKind === 'pending' && item.verified) return false;
      if (q) {
        const hay = `${item.entry.playerName} ${item.entry.playerGroup}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [evaluatedSorted, filterKind, searchQuery]);

  if (!syncConfigured) {
    return (
      <div className="rounded-2xl pv-twist-well border border-amber-400/45 p-4 space-y-2 text-xs text-center">
        <div className="font-serif text-sm font-extrabold text-gold-200">
          尚未設定 Firebase 雲端資料庫
        </div>
        <p className="text-[#d3c1cf] leading-relaxed">
          接駁 Firebase Realtime Database 後，玩家在「終局積分試算（#/score）」輸入的分數就會自動即時匯入此總覽表。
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
            為保障玩家隱私與避免誤改，玩家分數總覽與核實權限僅開放予已登入的關主或總控查看。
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
          <span>☁️ 登入關主／總控帳號查看分數總覽</span>
        </button>
      </div>
    );
  }

  const handleWinnerChange = async (mode: OfficialWinnerMode) => {
    if (reviews.officialWinner === mode) return;
    audioFX.playTick();
    setBusyKey(`winner:${mode}`);
    setLocalError('');
    const res = await updateOfficialWinnerInCloud({
      officialWinner: mode,
      updatedAtMs: Date.now() + serverTimeOffsetMs,
      updatedBy: roleShortTag,
    });
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    } else {
      onToast?.(
        mode === 'auto'
          ? '已切換為「依玩家自選勝負」計算總覽'
          : mode === 'red'
          ? '已全場套用官方勝方：🔴 紅隊勝'
          : '已全場套用官方勝方：🔵 藍隊勝',
      );
    }
  };

  const toggleReviewFlag = async (
    item: EvaluatedPlayerScore,
    patch: Partial<Pick<CloudScoreReview, 'verified' | 'wokeSanta' | 'redNoseFromRed' | 'redNoseFromBlue'>>,
  ) => {
    audioFX.playTick();
    const prev = item.review ?? {
      verified: false,
      wokeSanta: false,
      redNoseFromRed: false,
      redNoseFromBlue: false,
      updatedAtMs: 0,
    };

    let nextRedNoseRed = patch.redNoseFromRed !== undefined ? patch.redNoseFromRed : prev.redNoseFromRed;
    let nextRedNoseBlue = patch.redNoseFromBlue !== undefined ? patch.redNoseFromBlue : prev.redNoseFromBlue;
    if (patch.redNoseFromRed === true) nextRedNoseBlue = false;
    if (patch.redNoseFromBlue === true) nextRedNoseRed = false;

    const nextReview: CloudScoreReview = {
      verified: patch.verified !== undefined ? patch.verified : prev.verified,
      wokeSanta: patch.wokeSanta !== undefined ? patch.wokeSanta : prev.wokeSanta,
      redNoseFromRed: nextRedNoseRed,
      redNoseFromBlue: nextRedNoseBlue,
      updatedAtMs: Date.now() + serverTimeOffsetMs,
      updatedBy: roleShortTag,
    };

    setBusyKey(`rev:${item.entry.playerId}`);
    setLocalError('');
    const res = await updateScoreReviewInCloud({
      playerId: item.entry.playerId,
      review: nextReview,
    });
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleDeleteTap = async (playerId: string, playerName: string) => {
    if (confirmDeleteId !== playerId) {
      audioFX.playWarningTick();
      setConfirmDeleteId(playerId);
      return;
    }
    setConfirmDeleteId(null);
    setBusyKey(`del:${playerId}`);
    setLocalError('');
    const res = await deletePlayerScoreInCloud(playerId);
    setBusyKey(null);
    if (res.ok) {
      audioFX.playTick();
      if (expandedId === playerId) setExpandedId(null);
      onToast?.(`已刪除【${playerName}】的分數紀錄`);
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleClearAllTap = async () => {
    if (!confirmClearAll) {
      audioFX.playWarningTick();
      setConfirmClearAll(true);
      return;
    }
    setConfirmClearAll(false);
    setBusyKey('clear-all');
    setLocalError('');
    const res = await clearAllPlayerScoresInCloud();
    setBusyKey(null);
    if (res.ok) {
      audioFX.playTick();
      setExpandedId(null);
      onToast?.('已清空雲端全部玩家分數與核實紀錄');
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const copyLeaderboardSummary = async () => {
    audioFX.playTick();
    if (evaluatedSorted.length === 0) {
      onToast?.('目前尚無玩家提交分數');
      return;
    }
    const winnerLabel =
      reviews.officialWinner === 'red'
        ? '🔴 紅隊勝'
        : reviews.officialWinner === 'blue'
        ? '🔵 藍隊勝'
        : '依玩家自選';
    const lines = evaluatedSorted.map((item) => {
      const rank = rankMap.get(item.entry.playerId);
      const prefix = rank ? `#${rank}` : '特別獎';
      const factionTag = item.effectiveFaction === 'red' ? '🔴紅' : '🔵藍';
      const groupTag = item.entry.playerGroup ? `(${item.entry.playerGroup})` : '';
      const flags: string[] = [];
      if (item.verified) flags.push('✅');
      if (item.review?.wokeSanta) flags.push('🎅+15');
      if (item.review?.redNoseFromRed) flags.push('🦌+15反水');
      else if (item.review?.redNoseFromBlue) flags.push('🦌+10');
      const flagText = flags.length > 0 ? ` [${flags.join(' ')}]` : '';
      return `${prefix} ${item.entry.playerName}${groupTag} ${factionTag}：${item.score.finalScore} 分${flagText}`;
    });
    const text =
      `🏆【《聖誕極地山村》終局積分總覽】\n` +
      `勝方判定：${winnerLabel}｜已提交：${kpi.total} 人（已核實 ${kpi.verifiedCount} 人）\n` +
      lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      onToast?.('已複製排行榜總結！');
    } catch {
      onToast?.('複製失敗，請確認剪貼簿權限');
    }
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Connection + Status Strip */}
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
              ? '雲端訊號重連中，恢復後會自動更新'
              : '即時接收玩家手機分數（與玩家畫面同步）'}
          </span>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-black/35 border border-emerald-400/40 font-mono tabular-nums font-extrabold text-emerald-100 shrink-0 whitespace-nowrap">
          {kpi.total} 人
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

      {/* 2x2 KPI Summary Grid */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl pv-twist-well border-gold-500/30 p-2.5 text-center">
          <div className="text-[11px] font-bold text-[#d3c1cf]">已提交（已核實）</div>
          <div className="font-mono tabular-nums text-lg font-extrabold text-gold-200 mt-0.5">
            {kpi.total}
            <span className="text-xs text-[#9e8d9a] font-bold"> / 30</span>
          </div>
          <div className="text-[10px] font-bold text-emerald-300 mt-0.5">
            已核實 {kpi.verifiedCount} 人
          </div>
        </div>

        <div className="rounded-xl pv-twist-well border-gold-500/40 p-2.5 text-center">
          <div className="text-[11px] font-bold text-gold-300">🏆 當前榜首</div>
          <div className="text-sm font-extrabold text-[#f5f3ea] truncate mt-1">
            {kpi.leader ? kpi.leader.entry.playerName : '尚無提交'}
          </div>
          <div className="font-mono tabular-nums text-xs font-extrabold text-gold-200 mt-0.5">
            {kpi.leader ? `${kpi.leader.score.finalScore} 分` : '—'}
          </div>
        </div>

        <div className="rounded-xl pv-twist-well border-rose-400/40 bg-crimson-900/30 p-2.5 text-center">
          <div className="text-[11px] font-bold text-rose-200">🔴 紅隊（壞細路）</div>
          <div className="font-mono tabular-nums text-sm font-extrabold text-rose-100 mt-0.5">
            {kpi.redCount} 人 · {kpi.redTop !== null ? `最高 ${kpi.redTop} 分` : '—'}
          </div>
        </div>

        <div className="rounded-xl pv-twist-well border-sky-400/40 bg-navy-900/40 p-2.5 text-center">
          <div className="text-[11px] font-bold text-sky-200">🔵 藍隊（洗心者）</div>
          <div className="font-mono tabular-nums text-sm font-extrabold text-sky-100 mt-0.5">
            {kpi.blueCount} 人 · {kpi.blueTop !== null ? `最高 ${kpi.blueTop} 分` : '—'}
          </div>
        </div>
      </div>

      {/* Official Winning Team Selector */}
      <div className="rounded-2xl pv-twist-well border-gold-500/35 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="font-extrabold text-gold-200 flex items-center gap-1.5">
            <Award className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            <span>官方勝方判定（統一覆蓋入榜資格）</span>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/35" role="group" aria-label="官方勝方判定">
          {(
            [
              { id: 'auto', label: '依玩家自選' },
              { id: 'red', label: '🔴 紅隊勝' },
              { id: 'blue', label: '🔵 藍隊勝' },
            ] as const
          ).map((opt) => {
            const active = reviews.officialWinner === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={busyKey?.startsWith('winner:')}
                aria-pressed={active}
                onClick={() => void handleWinnerChange(opt.id)}
                className={`min-h-[44px] px-1.5 py-1.5 rounded-lg text-[11px] font-extrabold border whitespace-nowrap transition-colors active:scale-95 ${
                  active
                    ? opt.id === 'red'
                      ? 'bg-crimson-800 border-rose-400 text-white shadow'
                      : opt.id === 'blue'
                      ? 'bg-navy-800 border-sky-400 text-white shadow'
                      : 'pv-btn-brass'
                    : 'bg-transparent border-transparent text-[#cbb8c6] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter Chips + Search Bar */}
      <search className="space-y-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="篩選玩家名單">
          {(
            [
              { id: 'all', label: `全部 (${kpi.total})` },
              { id: 'main', label: '🏆 主榜' },
              { id: 'red', label: `🔴 紅 (${kpi.redCount})` },
              { id: 'blue', label: `🔵 藍 (${kpi.blueCount})` },
              { id: 'pending', label: `⏳ 待核實 (${Math.max(0, kpi.total - kpi.verifiedCount)})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filterKind === f.id}
              onClick={() => {
                audioFX.playTick();
                setFilterKind(f.id);
              }}
              className={`min-h-[44px] px-3 py-1.5 rounded-xl text-[11px] font-extrabold border whitespace-nowrap transition-colors ${
                filterKind === f.id
                  ? 'pv-btn-brass'
                  : 'pv-btn-ghost text-[#d3c1cf]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="space-y-1">
          <label htmlFor="gm-score-search" className="block text-[11px] font-bold text-[#cbb8c6]">
            搜尋玩家姓名或組別
          </label>
          <div className="relative flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-[#9e8d9a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="gm-score-search"
                type="search"
                enterKeyHint="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="輸入姓名或組別篩選…"
                className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl pv-twist-well border border-white/15 text-base sm:text-xs font-bold text-[#f5f3ea] placeholder:text-[#867682] focus:outline-none focus:border-gold-300"
              />
            </div>
            {searchQuery && (
              <button
                type="button"
                aria-label="清除搜尋字詞"
                onClick={() => setSearchQuery('')}
                className="w-11 h-11 shrink-0 rounded-xl pv-btn-ghost flex items-center justify-center text-[#d3c1cf]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </search>

      {/* Ranked Player Cards */}
      {filteredList.length === 0 ? (
        <div className="rounded-2xl pv-twist-well border border-white/10 p-5 text-center text-[#cbb8c6] space-y-1">
          <div className="font-bold text-gold-200">
            {evaluatedSorted.length === 0 ? '尚無玩家提交分數' : '找不到符合條件的玩家'}
          </div>
          <div className="text-[11px]">
            {evaluatedSorted.length === 0
              ? '請提醒玩家打開「終局積分試算（#/score）」並填寫姓名後，分數便會即時顯示於此。'
              : '可嘗試清除搜尋字詞或切換上方篩選分類。'}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredList.map((item) => {
            const { entry, review, effectiveFaction, score, verified } = item;
            const rank = rankMap.get(entry.playerId);
            const isExpanded = expandedId === entry.playerId;
            const isItemBusy =
              busyKey === `rev:${entry.playerId}` || busyKey === `del:${entry.playerId}`;

            return (
              <div
                key={entry.playerId}
                className={`rounded-2xl pv-twist-well border transition-colors ${
                  verified
                    ? 'border-emerald-400/50 bg-emerald-950/20'
                    : 'border-gold-500/30'
                }`}
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => {
                    audioFX.playTick();
                    setExpandedId((curr) => (curr === entry.playerId ? null : entry.playerId));
                  }}
                  className="w-full min-h-[56px] p-3 text-left flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-md font-mono tabular-nums text-[10px] font-extrabold border shrink-0 ${
                          rank
                            ? rank === 1
                              ? 'bg-gold-400 text-pine-950 border-gold-200'
                              : 'bg-gold-400/20 border-gold-400/45 text-gold-200'
                            : 'bg-black/45 border-white/20 text-[#cbb8c6]'
                        }`}
                      >
                        {rank ? `#${rank}` : '特別獎'}
                      </span>
                      <span className="font-extrabold text-[13px] text-[#f5f3ea] truncate">
                        {entry.playerName}
                      </span>
                      {entry.playerGroup && (
                        <span className="px-1.5 py-0.5 rounded-md bg-white/10 text-[10px] font-bold text-[#d8c8d4] truncate max-w-[96px]">
                          {entry.playerGroup}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 flex-wrap text-[10px] font-bold">
                      <span
                        className={`px-1.5 py-0.5 rounded border ${
                          effectiveFaction === 'red'
                            ? 'bg-crimson-900/75 border-rose-400/45 text-rose-100'
                            : 'bg-navy-900/75 border-sky-400/45 text-sky-100'
                        }`}
                      >
                        {effectiveFaction === 'red' ? '🔴 紅' : '🔵 藍'}
                      </span>
                      {review?.redNoseFromRed && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-950/80 border border-sky-300/50 text-sky-200">
                          反水轉藍
                        </span>
                      )}
                      <span
                        className={`px-1.5 py-0.5 rounded border ${
                          verified
                            ? 'bg-emerald-950/85 border-emerald-400/55 text-emerald-200'
                            : 'bg-amber-950/75 border-amber-400/45 text-amber-200'
                        }`}
                      >
                        {verified ? '✅ 已核實' : '⏳ 待核實'}
                      </span>
                      {review?.wokeSanta && (
                        <span className="px-1.5 py-0.5 rounded bg-gold-500/20 border border-gold-400/50 text-gold-200">
                          🎅+15
                        </span>
                      )}
                      {review?.redNoseFromRed && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-950/80 border border-rose-400/50 text-rose-200">
                          🦌+15
                        </span>
                      )}
                      {!review?.redNoseFromRed && review?.redNoseFromBlue && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-950/80 border border-sky-400/50 text-sky-200">
                          🦌+10
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <div className="font-mono tabular-nums text-lg font-extrabold text-gold-200 leading-none">
                        {score.finalScore}
                        <span className="text-[11px] font-sans font-bold text-gold-400 ml-0.5">分</span>
                      </div>
                      <div className="text-[10px] font-bold text-[#cbb8c6] mt-0.5">
                        {score.penaltyApplied
                          ? '−40%'
                          : item.effectiveBoardedSled
                          ? '🛷+8'
                          : score.eligibleForMainRanking
                          ? '入榜'
                          : '特別獎'}
                      </div>
                    </div>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#cbb8c6] shrink-0" aria-hidden="true" />
                    )}
                  </div>
                </button>

                {isExpanded && (
                  <div className="px-3 pb-3 pt-2 border-t border-white/10 space-y-2.5 pv-pop-in">
                    {/* Itemized Player Breakdown */}
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <span className="px-2 py-1 rounded-lg bg-black/35 border border-white/10 text-[#f5f3ea]">
                        🏅 貼紙 ×{entry.honorStickers}
                      </span>
                      <span className="px-2 py-1 rounded-lg bg-black/35 border border-white/10 text-[#f5f3ea]">
                        🍪 薑餅幣 ×{entry.remainingCoins}
                      </span>
                      <span className="px-2 py-1 rounded-lg bg-black/35 border border-white/10 text-[#f5f3ea]">
                        🎁 禮物 ×{entry.premiumGifts}
                      </span>
                      <span className="px-2 py-1 rounded-lg bg-black/35 border border-white/10 text-[#f5f3ea]">
                        📜 村史 ×{entry.lostLoreFragments}
                      </span>
                      <span className="px-2 py-1 rounded-lg bg-black/35 border border-white/10 text-rose-200">
                        🪨 煤炭 ×{entry.coalCards}
                      </span>
                      {item.effectiveFaction === 'red' && (
                        <span
                          className={`px-2 py-1 rounded-lg border ${
                            item.effectiveBoardedSled
                              ? 'bg-emerald-950/75 border-emerald-400/45 text-emerald-200'
                              : 'bg-amber-950/75 border-amber-400/45 text-amber-200'
                          }`}
                        >
                          {item.effectiveBoardedSled ? '🛷 已登雪橇 (+8)' : '未登雪橇'}
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-[#e2d3df] leading-relaxed">
                      <div>判定結果：{score.personalOutcome}</div>
                      <div className="text-[#a896a4] mt-0.5 font-mono tabular-nums">
                        玩家最後更新：{formatClockHMS(entry.updatedAtMs)}
                        {review?.updatedBy ? ` · 核實：${review.updatedBy}` : ''}
                      </div>
                    </div>

                    {/* Interactive Staff Review Toggles */}
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        disabled={isItemBusy}
                        aria-pressed={verified}
                        onClick={() => void toggleReviewFlag(item, { verified: !verified })}
                        className={`w-full min-h-[44px] px-3 py-2 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 ${
                          verified
                            ? 'bg-emerald-500 text-pine-950 border-emerald-200 shadow'
                            : 'pv-btn-brass'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{verified ? '✅ 已核實（點擊取消）' : '✅ 標記已核實'}</span>
                      </button>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          disabled={isItemBusy}
                          aria-pressed={Boolean(review?.wokeSanta)}
                          onClick={() =>
                            void toggleReviewFlag(item, { wokeSanta: !review?.wokeSanta })
                          }
                          className={`min-h-[44px] px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold transition-colors disabled:opacity-50 ${
                            review?.wokeSanta
                              ? 'bg-gold-400 text-pine-950 border-gold-200'
                              : 'pv-btn-ghost text-gold-200'
                          }`}
                        >
                          🎅 喚醒聖誕老人 (+15)
                        </button>

                        <button
                          type="button"
                          disabled={isItemBusy}
                          aria-pressed={Boolean(review?.redNoseFromRed)}
                          onClick={() =>
                            void toggleReviewFlag(item, {
                              redNoseFromRed: !review?.redNoseFromRed,
                            })
                          }
                          className={`min-h-[44px] px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold transition-colors disabled:opacity-50 ${
                            review?.redNoseFromRed
                              ? 'bg-crimson-700 border-gold-300 text-white'
                              : 'pv-btn-ghost text-rose-200'
                          }`}
                        >
                          🔴 紅隊反水紅鼻子 (+15・轉藍)
                        </button>

                        <button
                          type="button"
                          disabled={isItemBusy}
                          aria-pressed={Boolean(review?.redNoseFromBlue)}
                          onClick={() =>
                            void toggleReviewFlag(item, {
                              redNoseFromBlue: !review?.redNoseFromBlue,
                            })
                          }
                          className={`min-h-[44px] px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold transition-colors disabled:opacity-50 ${
                            review?.redNoseFromBlue
                              ? 'bg-navy-700 border-sky-300 text-white'
                              : 'pv-btn-ghost text-sky-200'
                          }`}
                        >
                          🔵 藍隊紅鼻子 (+10)
                        </button>
                      </div>
                    </div>

                    {/* Row Utilities */}
                    <div className="pt-1">
                      <button
                        type="button"
                        disabled={isItemBusy}
                        onClick={() => void handleDeleteTap(entry.playerId, entry.playerName)}
                        className={`w-full min-h-[44px] px-3 py-1.5 rounded-xl border text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 ${
                          confirmDeleteId === entry.playerId
                            ? 'bg-crimson-700 border-amber-300 text-white shadow'
                            : 'pv-btn-ghost border-rose-500/40 text-rose-200'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {confirmDeleteId === entry.playerId ? '⚠️ 確認刪除' : '🗑️ 刪除紀錄'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Synced Event-Day 1-of-1 Hidden Story Bonus Status */}
      <div className="rounded-2xl pv-twist-well border-gold-500/35 p-3 space-y-2">
        <div className="font-extrabold text-gold-200 flex items-center justify-between gap-2">
          <span>🌟 全場唯一隱藏加分核實狀態（全體工作人員同步）</span>
        </div>
        <div className="space-y-1.5 text-[11px]">
          <div className="rounded-xl bg-black/35 border border-white/10 px-3 py-2 flex items-center justify-between gap-2">
            <span className="font-bold text-gold-200 shrink-0">🎅 喚醒聖誕老人 (+15)</span>
            <span
              className={`font-extrabold truncate ${
                secretClaimSummary.santaHolders.length > 0 ? 'text-emerald-300' : 'text-[#a896a4]'
              }`}
            >
              {secretClaimSummary.santaHolders.length > 0
                ? secretClaimSummary.santaHolders.map((i) => i.entry.playerName).join('、')
                : '尚未核實頒發'}
            </span>
          </div>
          {secretClaimSummary.santaHolders.length > 1 && (
            <div
              role="alert"
              className="rounded-xl bg-amber-950/85 border border-amber-400/60 px-3 py-1.5 text-[11px] font-bold text-amber-200"
            >
              ⚠️ 注意：目前有 {secretClaimSummary.santaHolders.length} 人標記「喚醒聖誕老人」，請確認全場應僅限 1 位得主。
            </div>
          )}

          <div className="rounded-xl bg-black/35 border border-white/10 px-3 py-2 flex items-center justify-between gap-2">
            <span className="font-bold text-rose-200 shrink-0">🦌 紅鼻子隊長 (+15/+10)</span>
            <span
              className={`font-extrabold truncate ${
                secretClaimSummary.redNoseHolders.length > 0 ? 'text-emerald-300' : 'text-[#a896a4]'
              }`}
            >
              {secretClaimSummary.redNoseHolders.length > 0
                ? secretClaimSummary.redNoseHolders
                    .map(
                      (i) =>
                        `${i.entry.playerName} (${i.review?.redNoseFromRed ? '反水+15' : '藍+10'})`,
                    )
                    .join('、')
                : '尚未覺醒核實'}
            </span>
          </div>
          {secretClaimSummary.redNoseHolders.length > 1 && (
            <div
              role="alert"
              className="rounded-xl bg-amber-950/85 border border-amber-400/60 px-3 py-1.5 text-[11px] font-bold text-amber-200"
            >
              ⚠️ 注意：目前有 {secretClaimSummary.redNoseHolders.length} 人標記「紅鼻子隊長」，請確認全場應僅限 1 位得主。
            </div>
          )}
        </div>
      </div>

      {/* Bottom Export & Rehearsal Reset Utilities */}
      <div className="space-y-2 pt-1 border-t border-white/10">
        <button
          type="button"
          onClick={() => void copyLeaderboardSummary()}
          className="w-full min-h-[46px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
        >
          <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>📋 複製排行榜總結</span>
        </button>

        {cloudRole === 'command' && (
          <button
            type="button"
            disabled={
              busyKey === 'clear-all' ||
              (scores.length === 0 && Object.keys(reviews.players).length === 0)
            }
            onClick={() => void handleClearAllTap()}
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
                ? '⚠️ 再點一次確認清空全部雲端分數'
                : '🧹 清空全部雲端分數（彩排重設）'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
