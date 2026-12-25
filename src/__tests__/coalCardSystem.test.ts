import { describe, expect, it } from 'vitest';
import {
  aggregateCoalPlayerSummaries,
  parseCoalGrantRecord,
  sanitizeCoalDelta,
  type CoalGrantRecord,
} from '../lib/coalCardSystem';

describe('coalCardSystem', () => {
  it('sanitizes coal card delta within -5..5 excluding 0', () => {
    expect(sanitizeCoalDelta(1)).toBe(1);
    expect(sanitizeCoalDelta(5)).toBe(5);
    expect(sanitizeCoalDelta(-1)).toBe(-1);
    expect(sanitizeCoalDelta(-5)).toBe(-5);
    expect(sanitizeCoalDelta(0)).toBeNull();
    expect(sanitizeCoalDelta(6)).toBeNull();
    expect(sanitizeCoalDelta(-6)).toBeNull();
    expect(sanitizeCoalDelta(Number.NaN)).toBeNull();
  });

  it('parses valid records and rejects invalid player serial or zero delta', () => {
    const valid = parseCoalGrantRecord('cg_1', {
      id: 'cg_1',
      cardSerial: '05',
      delta: 1,
      reason: '任務懲罰',
      grantedBy: '關主',
      grantedAtMs: 1700000000000,
    });
    expect(valid).toEqual({
      id: 'cg_1',
      cardSerial: '5',
      delta: 1,
      reason: '任務懲罰',
      grantedBy: '關主',
      grantedAtMs: 1700000000000,
    });

    expect(parseCoalGrantRecord('cg_bad1', { cardSerial: '999', delta: 1 })).toBeNull();
    expect(parseCoalGrantRecord('cg_bad2', { cardSerial: '5', delta: 0 })).toBeNull();
    expect(parseCoalGrantRecord('cg_bad3', null)).toBeNull();
  });

  it('aggregates grant, destroy, and excludes voided records', () => {
    const records: CoalGrantRecord[] = [
      { id: '1', cardSerial: '5', delta: 2, reason: '違反村規', grantedBy: '關主', grantedAtMs: 100 },
      { id: '2', cardSerial: '5', delta: -1, reason: '棄卡推據點', grantedBy: '關主', grantedAtMs: 200 },
      { id: '3', cardSerial: '5', delta: 3, reason: '誤發', grantedBy: '獄卒', grantedAtMs: 300, voided: true, voidedBy: '獄卒', voidedAtMs: 350 },
      { id: '4', cardSerial: '12', delta: 1, reason: '抽卡獲得', grantedBy: 'GM', grantedAtMs: 150 },
      { id: '5', cardSerial: '8', delta: -1, reason: '現場銷毀', grantedBy: '關主', grantedAtMs: 180 },
    ];

    const summaries = aggregateCoalPlayerSummaries(records);
    expect(summaries).toHaveLength(3);

    expect(summaries[0]).toEqual({
      cardSerial: '5',
      netCount: 1,
      grantedTotal: 2,
      destroyedTotal: 1,
      penaltyPoints: 5,
      lastUpdatedAtMs: 200,
    });

    expect(summaries[1]).toEqual({
      cardSerial: '12',
      netCount: 1,
      grantedTotal: 1,
      destroyedTotal: 0,
      penaltyPoints: 5,
      lastUpdatedAtMs: 150,
    });

    expect(summaries[2]).toEqual({
      cardSerial: '8',
      netCount: -1,
      grantedTotal: 0,
      destroyedTotal: 1,
      penaltyPoints: 0,
      lastUpdatedAtMs: 180,
    });
  });
});
