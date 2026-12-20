import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  LogOut,
  Pencil,
  Shield,
  Sparkles,
} from 'lucide-react';
import { useSiteCopy } from '../context/SiteCopyContext';
import { FORMAL_MISSION_COUNT } from '../data/physicalPuzzles';
import { audioFX } from '../lib/audio';
import { getFirebaseConfig, isLiveSyncConfigured } from '../lib/firebaseConfig';
import { signInStaffCloud } from '../lib/liveSync';
import { switchFromStaffToPlayerCloud } from '../lib/playerIdentity';
import { clearGmSession } from '../lib/roleSession';
import { canUserEditSiteCopy } from '../lib/siteCopy';

interface EditorPortalPageProps {
  twistUnlocked: boolean;
  onNavigate: (hash: string) => void;
  onBack: () => void;
}

export const EditorPortalPage: React.FC<EditorPortalPageProps> = ({
  twistUnlocked,
  onNavigate,
  onBack,
}) => {
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);
  const firebaseCfg = useMemo(() => getFirebaseConfig(), []);
  const {
    authUser,
    canEdit,
    editMode,
    setEditMode,
    openStudio,
    publicState,
  } = useSiteCopy();

  const defaultEditorEmail = firebaseCfg.defaultEditorEmail || 'editor@polar-village.hk';
  const [email, setEmail] = useState(defaultEditorEmail);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    audioFX.unlock();
    setBusy(true);
    setErrorMsg('');
    const res = await signInStaffCloud(email, password);
    setBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setErrorMsg(res.error);
      return;
    }
    if (!canUserEditSiteCopy(res.user)) {
      audioFX.playError();
      setErrorMsg(
        `此帳號（${res.user.email}）沒有文案編輯權限；請改用文案編輯帳號（${defaultEditorEmail}）或總控帳號（${firebaseCfg.defaultStaffEmail}）登入。`,
      );
      return;
    }
    audioFX.playVictory();
    setPassword('');
  };

  const handleLogout = async () => {
    audioFX.playTick();
    setEditMode(false);
    if (syncConfigured) {
      await switchFromStaffToPlayerCloud();
    } else {
      clearGmSession();
    }
  };

  return (
    <div className="max-w-lg mx-auto px-3.5 pt-4 pb-8 space-y-4">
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
          <span>返回首頁</span>
        </button>

        <h1 className="font-serif text-lg font-extrabold text-gold-200 tracking-wide truncate">
          文案與 36 題編輯室
        </h1>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-bold shrink-0 ${
            canEdit
              ? 'bg-emerald-950/80 border-emerald-400/55 text-emerald-200'
              : `${wellClass} border-gold-400/35 text-gold-200`
          }`}
        >
          <Shield className="w-3 h-3" aria-hidden="true" />
          <span>{canEdit ? '已授權編輯' : '等待登入'}</span>
        </span>
      </header>

      <section className={`rounded-2xl ${cardClass} pv-hero-plaque p-4 space-y-2.5 text-center`}>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/35 border border-gold-400/40 text-[11px] font-bold text-gold-200">
          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
          <span>零程式碼・網頁直編與 Excel 匯入專用入口</span>
        </div>
        <h2 className="font-serif text-xl font-extrabold text-gold-200">
          免碰程式碼，直接修改網頁文字與 {FORMAL_MISSION_COUNT} 題任務
        </h2>
        <p className="text-xs text-[#c5dcd2] leading-relaxed">
          文案編輯員登入後只可修改頁面文字與任務題庫，無法改動全場計時、反轉或保密陣營庫，團隊協作最安心。
        </p>
      </section>

      {!canEdit ? (
        syncConfigured ? (
          <section className={`rounded-2xl ${cardClass} p-4 space-y-3 text-xs`}>
            <div className="flex items-center gap-2 font-serif text-base font-extrabold text-gold-200">
              <Lock className="w-4 h-4 text-gold-300" aria-hidden="true" />
              <span>登入文案編輯員或總控帳號</span>
            </div>

            {authUser && (
              <div className="rounded-xl bg-amber-950/70 border border-amber-400/50 px-3 py-2 text-amber-100">
                目前登入帳號為 <span className="font-mono">{authUser.email}</span>（無文案編輯權限）；請改用文案編輯帳號登入。
              </div>
            )}

            <form onSubmit={(e) => void handleLogin(e)} className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="editor-email" className="block font-bold text-gold-200">
                  編輯帳號電郵
                </label>
                <div className="flex items-center gap-1.5 flex-wrap pb-1">
                  <button
                    type="button"
                    onClick={() => setEmail(defaultEditorEmail)}
                    className="px-2.5 py-1 rounded-full pv-well border border-gold-400/40 text-[10.5px] font-mono font-bold text-gold-200"
                  >
                    編輯員 ({defaultEditorEmail})
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmail(firebaseCfg.defaultStaffEmail)}
                    className="px-2.5 py-1 rounded-full pv-well border border-white/15 text-[10.5px] font-mono font-bold text-[#bfd7cd]"
                  >
                    總控 ({firebaseCfg.defaultStaffEmail})
                  </button>
                </div>
                <input
                  id="editor-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={`w-full min-h-[46px] px-3 py-2 rounded-xl ${wellClass} border border-gold-500/40 font-mono text-xs font-bold text-white`}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="editor-password" className="block font-bold text-gold-200">
                  密碼
                </label>
                <input
                  id="editor-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="輸入 Firebase Authentication 密碼"
                  className={`w-full min-h-[46px] px-3 py-2 rounded-xl ${wellClass} border border-gold-500/40 text-sm text-white`}
                />
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl bg-crimson-900/80 border border-rose-400/55 px-3 py-2 text-rose-100 font-bold flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[48px] rounded-xl pv-btn-brass font-extrabold text-sm flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>{busy ? '登入驗證中…' : '登入文案編輯工作台'}</span>
              </button>
            </form>
          </section>
        ) : (
          <section className={`rounded-2xl ${cardClass} p-4 space-y-3 text-xs`}>
            <div className="font-bold text-gold-200">目前為單機離線模式</div>
            <p className="text-[#bfd7cd] leading-relaxed">
              請先進入 <span className="font-mono text-gold-200">#/gm</span> 解鎖工作人員模式，即可啟用本機直編預覽與匯出 Excel。
            </p>
            <button
              type="button"
              onClick={() => onNavigate('#/gm')}
              className="w-full min-h-[46px] rounded-xl pv-btn-brass font-extrabold text-xs"
            >
              前往 #/gm 解鎖工作人員模式
            </button>
          </section>
        )
      ) : (
        <section className={`rounded-2xl ${cardClass} p-4 space-y-3 text-xs`}>
          <div className="rounded-xl bg-emerald-950/65 border border-emerald-400/50 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-extrabold text-emerald-200 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>已進入編輯授權模式</span>
              </div>
              <div className="text-[11px] text-emerald-100/85 font-mono truncate mt-0.5">
                {authUser?.email ?? '本機 GM 預覽'} · 已覆寫 {Object.keys(publicState.texts).length} 段文案
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="min-h-[38px] px-3 py-1 rounded-xl pv-btn-ghost text-[11px] font-bold text-rose-200 flex items-center gap-1 shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>登出</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              setEditMode(true);
              onNavigate('#/');
            }}
            className="w-full min-h-[54px] px-4 py-3 rounded-xl pv-btn-brass font-extrabold text-sm flex items-center justify-center gap-2"
          >
            <Pencil className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {editMode
                ? '✏️ 直編模式已開啟 → 返回規則手冊點字修改'
                : '✏️ 開啟「網頁直編模式」並前往規則手冊'}
            </span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                openStudio('missions');
              }}
              className="min-h-[48px] px-3 py-2.5 rounded-xl pv-btn-ghost border border-gold-400/45 font-extrabold text-xs text-gold-200 flex items-center justify-center gap-1.5"
            >
              <span>🧩 填寫 {FORMAL_MISSION_COUNT} 題任務內容</span>
            </button>

            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                openStudio('csv');
              }}
              className="min-h-[48px] px-3 py-2.5 rounded-xl pv-btn-ghost border border-gold-400/45 font-extrabold text-xs text-gold-200 flex items-center justify-center gap-1.5"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>📊 Excel / CSV 匯出匯入</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              openStudio('texts');
            }}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost font-bold text-xs text-[#cfe2d9]"
          >
            📋 開啟全站文案搜尋總表（含時段廣播、據點、事件卡）
          </button>
        </section>
      )}
    </div>
  );
};
