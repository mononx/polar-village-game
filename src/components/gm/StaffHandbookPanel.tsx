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
  Radio,
  ShieldAlert,
  Square,
} from 'lucide-react';

const ROLE_STORAGE_KEY = 'polar_staff_selected_role_v1';
const CHECKLIST_STORAGE_KEY = 'polar_staff_checklists_v1';
const GEAR_STORAGE_KEY = 'polar_staff_gear_checks_v1';

interface StaffHandbookPanelProps {
  liveStepIdx: number;
  liveRemainingSec: number;
  liveClockRunning: boolean;
  onJumpToClock: () => void;
}

export const StaffHandbookPanel: React.FC<StaffHandbookPanelProps> = ({
  liveStepIdx,
  liveRemainingSec,
  liveClockRunning,
  onJumpToClock,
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
  const guide = useMemo(() => getStaffNowGuide(roleId, activeStep), [roleId, activeStep]);

  const toggleTask = (key: string) => {
    audioFX.playTick();
    setCheckedTasks((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleGear = (key: string) => {
    audioFX.playTick();
    setCheckedGear((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const copyScript = async (text: string) => {
    audioFX.playTick();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotice('已複製話術／廣播稿！');
    } catch {
      setCopiedNotice('複製失敗，請長按文字手動複製');
    }
    setTimeout(() => setCopiedNotice(''), 2500);
  };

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
            <pre className="whitespace-pre-wrap font-sans text-[11px] leading-relaxed text-[#dceae3] bg-black/35 rounded-lg p-2.5">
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

      {/* 5. Role-Specific Secret Rules & Emergency SOP */}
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
            <span>㊙️ 崗位機密細則與緊急應變預案</span>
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
