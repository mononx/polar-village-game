import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildPrizeRecordKey,
  buildRedeemQrPayload,
  generateRedeemToken,
  isValidPrizeRecordKey,
  isValidRedeemToken,
  parseAllPrizeRedemptions,
  parsePrizeRedemptionRecord,
  parseRedeemQrValue,
} from '../lib/prizeRedemption';
import {
  computeSecretScriptCodeHash,
  extractSecretScriptCode,
  isValidSecretCodeHash,
  parsePlayerOwnedSecretScripts,
} from '../lib/secretScripts';
import {
  evaluateTradeConfirmation,
  extractTradeCodeFromScan,
  isValidTradeCodeFormat,
  parseTradesList,
} from '../lib/tradeSystem';
import {
  buildLedgerClaimKey,
  canStaffConfirmPreset,
  computePlayerLedgerPoints,
  LEDGER_EVENT_PRESETS,
} from '../lib/gmEventLedger';
import {
  createDefaultAreaControlState,
  generateAreaLogId,
  parseCloudAreaControl,
} from '../lib/areaControlSync';

describe('Workflow 1: Prize Redemption (redeem_prize.jpg)', () => {
  it('builds valid single (card + puzzle) keys and 8-char unambiguous redeem tokens', () => {
    const key = buildPrizeRecordKey(' pv-03 ', 'yuan-r1-1');
    expect(key).toBe('PV-03__yuan-r1-1');
    expect(isValidPrizeRecordKey(key)).toBe(true);

    const token = generateRedeemToken();
    expect(isValidRedeemToken(token)).toBe(true);
    expect(token).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
  });

  it('builds and parses deep-link QR payloads as well as recordKey:token fallback', () => {
    const payload = buildRedeemQrPayload('PV-03__yuan-r1-1', 'ABCD2345');
    expect(payload).toContain('#/gm?redeem=PV-03__yuan-r1-1&t=ABCD2345');

    expect(parseRedeemQrValue(payload)).toEqual({
      recordKey: 'PV-03__yuan-r1-1',
      redeemToken: 'ABCD2345',
    });
    expect(parseRedeemQrValue('PV-07__tao-r2-1:WXYZ6789')).toEqual({
      recordKey: 'PV-07__tao-r2-1',
      redeemToken: 'WXYZ6789',
    });
  });

  it('parses single and map prize redemption records cleanly', () => {
    const valid = parsePrizeRedemptionRecord('PV-03__yuan-r1-1', {
      recordKey: 'PV-03__yuan-r1-1',
      cardSerial: 'PV-03',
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
      'PV-03__yuan-r1-1': valid,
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

describe('Workflow 3: Two-Party Secret Trade System (transaction_system.jpg)', () => {
  const baseTrade = {
    id: 'tr_test_1',
    code: 'K9M4P2',
    fromCard: 'PV-03',
    fromName: '玩家A',
    fromUid: 'uid-a',
    toCard: 'PV-07',
    toName: '玩家B',
    toUid: 'uid-b',
    propId: 'prop_letter',
    propName: '密函 #1',
    coinsAmount: 5,
    status: 'pending' as const,
    createdAtMs: 1000,
    expiresAtMs: 301000,
  };

  it('completes valid confirmation preserving total coins cleanly', () => {
    const res = evaluateTradeConfirmation({
      trade: baseTrade,
      prop: {
        id: 'prop_letter',
        name: '密函 #1',
        description: '密函',
        holderCard: 'PV-03',
        active: true,
        updatedAtMs: 1000,
      },
      fromWallet: { cardSerial: 'PV-03', coins: 2, updatedAtMs: 1000 },
      toWallet: { cardSerial: 'PV-07', coins: 8, updatedAtMs: 1000 },
      codeEntry: {
        code: 'K9M4P2',
        ownerCard: 'PV-07',
        ownerName: '玩家B',
        ownerUid: 'uid-b',
        createdAtMs: 900,
        expiresAtMs: 301000,
        used: false,
      },
      nowMs: 2000,
    });
    expect(res).toEqual({
      decision: 'complete',
      nextFromCoins: 7,
      nextToCoins: 3,
    });
  });

  it('rejects trade cleanly when prop already transferred, coins insufficient, or code expired', () => {
    const movedProp = evaluateTradeConfirmation({
      trade: baseTrade,
      prop: {
        id: 'prop_letter',
        name: '密函 #1',
        description: '密函',
        holderCard: 'PV-12',
        active: true,
        updatedAtMs: 1500,
      },
      fromWallet: { cardSerial: 'PV-03', coins: 2, updatedAtMs: 1000 },
      toWallet: { cardSerial: 'PV-07', coins: 8, updatedAtMs: 1000 },
      codeEntry: null,
      nowMs: 2000,
    });
    expect(movedProp.decision).toBe('rejected');

    const brokeBuyer = evaluateTradeConfirmation({
      trade: baseTrade,
      prop: {
        id: 'prop_letter',
        name: '密函 #1',
        description: '密函',
        holderCard: 'PV-03',
        active: true,
        updatedAtMs: 1000,
      },
      fromWallet: { cardSerial: 'PV-03', coins: 2, updatedAtMs: 1000 },
      toWallet: { cardSerial: 'PV-07', coins: 4, updatedAtMs: 1000 },
      codeEntry: null,
      nowMs: 2000,
    });
    expect(brokeBuyer.decision).toBe('rejected');

    const expired = evaluateTradeConfirmation({
      trade: baseTrade,
      prop: {
        id: 'prop_letter',
        name: '密函 #1',
        description: '密函',
        holderCard: 'PV-03',
        active: true,
        updatedAtMs: 1000,
      },
      fromWallet: { cardSerial: 'PV-03', coins: 2, updatedAtMs: 1000 },
      toWallet: { cardSerial: 'PV-07', coins: 8, updatedAtMs: 1000 },
      codeEntry: null,
      nowMs: 302000,
    });
    expect(expired.decision).toBe('expired');
  });

  it('extracts trade codes from URLs or short codes and drops malformed trades', () => {
    expect(extractTradeCodeFromScan('https://mononx.github.io/polar-village-game/#/trade/k9m4p2')).toBe(
      'K9M4P2',
    );
    expect(isValidTradeCodeFormat('K9M4P2')).toBe(true);
    expect(parseTradesList({ '0': { status: 'pending' }, tr_valid: baseTrade })).toHaveLength(1);
  });
});

describe('Workflow 4 & 5: GM Event Ledger & Cloud Area Control (gm_sync.jpg & overall_sync.jpg)', () => {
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
    const parsed = parseCloudAreaControl({
      ...def,
      mode: 'meeting',
      barriers: { '1': 99, '2': -99, '3': 0 },
      cpStickers: { '1': 4, '2': 2 },
      decreeFlipId: 3,
      decreeTargetTeam: 'red',
    });
    expect(parsed?.mode).toBe('meeting');
    expect(parsed?.barriers[1]).toBe(5);
    expect(parsed?.barriers[2]).toBe(-5);
    expect(parsed?.decreeFlipId).toBe(3);
    expect(parsed?.totalStickers).toBe(6);
  });
});

describe('Security, Zero-Spoiler & RTDB Rules Contracts Across All 6 Sequence Diagrams', () => {
  it('enforces zero pre-twist spoilers and zero static firebase imports across all new player modules', () => {
    const playerFiles = [
      'lib/playerIdentity.ts',
      'lib/prizeRedemption.ts',
      'lib/secretScripts.ts',
      'components/SecretScriptsPlayerSection.tsx',
      'lib/tradeSystem.ts',
      'pages/TradePage.tsx',
      'pages/CluesPage.tsx',
      'components/NavBar.tsx',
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
        expect(src).not.toContain(kw);
      }
    }

    const gmFiles = [
      'lib/prizeRedemptionGm.ts',
      'lib/secretScriptsGm.ts',
      'lib/tradeSystemGm.ts',
      'lib/gmEventLedger.ts',
      'lib/areaControlSync.ts',
    ];
    for (const rel of gmFiles) {
      const src = fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');
      expect(src).not.toMatch(/^import\s+[^'"]*['"]firebase\//m);
    }
  });

  it('FIREBASE_SETUP.md parses strictly as JSON and hardens all 8 RTDB collections', () => {
    const md = fs.readFileSync(path.resolve(__dirname, '../..', 'FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = md.match(/```json\s*([\s\S]*?)```/);
    expect(jsonMatch).not.toBeNull();
    const parsed = JSON.parse(jsonMatch![1]) as {
      rules: {
        playerBindings: Record<string, unknown>;
        playerScores: { $playerId: { '.write': string } };
        scoreReviews: { officialWinner: { '.write': string } };
        personalPlot: Record<string, unknown>;
        prizeRedemptions: { $recordKey: { '.write': string; '.validate': string } };
        secretScripts: {
          vault: { $codeHash: { '.read': string } };
          claims: { $codeHash: { '.read': string; '.write': string } };
          owners: { $uid: { $codeHash: { '.validate': string } } };
        };
        tradeSystem: { trades: { $tradeId: { '.write': string } } };
        gameLedger: {
          config: Record<string, unknown>;
          claims: { $claimKey: { '.write': string; '.validate': string } };
          playerEvents: { $cardSerial: { '.read': string } };
        };
        areaControl: Record<string, unknown>;
      };
    };

    const r = parsed.rules;
    expect(r.playerBindings).toBeDefined();
    expect(r.playerScores.$playerId['.write']).toContain("verified').val() != true");
    expect(r.scoreReviews.officialWinner['.write']).toBe("auth != null && auth.token.email == 'gm@polar-village.hk'");

    expect(r.prizeRedemptions.$recordKey['.write']).toContain("data.child('status').val() == 'pending'");
    expect(r.prizeRedemptions.$recordKey['.validate']).toContain("newData.child('status').val() == 'redeemed'");

    expect(r.secretScripts.claims.$codeHash['.read']).not.toBe(true);
    expect(r.secretScripts.claims.$codeHash['.write']).toContain('!data.exists()');
    expect(r.secretScripts.owners.$uid.$codeHash['.validate']).toContain('scriptBody');

    expect(r.tradeSystem.trades.$tradeId['.write']).toContain('coinsAmount');
    expect(r.tradeSystem.trades.$tradeId['.write']).not.toContain('===');
    expect(r.tradeSystem.trades.$tradeId['.write']).not.toContain('!==');

    expect(r.gameLedger.claims.$claimKey['.write']).toContain('!data.exists()');
    expect(r.gameLedger.playerEvents.$cardSerial['.read']).toContain('allowPlayerLiveScore');
    expect(r.areaControl).toBeDefined();
  });
});
