import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  LogOut,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import { audioFX } from '../lib/audio';
import { getFirebaseConfig, isLiveSyncConfigured } from '../lib/firebaseConfig';
import {
  canUserOperateJailer,
  signInStaffCloud,
  subscribeStaffCloudAuth,
  type LiveAuthUser,
  type LiveConnectionStatus,
} from '../lib/liveSync';
import { OFFICIAL_PLAYER_COUNT, formatPlayerLabel } from '../lib/playerConfig';
import { verifyJailerPin } from '../lib/prng';
import { isGmSessionUnlocked } from '../lib/roleSession';
import {
  JAIL_THRESHOLD,
  type SnitchExposureRecord,
  type SnitchRosterEntry,
} from '../lib/snitchSystem';
import {
  forceJailPlayerInCloud,
  releaseJailedPlayerInCloud,
  subscribeJailerOverview,
} from '../lib/snitchSystemGm';

const JAILER_LOCAL_SESSION_KEY = 'polar_jailer_local_v1';

export interface JailerDashboardPageProps {
  twistUnlocked: boolean;
  liveStatus?: LiveConnectionStatus;
  serverTimeOffsetMs?: number;
  onReturnToPlayer: () => Promise<void> | void;
  onNavigate?: (hash: string) => void;
}

function formatClockHMS(ms?: number): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 8);
}

export const JailerDashboardPage: React.FC<JailerDashboardPageProps> = ({
  twistUnlocked,
  liveStatus = 'unconfigured',
  serverTimeOffsetMs = 0,
  onReturnToPlayer,
}) => {
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);
  const firebaseCfg = useMemo(() => getFirebaseConfig(), []);
  const defaultJailerEmail = firebaseCfg.defaultJailerEmail || 'jailer@polar-village.hk';

  const [authUser, setAuthUser] = useState<LiveAuthUser | null>(null);
  const [email, setEmail] = useState(defaultJailerEmail);
  const [password, setPassword] = useState('');
  const [localPin, setLocalPin] = useState('');
  const [localUnlocked, setLocalUnlocked] = useState<boolean>(() => {
    if (isLiveSyncConfigured()) return false;
    try {
      return isGmSessionUnlocked() || sessionStorage.getItem(JAILER_LOCAL_SESSION_KEY) === '1';
    } catch {
      return isGmSessionUnlocked();
    }
  });
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [exposures, setExposures] = useState<Record<string, SnitchExposureRecord>>({});
  const [roster, setRoster] = useState<SnitchRosterEntry[]>([]);
  const [playerNames, setPlayerNames] = useState<Record<string, string>>({});
  const [syncError, setSyncError] = useState('');

  const [confirmReleaseCard, setConfirmReleaseCard] = useState<string | null>(null);
  const [confirmForceJailCard, setConfirmForceJailCard] = useState<string | null>(null);
  const [selectedJailCard, setSelectedJailCard] = useState<string>('1');
  const [busyCard, setBusyCard] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const [historyOpen, setHistoryOpen] = useState(true);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  useEffect(() => {
    if (!syncConfigured) {
      setAuthUser(null);
      return;
    }
    return subscribeStaffCloudAuth((user) => {
      setAuthUser(user);
    });
  }, [syncConfigured]);

  const authorized = syncConfigured ? canUserOperateJailer(authUser) : localUnlocked;

  useEffect(() => {
    if (!authorized) {
      setExposures({});
      setRoster([]);
      setPlayerNames({});
      setSyncError('');
      return;
    }
    return subscribeJailerOverview({
      onExposures: (map) => {
        setSyncError('');
        setExposures(map);
      },
      onRoster: setRoster,
      onPlayerNames: setPlayerNames,
      onError: setSyncError,
    });
  }, [authorized]);

  useEffect(() => {
    if (!confirmReleaseCard) return;
    const id = window.setTimeout(() => setConfirmReleaseCard(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmReleaseCard]);

  useEffect(() => {
    if (!confirmForceJailCard) return;
    const id = window.setTimeout(() => setConfirmForceJailCard(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmForceJailCard]);

  useEffect(() => {
    if (!toastMsg) return;
    const id = window.setTimeout(() => setToastMsg(''), 3200);
    return () => window.clearTimeout(id);
  }, [toastMsg]);

  const resolvePlayerName = (cardSerial: string): string => {
    return (
      playerNames[cardSerial]?.trim() ||
      roster.find((r) => r.cardSerial === cardSerial)?.playerName ||
      `村民 ${cardSerial}`
    );
  };

  const freePlayersList = useMemo(
    () =>
      Array.from({ length: OFFICIAL_PLAYER_COUNT }, (_, idx) => {
        const cardSerial = String(idx + 1);
        const rec = exposures[cardSerial];
        return {
          cardSerial,
          exposedCount: rec?.exposedCount ?? 0,
          isJailed: Boolean(rec?.isJailed),
        };
      }).filter((p) => !p.isJailed),
    [exposures],
  );

  useEffect(() => {
    if (freePlayersList.length === 0) {
      if (selectedJailCard !== '') setSelectedJailCard('');
      return;
    }
    if (!freePlayersList.some((p) => p.cardSerial === selectedJailCard)) {
      setSelectedJailCard(freePlayersList[0].cardSerial);
    }
  }, [freePlayersList, selectedJailCard]);

  const jailedList = useMemo(
    () =>
      Object.values(exposures)
        .filter((rec) => rec.isJailed)
        .sort(
          (a, b) =>
            (a.jailedAtMs ?? 0) - (b.jailedAtMs ?? 0) ||
            Number(a.cardSerial) - Number(b.cardSerial),
        ),
    [exposures],
  );

  const warningList = useMemo(
    () =>
      Object.values(exposures)
        .filter((rec) => !rec.isJailed && rec.exposedCount >= 3 && rec.exposedCount < JAIL_THRESHOLD)
        .sort((a, b) => b.exposedCount - a.exposedCount || Number(a.cardSerial) - Number(b.cardSerial)),
    [exposures],
  );

  const releasedList = useMemo(
    () =>
      Object.values(exposures)
        .filter((rec) => !rec.isJailed && Boolean(rec.releasedAtMs))
        .sort((a, b) => (b.releasedAtMs ?? 0) - (a.releasedAtMs ?? 0)),
    [exposures],
  );

  const handleCloudLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginBusy) return;
    audioFX.unlock();
    setLoginBusy(true);
    setLoginError('');
    const res = await signInStaffCloud(email, password);
    setLoginBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setLoginError(res.error);
      return;
    }
    if (!canUserOperateJailer(res.user)) {
      audioFX.playError();
      setLoginError(
        `此帳號（${res.user.email}）沒有獄卒放人權限；請使用獄卒帳號（${defaultJailerEmail}）或總控帳號（${firebaseCfg.defaultStaffEmail}）。`,
      );
      return;
    }
    setPassword('');
    audioFX.playVictory();
  };

  const handleLocalUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    audioFX.unlock();
    if (verifyJailerPin(localPin)) {
      try {
        sessionStorage.setItem(JAILER_LOCAL_SESSION_KEY, '1');
      } catch {
        // ignore
      }
      setLocalUnlocked(true);
      setLocalPin('');
      setLoginError('');
      audioFX.playVictory();
    } else {
      audioFX.playError();
      setLoginError('獄卒通行碼不正確，請確認後重試。');
    }
  };

  const handleReleaseTap = async (rec: SnitchExposureRecord) => {
    if (busyCard) return;
    if (confirmReleaseCard !== rec.cardSerial) {
      audioFX.playWarningTick();
      setConfirmReleaseCard(rec.cardSerial);
      return;
    }
    setConfirmReleaseCard(null);
    setBusyCard(rec.cardSerial);
    const actorTag = authUser?.email === firebaseCfg.defaultStaffEmail ? '總控 GM' : '獄卒';
    const res = await releaseJailedPlayerInCloud(
      rec.cardSerial,
      actorTag,
      Date.now() + serverTimeOffsetRef.current,
    );
    setBusyCard(null);
    if (!res.ok) {
      audioFX.playError();
      setToastMsg(`❌ ${res.error}`);
      return;
    }
    audioFX.playVictory();
    setToastMsg(`✅ 已釋放 ${formatPlayerLabel(rec.cardSerial)}・${resolvePlayerName(rec.cardSerial)}，對方手機將立即解除封鎖！`);
  };

  const handleForceJailTap = async (cardSerial: string) => {
    if (busyCard || !cardSerial) return;
    if (confirmForceJailCard !== cardSerial) {
      audioFX.playWarningTick();
      setConfirmForceJailCard(cardSerial);
      return;
    }
    setConfirmForceJailCard(null);
    setBusyCard(cardSerial);
    const actorTag =
      authUser?.email === firebaseCfg.defaultStaffEmail ? '總控 GM 強制收押' : '獄卒強制收押';
    const res = await forceJailPlayerInCloud(
      cardSerial,
      actorTag,
      Date.now() + serverTimeOffsetRef.current,
    );
    setBusyCard(null);
    if (!res.ok) {
      audioFX.playError();
      setToastMsg(`❌ ${res.error}`);
      return;
    }
    audioFX.playWarningTick();
    setToastMsg(
      `⛓️ 已強制收押 ${formatPlayerLabel(cardSerial)}・${resolvePlayerName(cardSerial)}，對方手機將立即進入坐監封鎖！`,
    );
  };

  const handleLogout = async () => {
    audioFX.playTick();
    try {
      sessionStorage.removeItem(JAILER_LOCAL_SESSION_KEY);
    } catch {
      // ignore
    }
    setLocalUnlocked(false);
    await onReturnToPlayer();
  };

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';

  return (
    <div className="max-w-lg mx-auto px-3.5 pt-4 pb-10 space-y-4">
      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center gap-1.5 shrink-0"
        >
          {authorized ? (
            <>
              <LogOut className="w-4 h-4 text-rose-200 shrink-0" aria-hidden="true" />
              <span>登出返回玩家</span>
            </>
          ) : (
            <>
              <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>返回首頁</span>
            </>
          )}
        </button>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-bold shrink-0 ${
            authorized
              ? 'bg-emerald-950/80 border-emerald-400/55 text-emerald-200'
              : `${wellClass} border-gold-400/35 text-gold-200`
          }`}
        >
          <Lock className="w-3 h-3" aria-hidden="true" />
          <span>{authorized ? (syncConfigured ? '☁️ 獄卒連線中' : '單機獄卒模式') : '獄卒入口'}</span>
        </span>
      </header>

      <section className={`rounded-2xl ${cardClass} pv-hero-plaque p-4 text-center space-y-1.5`}>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-950/65 border border-rose-400/45 text-[11px] font-extrabold text-rose-200">
          <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
          <span>監獄專屬控場面板・僅負責解鎖坐監</span>
        </div>
        <h1 className="font-serif text-xl sm:text-2xl font-extrabold text-gold-200 tracking-wide">
          🔒 獄卒監獄控場台
        </h1>
        <p className="text-xs text-[#c5dcd2] leading-relaxed">
          即時顯示累計被成功指證滿 <span className="font-mono font-bold text-gold-200">{JAIL_THRESHOLD} 次</span> 的坐監玩家名單；點擊「一鍵解鎖／釋放」後，對方手機上的封鎖彈窗會立即消失。
        </p>
      </section>

      {!authorized ? (
        syncConfigured ? (
          <section className={`rounded-2xl ${cardClass} p-4 space-y-3 text-xs`}>
            <div className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-gold-300" aria-hidden="true" />
              <span>登入獄卒或總控雲端帳號</span>
            </div>

            {authUser && (
              <div className="rounded-xl bg-amber-950/75 border border-amber-400/50 px-3 py-2 text-amber-100">
                目前登入：<span className="font-mono">{authUser.email}</span>（無獄卒權限），請切換至獄卒或總控帳號。
              </div>
            )}

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setEmail(defaultJailerEmail);
                  setLoginError('');
                }}
                className={`px-2.5 py-1 rounded-full border text-[10.5px] font-mono font-bold ${
                  email.trim().toLowerCase() === defaultJailerEmail.toLowerCase()
                    ? 'bg-gold-400/25 border-gold-300 text-gold-200'
                    : 'pv-well border-white/15 text-[#bfd7cd]'
                }`}
              >
                獄卒 ({defaultJailerEmail})
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmail(firebaseCfg.defaultStaffEmail);
                  setLoginError('');
                }}
                className={`px-2.5 py-1 rounded-full border text-[10.5px] font-mono font-bold ${
                  email.trim().toLowerCase() === firebaseCfg.defaultStaffEmail.toLowerCase()
                    ? 'bg-gold-400/25 border-gold-300 text-gold-200'
                    : 'pv-well border-white/15 text-[#bfd7cd]'
                }`}
              >
                總控 ({firebaseCfg.defaultStaffEmail})
              </button>
            </div>

            <form onSubmit={(e) => void handleCloudLogin(e)} className="space-y-3">
              <label className="block space-y-1">
                <span className="font-bold text-gold-200">帳號電郵</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setLoginError('');
                  }}
                  className={`w-full min-h-[46px] px-3 py-2 rounded-xl ${wellClass} border border-gold-500/40 font-mono text-xs font-bold text-white`}
                />
              </label>
              <label className="block space-y-1">
                <span className="font-bold text-gold-200">密碼</span>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setLoginError('');
                  }}
                  placeholder="輸入 Firebase Authentication 密碼"
                  className={`w-full min-h-[46px] px-3 py-2 rounded-xl ${wellClass} border border-gold-500/40 text-sm text-white`}
                />
              </label>

              {loginError && (
                <div
                  role="alert"
                  className="rounded-xl bg-crimson-900/80 border border-rose-400/55 px-3 py-2 text-rose-100 font-bold flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{loginError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loginBusy}
                className="w-full min-h-[48px] rounded-xl pv-btn-brass font-extrabold text-sm disabled:opacity-50"
              >
                {loginBusy ? '登入驗證中…' : '登入獄卒控場台'}
              </button>
            </form>
          </section>
        ) : (
          <section className={`rounded-2xl ${cardClass} p-4 space-y-3 text-xs`}>
            <div className="font-serif text-base font-extrabold text-gold-200">
              單機模式・輸入獄卒通行碼
            </div>
            <p className="text-[#c5dcd2] leading-relaxed">
              目前尚未設定 Firebase 雲端資料庫；請輸入本機獄卒通行碼（或先由 #/gm 解鎖）以操作本機監獄名單。
            </p>
            <form onSubmit={handleLocalUnlock} className="flex gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                aria-label="獄卒通行碼"
                value={localPin}
                onChange={(e) => {
                  setLocalPin(e.target.value);
                  setLoginError('');
                }}
                placeholder="輸入獄卒通行碼"
                className={`flex-1 min-w-0 min-h-[48px] px-3.5 py-2 rounded-xl ${wellClass} border border-gold-500/40 font-mono text-base tracking-[0.2em] text-white`}
              />
              <button
                type="submit"
                className="min-h-[48px] px-5 rounded-xl pv-btn-brass font-extrabold text-sm shrink-0"
              >
                解鎖
              </button>
            </form>
            {loginError && (
              <div role="alert" className="text-rose-200 font-bold text-center">
                {loginError}
              </div>
            )}
          </section>
        )
      ) : (
        <div className="space-y-3.5">
          {toastMsg && (
            <div
              role="status"
              className="rounded-xl bg-emerald-950/90 border border-emerald-400/60 px-3.5 py-2.5 text-xs font-extrabold text-emerald-100 text-center"
            >
              {toastMsg}
            </div>
          )}

          {syncError && (
            <div
              role="alert"
              className="rounded-xl bg-crimson-950/90 border border-rose-400/60 px-3.5 py-2.5 text-xs font-bold text-rose-100"
            >
              ⚠️ {syncError}
            </div>
          )}

          <div className="text-[10.5px] font-mono text-[#9ebbb0] flex items-center justify-between px-1">
            <span>身分：{authUser?.email ?? '本機獄卒'}</span>
            <span>狀態：{liveStatus === 'unconfigured' ? '本機同步' : liveStatus}</span>
          </div>

          {/* KPI Summary */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className={`rounded-2xl ${wellClass} border border-rose-400/45 p-3`}>
              <div className="text-[10.5px] font-bold text-rose-200">🚨 坐監中</div>
              <div className="font-mono tabular-nums text-2xl font-extrabold text-white mt-0.5">
                {jailedList.length}
              </div>
            </div>
            <div className={`rounded-2xl ${wellClass} border border-amber-400/40 p-3`}>
              <div className="text-[10.5px] font-bold text-amber-200">⚠️ 預警 (3–4)</div>
              <div className="font-mono tabular-nums text-2xl font-extrabold text-amber-200 mt-0.5">
                {warningList.length}
              </div>
            </div>
            <div className={`rounded-2xl ${wellClass} border border-emerald-400/40 p-3`}>
              <div className="text-[10.5px] font-bold text-emerald-200">🔓 已釋放</div>
              <div className="font-mono tabular-nums text-2xl font-extrabold text-emerald-200 mt-0.5">
                {releasedList.length}
              </div>
            </div>
          </div>

          {/* Active Jailed Players List */}
          <section className={`rounded-2xl ${cardClass} p-4 space-y-3`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-base font-extrabold text-rose-200 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>正在坐監名單（{jailedList.length}）</span>
              </h2>
              <span className="text-[10.5px] text-[#9ebbb0]">雙擊確認放人</span>
            </div>

            {jailedList.length === 0 ? (
              <div className="rounded-xl bg-black/25 border border-white/10 p-5 text-center space-y-1">
                <CheckCircle2 className="w-7 h-7 text-emerald-300 mx-auto" aria-hidden="true" />
                <div className="text-xs font-extrabold text-emerald-200">目前沒有正在坐監的玩家</div>
                <div className="text-[11px] text-[#9ebbb0]">
                  一旦有玩家累計被篤灰指證滿 {JAIL_THRESHOLD} 次，或由獄卒執行「強制坐監」，將即時出現在這裡。
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {jailedList.map((rec) => {
                  const isConfirming = confirmReleaseCard === rec.cardSerial;
                  const isBusy = busyCard === rec.cardSerial;
                  return (
                    <div
                      key={rec.cardSerial}
                      className="rounded-2xl bg-crimson-950/70 border border-rose-400/60 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-serif text-base font-extrabold text-white flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-gold-200">
                              {formatPlayerLabel(rec.cardSerial)}
                            </span>
                            <span className="truncate">{resolvePlayerName(rec.cardSerial)}</span>
                          </div>
                          <div className="text-[11px] text-rose-200/90 font-mono mt-0.5 flex items-center gap-2 flex-wrap">
                            <span>累計指證：{rec.exposedCount} / {JAIL_THRESHOLD}</span>
                            <span>第 {Math.max(1, rec.jailCount)} 次入獄</span>
                            <span>入獄：{formatClockHMS(rec.jailedAtMs)}</span>
                          </div>
                          <div className="mt-1">
                            {rec.jailedBy ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/80 border border-amber-400/50 text-[10px] font-extrabold text-amber-200">
                                ⛓️ {rec.jailedBy}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-900/60 border border-rose-400/40 text-[10px] font-bold text-rose-100">
                                篤灰達標
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-rose-700/80 border border-rose-300/60 text-[10px] font-extrabold text-white shrink-0">
                          坐監中
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReleaseTap(rec)}
                        className={`w-full min-h-[46px] rounded-xl font-extrabold text-xs border flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] disabled:opacity-50 ${
                          isConfirming
                            ? 'bg-amber-400 border-amber-200 text-pine-950 shadow'
                            : 'bg-emerald-700 hover:bg-emerald-600 border-emerald-300/80 text-white'
                        }`}
                      >
                        <Unlock className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>
                          {isBusy
                            ? '正在解除封鎖…'
                            : isConfirming
                            ? `⚠️ 再點一次確認釋放 ${formatPlayerLabel(rec.cardSerial)}！`
                            : '一鍵解鎖 / 釋放'}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Force Jail (現場收押) Card */}
          <section className={`rounded-2xl ${cardClass} border border-amber-400/45 p-4 space-y-3`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-base font-extrabold text-amber-200 flex items-center gap-1.5">
                <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>⛓️ 強制坐監（現場收押）</span>
              </h2>
              <span className="text-[10.5px] text-[#9ebbb0]">雙擊確認收押</span>
            </div>
            <p className="text-[11px] text-[#b9d0c6] leading-relaxed">
              可直接指定任意未坐監玩家立即強制坐監（不改變其累計篤灰次數），對方手機將即刻鎖定全部【遊戲互動】。
            </p>
            {freePlayersList.length === 0 ? (
              <div className="rounded-xl bg-black/25 border border-white/10 p-3 text-center text-xs font-bold text-[#9ebbb0]">
                目前所有玩家皆已在坐監中
              </div>
            ) : (
              <div className="space-y-2.5">
                <select
                  aria-label="選擇強制坐監玩家"
                  value={selectedJailCard}
                  onChange={(e) => {
                    setSelectedJailCard(e.target.value);
                    setConfirmForceJailCard(null);
                  }}
                  className={`w-full min-h-[46px] px-3 py-2 rounded-xl ${wellClass} border border-amber-400/40 font-mono text-xs font-bold text-white focus:outline-none focus:border-amber-300`}
                >
                  {freePlayersList.map((p) => (
                    <option key={p.cardSerial} value={p.cardSerial}>
                      {formatPlayerLabel(p.cardSerial)}・{resolvePlayerName(p.cardSerial)}（指證 {p.exposedCount}/{JAIL_THRESHOLD}）
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedJailCard || busyCard === selectedJailCard}
                  onClick={() => void handleForceJailTap(selectedJailCard)}
                  className={`w-full min-h-[46px] rounded-xl font-extrabold text-xs border flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] disabled:opacity-50 ${
                    confirmForceJailCard === selectedJailCard
                      ? 'bg-amber-400 border-amber-200 text-pine-950 shadow'
                      : 'bg-crimson-800 hover:bg-crimson-700 border-rose-400/75 text-white'
                  }`}
                >
                  <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {busyCard === selectedJailCard
                      ? '正在強制收押…'
                      : confirmForceJailCard === selectedJailCard
                      ? `⚠️ 再點一次確認收押 ${formatPlayerLabel(selectedJailCard)}！`
                      : '⛓️ 強制坐監（立即鎖定對方手機）'}
                  </span>
                </button>
              </div>
            )}
          </section>

          {/* Warning List (3-4 hits) */}
          {warningList.length > 0 && (
            <section className={`rounded-2xl ${wellClass} border border-amber-400/40 p-3.5 space-y-2 text-xs`}>
              <div className="font-extrabold text-amber-200">
                ⚠️ 即將達標預警（3–{JAIL_THRESHOLD - 1} 次）
              </div>
              <div className="space-y-1.5">
                {warningList.map((rec) => {
                  const isConfirming = confirmForceJailCard === rec.cardSerial;
                  const isBusy = busyCard === rec.cardSerial;
                  return (
                    <div
                      key={rec.cardSerial}
                      className="rounded-xl bg-amber-950/45 border border-amber-400/35 px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-white block truncate">
                          <span className="font-mono text-gold-200 mr-1.5">
                            {formatPlayerLabel(rec.cardSerial)}
                          </span>
                          {resolvePlayerName(rec.cardSerial)}
                        </span>
                        <span className="font-mono font-extrabold text-[10.5px] text-amber-200">
                          {rec.exposedCount} / {JAIL_THRESHOLD} 次
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleForceJailTap(rec.cardSerial)}
                        className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold border shrink-0 disabled:opacity-50 ${
                          isConfirming
                            ? 'bg-amber-400 border-amber-200 text-pine-950'
                            : 'bg-crimson-800/90 border-rose-400/65 text-rose-100'
                        }`}
                      >
                        {isBusy ? '處理中…' : isConfirming ? '確認收押?' : '強制坐監'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Release History */}
          {releasedList.length > 0 && (
            <section className={`rounded-2xl ${wellClass} border border-emerald-400/30 p-3.5 space-y-2 text-xs`}>
              <button
                type="button"
                onClick={() => setHistoryOpen((prev) => !prev)}
                className="w-full flex items-center justify-between font-extrabold text-emerald-200"
              >
                <span>🔓 已釋放紀錄（{releasedList.length}）</span>
                <span className="text-[10.5px] font-mono text-[#9ebbb0]">
                  {historyOpen ? '收合' : '展開'}
                </span>
              </button>
              {historyOpen && (
                <div className="space-y-1.5">
                  {releasedList.map((rec) => (
                    <div
                      key={rec.cardSerial}
                      className="rounded-xl bg-emerald-950/35 border border-emerald-400/25 px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">
                          <span className="font-mono text-gold-200 mr-1.5">
                            {formatPlayerLabel(rec.cardSerial)}
                          </span>
                          {resolvePlayerName(rec.cardSerial)}
                        </div>
                        <div className="text-[10.5px] font-mono text-[#9ebbb0]">
                          釋放：{formatClockHMS(rec.releasedAtMs)}（{rec.releasedBy ?? '獄卒'}）
                        </div>
                      </div>
                      <span className="font-mono text-[11px] font-bold text-emerald-200 shrink-0">
                        累計 {rec.exposedCount} 次
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
};
