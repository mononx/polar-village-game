import React, { useEffect, useState } from 'react';
import { QrCode } from 'lucide-react';
// @ts-expect-error qrcode has no bundled TypeScript declaration file
import QRCode from 'qrcode';
import { audioFX } from '../lib/audio';
import {
  PLAYER_IDENTITY_EVENT,
  loadPlayerIdentity,
  type PlayerIdentity,
} from '../lib/playerIdentity';
import { BottomSheetModal } from './ui/BottomSheetModal';

/**
 * Compact button & modal showing the bound player's personal QR code (PV-PLAYER:<N>)
 * so frontline staff can scan it with the Universal Scanner for instant lookup/jailing.
 */
export const PlayerIdQrButton: React.FC = () => {
  const [identity, setIdentity] = useState<PlayerIdentity | null>(() => loadPlayerIdentity());
  const [open, setOpen] = useState(false);
  const [qrUrl, setQrUrl] = useState('');

  useEffect(() => {
    const sync = () => setIdentity(loadPlayerIdentity());
    window.addEventListener(PLAYER_IDENTITY_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PLAYER_IDENTITY_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    if (!open || !identity?.cardSerial) return;
    let cancelled = false;
    QRCode.toDataURL(`PV-PLAYER:${identity.cardSerial}`, {
      width: 280,
      margin: 2,
      color: { dark: '#061a14', light: '#ffffff' },
    })
      .then((url: string) => {
        if (!cancelled) setQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, identity?.cardSerial]);

  if (!identity?.cardSerial) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          audioFX.playTick();
          setOpen(true);
        }}
        className="min-h-[38px] px-3 py-1.5 rounded-xl pv-well border border-gold-400/45 text-[11px] font-extrabold text-gold-200 inline-flex items-center gap-1.5 active:scale-95 transition-transform"
      >
        <QrCode className="w-3.5 h-3.5 text-gold-300 shrink-0" aria-hidden="true" />
        <span>我的編號 QR (#{identity.cardSerial})</span>
      </button>

      <BottomSheetModal
        open={open}
        onClose={() => setOpen(false)}
        title={`📱 村民 #${identity.cardSerial} 專屬編號 QR`}
      >
        <div className="space-y-3 text-center pb-2">
          <div className="text-xs text-[#c7ddd3]">
            出示予現場關主使用「📷 萬能掃碼器」即可快速核對身分
          </div>
          <div className="inline-flex flex-col items-center p-4 rounded-2xl bg-white shadow-lg">
            {qrUrl ? (
              <img
                src={qrUrl}
                alt={`村民 #${identity.cardSerial} 編號 QR Code`}
                className="w-56 h-56"
              />
            ) : (
              <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-600">
                產生 QR 中…
              </div>
            )}
            <div className="mt-2 font-mono text-sm font-extrabold text-pine-950">
              #{identity.cardSerial} · {identity.playerName}
            </div>
          </div>
        </div>
      </BottomSheetModal>
    </>
  );
};
