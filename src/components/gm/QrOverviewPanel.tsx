import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
// @ts-expect-error qrcode has no bundled TypeScript declaration file
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Maximize2,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { PUZZLE_REGISTRY } from '../../puzzles/registry';
import { PHYSICAL_PUZZLES, stageToRoundNumber } from '../../data/physicalPuzzles';
import { audioFX } from '../../lib/audio';
import {
  createStaffCluePassInCloud,
  revokeStaffCluePassInCloud,
  subscribeStaffCluePass,
  type StaffCluePassRecord,
} from '../../lib/staffCluePass';

export interface QrOverviewEntry {
  slug: string;
  kind: 'web' | 'physical';
  code: string;
  lookupCode: string;
  round: 1 | 2 | 3 | 4;
  category: string;
  title: string;
  hashRoute: string;
  isTest?: boolean;
}

export interface QrOverviewPanelProps {
  actorLabel?: string;
  serverTimeOffsetMs?: number;
  onToast?: (msg: string) => void;
}

function buildBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}`;
}

const generateQrDataUrl = (text: string, width = 320): Promise<string> =>
  QRCode.toDataURL(text, {
    width,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: { dark: '#04120c', light: '#ffffff' },
  }) as Promise<string>;

const CATEGORY_OPTIONS = [
  'ALL',
  '失落村史',
  '遁逃構想',
  '憶念迴響',
  '願力匯聚',
  '極地黑匣',
  '秘寶密令',
  '監獄字謎',
] as const;

export const QrOverviewPanel: React.FC<QrOverviewPanelProps> = ({
  actorLabel = '關主',
  serverTimeOffsetMs = 0,
  onToast,
}) => {
  const [query, setQuery] = useState('');
  const [roundFilter, setRoundFilter] = useState<'ALL' | 1 | 2 | 3 | 4>('ALL');
  const [kindFilter, setKindFilter] = useState<'ALL' | 'web' | 'physical'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<(typeof CATEGORY_OPTIONS)[number]>('ALL');
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [zoomEntry, setZoomEntry] = useState<QrOverviewEntry | null>(null);
  const [zoomDataUrl, setZoomDataUrl] = useState<string>('');
  const generatingRef = useRef<Set<string>>(new Set());

  const [passEntry, setPassEntry] = useState<QrOverviewEntry | null>(null);
  const [passRecord, setPassRecord] = useState<StaffCluePassRecord | null>(null);
  const [passQrUrl, setPassQrUrl] = useState<string>('');
  const [passBusy, setPassBusy] = useState(false);
  const [passError, setPassError] = useState('');
  const [passNowMs, setPassNowMs] = useState(() => Date.now() + serverTimeOffsetMs);

  const baseUrl = useMemo(() => buildBaseUrl(), []);

  useEffect(() => {
    if (!passRecord) return;
    setPassNowMs(Date.now() + serverTimeOffsetMs);
    const id = window.setInterval(() => setPassNowMs(Date.now() + serverTimeOffsetMs), 1000);
    return () => window.clearInterval(id);
  }, [passRecord, serverTimeOffsetMs]);

  useEffect(() => {
    if (!passRecord?.code) return;
    return subscribeStaffCluePass(passRecord.code, (live) => {
      if (live) setPassRecord(live);
    });
  }, [passRecord?.code]);

  useEffect(() => {
    if (!passRecord?.code) {
      setPassQrUrl('');
      return;
    }
    let cancelled = false;
    const url = `${baseUrl}#/clues?pass=${passRecord.code}`;
    void generateQrDataUrl(url, 520).then((dataUrl) => {
      if (!cancelled) setPassQrUrl(dataUrl);
    });
    return () => {
      cancelled = true;
    };
  }, [baseUrl, passRecord?.code]);

  const handleGeneratePass = async (entry: QrOverviewEntry) => {
    audioFX.playTick();
    setPassEntry(entry);
    setPassBusy(true);
    setPassError('');
    setPassRecord(null);
    setPassQrUrl('');
    const res = await createStaffCluePassInCloud({
      puzzleSlug: entry.slug,
      createdBy: actorLabel || '關主',
      nowMs: Date.now() + serverTimeOffsetMs,
    });
    setPassBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setPassError(res.error);
      return;
    }
    audioFX.playVictory();
    setPassRecord(res.record);
  };

  const handleRevokePass = async () => {
    if (!passRecord || passBusy) return;
    audioFX.playWarningTick();
    setPassBusy(true);
    const res = await revokeStaffCluePassInCloud(passRecord.code);
    setPassBusy(false);
    if (!res.ok) {
      setPassError(res.error);
      return;
    }
    setPassRecord((prev) => (prev ? { ...prev, revoked: true } : prev));
    onToast?.(`已作廢入庫碼 ${passRecord.code}`);
  };

  const allEntries = useMemo<QrOverviewEntry[]>(() => {
    const web: QrOverviewEntry[] = PUZZLE_REGISTRY.map((p) => ({
      slug: p.slug,
      kind: 'web',
      code: p.code,
      lookupCode: p.lookupCode || p.slug.toUpperCase(),
      round: stageToRoundNumber(p.stage, p.slug),
      category: p.category,
      title: p.title,
      hashRoute: `#/p/${p.slug}`,
    }));
    const phys: QrOverviewEntry[] = PHYSICAL_PUZZLES.map((p) => ({
      slug: p.slug,
      kind: 'physical',
      code: p.code,
      lookupCode: p.lookupCode,
      round: stageToRoundNumber(p.stage, p.slug),
      category: p.category,
      title: p.title,
      hashRoute: `#/q/${p.slug}`,
      isTest: p.slug === 't000' || Boolean(p.directComplete),
    }));
    return [...web, ...phys];
  }, []);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allEntries.filter((e) => {
      if (roundFilter !== 'ALL' && e.round !== roundFilter) return false;
      if (kindFilter !== 'ALL' && e.kind !== kindFilter) return false;
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.code.toLowerCase().includes(q) ||
        e.lookupCode.toLowerCase().includes(q) ||
        e.slug.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q)
      );
    });
  }, [allEntries, query, roundFilter, kindFilter, categoryFilter]);

  useEffect(() => {
    let cancelled = false;
    const missing = filteredEntries.filter(
      (e) => !qrMap[e.slug] && !generatingRef.current.has(e.slug),
    );
    if (missing.length === 0) return;

    for (const e of missing) {
      generatingRef.current.add(e.slug);
    }

    (async () => {
      const updates: Record<string, string> = {};
      await Promise.all(
        missing.map(async (entry) => {
          try {
            const fullUrl = `${baseUrl}${entry.hashRoute}`;
            updates[entry.slug] = await generateQrDataUrl(fullUrl, 280);
          } catch {
            // Keep silent; card shows fallback label
          } finally {
            generatingRef.current.delete(entry.slug);
          }
        }),
      );
      if (!cancelled && Object.keys(updates).length > 0) {
        setQrMap((prev) => ({ ...prev, ...updates }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [filteredEntries, qrMap, baseUrl]);

  useEffect(() => {
    if (!zoomEntry && !passEntry) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (passEntry) {
          setPassEntry(null);
        } else if (zoomEntry) {
          setZoomEntry(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [zoomEntry, passEntry]);

  useEffect(() => {
    if (!zoomEntry) {
      setZoomDataUrl('');
      return;
    }
    let cancelled = false;
    const fullUrl = `${baseUrl}${zoomEntry.hashRoute}`;
    void generateQrDataUrl(fullUrl, 520).then((url) => {
      if (!cancelled) setZoomDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [zoomEntry, baseUrl]);

  const handleCopyLink = async (entry: QrOverviewEntry) => {
    const fullUrl = `${baseUrl}${entry.hashRoute}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      audioFX.playTick();
      onToast?.(`已複製【${entry.code} ${entry.title}】連結`);
    } catch {
      onToast?.(`複製失敗，請手動複製：${fullUrl}`);
    }
  };

  const handleDownloadPng = async (entry: QrOverviewEntry) => {
    const fullUrl = `${baseUrl}${entry.hashRoute}`;
    try {
      const qrData = await generateQrDataUrl(fullUrl, 480);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 560;
        canvas.height = 640;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#04120c';
        ctx.font = 'bold 26px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${entry.code}（${entry.lookupCode}）`, canvas.width / 2, 48);
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText(entry.title.slice(0, 18), canvas.width / 2, 82);
        ctx.drawImage(img, 40, 104, 480, 480);
        ctx.fillStyle = '#475569';
        ctx.font = '15px monospace';
        ctx.fillText(entry.hashRoute, canvas.width / 2, 616);

        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = `${entry.lookupCode}-${entry.slug}.png`;
        a.click();
        audioFX.playTick();
        onToast?.(`已下載 ${entry.lookupCode}-${entry.slug}.png`);
      };
      img.src = qrData;
    } catch {
      onToast?.('產生 PNG 失敗，請稍後再試');
    }
  };

  const handlePrint = () => {
    audioFX.playTick();
    window.print();
  };

  return (
    <div className="space-y-3">
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .pv-qr-print-sheet, .pv-qr-print-sheet * { visibility: visible !important; }
          .pv-qr-print-sheet {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            background: #ffffff !important;
            color: #000000 !important;
            display: grid !important;
            grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
            gap: 12px !important;
            padding: 12px !important;
          }
          .pv-qr-print-card {
            background: #ffffff !important;
            border: 1px solid #cbd5e1 !important;
            color: #000000 !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          .pv-qr-no-print { display: none !important; }
        }
      `}</style>

      {/* Toolbar */}
      <div className="pv-qr-no-print space-y-2.5">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-3.5 h-3.5 text-gold-300/80 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋題名、編號（如 逃 R1.2 / S102 / blk-01）…"
              className="w-full min-h-[40px] pl-8 pr-3 py-1.5 rounded-xl pv-well border border-gold-500/35 text-xs text-white focus:outline-none focus:border-gold-300"
            />
          </div>
          <button
            type="button"
            onClick={handlePrint}
            className="min-h-[40px] px-3 py-1.5 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>列印 ({filteredEntries.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['ALL', 1, 2, 3, 4] as const).map((r) => (
            <button
              key={String(r)}
              type="button"
              onClick={() => {
                audioFX.playTick();
                setRoundFilter(r);
              }}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                roundFilter === r
                  ? 'bg-gold-400 text-pine-950 border-gold-200'
                  : 'pv-well border-white/15 text-[#c7dfd4]'
              }`}
            >
              {r === 'ALL' ? '全部回合' : `R${r}`}
            </button>
          ))}
          {(['ALL', 'web', 'physical'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                audioFX.playTick();
                setKindFilter(k);
              }}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                kindFilter === k
                  ? 'bg-emerald-400 text-pine-950 border-emerald-200'
                  : 'pv-well border-white/15 text-[#c7dfd4]'
              }`}
            >
              {k === 'ALL' ? '全部類型' : k === 'web' ? '🌐 網頁' : '📄 實體'}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_OPTIONS.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                audioFX.playTick();
                setCategoryFilter(cat);
              }}
              className={`px-2 py-0.5 rounded-lg text-[10.5px] font-bold border ${
                categoryFilter === cat
                  ? 'bg-gold-500/25 text-gold-200 border-gold-300/70'
                  : 'bg-black/25 border-white/10 text-[#a9c4b9]'
              }`}
            >
              {cat === 'ALL' ? '全部分類' : cat}
            </button>
          ))}
        </div>
      </div>

      {/* QR Grid */}
      {filteredEntries.length === 0 ? (
        <div className="rounded-xl pv-well p-4 text-center text-xs text-[#9eb9ad]">
          找不到符合條件的題目 QR Code
        </div>
      ) : (
        <div className="pv-qr-print-sheet grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {filteredEntries.map((entry) => {
            const imgUrl = qrMap[entry.slug];
            return (
              <div
                key={entry.slug}
                className="pv-qr-print-card rounded-xl pv-well border border-gold-500/30 p-2.5 flex flex-col items-center gap-2 text-center"
              >
                <div className="w-full space-y-0.5">
                  <div className="flex items-center justify-center gap-1 flex-wrap text-[10px] font-mono font-extrabold">
                    <span className="px-1.5 py-0.5 rounded bg-gold-500/15 border border-gold-400/35 text-gold-200">
                      {entry.code}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-black/35 border border-white/15 text-[#cfe3da]">
                      {entry.lookupCode}
                    </span>
                  </div>
                  <div className="text-[11.5px] font-extrabold text-white leading-snug line-clamp-2 min-h-[2.2em]">
                    {entry.title}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setZoomEntry(entry);
                  }}
                  aria-label={`放大 ${entry.code} ${entry.title} QR Code`}
                  className="group relative w-full aspect-square max-w-[150px] rounded-lg bg-white p-1.5 flex items-center justify-center shadow-inner"
                >
                  {imgUrl ? (
                    <img
                      src={imgUrl}
                      alt={`${entry.code} ${entry.title} QR Code`}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <QrCode className="w-8 h-8 text-slate-400 animate-pulse" aria-hidden="true" />
                  )}
                  <span className="pv-qr-no-print opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-1 right-1 p-1 rounded bg-black/70 text-white">
                    <Maximize2 className="w-3 h-3" aria-hidden="true" />
                  </span>
                </button>

                <div className="text-[9.5px] font-mono text-[#9bb8ab] truncate w-full">
                  {entry.hashRoute}
                </div>

                <div className="pv-qr-no-print w-full grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyLink(entry)}
                    className="min-h-[30px] px-1.5 py-1 rounded-lg pv-btn-ghost text-[10px] font-bold flex items-center justify-center gap-1"
                  >
                    <Copy className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>複製</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadPng(entry)}
                    className="min-h-[30px] px-1.5 py-1 rounded-lg pv-btn-ghost text-[10px] font-bold flex items-center justify-center gap-1"
                  >
                    <Download className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>PNG</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void handleGeneratePass(entry)}
                  className="pv-qr-no-print w-full min-h-[34px] px-2 py-1 rounded-lg bg-emerald-800/85 hover:bg-emerald-700 border border-emerald-400/55 text-[10.5px] font-extrabold text-emerald-50 flex items-center justify-center gap-1 active:scale-[0.98]"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>通關入庫碼</span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Fullscreen Zoom Modal (portaled to document.body so fixed positioning is anchored to viewport on mobile) */}
      {zoomEntry && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${zoomEntry.code} ${zoomEntry.title} QR Code`}
          className="fixed inset-0 z-[120] bg-black/90 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          onClick={() => setZoomEntry(null)}
        >
          <div
            className="w-full max-w-[360px] max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl pv-gold-card p-4 sm:p-5 space-y-3 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="text-left min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-mono font-extrabold">
                  <span className="px-2 py-0.5 rounded bg-gold-500/20 border border-gold-400/45 text-gold-200">
                    {zoomEntry.code}
                  </span>
                  <span className="text-[#cfe3da]">{zoomEntry.lookupCode}</span>
                </div>
                <h3 className="font-serif text-base font-extrabold text-white mt-1 leading-snug">
                  {zoomEntry.title}
                </h3>
              </div>
              <button
                type="button"
                aria-label="關閉放大檢視"
                onClick={() => setZoomEntry(null)}
                className="w-9 h-9 rounded-xl pv-btn-ghost flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="w-full aspect-square max-w-[260px] mx-auto rounded-xl bg-white p-3 flex items-center justify-center shadow-lg">
              {zoomDataUrl ? (
                <img
                  src={zoomDataUrl}
                  alt={`${zoomEntry.code} ${zoomEntry.title} 大圖 QR Code`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <QrCode className="w-12 h-12 text-slate-400 animate-pulse" aria-hidden="true" />
              )}
            </div>

            <div className="text-[11px] font-mono text-[#a9c4b9] break-all">
              {`${baseUrl}${zoomEntry.hashRoute}`}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => void handleCopyLink(zoomEntry)}
                className="min-h-[42px] px-2 py-1.5 rounded-xl pv-btn-ghost text-[11px] font-bold flex items-center justify-center gap-1"
              >
                <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>複製</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadPng(zoomEntry)}
                className="min-h-[42px] px-2 py-1.5 rounded-xl pv-btn-ghost text-[11px] font-bold flex items-center justify-center gap-1"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>下載 PNG</span>
              </button>
              <a
                href={zoomEntry.hashRoute}
                className="min-h-[42px] px-2 py-1.5 rounded-xl pv-btn-brass text-[11px] font-extrabold flex items-center justify-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>開啟</span>
              </a>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Fullscreen Staff Dynamic Pass Code Modal (Clue Sync + Force Solved) */}
      {passEntry && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${passEntry.code} ${passEntry.title} 通關入庫碼`}
          className="fixed inset-0 z-[130] bg-black/90 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          onClick={() => setPassEntry(null)}
        >
          <div
            className="w-full max-w-[380px] max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl pv-gold-card border-emerald-400/55 p-4 sm:p-5 space-y-2.5 sm:space-y-3 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="text-left min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-mono font-extrabold">
                  <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-200">
                    ✅ 通關入庫碼
                  </span>
                  <span className="text-gold-200">{passEntry.code}</span>
                </div>
                <h3 className="font-serif text-base font-extrabold text-white mt-1 leading-snug">
                  {passEntry.title}
                </h3>
                <p className="text-[10.5px] text-[#bfd8ce] mt-0.5">
                  隊友掃碼或於「1. 進行任務」輸入 6 位數字，即同步入庫線索並強制標記已通關
                </p>
              </div>
              <button
                type="button"
                aria-label="關閉通關入庫碼視窗"
                onClick={() => setPassEntry(null)}
                className="w-9 h-9 rounded-xl pv-btn-ghost flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {passError && (
              <div className="rounded-xl bg-crimson-900/80 border border-rose-400/55 px-3 py-2 text-xs font-bold text-rose-100">
                {passError}
              </div>
            )}

            {passBusy && !passRecord ? (
              <div className="py-10 text-xs font-bold text-gold-200 animate-pulse">
                正在產生動態通關入庫碼…
              </div>
            ) : passRecord ? (() => {
              const remMs = Math.max(0, passRecord.expiresAtMs - passNowMs);
              const isExpired = remMs <= 0;
              const isRevoked = passRecord.revoked === true;
              const claimedSerials = Object.keys(passRecord.claimedBy).sort((a, b) => Number(a) - Number(b));
              const mm = String(Math.floor(remMs / 60000)).padStart(2, '0');
              const ss = String(Math.floor((remMs % 60000) / 1000)).padStart(2, '0');
              return (
                <>
                  <div className="rounded-xl bg-black/45 border border-emerald-400/40 px-3 py-2 space-y-1">
                    <div className="text-[10px] font-bold text-emerald-200/90">
                      6 位數字入庫碼（點擊複製）
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(passRecord.code);
                          onToast?.(`已複製入庫碼 ${passRecord.code}`);
                        } catch {
                          // ignore
                        }
                      }}
                      className={`font-mono text-3xl font-black tracking-[0.22em] ${
                        isRevoked || isExpired ? 'line-through text-rose-300/70' : 'text-gold-200'
                      }`}
                    >
                      {passRecord.code}
                    </button>
                    <div className="flex items-center justify-center gap-3 text-[11px] font-mono">
                      <span className={isRevoked || isExpired ? 'text-rose-300 font-bold' : 'text-emerald-200 font-bold'}>
                        {isRevoked ? '已作廢' : isExpired ? '已過期' : `剩餘 ${mm}:${ss}`}
                      </span>
                      <span className="text-[#cfe4da]">
                        已入庫 {claimedSerials.length} / {passRecord.maxClaims} 人
                      </span>
                    </div>
                  </div>

                  <div className={`w-full aspect-square max-w-[200px] sm:max-w-[230px] mx-auto rounded-xl bg-white p-2 flex items-center justify-center shadow-lg ${isRevoked || isExpired ? 'opacity-35' : ''}`}>
                    {passQrUrl ? (
                      <img
                        src={passQrUrl}
                        alt={`通關入庫碼 ${passRecord.code} QR Code`}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <QrCode className="w-10 h-10 text-slate-400 animate-pulse" aria-hidden="true" />
                    )}
                  </div>

                  {claimedSerials.length > 0 && (
                    <div className="rounded-xl bg-emerald-950/55 border border-emerald-400/35 px-3 py-1.5 text-[11px] text-emerald-100 font-mono">
                      已入庫編號：{claimedSerials.map((s) => `${s}號`).join('、')}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={passBusy}
                      onClick={() => void handleGeneratePass(passEntry)}
                      className="min-h-[42px] px-3 py-1.5 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>重抽新碼</span>
                    </button>
                    <button
                      type="button"
                      disabled={passBusy || isRevoked}
                      onClick={() => void handleRevokePass()}
                      className="min-h-[42px] px-3 py-1.5 rounded-xl bg-crimson-900/80 border border-rose-400/50 text-xs font-extrabold text-rose-100 disabled:opacity-45"
                    >
                      {isRevoked ? '已作廢' : '立即作廢'}
                    </button>
                  </div>
                </>
              );
            })() : null}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
};
