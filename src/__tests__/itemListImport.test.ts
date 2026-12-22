import { beforeEach, describe, expect, it } from 'vitest';
import { POLAR_VILLAGE_ITEM_LIST } from '../data/polarVillageItemList';
import {
  readLocalFallbackItemsMap,
  TESTING_GAME_ITEMS,
  writeLocalFallbackItemsMap,
  type GameItemRecord,
} from '../lib/itemSystem';
import { importPolarVillageItemListInCloud } from '../lib/itemSystemGm';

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

describe('POLAR_VILLAGE_ITEM_LIST snapshot（《極地山村》道具列表）', () => {
  it('包含 46 件唯一且符合規則格式嘅道具', () => {
    expect(POLAR_VILLAGE_ITEM_LIST).toHaveLength(46);
    const ids = new Set(POLAR_VILLAGE_ITEM_LIST.map((i) => i.id));
    const pubs = new Set(POLAR_VILLAGE_ITEM_LIST.map((i) => i.publicCode));
    expect(ids.size).toBe(46);
    expect(pubs.size).toBe(46);
    for (const item of POLAR_VILLAGE_ITEM_LIST) {
      expect(ID_RE.test(item.id)).toBe(true);
      expect(ID_RE.test(item.publicCode)).toBe(true);
      expect(item.name.length).toBeGreaterThanOrEqual(1);
      expect(item.name.length).toBeLessThanOrEqual(80);
      expect(item.description.length).toBeLessThanOrEqual(320);
      // 格式規範：description 只放指令文本；N00 表格無指令→空字串、E01 效果欄為「不適用」
      if (item.id === 'K7M4P9') expect(item.description).toBe('');
      else if (item.id === 'R4C8N5') expect(item.description).toBe('不適用');
      else expect(item.description.startsWith('【指令')).toBe(true);
      expect(item.description).not.toContain('｜');
      expect(item.status).toBe('valid');
      expect(item.usedCount).toBe(0);
      expect(item.maxUses).toBeGreaterThanOrEqual(1);
      expect(item.maxUses).toBeLessThanOrEqual(99);
      // 新版道具模型已無持有者欄位
      expect((item as unknown as Record<string, unknown>)['ownerId']).toBeUndefined();
    }
  });

  it('maxUses 映射：消耗→1 次、永久持有→99 次', () => {
    const byId = new Map(POLAR_VILLAGE_ITEM_LIST.map((i) => [i.id, i]));
    expect(byId.get('X3V8N2')?.maxUses).toBe(1); // N-01 一小袋金幣（消耗）
    expect(byId.get('H5X3Q8')?.maxUses).toBe(1); // R-07 一張毛氈（H=消耗，雖然 F=永久持有）
    expect(byId.get('B9M5K2')?.maxUses).toBe(99); // L-01 龍珠1（永久持有）
    expect(byId.get('K2T7M8')?.maxUses).toBe(99); // L-08 村莊軼聞（設計代號 fallback 名稱）
    expect(byId.get('F4J6V8')?.maxUses).toBe(1); // L-13 魔法反射鏡（消耗）
    expect(byId.get('X8R3K7')?.maxUses).toBe(99); // S-01 終極無間（永久持有）
    expect(POLAR_VILLAGE_ITEM_LIST.filter((i) => i.maxUses === 99)).toHaveLength(12);
    expect(POLAR_VILLAGE_ITEM_LIST.filter((i) => i.maxUses === 1)).toHaveLength(34);
  });

  it('唔撞現有內建測試／示範道具嘅 id 或公開碼', () => {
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

  it('description 只放指令文本，並保留表格原文嘅 tricky 內容（換行、引號、Emoji）', () => {
    const byId = new Map(POLAR_VILLAGE_ITEM_LIST.map((i) => [i.id, i]));
    // N-04：指令保留，Flavor Text 不再混入描述
    expect(byId.get('J2F7C4')?.description).toContain('【指令：');
    expect(byId.get('J2F7C4')?.description).toContain('〔消耗〕');
    expect(byId.get('J2F7C4')?.description).not.toContain('棕熊');
    // S-01：引號＋換行保留
    expect(byId.get('X8R3K7')?.name).toContain('🐦');
    expect(byId.get('X8R3K7')?.description).toContain('LKC25');
    expect(byId.get('X8R3K7')?.description).toContain('\n');
    // L-08：設計代號 fallback 名稱＋換行指令
    expect(byId.get('K2T7M8')?.name).toBe('村莊軼聞');
    expect(byId.get('K2T7M8')?.description).toContain('id_001');
    // 特殊情況
    expect(byId.get('R4C8N5')?.description).toBe('不適用');
    expect(byId.get('K7M4P9')?.description).toBe('');
  });
});

describe('importPolarVillageItemListInCloud（單機 local fallback 路徑）', () => {
  it('首次執行匯入全部 46 件並蓋 timestamp', async () => {
    const res = await importPolarVillageItemListInCloud(1_800_000_000_000);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.created).toBe(46);
    expect(res.skipped).toBe(0);
    expect(res.conflicts).toHaveLength(0);
    expect(res.total).toBe(46);
    const map = readLocalFallbackItemsMap();
    expect(Object.keys(map)).toHaveLength(46);
    expect(map['X3V8N2']?.updatedAtMs).toBe(1_800_000_000_000);
    expect(map['X3V8N2']?.status).toBe('valid');
    expect(map['X3V8N2']?.name).toBe('一小袋金幣');
    expect(map['B9M5K2']?.maxUses).toBe(99);
    expect(map['X8R3K7']?.status).toBe('valid');
  });

  it('冪等：第二次執行 creations=0、skipped=46、無 conflict', async () => {
    await importPolarVillageItemListInCloud(1_800_000_000_000);
    const res2 = await importPolarVillageItemListInCloud(1_800_000_001_000);
    expect(res2.ok).toBe(true);
    if (!res2.ok) return;
    expect(res2.created).toBe(0);
    expect(res2.updated).toBe(0);
    expect(res2.skipped).toBe(46);
    expect(res2.conflicts).toHaveLength(0);
  });

  it('重跑只刷新描述文本，使用次數／狀態依然不覆蓋', async () => {
    await importPolarVillageItemListInCloud(1_800_000_000_000);
    const map = readLocalFallbackItemsMap();
    map['B9M5K2'] = {
      ...map['B9M5K2'],
      description: '【舊格式】應該被刷新嘅描述',
      usedCount: 8,
    };
    writeLocalFallbackItemsMap(map);
    const res = await importPolarVillageItemListInCloud(1_800_000_004_000);
    if (!res.ok) throw new Error(res.error);
    expect(res.created).toBe(0);
    expect(res.updated).toBe(1);
    expect(res.skipped).toBe(46);
    const after = readLocalFallbackItemsMap();
    expect(after['B9M5K2']?.description).toContain('【指令：');
    expect(after['B9M5K2']?.usedCount).toBe(8);
    expect(after['B9M5K2']?.updatedAtMs).toBe(1_800_000_004_000);
  });

  it('重跑绝不覆蓋現有使用次數／使用紀錄', async () => {
    await importPolarVillageItemListInCloud(1_800_000_000_000);
    const map = readLocalFallbackItemsMap();
    map['X3V8N2'] = {
      ...map['X3V8N2'],
      usedCount: 1,
      lastUsedAt: 1_799_999_999_999,
      lastUsedBy: '7',
    };
    writeLocalFallbackItemsMap(map);
    const res = await importPolarVillageItemListInCloud(1_800_000_002_000);
    if (!res.ok) throw new Error(res.error);
    expect(res.created).toBe(0);
    const after = readLocalFallbackItemsMap();
    expect(after['X3V8N2']?.usedCount).toBe(1);
    expect(after['X3V8N2']?.lastUsedBy).toBe('7');
    expect(after['X3V8N2']?.lastUsedAt).toBe(1_799_999_999_999);
  });

  it('公開碼撞碼：該件不匯入、佔用者維持不動、記入 conflicts', async () => {
    const occupant: GameItemRecord = {
      id: 'OCCUPY-01',
      publicCode: 'N01',
      name: '佔位道具',
      description: '先行存在嘅道具，佔用咗公開碼 N01',
      status: 'valid',
      usedCount: 0,
      maxUses: 1,
      lastUsedAt: null,
      updatedAtMs: 1,
    };
    writeLocalFallbackItemsMap({ 'OCCUPY-01': occupant });
    const res = await importPolarVillageItemListInCloud(1_800_000_000_000);
    if (!res.ok) throw new Error(res.error);
    expect(res.created).toBe(45);
    expect(res.skipped).toBe(0);
    expect(res.conflicts).toHaveLength(1);
    expect(res.conflicts[0]).toContain('N01');
    expect(res.conflicts[0]).toContain('OCCUPY-01');
    const map = readLocalFallbackItemsMap();
    expect(map['OCCUPY-01']?.publicCode).toBe('N01');
    expect(map['X3V8N2']).toBeUndefined();
    expect(Object.keys(map)).toHaveLength(46);
  });

  it('已存在部分道具時只補缺（部分匯入情境）', async () => {
    await importPolarVillageItemListInCloud(1_800_000_000_000);
    const map = readLocalFallbackItemsMap();
    delete map['X3V8N2'];
    delete map['B9M5K2'];
    writeLocalFallbackItemsMap(map);
    const res = await importPolarVillageItemListInCloud(1_800_000_003_000);
    if (!res.ok) throw new Error(res.error);
    expect(res.created).toBe(2);
    expect(res.skipped).toBe(44);
    const after = readLocalFallbackItemsMap();
    expect(after['X3V8N2']?.updatedAtMs).toBe(1_800_000_003_000);
    expect(after['B9M5K2']?.maxUses).toBe(99);
  });
});