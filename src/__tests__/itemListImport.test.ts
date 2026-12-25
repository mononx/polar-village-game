import { beforeEach, describe, expect, it } from 'vitest';
import { POLAR_VILLAGE_ITEM_LIST } from '../data/polarVillageItemList';
import {
  normalizePublicLookupCode,
  readLocalFallbackItemsMap,
  TESTING_GAME_ITEMS,
  writeLocalFallbackItemsMap,
  type GameItemRecord,
} from '../lib/itemSystem';
import {
  cleanupOrphanPublicCodesInCloud,
  importPolarVillageItemListInCloud,
} from '../lib/itemSystemGm';

class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  clear(): void {
    this.store.clear();
  }
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: new MemoryStorage(),
    configurable: true,
    writable: true,
  });
});

const ID_RE = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;

describe('POLAR_VILLAGE_ITEM_LIST snapshot（《極地山村》道具清單明細・方案 A）', () => {
  it('包含 296 張唯一且符合規則格式的實體道具卡', () => {
    expect(POLAR_VILLAGE_ITEM_LIST).toHaveLength(296);
    const ids = new Set(POLAR_VILLAGE_ITEM_LIST.map((i) => i.id));
    const pubs = new Set(POLAR_VILLAGE_ITEM_LIST.map((i) => i.publicCode));
    expect(ids.size).toBe(296);
    expect(pubs.size).toBe(296);
    for (const item of POLAR_VILLAGE_ITEM_LIST) {
      expect(ID_RE.test(item.id)).toBe(true);
      expect(ID_RE.test(item.publicCode)).toBe(true);
      expect(item.name.length).toBeGreaterThanOrEqual(1);
      expect(item.name.length).toBeLessThanOrEqual(80);
      expect(item.description.length).toBeLessThanOrEqual(320);
      expect(item.status).toBe('valid');
      expect(item.usedCount).toBe(0);
      expect(item.maxUses).toBeGreaterThanOrEqual(1);
      expect(item.maxUses).toBeLessThanOrEqual(99);
      // 新版道具模型已無持有者欄位
      expect((item as unknown as Record<string, unknown>)['ownerId']).toBeUndefined();
    }
  });

  it('方案 A 公開碼流水號、修正後私碼與 maxUses／effectType 映射正確', () => {
    const byId = new Map(POLAR_VILLAGE_ITEM_LIST.map((i) => [i.id, i]));
    expect(byId.get('K7M4P9')?.publicCode).toBe('N01-1');
    expect(byId.get('X3V8N2')?.publicCode).toBe('N01-2');
    expect(byId.get('X3V8N2')?.maxUses).toBe(1);
    // 已解除撞碼的 N-16 與 N-17
    expect(byId.get('K6N35S')?.name).toBe('薑餅');
    expect(byId.get('K6L2Y5')?.name).toBe('薑餅');
    expect(byId.get('Y4K8N2')?.name).toBe('強制交易');
    expect(byId.get('V8C2W6')?.name).toBe('強制交易');
    // 仍跳過空白 L-09 (#292)
    expect(byId.get('T5B2W6')).toBeUndefined();
    // R-16 熟客折價券：永久持有 (99)
    expect(byId.get('P4N2W6')?.publicCode).toBe('R16-2');
    expect(byId.get('P4N2W6')?.maxUses).toBe(99);
    // L-08 fallback 名稱
    expect(byId.get('H9R8N2')?.name).toBe('村莊軼聞');
    expect(byId.get('H9R8N2')?.maxUses).toBe(99);
    // N-30 砸瓦魯多 (5 張) & N-31 葡萄酒 (3 張)
    expect(POLAR_VILLAGE_ITEM_LIST.filter((i) => i.effectType === 'extend_puzzle_3m')).toHaveLength(5);
    expect(POLAR_VILLAGE_ITEM_LIST.filter((i) => i.effectType === 'wine_aging')).toHaveLength(3);
    expect(POLAR_VILLAGE_ITEM_LIST.filter((i) => i.maxUses === 99)).toHaveLength(26);
    expect(POLAR_VILLAGE_ITEM_LIST.filter((i) => i.maxUses === 1)).toHaveLength(270);
  });

  it('不撞現有內建測試／示範道具的 id 或公開碼', () => {
    const builtin = new Set<string>();
    for (const item of TESTING_GAME_ITEMS) {
      builtin.add(item.id);
      builtin.add(item.publicCode);
    }
    for (const pair of [
      ['ITEM-ONCE-01', 'PUB-ONCE-01'],
      ['ITEM-MULTI-05', 'PUB-MULTI-05'],
      ['ITEM-USED-02', 'PUB-USED-02'],
    ]) {
      builtin.add(pair[0]);
      builtin.add(pair[1]);
    }
    for (const item of POLAR_VILLAGE_ITEM_LIST) {
      expect(builtin.has(item.id)).toBe(false);
      expect(builtin.has(item.publicCode)).toBe(false);
    }
  });

  it('免輸入橫線查詢：normalizePublicLookupCode 零撞碼且相容含橫線與測試碼', () => {
    expect(normalizePublicLookupCode('n011')).toBe('N01-1');
    expect(normalizePublicLookupCode('N1610')).toBe('N16-10');
    expect(normalizePublicLookupCode('N1638')).toBe('N16-38');
    expect(normalizePublicLookupCode('N01-1')).toBe('N01-1');
    expect(normalizePublicLookupCode('TEST-ITEM-01')).toBe('TEST-ITEM-01');
    expect(normalizePublicLookupCode('PUB-ONCE-01')).toBe('PUB-ONCE-01');

    const seen = new Set<string>();
    for (const item of POLAR_VILLAGE_ITEM_LIST) {
      const noDash = item.publicCode.replace(/-/g, '');
      expect(seen.has(noDash)).toBe(false);
      seen.add(noDash);
      expect(normalizePublicLookupCode(noDash)).toBe(item.publicCode);
    }
  });
});

describe('importPolarVillageItemListInCloud（單機 local fallback 路徑）', () => {
  it('首次執行匯入全部 296 張並蓋 timestamp', async () => {
    const res = await importPolarVillageItemListInCloud(1_800_000_000_000);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.created).toBe(296);
    expect(res.skipped).toBe(0);
    expect(res.conflicts).toHaveLength(0);
    expect(res.total).toBe(296);
    const map = readLocalFallbackItemsMap();
    expect(Object.keys(map)).toHaveLength(296);
    expect(map['K7M4P9']?.updatedAtMs).toBe(1_800_000_000_000);
    expect(map['K7M4P9']?.publicCode).toBe('N01-1');
    expect(map['P4N2W6']?.maxUses).toBe(99);
    expect(map['H9R3R5']?.effectType).toBe('extend_puzzle_3m');
    expect(map['K4M8P2']?.effectType).toBe('wine_aging');
  });

  it('冪等：第二次執行 created=0、updated=0、skipped=296', async () => {
    await importPolarVillageItemListInCloud(1_800_000_000_000);
    const res2 = await importPolarVillageItemListInCloud(1_800_000_001_000);
    expect(res2.ok).toBe(true);
    if (!res2.ok) return;
    expect(res2.created).toBe(0);
    expect(res2.updated).toBe(0);
    expect(res2.skipped).toBe(296);
    expect(res2.conflicts).toHaveLength(0);
  });

  it('重跑只刷新描述文本，使用次數與紀錄絕不覆蓋', async () => {
    await importPolarVillageItemListInCloud(1_800_000_000_000);
    const map = readLocalFallbackItemsMap();
    map['K7M4P9'] = {
      ...map['K7M4P9'],
      description: '【舊描述】應該被刷新',
      usedCount: 1,
      lastUsedAt: 1_799_999_999_999,
      lastUsedBy: '7',
    };
    writeLocalFallbackItemsMap(map);
    const res = await importPolarVillageItemListInCloud(1_800_000_004_000);
    if (!res.ok) throw new Error(res.error);
    expect(res.created).toBe(0);
    expect(res.updated).toBe(1);
    expect(res.skipped).toBe(296);
    const after = readLocalFallbackItemsMap();
    expect(after['K7M4P9']?.description).toContain('【指令：');
    expect(after['K7M4P9']?.usedCount).toBe(1);
    expect(after['K7M4P9']?.lastUsedBy).toBe('7');
    expect(after['K7M4P9']?.lastUsedAt).toBe(1_799_999_999_999);
  });

  it('公開碼撞碼：該張不匯入、佔用者維持不動、記入 conflicts', async () => {
    const occupant: GameItemRecord = {
      id: 'OCCUPY-01',
      publicCode: 'N01-1',
      name: '佔位道具',
      description: '先行存在的道具，佔用了公開碼 N01-1',
      status: 'valid',
      usedCount: 0,
      maxUses: 1,
      lastUsedAt: null,
      updatedAtMs: 1,
    };
    writeLocalFallbackItemsMap({ 'OCCUPY-01': occupant });
    const res = await importPolarVillageItemListInCloud(1_800_000_000_000);
    if (!res.ok) throw new Error(res.error);
    expect(res.created).toBe(295);
    expect(res.skipped).toBe(0);
    expect(res.conflicts).toHaveLength(1);
    expect(res.conflicts[0]).toContain('N01-1');
    expect(res.conflicts[0]).toContain('OCCUPY-01');
    const map = readLocalFallbackItemsMap();
    expect(map['K7M4P9']).toBeUndefined();
    expect(Object.keys(map)).toHaveLength(296);
  });

  it('已存在部分道具時只補缺（部分匯入情境）', async () => {
    await importPolarVillageItemListInCloud(1_800_000_000_000);
    const map = readLocalFallbackItemsMap();
    delete map['K7M4P9'];
    delete map['P4N2W6'];
    writeLocalFallbackItemsMap(map);
    const res = await importPolarVillageItemListInCloud(1_800_000_003_000);
    if (!res.ok) throw new Error(res.error);
    expect(res.created).toBe(2);
    expect(res.skipped).toBe(294);
    const after = readLocalFallbackItemsMap();
    expect(after['K7M4P9']?.updatedAtMs).toBe(1_800_000_003_000);
    expect(after['P4N2W6']?.maxUses).toBe(99);
  });

  it('cleanupOrphanPublicCodesInCloud 將舊公開碼 N01 升級為 N01-2 且保留使用紀錄', async () => {
    const legacy: GameItemRecord = {
      id: 'X3V8N2',
      publicCode: 'N01',
      name: '一小袋金幣',
      description: '【指令：舊】',
      status: 'exhausted',
      usedCount: 1,
      maxUses: 1,
      lastUsedAt: 1_799_000_000_000,
      lastUsedBy: '3',
      updatedAtMs: 1,
    };
    writeLocalFallbackItemsMap({ X3V8N2: legacy });
    const res = await cleanupOrphanPublicCodesInCloud(1_800_000_005_000);
    if (!res.ok) throw new Error(res.error);
    expect(res.migratedCount).toBe(1);
    expect(res.removedCodes).toEqual(['N01']);
    const after = readLocalFallbackItemsMap();
    expect(after['X3V8N2']?.publicCode).toBe('N01-2');
    expect(after['X3V8N2']?.usedCount).toBe(1);
    expect(after['X3V8N2']?.lastUsedBy).toBe('3');
  });
});