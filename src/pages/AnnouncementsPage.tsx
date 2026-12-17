import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Megaphone,
  Pin,
  PinOff,
  Send,
  Shield,
  Trash2,
} from 'lucide-react';
import {
  deleteAnnouncementInCloud,
  markAnnouncementsRead,
  publishAnnouncementInCloud,
  subscribeAnnouncements,
  togglePinAnnouncementInCloud,
  type AnnouncementCategory,
  type AnnouncementItem,
} from '../lib/announcements';
import { audioFX } from '../lib/audio';
import { getFirebaseConfig, isLiveSyncConfigured } from '../lib/firebaseConfig';
import {
  getStaffCloudRole,
  subscribeStaffCloudAuth,
  type LiveConnectionStatus,
  type StaffCloudRole,
} from '../lib/liveSync';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';
import { EditableText } from '../components/EditableText';

export interface AnnouncementsPageProps {
  isGmMode: boolean;
  twistUnlocked: boolean;
  liveStatus?: LiveConnectionStatus;
  liveSyncError?: string;
  serverTimeOffsetMs?: number;
  onBack: () => void;
  onGoToGmLogin?: () => void;
  onReadAnnouncements?: (latestMs: number) => void;
}

const CATEGORY_META: Record<
  AnnouncementCategory,
  { label: string; emoji: string; badgeClass: string }
> = {
  broadcast: {
    label: '全場廣播',
    emoji: '📢',
    badgeClass: 'bg-gold-500/20 border-gold-400/50 text-gold-200',
  },
  omen: {
    label: '事件通知',
    emoji: '🌠',
    badgeClass: 'bg-purple-900/60 border-purple-400/50 text-purple-200',
  },
  urgent: {
    label: '緊急警報',
    emoji: '⚠️',
    badgeClass: 'bg-crimson-900/80 border-rose-400/60 text-rose-100',
  },
  info: {
    label: '活動資訊',
    emoji: 'ℹ️',
    badgeClass: 'bg-emerald-950/80 border-emerald-400/50 text-emerald-200',
  },
};

function formatTimeHM(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '剛剛';
  return new Date(ms).toTimeString().slice(0, 5);
}

export const AnnouncementsPage: React.FC<AnnouncementsPageProps> = ({
  isGmMode,
  twistUnlocked,
  liveStatus = 'unconfigured',
  liveSyncError = '',
  serverTimeOffsetMs = 0,
  onBack,
  onGoToGmLogin,
  onReadAnnouncements,
}) => {
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);
  const firebaseCfg = useMemo(() => getFirebaseConfig(), []);
  const [cloudRole, setCloudRole] = useState<StaffCloudRole>('none');
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [syncError, setSyncError] = useState<string>('');

  const [category, setCategory] = useState<AnnouncementCategory>('broadcast');
  const [title, setTitle] = useState<string>('');
  const [body, setBody] = useState<string>('');
  const [pinned, setPinned] = useState<boolean>(false);
  const [publishBusy, setPublishBusy] = useState<boolean>(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  useEffect(() => {
    if (!isGmMode || !syncConfigured) {
      setCloudRole('none');
      return;
    }
    return subscribeStaffCloudAuth((user) => {
      setCloudRole(getStaffCloudRole(user, firebaseCfg.defaultStaffEmail));
    });
  }, [isGmMode, syncConfigured, firebaseCfg.defaultStaffEmail]);

  useEffect(() => {
    return subscribeAnnouncements({
      onList: (next) => {
        setSyncError('');
        setItems(next);
        const latest = next.reduce((max, i) => Math.max(max, i.createdAtMs), 0);
        if (latest > 0) {
          markAnnouncementsRead(latest);
          onReadAnnouncements?.(latest);
        }
      },
      onError: (err) => setSyncError(err),
    });
  }, [onReadAnnouncements]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const id = window.setTimeout(() => setConfirmDeleteId(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmDeleteId]);

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';
  const isStaffCloudAuthed = !syncConfigured || cloudRole === 'command' || cloudRole === 'staff';

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isGmMode || publishBusy) return;
    audioFX.unlock();
    setFeedback(null);
    setPublishBusy(true);
    const res = await publishAnnouncementInCloud({
      title,
      body,
      category,
      pinned,
      authorTag: cloudRole === 'staff' ? '關主 GM' : '總控 GM',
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
    setFeedback({ ok: true, message: `已發佈公告「${res.item.title}」至全場手機！` });
  };

  const handleTogglePin = async (item: AnnouncementItem) => {
    if (!isGmMode || actionBusyId) return;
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
    if (!isGmMode || actionBusyId) return;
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
    }
  };

  return (
    <div className="max-w-lg mx-auto px-3.5 pt-4 pb-8 space-y-4">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            onBack();
          }}
          className="min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center gap-1.5 shrink-0"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{isGmMode ? '返回 GM 控場台' : '返回'}</span>
        </button>

        <EditableText
          as="h1"
          copyKey="page__announcements__title"
          fallback="公告欄"
          className="font-serif text-lg font-extrabold text-gold-200 tracking-wide truncate"
        />

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-bold shrink-0 ${
            !syncConfigured
              ? `${wellClass} border-white/15 text-[#b8d1c6]`
              : liveStatus === 'connected'
              ? 'bg-emerald-950/80 border-emerald-400/55 text-emerald-200'
              : 'bg-amber-950/80 border-amber-400/55 text-amber-200'
          }`}
        >
          {isGmMode && <Shield className="w-3 h-3 text-gold-300" aria-hidden="true" />}
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full ${
              !syncConfigured
                ? 'bg-[#84a697]'
                : liveStatus === 'connected'
                ? 'bg-emerald-400 pv-live-dot'
                : 'bg-amber-400'
            }`}
          />
          <span>
            {!syncConfigured
              ? '本機模式'
              : liveStatus === 'connected'
              ? '即時同步'
              : liveStatus === 'offline'
              ? '已離線'
              : '連線中'}
          </span>
        </span>
      </header>

      {/* Hero Summary */}
      <section className={`rounded-2xl ${cardClass} pv-hero-plaque p-4 text-center space-y-2`}>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/35 border border-gold-500/30 text-[10px] font-mono font-bold tracking-[0.16em] text-gold-300">
          <Megaphone className="w-3 h-3" aria-hidden="true" />
          <span>{isGmMode ? 'GM 即時公告發佈台' : '極地山村・大會最新通知'}</span>
        </div>
        <h2 className="font-serif text-xl font-extrabold text-gold-200">
          {isGmMode ? '即時公告發佈與管理' : '現場最新公告'}
        </h2>
        <ChristmasGarlandDivider twistUnlocked={twistUnlocked} />
        <p className="text-xs text-[#b8d1c6] leading-relaxed">
          {isGmMode ? (
            '在此直接發佈全場公告、緊急警報或置頂重要提醒，所有玩家打開「公告欄」即可即時收看。'
          ) : (
            <EditableText
              copyKey="page__announcements__desc_player"
              fallback="所有全場廣播、事件通知與臨時安排會即時顯示於此，請定時留意置頂訊息。"
            />
          )}
        </p>
      </section>

      {(syncError || liveSyncError) && (
        <div
          role="alert"
          className="rounded-xl bg-crimson-900/80 border border-rose-400/50 px-3 py-2 text-xs font-bold text-rose-100 text-center"
        >
          {syncError || liveSyncError}
        </div>
      )}

      {/* GM Direct Publish Form */}
      {isGmMode && (
        <section className={`rounded-2xl ${cardClass} p-4 space-y-3 text-xs`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif font-extrabold text-[15px] text-gold-200 flex items-center gap-1.5">
              <Send className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
              <span>📢 發佈新公告</span>
            </h3>
            {syncConfigured && !isStaffCloudAuthed && onGoToGmLogin && (
              <button
                type="button"
                onClick={onGoToGmLogin}
                className="min-h-[36px] px-2.5 py-1 rounded-xl pv-btn-brass text-[11px] font-extrabold shrink-0"
              >
                ☁️ 登入雲端帳號
              </button>
            )}
          </div>

          {syncConfigured && !isStaffCloudAuthed && (
            <div className="rounded-xl bg-sky-950/75 border border-sky-400/45 px-3 py-2 text-[11px] font-bold text-sky-100">
              請先於控場台設定中登入工作人員／總控 Firebase 雲端帳號，即可發佈跨手機即時公告。
            </div>
          )}

          <form onSubmit={handlePublish} className="space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(['broadcast', 'urgent', 'omen', 'info'] as const).map((cat) => {
                const meta = CATEGORY_META[cat];
                const selected = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      audioFX.playTick();
                      setCategory(cat);
                    }}
                    className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-[11px] font-extrabold transition-colors ${
                      selected
                        ? 'pv-btn-brass'
                        : `${wellClass} border-white/15 text-[#cfe3da] hover:text-white`
                    }`}
                  >
                    {meta.emoji} {meta.label}
                  </button>
                );
              })}
            </div>

            <div>
              <label htmlFor="ann-title-input" className="block text-[11px] font-bold text-gold-300 mb-1">
                公告標題
              </label>
              <input
                id="ann-title-input"
                type="text"
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：第 2 回合轉場提醒／緊急通知"
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl ${wellClass} border border-gold-500/35 text-sm font-bold text-white placeholder:text-[#6e8f81] focus:outline-none focus:border-gold-300`}
              />
            </div>

            <div>
              <label htmlFor="ann-body-input" className="block text-[11px] font-bold text-gold-300 mb-1">
                公告內容
              </label>
              <textarea
                id="ann-body-input"
                rows={3}
                maxLength={2000}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="輸入要發佈給全場參加者的訊息…"
                className={`w-full px-3 py-2 rounded-xl ${wellClass} border border-gold-500/35 text-xs text-[#f2efe4] placeholder:text-[#6e8f81] leading-relaxed focus:outline-none focus:border-gold-300`}
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                aria-pressed={pinned}
                onClick={() => {
                  audioFX.playTick();
                  setPinned((v) => !v);
                }}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-extrabold flex items-center gap-1.5 ${
                  pinned
                    ? 'bg-gold-400/20 border-gold-300 text-gold-200'
                    : `${wellClass} border-white/15 text-[#cfe3da]`
                }`}
              >
                <Pin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{pinned ? '✓ 已設為置頂' : '設為置頂公告'}</span>
              </button>

              <button
                type="submit"
                disabled={publishBusy || !title.trim() || !body.trim() || !isStaffCloudAuthed}
                className="min-h-[44px] px-4 py-2 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-45"
              >
                <Send className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{publishBusy ? '發佈中…' : '立即發佈公告'}</span>
              </button>
            </div>

            {feedback && (
              <div
                role="status"
                className={`rounded-xl px-3 py-2 text-xs font-bold border ${
                  feedback.ok
                    ? 'bg-emerald-950/80 border-emerald-400/55 text-emerald-200'
                    : 'bg-crimson-900/80 border-rose-400/55 text-rose-100'
                }`}
              >
                {feedback.message}
              </div>
            )}
          </form>
        </section>
      )}

      {/* Announcements List */}
      <section aria-label="公告列表" className="space-y-2.5">
        {items.length === 0 ? (
          <div className={`rounded-2xl ${wellClass} p-6 text-center space-y-1.5`}>
            <div className="text-2xl" aria-hidden="true">
              📢
            </div>
            <div className="text-sm font-extrabold text-gold-200">暫時未有最新公告</div>
            <p className="text-xs text-[#a5c1b5]">
              {isGmMode ? '於上方輸入內容後按「立即發佈公告」，全場會即時同步收到。' : '請留意大會通知或稍後再查看。'}
            </p>
          </div>
        ) : (
          items.map((item) => {
            const cat = CATEGORY_META[item.category];
            const isDeletingConfirm = confirmDeleteId === item.id;
            return (
              <article
                key={item.id}
                className={`rounded-2xl p-4 space-y-2.5 border ${
                  item.pinned
                    ? `${cardClass} border-gold-300/65 shadow-lg`
                    : `${cardClass} border-white/15`
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    {item.pinned && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gold-400/20 border border-gold-300/60 text-[10px] font-extrabold text-gold-200">
                        <Pin className="w-3 h-3" aria-hidden="true" />
                        <span>置頂</span>
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${cat.badgeClass}`}
                    >
                      <span>{cat.emoji}</span>
                      <span>{cat.label}</span>
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-[10.5px] text-[#9bb8ab] shrink-0">
                    {formatTimeHM(item.createdAtMs)} · {item.authorTag}
                  </span>
                </div>

                <h3 className="font-serif text-[15px] font-extrabold text-gold-200 leading-snug">
                  {item.title}
                </h3>

                <p className="text-xs text-[#e8f0ec] whitespace-pre-wrap leading-relaxed">
                  {item.body}
                </p>

                {isGmMode && (
                  <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-white/10">
                    <button
                      type="button"
                      disabled={actionBusyId === item.id || !isStaffCloudAuthed}
                      onClick={() => void handleTogglePin(item)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl pv-btn-ghost text-[11px] font-extrabold flex items-center gap-1 disabled:opacity-45"
                    >
                      {item.pinned ? (
                        <>
                          <PinOff className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>取消置頂</span>
                        </>
                      ) : (
                        <>
                          <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>置頂</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={actionBusyId === item.id || !isStaffCloudAuthed}
                      onClick={() => void handleDelete(item)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-[11px] font-extrabold flex items-center gap-1 disabled:opacity-45 ${
                        isDeletingConfirm
                          ? 'bg-crimson-700 border-amber-300 text-white'
                          : 'pv-btn-ghost border-rose-500/40 text-rose-200'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isDeletingConfirm ? '再點確認刪除' : '刪除'}</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>
    </div>
  );
};
