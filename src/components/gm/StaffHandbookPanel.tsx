import React, { useEffect, useMemo, useState } from 'react';
import {
  STAFF_ROLES,
  TIMELINE_STEPS,
  getStaffNowGuide,
  type StaffRoleId,
} from '../../data/handbook';
import { audioFX } from '../../lib/audio';
import { formatMMSS } from '../../lib/storage';
import {
  AlertTriangle,
  Backpack,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Copy,
  KeyRound,
  Lock,
  Radio,
  ShieldAlert,
  Square,
  Unlock,
} from 'lucide-react';

const ROLE_STORAGE_KEY = 'polar_staff_selected_role_v1';
const CHECKLIST_STORAGE_KEY = 'polar_staff_checklists_v1';
const GEAR_STORAGE_KEY = 'polar_staff_gear_checks_v1';

interface StaffHandbookPanelProps {
  liveStepIdx: number;
  liveRemainingSec: number;
  liveClockRunning: boolean;
  onJumpToClock: () => void;
  twistUnlocked: boolean;
  awakenUrl: string;
  twistBroadcastText: string;
  onUnlockTwist: () => void;
  onRelockTwist: () => void;
}

export const StaffHandbookPanel: React.FC<StaffHandbookPanelProps> = ({
  liveStepIdx,
  liveRemainingSec,
  liveClockRunning,
  onJumpToClock,
  twistUnlocked,
  awakenUrl,
  twistBroadcastText,
  onUnlockTwist,
  onRelockTwist,
}) => {
  const [roleId, setRoleId] = useState<StaffRoleId>(() => {
    try {
      const saved = localStorage.getItem(ROLE_STORAGE_KEY) as StaffRoleId | null;
      if (saved && STAFF_ROLES.some((r) => r.id === saved)) return saved;
    } catch {
      // ignore
    }
    return 'command';
  });

  // null = synced with live global clock; number = manually previewing another step
  const [previewStepIdx, setPreviewStepIdx] = useState<number | null>(null);
  const [checkedTasks, setCheckedTasks] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as Record<string, boolean>;
    } catch {
      // ignore
    }
    return {};
  });
  const [checkedGear, setCheckedGear] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(GEAR_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as Record<string, boolean>;
    } catch {
      // ignore
    }
    return {};
  });
  const [showGear, setShowGear] = useState(false);
  const [showSecrets, setShowSecrets] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(ROLE_STORAGE_KEY, roleId);
    } catch {
      // ignore
    }
  }, [roleId]);

  useEffect(() => {
    try {
      localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(checkedTasks));
    } catch {
      // ignore
    }
  }, [checkedTasks]);

  useEffect(() => {
    try {
      localStorage.setItem(GEAR_STORAGE_KEY, JSON.stringify(checkedGear));
    } catch {
      // ignore
    }
  }, [checkedGear]);

  const activeIdx = previewStepIdx ?? liveStepIdx;
  const activeStep = TIMELINE_STEPS[activeIdx] ?? TIMELINE_STEPS[0];
  const roleMeta = STAFF_ROLES.find((r) => r.id === roleId) ?? STAFF_ROLES[0];
  const guide = useMemo(() => {
    const base = getStaffNowGuide(roleId, activeStep);
    if (roleId === 'command' && activeStep.phaseKind === 'twist') {
      return {
        ...base,
        checklist: [
          '於【Round 3 前解鎖：中場反轉總控】切換本機至下半場，並一鍵複製含自動解鎖連結（#/awaken/AWAKEN）之中場反轉緊急廣播稿發佈至全場廣播群（參加者點連結即自動解封，無須輸入暗號）',
          '現場亦可打開總控內建之自動解鎖 QR Code 供隊員直接掃碼解封下半場規則與積分試算',
          '提醒全場同步刮開銀色身份卡並給予獨立 10 分鐘重組與閱讀下半場規則',
          '向 5 名關主確認全部據點已架好暗箱、初始結界設為 +1 並切入「願力匯聚」題庫',
        ],
        scriptLabel: '㊙️ 中場反轉緊急廣播稿（含自動解鎖連結）',
        scriptText: twistBroadcastText,
        alert:
          '參加者介面不設暗號輸入框！請透過「Round 3 前解鎖：中場反轉總控」直接發送含 #/awaken/AWAKEN 自動解鎖連結之廣播稿，並清楚說明本場採用之佔點規則（Rule Book 暗箱倍率 或 9/12 會議組隊歸藍規則）。',
      };
    }
    if (roleId === 'command' && activeStep.id === 'r2-dawn') {
      return {
        ...base,
        checklist: [
          ...base.checklist,
          '準備於 Round 3 開打前，透過【Round 3 前解鎖：中場反轉總控】發送含自動解鎖連結（#/awaken/AWAKEN）之中場反轉廣播稿並解鎖全場下半場手冊',
        ],
      };
    }
    return base;
  }, [roleId, activeStep, twistBroadcastText]);

  const toggleTask = (key: string) => {
    audioFX.playTick();
    setCheckedTasks((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleGear = (key: string) => {
    audioFX.playTick();
    setCheckedGear((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const copyScript = async (text: string, customNotice = '已複製話術／廣播稿！') => {
    audioFX.playTick();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotice(customNotice);
    } catch {
      setCopiedNotice('複製失敗，請長按文字手動複製');
    }
    setTimeout(() => setCopiedNotice(''), 2500);
  };

  const showTwistQuickBanner = activeStep.id === 'r2-dawn' || activeStep.phaseKind === 'twist';

  return (
    <section className="space-y-3">
      {/* 1. Role Selector (8 Staff Positions grouped into 5 actionable roles) */}
      <div className="rounded-2xl pv-gold-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="text-xs font-extrabold text-gold-300">🎅 ① 選擇你的工作人員崗位（共 8 人）</div>
          <span className="text-[11px] font-mono text-[#9bb8ab]">{roleMeta.count}</span>
        </div>
        <div className="grid grid-cols-5 gap-1">
          {STAFF_ROLES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                audioFX.playTick();
                setRoleId(r.id);
              }}
              className={`min-h-[42px] py-1.5 px-1 rounded-xl text-[11px] font-extrabold border leading-tight ${
                roleId === r.id
                  ? 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                  : 'bg-pine-950/80 text-[#cfe3da] border-gold-500/25'
              }`}
            >
              {r.shortTag}
            </button>
          ))}
        </div>
        <div className="rounded-xl bg-black/35 border border-white/10 px-3 py-2 text-[11px] space-y-0.5">
          <div className="font-extrabold text-gold-200">{roleMeta.title}</div>
          <div className="text-[#9bb8ab]">📍 {roleMeta.location}</div>
        </div>
      </div>

      {/* 2. Synced Live Phase Bar + Quick Step Browser */}
      <div className="rounded-2xl pv-gold-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-300">
            <Radio className={`w-3.5 h-3.5 ${liveClockRunning ? 'animate-pulse text-rose-400' : 'text-emerald-400'}`} />
            <span>
              {previewStepIdx === null ? '已同步全場倒數時段' : '正在預覽其他時段'}
            </span>
          </div>
          <button
            type="button"
            onClick={onJumpToClock}
            className="px-2.5 py-1 rounded-lg bg-pine-900 border border-gold-500/40 font-mono text-xs font-extrabold text-gold-200"
          >
            ⏱ {formatMMSS(liveRemainingSec * 1000)}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={activeIdx}
            onChange={(e) => {
              const idx = Number(e.target.value);
              setPreviewStepIdx(idx === liveStepIdx ? null : idx);
            }}
            className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-pine-950 border border-gold-500/40 text-xs font-bold text-white"
          >
            {TIMELINE_STEPS.map((st, idx) => (
              <option key={st.id} value={idx}>
                {idx === liveStepIdx ? '● [目前] ' : ''}
                {st.roundLabel}｜{st.phaseLabel} ({st.meetingClock})
              </option>
            ))}
          </select>
          {previewStepIdx !== null && (
            <button
              type="button"
              onClick={() => setPreviewStepIdx(null)}
              className="px-2.5 py-2.5 rounded-xl bg-emerald-500 text-pine-950 text-[11px] font-extrabold shrink-0"
            >
              回當刻
            </button>
          )}
        </div>
      </div>

      {/* 2.5 Context-Aware Midgame Auto-Unlock Quick Bar (shown on R2 Dawn & Twist) */}
      {showTwistQuickBanner && (
        <div className="rounded-2xl pv-twist-card p-3.5 border border-gold-400/50 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-gold-200">
              ⚡ Round 3 前解鎖：自動解鎖連結快控
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                twistUnlocked
                  ? 'bg-emerald-950/80 border-emerald-400/60 text-emerald-200'
                  : 'bg-black/45 border-amber-400/50 text-amber-200'
              }`}
            >
              {twistUnlocked ? '本機已解封' : '本機未解封'}
            </span>
          </div>
          <p className="text-[11px] text-[#e7d6df] leading-relaxed">
            參加者端不設暗號輸入框；請直接發送含 <span className="font-mono text-gold-300">#/awaken/AWAKEN</span> 之廣播稿，玩家點擊連結即自動解鎖下半場！
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (twistUnlocked) {
                  audioFX.playTick();
                  onRelockTwist();
                } else {
                  audioFX.playTwistReveal();
                  onUnlockTwist();
                }
              }}
              className={`py-2 px-2.5 rounded-xl text-[11px] font-extrabold flex items-center justify-center gap-1 border ${
                twistUnlocked
                  ? 'bg-pine-950/80 border-rose-400/50 text-rose-200'
                  : 'bg-gold-400 text-pine-950 border-gold-200'
              }`}
            >
              {twistUnlocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              <span>{twistUnlocked ? '重鎖回公開版' : '解鎖本機反轉'}</span>
            </button>
            <button
              type="button"
              onClick={() => void copyScript(awakenUrl, '已複製自動解鎖連結！')}
              className="py-2 px-2.5 rounded-xl bg-black/40 border border-gold-400/50 text-gold-200 text-[11px] font-extrabold flex items-center justify-center gap-1"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>複製自動解鎖連結</span>
            </button>
          </div>
        </div>
      )}

      {/* 3. Dynamic "What I Must Do RIGHT NOW" Checklist Card */}
      <div className="rounded-2xl pv-twist-card p-4 space-y-3 pv-pop-in" key={`${roleId}-${activeStep.id}`}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold text-rose-300">
              {activeStep.roundLabel}・{activeStep.phaseLabel}
            </div>
            <h3 className="text-sm font-extrabold text-gold-200 mt-0.5 leading-snug">
              🎯 當刻任務：{guide.focus}
            </h3>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-black/45 border border-gold-500/35 text-gold-300 shrink-0">
            {activeStep.meetingClock}
          </span>
        </div>

        <div className="space-y-2">
          {guide.checklist.map((item, idx) => {
            const key = `${roleId}_${activeStep.id}_${idx}`;
            const done = Boolean(checkedTasks[key]);
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleTask(key)}
                className={`w-full text-left p-2.5 rounded-xl border flex items-start gap-2.5 transition-colors ${
                  done
                    ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200/80 line-through'
                    : 'bg-black/40 border-white/15 text-[#f0f7f4]'
                }`}
              >
                {done ? (
                  <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <Square className="w-4 h-4 text-gold-400 shrink-0 mt-0.5" />
                )}
                <span className="text-xs leading-relaxed">{item}</span>
              </button>
            );
          })}
        </div>

        {guide.alert && (
          <div className="rounded-xl bg-rose-950/75 border border-rose-500/50 p-2.5 flex items-start gap-2 text-xs text-rose-100">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{guide.alert}</span>
          </div>
        )}

        {guide.scriptText && (
          <div className="rounded-xl bg-pine-950/90 border border-gold-500/40 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-gold-300">
                📢 {guide.scriptLabel ?? '標準廣播稿'}
              </span>
              <button
                type="button"
                onClick={() => void copyScript(guide.scriptText!)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gold-400 text-pine-950 text-[11px] font-extrabold shrink-0"
              >
                <Copy className="w-3 h-3" />
                <span>複製</span>
              </button>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-[11px] leading-relaxed text-[#dceae3] bg-black/35 rounded-lg p-2.5 break-all">
              {guide.scriptText}
            </pre>
            {copiedNotice && (
              <div className="text-[11px] font-bold text-emerald-300 text-center">{copiedNotice}</div>
            )}
          </div>
        )}
      </div>

      {/* 4. Role-Specific Gear Checklist (Tickable before 10:00-12:00 Call Time) */}
      <div className="rounded-2xl pv-gold-card overflow-hidden">
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            setShowGear((v) => !v);
          }}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-extrabold text-gold-200"
        >
          <span className="flex items-center gap-2">
            <Backpack className="w-4 h-4 text-gold-400" />
            <span>隨身／據點物資核對表（10:00 Call Time 檢核）</span>
          </span>
          {showGear ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {showGear && (
          <div className="px-4 pb-3.5 space-y-1.5 border-t border-white/10 pt-2.5">
            {roleMeta.gearChecklist.map((g, idx) => {
              const key = `${roleId}_gear_${idx}`;
              const done = Boolean(checkedGear[key]);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleGear(key)}
                  className={`w-full text-left p-2 rounded-lg border flex items-start gap-2 text-xs ${
                    done
                      ? 'bg-emerald-950/45 border-emerald-500/35 text-emerald-200/80 line-through'
                      : 'bg-black/30 border-white/10 text-[#dceae3]'
                  }`}
                >
                  {done ? (
                    <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Square className="w-4 h-4 text-gold-400 shrink-0 mt-0.5" />
                  )}
                  <span>{g}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. Role-Specific Secret Rules, Secret Entry & Emergency SOP */}
      <div className="rounded-2xl pv-gold-card overflow-hidden">
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            setShowSecrets((v) => !v);
          }}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-extrabold text-rose-200"
        >
          <span className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-400" />
            <span>㊙️ 崗位機密細則、隱藏入口與緊急應變預案</span>
          </span>
          {showSecrets ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {showSecrets && (
          <div className="px-4 pb-3.5 space-y-2 border-t border-white/10 pt-2.5 text-xs text-[#dceae3] leading-relaxed">
            {roleMeta.secretNotes.map((n, i) => (
              <div key={i} className="rounded-lg bg-black/35 border border-rose-500/25 p-2.5">
                • {n}
              </div>
            ))}
            <div className="rounded-lg bg-pine-950/90 border border-gold-500/35 p-2.5 text-[11px] text-[#dceae3] space-y-1">
              <div className="font-bold text-gold-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                <span>🚪 工作人員秘密入口備忘（活動當日防忘）</span>
              </div>
              <div>
                • 方式一（直接網址 / QR）：開啟 <span className="font-mono text-gold-200">#/gm</span> 或{' '}
                <span className="font-mono text-gold-200">#/staff</span>，或掃描工作人員專用 QR 卡。
              </div>
              <div>
                • 方式二（首頁隱藏手勢）：在首頁主標題「<span className="font-bold text-white">聖誕極地山村</span>」上，於{' '}
                <span className="font-bold text-gold-200">3 秒內連續快速點擊 5 次</span>即可靜默進入工作人員登入頁。
              </div>
            </div>
            <div className="rounded-lg bg-pine-950/90 border border-gold-500/30 p-2.5 text-[11px] text-[#b5cdc3] space-y-1">
              <div className="font-bold text-gold-300">🚑 緊急應變（Freeze／雨程方案）</div>
              <div>• 遇傷病、跌傷或規則爭議：立即私訊司令台後台總控啟動急救或「緊急暫停 (Freeze)」並記錄補時。</div>
              <div>• 遇大雨：待司令台廣播「雨程方案」，立即將戶外據點移至相鄰有蓋長廊／室內通道。</div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

