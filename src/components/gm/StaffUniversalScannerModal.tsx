import React from 'react';
import { QrScannerModal } from '../QrScannerModal';
import { normalizeCardSerial } from '../../lib/playerIdentity';
import { isCanonicalCardSerialKey } from '../../lib/playerConfig';
import { normalizeItemId } from '../../lib/itemSystem';
import type { CheckpointId } from '../../lib/areaControlSync';

export type UniversalStaffScanResult =
  | { kind: 'player'; cardSerial: string }
  | { kind: 'item'; code: string }
  | { kind: 'puzzle'; slugOrCode: string }
  | { kind: 'checkpoint'; baseId: CheckpointId }
  | { kind: 'unknown'; raw: string };

/**
 * Pure parser for the Staff Universal Scanner.
 * Recognizes player ID QRs (PV-PLAYER:12 / 12), item public/test codes (PUB-XXXX / #/item?code=...),
 * puzzle URLs (#/p/slug, #/q/slug), and checkpoint queue URLs (#/bet/1..5).
 */
export function parseUniversalStaffScan(rawInput: string): UniversalStaffScanResult {
  const raw = rawInput.trim();
  if (!raw) return { kind: 'unknown', raw: '' };

  // 1. Explicit Player ID QR: PV-PLAYER:12 or player_12 or #/gm?scanPlayer=12
  const explicitPlayer = raw.match(/^(?:PV-PLAYER:|player_|#?\/?gm\?[^#]*scanPlayer=)(\d{1,2})/i);
  if (explicitPlayer) {
    const serial = normalizeCardSerial(explicitPlayer[1]);
    if (isCanonicalCardSerialKey(serial)) {
      return { kind: 'player', cardSerial: serial };
    }
  }

  // 2. Plain numeric player number (1..50)
  if (/^\d{1,2}$/.test(raw)) {
    const serial = normalizeCardSerial(raw);
    if (isCanonicalCardSerialKey(serial)) {
      return { kind: 'player', cardSerial: serial };
    }
  }

  // 3. Checkpoint Bet Queue URL: #/bet/1..5
  const betMatch = raw.match(/#\/bet\/([1-5])(?:[/?#]|$)/i);
  if (betMatch) {
    return { kind: 'checkpoint', baseId: Number(betMatch[1]) as CheckpointId };
  }

  // 4. Puzzle URL: #/p/<slug> or #/q/<slug>
  const puzzleUrlMatch = raw.match(/#\/([pq])\/([a-z0-9_-]{2,48})(?:[/?#]|$)/i);
  if (puzzleUrlMatch) {
    return { kind: 'puzzle', slugOrCode: puzzleUrlMatch[2].toLowerCase() };
  }

  // 5. Item URL: #/item?...code=XXX or #/items?...code=XXX
  const itemUrlMatch = raw.match(/[?&](?:code|id|item)=([a-z0-9_-]{3,40})/i);
  if (itemUrlMatch && /item/i.test(raw)) {
    return { kind: 'item', code: normalizeItemId(itemUrlMatch[1]) };
  }

  // 6. Public / Test Item code: PUB-XXXX, TEST-ITEM-XX, PV-ITEM-...
  const upper = normalizeItemId(raw);
  if (/^(?:PUB|TEST-ITEM|ITEM|PV-ITEM)[A-Z0-9_-]{2,32}$/.test(upper)) {
    return { kind: 'item', code: upper };
  }

  // 7. Short puzzle lookup code (e.g. T000, J01, D1-1, L1-1, E2-1)
  if (/^[A-Z0-9]{2,8}(?:-[A-Z0-9]{1,6})?$/.test(upper) && !/^\d+$/.test(upper)) {
    return { kind: 'puzzle', slugOrCode: upper };
  }

  return { kind: 'unknown', raw };
}

export interface StaffUniversalScannerModalProps {
  open: boolean;
  onClose: () => void;
  onParsedResult: (parsed: UniversalStaffScanResult) => void;
}

export const StaffUniversalScannerModal: React.FC<StaffUniversalScannerModalProps> = ({
  open,
  onClose,
  onParsedResult,
}) => {
  return (
    <QrScannerModal
      open={open}
      title="📷 關主萬能掃碼器"
      subtitle="支援掃描：玩家編號 QR（PV-PLAYER:編號）、道具公開碼（PUB-XXXX）、題目 QR 或據點排隊 QR"
      manualPlaceholder="貼上連結或輸入 玩家編號 / PUB-XXXX / 題碼"
      onClose={onClose}
      onResult={(raw) => {
        const parsed = parseUniversalStaffScan(raw);
        onClose();
        onParsedResult(parsed);
      }}
    />
  );
};
