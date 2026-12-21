import React, { useEffect, useRef, useState } from 'react';
import { Copy, Megaphone, Pin, PinOff, Send, Trash2 } from 'lucide-react';
import {
  deleteAnnouncementInCloud,
  publishAnnouncementInCloud,
  subscribeAnnouncements,
  togglePinAnnouncementInCloud,
  type AnnouncementCategory,
  type AnnouncementItem,
} from '../../lib/announcements';
import { audioFX } from '../../lib/audio';

export interface GmBroadcastPanelProps {
  mode: 'gm' | 'readonly';
  canPublish: boolean;
  authorTag: string;
  currentStepPill: string;
  activeBroadcastText: string;
  nextStepPill: string | null;
  nextBroadcastText: string | null;
  isTwistActiveStep?: boolean;
  serverTimeOffsetMs?: number;
  onCopy: (text: string, msg: string) => void;
  onToast?: (msg: string) => void;
}

const CATEGORY_OPTIONS: { id: AnnouncementCategory; label: string }[] = [
  { id: 'broadcast', label: '📢 廣播' },
  { id: 'urgent', label: '⚠️ 緊急' },
  { id: 'omen', label: '🌠 事件' },
  { id: 'info', label: 'ℹ️ 資訊' },
];

const CATEGORY_BADGE: Record<AnnouncementCategory, string> = {
  broadcast: 'bg-gold-500/20 border-gold-400/50 text-gold-200',
  urgent: 'bg-crimson-900/80 border-rose-400/60 text-rose-100',
  omen: 'bg-purple-900/60 border-purple-400/50 text-purple-200',
  info: 'bg-emerald-950/80 border-emerald-400/50 text-emerald-200',
};

function formatTimeHM(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '剛剛';
  return new Date(ms).toTimeString().slice(0, 5);
}

export const GmBroadcastPanel: React.FC<GmBroadcastPanelProps> = ({
  mode,
  canPublish,
  authorTag,
  currentStepPill,
  activeBroadcastText,
  nextStepPill,
  nextBroadcastText,
  isTwistActiveStep = false,
  serverTimeOffsetMs = 0,
  onCopy,
  onToast,
}) => {
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [syncError, setSyncError] = useState('');

  const [category, setCategory] = useState<AnnouncementCategory>('broadcast');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [pinned, setPinned] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  useEffect(() => {
    return subscribeAnnouncements({
      onList: (next) => {
        setSyncError('');
        setItems(next);
      },
      onError: (err) => setSyncError(err),
    });
  }, []);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const id = window.setTimeout(() => setConfirmDeleteId(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmDeleteId]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode !== 'gm' || !canPublish || publishBusy) return;
    audioFX.unlock();
    setFeedback(null);
    setPublishBusy(true);
    const res = await publishAnnouncementInCloud({
      title,
      body,
      category,
      pinned,
      authorTag: authorTag || '總控',
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });
    setPublishBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    setTitle('');
    setBody('');
    setPinned(false);
    setFeedback({ ok: true, message: `已發布公告「${res.item.title}」至全場手機！` });
    onToast?.('已發布全場公告');
  };

  const handleQuickPublishCurrentScript = async () => {
    if (mode !== 'gm' || !canPublish || publishBusy) return;
    audioFX.playTick();
    setPublishBusy(true);
    setFeedback(null);
    const res = await publishAnnouncementInCloud({
      title: `${currentStepPill}・大會廣播`,
      body: activeBroadcastText,
      category: isTwistActiveStep ? 'urgent' : 'broadcast',
      pinned: isTwistActiveStep,
      authorTag: authorTag || '總控',
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });
    setPublishBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    setFeedback({ ok: true, message: `已將「${currentStepPill}」廣播稿發布至全場公告欄！` });
    onToast?.('已發布當前階段廣播稿');
  };

  const handleTogglePin = async (item: AnnouncementItem) => {
    if (mode !== 'gm' || !canPublish || actionBusyId) return;
    audioFX.playTick();
    setActionBusyId(item.id);
    const res = await togglePinAnnouncementInCloud(
      item.id,
      !item.pinned,
      Date.now() + serverTimeOffsetRef.current,
    );
    setActionBusyId(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
    }
  };

  const handleDelete = async (item: AnnouncementItem) => {
    if (mode !== 'gm' || !canPublish || actionBusyId) return;
    if (confirmDeleteId !== item.id) {
      audioFX.playWarningTick();
      setConfirmDeleteId(item.id);
      return;
    }
    setConfirmDeleteId(null);
    setActionBusyId(item.id);
    const res = await deleteAnnouncementInCloud(item.id);
    setActionBusyId(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
    } else {
      audioFX.playTick();
      onToast?.('已刪除公告');
    }
  };

  const scriptsCard = (
    <section className="rounded-2xl pv-gold-card p-4 space-y-3 text-xs">
      <h2 className="font-serif text-base font-extrabold text-gold-200">
        🎙️ 當前回合廣播稿{mode === 'readonly' ? '（唯讀）' : ''}
      </h2>

      {/* Current Stage */}
      <div className="rounded-xl pv-well border border-gold-400/40 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="font-extrabold text-gold-200 text-xs">
            當前階段：{currentStepPill}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onCopy(activeBroadcastText, '已複製當前階段廣播稿！')}
              className="min-h-[36px] px-3 py-1 rounded-lg pv-btn-ghost border border-gold-400/40 text-[11px] font-extrabold text-gold-200 flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>一鍵複製</span>
            </button>
            {mode === 'gm' && canPublish && (
              <button
                type="button"
                disabled={publishBusy}
                onClick={() => void handleQuickPublishCurrentScript()}
                className="min-h-[36px] px-3 py-1 rounded-lg pv-btn-brass text-[11px] font-extrabold flex items-center gap-1 disabled:opacity-50"
              >
                <Megaphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>發布</span>
              </button>
            )}
          </div>
        </div>
        <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#e4f2eb] break-words select-all">
          {activeBroadcastText}
        </pre>
      </div>

      {/* Next Stage */}
      {nextStepPill && nextBroadcastText && (
        <div className="rounded-xl pv-well border border-white/15 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-extrabold text-[#cfe3da] text-xs">
              下一階段：{nextStepPill}
            </span>
            <button
              type="button"
              onClick={() => onCopy(nextBroadcastText, '已複製下一階段廣播稿！')}
              className="min-h-[36px] px-3 py-1 rounded-lg pv-btn-ghost border border-white/20 text-[11px] font-extrabold text-[#e4f2eb] flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>一鍵複製</span>
            </button>
          </div>
          <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#c7ddd3] break-words select-all">
            {nextBroadcastText}
          </pre>
        </div>
      )}
    </section>
  );

  const historyListCard = (
    <section className="rounded-2xl pv-gold-card p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5">
          <Megaphone className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
          <span>歷史公告列表（{items.length}）</span>
        </h2>
        {mode === 'readonly' && (
          <span className="text-[10.5px] font-bold text-[#9ebbb0]">唯讀檢視</span>
        )}
      </div>

      {syncError && (
        <div role="alert" className="rounded-xl bg-crimson-950/85 border border-rose-400/50 px-3 py-2 text-rose-100 font-bold">
          ⚠️ {syncError}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-xl bg-black/25 border border-white/10 p-4 text-center text-[#9ebbb0]">
          目前尚無公告紀錄
        </div>
      ) : (
        <div className="space-y-2 max-h-[400px] overflow-y-auto pr-0.5">
          {items.map((item) => (
            <article
              key={item.id}
              className={`rounded-xl border p-3 space-y-1.5 ${
                item.pinned
                  ? 'bg-emerald-950/55 border-gold-400/55'
                  : 'pv-well border-white/10'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {item.pinned && (
                      <span className="px-1.5 py-0.5 rounded bg-gold-400/20 border border-gold-300/50 text-[9.5px] font-extrabold text-gold-200">
                        置頂
                      </span>
                    )}
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${
                        CATEGORY_BADGE[item.category] ?? CATEGORY_BADGE.broadcast
                      }`}
                    >
                      {item.authorTag}
                    </span>
                    <span className="font-mono text-[10px] text-[#9ebbb0]">
                      {formatTimeHM(item.createdAtMs)}
                    </span>
                  </div>
                  <h3 className="font-bold text-sm text-white break-words">{item.title}</h3>
                </div>
                {mode === 'gm' && canPublish && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={actionBusyId === item.id}
                      aria-label={item.pinned ? '取消置頂' : '置頂公告'}
                      onClick={() => void handleTogglePin(item)}
                      className="min-h-[34px] min-w-[34px] rounded-lg pv-btn-ghost flex items-center justify-center text-gold-200"
                    >
                      {item.pinned ? (
                        <PinOff className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={actionBusyId === item.id}
                      aria-label="刪除公告"
                      onClick={() => void handleDelete(item)}
                      className={`min-h-[34px] px-2 rounded-lg border text-[10px] font-extrabold flex items-center gap-1 ${
                        confirmDeleteId === item.id
                          ? 'bg-crimson-700 border-amber-300 text-white'
                          : 'pv-btn-ghost text-rose-200'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      {confirmDeleteId === item.id && <span>確認</span>}
                    </button>
                  </div>
                )}
              </div>
              <p className="text-xs text-[#d6e7df] whitespace-pre-wrap leading-relaxed break-words">
                {item.body}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );

  if (mode === 'readonly') {
    return (
      <div className="space-y-3">
        {scriptsCard}
        {historyListCard}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* GM Compose Announcement Form */}
      <section className="rounded-2xl pv-gold-card p-4 space-y-3 text-xs">
        <h2 className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5">
          <Send className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
          <span>發布全場公告</span>
        </h2>

        <form onSubmit={(e) => void handlePublish(e)} className="space-y-2.5">
          <div className="grid grid-cols-4 gap-1.5">
            {CATEGORY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  setCategory(opt.id);
                }}
                className={`min-h-[36px] px-1.5 py-1 rounded-lg border text-[10.5px] font-extrabold ${
                  category === opt.id
                    ? 'bg-gold-400 text-pine-950 border-gold-200'
                    : 'pv-well border-white/15 text-[#bfd7cd]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <input
            type="text"
            maxLength={80}
            aria-label="公告標題"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="輸入公告標題（例如：集合通知）"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-well border border-gold-500/40 text-xs font-bold text-white placeholder:text-[#78978a] focus:outline-none focus:border-gold-300"
          />

          <textarea
            rows={3}
            maxLength={2000}
            aria-label="公告內文"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="輸入要同步推送給全場玩家手機的公告內容…"
            className="w-full px-3 py-2 rounded-xl pv-well border border-gold-500/40 text-xs text-white placeholder:text-[#78978a] focus:outline-none focus:border-gold-300"
          />

          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-[11px] font-bold text-[#d5e7de] cursor-pointer">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="w-4 h-4 accent-amber-400"
              />
              <span>置頂公告</span>
            </label>
            <button
              type="submit"
              disabled={!canPublish || publishBusy || !title.trim() || !body.trim()}
              className="min-h-[44px] px-5 py-2 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center gap-1.5 disabled:opacity-45"
            >
              <Send className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{publishBusy ? '發布中…' : '立即發布'}</span>
            </button>
          </div>
        </form>

        {feedback && (
          <div
            role={feedback.ok ? 'status' : 'alert'}
            className={`rounded-xl px-3 py-2 text-xs font-bold border ${
              feedback.ok
                ? 'bg-emerald-950/80 border-emerald-400/50 text-emerald-100'
                : 'bg-crimson-900/80 border-rose-400/55 text-rose-100'
            }`}
          >
            {feedback.ok ? '✅ ' : '❌ '}
            {feedback.message}
          </div>
        )}
      </section>

      {scriptsCard}
      {historyListCard}
    </div>
  );
};
