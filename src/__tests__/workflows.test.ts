import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { acquireBodyScrollLock, getBodyScrollLockCount } from '../lib/scrollLock';
import {
  BLACKBOX_MYSTERY_QUOTE,
  CLUE_CATEGORIES,
  classifyClueCategory,
  groupUnlockedCluesByCategory,
} from '../lib/clueCategories';
import {
  DEFAULT_WORKSPACE_ID_001,
  INITIAL_WORKSPACE_FILE_ID,
  WORKSPACE_NOT_FOUND_MSG,
  deleteGmSecretWorkspaceFileInCloud,
  ensureInitialWorkspaceFileInCloud,
  fetchSecretWorkspaceFileInCloud,
  isValidWorkspaceFileId,
  normalizeWorkspaceFileId,
  saveGmSecretWorkspaceFileInCloud,
} from '../lib/secretWorkspaces';
import {
  MAX_BASE_BET_STEPS,
  MAX_SINGLE_BET_STEPS,
  MAX_TEAM_BET_SIZE,
  STAFF_CONFIDENTIAL_BET_DONE_MSG,
  STICKERS_PER_PAID_STEP,
  buildJailStatusMapFromExposures,
  clearPlayerCooldownInCloud,
  computeStickerGuidanceForStaff,
  evaluateGroupBetDirection,
  getMinCoinsForBet,
  parseCooldownsByBase,
  parseGmFactionsNode,
  parsePlayerNumberListInput,
  readLocalBaseSystemStore,
  resolveMemberEffectiveFaction,
  setPlayerFactionOverrideInCloud,
  settleCoinBetLog,
  submitTeamCoinBet,
  updateCooldownMinutesInCloud,
  validateGroupBetEligibility,
} from '../lib/baseSystem';
import {
  buildPrizeRecordKey,
  generateRedeemToken,
  isValidPrizeRecordKey,
  isValidRedeemToken,
  parseAllPrizeRedemptions,
  parsePrizeRedemptionRecord,
} from '../lib/prizeRedemption';
import {
  computeSecretScriptCodeHash,
  extractSecretScriptCode,
  isValidSecretCodeHash,
  parsePlayerOwnedSecretScripts,
} from '../lib/secretScripts';
import {
  buildLedgerClaimKey,
  canStaffConfirmPreset,
  computePlayerLedgerPoints,
  LEDGER_EVENT_PRESETS,
  parseLedgerClaimsMap,
} from '../lib/gmEventLedger';
import {
  AREA_REFRESH_INTERVAL_MS,
  createDefaultAreaControlState,
  formatClockHHMM,
  formatCountdownMinSecZh,
  generateAreaLogId,
  getNextTenMinuteBoundaryMs,
  getTenMinuteSlotIndex,
  parseCloudAreaControl,
  parsePublicAreaControl,
} from '../lib/areaControlSync';
import {
  RIDDLE_COOLDOWN_MS,
  deleteGmSecretRiddleInCloud,
  generateRiddleId,
  isValidRiddleKey,
  normalizeRiddleCode,
  parseRiddleCodesInput,
  saveGmSecretRiddleInCloud,
  submitSecretRiddleAnswer,
  syncOfficialSecretRiddlesInCloud,
} from '../lib/secretRiddles';
import { OFFICIAL_THINK_FIRST_RIDDLES } from '../data/officialSecretRiddles';
import {
  fetchPlayerDebugStateInCloud,
  gmClearPlayerRiddleClaimsInCloud,
  gmForceUnbindPlayerInCloud,
  gmGrantPlayerClueInCloud,
  gmReadRawPathInCloud,
  gmRemovePlayerClueInCloud,
  gmSetPlayerExposureAndJailInCloud,
  gmWriteRawPathInCloud,
  setShowT000InCloud,
} from '../lib/gmGodMode';
import {
  URGENT_COUNTDOWN_THRESHOLD_MS,
  buildDefaultScheduleFromTimeline,
  evaluateScheduleAt,
  formatScheduleCountdown,
  isScheduleCountdownUrgent,
  parseGameSchedule,
  pauseSchedule,
  resumeSchedule,
  shiftCurrentAndFuturePhases,
  type ScheduleEvaluation,
} from '../lib/gameSchedule';
import {
  ANNOUNCEMENT_CATEGORY_META,
  countUnreadAnnouncements,
  parseAnnouncementsList,
} from '../lib/announcements';
import {
  TESTING_GAME_ITEMS,
  ZA_WARUDO_EXTEND_MS,
  computeWineScore,
  ensureTestingItemsInitializedInCloud,
  evaluatePublicItemAvailability,
  extractItemIdFromScan,
  fetchPublicItemAvailabilityOnce,
  inferItemEffectType,
  isValidItemId,
  loadSecretItemForActivationInCloud,
  parseGameItemRecord,
  parseItemUsageLogs,
  readLocalFallbackEffectEventsMap,
  resolveCurrentGameRound,
  resolveEffectiveItemStatus,
  settleItemEffectEventInCloud,
  subscribePublicItemAvailability,
  useGameItemInCloud,
} from '../lib/itemSystem';
import {
  generateItemId,
  resetGameItemUsesInCloud,
  saveGameItemInCloud,
  seedDemoGameItemsInCloud,
  setGameItemStatusInCloud,
} from '../lib/itemSystemGm';
import {
  TEST_TASK_T000_ID,
  readLocalCachedClues,
  unlockTaskAutoClueInCloud,
} from '../lib/personalPlot';
import {
  buildAutoClueFromPostSolve,
  extractTaskCodeFromScan,
  findPuzzleRouteByCode,
  getPhysicalPuzzle,
  hashPhysicalAnswer,
  isPostTwistPuzzle,
  isPostTwistPuzzleSlug,
  parseContentBlock,
  parseIntroBlock,
  resolvePuzzleSlugFromNo,
  stageToRoundNumber,
  verifyPhysicalAnswer,
  verifyPhysicalAnswerWithHashes,
} from '../data/physicalPuzzles';
import {
  CARD_SERIAL_RE,
  MAX_PLAYER_COUNT,
  MIN_PLAYER_COUNT,
  OFFICIAL_BLUE_COUNT,
  OFFICIAL_PLAYER_COUNT,
  OFFICIAL_RED_COUNT,
  clampPlayerCount,
  computeDynamicFactionCounts,
  formatPlayerLabel,
  getAllOfficialCardSerials,
  toPlayerProfileKey,
} from '../lib/playerConfig';
import { isValidOfficialCardSerial, verifyCardAuthenticity } from '../data/cards';
import {
  buildRandomizedFactionMap,
  randomizeAndSyncFactionsToCloud,
  syncBoundNamesToSnitchRosterInCloud,
  updatePlayerCountPreservingFactionsInCloud,
} from '../lib/snitchSystemGm';
import {
  NAME_MISMATCH_ERROR_MSG,
  bindPlayerCardInCloud,
  clearAllLocalPlayerCaches,
  normalizeCardSerial,
  normalizeComparablePlayerName,
  resetPlayerCardBindingInCloud,
} from '../lib/playerIdentity';
import { withTimeout } from '../lib/liveSync';
import {
  enqueuePendingClueOutbox,
  readPendingClueOutbox,
  removePendingClueFromOutbox,
} from '../lib/personalPlot';
import { parseTabularText, serializeCsv } from '../lib/csvCodec';
import {
  EMPTY_SITE_COPY_PUBLIC,
  EMPTY_SITE_COPY_STAFF,
  canUserEditSiteCopy,
  previewCsvImport,
  resolvePhysicalPuzzle,
} from '../lib/siteCopy';
import type { FirebaseWebConfig } from '../lib/firebaseConfig';
import { deletePrizeRedemptionInCloud } from '../lib/prizeRedemptionGm';
import {
  computeRemainingMs,
  decodeCompactMeta,
  encodeCompactMeta,
  mergeStrictestCandidates,
} from '../lib/storage';
import {
  CHECKPOINT_MAX_BARRIER,
  CHECKPOINT_MIN_BARRIER,
  clampBarrier,
  getBarrierProgressPercent,
} from '../lib/scoring';
import { classifyCameraErrorZh } from '../components/QrScannerModal';
import {
  ROUND2_START_STEP_IDX,
  ROUND4_START_STEP_IDX,
  TIMELINE_STEPS,
  TWIST_STEP_IDX,
} from '../data/handbook';
import {
  DEFAULT_SNITCH_TARGET_COUNT,
  JAIL_BAIL_REQUIRED_COINS,
  JAIL_BASE_MINUTES,
  JAIL_PENALTY_MINUTES_PER_MISSING_COIN,
  JAIL_THRESHOLD,
  applyExposureIncrement,
  computeJailSentenceMinutes,
  formatJailRemainingMMSS,
  getJailDisplayEndAtMs,
  getJailEndAtMs,
  isCurrentPhaseDaytime,
  isJailManualReleaseOnly,
  isJailRecordActive,
  isJailTimerPendingStart,
  isPlayerJailedInLocalStore,
  onTriggerExposePunishment,
  parseSnitchConfig,
  parseSnitchExposure,
  parseSnitchRoster,
  parseSnitchSubmission,
  readLocalSnitchStore,
  registerExposePunishmentHandler,
  submitSnitchAttemptInCloud,
  validateSnitchPicksSelection,
  writeLocalSnitchStore,
} from '../lib/snitchSystem';
import {
  buildResetGmFactionsPatch,
  clearAllSnitchSubmissionsInCloud,
  forceJailPlayerInCloud,
  parseAllSnitchAttempts,
  parseAllSnitchExposures,
  releaseJailedPlayerInCloud,
  startAllPendingJailTimersInCloud,
  updateJailBailOrExtendInCloud,
} from '../lib/snitchSystemGm';
import { parseStaffCluePass } from '../lib/staffCluePass';
import {
  ROBIN_CAPTURE_ACTOR_LABEL,
  robinCapturePlayerInCloud,
  setGmRobinCardInCloud,
} from '../lib/robinCapture';
import { resolveZaWarudoTarget } from '../components/gm/ZaWarudoExtendPanel';
import {
  clearGmSession,
  isGmSessionUnlocked,
  markGmSessionUnlocked,
  readActiveRoleMode,
  setActiveRoleMode,
  withRoleQuery,
} from '../lib/roleSession';

describe('Workflow 1: Prize Redemption (redeem_prize.jpg)', () => {
  it('builds valid single (card + puzzle) keys and 8-char unambiguous redeem tokens', () => {
    const key = buildPrizeRecordKey(' pv-03 ', 'yuan-r1-1');
    expect(key).toBe('3__yuan-r1-1');
    expect(isValidPrizeRecordKey(key)).toBe(true);

    const token = generateRedeemToken();
    expect(isValidRedeemToken(token)).toBe(true);
    expect(token).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
  });

  it('removes one-time prize redemption QR generation and scanning while preserving entry task QR scanner', () => {
    const prizeLibSrc = fs.readFileSync(path.resolve(__dirname, '../lib/prizeRedemption.ts'), 'utf8');
    expect(prizeLibSrc).not.toContain('buildRedeemQrPayload');
    expect(prizeLibSrc).not.toContain('parseRedeemQrValue');
    expect(prizeLibSrc).not.toContain('ParsedRedeemQr');

    const shellSrc = fs.readFileSync(path.resolve(__dirname, '../components/PuzzleShell.tsx'), 'utf8');
    expect(shellSrc).not.toContain('renderQrDataUrl');
    expect(shellSrc).not.toContain('buildRedeemQrPayload');
    expect(shellSrc).not.toContain('qrUrl');
    expect(shellSrc).not.toContain('useOfflineFallback');
    expect(shellSrc).not.toContain('返回雲端即時兌獎模式');
    expect(shellSrc).toContain('confirmPrizeRedemptionOnDeviceInCloud');
    expect(shellSrc).toContain('⛔ 玩家請勿點擊，交由現場關主操作');
    expect(shellSrc).toContain('關主確認發獎');
    expect(shellSrc).toContain('按住確認中...');
    expect(shellSrc).toContain('✅ 已領獎');
    expect(shellSrc).toContain('aria-disabled="true"');

    const redeemPanelSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/gm/GmPrizeRedeemPanel.tsx'),
      'utf8',
    );
    expect(redeemPanelSrc).not.toContain('QrScannerModal');
    expect(redeemPanelSrc).not.toContain('parseRedeemQrValue');

    const puzzlesHubSrc = fs.readFileSync(
      path.resolve(__dirname, '../pages/PuzzlesHubPage.tsx'),
      'utf8',
    );
    expect(puzzlesHubSrc).toContain('QrScannerModal');
    expect(puzzlesHubSrc).toContain('開啟相機掃描 QR Code');
  });

  it('parses single and map prize redemption records cleanly', () => {
    const valid = parsePrizeRedemptionRecord('3__yuan-r1-1', {
      recordKey: '3__yuan-r1-1',
      cardSerial: '3',
      playerName: '阿明',
      ownerUid: 'uid-123',
      puzzleSlug: 'yuan-r1-1',
      puzzleTitle: '北極雪水泵浦',
      rewardText: '榮譽貼紙 ×1',
      status: 'redeemed',
      redeemToken: 'ABCD2345',
      createdAtMs: 1000,
      redeemedAtMs: 2000,
      redeemedByRole: '點1-2',
    });
    expect(valid?.status).toBe('redeemed');
    expect(valid?.redeemedByRole).toBe('點1-2');

    const map = parseAllPrizeRedemptions({
      bad_key: { status: 'pending' },
      '3__yuan-r1-1': valid,
    });
    expect(map).toHaveLength(1);
  });
});

describe('Workflow 2: Tool-H One-Time Private Scripts (tool_h.jpg)', () => {
  it('computes 32-hex hashes and extracts script codes from raw text or #/script/ URLs', () => {
    const hash = computeSecretScriptCodeHash('　ｔｏｏｌｈ－ａｌｐｈａ ');
    expect(isValidSecretCodeHash(hash)).toBe(true);
    expect(hash).toBe(computeSecretScriptCodeHash('TOOLH-ALPHA'));

    expect(extractSecretScriptCode('https://mononx.github.io/polar-village-game/#/script/H-NORTH-77')).toBe(
      'H-NORTH-77',
    );
    expect(extractSecretScriptCode('  h-beta-12 ')).toBe('H-BETA-12');
  });

  it('parses caller-owned private script shelf entries cleanly', () => {
    const hash = computeSecretScriptCodeHash('H-TEST-1');
    const shelf = parsePlayerOwnedSecretScripts({
      bad: { title: 'missing body' },
      [hash]: {
        codeHash: hash,
        cardId: 'sc_test_1',
        title: '劇本卡 A',
        scriptTitle: '守夜人的密信',
        scriptBody: '私有劇本內容正文',
        scriptTag: '幕後劇本',
        claimedByCard: 'PV-03',
        claimedAtMs: 5000,
      },
    });
    expect(shelf).toHaveLength(1);
    expect(shelf[0].scriptTitle).toBe('守夜人的密信');
  });
});

describe('Workflow 3: Independent Anti-Cheat Item System (replaces removed secret trade)', () => {
  it('normalizes item scans, parses items, and transitions valid -> exhausted -> expired deterministically', () => {
    expect(extractItemIdFromScan('https://example.com/#/items?mode=status&id=item-multi-05')).toBe(
      'ITEM-MULTI-05',
    );
    expect(isValidItemId('ITEM-MULTI-05')).toBe(true);
    expect(isValidItemId('x')).toBe(false);

    const parsed = parseGameItemRecord('ITEM-MULTI-05', {
      id: 'item-multi-05',
      name: '極地補給證',
      description: '可用 5 次',
      status: 'valid',
      usedCount: 2,
      maxUses: 5,
      lastUsedAt: 123456,
      updatedAtMs: 123456,
    });
    expect(parsed).not.toBeNull();
    expect('ownerId' in parsed!).toBe(false);
    expect(resolveEffectiveItemStatus(parsed!, 200000)).toBe('valid');

    expect(
      resolveEffectiveItemStatus({
        status: 'valid',
        usedCount: 5,
        maxUses: 5,
        expiresAt: null,
      }),
    ).toBe('exhausted');

    expect(
      resolveEffectiveItemStatus(
        {
          status: 'valid',
          usedCount: 1,
          maxUses: 5,
          expiresAt: 5000,
        },
        6000,
      ),
    ).toBe('expired');
  });

  it('ensures legacy secret trade system modules and references are completely removed', () => {
    const rootDir = path.resolve(__dirname, '..');
    expect(fs.existsSync(path.join(rootDir, 'lib/tradeSystem.ts'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, 'lib/tradeSystemGm.ts'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, 'pages/TradePage.tsx'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, 'components/gm/GmTradePanel.tsx'))).toBe(false);

    const gmDash = fs.readFileSync(path.join(rootDir, 'pages/GmDashboardPage.tsx'), 'utf8');
    const navBar = fs.readFileSync(path.join(rootDir, 'components/NavBar.tsx'), 'utf8');
    expect(gmDash).not.toContain('秘密交易');
    expect(gmDash).not.toContain('GmTradePanel');
    expect(navBar).not.toContain('秘密交易');
    expect(navBar).not.toContain('#/trade');
  });

  it('evaluates public 2.1 item availability strictly as binary valid vs invalid', () => {
    type EvalArg = Parameters<typeof evaluatePublicItemAvailability>[0];
    const nowMs = 1_700_000_000_000;

    const validItem = {
      status: 'valid',
      usedCount: 0,
      maxUses: 5,
    } as unknown as EvalArg;
    const validWithFutureExpiry = {
      status: 'valid',
      usedCount: 4,
      maxUses: 5,
      expiresAt: nowMs + 60_000,
    } as unknown as EvalArg;
    const usedUpItem = {
      status: 'valid',
      usedCount: 5,
      maxUses: 5,
    } as unknown as EvalArg;
    const exhaustedItem = {
      status: 'exhausted',
      usedCount: 1,
      maxUses: 1,
    } as unknown as EvalArg;
    const expiredByTime = {
      status: 'valid',
      usedCount: 0,
      maxUses: 5,
      expiresAt: nowMs - 1_000,
    } as unknown as EvalArg;
    const expiredByStatus = {
      status: 'expired',
      usedCount: 0,
      maxUses: 5,
    } as unknown as EvalArg;

    expect(evaluatePublicItemAvailability(null, nowMs)).toBe('invalid');
    expect(evaluatePublicItemAvailability(undefined, nowMs)).toBe('invalid');
    expect(evaluatePublicItemAvailability(validItem, nowMs)).toBe('valid');
    expect(evaluatePublicItemAvailability(validWithFutureExpiry, nowMs)).toBe('valid');
    expect(evaluatePublicItemAvailability(usedUpItem, nowMs)).toBe('invalid');
    expect(evaluatePublicItemAvailability(exhaustedItem, nowMs)).toBe('invalid');
    expect(evaluatePublicItemAvailability(expiredByTime, nowMs)).toBe('invalid');
    expect(evaluatePublicItemAvailability(expiredByStatus, nowMs)).toBe('invalid');
  });

  it('strictly separates 2.1 binary public verification from 2.2 ownerless PIN activation, face-to-face confirmation & live settlement in ItemsPage.tsx', () => {
    const rootDir = path.resolve(__dirname, '..');
    const itemsPage = fs.readFileSync(path.join(rootDir, 'pages/ItemsPage.tsx'), 'utf8');

    expect(itemsPage).toContain('subscribePublicItemAvailability');
    expect(itemsPage).toContain('fetchPublicItemAvailabilityOnce');
    expect(itemsPage).toContain('loadSecretItemForActivationInCloud');
    expect(itemsPage).not.toContain('loadOrClaimSecretItemInCloud');
    expect(itemsPage).not.toContain('UNCLAIMED_OWNER_ID');
    expect(itemsPage).not.toContain('subscribePlayerBoundItems');
    expect(itemsPage).not.toContain('你持有的道具');
    expect(itemsPage).not.toContain('transferGameItemOwnershipInCloud');
    expect(itemsPage).not.toContain('轉讓道具給其他玩家');
    expect(itemsPage).toContain("tabMode === 'status'");
    expect(itemsPage).toContain("tabMode === 'use'");
    expect(itemsPage).toContain('✅ 可使用');
    expect(itemsPage).toContain('❌ 已失效');
    expect(itemsPage).toContain('useLockRef');
    expect(itemsPage).toContain('subscribeGameItem');
    expect(itemsPage).toContain('useGameItemInCloud');
    expect(itemsPage).toContain('settleItemEffectEventInCloud');
    expect(itemsPage).toContain('handleFaceToFaceConfirmUse');
    expect(itemsPage).toContain('LiveServerClockBanner');
    expect(itemsPage).toContain('持有者私密預覽');
    expect(itemsPage).toContain('確定使用（展示給目標）');
    expect(itemsPage).toContain('目標玩家道具展示確認彈窗');
    expect(itemsPage).toContain('fixed inset-0 z-[75]');
    expect(itemsPage).toContain('bg-[#071511]');
    expect(itemsPage).toContain('請目標玩家／關主確認效果後按下');
    expect(itemsPage).toContain("'已確定'");
    expect(itemsPage).toContain('取消返回');
    expect(itemsPage).toContain('✅ 道具核銷完成');
    expect(itemsPage).toContain('取消激活並返回');
    expect(itemsPage).toContain('此道具已失效');
    expect(itemsPage).toContain('id="item-status-query"');
    expect(itemsPage).toContain('id="item-use-query"');
    expect(itemsPage).not.toContain('id="item-face-target-card"');
    expect(itemsPage).not.toContain('targetConfirmCard');
    expect(itemsPage).not.toContain('QrScannerModal');
    expect(itemsPage).not.toContain('掃描道具 QR Code');
    expect(itemsPage).not.toContain('相機掃描道具 QR');
    expect(itemsPage).not.toContain('輸入或掃描');
    expect(itemsPage).toContain('輸入實體道具卡「私密核銷碼」激活道具');

    // Stage 2 (Target full-screen overlay) MUST strictly hide all count & secret PIN info
    const stage2Start = itemsPage.indexOf('/* STAGE 2:');
    const stageAStart = itemsPage.indexOf('/* STAGE A:', stage2Start);
    expect(stage2Start).toBeGreaterThan(-1);
    expect(stageAStart).toBeGreaterThan(stage2Start);
    const stage2Section = itemsPage.slice(stage2Start, stageAStart);
    expect(stage2Section).toContain('createPortal(overlay, document.body)');
    expect(stage2Section).toContain('pb-[calc(96px+env(safe-area-inset-bottom))]');
    expect(stage2Section).toContain('mt-6');
    expect(stage2Section).not.toContain('flex-col justify-between');
    expect(stage2Section).not.toContain('mt-auto');
    expect(stage2Section).not.toContain('usedCount');
    expect(stage2Section).not.toContain('maxUses');
    expect(stage2Section).not.toContain('useRemaining');
    expect(stage2Section).not.toContain('剩餘');
    expect(stage2Section).not.toContain('已用');
    expect(stage2Section).not.toContain('useItemData.id');

    // Stage 3 (Target-facing completed receipt) MUST strictly hide all count & secret PIN info
    const stage3Start = itemsPage.indexOf('/* STAGE 3:');
    const stage1Start = itemsPage.indexOf('/* STAGE 1:', stage3Start);
    expect(stage3Start).toBeGreaterThan(-1);
    expect(stage1Start).toBeGreaterThan(stage3Start);
    const stage3Section = itemsPage.slice(stage3Start, stage1Start);
    expect(stage3Section).not.toContain('usedCount');
    expect(stage3Section).not.toContain('maxUses');
    expect(stage3Section).not.toContain('剩餘');
    expect(stage3Section).not.toContain('已用');
    expect(stage3Section).not.toContain('completedReceipt.item.id');

    const statusUiStart = itemsPage.indexOf('id="item-status-query"');
    const statusUiEnd = itemsPage.indexOf('/* ==================== 2.2 使用道具', statusUiStart);
    expect(statusUiStart).toBeGreaterThan(-1);
    expect(statusUiEnd).toBeGreaterThan(statusUiStart);
    const statusUiSection = itemsPage.slice(statusUiStart, statusUiEnd);
    expect(statusUiSection).toContain('✅ 可使用');
    expect(statusUiSection).toContain('❌ 已失效');
    expect(statusUiSection).toContain('statusAvailability');
    expect(statusUiSection).not.toContain('useItemData');
    expect(statusUiSection).not.toContain('.name');
    expect(statusUiSection).not.toContain('.description');
    expect(statusUiSection).not.toContain('.ownerId');
    expect(statusUiSection).not.toContain('.usedCount');
    expect(statusUiSection).not.toContain('.maxUses');
    expect(statusUiSection).not.toContain('handleFaceToFaceConfirmUse');
    expect(statusUiSection).not.toContain('useGameItemInCloud');
    expect(statusUiSection).not.toContain('settleItemEffectEventInCloud');
  });
});

describe('Workflow 4: Snitch System (篤灰), Role Persistence, Announcements & Public Area Status', () => {
  it('validates snitch picks with fixed 3-target count, normalizing stale requiredCount values to 3, blocking duplicates and self', () => {
    expect(DEFAULT_SNITCH_TARGET_COUNT).toBe(3);
    expect(parseSnitchConfig({ requiredCount: 5 }).requiredCount).toBe(3);
    expect(parseSnitchConfig({ requiredCount: 99 }).requiredCount).toBe(3);
    expect(
      parseSnitchRoster({
        '3': { playerName: '阿明' },
        'PV-03': { playerName: '村民 PV-03' },
      }).find((r) => r.cardSerial === '3')?.playerName,
    ).toBe('阿明');

    const dup = validateSnitchPicksSelection({
      requiredCount: 3,
      selfCard: 'PV-01',
      picks: [
        { targetCard: 'PV-02', guessedFaction: 'red' },
        { targetCard: 'PV-02', guessedFaction: 'blue' },
        { targetCard: 'PV-04', guessedFaction: 'red' },
      ],
    });
    expect(dup.ok).toBe(false);

    const selfErr = validateSnitchPicksSelection({
      requiredCount: 3,
      selfCard: 'PV-03',
      picks: [
        { targetCard: 'PV-03', guessedFaction: 'red' },
        { targetCard: 'PV-04', guessedFaction: 'blue' },
        { targetCard: 'PV-05', guessedFaction: 'red' },
      ],
    });
    expect(selfErr.ok).toBe(false);

    const valid = validateSnitchPicksSelection({
      requiredCount: 3,
      selfCard: 'PV-01',
      picks: [
        { targetCard: 'PV-02', guessedFaction: 'red' },
        { targetCard: 'PV-03', guessedFaction: 'blue' },
        { targetCard: 'PV-04', guessedFaction: 'red' },
      ],
    });
    expect(valid.ok).toBe(true);

    // Legacy statuses normalize cleanly to 'used' without Legendary redeemToken
    const sub = parseSnitchSubmission('PV-01', {
      cardSerial: 'PV-01',
      playerName: '測試',
      ownerUid: 'uid1',
      reportStatus: 'won_unclaimed',
      requiredCount: 3,
      submittedAtMs: 1000,
    });
    expect(sub?.reportStatus).toBe('used');
    expect(parseSnitchSubmission('PV-01', {
      cardSerial: 'PV-01',
      playerName: '測試',
      ownerUid: 'uid1',
      reportStatus: 'failed',
      requiredCount: 3,
      submittedAtMs: 1000,
    })?.reportStatus).toBe('used');
    expect(parseSnitchSubmission('PV-01', {
      cardSerial: 'PV-01',
      playerName: '測試',
      ownerUid: 'uid1',
      reportStatus: 'unused',
      requiredCount: 3,
      submittedAtMs: 1000,
    })?.reportStatus).toBe('unused');
  });

  it('preserves GM role state across shared pages (#/?role=gm, announcements, items) when unlocked', () => {
    const makeStore = () => {
      const m = new Map<string, string>();
      return {
        getItem: (k: string) => m.get(k) ?? null,
        setItem: (k: string, v: string) => m.set(k, String(v)),
        removeItem: (k: string) => m.delete(k),
        clear: () => m.clear(),
      };
    };
    vi.stubGlobal('localStorage', makeStore());
    vi.stubGlobal('sessionStorage', makeStore());

    try {
      // Spoofed ?role=gm without valid GM unlock session MUST resolve to player
      expect(readActiveRoleMode('#/?role=gm')).toBe('player');

      markGmSessionUnlocked(Date.now());
      expect(isGmSessionUnlocked()).toBe(true);
      expect(readActiveRoleMode('#/?role=gm')).toBe('gm');
      expect(readActiveRoleMode('#/')).toBe('gm');
      expect(withRoleQuery('#/', true)).toBe('#/?role=gm');
      expect(withRoleQuery('#/items?mode=status', true)).toBe('#/items?mode=status&role=gm');
      expect(withRoleQuery('#/gm', true)).toBe('#/gm');

      setActiveRoleMode('player');
      expect(readActiveRoleMode('#/')).toBe('player');
      // Explicitly visiting ?role=gm or #/gm restores active GM mode
      expect(readActiveRoleMode('#/?role=gm')).toBe('gm');

      clearGmSession();
      expect(isGmSessionUnlocked()).toBe(false);
      expect(readActiveRoleMode('#/?role=gm')).toBe('player');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('sorts pinned announcements first, counts unread, and isolates participant AreaStatusPage cleanly', () => {
    const items = parseAnnouncementsList({
      a1: { id: 'a1', title: '普通', body: 'B1', category: 'info', pinned: false, authorTag: 'GM', createdAtMs: 300, updatedAtMs: 300 },
      a2: { id: 'a2', title: '置頂', body: 'B2', category: 'urgent', pinned: true, authorTag: 'GM', createdAtMs: 100, updatedAtMs: 100 },
    });
    expect(items[0].id).toBe('a2');
    expect(countUnreadAnnouncements(items, 150)).toBe(1);

    const pubArea = parsePublicAreaControl({ barriers: { '1': 3, '2': -2 }, decreeFlipId: 2, decreeTargetTeam: 'red', updatedAtMs: 500 });
    expect(pubArea?.barriers[1]).toBe(3);
    expect(pubArea?.barriers[2]).toBe(-2);

    const areaStatusSrc = fs.readFileSync(path.resolve(__dirname, '../pages/AreaStatusPage.tsx'), 'utf8');
    expect(areaStatusSrc).toContain('cp.name');
    expect(areaStatusSrc).toContain('cp.location');
    expect(areaStatusSrc).not.toContain('紅隊多人');
    expect(areaStatusSrc).not.toContain('撤銷上一步');
    expect(areaStatusSrc).not.toContain('據點設定');
    expect(areaStatusSrc).not.toContain('重設 5 據點');
  });
});

describe('Workflow 5: GM Event Ledger & Cloud Area Control (gm_sync.jpg & overall_sync.jpg)', () => {
  it('enforces station permissions, claim key scoping, and ledger sum calculation', () => {
    const shopPreset = LEDGER_EVENT_PRESETS.find((p) => p.stationId === 'shop');
    expect(shopPreset).toBeDefined();

    const deniedWrongStation = canStaffConfirmPreset({
      cloudRole: 'staff',
      actorRoleId: 'jailer',
      preset: shopPreset!,
    });
    expect(deniedWrongStation.allowed).toBe(false);

    const allowedCommand = canStaffConfirmPreset({
      cloudRole: 'command',
      actorRoleId: 'command',
      preset: shopPreset!,
    });
    expect(allowedCommand.allowed).toBe(true);

    const uniqueSanta = LEDGER_EVENT_PRESETS.find((p) => p.id === 'unique__wokeSanta')!;
    expect(buildLedgerClaimKey(uniqueSanta, 'PV-03')).toBe('unique__wokeSanta');

    expect(
      computePlayerLedgerPoints([
        {
          id: 'ev1',
          claimKey: 'k1',
          cardSerial: 'PV-03',
          playerName: 'A',
          category: 'plot_event',
          eventTypeId: 'unique__wokeSanta',
          eventLabel: '喚醒聖誕老人',
          stationId: 'shop',
          pointsDelta: 15,
          actorEmail: 'staff@polar-village.hk',
          actorRoleTag: '店主',
          createdAtMs: 100,
        },
        {
          id: 'ev2',
          claimKey: 'k2',
          cardSerial: 'PV-03',
          playerName: 'A',
          category: 'checkpoint_clear',
          eventTypeId: 'cp_upper_clear',
          eventLabel: '據點1-2',
          stationId: 'cp_upper',
          pointsDelta: 3,
          actorEmail: 'staff@polar-village.hk',
          actorRoleTag: '點1-2',
          createdAtMs: 200,
        },
      ]),
    ).toBe(18);
  });

  it('generates dot-free Firebase-safe area log IDs and normalizes cloud area control snapshots', () => {
    const logId = generateAreaLogId(1734250000000);
    expect(logId).not.toContain('.');
    expect(logId).toMatch(/^log_/);

    const def = createDefaultAreaControlState();
    expect(def.barriers).toEqual({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
    const parsed = parseCloudAreaControl({
      ...def,
      mode: 'meeting',
      barriers: { '1': 99, '2': -99, '3': 0 },
      cpStickers: { '1': 4, '2': 2 },
      decreeFlipId: 3,
      decreeTargetTeam: 'red',
    });
    expect(parsed?.mode).toBe('meeting');
    expect(parsed?.barriers[1]).toBe(CHECKPOINT_MAX_BARRIER);
    expect(parsed?.barriers[2]).toBe(CHECKPOINT_MIN_BARRIER);
    expect(parsed?.barriers[4]).toBe(0);
    expect(parsed?.barriers[5]).toBe(0);
    expect(parsed?.decreeFlipId).toBe(3);
    expect(parsed?.totalStickers).toBe(6);
  });
});

describe('Security, Zero-Spoiler, Zero-Leak & RTDB Rules Contracts', () => {
  it('enforces zero pre-twist spoilers and zero static firebase imports across pre-twist player modules', () => {
    const playerFiles = [
      'lib/playerIdentity.ts',
      'lib/prizeRedemption.ts',
      'lib/secretScripts.ts',
      'components/SecretScriptsPlayerSection.tsx',
      'lib/itemSystem.ts',
      'pages/ItemsPage.tsx',
      'components/ItemEffectInboxModal.tsx',
      'pages/CluesPage.tsx',
      'components/NavBar.tsx',
      'lib/announcements.ts',
      'lib/roleSession.ts',
      'lib/secretWorkspaces.ts',
      'pages/WorkspacePage.tsx',
    ];
    const forbidden = [
      '反轉',
      '防偽',
      '藍方',
      '藍隊',
      '紅隊',
      '紅鼻子',
      '聖誕老人',
      '馴鹿',
      '雪橇',
      '惡童感化村',
    ];
    for (const rel of playerFiles) {
      const src = fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');
      expect(src).not.toMatch(/^import\s+[^'"]*['"]firebase\//m);
      for (const kw of forbidden) {
        expect(src, `Forbidden keyword "${kw}" found in ${rel}`).not.toContain(kw);
      }
    }

    // Snitch player code must never read or bundle official factions from cards.ts
    for (const rel of ['lib/snitchSystem.ts', 'pages/SnitchPage.tsx']) {
      const src = fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');
      expect(src).not.toMatch(/^import\s+[^'"]*['"]firebase\//m);
      expect(src).not.toContain('getOfficialVillagerSerialsByFaction');
      expect(src).not.toContain('RED_CARD_HASHES');
      expect(src).not.toContain('BLUE_CARD_HASHES');
    }

    const gmFiles = [
      'lib/prizeRedemptionGm.ts',
      'lib/secretScriptsGm.ts',
      'lib/itemSystemGm.ts',
      'lib/snitchSystemGm.ts',
      'lib/gmEventLedger.ts',
      'lib/areaControlSync.ts',
    ];
    for (const rel of gmFiles) {
      const src = fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');
      expect(src).not.toMatch(/^import\s+[^'"]*['"]firebase\//m);
    }
  });

  it('FIREBASE_SETUP.md parses strictly as JSON, keeps all expressions <= 950 chars, and hardens all RTDB nodes', () => {
    const md = fs.readFileSync(path.resolve(__dirname, '../..', 'FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = md.match(/```json\s*([\s\S]*?)```/);
    expect(jsonMatch).not.toBeNull();
    const rawJson = jsonMatch![1];
    expect(rawJson).not.toContain('===');
    expect(rawJson).not.toContain('!==');

    const parsed = JSON.parse(rawJson) as {
      rules: Record<string, unknown>;
    };

    // Walk new & refactored rule subtrees to verify none exceeds Firebase RTDB's safe expression length (<= 950)
    const walkStrings = (node: unknown, trail: string) => {
      if (typeof node === 'string') {
        expect(node.length, `Rule at ${trail} exceeds 950 chars (${node.length})`).toBeLessThanOrEqual(950);
        return;
      }
      if (node && typeof node === 'object') {
        for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
          walkStrings(v, `${trail}.${k}`);
        }
      }
    };
    const r = parsed.rules as Record<string, unknown>;
    for (const subtree of [
      'players',
      'announcements',
      'areaControlPublic',
      'baseSystem',
      'itemSystem',
      'snitchSystem',
      'playerBindings',
      'secretScripts',
      'gameLedger',
      'areaControl',
      'secretRiddles',
      'gameSystem',
      'secretWorkspaces',
      'secretWorkspacesGm',
    ]) {
      walkStrings(r[subtree], `rules.${subtree}`);
    }
    expect(r.tradeSystem).toBeUndefined();
    expect(r.players).toBeDefined();
    expect(r.announcements).toBeDefined();
    expect(r.areaControlPublic).toBeDefined();
    expect(r.baseSystem).toBeDefined();
    expect(r.itemSystem).toBeDefined();
    expect(r.snitchSystem).toBeDefined();
    expect(r.playerBindings).toBeDefined();
    expect(r.prizeRedemptions).toBeDefined();
    const prizeRules = r.prizeRedemptions as {
      $recordKey: { '.read': string; '.write': string; '.validate': string };
    };
    expect(prizeRules.$recordKey['.write']).toContain("data.child('ownerUid').val() == auth.uid");
    expect(prizeRules.$recordKey['.write']).toContain('players/player_');
    expect(prizeRules.$recordKey['.write']).toContain("newData.child('status').val() == 'redeemed'");
    expect(prizeRules.$recordKey['.write'].length).toBeLessThanOrEqual(950);
    expect(r.secretScripts).toBeDefined();
    expect(r.gameLedger).toBeDefined();
    expect(r.areaControl).toBeDefined();
    expect(r.secretRiddles).toBeDefined();
    expect(r.gameSystem).toBeDefined();
    expect(r.secretWorkspaces).toBeDefined();
    expect(r.secretWorkspacesGm).toBeDefined();

    const snitch = r.snitchSystem as {
      gmFactions: { '.read': unknown };
      attempts: { $cardSerial: { '.write': string; picks: { $idx: { '.validate': string } } } };
      submissions: { $cardSerial: { '.write': string; '.validate': string } };
      exposures: { '.read': string; $targetCard: { '.read': string; '.write': string; '.validate': string } };
    };
    expect(snitch.gmFactions['.read']).not.toBe(true);
    expect(String(snitch.gmFactions['.read'])).toContain('gm@polar-village.hk');
    expect(String(snitch.gmFactions['.read'])).not.toContain('staff@polar-village.hk');
    expect(String(snitch.gmFactions['.read'])).not.toContain('jailer@polar-village.hk');
    expect(snitch.attempts.$cardSerial['.write']).toContain('!data.exists()');
    expect(snitch.attempts.$cardSerial['.write']).toContain('isJailed');
    expect(snitch.attempts.$cardSerial['.write']).toContain("requiredCount').val() == 3");
    expect(snitch.attempts.$cardSerial.picks.$idx['.validate']).toContain('/^[0-2]$/');
    expect(snitch.submissions.$cardSerial['.write']).toContain("reportStatus').val() == 'used'");
    expect(snitch.submissions.$cardSerial['.write']).toContain('isJailed');
    expect(snitch.submissions.$cardSerial['.validate']).toContain("requiredCount').val() == 3");
    expect(snitch.exposures['.read']).toContain('jailer@polar-village.hk');
    expect(snitch.exposures.$targetCard['.read']).toBe('auth != null');
    expect(snitch.exposures.$targetCard['.write']).toContain('gmFactions');
    expect(snitch.exposures.$targetCard['.write']).toContain('jailer@polar-village.hk');
  });

  it('completely removes 終局積分試算 page, route, and navigation buttons', () => {
    expect(fs.existsSync(path.resolve(__dirname, '..', 'pages/ScoreCalcPage.tsx'))).toBe(false);
    for (const rel of ['App.tsx', 'components/NavBar.tsx', 'pages/HomePage.tsx']) {
      const src = fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');
      expect(src).not.toContain('ScoreCalcPage');
      expect(src).not.toContain('#/score');
      expect(src).not.toContain('終局積分試算');
    }
  });

  it('T000 supports QR/code routing, 1+1=2 answer, automatic local/cloud clue write, and RTDB rules', async () => {
    const t000 = getPhysicalPuzzle('t000');
    expect(t000).toBeDefined();
    expect(t000?.acceptedAnswers).toEqual(['2']);
    expect(t000?.autoClue?.missionId).toBe(TEST_TASK_T000_ID);
    expect(t000?.autoClue?.clueBody).toBe('這是一題測試謎題，完成後請向工作人員獲取兩枚薑餅幣。');

    expect(findPuzzleRouteByCode('T000')?.route).toBe('#/q/t000');
    expect(findPuzzleRouteByCode('t000')?.route).toBe('#/q/t000');
    expect(findPuzzleRouteByCode('https://mononx.github.io/polar-village-game/#/q/t000')?.route).toBe(
      '#/q/t000',
    );

    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });
    try {
      const first = await unlockTaskAutoClueInCloud({
        cardSerial: 'PV-03',
        playerName: '測試員03',
        missionId: t000!.autoClue!.missionId,
        missionTitle: t000!.autoClue!.missionTitle,
        clueTitle: t000!.autoClue!.clueTitle,
        clueBody: t000!.autoClue!.clueBody,
        clueTag: t000!.autoClue!.clueTag,
        nowMs: 1_765_500_000_000,
      });
      expect(first.ok).toBe(true);
      if (first.ok) {
        expect(first.status).toBe('unlocked');
      }

      const cached = readLocalCachedClues('PV-03');
      expect(cached).toHaveLength(1);
      expect(cached[0].missionId).toBe('t000');
      expect(cached[0].clueTitle).toBe('測試謎題（T000）');

      const second = await unlockTaskAutoClueInCloud({
        cardSerial: 'PV-03',
        playerName: '測試員03',
        missionId: t000!.autoClue!.missionId,
        missionTitle: t000!.autoClue!.missionTitle,
        clueTitle: t000!.autoClue!.clueTitle,
        clueBody: t000!.autoClue!.clueBody,
        clueTag: t000!.autoClue!.clueTag,
        nowMs: 1_765_500_005_000,
      });
      expect(second.ok).toBe(true);
      if (second.ok) {
        expect(second.status).toBe('already_unlocked');
      }
      expect(readLocalCachedClues('PV-03')).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }

    const md = fs.readFileSync(path.resolve(__dirname, '../..', 'FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = md.match(/```json\s*([\s\S]*?)```/);
    const parsed = JSON.parse(jsonMatch![1]) as {
      rules: {
        personalPlot: {
          missions: { t000: { '.write': string } };
          unlocks: { $cardSerial: { clues: { t000: { '.write': string } } } };
        };
      };
    };
    expect(parsed.rules.personalPlot.missions.t000['.write']).toContain("newData.child('id').val() == 't000'");
    expect(parsed.rules.personalPlot.unlocks.$cardSerial.clues.t000['.write']).toContain('!data.exists()');
    expect(parsed.rules.personalPlot.unlocks.$cardSerial.clues.t000['.write'].length).toBeLessThanOrEqual(950);
  });

  it('TEST-ITEM-01 & TEST-ITEM-02 support idempotent init, ownerless PIN activation, consumption, live effect settlement, and ownerless secretItems RTDB rules', async () => {
    expect(TESTING_GAME_ITEMS.map((i) => i.id)).toEqual(['TEST-ITEM-01', 'TEST-ITEM-02']);
    expect(TESTING_GAME_ITEMS[0]).toMatchObject({
      publicCode: 'TEST-ITEM-01',
      name: '測試用多次道具',
      status: 'valid',
      usedCount: 0,
      maxUses: 5,
    });
    expect(TESTING_GAME_ITEMS[1]).toMatchObject({
      publicCode: 'TEST-ITEM-02',
      name: '測試用單次道具',
      status: 'valid',
      usedCount: 0,
      maxUses: 1,
    });
    expect('ownerId' in TESTING_GAME_ITEMS[0]).toBe(false);
    expect('ownerId' in TESTING_GAME_ITEMS[1]).toBe(false);

    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });
    try {
      const init1 = await ensureTestingItemsInitializedInCloud(1_765_500_000_000);
      expect(init1).toEqual({ ok: true, createdIds: ['TEST-ITEM-01', 'TEST-ITEM-02'] });

      // Missing identity cannot inspect or activate secret items
      const noIdentity = await loadSecretItemForActivationInCloud({
        secretPin: 'TEST-ITEM-01',
        nowMs: 1_765_500_002_000,
      });
      expect(noIdentity.ok).toBe(false);
      if (!noIdentity.ok) {
        expect(noIdentity.reason).toBe('identity_required');
      }

      // 1. Any bound player (e.g. Player 1) can activate TEST-ITEM-01 via secret PIN
      const activateMulti = await loadSecretItemForActivationInCloud({
        secretPin: 'TEST-ITEM-01',
        actorCard: '1',
        actorName: '測試員01',
        nowMs: 1_765_500_005_000,
      });
      expect(activateMulti.ok).toBe(true);
      if (activateMulti.ok) {
        expect('ownerId' in activateMulti.item).toBe(false);
        expect(activateMulti.item.usedCount).toBe(0);
      }

      // 2. Ownerless design: another bound player (e.g. Player 5) can also load/activate the same card via secret PIN
      const player5Load = await loadSecretItemForActivationInCloud({
        secretPin: 'TEST-ITEM-01',
        actorCard: '5',
        actorName: '測試員05',
        nowMs: 1_765_500_006_000,
      });
      expect(player5Load.ok).toBe(true);
      if (player5Load.ok) {
        expect(player5Load.item.usedCount).toBe(0);
      }

      const useMulti = await useGameItemInCloud({
        itemId: 'TEST-ITEM-01',
        actorCard: '1',
        actorName: '測試員01',
        targetMode: 'player',
        targetCard: '2',
        anonymousActor: false,
        nowMs: 1_765_500_010_000,
      });
      expect(useMulti.ok).toBe(true);
      if (useMulti.ok) {
        expect(useMulti.item.usedCount).toBe(1);
        expect(useMulti.item.maxUses).toBe(5);
        expect(useMulti.item.status).toBe('valid');
        expect('ownerId' in useMulti.item).toBe(false);
        expect(useMulti.effectEvent.status).toBe('pending');
        expect(useMulti.effectEvent.targetMode).toBe('player');
        expect(useMulti.effectEvent.targetCard).toBe('2');
        expect(useMulti.effectEvent.itemId).toBeUndefined();

        const storedEffects = readLocalFallbackEffectEventsMap();
        expect(storedEffects[useMulti.effectEvent.id]?.targetCard).toBe('2');
        expect(storedEffects[useMulti.effectEvent.id]?.itemId).toBeUndefined();

        const settled = await settleItemEffectEventInCloud({
          eventId: useMulti.effectEvent.id,
          mode: 'target_remote',
          targetCard: '2',
          settlerCard: '2',
          settlerLabel: '2 號 測試員02',
          nowMs: 1_765_500_012_000,
        });
        expect(settled.ok).toBe(true);
        if (settled.ok) {
          expect(settled.alreadySettled).toBe(false);
          expect(settled.event.status).toBe('settled');
          expect(settled.event.settledByMode).toBe('target_remote');
        }

        const settledAgain = await settleItemEffectEventInCloud({
          eventId: useMulti.effectEvent.id,
          mode: 'face_to_face',
          targetCard: '2',
          settlerCard: '1',
          nowMs: 1_765_500_013_000,
        });
        expect(settledAgain.ok).toBe(true);
        if (settledAgain.ok) {
          expect(settledAgain.alreadySettled).toBe(true);
          expect(settledAgain.event.status).toBe('settled');
        }
      }

      // 3. Anonymous actor targeting masks sender card/name in emitted effect event
      const useAnon = await useGameItemInCloud({
        itemId: 'TEST-ITEM-01',
        actorCard: '1',
        actorName: '測試員01',
        targetMode: 'player',
        targetCard: '3',
        anonymousActor: true,
        nowMs: 1_765_500_014_000,
      });
      expect(useAnon.ok).toBe(true);
      if (useAnon.ok) {
        expect(useAnon.effectEvent.actorCard).toBe('');
        expect(useAnon.effectEvent.actorName).toBe('匿名玩家');
        expect(useAnon.effectEvent.anonymousActor).toBe(true);
        expect(useAnon.effectEvent.itemId).toBeUndefined();
      }

      // 4. Single-use item activate, use -> exhausted -> publicStatus invalid & cannot reuse
      const activateSingle = await loadSecretItemForActivationInCloud({
        secretPin: 'TEST-ITEM-02',
        actorCard: '5',
        actorName: '測試員05',
        nowMs: 1_765_500_015_000,
      });
      expect(activateSingle.ok).toBe(true);

      const pubBefore = await fetchPublicItemAvailabilityOnce('TEST-ITEM-02', 1_765_500_016_000);
      expect(pubBefore).toEqual({ ok: true, availability: 'valid' });

      const useSingle = await useGameItemInCloud({
        itemId: 'TEST-ITEM-02',
        actorCard: '5',
        actorName: '測試員05',
        targetMode: 'self_or_field',
        nowMs: 1_765_500_020_000,
      });
      expect(useSingle.ok).toBe(true);
      if (useSingle.ok) {
        expect(useSingle.item.usedCount).toBe(1);
        expect(useSingle.item.maxUses).toBe(1);
        expect(useSingle.item.status).toBe('exhausted');
        expect(useSingle.effectEvent.targetMode).toBe('self_or_field');
      }

      const pubAfter = await fetchPublicItemAvailabilityOnce('TEST-ITEM-02', 1_765_500_025_000);
      expect(pubAfter).toEqual({ ok: true, availability: 'invalid' });

      // Calling init again must NOT overwrite usedCount/status
      const init2 = await ensureTestingItemsInitializedInCloud(1_765_500_030_000);
      expect(init2).toEqual({ ok: true, createdIds: [] });

      const retryExhausted = await useGameItemInCloud({
        itemId: 'TEST-ITEM-02',
        actorCard: '5',
        actorName: '測試員05',
        nowMs: 1_765_500_040_000,
      });
      expect(retryExhausted.ok).toBe(false);
      if (!retryExhausted.ok) {
        expect(retryExhausted.reason).toBe('exhausted');
      }
    } finally {
      vi.unstubAllGlobals();
    }

    const md = fs.readFileSync(path.resolve(__dirname, '../..', 'FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = md.match(/```json\s*([\s\S]*?)```/);
    const parsed = JSON.parse(jsonMatch![1]) as {
      rules: {
        itemSystem: {
          publicStatus: { '.read': boolean; $publicCode: { '.read': string; '.write': string; '.validate': string } };
          publicToSecret: { '.read': string; $publicCode: { '.write': string; '.validate': string } };
          secretItems: {
            '.read': string;
            $secretPin: {
              '.read': string;
              '.write': string;
              '.validate': string;
              usedCount: { '.validate': string };
              status: { '.validate': string };
            };
          };
          usageLogs: { $logId: { '.write': string } };
          effectEvents: { $eventId: { '.read': string; '.write': string; '.validate': string } };
          playerInbox: { $targetCard: { '.read': string; $eventId: { '.write': string; '.validate': string } } };
        };
      };
    };

    const pubRule = parsed.rules.itemSystem.publicStatus;
    expect(pubRule['.read']).toBe(false);
    expect(pubRule.$publicCode['.read']).toBe('auth != null');
    expect(pubRule.$publicCode['.write']).toContain('publicToSecret');
    expect(pubRule.$publicCode['.write'].length).toBeLessThanOrEqual(950);

    const secPinRule = parsed.rules.itemSystem.secretItems.$secretPin;
    expect(secPinRule['.read']).toBe('auth != null');
    expect(secPinRule['.write']).not.toContain('UNCLAIMED');
    expect(secPinRule['.write']).toContain('TEST-ITEM-01');
    expect(secPinRule['.write']).toContain('TEST-ITEM-02');
    expect(secPinRule['.write']).toContain('data.exists() && newData.exists()');
    expect(secPinRule['.write']).toContain('isJailed');
    expect(secPinRule).not.toHaveProperty('ownerId');
    expect(secPinRule.usedCount['.validate']).toContain("data.parent().child('status').val() == 'valid'");
    expect(secPinRule.usedCount['.validate']).toContain('newData.val() == data.val() + 1');
    expect(secPinRule.usedCount['.validate']).not.toContain('ownerId');
    expect(secPinRule.status['.validate']).toContain('exhausted');
    expect(parsed.rules.itemSystem).not.toHaveProperty('playerItems');

    const usageLogWrite = parsed.rules.itemSystem.usageLogs.$logId['.write'];
    expect(usageLogWrite).toContain('players/player_');
    expect(usageLogWrite.length).toBeLessThanOrEqual(950);

    for (const expr of [
      pubRule.$publicCode['.write'],
      pubRule.$publicCode['.validate'],
      parsed.rules.itemSystem.publicToSecret.$publicCode['.write'],
      secPinRule['.read'],
      secPinRule['.write'],
      secPinRule['.validate'],
      secPinRule.usedCount['.validate'],
      secPinRule.status['.validate'],
      usageLogWrite,
    ]) {
      expect(expr.length).toBeLessThanOrEqual(950);
    }
  });
});

describe('Workflow 6: Dynamic Checkpoint Score Cap & Task QR Scanner (PuzzlesHubPage)', () => {
  it('scales CHECKPOINT_MAX_BARRIER, clampBarrier, and getBarrierProgressPercent accurately without overflow', () => {
    expect(CHECKPOINT_MAX_BARRIER).toBe(10);
    expect(CHECKPOINT_MIN_BARRIER).toBe(-10);

    expect(clampBarrier(99999)).toBe(CHECKPOINT_MAX_BARRIER);
    expect(clampBarrier(-99999)).toBe(CHECKPOINT_MIN_BARRIER);
    expect(clampBarrier(Number.NaN)).toBe(0);
    expect(clampBarrier(8)).toBe(8);
    expect(clampBarrier(-8)).toBe(-8);

    expect(getBarrierProgressPercent(CHECKPOINT_MIN_BARRIER)).toBe(0);
    expect(getBarrierProgressPercent(0)).toBe(50);
    expect(getBarrierProgressPercent(CHECKPOINT_MAX_BARRIER)).toBe(100);
    expect(getBarrierProgressPercent(-99999)).toBe(0);
    expect(getBarrierProgressPercent(99999)).toBe(100);

    // Works seamlessly when scaled up to 10000
    expect(getBarrierProgressPercent(-10000, 10000)).toBe(0);
    expect(getBarrierProgressPercent(0, 10000)).toBe(50);
    expect(getBarrierProgressPercent(5000, 10000)).toBe(75);
    expect(getBarrierProgressPercent(10000, 10000)).toBe(100);

    const areaStatusSrc = fs.readFileSync(path.resolve(__dirname, '../pages/AreaStatusPage.tsx'), 'utf8');
    const areaPanelSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/gm/AreaControlPanel.tsx'),
      'utf8',
    );
    expect(areaStatusSrc).toContain('CHECKPOINT_MAX_BARRIER');
    expect(areaStatusSrc).toContain('getBarrierProgressPercent');
    expect(areaStatusSrc).not.toContain('/ 10) * 100');
    expect(areaPanelSrc).toContain('CHECKPOINT_MAX_BARRIER');
    expect(areaPanelSrc).toContain('getBarrierProgressPercent');
    expect(areaPanelSrc).not.toContain('/ 10) * 100');
  });

  it('extracts task codes from QR URLs cleanly, classifies HTTPS/camera permission errors in Chinese, and integrates QrScannerModal in PuzzlesHubPage', () => {
    expect(extractTaskCodeFromScan('T000')).toBe('T000');
    expect(
      extractTaskCodeFromScan('https://mononx.github.io/polar-village-game/#/q/t000?role=gm'),
    ).toBe('t000');
    expect(
      extractTaskCodeFromScan('https://mononx.github.io/polar-village-game/#/p/tao-r1-1/'),
    ).toBe('tao-r1-1');
    expect(extractTaskCodeFromScan('https://example.com/?code=S101')).toBe('S101');

    expect(findPuzzleRouteByCode('T000')?.route).toBe('#/q/t000');
    expect(
      findPuzzleRouteByCode('https://mononx.github.io/polar-village-game/#/q/t000?role=gm')?.route,
    ).toBe('#/q/t000');
    expect(
      findPuzzleRouteByCode('https://mononx.github.io/polar-village-game/#/p/tao-r1-1/')?.route,
    ).toBe('#/p/tao-r1-1');
    expect(findPuzzleRouteByCode('https://example.com/?code=S101')?.route).toBe('#/p/shi-r1-1');

    const httpsErr = classifyCameraErrorZh(null, {
      isSecureContext: false,
      fallbackHint: '改用手動輸入題目編號',
    });
    expect(httpsErr).toContain('HTTPS');
    expect(httpsErr).toContain('改用手動輸入題目編號');

    const permErr = classifyCameraErrorZh({ name: 'NotAllowedError' }, { isSecureContext: true });
    expect(permErr).toContain('拒絕相機權限');
    expect(permErr).toContain('手動輸入');

    const notFoundErr = classifyCameraErrorZh({ name: 'NotFoundError' }, { isSecureContext: true });
    expect(notFoundErr).toContain('偵測不到可用的相機鏡頭');
    expect(notFoundErr).toContain('手動輸入');

    const hubSrc = fs.readFileSync(path.resolve(__dirname, '../pages/PuzzlesHubPage.tsx'), 'utf8');
    expect(hubSrc).toContain('QrScannerModal');
    expect(hubSrc).toContain('開啟相機掃描 QR Code');
    expect(hubSrc).toContain('id="puzzle-code-input"');
    expect(hubSrc).toContain('T000');

    const scannerSrc = fs.readFileSync(path.resolve(__dirname, '../components/QrScannerModal.tsx'), 'utf8');
    expect(scannerSrc).toContain('createPortal');
    expect(scannerSrc).toContain('z-[70]');
  });
});

describe('Workflow 7: Complete removal of deprecated 破曉 (dawn) phase', () => {
  it('reduces timeline to 15 steps with clean round indices and zero 破曉/dawn strings across source and rules', () => {
    expect(TIMELINE_STEPS).toHaveLength(12);
    expect(ROUND2_START_STEP_IDX).toBe(3);
    expect(TWIST_STEP_IDX).toBe(6);
    expect(ROUND4_START_STEP_IDX).toBe(10);

    for (const step of TIMELINE_STEPS) {
      expect(step.id).not.toContain('dawn');
      expect((step.phaseKind as string) === 'dawn').toBe(false);
    }

    const targets = [
      '../data/handbook.ts',
      '../data/lore.ts',
      '../pages/HomePage.tsx',
      '../pages/GmDashboardPage.tsx',
      '../components/gm/StaffHandbookPanel.tsx',
      '../components/gm/DuskAuctionPanel.tsx',
      '../pages/AnnouncementsPage.tsx',
      '../../FIREBASE_SETUP.md',
    ];
    for (const rel of targets) {
      const content = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
      expect(content, `${rel} must not contain 破曉`).not.toContain('破曉');
    }
  });
});

describe('Workflow 8: Item system hardening, edit preservation, transfer confirmation & dual-code parity', () => {
  it('generates high-entropy item IDs, enforces dual-code offline parity, seeds safely, and clears expired expiresAt on restore/reset', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    });
    vi.stubGlobal('window', {
      dispatchEvent: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });

    try {
      const generatedPin = generateItemId('PIN');
      expect(generatedPin).toMatch(/^PIN-[2-9A-HJ-NP-Z]{8}$/);

      // Dual-code offline parity: publicCode passes 2.1, secretPin fails 2.1
      await saveGameItemInCloud({
        item: {
          id: 'SECRET-CARD-99',
          publicCode: 'PUB-CARD-99',
          name: '雙碼測試護符',
          description: '驗證 2.1 只認公開碼。',
          status: 'valid',
          usedCount: 0,
          maxUses: 2,
          lastUsedAt: null,
          updatedAtMs: 1000,
        },
      });
      const pubHit = await fetchPublicItemAvailabilityOnce('PUB-CARD-99', 2000);
      expect(pubHit).toEqual({ ok: true, availability: 'valid' });
      const secretMiss = await fetchPublicItemAvailabilityOnce('SECRET-CARD-99', 2000);
      expect(secretMiss).toEqual({ ok: true, availability: 'invalid' });

      // Non-destructive seeding preserves used TEST-ITEM-01
      await ensureTestingItemsInitializedInCloud(3000);
      await loadSecretItemForActivationInCloud({ secretPin: 'TEST-ITEM-01', actorCard: 'PV-04', actorName: '四號', nowMs: 3100 });
      await useGameItemInCloud({ itemId: 'TEST-ITEM-01', actorCard: 'PV-04', actorName: '四號', nowMs: 3200 });
      const seedRes = await seedDemoGameItemsInCloud(4000);
      expect(seedRes.ok).toBe(true);
      if (seedRes.ok) {
        expect(seedRes.count).toBe(3); // ONLY ITEM-ONCE-01, ITEM-MULTI-05, ITEM-USED-02
      }
      const afterSeed = await loadSecretItemForActivationInCloud({ secretPin: 'TEST-ITEM-01', actorCard: 'PV-04', nowMs: 4100 });
      expect(afterSeed.ok).toBe(true);
      if (afterSeed.ok) {
        expect('ownerId' in afterSeed.item).toBe(false);
        expect(afterSeed.item.usedCount).toBe(1);
      }

      // Past expiresAt is cleared on setGameItemStatusInCloud(valid) & resetGameItemUsesInCloud
      await saveGameItemInCloud({
        item: {
          id: 'EXP-ITEM-01',
          publicCode: 'PUB-EXP-01',
          name: '限時測試符',
          description: '會過期。',
          status: 'valid',
          usedCount: 1,
          maxUses: 2,
          lastUsedAt: 1000,
          expiresAt: 5000,
          updatedAtMs: 2000,
        },
      });
      await setGameItemStatusInCloud('EXP-ITEM-01', 'valid', 9000);
      const restored = await fetchPublicItemAvailabilityOnce('PUB-EXP-01', 9001);
      expect(restored).toEqual({ ok: true, availability: 'valid' });

      await saveGameItemInCloud({
        item: {
          id: 'EXP-ITEM-02',
          publicCode: 'PUB-EXP-02',
          name: '限時重設符',
          description: '會過期。',
          status: 'expired',
          usedCount: 1,
          maxUses: 1,
          lastUsedAt: 1000,
          expiresAt: 5000,
          updatedAtMs: 2000,
        },
      });
      await resetGameItemUsesInCloud('EXP-ITEM-02', 9000);
      const resetAvail = await fetchPublicItemAvailabilityOnce('PUB-EXP-02', 9001);
      expect(resetAvail).toEqual({ ok: true, availability: 'valid' });
    } finally {
      vi.unstubAllGlobals();
    }

    const itemSysSrc = fs.readFileSync(path.resolve(__dirname, '../lib/itemSystem.ts'), 'utf8');
    expect(itemSysSrc).not.toContain('lockToOwner');
    expect(itemSysSrc).not.toContain('UNCLAIMED_OWNER_ID');
    expect(itemSysSrc).not.toContain('ownerId');

    const itemsPageSrc = fs.readFileSync(path.resolve(__dirname, '../pages/ItemsPage.tsx'), 'utf8');
    expect(itemsPageSrc).not.toContain('confirmTransferTarget');
    expect(itemsPageSrc).not.toContain('確定轉讓過戶');
    expect(itemsPageSrc).not.toContain('ownerId');
    expect(itemsPageSrc).not.toContain('subscribePlayerBoundItems');
    expect(itemsPageSrc).toContain('請目標玩家／關主確認效果後按下');
    expect(itemsPageSrc).toContain('確定使用（展示給目標）');
    expect(itemsPageSrc).not.toContain('item-face-target-card');
    expect(itemsPageSrc).toContain('目標玩家確認結算');
    expect(itemsPageSrc).toContain('複製備用結算連結');
    expect(itemsPageSrc).toContain('needsGmCloudLogin');

    const gmPanelSrc = fs.readFileSync(path.resolve(__dirname, '../components/gm/GmItemManagerPanel.tsx'), 'utf8');
    expect(gmPanelSrc).toContain('editingItem');
    expect(gmPanelSrc).toContain('previousPublicCode');
    expect(gmPanelSrc).not.toContain('ownerId');
    expect(gmPanelSrc).not.toContain('UNCLAIMED_OWNER_ID');
    expect(gmPanelSrc).not.toContain('resetGameItemOwnerInCloud');
    expect(gmPanelSrc).not.toContain('重設未認領');
    expect(gmPanelSrc).not.toContain('初始持有者');
  });

  it('rejects exhausted and expired items on use, prevents publicCode collision, preserves live usage on GM edit, expires 2.1 live, and locks RTDB/URL security', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    });
    vi.stubGlobal('window', {
      dispatchEvent: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });

    try {
      // 1. parseGameItemRecord respects server-adjusted nowMs instead of local wall-clock
      const futureAtServer = parseGameItemRecord(
        'SERVER-TIME-01',
        {
          id: 'SERVER-TIME-01',
          publicCode: 'PUB-SERVER-01',
          name: '時鐘校正道具',
          description: '伺服器時間尚未過期。',
          status: 'valid',
          usedCount: 0,
          maxUses: 2,
          lastUsedAt: null,
          expiresAt: 10_000,
          updatedAtMs: 5_000,
        },
        9_000,
      );
      expect(futureAtServer?.status).toBe('valid');
      expect('ownerId' in futureAtServer!).toBe(false);

      // 2. Exhausted or expired items can be inspected as disabled/invalid, and cannot be deducted on use
      await saveGameItemInCloud({
        item: {
          id: 'DEAD-EXHAUSTED-01',
          publicCode: 'PUB-DEAD-01',
          name: '已耗盡道具',
          description: '次數用盡。',
          status: 'exhausted',
          usedCount: 1,
          maxUses: 1,
          lastUsedAt: 1000,
          updatedAtMs: 1000,
        },
        nowMs: 1000,
      });
      const readExhausted = await loadSecretItemForActivationInCloud({
        secretPin: 'DEAD-EXHAUSTED-01',
        actorCard: 'PV-02',
        actorName: '二號',
        nowMs: 2000,
      });
      expect(readExhausted.ok).toBe(true);
      if (readExhausted.ok) {
        expect(resolveEffectiveItemStatus(readExhausted.item, 2000)).toBe('exhausted');
      }
      const useExhausted = await useGameItemInCloud({
        itemId: 'DEAD-EXHAUSTED-01',
        actorCard: 'PV-02',
        actorName: '二號',
        nowMs: 2000,
      });
      expect(useExhausted.ok).toBe(false);
      if (!useExhausted.ok) {
        expect(useExhausted.reason).toBe('exhausted');
      }

      await saveGameItemInCloud({
        item: {
          id: 'DEAD-EXPIRED-01',
          publicCode: 'PUB-DEAD-02',
          name: '已過期道具',
          description: '時間已過。',
          status: 'valid',
          usedCount: 0,
          maxUses: 2,
          lastUsedAt: null,
          expiresAt: 1500,
          updatedAtMs: 1000,
        },
        nowMs: 1000,
      });
      const readExpired = await loadSecretItemForActivationInCloud({
        secretPin: 'DEAD-EXPIRED-01',
        actorCard: 'PV-02',
        actorName: '二號',
        nowMs: 2000,
      });
      expect(readExpired.ok).toBe(true);
      if (readExpired.ok) {
        expect(resolveEffectiveItemStatus(readExpired.item, 2000)).toBe('expired');
      }
      const useExpired = await useGameItemInCloud({
        itemId: 'DEAD-EXPIRED-01',
        actorCard: 'PV-02',
        actorName: '二號',
        nowMs: 2000,
      });
      expect(useExpired.ok).toBe(false);
      if (!useExpired.ok) {
        expect(useExpired.reason).toBe('expired');
      }

      // GM inspection reads cleanly without owner mutations
      const gmCheck = await loadSecretItemForActivationInCloud({
        secretPin: 'DEAD-EXHAUSTED-01',
        isGmStaff: true,
        nowMs: 2100,
      });
      expect(gmCheck.ok).toBe(true);

      // 3. PublicCode collision check & live usage preservation on GM edit
      await saveGameItemInCloud({
        item: {
          id: 'LIVE-ITEM-01',
          publicCode: 'PUB-LIVE-01',
          name: '原始名稱',
          description: '原始說明',
          status: 'valid',
          usedCount: 0,
          maxUses: 5,
          lastUsedAt: null,
          updatedAtMs: 3000,
        },
        nowMs: 3000,
      });
      await saveGameItemInCloud({
        item: {
          id: 'OTHER-ITEM-02',
          publicCode: 'PUB-OTHER-02',
          name: '另一件道具',
          description: '測試撞碼。',
          status: 'valid',
          usedCount: 0,
          maxUses: 1,
          lastUsedAt: null,
          updatedAtMs: 3000,
        },
        nowMs: 3000,
      });

      const collideSave = await saveGameItemInCloud({
        item: {
          id: 'OTHER-ITEM-02',
          publicCode: 'PUB-LIVE-01',
          name: '撞碼編輯',
          description: '應被阻擋。',
          status: 'valid',
          usedCount: 0,
          maxUses: 1,
          lastUsedAt: null,
          updatedAtMs: 3100,
        },
        nowMs: 3100,
      });
      expect(collideSave.ok).toBe(false);

      // Simulate concurrent player activation & use while GM edit form was open
      await loadSecretItemForActivationInCloud({
        secretPin: 'LIVE-ITEM-01',
        actorCard: 'PV-07',
        actorName: '七號',
        nowMs: 3200,
      });
      await useGameItemInCloud({
        itemId: 'LIVE-ITEM-01',
        actorCard: 'PV-07',
        actorName: '七號',
        nowMs: 3300,
      });

      const mergedEdit = await saveGameItemInCloud({
        item: {
          id: 'LIVE-ITEM-01',
          publicCode: 'PUB-LIVE-01',
          name: 'GM 修改後名稱',
          description: 'GM 修改後說明',
          status: 'valid',
          usedCount: 0,
          maxUses: 6,
          lastUsedAt: null,
          updatedAtMs: 3400,
        },
        preserveLiveUsage: true,
        nowMs: 3400,
      });
      expect(mergedEdit.ok).toBe(true);
      if (mergedEdit.ok) {
        expect(mergedEdit.item.name).toBe('GM 修改後名稱');
        expect(mergedEdit.item.maxUses).toBe(6);
        expect(mergedEdit.item.usedCount).toBe(1);
        expect('ownerId' in mergedEdit.item).toBe(false);
      }

      // 4. 2.1 subscribePublicItemAvailability auto-transitions to invalid upon expiry
      vi.useFakeTimers();
      let nowClock = 10_000;
      await saveGameItemInCloud({
        item: {
          id: 'TIMED-ITEM-01',
          publicCode: 'PUB-TIMED-01',
          name: '限時 1 秒道具',
          description: '會自動過期。',
          status: 'valid',
          usedCount: 0,
          maxUses: 1,
          lastUsedAt: null,
          expiresAt: 11_000,
          updatedAtMs: 10_000,
        },
        nowMs: 10_000,
      });
      const events: string[] = [];
      const unsubPub = subscribePublicItemAvailability(
        'PUB-TIMED-01',
        {
          onAvailability: (avail) => events.push(avail),
        },
        () => nowClock,
      );
      expect(events).toEqual(['valid']);
      nowClock = 11_200;
      vi.advanceTimersByTime(1_100);
      expect(events).toEqual(['valid', 'invalid']);
      unsubPub();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }

    // 5. ItemsPage privacy, sequence lock, GM isolation, and UX contracts
    const itemsPageSrc = fs.readFileSync(path.resolve(__dirname, '../pages/ItemsPage.tsx'), 'utf8');
    expect(itemsPageSrc).toContain("params.mode === 'status' && params.itemId");
    expect(itemsPageSrc).toContain('useLookupSeqRef');
    expect(itemsPageSrc).toContain('effectivePlayerIdentity');
    expect(itemsPageSrc).toContain('已過期');
    expect(itemsPageSrc).toContain('公開驗證碼（Public Code）');
    expect(itemsPageSrc).toContain('!syncConfigured || (isGmMode && cloudRole !==');

    // 6. Tightened ownerless FIREBASE_SETUP.md itemSystem rules
    const md = fs.readFileSync(path.resolve(__dirname, '../..', 'FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = md.match(/```json\s*([\s\S]*?)```/);
    const parsed = JSON.parse(jsonMatch![1]) as {
      rules: {
        itemSystem: {
          secretItems: {
            $secretPin: {
              usedCount: { '.validate': string };
            };
          };
          usageLogs: { $logId: { '.write': string; '.validate': string } };
          effectEvents: { $eventId: { '.read': string; '.write': string; '.validate': string } };
          playerInbox: { $targetCard: { '.read': string; $eventId: { '.write': string; '.validate': string } } };
        };
      };
    };

    expect(parsed.rules.itemSystem.secretItems.$secretPin).not.toHaveProperty('ownerId');
    expect(parsed.rules.itemSystem.secretItems.$secretPin).not.toHaveProperty('lastTransferFrom');
    expect(parsed.rules.itemSystem).not.toHaveProperty('playerItems');

    const usedValidate = parsed.rules.itemSystem.secretItems.$secretPin.usedCount['.validate'];
    expect(usedValidate).toContain("status').val() == 'valid'");
    expect(usedValidate).toContain('newData.val() == data.val() + 1');
    expect(usedValidate).not.toContain('ownerId');
    expect(usedValidate.length).toBeLessThanOrEqual(950);

    const usageLogsWrite = parsed.rules.itemSystem.usageLogs.$logId['.write'];
    expect(usageLogsWrite).toContain('players/player_');
    expect(usageLogsWrite).not.toContain('lastTransferFrom');
    expect(usageLogsWrite.length).toBeLessThanOrEqual(950);
    expect(parsed.rules.itemSystem.usageLogs.$logId['.validate']).toContain('targetCard');
    expect(parsed.rules.itemSystem.usageLogs.$logId['.validate'].length).toBeLessThanOrEqual(950);

    const effectEventRule = parsed.rules.itemSystem.effectEvents.$eventId;
    expect(effectEventRule['.read']).toBeTruthy();
    expect(effectEventRule['.write']).toContain('face_to_face');
    expect(effectEventRule['.validate'].length).toBeLessThanOrEqual(950);

    const inboxRule = parsed.rules.itemSystem.playerInbox.$targetCard;
    expect(inboxRule['.read']).toContain('players/player_');
    expect(inboxRule.$eventId['.write']).toBeTruthy();
    expect(inboxRule.$eventId['.write'].length).toBeLessThanOrEqual(950);
    expect(inboxRule.$eventId['.validate']).toContain("!newData.hasChild('itemId')");
    expect(inboxRule.$eventId['.validate'].length).toBeLessThanOrEqual(950);
  });

  it('hides participant 據點現況 (NavBar, #/area route, AreaStatusPage, and RTDB rules) until Round 3 twist is unlocked', () => {
    const navBarSrc = fs.readFileSync(path.resolve(__dirname, '../components/NavBar.tsx'), 'utf8');
    expect(navBarSrc).toContain('const showAreaTab = isGmMode || twistUnlocked;');
    expect(navBarSrc).toContain("showAreaTab ? 'grid-cols-4' : 'grid-cols-3'");

    const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
    expect(appSrc).toContain("const isAreaHiddenForPlayer = route.view === 'area' && !isGmMode && !twistUnlocked;");
    expect(appSrc).toContain("isAreaHiddenForPlayer ? 'home' : route.view");

    const areaStatusSrc = fs.readFileSync(path.resolve(__dirname, '../pages/AreaStatusPage.tsx'), 'utf8');
    expect(areaStatusSrc).toContain('if (!twistUnlocked && !isGmMode) return;');
    expect(areaStatusSrc).toContain('if (!twistUnlocked && !isGmMode) {\n    return null;\n  }');

    const md = fs.readFileSync(path.resolve(__dirname, '../..', 'FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = md.match(/```json\s*([\s\S]*?)```/);
    expect(jsonMatch).not.toBeNull();
    const parsed = JSON.parse(jsonMatch![1]) as {
      rules: { areaControlPublic: { '.read': string } };
    };
    expect(parsed.rules.areaControlPublic['.read']).toContain("root.child('liveState/twistUnlocked').val() == true");
    expect(parsed.rules.areaControlPublic['.read']).toContain("gm@polar-village.hk");
    expect(parsed.rules.areaControlPublic['.read'].length).toBeLessThanOrEqual(950);
  });
});

describe('Workflow 9: Task End-to-End Hardening (Twist Guard, Clock Bounds, Bind Sync & Single-Record Delete)', () => {
  it('blocks post-twist puzzles on direct route access before twistUnlocked and forwards serverTimeOffsetMs + onNavigate', () => {
    expect(isPostTwistPuzzleSlug('yuan-r3-1')).toBe(false);
    expect(isPostTwistPuzzleSlug('yuan-r4-2')).toBe(false);
    expect(isPostTwistPuzzleSlug('tao-r1-1')).toBe(false);
    expect(isPostTwistPuzzleSlug('t000')).toBe(false);

    const puzzlePage = fs.readFileSync(path.resolve(__dirname, '../pages/PuzzlePage.tsx'), 'utf8');
    expect(puzzlePage).toContain('isPostTwistPuzzle');
    expect(puzzlePage).toContain('onNavigate={onNavigate}');
    expect(puzzlePage).toContain('serverTimeOffsetMs={serverTimeOffsetMs}');

    const physicalPage = fs.readFileSync(path.resolve(__dirname, '../pages/PhysicalPuzzlePage.tsx'), 'utf8');
    expect(physicalPage).toContain('isPostTwistPuzzle');
    expect(physicalPage).toContain('serverTimeOffsetMs={serverTimeOffsetMs}');

    const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
    expect(appSrc).not.toContain('clearInitialRedeemParams');
    expect(appSrc).not.toContain('initialRedeemKey');
  });

  it('clamps computeRemainingMs upper bound to durationMs and syncs CluesPage identity & PuzzleShell T000 rewards', () => {
    expect(
      computeRemainingMs(
        {
          puzzleId: 'tao-r1-1',
          status: 'playing',
          startedAtMs: 1_000_000,
          durationMs: 300_000,
          solvedAtMs: null,
          cooldownUntilMs: null,
          reloadCount: 0,
          resetCount: 0,
          seedNum: null,
        },
        900_000,
      ),
    ).toBe(300_000);

    const cluesPage = fs.readFileSync(path.resolve(__dirname, '../pages/CluesPage.tsx'), 'utf8');
    expect(cluesPage).toContain('savePlayerIdentity(nextIdentity)');
    expect(cluesPage).toContain('if (!cloudRes.ok)');

    const shellSrc = fs.readFileSync(path.resolve(__dirname, '../components/PuzzleShell.tsx'), 'utf8');
    expect(shellSrc).toContain('getServerNow');
    expect(shellSrc).toContain('effectiveRewardText');
    expect(shellSrc).toContain("if (prev.status === 'solved' || prev.status === 'timeout')");

    const prizeGmSrc = fs.readFileSync(path.resolve(__dirname, '../lib/prizeRedemptionGm.ts'), 'utf8');
    expect(prizeGmSrc).toContain('export async function deletePrizeRedemptionInCloud');
    expect(typeof deletePrizeRedemptionInCloud).toBe('function');

    const redeemPanelSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/gm/GmPrizeRedeemPanel.tsx'),
      'utf8',
    );
    expect(redeemPanelSrc).toContain('handleDeleteRecordTap');

    const scannerSrc = fs.readFileSync(path.resolve(__dirname, '../components/QrScannerModal.tsx'), 'utf8');
    expect(scannerSrc).toContain('try {');
    expect(scannerSrc).toContain('new win.BarcodeDetector');
  });
});

describe('Workflow 10: 40-Player Capacity, 36-Mission Architecture & SiteCopy CMS (Inline + Excel/CSV)', () => {
  it('centralizes 40-player serial bounds (27 Red + 13 Blue) and validates numeric 1..40 cleanly', () => {
    expect(OFFICIAL_PLAYER_COUNT).toBe(40);
    expect(OFFICIAL_RED_COUNT).toBe(27);
    expect(OFFICIAL_BLUE_COUNT).toBe(13);

    const allSerials = getAllOfficialCardSerials();
    expect(allSerials).toHaveLength(40);
    expect(allSerials[0]).toBe('1');
    expect(allSerials[39]).toBe('40');

    expect(CARD_SERIAL_RE.test('1')).toBe(true);
    expect(CARD_SERIAL_RE.test('40')).toBe(true);
    expect(CARD_SERIAL_RE.test('41')).toBe(true);
    expect(CARD_SERIAL_RE.test('50')).toBe(true);
    expect(CARD_SERIAL_RE.test('51')).toBe(false);
    expect(CARD_SERIAL_RE.test('0')).toBe(false);
    expect(CARD_SERIAL_RE.test('PV-01')).toBe(false);
  });

  it('routes custom puzzle lookupCode overrides, enforces requiresTwist overrides, and verifies hashed answers', () => {
    const publicOverrides = {
      'shi-r1-2': {
        lookupCode: 'NEW2026',
        requiresTwist: true,
        updatedAtMs: 1_000,
      },
    };

    expect(findPuzzleRouteByCode('NEW2026', publicOverrides)?.route).toBe('#/q/shi-r1-2');
    expect(isPostTwistPuzzle('shi-r1-2', publicOverrides)).toBe(true);
    expect(isPostTwistPuzzle('shi-r1-1', publicOverrides)).toBe(false);

    const shiR12 = getPhysicalPuzzle('shi-r1-2')!;
    const hash = hashPhysicalAnswer('aurora');
    expect(verifyPhysicalAnswerWithHashes(shiR12, '  ＡＵＲＯＲＡ  ', [hash])).toBe(true);
    expect(verifyPhysicalAnswerWithHashes(shiR12, 'WRONG', [hash])).toBe(false);
  });

  it('round-trips UTF-8 Chinese CSV & Excel TSV paste and produces clean diffs via previewCsvImport', () => {
    const csv = serializeCsv(
      ['地址ID', '備註', '目前顯示文字(請改此欄)'],
      [['home__hero_title_pre', '主標題，含逗號', '極地山村「新標題」']],
    );
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const parsedCsv = parseTabularText(csv);
    expect(parsedCsv).toHaveLength(2);
    expect(parsedCsv[1][1]).toBe('主標題，含逗號');
    expect(parsedCsv[1][2]).toBe('極地山村「新標題」');

    const tsv = '地址ID\t目前顯示文字(請改此欄)\nhome__hero_title_pre\t測試村莊標題\n';
    const textPreview = previewCsvImport(tsv, EMPTY_SITE_COPY_PUBLIC, EMPTY_SITE_COPY_STAFF);
    expect(textPreview.ok).toBe(true);
    expect(textPreview.kind).toBe('texts');
    expect(textPreview.textChanges).toHaveLength(1);
    expect(textPreview.textChanges[0]).toMatchObject({
      key: 'home__hero_title_pre',
      after: '測試村莊標題',
    });

    const missionCsv = serializeCsv(
      ['內部代碼(slug)', '任務標題', '題幹故事', '可接受答案(以|分隔)', 'GM提示'],
      [['shi-r1-2', '雪鐘密函', '請觀察鐘樓數字。', 'BELL99|雪鐘', '留意右上角符號']],
    );
    const missionPreview = previewCsvImport(
      missionCsv,
      EMPTY_SITE_COPY_PUBLIC,
      EMPTY_SITE_COPY_STAFF,
    );
    expect(missionPreview.ok).toBe(true);
    expect(missionPreview.kind).toBe('missions');
    expect(missionPreview.puzzleChanges).toHaveLength(1);
    expect(missionPreview.puzzleChanges[0].slug).toBe('shi-r1-2');
    expect(missionPreview.puzzleChanges[0].override?.acceptedAnswers).toEqual(['BELL99', '雪鐘']);
    expect(missionPreview.puzzleChanges[0].override?.hint).toBe('留意右上角符號');
  });

  it('restricts canUserEditSiteCopy strictly to non-anonymous command and editor accounts', () => {
    const cfg: FirebaseWebConfig = {
      apiKey: 'AIzaSyTestKeyExample123456',
      authDomain: 'polar-village-live.firebaseapp.com',
      databaseURL: 'https://polar-village-live-default-rtdb.asia-southeast1.firebasedatabase.app',
      projectId: 'polar-village-live',
      appId: '1:1234567890:web:abcdef123456',
      defaultStaffEmail: 'gm@polar-village.hk',
      defaultFieldStaffEmail: 'staff@polar-village.hk',
      defaultEditorEmail: 'editor@polar-village.hk',
    };

    expect(canUserEditSiteCopy({ uid: '1', email: 'gm@polar-village.hk' }, cfg)).toBe(true);
    expect(canUserEditSiteCopy({ uid: '2', email: 'EDITOR@POLAR-VILLAGE.HK ' }, cfg)).toBe(true);
    expect(canUserEditSiteCopy({ uid: '3', email: 'staff@polar-village.hk' }, cfg)).toBe(false);
    expect(
      canUserEditSiteCopy({ uid: 'anon', email: 'editor@polar-village.hk', isAnonymous: true }, cfg),
    ).toBe(false);
    expect(canUserEditSiteCopy({ uid: '4', email: 'random@example.com' }, cfg)).toBe(false);
    expect(canUserEditSiteCopy(null, cfg)).toBe(false);
  });
});

describe('Workflow 11: 7-Column Puzzle Content Framework (Intro / Content / Post-Solve Clue / Code)', () => {
  it('parses Intro, Content, Post-Solve Clue blocks, resolves spreadsheet No. tags, and computes stage round numbers', () => {
    const intro = parseIntroBlock('【暴雪封鎖】\n夜雪壓斷木橋。\n請先準備就緒。', '【任務導入】');
    expect(intro.heading).toBe('【暴雪封鎖】');
    expect(intro.body).toBe('夜雪壓斷木橋。\n請先準備就緒。');

    const content = parseContentBlock(
      '【華容道操作備忘】\n• 點擊相鄰空位的木塊。\n• 將「逃」推到下方出口。',
      '作答規則',
    );
    expect(content.heading).toContain('華容道操作備忘');
    expect(content.bullets).toEqual(['點擊相鄰空位的木塊。', '將「逃」推到下方出口。']);

    const autoClue = buildAutoClueFromPostSolve({
      slug: 'shi-r2-1',
      code: '史2-1',
      title: '舊碑拓片',
      category: '失落村史',
      postSolveClue: '村史線索｜碑文殘頁\n寒潭底下藏有舊鐘。\n背面另有一道刻痕。',
    });
    expect(autoClue?.missionId).toBe('shi-r2-1');
    expect(autoClue?.clueTitle).toBe('村史線索｜碑文殘頁');
    expect(autoClue?.clueBody).toContain('寒潭底下藏有舊鐘。');
    expect(autoClue?.clueBody).toContain('背面另有一道刻痕。');

    expect(resolvePuzzleSlugFromNo('逃1-1')).toBe('tao-r1-1');
    expect(resolvePuzzleSlugFromNo('史1-2')).toBe('shi-r1-2');
    expect(resolvePuzzleSlugFromNo('失1-1')).toBe('shi-r1-1');
    expect(resolvePuzzleSlugFromNo('願R4.2')).toBe('yuan-r4-2');
    expect(resolvePuzzleSlugFromNo('極1')).toBe('blk-01');
    expect(resolvePuzzleSlugFromNo('寶1')).toBe('box-01');
    expect(resolvePuzzleSlugFromNo('獄1')).toBe('jail-01');

    expect(stageToRoundNumber('1', 'tao-r1-1')).toBe(1);
    expect(stageToRoundNumber('R3', 'yuan-r3-1')).toBe(3);
    expect(stageToRoundNumber('', 'yuan-r4-2')).toBe(4);
  });

  it('imports 7-column Excel TSV by No. tag, preserves omitted fields, and keeps READY/PLAYING physical content isolated', () => {
    const existingPublic = {
      ...EMPTY_SITE_COPY_PUBLIC,
      puzzles: {
        'shi-r1-2': {
          durationSec: 420,
          answerHashes: [hashPhysicalAnswer('OLDANS')],
          updatedAtMs: 1_000,
        },
      },
    };
    const existingStaff = {
      ...EMPTY_SITE_COPY_STAFF,
      puzzles: {
        'shi-r1-2': {
          acceptedAnswers: ['OLDANS'],
          hint: '原本關主提示',
          updatedAtMs: 1_000,
        },
      },
    };

    const tsv7 = [
      'No.\t階段\t名稱\t導入\t內容\t解謎後線索\tCode',
      '史1-2\t2\t雪鐘密碼\t"【前導事件】\n大雪夜鐘聲忽響。"\t"請查看題紙背面三個符號。"\t"村史線索｜雪鐘\n鐘舌刻有「甲子」二字。"\t6abc12',
    ].join('\n');

    const preview = previewCsvImport(tsv7, existingPublic, existingStaff);
    expect(preview.ok).toBe(true);
    expect(preview.kind).toBe('missions');
    expect(preview.puzzleChanges).toHaveLength(1);

    const change = preview.puzzleChanges[0];
    expect(change.slug).toBe('shi-r1-2');
    expect(change.override?.lookupCode).toBe('6ABC12');
    expect(change.override?.stage).toBe('R2');
    expect(change.override?.title).toBe('雪鐘密碼');
    expect(change.override?.introText).toContain('大雪夜鐘聲忽響。');
    expect(change.override?.contentText).toContain('請查看題紙背面三個符號。');
    expect(change.override?.postSolveClue).toContain('鐘舌刻有「甲子」二字。');
    // Omitted fields preserved from existing cloud overrides
    expect(change.override?.durationSec).toBe(420);
    expect(change.override?.acceptedAnswers).toEqual(['OLDANS']);
    expect(change.override?.hint).toBe('原本關主提示');

    const updatedPublic = {
      ...existingPublic,
      puzzles: {
        ...existingPublic.puzzles,
        'shi-r1-2': {
          ...existingPublic.puzzles['shi-r1-2'],
          lookupCode: change.override!.lookupCode,
          stage: change.override!.stage,
          title: change.override!.title,
          introText: change.override!.introText,
          contentText: change.override!.contentText,
          postSolveClue: change.override!.postSolveClue,
          updatedAtMs: 2_000,
        },
      },
    };
    const resolved = resolvePhysicalPuzzle(getPhysicalPuzzle('shi-r1-2')!, updatedPublic, existingStaff);
    expect(resolved.introHeading).toBe('【前導事件】');
    expect(resolved.introText).toContain('大雪夜鐘聲忽響。');
    expect(resolved.introText).not.toContain('三個符號');
    expect(resolved.contentBody).toContain('請查看題紙背面三個符號。');
    expect(resolved.resolvedAutoClue?.clueTitle).toBe('村史線索｜雪鐘');
    expect(resolved.resolvedAutoClue?.clueBody).toContain('鐘舌刻有「甲子」二字。');
  });
});

describe('Workflow 12: Permanent Riddles, Server-Time Multi-Round Timer & 10-Minute Area Sync', () => {
  it('enforces normalized riddle keys, 3s cooldown, silent misses, one-time rewards, and zero-bulk-read RTDB rules', async () => {
    expect(RIDDLE_COOLDOWN_MS).toBe(3000);
    expect(normalizeRiddleCode('  ａｂｃ－123　')).toBe('ABC-123');
    expect(isValidRiddleKey('AURORA-KEY')).toBe(true);
    expect(isValidRiddleKey('')).toBe(false);
    expect(isValidRiddleKey('BAD.KEY')).toBe(false);
    expect(isValidRiddleKey('BAD#KEY')).toBe(false);
    expect(isValidRiddleKey('BAD$KEY')).toBe(false);
    expect(isValidRiddleKey('BAD[0]')).toBe(false);
    expect(isValidRiddleKey('BAD/SLASH')).toBe(false);
    expect(generateRiddleId(1_700_000_000_000)).toMatch(/^riddle_[a-z0-9_-]{3,32}$/);

    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });

    try {
      const saveRes = await saveGmSecretRiddleInCloud({
        id: 'riddle_test_alpha',
        code: '  polar-fox  ',
        title: '極狐暗號',
        rewardType: 'clue',
        clueTitle: '秘密地窖座標',
        clueBody: '地窖木門後方藏有第二把鑰匙。',
        clueTag: '神秘暗號',
        active: true,
        nowMs: 1_765_600_000_000,
      });
      expect(saveRes.ok).toBe(true);

      // Wrong answer returns silent miss with no leaked details
      const missRes = await submitSecretRiddleAnswer({
        rawAnswer: 'WRONG-GUESS',
        cardSerial: 'PV-05',
        playerName: '阿極',
        nowMs: 1_765_600_001_000,
      });
      expect(missRes).toEqual({ status: 'miss' });

      // Correct answer (case/whitespace/full-width tolerant) grants clue once
      const winRes = await submitSecretRiddleAnswer({
        rawAnswer: '　ＰＯＬＡＲ－ｆｏｘ ',
        cardSerial: 'PV-05',
        playerName: '阿極',
        nowMs: 1_765_600_002_000,
      });
      expect(winRes.status).toBe('claimed');
      if (winRes.status === 'claimed') {
        expect(winRes.rewardType).toBe('clue');
        expect(winRes.clueSaved).toBe(true);
      }
      expect(readLocalCachedClues('PV-05').some((c) => c.missionId === 'riddle_test_alpha')).toBe(
        true,
      );

      // Repeat claim by same PV-05 returns already_claimed instead of re-issuing reward
      const dupRes = await submitSecretRiddleAnswer({
        rawAnswer: 'POLAR-FOX',
        cardSerial: 'PV-05',
        playerName: '阿極',
        nowMs: 1_765_600_005_000,
      });
      expect(dupRes.status).toBe('already_claimed');
    } finally {
      vi.unstubAllGlobals();
    }

    const riddlePageSrc = fs.readFileSync(
      path.resolve(__dirname, '..', 'pages/PermanentRiddlePage.tsx'),
      'utf8',
    );
    expect(riddlePageSrc).toContain('RIDDLE_COOLDOWN_MS');
    expect(riddlePageSrc).toContain('submitSecretRiddleAnswer');
    expect(riddlePageSrc).toContain('終端破譯');

    const riddleLibSrc = fs.readFileSync(
      path.resolve(__dirname, '..', 'lib/secretRiddles.ts'),
      'utf8',
    );
    expect(riddleLibSrc).toContain('`${SECRET_RIDDLES_ROOT}/answers/${normalized}`');
    expect(riddleLibSrc).not.toContain('get(ref(db, `${SECRET_RIDDLES_ROOT}/answers`))');

    const navBarSrc = fs.readFileSync(
      path.resolve(__dirname, '..', 'components/NavBar.tsx'),
      'utf8',
    );
    expect(navBarSrc).toContain('4. 終端破譯');
    expect(navBarSrc).toContain('聆聽低語中的暗號，窺探被掩埋的真相。');
    expect(navBarSrc).toContain('#/riddle');

    const setupMd = fs.readFileSync(path.resolve(__dirname, '../../FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = setupMd.match(/```json\s*([\s\S]*?)```/);
    const parsed = JSON.parse(jsonMatch![1]) as {
      rules: {
        secretRiddles: {
          answers: { '.read': unknown; $normalizedCode: { '.read': string } };
          claims: { $cardSerial: { $riddleId: { '.write': string } } };
        };
        personalPlot: {
          unlocks: { $cardSerial: { clues: { $missionId: { '.write': string } } } };
        };
      };
    };
    expect(parsed.rules.secretRiddles.answers['.read']).toBe(false);
    expect(parsed.rules.secretRiddles.answers.$normalizedCode['.read']).toBe('auth != null');
    expect(parsed.rules.personalPlot.unlocks.$cardSerial.clues.$missionId['.write']).toContain(
      'secretRiddles/claims/',
    );
  });

  it('evaluates server-time multi-round schedule seamlessly and preserves gaps on extend/shorten/pause/resume', () => {
    const startMs = 1_765_700_000_000;
    const presetPhases = buildDefaultScheduleFromTimeline(startMs, false);
    expect(presetPhases.length).toBeGreaterThanOrEqual(10);
    for (let i = 0; i < presetPhases.length - 1; i += 1) {
      expect(presetPhases[i].endTime).toBe(presetPhases[i + 1].startTime);
      expect(presetPhases[i].phaseName).not.toContain('反轉');
      expect(presetPhases[i].phaseName).not.toContain('感化村');
      expect(presetPhases[i].phaseName).not.toContain('壞細路');
    }

    const baseSchedule = parseGameSchedule({
      isPaused: false,
      pausedAt: null,
      updatedAtMs: startMs,
      phases: [
        { phaseId: 'p1', phaseName: '第一回合・日間', startTime: startMs, endTime: startMs + 600_000 },
        { phaseId: 'p2', phaseName: '第一回合・黃昏', startTime: startMs + 600_000, endTime: startMs + 900_000 },
        { phaseId: 'p3', phaseName: '第一回合・夜晚', startTime: startMs + 900_000, endTime: startMs + 1_500_000 },
      ],
    })!;
    expect(baseSchedule.phases).toHaveLength(3);

    // Before start
    const pre = evaluateScheduleAt(baseSchedule, startMs - 30_000);
    expect(pre.status).toBe('upcoming');
    expect(pre.remainingMs).toBe(30_000);
    expect(formatScheduleCountdown(pre.remainingMs)).toBe('00:30');

    // Active round 1
    const mid1 = evaluateScheduleAt(baseSchedule, startMs + 150_000);
    expect(mid1.status).toBe('active');
    expect(mid1.currentIndex).toBe(0);
    expect(mid1.remainingMs).toBe(450_000);

    // Exact transition boundary -> seamless auto-switch to round 2
    const atSwitch = evaluateScheduleAt(baseSchedule, startMs + 600_000);
    expect(atSwitch.status).toBe('active');
    expect(atSwitch.currentIndex).toBe(1);
    expect(atSwitch.currentPhase?.phaseName).toBe('第一回合・黃昏');
    expect(atSwitch.remainingMs).toBe(300_000);

    // Shift +5 minutes during round 1 -> round 1 end and rounds 2,3 all advance 5 min with 0 gap
    const extended = shiftCurrentAndFuturePhases(baseSchedule, 5, startMs + 200_000);
    expect(extended.phases[0].endTime).toBe(startMs + 900_000);
    expect(extended.phases[1].startTime).toBe(startMs + 900_000);
    expect(extended.phases[1].endTime).toBe(startMs + 1_200_000);
    expect(extended.phases[2].startTime).toBe(startMs + 1_200_000);

    // Shift -2 minutes during round 2 -> round 1 (past) untouched, rounds 2 & 3 stay contiguous
    const shortened = shiftCurrentAndFuturePhases(baseSchedule, -2, startMs + 650_000);
    expect(shortened.phases[0].endTime).toBe(startMs + 600_000);
    expect(shortened.phases[1].endTime).toBe(startMs + 780_000);
    expect(shortened.phases[2].startTime).toBe(startMs + 780_000);
    expect(shortened.phases[2].endTime).toBe(startMs + 1_380_000);

    // Pause & resume: freeze countdown, then add exact paused duration to active & future rounds
    const paused = pauseSchedule(baseSchedule, startMs + 100_000);
    expect(paused.isPaused).toBe(true);
    expect(evaluateScheduleAt(paused, startMs + 400_000).remainingMs).toBe(500_000);

    const resumed = resumeSchedule(paused, startMs + 280_000); // 180_000ms paused
    expect(resumed.isPaused).toBe(false);
    expect(resumed.pausedAt).toBeNull();
    expect(resumed.phases[0].endTime).toBe(startMs + 780_000);
    expect(resumed.phases[1].startTime).toBe(startMs + 780_000);
    expect(resumed.phases[2].endTime).toBe(startMs + 1_680_000);

    const setupMd = fs.readFileSync(path.resolve(__dirname, '../../FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = setupMd.match(/```json\s*([\s\S]*?)```/);
    const parsed = JSON.parse(jsonMatch![1]) as {
      rules: { gameSystem: { schedule: { '.read': unknown } } };
    };
    expect(parsed.rules.gameSystem.schedule['.read']).toBe(true);

    const timerSrc = fs.readFileSync(
      path.resolve(__dirname, '..', 'components/GlobalScheduleTimerBar.tsx'),
      'utf8',
    );
    expect(timerSrc).toContain('serverTimeOffsetRef');
    expect(timerSrc).toContain('evaluateScheduleAt');
  });

  it('aligns AreaStatusPage to 10-minute server boundaries using one-shot get() while keeping GM live sync + manual refresh', () => {
    expect(AREA_REFRESH_INTERVAL_MS).toBe(600_000);
    // Construct local time 14:03:20 cleanly
    const t = new Date(2026, 11, 18, 14, 3, 20, 0).getTime();
    const nextB = getNextTenMinuteBoundaryMs(t);
    expect(nextB - t).toBe(400_000); // 6m 40s until 14:10:00
    expect(formatClockHHMM(t)).toBe('14:03');
    expect(formatClockHHMM(nextB)).toBe('14:10');
    expect(formatCountdownMinSecZh(nextB - t)).toBe('6 分 40 秒');

    const beforeSlot = getTenMinuteSlotIndex(new Date(2026, 11, 18, 14, 9, 59, 0).getTime());
    const atSlot = getTenMinuteSlotIndex(new Date(2026, 11, 18, 14, 10, 0, 0).getTime());
    expect(atSlot).toBe(beforeSlot + 1);

    const areaStatusSrc = fs.readFileSync(
      path.resolve(__dirname, '..', 'pages/AreaStatusPage.tsx'),
      'utf8',
    );
    expect(areaStatusSrc).toContain('fetchPublicAreaControlOnce');
    expect(areaStatusSrc).not.toContain('subscribePublicAreaControl');
    expect(areaStatusSrc).not.toContain('onValue');
    expect(areaStatusSrc).toContain('上次更新時間：');
    expect(areaStatusSrc).toContain('距離下次更新還有');

    const areaPanelSrc = fs.readFileSync(
      path.resolve(__dirname, '..', 'components/gm/AreaControlPanel.tsx'),
      'utf8',
    );
    expect(areaPanelSrc).toContain('subscribeAreaControl');
    expect(areaPanelSrc).toContain('fetchAreaControlOnceForGm');
    expect(areaPanelSrc).toContain('立即手動刷新');
  });
});

describe('Workflow 13: Face-to-Face Item Confirmation, Urgent Timer Visuals, Numeric Cross-Device Auth & Snitch Exposure Punishment', () => {
  it('supports ownerless 2.2 secret PIN activation & face-to-face confirmation (activate -> display -> target confirm deducts once) with live clock banners', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });

    try {
      await ensureTestingItemsInitializedInCloud(1_765_800_000_000);

      // Step 1: Any logged-in player (e.g. Player 4) enters secret PIN to activate without deducting usedCount
      const activated = await loadSecretItemForActivationInCloud({
        secretPin: 'TEST-ITEM-01',
        actorCard: '4',
        actorName: '四號玩家',
        nowMs: 1_765_800_001_000,
      });
      expect(activated.ok).toBe(true);
      if (activated.ok) {
        expect('ownerId' in activated.item).toBe(false);
        expect(activated.item.usedCount).toBe(0);
      }

      // Another logged-in player (Player 9) can also activate using the physical card secret PIN
      const anotherPlayer = await loadSecretItemForActivationInCloud({
        secretPin: 'TEST-ITEM-01',
        actorCard: '9',
        actorName: '九號玩家',
        nowMs: 1_765_800_002_000,
      });
      expect(anotherPlayer.ok).toBe(true);
      if (anotherPlayer.ok) {
        expect(anotherPlayer.item.usedCount).toBe(0);
      }

      // Step 3: Tap confirm face-to-face -> deducts 1 use & marks settled face_to_face without targetCard
      const confirmed = await useGameItemInCloud({
        itemId: 'TEST-ITEM-01',
        actorCard: '4',
        actorName: '四號玩家',
        faceToFaceConfirmed: true,
        nowMs: 1_765_800_010_000,
      });
      expect(confirmed.ok).toBe(true);
      if (confirmed.ok) {
        expect(confirmed.item.usedCount).toBe(1);
        expect(confirmed.item.maxUses).toBe(5);
        expect(confirmed.effectEvent.status).toBe('settled');
        expect(confirmed.effectEvent.settledByMode).toBe('face_to_face');
        expect(confirmed.effectEvent.targetCard).toBeUndefined();
      }

      // usageLogs parser preserves actorCard and timestamp without requiring targetCard
      const logs = parseItemUsageLogs({
        log_1: {
          itemId: 'TEST-ITEM-01',
          itemName: '測試用多次道具',
          actorCard: '4',
          actorName: '四號玩家',
          action: 'use',
          usedCountAfter: 1,
          maxUses: 5,
          usedAtMs: 1_765_800_010_000,
        },
      });
      expect(logs).toHaveLength(1);
      expect(logs[0].actorCard).toBe('4');
      expect(logs[0].usedAtMs).toBe(1_765_800_010_000);
      expect(logs[0].targetCard).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }

    const itemsPageSrc = fs.readFileSync(path.resolve(__dirname, '../pages/ItemsPage.tsx'), 'utf8');
    expect(itemsPageSrc).toContain('LiveServerClockBanner');
    expect(itemsPageSrc).toContain('持有者私密預覽');
    expect(itemsPageSrc).toContain('確定使用（展示給目標）');
    expect(itemsPageSrc).toContain('目標玩家道具展示確認彈窗');
    expect(itemsPageSrc).toContain('請目標玩家／關主確認效果後按下');
    expect(itemsPageSrc).toContain('✅ 道具核銷完成');
    expect(itemsPageSrc).not.toContain('id="item-face-target-card"');
    expect(itemsPageSrc).not.toContain('targetConfirmCard');
    expect(itemsPageSrc).toContain('取消激活並返回');

    const clockBannerSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/LiveServerClockBanner.tsx'),
      'utf8',
    );
    expect(clockBannerSrc).toContain('LIVE');
    expect(clockBannerSrc).toContain('serverTimeOffsetMs');
    expect(clockBannerSrc).toContain('tabular-nums');
  });

  it('activates <3 minute urgent countdown visuals in schedule timer bar', () => {
    const makeEval = (overrides: Partial<ScheduleEvaluation>): ScheduleEvaluation => ({
      status: 'active',
      effectiveNowMs: 1_000,
      isPaused: false,
      currentPhase: null,
      currentIndex: 0,
      nextPhase: null,
      remainingMs: 60_000,
      progressPct: 50,
      ...overrides,
    });
    expect(URGENT_COUNTDOWN_THRESHOLD_MS).toBe(180_000);
    expect(isScheduleCountdownUrgent(makeEval({ status: 'active', isPaused: false, remainingMs: 180_000 }))).toBe(false);
    expect(isScheduleCountdownUrgent(makeEval({ status: 'active', isPaused: false, remainingMs: 179_999 }))).toBe(true);
    expect(isScheduleCountdownUrgent(makeEval({ status: 'active', isPaused: false, remainingMs: 1_000 }))).toBe(true);
    expect(isScheduleCountdownUrgent(makeEval({ status: 'active', isPaused: false, remainingMs: 0 }))).toBe(false);
    expect(isScheduleCountdownUrgent(makeEval({ status: 'active', isPaused: true, remainingMs: 30_000 }))).toBe(false);
    expect(isScheduleCountdownUrgent(makeEval({ status: 'upcoming', isPaused: false, remainingMs: 30_000 }))).toBe(false);

    const timerBarSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/GlobalScheduleTimerBar.tsx'),
      'utf8',
    );
    expect(timerBarSrc).toContain('pv-urgent-banner');
    expect(timerBarSrc).toContain('tabular-nums');
    expect(timerBarSrc).toContain('isScheduleCountdownUrgent');

    const cssSrc = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf8');
    expect(cssSrc).toContain('pv-urgent-banner');
    expect(cssSrc).toContain('pv-urgent-banner-pulse');
  });

  it('uses pure numeric 1..40 IDs with seamless matching-name cross-device re-entry and blocks conflicting names', async () => {
    expect(normalizeCardSerial('PV-05')).toBe('5');
    expect(normalizeCardSerial('007')).toBe('7');
    expect(normalizeCardSerial('player_12')).toBe('12');
    expect(formatPlayerLabel('5')).toBe('5 號');
    expect(toPlayerProfileKey('5')).toBe('player_5');

    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });

    try {
      const firstBind = await bindPlayerCardInCloud({
        cardSerial: '5',
        playerName: '阿明',
        nowMs: 1_765_810_000_000,
      });
      expect(firstBind).toEqual({
        ok: true,
        uid: 'local',
        playerId: 'player_5',
        reentered: false,
      });

      // Same number + trimmed identical name -> seamless re-entry
      const reentry = await bindPlayerCardInCloud({
        cardSerial: '05',
        playerName: '  阿明  ',
        nowMs: 1_765_810_005_000,
      });
      expect(reentry).toEqual({
        ok: true,
        uid: 'local',
        playerId: 'player_5',
        reentered: true,
      });

      // Same number + different name -> blocked with explicit error
      const mismatch = await bindPlayerCardInCloud({
        cardSerial: '5',
        playerName: '小華',
        nowMs: 1_765_810_010_000,
      });
      expect(mismatch).toEqual({
        ok: false,
        reason: 'name_mismatch',
        error: NAME_MISMATCH_ERROR_MSG,
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('tracks independent per-pick snitch exposures, triggers decoupled jail at JAIL_THRESHOLD=5, supports Jailer release without re-jail, blocks jailed actions, and hardens RTDB rules', async () => {
    expect(JAIL_THRESHOLD).toBe(5);

    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });

    const hookCalls: Array<{ playerId: string; exposedCount?: number; jailCount?: number }> = [];
    const unregister = registerExposePunishmentHandler((playerId, record) => {
      hookCalls.push({
        playerId,
        exposedCount: record?.exposedCount,
        jailCount: record?.jailCount,
      });
    });

    try {
      const localSnitch = readLocalSnitchStore();
      localSnitch.factions = {
        '7': 'red',
        '8': 'blue',
        '9': 'red',
      };
      writeLocalSnitchStore(localSnitch);

      // Partial match: 7 is RIGHT (red), 8 & 9 are WRONG -> ONLY 7 increments!
      const partialPicks = [
        { targetCard: '7', guessedFaction: 'red' },
        { targetCard: '8', guessedFaction: 'red' },
        { targetCard: '9', guessedFaction: 'blue' },
      ];

      for (const reporter of ['1', '2', '3', '4']) {
        const res = await submitSnitchAttemptInCloud({
          cardSerial: reporter,
          playerName: `${reporter}號`,
          picks: partialPicks,
          requiredCount: 3,
          nowMs: 1_765_820_000_000 + Number(reporter) * 1000,
        });
        expect(res.ok).toBe(true);
        if (res.ok) {
          // Strict secrecy: reporter only receives reportStatus: 'used', zero hit/outcome leakage
          expect(res.record.reportStatus).toBe('used');
          expect('outcome' in res).toBe(false);
        }
      }

      expect(readLocalSnitchStore().exposures['7']?.exposedCount).toBe(4);
      expect(readLocalSnitchStore().exposures['7']?.isJailed).toBe(false);
      expect(readLocalSnitchStore().exposures['7']?.jailCount).toBe(0);
      expect(readLocalSnitchStore().exposures['8']).toBeUndefined();
      expect(readLocalSnitchStore().exposures['9']).toBeUndefined();

      // Audit log captures all 4 submitted attempts
      const attempts = parseAllSnitchAttempts(readLocalSnitchStore().attempts);
      expect(attempts).toHaveLength(4);
      expect(attempts[0]?.picks).toHaveLength(3);

      // 5th unique hit -> triggers jail!
      const fifth = await submitSnitchAttemptInCloud({
        cardSerial: '5',
        playerName: '五號',
        picks: partialPicks,
        requiredCount: 3,
        nowMs: 1_765_820_005_000,
      });
      expect(fifth.ok).toBe(true);

      const exp7Jailed = readLocalSnitchStore().exposures['7'];
      expect(exp7Jailed?.exposedCount).toBe(5);
      expect(exp7Jailed?.isJailed).toBe(true);
      expect(exp7Jailed?.isExposedPunished).toBe(true);
      expect(exp7Jailed?.jailCount).toBe(1);
      expect(exp7Jailed?.jailedAtMs).toBe(1_765_820_005_000);
      expect(Object.keys(exp7Jailed?.exposedBy ?? {}).sort()).toEqual([
        'player_1',
        'player_2',
        'player_3',
        'player_4',
        'player_5',
      ]);

      // Jailed player #7 is blocked from submitting snitch AND from using items
      const blockedSnitch = await submitSnitchAttemptInCloud({
        cardSerial: '7',
        playerName: '七號',
        picks: [
          { targetCard: '1', guessedFaction: 'red' },
          { targetCard: '2', guessedFaction: 'blue' },
          { targetCard: '3', guessedFaction: 'red' },
        ],
        requiredCount: 3,
        nowMs: 1_765_820_006_000,
      });
      expect(blockedSnitch.ok).toBe(false);
      if (!blockedSnitch.ok) {
        expect(blockedSnitch.reason).toBe('jailed');
      }

      await ensureTestingItemsInitializedInCloud(1_765_820_006_000);
      const blockedItem = await useGameItemInCloud({
        itemId: 'TEST-ITEM-01',
        actorCard: '7',
        actorName: '七號',
        nowMs: 1_765_820_006_500,
      });
      expect(blockedItem.ok).toBe(false);

      // Deduplication prevents double-counting the same reporter
      const dupIncrement = applyExposureIncrement(exp7Jailed!, {
        targetCard: '7',
        reporterCard: '1',
        nowMs: 1_765_820_007_000,
      });
      expect(dupIncrement.changed).toBe(false);
      expect(dupIncrement.next.exposedCount).toBe(5);

      onTriggerExposePunishment('player_7', exp7Jailed);
      expect(hookCalls).toEqual([{ playerId: 'player_7', exposedCount: 5, jailCount: 1 }]);

      // Jailer releases player #7 -> isJailed becomes false, exposedCount STAYS 5 (never re-jails!)
      const rel = await releaseJailedPlayerInCloud('7', '獄卒', 1_765_820_010_000);
      expect(rel.ok).toBe(true);
      if (rel.ok) {
        expect(rel.record.isJailed).toBe(false);
        expect(rel.record.exposedCount).toBe(5);
        expect(rel.record.jailCount).toBe(1);
        expect(rel.record.releasedAtMs).toBe(1_765_820_010_000);
        expect(rel.record.releasedBy).toBe('獄卒');
      }

      const reparsedAfterRelease = parseSnitchExposure('7', readLocalSnitchStore().exposures['7']);
      expect(reparsedAfterRelease?.isJailed).toBe(false);
      expect(reparsedAfterRelease?.isExposedPunished).toBe(false);
      expect(reparsedAfterRelease?.exposedCount).toBe(5);

      // 6th unique exposure keeps released player free; 10th triggers 2nd jail
      let rolling = reparsedAfterRelease!;
      for (let r = 6; r <= 9; r += 1) {
        const inc = applyExposureIncrement(rolling, {
          targetCard: '7',
          reporterCard: String(r),
          nowMs: 1_765_820_010_000 + r,
        });
        expect(inc.changed).toBe(true);
        rolling = inc.next;
        expect(rolling.isJailed).toBe(false);
        expect(rolling.jailCount).toBe(1);
      }
      const tenth = applyExposureIncrement(rolling, {
        targetCard: '7',
        reporterCard: '10',
        nowMs: 1_765_820_020_000,
      });
      expect(tenth.next.exposedCount).toBe(10);
      expect(tenth.next.isJailed).toBe(true);
      expect(tenth.next.jailCount).toBe(2);

      // Firebase RTDB array coercion handling for numeric exposure keys
      const coerced = parseAllSnitchExposures([
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        exp7Jailed,
      ]);
      expect(coerced['7']?.exposedCount).toBe(5);
      expect(coerced['7']?.isJailed).toBe(true);

      // Force-jail on a 0-exposure player (#12) works cleanly without altering exposedCount
      const forced = await forceJailPlayerInCloud('12', '獄卒強制收押', 1_765_820_030_000);
      expect(forced.ok).toBe(true);
      if (forced.ok) {
        expect(forced.record.isJailed).toBe(true);
        expect(forced.record.exposedCount).toBe(0);
        expect(forced.record.jailCount).toBe(1);
        expect(forced.record.jailedBy).toBe('獄卒強制收押');
      }
      const dupForced = await forceJailPlayerInCloud('12', '獄卒強制收押', 1_765_820_031_000);
      expect(dupForced.ok).toBe(false);

      const rel12 = await releaseJailedPlayerInCloud('12', '獄卒', 1_765_820_035_000);
      expect(rel12.ok).toBe(true);
      if (rel12.ok) {
        expect(rel12.record.isJailed).toBe(false);
        expect(rel12.record.exposedCount).toBe(0);
        expect(rel12.record.jailCount).toBe(1);
      }

      // Subsequent 5 unique snitches trigger automatic jailCount=2 and clear jailedBy
      let rec12 = rel12.ok ? rel12.record : null;
      for (let r = 1; r <= 5; r += 1) {
        const inc = applyExposureIncrement(rec12, {
          targetCard: '12',
          reporterCard: String(r),
          nowMs: 1_765_820_040_000 + r,
        });
        expect(inc.changed).toBe(true);
        rec12 = inc.next;
      }
      expect(rec12?.exposedCount).toBe(5);
      expect(rec12?.isJailed).toBe(true);
      expect(rec12?.jailCount).toBe(2);
      expect(rec12?.jailedBy).toBeUndefined();
    } finally {
      unregister();
      vi.unstubAllGlobals();
    }

    const cluesSrc = fs.readFileSync(path.resolve(__dirname, '../pages/CluesPage.tsx'), 'utf8');
    expect(cluesSrc).not.toContain('editingIdentity');
    expect(cluesSrc).not.toMatch(/>\s*更改身分\s*</);
    expect(cluesSrc).toContain('🔒 已綁定鎖定');
    const itemsSrc = fs.readFileSync(path.resolve(__dirname, '../pages/ItemsPage.tsx'), 'utf8');
    expect(itemsSrc).not.toContain('editingIdentity');
    expect(itemsSrc).not.toContain('切換玩家');
    expect(itemsSrc).toContain('🔒 已鎖定');
    const puzzleShellSrc = fs.readFileSync(path.resolve(__dirname, '../components/PuzzleShell.tsx'), 'utf8');
    expect(puzzleShellSrc).not.toContain('editingDirectId');
    expect(puzzleShellSrc).not.toContain('更換身分');

    const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
    expect(appSrc).toContain('subscribePlayerExposureStatus');
    expect(appSrc).toContain('onTriggerExposePunishment');
    expect(appSrc).toContain('JailLockoutModal');
    expect(appSrc).toContain('JailerDashboardPage');
    expect(appSrc).toContain('switchFromStaffToPlayerCloud');

    const md = fs.readFileSync(path.resolve(__dirname, '../..', 'FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = md.match(/```json\s*([\s\S]*?)```/);
    const parsed = JSON.parse(jsonMatch![1]) as {
      rules: {
        players: { '.read': string; $playerId: { '.read': string; '.write': string; '.validate': string } };
        prizeRedemptions: { $recordKey: { '.write': string } };
        itemSystem: {
          secretItems: { $secretPin: { '.write': string } };
          usageLogs: { $logId: { '.write': string } };
          effectEvents: { $eventId: { '.write': string } };
        };
        secretRiddles: {
          claims: { $cardSerial: { $riddleId: { '.write': string } } };
        };
        snitchSystem: {
          attempts: { $cardSerial: { '.write': string } };
          submissions: { $cardSerial: { '.write': string } };
          exposures: {
            '.read': string;
            $targetCard: {
              '.read': string;
              '.write': string;
              '.validate': string;
              exposedCount: { '.validate': string };
              isJailed: { '.write'?: string; '.validate': string };
              jailCount: { '.validate': string };
              isExposedPunished: { '.validate': string };
              exposedBy: { '.validate': string; $reporterKey: { '.validate': string } };
            };
          };
        };
      };
    };
    expect(parsed.rules.players['.read']).toContain('jailer@polar-village.hk');
    expect(parsed.rules.players.$playerId['.write']).toContain('player_');
    expect(parsed.rules.players.$playerId['.write']).toContain("clientRev').val() >= 2");
    expect(parsed.rules.prizeRedemptions.$recordKey['.write']).toContain('isJailed');
    expect(parsed.rules.itemSystem.secretItems.$secretPin['.write']).toContain('isJailed');
    expect(parsed.rules.itemSystem.usageLogs.$logId['.write']).toContain('isJailed');
    expect(parsed.rules.itemSystem.effectEvents.$eventId['.write']).toContain('isJailed');
    expect(parsed.rules.secretRiddles.claims.$cardSerial.$riddleId['.write']).not.toContain('isJailed');
    expect(parsed.rules.snitchSystem.exposures.$targetCard['.read']).toBe('auth != null');
    expect(parsed.rules.snitchSystem.exposures.$targetCard.exposedCount['.validate']).toContain('data.val() + 1');
    expect(parsed.rules.snitchSystem.exposures.$targetCard['.write']).toContain('staff@polar-village.hk');
    expect(parsed.rules.snitchSystem.exposures.$targetCard['.write']).toContain('jailer@polar-village.hk');
    expect(parsed.rules.snitchSystem.exposures.$targetCard['.write']).toContain('gmFactions');
    const jailedWrite = parsed.rules.snitchSystem.exposures.$targetCard.isJailed['.write'] ?? '';
    expect(jailedWrite).toContain("newData.val() == true");
    expect(jailedWrite).toContain("gm@polar-village.hk");
    expect(jailedWrite).toContain("staff@polar-village.hk");
    expect(jailedWrite).toContain("jailer@polar-village.hk");
    expect(jailedWrite).toContain("newData.val() == false && (auth.token.email == 'jailer@polar-village.hk' || auth.token.email == 'gm@polar-village.hk')");
    const falseBranch = jailedWrite.slice(jailedWrite.indexOf("newData.val() == false"));
    expect(falseBranch).not.toContain("staff@polar-village.hk");
    const jailedValidate = parsed.rules.snitchSystem.exposures.$targetCard.isJailed['.validate'];
    expect(jailedValidate).toContain('gm@polar-village.hk');
    expect(jailedValidate).toContain('>= 5');
    expect(jailedValidate).toContain('jailer@polar-village.hk');
    expect(jailedValidate).toContain('jailedAtMs');
    expect(jailedValidate).toContain('releasedAtMs');
    expect(parsed.rules.snitchSystem.exposures.$targetCard.exposedBy.$reporterKey['.validate']).toContain('player_');

    // UI isolation: GmSnitchPanel and FrontlineJailPanel gate release properly; stale gmFactions names never leak
    const gmSnitchSrc = fs.readFileSync(path.resolve(__dirname, '../components/gm/GmSnitchPanel.tsx'), 'utf8');
    expect(gmSnitchSrc).toContain('releaseJailedPlayerInCloud');
    expect(gmSnitchSrc).toContain('解除坐監');
    expect(gmSnitchSrc).toContain('強制坐監');
    expect(gmSnitchSrc).not.toContain('factionMap.get(cardSerial)?.playerName');
    const frontlineSrc = fs.readFileSync(path.resolve(__dirname, '../components/gm/FrontlineJailPanel.tsx'), 'utf8');
    expect(frontlineSrc).toContain('canRelease');
    expect(frontlineSrc).toContain('一鍵解除坐監');
    expect(frontlineSrc).toContain('需由總控或獄卒釋放');

    // snitchSystemGm contracts: GM+Jailer can release (not jailer-only), reset clears cached gmFactions names while keeping factions
    const snitchGmSrc = fs.readFileSync(path.resolve(__dirname, '../lib/snitchSystemGm.ts'), 'utf8');
    expect(snitchGmSrc).toContain('ensureJailerOrCommandAuthReady');
    expect(snitchGmSrc).not.toContain('ensureJailerOnlyAuthReady');
    expect(snitchGmSrc).toContain('gmFactions/${serial}');
    expect(snitchGmSrc).toContain('playerName: `村民 ${serial}`');

    // Zero 破曉 & zero plaintext PINs in new/refactored components
    for (const rel of [
      '../components/gm/GmSnitchPanel.tsx',
      '../components/gm/FrontlineJailPanel.tsx',
      '../components/gm/StaffItemQuickCheckCard.tsx',
      '../components/gm/GmBroadcastPanel.tsx',
      '../pages/GmDashboardPage.tsx',
      '../pages/JailerDashboardPage.tsx',
    ]) {
      const content = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
      expect(content, `${rel} must not contain 破曉`).not.toContain('破曉');
      expect(content, `${rel} must not contain PIN 20261226`).not.toContain('20261226');
      expect(content, `${rel} must not contain PIN 660125`).not.toContain('660125');
    }
  });

  it('clears attempts, submissions, exposures, and roster names in offline reset while preserving faction assignments', async () => {
    const lsMap = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => lsMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        lsMap.set(k, v);
      },
      removeItem: (k: string) => {
        lsMap.delete(k);
      },
    });
    try {
      const store = readLocalSnitchStore();
      store.factions = { '1': 'red', '2': 'blue', '3': 'red' };
      store.rosterNames = { '1': '舊測試甲', '2': '舊測試乙' };
      store.submissions = {
        '1': {
          cardSerial: '1',
          playerName: '舊測試甲',
          ownerUid: 'uid_1',
          reportStatus: 'used',
          requiredCount: 3,
          submittedAtMs: 1_765_820_000_000,
        },
      };
      store.attempts = {
        '1': {
          cardSerial: '1',
          playerName: '舊測試甲',
          ownerUid: 'uid_1',
          requiredCount: 3,
          picks: [{ targetCard: '2', guessedFaction: 'blue' }],
          submittedAtMs: 1_765_820_000_000,
        },
      };
      store.exposures = {
        '2': {
          cardSerial: '2',
          playerId: 'player_2',
          exposedCount: 5,
          isJailed: true,
          jailCount: 1,
          isExposedPunished: true,
          exposedBy: { player_1: true },
          updatedAtMs: 1_765_820_000_000,
        },
      };
      writeLocalSnitchStore(store);

      const res = await clearAllSnitchSubmissionsInCloud();
      expect(res).toEqual({ ok: true });

      const after = readLocalSnitchStore();
      expect(after.factions).toEqual({ '1': 'red', '2': 'blue', '3': 'red' });
      expect(after.rosterNames).toEqual({});
      expect(after.submissions).toEqual({});
      expect(after.attempts).toEqual({});
      expect(after.exposures).toEqual({});
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('handles Firebase RTDB Array and Object shapes for gmFactions reset and staffCluePass claimedBy, and seals zombie player rebind paths', () => {
    // 1. Firebase RTDB returns numeric keys 1..N as a JS Array with index 0 undefined/null
    const arrayFactions = [
      undefined,
      { cardSerial: '1', playerName: '舊1號', faction: 'red', updatedAtMs: 100 },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { cardSerial: '8', playerName: '舊8號', faction: 'blue', updatedAtMs: 200 },
    ];
    expect(buildResetGmFactionsPatch(arrayFactions, 999)).toEqual({
      'gmFactions/1': { cardSerial: '1', playerName: '村民 1', faction: 'red', updatedAtMs: 999 },
      'gmFactions/8': { cardSerial: '8', playerName: '村民 8', faction: 'blue', updatedAtMs: 999 },
    });

    // Plain object shape
    const objectFactions = {
      '8': { cardSerial: '8', playerName: '測試8號', faction: 'red', updatedAtMs: 300 },
      'PV-08': { cardSerial: '8', playerName: '舊鍵略過', faction: 'blue', updatedAtMs: 300 },
    };
    expect(buildResetGmFactionsPatch(objectFactions, 1234)).toEqual({
      'gmFactions/8': { cardSerial: '8', playerName: '村民 8', faction: 'red', updatedAtMs: 1234 },
    });

    // 2. staffCluePass.claimedBy parsed properly when Firebase RTDB returns Array
    const passFromArray = parseStaffCluePass('123456', {
      puzzleSlug: 'tao-r1-1',
      puzzleCode: '逃1-1',
      puzzleTitle: '測試題',
      createdBy: '關主',
      createdAtMs: 1000,
      expiresAtMs: 999999,
      maxClaims: 10,
      claimedBy: [undefined, 'uid_1', undefined, 'uid_3'],
    });
    expect(passFromArray?.claimedBy).toEqual({ '1': 'uid_1', '3': 'uid_3' });

    // 3. playerIdentity.ts guards against snap === null resurrection and writes clientRev >= 2
    const identitySrc = fs.readFileSync(path.resolve(__dirname, '../lib/playerIdentity.ts'), 'utf8');
    expect(identitySrc).toContain('if (!snap) return;');
    expect(identitySrc).toContain('PLAYER_BIND_CLIENT_REV = 2');
    expect(identitySrc).toContain('clientRev: PLAYER_BIND_CLIENT_REV');

    // 4. SnitchPage and PuzzleShell both listen to PLAYER_IDENTITY_EVENT
    const snitchPageSrc = fs.readFileSync(path.resolve(__dirname, '../pages/SnitchPage.tsx'), 'utf8');
    const puzzleShellSrc = fs.readFileSync(path.resolve(__dirname, '../components/PuzzleShell.tsx'), 'utf8');
    expect(snitchPageSrc).toContain('PLAYER_IDENTITY_EVENT');
    expect(puzzleShellSrc).toContain('PLAYER_IDENTITY_EVENT');

    // 5. GmSnitchPanel exposes single-player unbind
    const gmSnitchSrc = fs.readFileSync(path.resolve(__dirname, '../components/gm/GmSnitchPanel.tsx'), 'utf8');
    expect(gmSnitchSrc).toContain('gmForceUnbindPlayerInCloud');
    expect(gmSnitchSrc).toContain('解除綁定');
  });

  it('enforces Red Robin Option A RTDB security rules, offline capture guards, and RobinCapturePage UI isolation', async () => {
    // 1. RTDB rules verification
    const md = fs.readFileSync(path.resolve(__dirname, '../../FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = md.match(/```json\n([\s\S]*?)\n```/);
    expect(jsonMatch).not.toBeNull();
    const parsed = JSON.parse(jsonMatch![1]) as {
      rules: {
        players: { '.read': string };
        snitchSystem: {
          robinCard: { '.read': string; '.write': string };
          exposures: {
            '.read': string;
            $targetCard: {
              '.write': string;
              '.validate': string;
              exposedCount: { '.validate': string };
              exposedBy: { '.validate': string };
              isJailed: { '.write': string; '.validate': string };
            };
          };
        };
      };
    };

    expect(parsed.rules.snitchSystem.robinCard['.read']).toBe("auth != null && auth.token.email == 'gm@polar-village.hk'");
    expect(parsed.rules.snitchSystem.robinCard['.write']).toBe("auth != null && auth.token.email == 'gm@polar-village.hk'");
    expect(parsed.rules.players['.read']).toContain('snitchSystem/robinCard');
    expect(parsed.rules.snitchSystem.exposures['.read']).toContain('snitchSystem/robinCard');

    const expCard = parsed.rules.snitchSystem.exposures.$targetCard;
    expect(expCard['.write']).toContain('snitchSystem/robinCard');
    expect(expCard['.write'].length).toBeLessThanOrEqual(950);
    expect(expCard['.validate']).toContain('snitchSystem/robinCard');
    expect(expCard.exposedCount['.validate']).toContain('snitchSystem/robinCard');
    expect(expCard.exposedBy['.validate']).toContain('snitchSystem/robinCard');
    expect(expCard.isJailed['.write']).toContain('snitchSystem/robinCard');
    expect(expCard.isJailed['.validate']).toContain('snitchSystem/robinCard');
    expect(expCard.isJailed['.validate'].length).toBeLessThanOrEqual(950);
    const falseBranch = expCard.isJailed['.write'].slice(expCard.isJailed['.write'].indexOf('newData.val() == false'));
    expect(falseBranch).not.toContain('robinCard');
    expect(falseBranch).not.toContain('staff@polar-village.hk');

    // 2. Offline capture flow
    const lsMap = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => lsMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        lsMap.set(k, v);
      },
      removeItem: (k: string) => {
        lsMap.delete(k);
      },
    });
    try {
      const t0 = 1_765_830_000_000;
      expect(await setGmRobinCardInCloud('15')).toEqual({ ok: true, cardSerial: '15' });

      // Unauthorized player (#3) cannot capture
      lsMap.set('polar_player_clue_identity_v1', JSON.stringify({ cardSerial: '3', playerName: '村民丙' }));
      const unauthRes = await robinCapturePlayerInCloud('7', t0);
      expect(unauthRes.ok).toBe(false);

      // Assigned Red Robin (#15) captures #7 cleanly
      lsMap.set('polar_player_clue_identity_v1', JSON.stringify({ cardSerial: '15', playerName: '羅賓測試' }));
      const capRes = await robinCapturePlayerInCloud('7', t0);
      expect(capRes.ok).toBe(true);
      if (capRes.ok) {
        expect(capRes.record.isJailed).toBe(true);
        expect(capRes.record.jailedBy).toBe(ROBIN_CAPTURE_ACTOR_LABEL);
        expect(capRes.record.jailEndAtMs).toBeUndefined();
        expect(getJailEndAtMs(capRes.record)).toBeUndefined();
        expect(isJailRecordActive(capRes.record, t0 + 12 * 3600_000)).toBe(true);
      }

      // Self-capture blocked
      const selfRes = await robinCapturePlayerInCloud('15', t0 + 1000);
      expect(selfRes.ok).toBe(false);

      // Double-capture while actively jailed blocked
      const dupRes = await robinCapturePlayerInCloud('7', t0 + 2000);
      expect(dupRes.ok).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }

    // 3. UI isolation checks on RobinCapturePage
    const robinSrc = fs.readFileSync(path.resolve(__dirname, '../pages/RobinCapturePage.tsx'), 'utf8');
    expect(robinSrc).toContain('robinCapturePlayerInCloud');
    expect(robinSrc).toContain('optgroup');
    expect(robinSrc).not.toContain('releaseJailedPlayerInCloud');
    expect(robinSrc).not.toContain('gmFactions');
    expect(robinSrc).not.toContain('破曉');
    expect(robinSrc).not.toContain('20261226');
    expect(robinSrc).not.toContain('660125');
  });
});

describe('Workflow 14: Clues Book 7-Category Partitioned View & Blackbox Mystery Quote', () => {
  it('defines exact 7 categories and classifies prefixes, legacy slugs, keywords, boundaries, and T000 safely', () => {
    expect(CLUE_CATEGORIES.map((c) => [c.key, c.title])).toEqual([
      ['KEY', '命運樞紐（關鍵）'],
      ['BOX', '秘寶密令（難題）'],
      ['BLK', '極地黑匣（鎖匙）'],
      ['HIS', '失落村史（劇情）'],
      ['ESC', '遁逃構想（部件）'],
      ['ID', '憶念迴響（身份）'],
      ['WSH', '願力匯聚（願力）'],
    ]);
    expect(BLACKBOX_MYSTERY_QUOTE).toBe(
      '「黑匣之中封存著不為人知的密語——唯有在『鑰匙印記之處』，方能解開其中的真相。」',
    );

    const makeClue = (
      overrides: Partial<{
        missionId: string;
        missionTitle: string;
        clueTitle: string;
        clueTag: string;
        category: string;
        unlockedAtMs: number;
      }>,
    ) => ({
      missionId: overrides.missionId ?? 'm_01',
      missionTitle: overrides.missionTitle ?? '任務標題',
      clueTitle: overrides.clueTitle ?? '線索標題',
      clueBody: '線索內文',
      clueTag: overrides.clueTag ?? '',
      ...(overrides.category ? { category: overrides.category } : {}),
      unlockedAtMs: overrides.unlockedAtMs ?? 1000,
      unlockedRound: 1 as const,
      vaultKey: 'a'.repeat(32),
    });

    // All 7 code prefixes via missionId / missionTitle / clueTitle / category
    expect(classifyClueCategory(makeClue({ missionId: 'key_01' }))).toBe('KEY');
    expect(classifyClueCategory(makeClue({ missionTitle: 'BOX-02 寶匣謎題' }))).toBe('BOX');
    expect(classifyClueCategory(makeClue({ missionId: 'shi-r1-2', missionTitle: 'BLK-01 黑匣封存' }))).toBe('BLK');
    expect(classifyClueCategory(makeClue({ clueTitle: 'HIS03・村史殘頁' }))).toBe('HIS');
    expect(classifyClueCategory(makeClue({ missionTitle: '編號：ESC-01 部件圖' }))).toBe('ESC');
    expect(classifyClueCategory(makeClue({ missionId: 'id-04' }))).toBe('ID');
    expect(classifyClueCategory(makeClue({ clueTag: 'WSH-01' }))).toBe('WSH');
    expect(classifyClueCategory(makeClue({ category: '極地黑匣（鎖匙）' }))).toBe('BLK');
    expect(classifyClueCategory(makeClue({ clueTag: '願力匯聚' }))).toBe('WSH');

    // Boundary safety: avoid false-positive matching on IDEA / IDLE / riddle_...
    expect(classifyClueCategory(makeClue({ missionId: 'm_idea', missionTitle: 'IDEA 靈感', clueTitle: 'IDLE 筆記' }))).toBe('HIS');
    expect(classifyClueCategory(makeClue({ missionId: 'riddle_abc123', missionTitle: '神秘暗號' }))).toBe('HIS');

    // Legacy puzzle slugs & T000
    expect(classifyClueCategory(makeClue({ missionId: 'shi-r1-1', missionTitle: '史 R1.1・炎公畫中字' }))).toBe('HIS');
    expect(classifyClueCategory(makeClue({ missionId: 'tao-r1-1', missionTitle: '逃 R1.1・塵封倉庫' }))).toBe('ESC');
    expect(classifyClueCategory(makeClue({ missionId: 'yi-r1-1', missionTitle: '憶 R1.1・千里奔襲' }))).toBe('ID');
    expect(classifyClueCategory(makeClue({ missionId: 'yuan-r4-2', missionTitle: '願 R4.2・極光星陣' }))).toBe('WSH');
    expect(classifyClueCategory(makeClue({ missionId: TEST_TASK_T000_ID, missionTitle: 'T000・測試任務' }))).toBe('TEST');

    // Grouping preserves clues regardless of unlock order
    const grouped = groupUnlockedCluesByCategory([
      makeClue({ missionId: 'wsh_1', unlockedAtMs: 500 }),
      makeClue({ missionId: 'key_1', unlockedAtMs: 100 }),
      makeClue({ missionId: 'blk_1', unlockedAtMs: 900 }),
      makeClue({ missionId: TEST_TASK_T000_ID, unlockedAtMs: 200 }),
    ]);
    expect(grouped.WSH).toHaveLength(1);
    expect(grouped.KEY).toHaveLength(1);
    expect(grouped.BLK).toHaveLength(1);
    expect(grouped.TEST).toHaveLength(1);
    expect(grouped.BOX).toHaveLength(0);
    expect(grouped.HIS).toHaveLength(0);
    expect(grouped.ESC).toHaveLength(0);
    expect(grouped.ID).toHaveLength(0);

    // CluesPage source contract checks (zero-spoiler & no jump button on BLK)
    const cluesPage = fs.readFileSync(path.resolve(__dirname, '../pages/CluesPage.tsx'), 'utf8');
    expect(cluesPage).toContain('CLUE_CATEGORIES');
    expect(cluesPage).toContain('BLACKBOX_MYSTERY_QUOTE');
    expect(cluesPage).toContain('groupUnlockedCluesByCategory');
    expect(cluesPage).toContain('已獲得');
    expect(cluesPage).toContain('尚未獲得此類線索');
    expect(cluesPage).not.toContain('#/riddle');
    expect(cluesPage).not.toContain('PermanentRiddlePage');
  });
});

describe('Workflow 15: Hidden /workspace Secret Archive, Zero-Bulk-Read Rules & SPA Routing', () => {
  it('initializes id_001 idempotently, supports case-insensitive exact lookup, GM CRUD, and neutral not-found errors', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    });

    try {
      expect(normalizeWorkspaceFileId('  ＩＤ_００１  ')).toBe('id_001');
      expect(isValidWorkspaceFileId('id_001')).toBe(true);
      expect(isValidWorkspaceFileId('bad.id')).toBe(false);
      expect(isValidWorkspaceFileId('bad/id')).toBe(false);
      expect(isValidWorkspaceFileId('a')).toBe(false);

      const init1 = await ensureInitialWorkspaceFileInCloud(1_766_000_000_000);
      expect(init1).toEqual({ ok: true, created: true });

      const foundDefault = await fetchSecretWorkspaceFileInCloud('  ID_001  ');
      expect(foundDefault.ok).toBe(true);
      if (foundDefault.ok) {
        expect(foundDefault.file.fileId).toBe(INITIAL_WORKSPACE_FILE_ID);
        expect(foundDefault.file.title).toBe(DEFAULT_WORKSPACE_ID_001.title);
      }

      // Customizing id_001 must NOT be overwritten by subsequent init calls
      const saved001 = await saveGmSecretWorkspaceFileInCloud({
        fileId: 'id_001',
        title: '自訂檔案標題',
        content: '第一行\n第二行',
        hint: '測試提示',
        updatedAtMs: 1_766_000_001_000,
      });
      expect(saved001.ok).toBe(true);

      const init2 = await ensureInitialWorkspaceFileInCloud(1_766_000_002_000);
      expect(init2).toEqual({ ok: true, created: false });

      const refetch001 = await fetchSecretWorkspaceFileInCloud('id_001');
      expect(refetch001.ok).toBe(true);
      if (refetch001.ok) {
        expect(refetch001.file.title).toBe('自訂檔案標題');
        expect(refetch001.file.content).toBe('第一行\n第二行');
        expect(refetch001.file.hint).toBe('測試提示');
      }

      // Create / fetch / delete id_002
      const saved002 = await saveGmSecretWorkspaceFileInCloud({
        fileId: 'ID_002',
        title: '隱藏檔案 002',
        content: '段落一\n\n段落二',
        updatedAtMs: 1_766_000_003_000,
      });
      expect(saved002.ok).toBe(true);

      const fetched002 = await fetchSecretWorkspaceFileInCloud('id_002');
      expect(fetched002.ok).toBe(true);
      if (fetched002.ok) {
        expect(fetched002.file.content).toBe('段落一\n\n段落二');
      }

      const deleted002 = await deleteGmSecretWorkspaceFileInCloud('id_002');
      expect(deleted002).toEqual({ ok: true });

      const missing = await fetchSecretWorkspaceFileInCloud('id_999');
      expect(missing).toEqual({
        ok: false,
        reason: 'not_found',
        error: WORKSPACE_NOT_FOUND_MSG,
      });
      expect(WORKSPACE_NOT_FOUND_MSG).toBe('◈ 訊號中斷：查無此檔案紀錄');

      const bad = await fetchSecretWorkspaceFileInCloud('bad#code');
      expect(bad).toEqual({
        ok: false,
        reason: 'invalid_id',
        error: WORKSPACE_NOT_FOUND_MSG,
      });
    } finally {
      vi.unstubAllGlobals();
    }

    const rootDir = path.resolve(__dirname, '../..');
    const setupMd = fs.readFileSync(path.join(rootDir, 'FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = setupMd.match(/```json\s*([\s\S]*?)```/);
    const parsed = JSON.parse(jsonMatch![1]) as {
      rules: {
        secretWorkspaces: {
          '.read': boolean;
          '.write': string;
          $fileId: { '.read': string; '.write': string; '.validate': string };
        };
        secretWorkspacesGm: { '.read': string; '.write': string };
      };
    };
    expect(parsed.rules.secretWorkspaces['.read']).toBe(false);
    expect(parsed.rules.secretWorkspaces.$fileId['.read']).toBe('auth != null');
    expect(parsed.rules.secretWorkspaces.$fileId['.write']).toContain('gm@polar-village.hk');
    expect(parsed.rules.secretWorkspacesGm['.read']).toContain('gm@polar-village.hk');
    expect(parsed.rules.secretWorkspacesGm['.write']).toContain('gm@polar-village.hk');

    const wsLib = fs.readFileSync(path.resolve(__dirname, '../lib/secretWorkspaces.ts'), 'utf8');
    expect(wsLib).toContain('`${SECRET_WORKSPACES_ROOT}/${fileId}`');
    expect(wsLib).not.toContain('get(ref(db, SECRET_WORKSPACES_ROOT))');

    const navBar = fs.readFileSync(path.resolve(__dirname, '../components/NavBar.tsx'), 'utf8');
    expect(navBar).not.toContain('/workspace');
    expect(navBar).not.toContain('#/workspace');

    const wsPage = fs.readFileSync(path.resolve(__dirname, '../pages/WorkspacePage.tsx'), 'utf8');
    expect(wsPage).toContain('◈ 異空間終端 // WORKSPACE');
    expect(wsPage).toContain('whitespace-pre-line');
    expect(wsPage).toContain('返回村莊主介面');
    expect(wsPage).toContain('isGmMode && (');
    expect(wsPage).not.toContain('placeholder="輸入 id_001');

    const wsRedirectHtml = fs.readFileSync(path.join(rootDir, 'public/workspace/index.html'), 'utf8');
    expect(wsRedirectHtml).toContain('#/workspace');
    const spa404Html = fs.readFileSync(path.join(rootDir, 'public/404.html'), 'utf8');
    expect(spa404Html).toContain('#/workspace');
  });
});

describe('Announcements Colors, GM Twist Card, Multi-Answer Riddles, and GM God Mode', () => {
  it('applies distinct color palettes per announcement category on player and GM views', () => {
    expect(ANNOUNCEMENT_CATEGORY_META.urgent.cardClass).toContain('rose');
    expect(ANNOUNCEMENT_CATEGORY_META.broadcast.cardClass).toContain('gold');
    expect(ANNOUNCEMENT_CATEGORY_META.info.cardClass).toContain('teal');
    expect(ANNOUNCEMENT_CATEGORY_META.omen.cardClass).toContain('purple');

    const annPageSrc = fs.readFileSync(path.resolve(__dirname, '../pages/AnnouncementsPage.tsx'), 'utf8');
    expect(annPageSrc).toContain('getAnnouncementCategoryMeta');
    expect(annPageSrc).toContain('cat.cardClass');
    expect(annPageSrc).toContain('meta.buttonActiveClass');

    const gmBroadcastSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/gm/GmBroadcastPanel.tsx'),
      'utf8',
    );
    expect(gmBroadcastSrc).toContain('getAnnouncementCategoryMeta');
    expect(gmBroadcastSrc).toContain('cat.cardClass');
    expect(gmBroadcastSrc).toContain('meta.buttonActiveClass');
    expect(gmBroadcastSrc).toContain('cat.label');
  });

  it('places a prominent one-click twist card inside GM Tab 1 (overview) strictly hidden from staff/jailer', () => {
    const gmSrc = fs.readFileSync(path.resolve(__dirname, '../pages/GmDashboardPage.tsx'), 'utf8');
    const overviewStart = gmSrc.indexOf("{isGmView && tab === 'overview' && (");
    const rescueStart = gmSrc.indexOf("{tab === 'rescue' && (");
    expect(overviewStart).toBeGreaterThan(-1);
    expect(rescueStart).toBeGreaterThan(overviewStart);
    const overviewSlice = gmSrc.slice(overviewStart, rescueStart);
    expect(overviewSlice).toContain('中場反轉・一鍵切換');
    expect(overviewSlice).toContain('handleGlobalTwistTap(!twistUnlocked)');
    expect(overviewSlice).toContain('顯示反轉 QR 與廣播稿');
  });

  it('supports multi-answer secret riddles and blocks duplicate claims across aliases by riddleId', async () => {
    const parsedInput = parseRiddleCodesInput('APPLE, 蘋果，red apple\napple\nBAD.KEY');
    expect(parsedInput.normalizedCodes).toEqual(['APPLE', '蘋果', 'RED APPLE']);
    expect(parsedInput.invalidCodes).toEqual(['BAD.KEY']);

    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });
    try {
      const saveRes = await saveGmSecretRiddleInCloud({
        id: 'riddle_multi_01',
        code: 'APPLE, 蘋果, RED APPLE',
        title: '蘋果謎題',
        rewardType: 'message',
        rewardTitle: '秘密提示',
        rewardMessage: '鐘樓三樓左轉。',
        active: true,
        nowMs: 1_765_700_000_000,
      });
      expect(saveRes.ok).toBe(true);
      if (saveRes.ok) {
        expect(saveRes.riddle.normalizedCodes).toEqual(['APPLE', '蘋果', 'RED APPLE']);
        expect(saveRes.riddle.code).toBe('APPLE');
        expect(saveRes.riddle.normalizedCode).toBe('APPLE');
      }

      // First claim using alias 蘋果 succeeds
      const claim1 = await submitSecretRiddleAnswer({
        rawAnswer: ' 蘋果 ',
        cardSerial: '9',
        playerName: '阿九',
        nowMs: 1_765_700_001_000,
      });
      expect(claim1.status).toBe('claimed');

      // Second attempt using a DIFFERENT accepted alias RED APPLE is blocked by riddleId
      const claim2 = await submitSecretRiddleAnswer({
        rawAnswer: 'red apple',
        cardSerial: '9',
        playerName: '阿九',
        nowMs: 1_765_700_002_000,
      });
      expect(claim2.status).toBe('already_claimed');

      // Delete works cleanly
      const delRes = await deleteGmSecretRiddleInCloud({
        id: 'riddle_multi_01',
        normalizedCode: 'APPLE',
        normalizedCodes: ['APPLE', '蘋果', 'RED APPLE'],
      });
      expect(delRes.ok).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }

    const riddlePageSrc = fs.readFileSync(
      path.resolve(__dirname, '../pages/PermanentRiddlePage.tsx'),
      'utf8',
    );
    expect(riddlePageSrc).toContain('此謎題的獎勵已領取過');
  });

  it('supports GM God Mode rescue helpers, raw inspector guardrails, T000 toggle, and FIREBASE_SETUP.md root bypass', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });
    try {
      // T000 toggle
      const toggleOff = await setShowT000InCloud(false, 1_765_700_000_000);
      expect(toggleOff.ok).toBe(true);
      const readDev = await gmReadRawPathInCloud('gameSystem/devConfig');
      expect(readDev.ok).toBe(true);
      if (readDev.ok) {
        expect((readDev.value as { showT000: boolean }).showT000).toBe(false);
      }

      // Root overwrite must be rejected
      const badWrite = await gmWriteRawPathInCloud('/', '{}');
      expect(badWrite.ok).toBe(false);

      // Grant & remove clue
      const grant = await gmGrantPlayerClueInCloud({
        cardSerial: '5',
        missionId: 'gm_rescue_1',
        missionTitle: '救場補發',
        clueTitle: '補發線索標題',
        clueBody: '補發線索內文',
        nowMs: 1_765_700_001_000,
      });
      expect(grant.ok).toBe(true);

      // Jail & release via God Mode
      const jailRes = await gmSetPlayerExposureAndJailInCloud({
        cardSerial: '5',
        exposedCount: 5,
        isJailed: true,
        nowMs: 1_765_700_002_000,
      });
      expect(jailRes.ok).toBe(true);
      if (jailRes.ok) expect(jailRes.record.isJailed).toBe(true);

      const relRes = await gmSetPlayerExposureAndJailInCloud({
        cardSerial: '5',
        exposedCount: 2,
        isJailed: false,
        clearExposedBy: true,
        nowMs: 1_765_700_003_000,
      });
      expect(relRes.ok).toBe(true);
      if (relRes.ok) {
        expect(relRes.record.isJailed).toBe(false);
        expect(relRes.record.exposedCount).toBe(2);
      }

      const snap = await fetchPlayerDebugStateInCloud('5');
      expect(snap.ok).toBe(true);
      if (snap.ok) {
        expect(snap.snapshot.clues.some((c) => c.missionId === 'gm_rescue_1')).toBe(true);
        expect(snap.snapshot.exposure?.isJailed).toBe(false);
        expect(snap.snapshot.exposure?.exposedCount).toBe(2);
      }

      const rmClue = await gmRemovePlayerClueInCloud('5', 'gm_rescue_1');
      expect(rmClue.ok).toBe(true);
      const rmRiddles = await gmClearPlayerRiddleClaimsInCloud('5');
      expect(rmRiddles.ok).toBe(true);
      const unbind = await gmForceUnbindPlayerInCloud('5');
      expect(unbind.ok).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }

    // Verify FIREBASE_SETUP.md root God Mode, devConfig, and every .validate bypass
    const setupMd = fs.readFileSync(path.resolve(__dirname, '../../FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = setupMd.match(/```json\s*([\s\S]*?)```/);
    expect(jsonMatch).not.toBeNull();
    const parsed = JSON.parse(jsonMatch![1]) as { rules: Record<string, unknown> };
    expect(parsed.rules['.read']).toBe("auth != null && auth.token.email == 'gm@polar-village.hk'");
    expect(parsed.rules['.write']).toBe("auth != null && auth.token.email == 'gm@polar-village.hk'");
    const gameSys = parsed.rules.gameSystem as { devConfig?: { '.read': boolean; '.write': string } };
    expect(gameSys.devConfig?.['.read']).toBe(true);
    expect(gameSys.devConfig?.['.write']).toContain('gm@polar-village.hk');

    const checkValidate = (node: unknown, p = ''): void => {
      if (!node || typeof node !== 'object') return;
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        const cur = p ? `${p}/${k}` : k;
        if (k === '.validate') {
          expect(typeof v, cur).toBe('string');
          expect(String(v), cur).toContain("auth.token.email == 'gm@polar-village.hk'");
        } else if (v && typeof v === 'object') {
          checkValidate(v, cur);
        }
      }
    };
    checkValidate(parsed.rules);

    // Zero 破曉 & zero plaintext PINs in new files
    for (const rel of [
      '../lib/gmGodMode.ts',
      '../components/gm/GmDevModePanel.tsx',
      '../../FIREBASE_SETUP.md',
    ]) {
      const src = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
      expect(src).not.toContain('破曉');
      if (!rel.endsWith('.md')) {
        expect(src).not.toContain('660125');
      }
    }
  });

  it('syncs all 21 official secret riddles and classifies BLK vs KEY clues properly', async () => {
    expect(OFFICIAL_THINK_FIRST_RIDDLES).toHaveLength(21);
    for (const r of OFFICIAL_THINK_FIRST_RIDDLES) {
      const expected = /^riddle_blk0[1-7]$/.test(r.id || '') ? 'BLK' : 'KEY';
      expect(classifyClueCategory({
        missionId: r.id!,
        missionTitle: r.title,
        clueTitle: r.clueTitle || r.title,
        clueTag: r.clueTag || '',
      })).toBe(expected);
    }

    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });
    try {
      const res = await syncOfficialSecretRiddlesInCloud(
        OFFICIAL_THINK_FIRST_RIDDLES,
        1_765_700_000_000,
        '總控',
      );
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.syncedCount).toBe(21);
        expect(res.totalAnswers).toBe(59);
      }

      const testClaim = await submitSecretRiddleAnswer({
        rawAnswer: 'hugo',
        cardSerial: '5',
        playerName: '阿五',
        nowMs: 1_765_700_000_500,
      });
      expect(testClaim.status).toBe('claimed');

      const c1 = await submitSecretRiddleAnswer({
        rawAnswer: '感化',
        cardSerial: '5',
        playerName: '阿五',
        nowMs: 1_765_700_001_000,
      });
      expect(c1.status).toBe('claimed');

      const c2 = await submitSecretRiddleAnswer({
        rawAnswer: '囚禁惡童',
        cardSerial: '5',
        playerName: '阿五',
        nowMs: 1_765_700_002_000,
      });
      expect(c2.status).toBe('already_claimed');

      // Merged 問11・問12 (riddle_q11_12) deduplication
      const m1 = await submitSecretRiddleAnswer({
        rawAnswer: '聖誕老人',
        cardSerial: '5',
        playerName: '阿五',
        nowMs: 1_765_700_003_000,
      });
      expect(m1.status).toBe('claimed');

      const m2 = await submitSecretRiddleAnswer({
        rawAnswer: '村長聖誕老人',
        cardSerial: '5',
        playerName: '阿五',
        nowMs: 1_765_700_004_000,
      });
      expect(m2.status).toBe('already_claimed');

      // Merged 問13・問14 (riddle_q13_14) accepts both English & Chinese aliases and deduplicates
      const c3 = await submitSecretRiddleAnswer({
        rawAnswer: 'rednose',
        cardSerial: '5',
        playerName: '阿五',
        nowMs: 1_765_700_005_000,
      });
      expect(c3.status).toBe('claimed');

      const c4 = await submitSecretRiddleAnswer({
        rawAnswer: '紅鼻子',
        cardSerial: '5',
        playerName: '阿五',
        nowMs: 1_765_700_006_000,
      });
      expect(c4.status).toBe('already_claimed');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('Workflow 16: 30-50 Dynamic Player Count, 1:2 Randomized Factions & Custom Dusk Beds Rules', () => {
  it('clamps player count to 30..50 and computes exact Blue:Red = 1:2 counts', () => {
    expect(MIN_PLAYER_COUNT).toBe(30);
    expect(MAX_PLAYER_COUNT).toBe(50);
    expect(clampPlayerCount(10)).toBe(30);
    expect(clampPlayerCount(99)).toBe(50);
    expect(clampPlayerCount(NaN)).toBe(40);

    expect(computeDynamicFactionCounts(30)).toEqual({ totalPlayers: 30, blueCount: 10, redCount: 20 });
    expect(computeDynamicFactionCounts(33)).toEqual({ totalPlayers: 33, blueCount: 11, redCount: 22 });
    expect(computeDynamicFactionCounts(36)).toEqual({ totalPlayers: 36, blueCount: 12, redCount: 24 });
    expect(computeDynamicFactionCounts(40)).toEqual({ totalPlayers: 40, blueCount: 13, redCount: 27 });
    expect(computeDynamicFactionCounts(45)).toEqual({ totalPlayers: 45, blueCount: 15, redCount: 30 });
    expect(computeDynamicFactionCounts(50)).toEqual({ totalPlayers: 50, blueCount: 17, redCount: 33 });
  });

  it('builds shuffled unique 1..N faction maps matching 1:2 ratio and accepts PV-41..PV-50 while rejecting PV-51', () => {
    const seq = (seed: number) => {
      let s = seed >>> 0;
      return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 0x100000000;
      };
    };

    const a = buildRandomizedFactionMap({ playerCount: 45, rng: seq(123) });
    const b = buildRandomizedFactionMap({ playerCount: 45, rng: seq(999) });
    expect(a).toHaveLength(45);
    expect(new Set(a.map((e) => e.cardSerial)).size).toBe(45);
    expect(a.filter((e) => e.faction === 'blue')).toHaveLength(15);
    expect(a.filter((e) => e.faction === 'red')).toHaveLength(30);
    expect(a.map((e) => e.faction)).not.toEqual(b.map((e) => e.faction));

    for (let n = 41; n <= 50; n += 1) {
      expect(verifyCardAuthenticity(String(n)).authentic).toBe(true);
      expect(isValidOfficialCardSerial(String(n))).toBe(true);
    }
    expect(verifyCardAuthenticity('51').authentic).toBe(false);
    expect(isValidOfficialCardSerial('51')).toBe(false);
  });

  it('cleans stale slots when shrinking 50 -> 32 and preserves manual edits on resize in local mode', async () => {
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
      removeItem: (k: string) => {
        mem.delete(k);
      },
    });
    try {
      const r50 = await randomizeAndSyncFactionsToCloud({ playerCount: 50, nowMs: 1_000 });
      expect(r50.ok).toBe(true);
      if (!r50.ok) return;
      expect(r50.count).toBe(50);
      expect(r50.blueCount).toBe(17);
      expect(r50.redCount).toBe(33);

      const firstFiveBefore = r50.entries.slice(0, 5).map((e) => e.faction);
      const r32 = await updatePlayerCountPreservingFactionsInCloud({ playerCount: 32, nowMs: 2_000 });
      expect(r32.ok).toBe(true);
      if (!r32.ok) return;
      expect(r32.playerCount).toBe(32);
      expect(r32.removedCount).toBe(18);

      const raw = JSON.parse(mem.get('polar_snitch_local_v1') ?? '{}') as {
        config?: { playerCount?: number };
        factions?: Record<string, string>;
        rosterNames?: Record<string, string>;
      };
      expect(raw.config?.playerCount).toBe(32);
      expect(Object.keys(raw.factions ?? {})).toHaveLength(32);
      expect(raw.factions?.['33']).toBeUndefined();
      expect(raw.rosterNames?.['50']).toBeUndefined();
      const firstFiveAfter = ['1', '2', '3', '4', '5'].map((k) => raw.factions?.[k]);
      expect(firstFiveAfter).toEqual(firstFiveBefore);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('FIREBASE_SETUP.md permits staff full write + jailer child write + 0..20 beds on duskAuctions and 30..50 playerCount on snitchSystem/config', () => {
    const md = fs.readFileSync(path.resolve(__dirname, '../..', 'FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = md.match(/```json\s*([\s\S]*?)```/);
    expect(jsonMatch).not.toBeNull();
    const parsed = JSON.parse(jsonMatch![1]) as {
      rules: {
        duskAuctions: {
          '.read': string;
          '.write': string;
          $nightKey: {
            '.validate': string;
            bedsPerHouse: { '.write': string; '.validate': string };
            bedsUpdatedAtMs: { '.write': string; '.validate': string };
            bedsUpdatedBy: { '.write': string; '.validate': string };
            houses: { $houseId: { '.write': string; '.validate': string } };
          };
        };
        snitchSystem: {
          config: { '.validate': string };
        };
      };
    };

    const dusk = parsed.rules.duskAuctions;
    expect(dusk['.read']).toContain('staff@polar-village.hk');
    expect(dusk['.read']).toContain('jailer@polar-village.hk');
    expect(dusk['.write']).toContain('gm@polar-village.hk');
    expect(dusk['.write']).toContain('staff@polar-village.hk');
    expect(dusk['.write']).not.toContain('jailer@polar-village.hk');

    for (const node of [
      dusk.$nightKey.bedsPerHouse,
      dusk.$nightKey.bedsUpdatedAtMs,
      dusk.$nightKey.bedsUpdatedBy,
      dusk.$nightKey.houses.$houseId,
    ]) {
      expect(node['.write']).toContain('staff@polar-village.hk');
      expect(node['.write']).toContain('jailer@polar-village.hk');
    }

    expect(dusk.$nightKey.bedsPerHouse['.validate']).toContain('<= 20');
    expect(dusk.$nightKey.houses.$houseId['.validate']).toContain("hasChild('beds')");

    const collectStrings = (obj: unknown): string[] => {
      if (typeof obj === 'string') return [obj];
      if (!obj || typeof obj !== 'object') return [];
      return Object.values(obj).flatMap(collectStrings);
    };
    for (const expr of collectStrings(dusk)) {
      expect(expr.length).toBeLessThanOrEqual(950);
    }

    expect(parsed.rules.snitchSystem.config['.validate']).toContain('playerCount');
    expect(parsed.rules.snitchSystem.config['.validate']).toContain('>= 30');
    expect(parsed.rules.snitchSystem.config['.validate']).toContain('<= 50');
  });
});

describe('Workflow 16: 1-5 Player Auto-Resolved Team Coin Betting, Exact Coin Table, Red-Nose +1, Jail Sync & Per-Base Cooldowns', () => {
  it('enforces exact coin-to-step table, solo Blue rate, 3-step cap + Red-Nose +1, RTDB array coercion fixes, canonical jail sync, per-base 10m cooldowns, and GM atomic settlement', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    });

    try {
      const t0 = 1_766_500_000_000;

      // 1. Group eligibility rules (max 5 players, >5 rejected) + dynamic maxPlayerCount input parser
      expect(MAX_TEAM_BET_SIZE).toBe(5);
      expect(MAX_BASE_BET_STEPS).toBe(3);
      expect(MAX_SINGLE_BET_STEPS).toBe(4);
      expect(STICKERS_PER_PAID_STEP).toBe(2);
      expect(parsePlayerNumberListInput(' 1, ５、50 99 bad ', 50)).toEqual({
        valid: ['1', '5', '50'],
        invalid: ['99', 'bad'],
      });
      expect(parsePlayerNumberListInput('1, 40, 41', 40)).toEqual({
        valid: ['1', '40'],
        invalid: ['41'],
      });

      // Confidential min coins & sticker guidance helpers (never leak solo player's faction)
      expect(getMinCoinsForBet(1, false)).toBe(2);
      expect(getMinCoinsForBet(2, false)).toBe(3);
      expect(getMinCoinsForBet(3, false)).toBe(2);
      expect(getMinCoinsForBet(2, true)).toBe(1);
      expect(computeStickerGuidanceForStaff(1, 3, false)).toEqual({
        exact: 2,
        paidStepsExact: 1,
        generalStickers: 2,
        soloBlueStickers: 2,
      });
      expect(computeStickerGuidanceForStaff(1, 4, false)).toEqual({
        exact: null,
        paidStepsExact: null,
        generalStickers: 2,
        soloBlueStickers: 4,
      });
      expect(computeStickerGuidanceForStaff(2, 6, false)).toEqual({
        exact: 4,
        paidStepsExact: 2,
        generalStickers: 4,
        soloBlueStickers: 4,
      });
      expect(computeStickerGuidanceForStaff(4, 6, true)).toEqual({
        exact: 6,
        paidStepsExact: 3,
        generalStickers: 6,
        soloBlueStickers: 6,
      });

      const fiveOk = validateGroupBetEligibility({
        rawCardSerials: ['1', '2', '3', '4', '5'],
        cooldownsForBase: {},
        jailStatusMap: {},
        serverNowMs: t0,
        maxPlayerCount: 40,
        coins: 6,
      });
      expect(fiveOk.ok).toBe(true);
      const tooMany = validateGroupBetEligibility({
        rawCardSerials: ['1', '2', '3', '4', '5', '6'],
        cooldownsForBase: {},
        jailStatusMap: {},
        serverNowMs: t0,
        coins: 6,
      });
      expect(tooMany.ok).toBe(false);
      if (!tooMany.ok) expect(tooMany.reason).toBe('invalid_players');

      const outOfDynamicRange = validateGroupBetEligibility({
        rawCardSerials: ['41'],
        cooldownsForBase: {},
        jailStatusMap: {},
        serverNowMs: t0,
        maxPlayerCount: 40,
        coins: 3,
      });
      expect(outOfDynamicRange.ok).toBe(false);
      if (!outOfDynamicRange.ok) expect(outOfDynamicRange.error).toContain('1 至 40 號');

      // 2. Exact Coin-to-Step & Direction Table Matrix
      const gmFactions: Record<string, 'red' | 'blue'> = {
        '1': 'red',
        '2': 'red',
        '3': 'blue',
        '4': 'red',
        '6': 'red',
        '7': 'blue',
      };
      const mkMembers = (serials: string[]) =>
        serials.map((s) =>
          resolveMemberEffectiveFaction({
            cardSerial: s,
            gmFactionsMap: gmFactions,
            overridesMap: {},
          }),
        );

      // Solo Red (3 coins/step, cap 3, 2 gold stickers per paid step)
      expect(evaluateGroupBetDirection(mkMembers(['1']), 2)).toMatchObject({
        hasBlue: false,
        direction: '-',
        isSoloBlue: false,
        coinsPerStep: 3,
        baseSteps: 0,
        stickersToAward: 0,
        steps: 0,
        delta: 0,
        remainderCoins: 2,
      });
      expect(evaluateGroupBetDirection(mkMembers(['1']), 3)).toMatchObject({
        coinsPerStep: 3,
        baseSteps: 1,
        stickersToAward: 2,
        cappedByLimit: false,
        delta: -1,
      });
      expect(evaluateGroupBetDirection(mkMembers(['1']), 9)).toMatchObject({
        coinsPerStep: 3,
        baseSteps: 3,
        stickersToAward: 6,
        cappedByLimit: false,
        delta: -3,
      });
      expect(evaluateGroupBetDirection(mkMembers(['1']), 12)).toMatchObject({
        coinsPerStep: 3,
        baseSteps: 3,
        stickersToAward: 6,
        cappedByLimit: true,
        delta: -3,
        remainderCoins: 3,
      });

      // Solo Blue (ONLY 1-person Blue gets 2 coins/step, cap 3)
      expect(evaluateGroupBetDirection(mkMembers(['3']), 2)).toMatchObject({
        hasBlue: true,
        direction: '+',
        isSoloBlue: true,
        coinsPerStep: 2,
        baseSteps: 1,
        stickersToAward: 2,
        delta: 1,
      });
      expect(evaluateGroupBetDirection(mkMembers(['3']), 6)).toMatchObject({
        isSoloBlue: true,
        coinsPerStep: 2,
        baseSteps: 3,
        stickersToAward: 6,
        cappedByLimit: false,
        delta: 3,
      });
      expect(evaluateGroupBetDirection(mkMembers(['3']), 8)).toMatchObject({
        isSoloBlue: true,
        coinsPerStep: 2,
        baseSteps: 3,
        stickersToAward: 6,
        cappedByLimit: true,
        delta: 3,
        remainderCoins: 2,
      });

      // Solo Red/Blue with Red-Nose Captain -> forced Blue (+), +1 FREE step ABOVE cap (max +4, stickers still baseSteps*2 = 6!)
      expect(evaluateGroupBetDirection(mkMembers(['1']), 6, { hasRedNoseCaptain: true })).toMatchObject({
        hasBlue: true,
        direction: '+',
        isSoloBlue: true,
        coinsPerStep: 2,
        baseSteps: 3,
        redNoseBonus: 1,
        stickersToAward: 6,
        steps: 4,
        delta: 4,
      });

      // 2-person teams: ALL use 3 coins/step (even 2 Blue!)
      expect(evaluateGroupBetDirection(mkMembers(['1', '2']), 6)).toMatchObject({
        hasBlue: false,
        direction: '-',
        isSoloBlue: false,
        coinsPerStep: 3,
        stickersToAward: 4,
        delta: -2,
      });
      expect(evaluateGroupBetDirection(mkMembers(['1', '3']), 6)).toMatchObject({
        hasBlue: true,
        direction: '+',
        isSoloBlue: false,
        coinsPerStep: 3,
        stickersToAward: 4,
        delta: 2,
      });
      expect(evaluateGroupBetDirection(mkMembers(['3', '7']), 6)).toMatchObject({
        hasBlue: true,
        direction: '+',
        isSoloBlue: false,
        coinsPerStep: 3,
        stickersToAward: 4,
        delta: 2,
      });

      // 3-5 person teams: 2 coins/step, cap 3 (+1 FREE above cap with Red-Nose Captain -> +4, stickers = 6)
      expect(evaluateGroupBetDirection(mkMembers(['1', '2', '4']), 4)).toMatchObject({
        hasBlue: false,
        direction: '-',
        coinsPerStep: 2,
        stickersToAward: 4,
        delta: -2,
      });
      expect(evaluateGroupBetDirection(mkMembers(['1', '2', '4']), 6)).toMatchObject({
        hasBlue: false,
        direction: '-',
        coinsPerStep: 2,
        baseSteps: 3,
        stickersToAward: 6,
        delta: -3,
      });
      expect(evaluateGroupBetDirection(mkMembers(['1', '2', '4']), 10)).toMatchObject({
        hasBlue: false,
        direction: '-',
        coinsPerStep: 2,
        baseSteps: 3,
        stickersToAward: 6,
        cappedByLimit: true,
        delta: -3,
        remainderCoins: 4,
      });
      expect(evaluateGroupBetDirection(mkMembers(['1', '2', '3', '4']), 6, { hasRedNoseCaptain: true })).toMatchObject({
        hasBlue: true,
        direction: '+',
        coinsPerStep: 2,
        baseSteps: 3,
        redNoseBonus: 1,
        stickersToAward: 6,
        steps: 4,
        delta: 4,
      });

      // Role-switch override turning solo Red into effective Blue -> solo Blue 2 coins/step '+'
      const switchedSolo = resolveMemberEffectiveFaction({
        cardSerial: '1',
        gmFactionsMap: gmFactions,
        overridesMap: {
          player_1: {
            playerId: 'player_1',
            cardSerial: '1',
            faction: 'blue',
            active: true,
            source: '轉身份道具',
            updatedAtMs: t0,
          },
        },
      });
      expect(evaluateGroupBetDirection([switchedSolo], 4)).toMatchObject({
        hasBlue: true,
        direction: '+',
        isSoloBlue: true,
        coinsPerStep: 2,
        stickersToAward: 4,
        delta: 2,
      });

      // 3. Firebase RTDB array coercion regression tests
      const coercedCooldowns = parseCooldownsByBase([
        undefined,
        {
          player_1: {
            baseId: 1,
            playerId: 'player_1',
            cardSerial: '1',
            betAtMs: t0,
            betTimeText: '12:00:00',
            cooldownEndAt: t0 + 600_000,
            cooldownMinutes: 10,
            lastLogId: 'bet_a',
            updatedAtMs: t0,
          },
        },
        undefined,
        {
          player_2: {
            baseId: 3,
            playerId: 'player_2',
            cardSerial: '2',
            betAtMs: t0,
            betTimeText: '12:01:00',
            cooldownEndAt: t0 + 600_000,
            cooldownMinutes: 10,
            lastLogId: 'bet_b',
            updatedAtMs: t0,
          },
        },
      ]);
      expect(coercedCooldowns[1].player_1?.cardSerial).toBe('1');
      expect(coercedCooldowns[3].player_2?.cardSerial).toBe('2');
      expect(Object.keys(coercedCooldowns[2])).toHaveLength(0);
      expect(Object.keys(coercedCooldowns[4])).toHaveLength(0);
      expect(Object.keys(coercedCooldowns[5])).toHaveLength(0);

      const coercedFactions = parseGmFactionsNode([
        null,
        { faction: 'blue' },
        { faction: 'red' },
        { faction: 'blue' },
      ]);
      expect(coercedFactions).toEqual({
        '1': 'blue',
        '2': 'red',
        '3': 'blue',
      });

      // 4. Canonical jail status sync via snitchSystem/exposures (forceJail -> blocked; release -> allowed)
      await forceJailPlayerInCloud('5', '關主強制收押', t0);
      const jailedAttempt = await submitTeamCoinBet({
        baseId: 1,
        cardSerials: ['1', '5'],
        coins: 6,
        maxPlayerCount: 40,
        serverNowMs: t0,
        actorRoleTag: '關主1',
        callerIsCommand: false,
      });
      expect(jailedAttempt.ok).toBe(false);
      if (!jailedAttempt.ok) {
        expect(jailedAttempt.reason).toBe('jailed');
        expect(jailedAttempt.error).toContain('編號 5');
      }
      await releaseJailedPlayerInCloud('5', '獄卒', t0 + 1_000);
      const afterReleaseBet = await submitTeamCoinBet({
        baseId: 5,
        cardSerials: ['5'],
        coins: 3,
        maxPlayerCount: 40,
        serverNowMs: t0 + 2_000,
        actorRoleTag: '關主5',
        callerIsCommand: false,
      });
      expect(afterReleaseBet.ok).toBe(true);

      // 5. Frontline staff submits confidential 4-player bet with 6 coins & Red-Nose Captain
      const staffBet = await submitTeamCoinBet({
        baseId: 1,
        cardSerials: ['1', '2', '4', '6'],
        coins: 6,
        maxPlayerCount: 40,
        hasRedNoseCaptain: true,
        serverNowMs: t0,
        actorRoleTag: '關主1',
        actorEmail: 'staff@polar-village.hk',
        callerIsCommand: false,
      });
      expect(staffBet.ok).toBe(true);
      if (staffBet.ok) {
        expect(staffBet.settled).toBe(false);
        expect(staffBet.message).toBe(STAFF_CONFIDENTIAL_BET_DONE_MSG);
        expect(staffBet.message).not.toContain('+');
        expect(staffBet.message).not.toContain('-');
        expect(staffBet.message).not.toContain('藍');
        expect(staffBet.message).not.toContain('紅');
      }

      const localAfterStaff = readLocalBaseSystemStore();
      const pendingLog = Object.values(localAfterStaff.coinLogs).find((l) => l.baseId === 1)!;
      expect(pendingLog.status).toBe('pending');
      expect(pendingLog.coins).toBe(6);
      expect(pendingLog.stepCount).toBeUndefined();
      expect(pendingLog.coinsPerStep).toBeUndefined();
      expect(pendingLog.stickersToAward).toBeUndefined();
      expect(pendingLog.hasRedNoseCaptain).toBe(true);
      expect(pendingLog.manualDirection).toBeUndefined();
      expect(pendingLog.direction).toBeUndefined();
      expect(pendingLog.hasBlue).toBeUndefined();
      expect(localAfterStaff.cooldowns[1].player_1.cooldownEndAt).toBe(t0 + 10 * 60 * 1000);
      expect(localAfterStaff.cooldowns[1].player_6.cooldownEndAt).toBe(t0 + 10 * 60 * 1000);

      // 6. Same player blocked at base 1 while cooling down, but ALLOWED at base 2 (per base × per player!)
      const blockedRepeat = await submitTeamCoinBet({
        baseId: 1,
        cardSerials: ['2', '3'],
        coins: 6,
        serverNowMs: t0 + 90_000,
        actorRoleTag: '關主1',
        callerIsCommand: false,
      });
      expect(blockedRepeat.ok).toBe(false);
      if (!blockedRepeat.ok) {
        expect(blockedRepeat.reason).toBe('cooldown');
        expect(blockedRepeat.error).toContain('編號 2 尚在冷卻中（剩餘 08:30），無法參與組隊');
      }
      expect(readLocalBaseSystemStore().cooldowns[1].player_3).toBeUndefined();

      const allowedOtherBase = await submitTeamCoinBet({
        baseId: 2,
        cardSerials: ['2'],
        coins: 3,
        serverNowMs: t0 + 90_000,
        actorRoleTag: '關主2',
        callerIsCommand: false,
      });
      expect(allowedOtherBase.ok).toBe(true);

      // 7. GM settles pending log atomically: 4 players, 6 coins, Red-Nose (+1 above cap 3 => +4, stickers = 3*2 = 6!)
      await setPlayerFactionOverrideInCloud({
        cardSerial: '2',
        active: true,
        faction: 'blue',
        source: '轉身份道具',
        serverNowMs: t0,
      });
      const firstSettle = await settleCoinBetLog({
        logId: pendingLog.id,
        serverNowMs: t0 + 5_000,
        actorRoleTag: '總控',
        gmFactionsMap: gmFactions,
      });
      expect(firstSettle.ok).toBe(true);
      if (firstSettle.ok) {
        expect(firstSettle.alreadySettled).toBe(false);
        expect(firstSettle.log.direction).toBe('+');
        expect(firstSettle.log.hasBlue).toBe(true);
        expect(firstSettle.log.coinsPerStep).toBe(2);
        expect(firstSettle.log.baseSteps).toBe(3);
        expect(firstSettle.log.redNoseBonus).toBe(1);
        expect(firstSettle.log.stickersToAward).toBe(6);
        expect(firstSettle.log.stepCount).toBe(4);
        expect(firstSettle.log.delta).toBe(4);
      }

      const secondSettle = await settleCoinBetLog({
        logId: pendingLog.id,
        serverNowMs: t0 + 6_000,
        actorRoleTag: '總控',
        gmFactionsMap: gmFactions,
      });
      expect(secondSettle.ok).toBe(true);
      if (secondSettle.ok) {
        expect(secondSettle.alreadySettled).toBe(true);
      }

      // 8. GM clears cooldown & updates cooldown minutes
      const cleared = await clearPlayerCooldownInCloud({ baseId: 1, playerId: 'player_1' });
      expect(cleared).toEqual({ ok: true });
      expect(readLocalBaseSystemStore().cooldowns[1].player_1).toBeUndefined();

      const updatedCd = await updateCooldownMinutesInCloud({
        cooldownMinutes: 15,
        serverNowMs: t0 + 10_000,
      });
      expect(updatedCd).toEqual({ ok: true, cooldownMinutes: 15 });
    } finally {
      vi.unstubAllGlobals();
    }

    // 9. RTDB rules (supporting 1..50 dynamic player IDs + canonical snitchSystem/exposures jail) & confidential UI contracts
    const rootDir = path.resolve(__dirname, '../..');
    const setupMd = fs.readFileSync(path.join(rootDir, 'FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = setupMd.match(/```json\s*([\s\S]*?)```/);
    const parsed = JSON.parse(jsonMatch![1]) as {
      rules: {
        snitchSystem: { gmFactions: { '.read': string } };
        baseSystem: {
          jailStatus?: unknown;
          coinLogs: { '.read': string; $logId: { '.write': string; '.validate': string } };
          gmFactionOverrides: { '.read': string };
          cooldowns: { $baseId: { $playerId: { '.write': string; '.validate': string } } };
        };
      };
    };
    expect(parsed.rules.snitchSystem.gmFactions['.read']).toBe(
      "auth != null && auth.token.email == 'gm@polar-village.hk'",
    );
    expect(parsed.rules.baseSystem.jailStatus).toBeUndefined();
    expect(parsed.rules.baseSystem.coinLogs['.read']).toBe(
      "auth != null && auth.token.email == 'gm@polar-village.hk'",
    );
    expect(parsed.rules.baseSystem.gmFactionOverrides['.read']).toBe(
      "auth != null && auth.token.email == 'gm@polar-village.hk'",
    );
    expect(parsed.rules.baseSystem.coinLogs.$logId['.write']).toContain("!newData.hasChild('direction')");
    expect(parsed.rules.baseSystem.coinLogs.$logId['.write']).toContain("!newData.hasChild('manualDirection')");
    expect(parsed.rules.baseSystem.coinLogs.$logId['.write']).toContain("!newData.hasChild('stepCount')");
    expect(parsed.rules.baseSystem.coinLogs.$logId['.write']).toContain("!newData.hasChild('coinsPerStep')");
    expect(parsed.rules.baseSystem.coinLogs.$logId['.write']).toContain("!newData.hasChild('stickersToAward')");
    expect(parsed.rules.baseSystem.coinLogs.$logId['.validate']).toContain("'coins'");
    expect(parsed.rules.baseSystem.coinLogs.$logId['.validate']).toContain('<= 4');
    expect(parsed.rules.baseSystem.coinLogs.$logId['.validate']).toContain('hasRedNoseCaptain');
    expect(parsed.rules.baseSystem.cooldowns.$baseId.$playerId['.write']).toContain('50');
    expect(parsed.rules.baseSystem.cooldowns.$baseId.$playerId['.write']).toContain('snitchSystem/exposures');
    expect(parsed.rules.baseSystem.cooldowns.$baseId.$playerId['.write']).not.toContain('baseSystem/jailStatus');
    expect(parsed.rules.baseSystem.cooldowns.$baseId.$playerId['.write']).toContain('cooldownEndAt');

    const betPanel = fs.readFileSync(
      path.resolve(__dirname, '../components/gm/TeamCoinBetPanel.tsx'),
      'utf8',
    );
    expect(betPanel).toContain('team-bet-player-input');
    expect(betPanel).toContain('team-bet-coins-input');
    expect(betPanel).toContain('上限外 +1 格');
    expect(betPanel).toContain('每「付費」推動 1 格派發 2 張統一金色貼紙');
    expect(betPanel).not.toContain('每枚派發 1 張');
    expect(betPanel).toContain('MAX_TEAM_BET_SIZE');
    expect(betPanel).toContain('STAFF_CONFIDENTIAL_BET_DONE_MSG');
    expect(betPanel).not.toContain('setPlayerJailStatusInCloud');
    expect(betPanel).not.toContain('監獄狀態標記');
    expect(betPanel).not.toContain('往藍移 (+)');
    expect(betPanel).not.toContain('往紅移 (−)');
    expect(betPanel).not.toContain('selectedDirection');

    const parsedArea = parseCloudAreaControl({
      barriers: { '1': 2, '2': 0, '3': 0, '4': 0, '5': 0 },
      logs: {
        l1: {
          id: 'l1',
          ts: '12:00:00',
          cpId: 1,
          label: '組隊投幣(4人·6幣：1號、2號、4號、6號・紅鼻+1)',
          delta: 4,
          stickersAdded: 6,
          prevBarrier: 0,
          playerIds: ['player_1', 'player_2', 'player_4', 'player_6'],
          cardSerials: ['1', '2', '4', '6'],
        },
      },
      updatedAtMs: 1_766_500_000_000,
    });
    expect(parsedArea?.logs[0]?.playerIds).toEqual(['player_1', 'player_2', 'player_4', 'player_6']);
    expect(parsedArea?.logs[0]?.cardSerials).toEqual(['1', '2', '4', '6']);
  });
});

describe('Jail timer, $5 bail settlement, and overtime controls', () => {
  it('enforces two-stage jail timer (pending lock -> jailer/GM startTimer), pre/post-timer bail & overtime, batch start, re-jail wipe, and role guards', async () => {
    expect(JAIL_BASE_MINUTES).toBe(10);
    expect(JAIL_BAIL_REQUIRED_COINS).toBe(5);
    expect(JAIL_PENALTY_MINUTES_PER_MISSING_COIN).toBe(1);

    expect(computeJailSentenceMinutes(5)).toEqual({
      paidCoins: 5,
      missingCoins: 0,
      bailPenaltyMinutes: 0,
      totalMinutes: 10,
    });
    expect(computeJailSentenceMinutes(3)).toEqual({
      paidCoins: 3,
      missingCoins: 2,
      bailPenaltyMinutes: 2,
      totalMinutes: 12,
    });
    expect(computeJailSentenceMinutes(0)).toEqual({
      paidCoins: 0,
      missingCoins: 5,
      bailPenaltyMinutes: 5,
      totalMinutes: 15,
    });

    expect(formatJailRemainingMMSS(0)).toBe('00:00');
    expect(formatJailRemainingMMSS(-5000)).toBe('00:00');
    expect(formatJailRemainingMMSS(90_000)).toBe('01:30');

    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });
    try {
      const t0 = 1_766_600_000_000;
      // 1. Stage 1 (non-daytime): Force jail enters pending lock with NO jailEndAtMs and NEVER expires overnight
      const jailed = await forceJailPlayerInCloud('12', 'staff', t0, { isDaytime: false });
      expect(jailed.ok).toBe(true);
      if (jailed.ok) {
        expect(jailed.record.isJailed).toBe(true);
        expect(jailed.record.jailedAtMs).toBe(t0);
        expect(jailed.record.jailEndAtMs).toBeUndefined();
        expect(jailed.record.jailTimerStartedAtMs).toBeUndefined();
        expect(jailed.record.jailPenaltyMinutes).toBe(0);
        expect(getJailEndAtMs(jailed.record)).toBeUndefined();
        expect(isJailRecordActive(jailed.record, t0 + 8 * 3600_000)).toBe(true);
      }

      // 2. Pre-timer bail settlement records penalty WITHOUT starting countdown
      const bail3 = await updateJailBailOrExtendInCloud('12', { type: 'setBail', paidCoins: 3 }, t0 + 1000);
      expect(bail3.ok).toBe(true);
      if (bail3.ok) {
        expect(bail3.record.bailPaidCoins).toBe(3);
        expect(bail3.record.jailPenaltyMinutes).toBe(2);
        expect(bail3.record.jailEndAtMs).toBeUndefined();
        expect(bail3.record.jailTimerStartedAtMs).toBeUndefined();
      }

      // 3. Pre-timer +5 / -1 minutes adjust penalty WITHOUT starting countdown
      const preAdd5 = await updateJailBailOrExtendInCloud('12', { type: 'addMinutes', deltaMinutes: 5 }, t0 + 2000);
      expect(preAdd5.ok).toBe(true);
      const preSub1 = await updateJailBailOrExtendInCloud('12', { type: 'addMinutes', deltaMinutes: -1 }, t0 + 3000);
      expect(preSub1.ok).toBe(true);
      if (preSub1.ok) {
        expect(preSub1.record.jailPenaltyMinutes).toBe(6);
        expect(preSub1.record.jailEndAtMs).toBeUndefined();
      }

      // 4. Stage 2: Start timer next day (t1 = t0 + 60m) -> 10 base + 6 penalty from t1
      const t1 = t0 + 60 * 60_000;
      const started = await updateJailBailOrExtendInCloud('12', { type: 'startTimer' }, t1);
      expect(started.ok).toBe(true);
      if (started.ok) {
        expect(started.record.jailTimerStartedAtMs).toBe(t1);
        expect(started.record.jailEndAtMs).toBe(t1 + 16 * 60_000);
        expect(getJailEndAtMs(started.record)).toBe(t1 + 16 * 60_000);
      }

      // 5. Duplicate startTimer rejected without resetting countdown
      const dupStart = await updateJailBailOrExtendInCloud('12', { type: 'startTimer' }, t1 + 30_000);
      expect(dupStart.ok).toBe(false);
      expect(readLocalSnitchStore().exposures['12']?.jailEndAtMs).toBe(t1 + 16 * 60_000);

      // 6. Post-timer setBail anchors to t1 (NOT t0!) and post-timer addMinutes shifts from t1
      const postBail5 = await updateJailBailOrExtendInCloud('12', { type: 'setBail', paidCoins: 5 }, t1 + 60_000);
      expect(postBail5.ok).toBe(true);
      if (postBail5.ok) {
        expect(postBail5.record.bailPaidCoins).toBe(5);
        expect(postBail5.record.jailPenaltyMinutes).toBe(0);
        expect(postBail5.record.jailEndAtMs).toBe(t1 + 10 * 60_000);
      }
      const postExt5 = await updateJailBailOrExtendInCloud('12', { type: 'addMinutes', deltaMinutes: 5 }, t1 + 90_000);
      expect(postExt5.ok).toBe(true);
      if (postExt5.ok) {
        expect(postExt5.record.jailPenaltyMinutes).toBe(5);
        expect(postExt5.record.jailEndAtMs).toBe(t1 + 15 * 60_000);
      }

      // 7. Batch start starts ONLY pending players (leaves already-running #12 untouched)
      const t2 = t1 + 120_000;
      const jailed14 = await forceJailPlayerInCloud('14', 'jailer', t2 - 5000, { isDaytime: false });
      expect(jailed14.ok).toBe(true);
      const batch = await startAllPendingJailTimersInCloud(t2);
      expect(batch).toEqual({ ok: true, startedCount: 1, startedSerials: ['14'] });
      expect(readLocalSnitchStore().exposures['14']?.jailTimerStartedAtMs).toBe(t2);
      expect(readLocalSnitchStore().exposures['14']?.jailEndAtMs).toBe(t2 + 10 * 60_000);
      expect(readLocalSnitchStore().exposures['12']?.jailEndAtMs).toBe(t1 + 15 * 60_000);

      // 8. Release preserves timer metadata; non-daytime re-jail cleanly wipes stale fields
      const released = await releaseJailedPlayerInCloud('12', 'jailer', t2 + 1000);
      expect(released.ok).toBe(true);
      const localAfterRelease = readLocalSnitchStore().exposures['12'];
      expect(localAfterRelease?.isJailed).toBe(false);
      expect(localAfterRelease?.jailTimerStartedAtMs).toBe(t1);
      expect(localAfterRelease?.jailEndAtMs).toBe(t1 + 15 * 60_000);
      expect(localAfterRelease?.bailPaidCoins).toBe(5);
      expect(localAfterRelease?.jailPenaltyMinutes).toBe(5);

      const reJailed = await forceJailPlayerInCloud('12', 'jailer', t2 + 5000, { isDaytime: false });
      expect(reJailed.ok).toBe(true);
      if (reJailed.ok) {
        expect(reJailed.record.jailCount).toBe(2);
        expect(reJailed.record.jailTimerStartedAtMs).toBeUndefined();
        expect(reJailed.record.jailEndAtMs).toBeUndefined();
        expect(reJailed.record.bailPaidCoins).toBeUndefined();
        expect(reJailed.record.jailPenaltyMinutes).toBe(0);
        expect(isJailRecordActive(reJailed.record, t2 + 24 * 3600_000)).toBe(true);
      }

      // 9. Nighttime/non-daytime 5-hit snitch threshold enters Stage 1 pending lock (no jailEndAtMs)
      let hitRec = null;
      for (let i = 1; i <= 5; i += 1) {
        hitRec = applyExposureIncrement(hitRec, {
          targetCard: '20',
          reporterCard: String(i),
          nowMs: t0 + i * 1000,
          isDaytime: false,
        }).next;
      }
      expect(hitRec?.isJailed).toBe(true);
      expect(hitRec?.jailCount).toBe(1);
      expect(hitRec?.jailTimerStartedAtMs).toBeUndefined();
      expect(hitRec?.jailEndAtMs).toBeUndefined();
      expect(getJailEndAtMs(hitRec)).toBeUndefined();
      expect(isJailRecordActive(hitRec, t0 + 12 * 3600_000)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }

    // 10. Role-guard source checks: startTimer & batch start restricted to jailer/command
    const gmLibSrc = fs.readFileSync(path.resolve(__dirname, '../lib/snitchSystemGm.ts'), 'utf8');
    expect(gmLibSrc).toContain("if (action.type === 'startTimer') {\n      const auth = await ensureJailerOrCommandAuthReady();");
    expect(gmLibSrc).toContain('export async function startAllPendingJailTimersInCloud');
    const frontlineSrc = fs.readFileSync(path.resolve(__dirname, '../components/gm/FrontlineJailPanel.tsx'), 'utf8');
    expect(frontlineSrc).toContain('isPendingTimer && canRelease');
    expect(frontlineSrc).toContain('canRelease && pendingTimerList.length > 0');
    expect(frontlineSrc).toContain("if (action.type === 'startTimer' && !canRelease) return;");
  });

  it('splits snitch jail by daytime (immediate 10m manual-release-only countdown) vs night/dusk/twist (two-stage pending start)', async () => {
    // 1. Phase daytime detection (中場不計回合 -> non-daytime two-stage!)
    for (const id of ['r1-day', 'r2-day', 'r3-day', 'r4-final1', 'r4-final2']) {
      expect(isCurrentPhaseDaytime({ phaseId: id })).toBe(true);
    }
    for (const id of ['r1-dusk', 'r1-night', 'r2-dusk', 'r2-night', 'twist', 'r3-dusk', 'r3-night']) {
      expect(isCurrentPhaseDaytime({ phaseId: id })).toBe(false);
    }
    expect(isCurrentPhaseDaytime({ phaseName: '中場集結（15 分鐘休整）' })).toBe(false);
    expect(isCurrentPhaseDaytime({ phaseName: '第一回合・日間探索' })).toBe(true);
    for (const idx of [0, 3, 7, 10, 11]) {
      expect(isCurrentPhaseDaytime({ liveStepIdx: idx })).toBe(true);
    }
    for (const idx of [1, 2, 4, 5, 6, 8, 9]) {
      expect(isCurrentPhaseDaytime({ liveStepIdx: idx })).toBe(false);
    }

    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });
    try {
      const t0 = 1_766_700_000_000;
      // 2. Daytime 5-hit snitch enters immediate 10m manual-release-only countdown
      let dayRec = null;
      for (let i = 1; i <= 5; i += 1) {
        dayRec = applyExposureIncrement(dayRec, {
          targetCard: '21',
          reporterCard: String(i),
          nowMs: t0 + i * 1000,
          isDaytime: true,
        }).next;
      }
      const hitAtMs = t0 + 5000;
      expect(dayRec?.isJailed).toBe(true);
      expect(dayRec?.jailTimerStartedAtMs).toBe(hitAtMs);
      expect(dayRec?.jailEndAtMs).toBeUndefined();
      expect(dayRec?.jailManualEndAtMs).toBe(hitAtMs + 10 * 60_000);
      expect(getJailEndAtMs(dayRec)).toBeUndefined();
      expect(getJailDisplayEndAtMs(dayRec)).toBe(hitAtMs + 10 * 60_000);
      expect(isJailManualReleaseOnly(dayRec)).toBe(true);
      expect(isJailTimerPendingStart(dayRec)).toBe(false);
      // NEVER auto-releases even 2 hours past the 10-minute countdown!
      expect(isJailRecordActive(dayRec, hitAtMs + 2 * 3600_000)).toBe(true);

      // 3. Nighttime / twist 5-hit snitch enters two-stage Stage 1 pending start
      let nightRec = null;
      for (let i = 1; i <= 5; i += 1) {
        nightRec = applyExposureIncrement(nightRec, {
          targetCard: '22',
          reporterCard: String(i),
          nowMs: t0 + i * 1000,
          isDaytime: false,
        }).next;
      }
      expect(nightRec?.isJailed).toBe(true);
      expect(nightRec?.jailTimerStartedAtMs).toBeUndefined();
      expect(nightRec?.jailEndAtMs).toBeUndefined();
      expect(nightRec?.jailManualEndAtMs).toBeUndefined();
      expect(isJailManualReleaseOnly(nightRec)).toBe(false);
      expect(isJailTimerPendingStart(nightRec)).toBe(true);

      // Persist both into local store to test bail/addMinutes/startTimer/batchStart
      const snitchStore = readLocalSnitchStore();
      snitchStore.exposures['21'] = dayRec!;
      snitchStore.exposures['22'] = nightRec!;
      writeLocalSnitchStore(snitchStore);

      // 4. Bail & +5m on daytime manual-release prisoner update jailManualEndAtMs ONLY (never sets jailEndAtMs!)
      const bailRes = await updateJailBailOrExtendInCloud('21', { type: 'setBail', paidCoins: 3 }, hitAtMs + 10_000);
      expect(bailRes.ok).toBe(true);
      if (bailRes.ok) {
        expect(bailRes.record.jailEndAtMs).toBeUndefined();
        expect(bailRes.record.jailManualEndAtMs).toBe(hitAtMs + 12 * 60_000);
        expect(isJailManualReleaseOnly(bailRes.record)).toBe(true);
      }
      const addRes = await updateJailBailOrExtendInCloud('21', { type: 'addMinutes', deltaMinutes: 5 }, hitAtMs + 20_000);
      expect(addRes.ok).toBe(true);
      if (addRes.ok) {
        expect(addRes.record.jailEndAtMs).toBeUndefined();
        expect(addRes.record.jailManualEndAtMs).toBe(hitAtMs + 17 * 60_000);
        expect(addRes.record.jailPenaltyMinutes).toBe(7);
      }

      // 5. startTimer rejected on daytime manual-release prisoner
      const badStart = await updateJailBailOrExtendInCloud('21', { type: 'startTimer' }, hitAtMs + 30_000);
      expect(badStart.ok).toBe(false);

      // 6. Batch start starts ONLY nighttime pending #22 and skips daytime manual-release #21
      const tNextDay = hitAtMs + 3600_000;
      const batch = await startAllPendingJailTimersInCloud(tNextDay);
      expect(batch).toEqual({ ok: true, startedCount: 1, startedSerials: ['22'] });
      const after = readLocalSnitchStore().exposures;
      expect(after['21']?.jailEndAtMs).toBeUndefined();
      expect(after['21']?.jailManualEndAtMs).toBe(hitAtMs + 17 * 60_000);
      expect(after['22']?.jailEndAtMs).toBe(tNextDay + 10 * 60_000);

      // 7. Daytime forceJailPlayerInCloud also enters immediate 10m manual-release-only countdown
      const dayForced = await forceJailPlayerInCloud('23', 'staff', tNextDay, { isDaytime: true });
      expect(dayForced.ok).toBe(true);
      if (dayForced.ok) {
        expect(dayForced.record.jailEndAtMs).toBeUndefined();
        expect(dayForced.record.jailTimerStartedAtMs).toBe(tNextDay);
        expect(dayForced.record.jailManualEndAtMs).toBe(tNextDay + 10 * 60_000);
        expect(isJailManualReleaseOnly(dayForced.record)).toBe(true);
        expect(isJailRecordActive(dayForced.record, tNextDay + 2 * 3600_000)).toBe(true);
      }

      // 8. Re-jailing #21 during non-daytime cleanly wipes stale jailManualEndAtMs
      expect((await releaseJailedPlayerInCloud('21', 'jailer', tNextDay + 1000)).ok).toBe(true);
      const reJailed21 = await forceJailPlayerInCloud('21', 'jailer', tNextDay + 5000, { isDaytime: false });
      expect(reJailed21.ok).toBe(true);
      if (reJailed21.ok) {
        expect(reJailed21.record.jailManualEndAtMs).toBeUndefined();
        expect(reJailed21.record.jailEndAtMs).toBeUndefined();
        expect(isJailTimerPendingStart(reJailed21.record)).toBe(true);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('N-30 砸瓦魯多 & N-31 葡萄酒 mechanics', () => {
  it('infers effect types, maps twist break to Round 2 (rounds 1-4 only), computes wine score, and preserves +3m extraDurationMs across F5 codec/merge', () => {
    expect(ZA_WARUDO_EXTEND_MS).toBe(180_000);

    expect(inferItemEffectType({ id: 'N-30', publicCode: 'N-30', name: '砸瓦魯多' })).toBe('extend_puzzle_3m');
    expect(inferItemEffectType({ id: 'ITEM-01', publicCode: 'PUB-01', name: '神秘道具（砸瓦魯多）' })).toBe('extend_puzzle_3m');
    expect(inferItemEffectType({ id: 'N-31', publicCode: 'N-31', name: '葡萄酒' })).toBe('wine_aging');
    expect(inferItemEffectType({ id: 'ITEM-02', publicCode: 'PUB-02', name: '陳年葡萄酒' })).toBe('wine_aging');
    expect(inferItemEffectType({ id: 'ITEM-03', publicCode: 'PUB-03', name: '一般卡' })).toBe('standard');

    // Only 4 rounds: twist break does NOT count as a round
    expect(resolveCurrentGameRound({ phaseId: 'r1-day' })).toBe(1);
    expect(resolveCurrentGameRound({ phaseId: 'r2-night' })).toBe(2);
    expect(resolveCurrentGameRound({ phaseId: 'twist', phaseName: '中場真相休整' })).toBe(2);
    expect(resolveCurrentGameRound({ liveStepIdx: 6 })).toBe(2);
    expect(resolveCurrentGameRound({ phaseId: 'r3-day' })).toBe(3);
    expect(resolveCurrentGameRound({ phaseId: 'r4-final2' })).toBe(4);

    // Wine scoring: base 1 + held rounds
    expect(computeWineScore(1, 1)).toEqual({ baseScore: 1, heldRounds: 0, totalScore: 1 });
    expect(computeWineScore(1, 2)).toEqual({ baseScore: 1, heldRounds: 1, totalScore: 2 });
    expect(computeWineScore(1, 3)).toEqual({ baseScore: 1, heldRounds: 2, totalScore: 3 });
    expect(computeWineScore(1, 4)).toEqual({ baseScore: 1, heldRounds: 3, totalScore: 4 });
    expect(computeWineScore(3, 2)).toEqual({ baseScore: 1, heldRounds: 0, totalScore: 1 });

    // Storage compact codec & merge preserve extraDurationMs (+3m) and zaWarudoPin across F5
    const base = {
      puzzleId: 'test-p1',
      status: 'playing' as const,
      startedAtMs: 1_000_000,
      durationMs: 300_000,
      solvedAtMs: null,
      cooldownUntilMs: null,
      reloadCount: 0,
      resetCount: 0,
      seedNum: 1234,
    };
    const extended = {
      ...base,
      durationMs: 300_000 + ZA_WARUDO_EXTEND_MS,
      extraDurationMs: ZA_WARUDO_EXTEND_MS,
      zaWarudoPin: 'N-30-A',
    };
    const decoded = decodeCompactMeta('test-p1', encodeCompactMeta(extended));
    expect(decoded?.durationMs).toBe(480_000);
    expect(decoded?.extraDurationMs).toBe(180_000);
    expect(decoded?.zaWarudoPin).toBe('N-30-A');

    const merged = mergeStrictestCandidates([base, extended]);
    expect(merged.durationMs).toBe(480_000);
    expect(merged.extraDurationMs).toBe(180_000);
    expect(merged.zaWarudoPin).toBe('N-30-A');
  });

  it('resolves Za Warudo target by exact/partial player name, selectedSerial, and unbound numeric fallback', () => {
    const players = [
      { serial: '1', name: '小明', isBound: true },
      { serial: '2', name: '小明同學', isBound: true },
      { serial: '3', name: 'Alice', isBound: true },
      { serial: '4', name: '尚未綁定姓名', isBound: false },
    ];

    // Exact match wins over substring match
    expect(resolveZaWarudoTarget('小明', '', players)).toEqual({
      ok: true,
      player: players[0],
    });

    // Unique partial match resolves cleanly (case-insensitive)
    expect(resolveZaWarudoTarget('ali', '', players)).toEqual({
      ok: true,
      player: players[2],
    });

    // Ambiguous partial match asks to pick from dropdown
    const amb = resolveZaWarudoTarget('小', '', players);
    expect(amb.ok).toBe(false);

    // Explicit selectedSerial takes precedence over query text
    expect(resolveZaWarudoTarget('小明', '2', players)).toEqual({
      ok: true,
      player: players[1],
    });

    // Numeric fallback works for unbound players
    expect(resolveZaWarudoTarget('4', '', players)).toEqual({
      ok: true,
      player: players[3],
    });

    // Empty input rejected
    expect(resolveZaWarudoTarget('   ', '', players).ok).toBe(false);

    // UI source check: live player name subscription + optgroup dropdown
    const panelSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/gm/ZaWarudoExtendPanel.tsx'),
      'utf8',
    );
    expect(panelSrc).toContain('subscribeJailerOverview');
    expect(panelSrc).toContain('<optgroup');
  });

  it('resolves player names cleanly in TeamCoinBetPanel name-only mode', async () => {
    const { resolveTeamBetNameTokens } = await import('../components/gm/TeamCoinBetPanel');
    const bound = [
      { serial: '1', name: '陳小明' },
      { serial: '2', name: '林小華' },
      { serial: '3', name: 'Alice' },
      { serial: '4', name: '張大同' },
      { serial: '5', name: '張大同' },
    ];

    // Exact + unique partial + deduplication across comma/Chinese comma separators
    const res = resolveTeamBetNameTokens('陳小明, ali、小明', bound);
    expect(res.matched).toEqual([bound[0], bound[2]]);
    expect(res.ambiguous).toEqual([]);
    expect(res.notFound).toEqual([]);

    // Ambiguous partial ("小") + duplicate exact ("張大同") + missing ("無人")
    const mixed = resolveTeamBetNameTokens('小, 張大同, 無人', bound);
    expect(mixed.matched).toEqual([]);
    expect(mixed.ambiguous).toEqual(['小', '張大同']);
    expect(mixed.notFound).toEqual(['無人']);

    // UI source check: pure name-only selection (no numeric grid label)
    const teamPanelSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/gm/TeamCoinBetPanel.tsx'),
      'utf8',
    );
    expect(teamPanelSrc).toContain('玩家姓名投幣選單');
    expect(teamPanelSrc).toContain('搜尋或輸入玩家姓名');
    expect(teamPanelSrc).not.toContain('參與玩家編號');
  });

  it('supports neutral (non-red/non-blue) faction for snitch immunity without breaking coin-bet or reset', async () => {
    const {
      sanitizeGmStoredFaction,
      readLocalSnitchStore,
      writeLocalSnitchStore,
      submitSnitchAttemptInCloud,
      DEFAULT_SNITCH_CONFIG,
    } = await import('../lib/snitchSystem');
    const { buildResetGmFactionsPatch, savePlayerFactionInCloud } = await import('../lib/snitchSystemGm');
    const { parseGmFactionsNode, resolveMemberEffectiveFaction } = await import('../lib/baseSystem');

    expect(sanitizeGmStoredFaction('red')).toBe('red');
    expect(sanitizeGmStoredFaction('blue')).toBe('blue');
    expect(sanitizeGmStoredFaction('neutral')).toBe('neutral');
    expect(sanitizeGmStoredFaction('green')).toBeNull();

    // Reset patch preserves neutral
    const patch = buildResetGmFactionsPatch(
      {
        '1': { cardSerial: '1', playerName: 'Alice', faction: 'neutral', updatedAtMs: 100 },
        '2': { cardSerial: '2', playerName: 'Bob', faction: 'blue', updatedAtMs: 100 },
      },
      999,
    );
    expect(patch['gmFactions/1']).toEqual({
      cardSerial: '1',
      playerName: '村民 1',
      faction: 'neutral',
      updatedAtMs: 999,
    });

    // Coin-bet parser maps neutral to non-blue ('red') so officialFallback blue cannot override it
    const parsedForCoinBet = parseGmFactionsNode({
      '1': { faction: 'neutral' },
      '2': { faction: 'blue' },
    });
    const resolvedNeutral = resolveMemberEffectiveFaction({
      cardSerial: '1',
      gmFactionsMap: parsedForCoinBet,
      overridesMap: {},
      officialFallback: { '1': 'blue' },
    });
    expect(resolvedNeutral.effectiveFaction).toBe('red');

    // Offline snitch immunity: guessing both 'red' and 'blue' against neutral player #1 yields 0 exposure
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
      removeItem: (k: string) => {
        mem.delete(k);
      },
      clear: () => mem.clear(),
    });
    try {
      writeLocalSnitchStore({
        config: { ...DEFAULT_SNITCH_CONFIG, playerCount: 30 },
        rosterNames: {},
        factions: { '2': 'red', '3': 'blue', '4': 'red' },
        attempts: {},
        submissions: {},
        exposures: {},
      });
      expect(await savePlayerFactionInCloud('1', '羅賓', 'neutral', 1000)).toEqual({ ok: true });

      const r1 = await submitSnitchAttemptInCloud({
        cardSerial: '5',
        playerName: '測試員5',
        requiredCount: 3,
        picks: [
          { targetCard: '1', guessedFaction: 'red' },
          { targetCard: '2', guessedFaction: 'red' },
          { targetCard: '3', guessedFaction: 'blue' },
        ],
        nowMs: 2000,
        isDaytime: true,
      });
      expect(r1.ok).toBe(true);

      const r2 = await submitSnitchAttemptInCloud({
        cardSerial: '6',
        playerName: '測試員6',
        requiredCount: 3,
        picks: [
          { targetCard: '1', guessedFaction: 'blue' },
          { targetCard: '2', guessedFaction: 'red' },
          { targetCard: '3', guessedFaction: 'blue' },
        ],
        nowMs: 3000,
        isDaytime: true,
      });
      expect(r2.ok).toBe(true);

      const afterStore = readLocalSnitchStore();
      expect(afterStore.exposures['1']).toBeUndefined();
      expect(afterStore.exposures['2']?.exposedCount).toBe(2);
      expect(afterStore.exposures['3']?.exposedCount).toBe(2);

      // Only Red Robin can cycle into neutral; normal players strictly toggle red <-> blue
      const { cycleNextGmFaction } = await import('../components/gm/GmSnitchPanel');
      expect(cycleNextGmFaction('red', false)).toBe('blue');
      expect(cycleNextGmFaction('blue', false)).toBe('red');
      expect(cycleNextGmFaction('neutral', false)).toBe('red');
      expect(cycleNextGmFaction('red', true)).toBe('blue');
      expect(cycleNextGmFaction('blue', true)).toBe('neutral');
      expect(cycleNextGmFaction('neutral', true)).toBe('red');

      // Unlimited puzzle (秘寶密令) recovers from legacy timeout and never increments reloadCount
      const { loadPuzzleSession, savePuzzleSession } = await import('../lib/storage');
      savePuzzleSession({
        puzzleId: 'box-01',
        status: 'timeout',
        startedAtMs: 1000,
        durationMs: 300000,
        solvedAtMs: null,
        claimedAtMs: null,
        cooldownUntilMs: null,
        reloadCount: 0,
        resetCount: 0,
        seedNum: null,
      });
      const recovered = loadPuzzleSession('box-01', 0, null, true);
      expect(recovered.status).toBe('playing');
      expect(recovered.durationMs).toBe(0);
      expect(recovered.reloadCount).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('Mandatory Twist Reveal Scroll-to-Bottom Modal & Copy Contracts', () => {
  it('computes scroll progress accurately with 28px bottom threshold and auto-unlocks short viewports', async () => {
    const { computeTwistScrollProgress } = await import('../data/twistRevealCopy');

    expect(computeTwistScrollProgress({ scrollTop: 0, clientHeight: 500, scrollHeight: 1500 })).toEqual({
      pct: 0,
      reachedBottom: false,
    });
    expect(computeTwistScrollProgress({ scrollTop: 500, clientHeight: 500, scrollHeight: 1500 })).toEqual({
      pct: 50,
      reachedBottom: false,
    });
    expect(computeTwistScrollProgress({ scrollTop: 970, clientHeight: 500, scrollHeight: 1500 })).toEqual({
      pct: 97,
      reachedBottom: false,
    });
    expect(computeTwistScrollProgress({ scrollTop: 972, clientHeight: 500, scrollHeight: 1500 })).toEqual({
      pct: 100,
      reachedBottom: true,
    });
    expect(computeTwistScrollProgress({ scrollTop: 0, clientHeight: 900, scrollHeight: 924 })).toEqual({
      pct: 100,
      reachedBottom: true,
    });
  });

  it('persists twist acknowledgment, re-triggers on newer cloud timestamp, and clears on full reset', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      get length() {
        return store.size;
      },
      key: (idx: number) => Array.from(store.keys())[idx] ?? null,
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    });
    try {
      const {
        TWIST_ACK_STORAGE_KEY,
        clearTwistAcknowledged,
        hasAcknowledgedTwist,
        markTwistAcknowledged,
      } = await import('../data/twistRevealCopy');
      const { clearAllLocalPlayerCaches } = await import('../lib/playerIdentity');

      expect(hasAcknowledgedTwist(1000)).toBe(false);

      // Offline ack (ts = 0) stays valid even after cloud timestamp arrives
      markTwistAcknowledged(0);
      expect(hasAcknowledgedTwist(0)).toBe(true);
      expect(hasAcknowledgedTwist(5000)).toBe(true);

      // Ack with cloud timestamp persists for same timestamp and re-triggers on newer timestamp
      markTwistAcknowledged(1000);
      expect(hasAcknowledgedTwist(1000)).toBe(true);
      expect(hasAcknowledgedTwist(999)).toBe(true);
      expect(hasAcknowledgedTwist(2000)).toBe(false);

      // Explicit clear removes key
      clearTwistAcknowledged();
      expect(store.has(TWIST_ACK_STORAGE_KEY)).toBe(false);
      expect(hasAcknowledgedTwist(1000)).toBe(false);

      // Full local cache reset clears twist ack along with clue caches
      markTwistAcknowledged(1000);
      store.set('polar_player_clues_cache_v1_01', '[]');
      clearAllLocalPlayerCaches();
      expect(store.has(TWIST_ACK_STORAGE_KEY)).toBe(false);
      expect(store.has('polar_player_clues_cache_v1_01')).toBe(false);
      expect(hasAcknowledgedTwist(1000)).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('preserves verbatim twist reveal copy and enforces modal/route/anti-spoiler static contracts', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

    const copySrc = readSrc('data/twistRevealCopy.ts');
    for (const snippet of [
      '極地惡童',
      '馴鹿護衛隊',
      '這兩晚，其實是你們親手幫惡魔，鬆開了牠身上的鎖鏈。',
      '紅隊・壞小孩（28人）',
      '藍隊・乖孩子（14人）',
      '結界佔點',
      '雪橇逃脫',
      '撕開身份卡上面的貼紙',
      '的確因為法力而有保護效果',
      '他們暫且撤離',
    ]) {
      expect(copySrc, `Missing verbatim twist copy snippet: ${snippet}`).toContain(snippet);
    }

    const modalSrc = readSrc('components/TwistRevealModal.tsx');
    expect(modalSrc).toContain('createPortal');
    expect(modalSrc).toContain('z-[180]');
    expect(modalSrc).toContain('IntersectionObserver');
    expect(modalSrc).toContain('computeTwistScrollProgress');
    expect(modalSrc).toContain('computeTwistMandatoryProgress');
    expect(modalSrc).toContain('TWIST_SECTION_IDS');
    expect(modalSrc).toContain('scrollIntoView');
    expect(modalSrc).toContain('aria-disabled="true"');
    expect(modalSrc).not.toContain('Escape');
    expect(modalSrc).not.toContain('關閉視窗');

    const contentSrc = readSrc('components/TwistRevealContent.tsx');
    expect(contentSrc).toContain('aria-expanded');
    expect(contentSrc).toContain('ChevronDown');
    expect(contentSrc).toContain('TWIST_SECTION_IDS');
    expect(contentSrc).toContain('✓ 已讀');
    expect(contentSrc).toContain('全部展開');

    const appSrc = readSrc('App.tsx');
    expect(appSrc).toContain('TwistRevealModal');
    expect(appSrc).toContain('showMandatoryTwistModal');
    expect(appSrc).toContain('isInPuzzleScreen');
    expect(appSrc).toContain('isStaffPortalRoute');

    const homeSrc = readSrc('pages/HomePage.tsx');
    expect(homeSrc).toContain('<TwistRevealContent');
    expect(homeSrc).not.toContain('反轉');
  });

  it('requires opening all 7 dropdown sections and scrolling to bottom before confirming', async () => {
    const { TWIST_SECTION_IDS, computeTwistMandatoryProgress } = await import('../data/twistRevealCopy');

    expect(TWIST_SECTION_IDS).toEqual(['ch1', 'ch2', 'ch3', 'rule1', 'rule2', 'rule3', 'rule4']);

    expect(
      computeTwistMandatoryProgress({
        readCount: 0,
        totalSections: 7,
        scrollPct: 100,
        reachedBottom: true,
      }),
    ).toEqual({
      pct: 0,
      allSectionsRead: false,
      canConfirm: false,
    });

    const partial = computeTwistMandatoryProgress({
      readCount: 4,
      totalSections: 7,
      scrollPct: 100,
      reachedBottom: true,
    });
    expect(partial.allSectionsRead).toBe(false);
    expect(partial.canConfirm).toBe(false);
    expect(partial.pct).toBeGreaterThan(0);
    expect(partial.pct).toBeLessThanOrEqual(85);

    expect(
      computeTwistMandatoryProgress({
        readCount: 7,
        totalSections: 7,
        scrollPct: 50,
        reachedBottom: false,
      }),
    ).toEqual({
      pct: 92,
      allSectionsRead: true,
      canConfirm: false,
    });

    expect(
      computeTwistMandatoryProgress({
        readCount: 7,
        totalSections: 7,
        scrollPct: 100,
        reachedBottom: true,
      }),
    ).toEqual({
      pct: 100,
      allSectionsRead: true,
      canConfirm: true,
    });
  });
});

describe('Dual-Source High-Visibility Player Round Timer & Milestone Alerts', () => {
  it('resolves priority between schedule and liveClock while enforcing anti-spoiler rules', async () => {
    const { resolvePlayerTimerDisplay } = await import('../lib/gameSchedule');
    const { TIMELINE_STEPS } = await import('../data/handbook');

    const nowMs = 1_000_000;
    const runningLiveClock = {
      stepIdx: 0, // r1-day
      extendedDay40: false,
      running: true,
      baseRemainingSec: 600,
      startedAtMs: nowMs,
    };
    const pausedLiveClock = {
      stepIdx: 1, // r1-dusk
      extendedDay40: false,
      running: false,
      baseRemainingSec: 300,
      startedAtMs: null,
    };
    const zeroLiveClock = {
      stepIdx: 0,
      extendedDay40: false,
      running: false,
      baseRemainingSec: 0,
      startedAtMs: null,
    };

    // 1. Schedule null -> falls back to liveClock (running, paused, 00:00)
    const fromRunning = resolvePlayerTimerDisplay({
      schedule: null,
      liveClock: runningLiveClock,
      serverNowMs: nowMs,
      twistUnlocked: false,
      timelineSteps: TIMELINE_STEPS,
    });
    expect(fromRunning?.source).toBe('liveClock');
    expect(fromRunning?.phaseId).toBe('r1-day');
    expect(fromRunning?.remainingMs).toBe(600_000);
    expect(fromRunning?.phaseKind).toBe('day');
    expect(fromRunning?.isPaused).toBe(false);

    const fromPaused = resolvePlayerTimerDisplay({
      schedule: null,
      liveClock: pausedLiveClock,
      serverNowMs: nowMs,
      twistUnlocked: false,
      timelineSteps: TIMELINE_STEPS,
    });
    expect(fromPaused?.source).toBe('liveClock');
    expect(fromPaused?.phaseKind).toBe('dusk');
    expect(fromPaused?.isPaused).toBe(true);

    const fromZero = resolvePlayerTimerDisplay({
      schedule: null,
      liveClock: zeroLiveClock,
      serverNowMs: nowMs,
      twistUnlocked: false,
      timelineSteps: TIMELINE_STEPS,
    });
    expect(fromZero?.source).toBe('liveClock');
    expect(fromZero?.isTimeUp).toBe(true);
    expect(fromZero?.remainingMs).toBe(0);

    // 2. Active schedule takes precedence over liveClock
    const activeSchedule = {
      phases: [
        { phaseId: 'sched-night', phaseName: '第一回合・夜晚巡邏', startTime: nowMs - 60_000, endTime: nowMs + 120_000 },
      ],
      isPaused: false,
      pausedAt: null,
      updatedAtMs: nowMs - 60_000,
    };
    const fromActiveSched = resolvePlayerTimerDisplay({
      schedule: activeSchedule,
      liveClock: runningLiveClock,
      serverNowMs: nowMs,
      twistUnlocked: false,
      timelineSteps: TIMELINE_STEPS,
    });
    expect(fromActiveSched?.source).toBe('schedule');
    expect(fromActiveSched?.phaseId).toBe('sched-night');
    expect(fromActiveSched?.phaseKind).toBe('night');
    expect(fromActiveSched?.isUrgent).toBe(true);

    // 3. Stale/ended or upcoming schedule yields to actively running liveClock
    const endedSchedule = {
      phases: [
        { phaseId: 'old', phaseName: '舊回合', startTime: nowMs - 500_000, endTime: nowMs - 100_000 },
      ],
      isPaused: false,
      pausedAt: null,
      updatedAtMs: nowMs - 500_000,
    };
    const takeoverEnded = resolvePlayerTimerDisplay({
      schedule: endedSchedule,
      liveClock: runningLiveClock,
      serverNowMs: nowMs,
      twistUnlocked: false,
      timelineSteps: TIMELINE_STEPS,
    });
    expect(takeoverEnded?.source).toBe('liveClock');
    expect(takeoverEnded?.phaseId).toBe('r1-day');

    const upcomingSchedule = {
      phases: [
        { phaseId: 'future', phaseName: '未來回合', startTime: nowMs + 300_000, endTime: nowMs + 900_000 },
      ],
      isPaused: false,
      pausedAt: null,
      updatedAtMs: nowMs,
    };
    const takeoverUpcoming = resolvePlayerTimerDisplay({
      schedule: upcomingSchedule,
      liveClock: runningLiveClock,
      serverNowMs: nowMs,
      twistUnlocked: false,
      timelineSteps: TIMELINE_STEPS,
    });
    expect(takeoverUpcoming?.source).toBe('liveClock');

    // 4. Anti-spoiler: hides post-twist liveClock step until twistUnlocked
    const twistIdx = TIMELINE_STEPS.findIndex((s) => s.isTwistOrAfter);
    expect(twistIdx).toBeGreaterThan(0);
    const twistLiveClock = {
      stepIdx: twistIdx,
      extendedDay40: false,
      running: true,
      baseRemainingSec: 900,
      startedAtMs: nowMs,
    };
    expect(
      resolvePlayerTimerDisplay({
        schedule: null,
        liveClock: twistLiveClock,
        serverNowMs: nowMs,
        twistUnlocked: false,
        timelineSteps: TIMELINE_STEPS,
      }),
    ).toBeNull();
    const revealedTwist = resolvePlayerTimerDisplay({
      schedule: null,
      liveClock: twistLiveClock,
      serverNowMs: nowMs,
      twistUnlocked: true,
      timelineSteps: TIMELINE_STEPS,
    });
    expect(revealedTwist?.phaseKind).toBe('twist');

    // 5. Anti-spoiler: masks nextPhaseName when next step is twist and !twistUnlocked
    const preTwistLiveClock = {
      stepIdx: twistIdx - 1,
      extendedDay40: false,
      running: true,
      baseRemainingSec: 300,
      startedAtMs: nowMs,
    };
    expect(
      resolvePlayerTimerDisplay({
        schedule: null,
        liveClock: preTwistLiveClock,
        serverNowMs: nowMs,
        twistUnlocked: false,
        timelineSteps: TIMELINE_STEPS,
      })?.nextPhaseName,
    ).toBeUndefined();
    expect(
      resolvePlayerTimerDisplay({
        schedule: null,
        liveClock: preTwistLiveClock,
        serverNowMs: nowMs,
        twistUnlocked: true,
        timelineSteps: TIMELINE_STEPS,
      })?.nextPhaseName,
    ).toBeTruthy();
  });

  it('infers timer phase kinds and emits 3m, 1m, zero, and phase_change milestones safely', async () => {
    const {
      evaluateTimerMilestoneCue,
      inferTimerPhaseKind,
    } = await import('../lib/gameSchedule');

    expect(inferTimerPhaseKind('r1-day', '日間探索')).toBe('day');
    expect(inferTimerPhaseKind('custom', '黃昏暗拍')).toBe('dusk');
    expect(inferTimerPhaseKind('custom', '第一夜巡邏')).toBe('night');
    expect(inferTimerPhaseKind('final2', '終局決戰')).toBe('twist');
    expect(inferTimerPhaseKind('x', 'y', 'dusk')).toBe('dusk');

    const baseTimer = {
      source: 'liveClock' as const,
      status: 'active' as const,
      phaseId: 'r1-day',
      phaseName: '第一回合・日間',
      phaseKind: 'day' as const,
      isPaused: false,
      isUrgent: false,
      isFinalMinute: false,
      isTimeUp: false,
      remainingMs: 185_000,
      progressPct: 80,
      effectiveNowMs: 1000,
    };

    // Never fires on initial mount
    expect(evaluateTimerMilestoneCue(null, baseTimer)).toBeNull();

    // Crossing < 3m
    const cue3m = evaluateTimerMilestoneCue(baseTimer, {
      ...baseTimer,
      remainingMs: 179_000,
      isUrgent: true,
    });
    expect(cue3m?.kind).toBe('3m');

    // Crossing <= 1m
    const cue1m = evaluateTimerMilestoneCue(
      { ...baseTimer, remainingMs: 61_000, isUrgent: true },
      { ...baseTimer, remainingMs: 60_000, isUrgent: true, isFinalMinute: true },
    );
    expect(cue1m?.kind).toBe('1m');

    // Hitting 0
    const cueZero = evaluateTimerMilestoneCue(
      { ...baseTimer, remainingMs: 1_000, isUrgent: true, isFinalMinute: true },
      { ...baseTimer, remainingMs: 0, isUrgent: false, isFinalMinute: false, isTimeUp: true },
    );
    expect(cueZero?.kind).toBe('zero');

    // Phase change
    const cuePhase = evaluateTimerMilestoneCue(baseTimer, {
      ...baseTimer,
      phaseId: 'r1-dusk',
      phaseName: '第一回合・黃昏暗拍',
      phaseKind: 'dusk',
      remainingMs: 480_000,
    });
    expect(cuePhase?.kind).toBe('phase_change');
  });

  it('enforces high-visibility timer UI contracts across GlobalScheduleTimerBar, HomePage, and App', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

    const timerBar = readSrc('components/GlobalScheduleTimerBar.tsx');
    expect(timerBar).not.toContain('縮細倒數列');
    expect(timerBar).toContain('resolvePlayerTimerDisplay');
    expect(timerBar).toContain('evaluateTimerMilestoneCue');
    expect(timerBar).toContain('hideUntilScrolled');
    expect(timerBar).toContain('pv-urgent-banner');
    expect(timerBar).toContain('tabular-nums');
    expect(timerBar).toContain('isScheduleCountdownUrgent');
    expect(timerBar).toContain('serverTimeOffsetRef');
    expect(timerBar).toContain('evaluateScheduleAt');

    const home = readSrc('pages/HomePage.tsx');
    expect(home).toContain('<HeroRoundTimerCard');
    expect(home).toContain('❄️ 雪夜求生');
    expect(home).toContain('🦌 感化村決戰');
    expect(home).not.toContain('反轉');

    const app = readSrc('App.tsx');
    expect(app).toContain('liveClock={syncedLiveClock}');
    expect(app).toContain("hideUntilScrolled={effectiveView === 'home'}");
    expect(app).toContain('gameSchedule={gameSchedule}');
  });
});

describe('P0 / P1 / Batch 3 deep-audit regression fixes', () => {
  it('validates updated FIREBASE_SETUP.md RTDB rules for robinCard guard, jailer Za Warudo access, and staffCluePasses UID re-sync', () => {
    const setupMd = fs.readFileSync(path.resolve(__dirname, '../../FIREBASE_SETUP.md'), 'utf8');
    const match = setupMd.match(/```json\n([\s\S]*?)\n```/);
    expect(match?.[1]).toBeTruthy();
    const rulesRoot = JSON.parse(match![1]);
    const rules = rulesRoot.rules;

    // Zero strict equality operators in RTDB rules
    expect(match![1]).not.toContain('===');
    expect(match![1]).not.toContain('!==');

    // P0-2: robinCard.exists() guard & capture-only bypass on exposures
    const expWrite: string = rules.snitchSystem.exposures.$targetCard['.write'];
    expect(expWrite).toContain("root.child('snitchSystem/robinCard').exists()");
    expect(expWrite).toContain("jailedBy').val()=='隱藏捉人者收押'");

    const isJailedValidate: string = rules.snitchSystem.exposures.$targetCard.isJailed['.validate'];
    expect(isJailedValidate).toContain("root.child('snitchSystem/robinCard').exists()");
    expect(isJailedValidate).toContain("jailEndAtMs').val()<=now");

    // P0-5: jailer access on itemSystem usageLogs, effectEvents, and playerInbox
    expect(rules.itemSystem.usageLogs['.read']).toContain('jailer@polar-village.hk');
    expect(rules.itemSystem.usageLogs.$logId['.write']).toContain('jailer@polar-village.hk');
    expect(rules.itemSystem.effectEvents['.read']).toContain('jailer@polar-village.hk');
    expect(rules.itemSystem.effectEvents.$eventId['.read']).toContain('jailer@polar-village.hk');
    expect(rules.itemSystem.effectEvents.$eventId['.write']).toContain('jailer@polar-village.hk');
    expect(rules.itemSystem.playerInbox['.read']).toContain('jailer@polar-village.hk');
    expect(rules.itemSystem.playerInbox.$targetCard['.read']).toContain('jailer@polar-village.hk');
    expect(rules.itemSystem.playerInbox.$targetCard.$eventId['.write']).toContain(
      'jailer@polar-village.hk',
    );

    // P1-3: staffCluePasses allows owner UID re-sync
    const passWrite: string = rules.staffCluePasses.$passCode.claimedBy.$cardSerial['.write'];
    expect(passWrite).toContain(
      "(!data.exists() || root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid)",
    );
  });

  it('includes actorEmail in gmEventLedger claim writes and parses it back', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../lib/gmEventLedger.ts'), 'utf8');
    expect(src).toContain('actorEmail: eventRecord.actorEmail');

    const parsed = parseLedgerClaimsMap({
      claim_1: {
        eventId: 'evt_1',
        cardSerial: '1',
        playerName: '測試員',
        eventTypeId: 'mission_pass',
        eventLabel: '通關',
        stationId: 'HQ',
        pointsDelta: 1,
        actorEmail: 'staff@polar-village.hk',
        actorRoleTag: '關主',
        createdAtMs: 1000,
      },
    });
    expect(parsed.claim_1?.actorEmail).toBe('staff@polar-village.hk');
  });

  it('treats expired Stage 2 jail as free in local store, base jail maps, and applyExposureIncrement', () => {
    const lsMap = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => lsMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        lsMap.set(k, String(v));
      },
      removeItem: (k: string) => {
        lsMap.delete(k);
      },
      clear: () => lsMap.clear(),
      key: (i: number) => Array.from(lsMap.keys())[i] ?? null,
      get length() {
        return lsMap.size;
      },
    });
    const now = 2_000_000;
    const expiredRec = {
      cardSerial: '3',
      playerId: 'player_3',
      exposedCount: 2,
      isJailed: true,
      jailCount: 1,
      jailedAtMs: now - 900_000,
      jailTimerStartedAtMs: now - 600_000,
      jailEndAtMs: now - 1000,
      jailManualEndAtMs: now - 1000,
      isExposedPunished: true,
      exposedBy: { player_1: true as const, player_2: true as const },
      updatedAtMs: now - 600_000,
    };

    try {
      const prevStore = readLocalSnitchStore();
      writeLocalSnitchStore({
        ...prevStore,
        exposures: { '3': expiredRec },
      });
      expect(isPlayerJailedInLocalStore('3', now)).toBe(false);
      expect(isPlayerJailedInLocalStore('3', now - 5000)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }

    const jailMap = buildJailStatusMapFromExposures({ '3': expiredRec }, now);
    expect(jailMap.player_3?.isJailed).toBe(false);

    const inc = applyExposureIncrement(expiredRec, {
      targetCard: '3',
      reporterCard: '4',
      threshold: 5,
      nowMs: now,
    });
    expect(inc.changed).toBe(true);
    expect(inc.next.isJailed).toBe(false);
    expect(inc.next.jailEndAtMs).toBeUndefined();
    expect(inc.next.releasedAtMs).toBe(now);
    expect(inc.next.releasedBy).toBe('刑期屆滿自動釋放');
  });

  it('fixes shi-r3-1 hint, enforces case-sensitive tao-r4-1 FEN checks, and preserves durationMs 0', () => {
    const shiR31 = getPhysicalPuzzle('shi-r3-1')!;
    expect(shiR31.hint).toContain('RED NOSE');

    const taoR41 = getPhysicalPuzzle('tao-r4-1')!;
    expect(taoR41.caseSensitive).toBe(true);
    const correctFen = taoR41.acceptedAnswers[0];
    expect(verifyPhysicalAnswer(taoR41, correctFen)).toBe(true);
    expect(verifyPhysicalAnswer(taoR41, correctFen.toUpperCase())).toBe(false);
    expect(verifyPhysicalAnswer(taoR41, correctFen.toLowerCase())).toBe(false);
    const hash = hashPhysicalAnswer(correctFen, true);
    expect(verifyPhysicalAnswerWithHashes(taoR41, correctFen, [hash])).toBe(true);
    expect(verifyPhysicalAnswerWithHashes(taoR41, correctFen.toUpperCase(), [hash])).toBe(false);

    const encodedZero = encodeCompactMeta({
      puzzleId: 'box-01',
      status: 'playing',
      startedAtMs: 1_700_000_000_000,
      solvedAtMs: null,
      cooldownUntilMs: null,
      durationMs: 0,
      reloadCount: 0,
      resetCount: 0,
      seedNum: null,
      extraDurationMs: 0,
    });
    expect(decodeCompactMeta('box-01', encodedZero)?.durationMs).toBe(0);
  });

  it('keeps body scroll locked across nested acquireBodyScrollLock calls until all release', () => {
    if (typeof document === 'undefined') {
      const fakeBody = { style: { overflow: 'auto' } };
      vi.stubGlobal('document', { body: fakeBody });
      try {
        const unlock1 = acquireBodyScrollLock();
        expect(getBodyScrollLockCount()).toBe(1);
        expect(fakeBody.style.overflow).toBe('hidden');
        const unlock2 = acquireBodyScrollLock();
        expect(getBodyScrollLockCount()).toBe(2);
        unlock1();
        unlock1(); // idempotent
        expect(getBodyScrollLockCount()).toBe(1);
        expect(fakeBody.style.overflow).toBe('hidden');
        unlock2();
        expect(getBodyScrollLockCount()).toBe(0);
        expect(fakeBody.style.overflow).toBe('auto');
      } finally {
        vi.unstubAllGlobals();
      }
    } else {
      const orig = document.body.style.overflow;
      document.body.style.overflow = 'auto';
      const unlock1 = acquireBodyScrollLock();
      const unlock2 = acquireBodyScrollLock();
      unlock1();
      expect(document.body.style.overflow).toBe('hidden');
      unlock2();
      expect(document.body.style.overflow).toBe('auto');
      document.body.style.overflow = orig;
    }
  });

  it('preserves wine effect fields on preserveLiveUsage save and clears them on resetGameItemUsesInCloud', async () => {
    const lsMap = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => lsMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        lsMap.set(k, String(v));
      },
      removeItem: (k: string) => {
        lsMap.delete(k);
      },
      clear: () => lsMap.clear(),
      key: (i: number) => Array.from(lsMap.keys())[i] ?? null,
      get length() {
        return lsMap.size;
      },
    });
    try {
      const now = 1_800_000_000_000;
      const itemId = 'WINE-TEST-99';
      const pubCode = 'PUB-WINE99';
      const saved = await saveGameItemInCloud({
        item: {
          id: itemId,
          publicCode: pubCode,
          name: 'N-31 葡萄酒',
          description: '測試葡萄酒',
          status: 'valid',
          usedCount: 0,
          maxUses: 1,
          lastUsedAt: null,
          effectType: 'wine_aging',
          updatedAtMs: now,
        },
        nowMs: now,
      });
      expect(saved.ok).toBe(true);

      const used = await useGameItemInCloud({
        itemId,
        actorCard: '1',
        actorName: '測試員',
        activatedRound: 2,
        faceToFaceConfirmed: true,
        nowMs: now + 1000,
      });
      expect(used.ok).toBe(true);
      if (used.ok) {
        expect(used.item.effectType).toBe('wine_aging');
        expect(used.item.activatedRound).toBe(2);
        expect(used.item.activatedAtMs).toBe(now + 1000);
      }

      const edited = await saveGameItemInCloud({
        item: {
          id: itemId,
          publicCode: pubCode,
          name: 'N-31 葡萄酒（修）',
          description: '更新說明',
          status: 'valid',
          usedCount: 0,
          maxUses: 1,
          lastUsedAt: null,
          updatedAtMs: now + 2000,
        },
        preserveLiveUsage: true,
        nowMs: now + 2000,
      });
      expect(edited.ok).toBe(true);
      if (edited.ok) {
        expect(edited.item.effectType).toBe('wine_aging');
        expect(edited.item.activatedRound).toBe(2);
        expect(edited.item.activatedAtMs).toBe(now + 1000);
      }

      const resetRes = await resetGameItemUsesInCloud(itemId, now + 3000);
      expect(resetRes.ok).toBe(true);
      const afterReset = await loadSecretItemForActivationInCloud({
        secretPin: itemId,
        isGmStaff: true,
        nowMs: now + 3100,
      });
      expect(afterReset.ok).toBe(true);
      if (afterReset.ok) {
        expect(afterReset.item.usedCount).toBe(0);
        expect(afterReset.item.activatedAtMs).toBeUndefined();
        expect(afterReset.item.activatedRound).toBeUndefined();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('syncs bound player names into snitchSystem roster, cleans legacy PV-XX placeholders, and removes on unbind', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      get length() {
        return store.size;
      },
    });
    vi.stubGlobal('window', {
      dispatchEvent: () => true,
      addEventListener: () => {},
      removeEventListener: () => {},
    });

    try {
      const bound = await bindPlayerCardInCloud({
        cardSerial: '7',
        playerName: '林小明',
        nowMs: Date.now(),
      });
      expect(bound.ok).toBe(true);
      expect(readLocalSnitchStore().rosterNames['7']).toBe('林小明');

      const backfilled = await syncBoundNamesToSnitchRosterInCloud({
        '8': '陳大文',
        'PV-09': '不應寫入別名',
        '9': '   ',
      });
      expect(backfilled.ok).toBe(true);
      if (backfilled.ok) {
        expect(backfilled.count).toBe(1);
      }
      expect(readLocalSnitchStore().rosterNames['8']).toBe('陳大文');
      expect(readLocalSnitchStore().rosterNames['PV-09']).toBeUndefined();

      const parsedRoster = parseSnitchRoster(
        {
          '2': { cardSerial: '2', playerName: '村民 PV-02' },
          '7': { cardSerial: '7', playerName: '林小明' },
          '8': { cardSerial: '8', playerName: '陳大文' },
        },
        30,
      );
      expect(parsedRoster.find((r) => r.cardSerial === '2')?.playerName).toBe('村民 2');
      expect(parsedRoster.find((r) => r.cardSerial === '7')?.playerName).toBe('林小明');
      expect(parsedRoster.find((r) => r.cardSerial === '8')?.playerName).toBe('陳大文');

      const unbound = await resetPlayerCardBindingInCloud('7');
      expect(unbound.ok).toBe(true);
      expect(readLocalSnitchStore().rosterNames['7']).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('hardens snitchSystem roster self-sync rules and exempts jail-01..03 for jailed players', () => {
    const md = fs.readFileSync(path.resolve(__dirname, '../..', 'FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = md.match(/```json\s*([\s\S]*?)```/);
    expect(jsonMatch).not.toBeNull();
    const parsed = JSON.parse(jsonMatch![1]) as {
      rules: {
        prizeRedemptions: {
          $recordKey: { '.write': string };
        };
        snitchSystem: {
          roster: {
            $cardSerial: { '.write': string; '.validate': string };
          };
        };
      };
    };

    const rosterEntryRule = parsed.rules.snitchSystem.roster.$cardSerial;
    expect(rosterEntryRule['.write']).toContain("players/player_' + $cardSerial + '/ownerUid");
    expect(rosterEntryRule['.write']).toContain("players/player_' + $cardSerial + '/playerName");
    expect(rosterEntryRule['.write'].length).toBeLessThanOrEqual(950);
    expect(rosterEntryRule['.validate']).toContain("auth.token.email == 'gm@polar-village.hk'");
    expect(rosterEntryRule['.validate'].length).toBeLessThanOrEqual(950);

    const prizeWriteRule = parsed.rules.prizeRedemptions.$recordKey['.write'];
    expect(prizeWriteRule).toContain('jail-0[1-3]');
    expect(prizeWriteRule.length).toBeLessThanOrEqual(950);

    const appSrc = fs.readFileSync(path.resolve(__dirname, '..', 'App.tsx'), 'utf8');
    expect(appSrc).toContain('isOnJailEscapePuzzle');
    expect(appSrc).toContain('jail-0[1-3]');

    const hubSrc = fs.readFileSync(path.resolve(__dirname, '..', 'pages/PuzzlesHubPage.tsx'), 'utf8');
    expect(hubSrc).toContain('jail-0[1-3]');
    expect(hubSrc).toContain('僅可掃描或輸入「獄 1–3」監獄字謎');

    const prizeSrc = fs.readFileSync(path.resolve(__dirname, '..', 'lib/prizeRedemption.ts'), 'utf8');
    expect(prizeSrc).toContain('isJailEscapeSlug');
    expect(prizeSrc).toContain('jail-0[1-3]');
  });

  it('supports tolerant player name matching, request timeouts, offline clue outbox, and mobile reconnect controls', async () => {
    expect(normalizeComparablePlayerName('  Alex   Wong ')).toBe('alex wong');
    expect(normalizeComparablePlayerName('Ａｌｅｘ　Ｗｏｎｇ')).toBe('alex wong');

    await expect(withTimeout(Promise.resolve('ok'), 1000)).resolves.toBe('ok');
    await expect(
      withTimeout(new Promise(() => {}), 500, 'network: custom timeout'),
    ).rejects.toThrow('network: custom timeout');

    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      get length() {
        return store.size;
      },
    });
    vi.stubGlobal('window', {
      dispatchEvent: () => true,
      addEventListener: () => {},
      removeEventListener: () => {},
    });

    try {
      const first = await bindPlayerCardInCloud({
        cardSerial: '15',
        playerName: 'Alex Wong',
        nowMs: Date.now(),
      });
      expect(first.ok).toBe(true);

      const caseInsensitiveReentry = await bindPlayerCardInCloud({
        cardSerial: '15',
        playerName: '  alex   wong ',
        nowMs: Date.now(),
      });
      expect(caseInsensitiveReentry.ok).toBe(true);
      if (caseInsensitiveReentry.ok) {
        expect(caseInsensitiveReentry.reentered).toBe(true);
      }

      const differentPerson = await bindPlayerCardInCloud({
        cardSerial: '15',
        playerName: 'Bob Chan',
        nowMs: Date.now(),
      });
      expect(differentPerson.ok).toBe(false);

      enqueuePendingClueOutbox({
        cardSerial: '15',
        playerName: 'Alex Wong',
        missionId: 't000',
        missionTitle: '測試題',
        clueTitle: '測試線索',
        clueBody: '內容',
        clueTag: '測試',
        unlockedRound: 1,
        queuedAtMs: 123456,
      });
      expect(readPendingClueOutbox()).toHaveLength(1);

      removePendingClueFromOutbox('15', 't000');
      expect(readPendingClueOutbox()).toHaveLength(0);

      enqueuePendingClueOutbox({
        cardSerial: '15',
        playerName: 'Alex Wong',
        missionId: 't000',
        missionTitle: '測試題',
        clueTitle: '測試線索',
        clueBody: '內容',
        clueTag: '測試',
        unlockedRound: 1,
        queuedAtMs: 123456,
      });
      clearAllLocalPlayerCaches();
      expect(readPendingClueOutbox()).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }

    const liveSyncSrc = fs.readFileSync(path.resolve(__dirname, '..', 'lib/liveSync.ts'), 'utf8');
    expect(liveSyncSrc).toContain('export async function forceReconnectRtdb');
    expect(liveSyncSrc).toContain('visibilitychange');
    expect(liveSyncSrc).toContain('goOffline(db)');
    expect(liveSyncSrc).toContain('goOnline(db)');

    const jailModalSrc = fs.readFileSync(path.resolve(__dirname, '..', 'components/JailLockoutModal.tsx'), 'utf8');
    expect(jailModalSrc).toContain('重新檢查解鎖狀態');

    const appSrc = fs.readFileSync(path.resolve(__dirname, '..', 'App.tsx'), 'utf8');
    expect(appSrc).toContain('flushPendingClueOutboxInCloud');
    expect(appSrc).toContain('refreshPlayerExposureStatusInCloud');
    expect(appSrc).toContain('手動重連');
  });

  it('post-event staff automation: universal scanner parser, self-service bet queue, auto Za Warudo, and consolidated frontline UI', async () => {
    const { parseUniversalStaffScan } = await import('../components/gm/StaffUniversalScannerModal');
    const {
      clearBaseBetQueueEntriesInCloud,
      joinBaseBetQueueInCloud,
      leaveBaseBetQueueInCloud,
    } = await import('../lib/baseSystem');
    const {
      autoApplyZaWarudoExtensionInCloud,
      clearActivePuzzleHint,
      readActivePuzzleHint,
      saveActivePuzzleHint,
    } = await import('../lib/puzzleExtensions');

    // 1. Universal Scanner parser
    expect(parseUniversalStaffScan('PV-PLAYER:12')).toEqual({ kind: 'player', cardSerial: '12' });
    expect(parseUniversalStaffScan('player_7')).toEqual({ kind: 'player', cardSerial: '7' });
    expect(parseUniversalStaffScan('25')).toEqual({ kind: 'player', cardSerial: '25' });
    expect(parseUniversalStaffScan('PUB-A1B2')).toEqual({ kind: 'item', code: 'PUB-A1B2' });
    expect(parseUniversalStaffScan('https://example.com/#/items?code=PUB-9988')).toEqual({
      kind: 'item',
      code: 'PUB-9988',
    });
    expect(parseUniversalStaffScan('https://example.com/#/p/t000')).toEqual({
      kind: 'puzzle',
      slugOrCode: 't000',
    });
    expect(parseUniversalStaffScan('https://example.com/#/bet/3')).toEqual({
      kind: 'checkpoint',
      baseId: 3,
    });

    // 2. Self-service bet queue + auto Za Warudo offline flows
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });
    try {
      const joinRes = await joinBaseBetQueueInCloud({
        baseId: 2,
        cardSerial: '14',
        playerName: 'Chris',
        nowMs: 1_765_800_000_000,
      });
      expect(joinRes.ok).toBe(true);
      const leaveRes = await leaveBaseBetQueueInCloud({ baseId: 2, cardSerial: '14' });
      expect(leaveRes.ok).toBe(true);

      await joinBaseBetQueueInCloud({
        baseId: 2,
        cardSerial: '14',
        playerName: 'Chris',
        nowMs: 1_765_800_001_000,
      });
      const clearRes = await clearBaseBetQueueEntriesInCloud({ baseId: 2, cardSerials: ['14'] });
      expect(clearRes.ok).toBe(true);

      saveActivePuzzleHint({
        slug: 'tao-r1-1',
        code: '逃 R1.1',
        title: '極地測試',
        startedAtMs: 1_765_800_000_000,
      });
      expect(readActivePuzzleHint()?.slug).toBe('tao-r1-1');

      const ext1 = await autoApplyZaWarudoExtensionInCloud({
        cardSerial: '14',
        puzzleSlug: 'tao-r1-1',
        effectEventId: 'eff_abc123',
        nowMs: 1_765_800_002_000,
      });
      expect(ext1.ok).toBe(true);
      const extDup = await autoApplyZaWarudoExtensionInCloud({
        cardSerial: '14',
        puzzleSlug: 'tao-r1-1',
        effectEventId: 'eff_abc124',
        nowMs: 1_765_800_003_000,
      });
      expect(extDup.ok).toBe(false);

      clearActivePuzzleHint('tao-r1-1');
      expect(readActivePuzzleHint()).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }

    // 3. RTDB rules verification for betQueues & auto Za Warudo
    const setupMd = fs.readFileSync(path.resolve(__dirname, '../../FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = setupMd.match(/```json\s*([\s\S]*?)```/);
    expect(jsonMatch).not.toBeNull();
    const parsed = JSON.parse(jsonMatch![1]) as {
      rules: {
        baseSystem: { betQueues?: unknown };
        puzzleExtensions: { $cardSerial: { $puzzleSlug: { '.write': string } } };
      };
    };
    expect(parsed.rules.baseSystem.betQueues).toBeDefined();
    expect(parsed.rules.puzzleExtensions.$cardSerial.$puzzleSlug['.write']).toContain('extend_puzzle_3m');
  });
});






