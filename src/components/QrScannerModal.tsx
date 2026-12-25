import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, QrCode, X } from 'lucide-react';

export interface QrScannerModalProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  manualPlaceholder?: string;
  fallbackHintLabel?: string;
  onSwitchToManual?: () => void;
  onClose: () => void;
  onResult: (rawValue: string) => void;
}

export function classifyCameraErrorZh(
  err: unknown,
  options?: {
    isSecureContext?: boolean;
    hasMediaDevices?: boolean;
    fallbackHint?: string;
  },
): string {
  const fallbackHint = options?.fallbackHint?.trim() || '改用下方手動輸入';

  if (options?.isSecureContext === false) {
    return `目前連線環境並非 HTTPS 安全連線，手機瀏覽器已封鎖相機存取。請改用 HTTPS 網址開啟，或${fallbackHint}。`;
  }

  if (options?.hasMediaDevices === false) {
    return `目前瀏覽器不支援網頁開啟相機（如於通訊軟體內開啟，建議改用 Safari / Chrome），請${fallbackHint}。`;
  }

  const errName =
    err && typeof err === 'object' && 'name' in err && typeof (err as { name?: unknown }).name === 'string'
      ? (err as { name: string }).name
      : '';

  if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
    return `您已拒絕相機權限，無法啟動掃描器。請於手機瀏覽器設定中開啟相機權限，或直接${fallbackHint}。`;
  }

  if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
    return `偵測不到可用的相機鏡頭，請直接${fallbackHint}。`;
  }

  if (errName === 'NotReadableError' || errName === 'TrackStartError' || errName === 'AbortError') {
    return `相機目前正被其他應用程式佔用或無法啟動，請關閉其他程式後重試，或${fallbackHint}。`;
  }

  return `未能開啟相機（請檢查瀏覽器相機權限或確認目前為 HTTPS 安全連線），請直接${fallbackHint}。`;
}

interface NativeBarcodeDetectorCtor {
  new (opts?: { formats?: string[] }): {
    detect: (source: HTMLVideoElement | HTMLCanvasElement) => Promise<Array<{ rawValue?: string }>>;
  };
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  open,
  title = '📷 掃描 QR Code',
  subtitle = '將相機對準對方手機或實體卡片上的二維碼；若不便開相機亦可直接貼上代碼。',
  manualPlaceholder = '貼上二維碼網址或直接輸入代碼…',
  fallbackHintLabel,
  onSwitchToManual,
  onClose,
  onResult,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraError, setCameraError] = useState<string>('');
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [manualText, setManualText] = useState<string>('');

  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const fallbackHintRef = useRef(fallbackHintLabel);
  fallbackHintRef.current = fallbackHintLabel;

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    let timerId: number | null = null;
    let scanningBusy = false;
    let jsQrFn:
      | ((data: Uint8ClampedArray, width: number, height: number) => { data: string } | null)
      | null = null;

    setCameraError('');
    setCameraReady(false);

    const stopStream = () => {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
      if (stream) {
        for (const track of stream.getTracks()) {
          try {
            track.stop();
          } catch {
            // ignore
          }
        }
        stream = null;
      }
    };

    const startCamera = async () => {
      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        setCameraError(
          classifyCameraErrorZh(null, {
            isSecureContext: false,
            fallbackHint: fallbackHintRef.current,
          }),
        );
        return;
      }

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCameraError(
          classifyCameraErrorZh(null, {
            isSecureContext: true,
            hasMediaDevices: false,
            fallbackHint: fallbackHintRef.current,
          }),
        );
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        if (cancelled) {
          stopStream();
          return;
        }
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        if (cancelled) {
          stopStream();
          return;
        }
        setCameraReady(true);

        const win = window as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor };
        let nativeDetector: InstanceType<NativeBarcodeDetectorCtor> | null = null;
        if (typeof win.BarcodeDetector === 'function') {
          try {
            nativeDetector = new win.BarcodeDetector({ formats: ['qr_code'] });
          } catch {
            nativeDetector = null;
          }
        }

        if (!nativeDetector) {
          try {
            const mod = (await import('jsqr')) as unknown as {
              default?: (d: Uint8ClampedArray, w: number, h: number) => { data: string } | null;
            };
            jsQrFn = mod.default ?? (mod as unknown as typeof jsQrFn);
          } catch {
            jsQrFn = null;
          }
        }

        if (cancelled) {
          stopStream();
          return;
        }

        timerId = window.setInterval(async () => {
          if (cancelled || scanningBusy) return;
          const v = videoRef.current;
          if (!v || v.readyState < 2 || v.videoWidth === 0 || v.videoHeight === 0) return;

          scanningBusy = true;
          try {
            if (nativeDetector) {
              const hits = await nativeDetector.detect(v);
              const val = hits.find((h) => typeof h.rawValue === 'string' && h.rawValue.trim())?.rawValue?.trim();
              if (val && !cancelled) {
                stopStream();
                onResultRef.current(val);
                return;
              }
            } else if (jsQrFn) {
              let canvas = canvasRef.current;
              if (!canvas) {
                canvas = document.createElement('canvas');
                canvasRef.current = canvas;
              }
              const maxSide = 512;
              const scale = Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight));
              const w = Math.max(1, Math.floor(v.videoWidth * scale));
              const h = Math.max(1, Math.floor(v.videoHeight * scale));
              if (canvas.width !== w) canvas.width = w;
              if (canvas.height !== h) canvas.height = h;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, w, h);
                const imgData = ctx.getImageData(0, 0, w, h);
                const decoded = jsQrFn(imgData.data, w, h);
                if (decoded?.data && !cancelled) {
                  stopStream();
                  onResultRef.current(decoded.data.trim());
                  return;
                }
              }
            }
          } catch {
            // ignore transient frame decode errors
          } finally {
            scanningBusy = false;
          }
        }, 200);
      } catch (err) {
        if (!cancelled) {
          setCameraError(
            classifyCameraErrorZh(err, {
              isSecureContext: typeof window === 'undefined' ? true : window.isSecureContext !== false,
              hasMediaDevices: true,
              fallbackHint: fallbackHintRef.current,
            }),
          );
        }
      }
    };

    void startCamera();

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKeyDown);
      stopStream();
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualText.trim();
    if (!trimmed) return;
    setManualText('');
    onResult(trimmed);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-scanner-title"
      onClick={onClose}
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl pv-gold-card border border-gold-400/55 p-4 space-y-3 shadow-2xl max-h-[86dvh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            <h2 id="qr-scanner-title" className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5">
              <QrCode className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
              <span className="truncate">{title}</span>
            </h2>
            <p className="text-[11px] text-[#c5dbd0] leading-relaxed">{subtitle}</p>
          </div>
          <button
            type="button"
            aria-label="關閉掃描器"
            onClick={onClose}
            className="w-11 h-11 shrink-0 rounded-xl pv-btn-ghost flex items-center justify-center text-gold-200"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="relative rounded-2xl overflow-hidden bg-black/75 border border-gold-500/35 aspect-[4/3] flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className="w-full h-full object-cover"
          />
          {cameraReady && !cameraError && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-44 h-44 rounded-2xl border-2 border-gold-300/80 shadow-[0_0_0_999px_rgba(0,0,0,0.38)]" />
            </div>
          )}
          {!cameraReady && !cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-gold-200 bg-black/60 p-4 text-center">
              <Camera className="w-6 h-6 animate-pulse" aria-hidden="true" />
              <span>正在啟動相機鏡頭…</span>
            </div>
          )}
          {cameraError && (
            <div
              role="alert"
              className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 text-xs text-rose-100 bg-black/88 p-4 text-center leading-relaxed"
            >
              <Camera className="w-6 h-6 text-rose-300 shrink-0" aria-hidden="true" />
              <span>{cameraError}</span>
              <button
                type="button"
                onClick={() => {
                  if (onSwitchToManual) {
                    onSwitchToManual();
                  } else {
                    manualInputRef.current?.focus();
                  }
                }}
                className="mt-1 min-h-[40px] px-4 py-1.5 rounded-xl pv-btn-brass text-xs font-extrabold"
              >
                改用手動輸入
              </button>
            </div>
          )}
        </div>

        <form onSubmit={handleManualSubmit} className="space-y-2 pt-1 border-t border-white/10">
          <label htmlFor="qr-manual-fallback" className="block text-[11px] font-extrabold text-gold-200">
            手動輸入或貼上代碼／連結
          </label>
          <div className="flex items-center gap-2">
            <input
              ref={manualInputRef}
              id="qr-manual-fallback"
              type="text"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder={manualPlaceholder}
              className="flex-1 min-w-0 min-h-[46px] px-3 py-2 rounded-xl pv-well border border-gold-500/40 font-mono text-base sm:text-xs font-bold text-[#f5f3ea] placeholder:font-sans placeholder:font-normal placeholder:text-[#7c9b8d] focus:outline-none focus:border-gold-300"
            />
            <button
              type="submit"
              disabled={!manualText.trim()}
              className="min-h-[46px] px-4 py-2 rounded-xl pv-btn-brass text-xs font-extrabold shrink-0 disabled:opacity-45"
            >
              送出
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
