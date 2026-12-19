import React, { useEffect, useMemo, useState } from 'react';
import {
  STAFF_ROLES,
  TIMELINE_STEPS,
  getStaffNowGuide,
  type StaffRoleId,
} from '../../data/handbook';
import { audioFX } from '../../lib/audio';
import { formatMMSS } from '../../lib/storage';
import { BottomSheetModal } from '../ui/BottomSheetModal';
import {
  AlertTriangle,
  Backpack,
  CheckSquare,
  Clock,
  Eye,
  KeyRound,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Square,
} from 'lucide-react';

const CHECKLIST_STORAGE_KEY = 'polar_staff_checklists_v1';
const GEAR_STORAGE_KEY = 'polar_staff_gear_checks_v1';
const PREVIEW_STEP_STORAGE_KEY = 'polar_staff_preview_step_v1';

const ROLE_BUTTONS: Record<StaffRoleId, { emoji: string; label: string }> = {
  command: { emoji: '📡', label: '總控' },
  shop: { emoji: '🛍️', label: '店主' },
  cp_upper: { emoji: '⛰️', label: '點1-2' },
  cp_lower: { emoji: '🏠', label: '點3-5' },
  jailer: { emoji: '🔒', label: '獄卒6' },
};

interface StaffHandbookPanelProps {
  roleId: StaffRoleId;
  onChangeRole: (roleId: StaffRoleId) => void;
  liveStepIdx: number;
  liveRemainingSec: number;
  liveClockRunning: boolean;
  onJumpToClock: () => void;
  onOpenTwistModal?: () => void;
  twistBroadcastText: string;
}

function loadPreviewStepIdx(): number | null {
  try {
    const raw = localStorage.getItem(PREVIEW_STEP_STORAGE_KEY);
    if (raw === null || raw === '') return null;
    const idx = Number(raw);
    if (Number.isInteger(idx) && idx >= 0 && idx < TIMELINE_STEPS.length) return idx;
  } catch {
    // ignore
  }
  return null;
}

export const StaffHandbookPanel: React.FC<StaffHandbookPanelProps> = ({
  roleId,
  onChangeRole,
  liveStepIdx,
  liveRemainingSec,
  liveClockRunning,
  onJumpToClock,
  onOpenTwistModal,
  twistBroadcastText,
}) => {
  const [rolePickerOpen, setRolePickerOpen] = useState(false);
  const [scriptExpanded, setScriptExpanded] = useState(false);

  // null = following live clock tab; number = manually persisted phase preview
  const [previewStepIdx, setPreviewStepIdx] = useState<number | null>(loadPreviewStepIdx);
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
  const [activeModal, setActiveModal] = useState<'gear' | 'secrets' | null>(null);
  const [copiedNotice, setCopiedNotice] = useState('');

  useEffect(() => {
    try {
      if (previewStepIdx === null) {
        localStorage.removeItem(PREVIEW_STEP_STORAGE_KEY);
      } else {
        localStorage.setItem(PREVIEW_STEP_STORAGE_KEY, String(previewStepIdx));
      }
    } catch {
      // ignore
    }
  }, [previewStepIdx]);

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
  const isTwistStep = activeStep.isTwistOrAfter;
  const stepCardClass = isTwistStep ? 'pv-twist-card' : 'pv-gold-card';
  const stepWellClass = isTwistStep ? 'pv-twist-well' : 'pv-well';
  const stepChecklistKey = `${roleId}:${activeStep.id}`;

  useEffect(() => {
    setScriptExpanded(false);
  }, [roleId, activeStep.id]);

  const guide = useMemo(() => {
    const base = getStaffNowGuide(roleId, activeStep);
    if (roleId === 'command' && activeStep.phaseKind === 'twist') {
      return {
        ...base,
        checklist: [
          '點下方「開啟第三回合真相」雙擊「一鍵全場反轉」同步所有玩家手機；若戶外斷網可改發內附的廣播稿連結作後備',
          '現場亦可開啟裡面的大圖 QR 碼，方便附近隊員直接掃碼進入下半場',
          '提醒全場一起刮開銀色身份卡，給予 10 分鐘分組與閱讀下半場規則',
          '向 5 位據點關主確認暗箱就位、初始結界設為 0 分（中立），並切換成「願力匯聚」題庫',
        ],
        scriptLabel: '中場反轉緊急廣播稿（含自動解鎖連結）',
        scriptText: twistBroadcastText,
        alert:
          '玩家手機不用輸入暗號！直接發送含自動解鎖連結的廣播稿，並向大家確認本場採用的據點佔領規則（標準版或組隊版）。',
      };
    }
    if (roleId === 'command' && activeStep.id === 'r2-night') {
      return {
        ...base,
        checklist: [
          ...base.checklist,
          '準備在第三回合開打前，點「開啟第三回合真相」發送自動解鎖廣播並切到下半場',
        ],
      };
    }
    return base;
  }, [roleId, activeStep, twistBroadcastText]);

  const isTaskChecked = (idx: number): boolean =>
    Boolean(checkedTasks[`${stepChecklistKey}:${idx}`] ?? checkedTasks[`${roleId}_${activeStep.id}_${idx}`]);

  const doneTaskCount = guide.checklist.filter((_, idx) => isTaskChecked(idx)).length;
  const allTasksDone = guide.checklist.length > 0 && doneTaskCount === guide.checklist.length;
  const taskProgressPct =
    guide.checklist.length > 0 ? Math.round((doneTaskCount / guide.checklist.length) * 100) : 0;
  const doneGearCount = roleMeta.gearChecklist.filter((_, idx) => Boolean(checkedGear[`${roleId}_gear_${idx}`])).length;

  const toggleTask = (idx: number) => {
    audioFX.playTick();
    const key = `${stepChecklistKey}:${idx}`;
    const legacyKey = `${roleId}_${activeStep.id}_${idx}`;
    setCheckedTasks((prev) => {
      const nextVal = !(prev[key] ?? prev[legacyKey]);
      const next = { ...prev, [key]: nextVal };
      if (legacyKey in next) delete next[legacyKey];
      return next;
    });
  };

  const toggleGear = (key: string) => {
    audioFX.playTick();
    setCheckedGear((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const copyScript = async (text: string, customNotice = '已複製廣播／NPC 台詞！') => {
    audioFX.playTick();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotice(customNotice);
    } catch {
      setCopiedNotice('複製失敗，請展開台詞長按手動複製');
    }
    setTimeout(() => setCopiedNotice(''), 2500);
  };

  const showTwistShortcut =
    Boolean(onOpenTwistModal) && (activeStep.id === 'r2-night' || activeStep.phaseKind === 'twist');

  return (
    <section className="space-y-3">
      {/* 1. Compact 1-Line Role Capsule + Collapsible 5-Role Picker */}
      <div className="rounded-2xl pv-gold-card p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1 font-serif text-sm font-extrabold text-gold-200 tracking-wide truncate">
            🎅 崗位：{roleMeta.shortTag}（{roleMeta.title}）
          </div>
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              setRolePickerOpen((v) => !v);
            }}
            aria-expanded={rolePickerOpen}
            className={`min-h-[44px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold shrink-0 whitespace-nowrap ${
              rolePickerOpen ? 'pv-btn-brass' : 'pv-btn-ghost'
            }`}
          >
            {rolePickerOpen ? '收合' : '切換'}
          </button>
        </div>

        {rolePickerOpen && (
          <div className="space-y-2.5 pt-2.5 border-t border-gold-500/20 pv-pop-in">
            <div className="flex items-center justify-between gap-2">
              <div className="font-serif text-xs font-extrabold text-gold-300 tracking-wide">
                選擇你的工作人員崗位
              </div>
              <span className="text-[11px] font-mono tabular-nums font-bold text-[#b4cec2] shrink-0">
                {roleMeta.count}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1 p-1 rounded-xl pv-well">
              {STAFF_ROLES.map((r) => {
                const btn = ROLE_BUTTONS[r.id];
                const active = roleId === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      audioFX.playTick();
                      onChangeRole(r.id);
                      setRolePickerOpen(false);
                    }}
                    className={`min-h-[48px] py-1.5 px-0.5 rounded-lg border flex flex-col items-center justify-center leading-tight whitespace-nowrap transition-all active:scale-95 ${
                      active
                        ? 'pv-btn-brass font-extrabold'
                        : 'bg-transparent text-[#cfe3da] border-transparent hover:bg-white/[0.05] hover:text-white font-bold'
                    }`}
                  >
                    <span className="text-sm leading-none" aria-hidden="true">
                      {btn.emoji}
                    </span>
                    <span className="text-[11px] mt-1">{btn.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl pv-well px-3 py-2.5 text-xs leading-snug text-[#f5f3ea]">
              <span className="font-extrabold text-gold-200">目前崗位：{roleMeta.title}</span>
              <span className="text-gold-500/60 mx-1.5" aria-hidden="true">
                ｜
              </span>
              <span className="text-[#b4cec2]">駐守位置：{roleMeta.location}</span>
            </div>
          </div>
        )}
      </div>

      {/* 2. Clear Phase Indicator + Optional Preview Picker */}
      <div className="rounded-2xl pv-gold-card p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-extrabold leading-snug min-w-0 flex items-center gap-1.5">
            {previewStepIdx === null ? (
              <>
                <Clock className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="text-emerald-300">目前跟隨「全場計時」進度</span>
              </>
            ) : (
              <>
                <Eye className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                <span className="text-amber-300">正在預覽其他時段</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onJumpToClock}
            aria-label="跳轉至全場計時控制"
            className={`min-h-[44px] px-3 py-1.5 rounded-xl font-mono tabular-nums text-xs font-extrabold shrink-0 whitespace-nowrap active:scale-95 transition-colors ${
              liveClockRunning
                ? 'bg-emerald-950/85 border border-emerald-400/60 text-emerald-200'
                : 'pv-btn-ghost'
            }`}
          >
            {liveClockRunning ? '▶' : '⏸'} {formatMMSS(liveRemainingSec * 1000)}
          </button>
        </div>

        <div className="space-y-2">
          <select
            aria-label="切換預覽時段"
            value={activeIdx}
            onChange={(e) => {
              audioFX.playTick();
              const idx = Number(e.target.value);
              setPreviewStepIdx(idx === liveStepIdx ? null : idx);
            }}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-well border-gold-500/40 text-xs font-bold text-[#f5f3ea] focus:border-gold-300 focus:outline-none"
          >
            {TIMELINE_STEPS.map((st, idx) => (
              <option key={st.id} value={idx} className="bg-[#06130e] text-[#f5f3ea]">
                {idx === liveStepIdx ? '● [目前進度] ' : ''}
                {st.roundLabel}｜{st.phaseLabel}（{st.meetingClock}）
              </option>
            ))}
          </select>

          {previewStepIdx !== null && (
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setPreviewStepIdx(null);
              }}
              className="w-full min-h-[44px] py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-pine-950 border border-emerald-300/70 text-xs font-extrabold flex items-center justify-center gap-1.5 shadow active:scale-[0.98] transition-colors"
            >
              <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>切回目前進度（{TIMELINE_STEPS[liveStepIdx]?.phaseLabel}）</span>
            </button>
          )}
        </div>
      </div>

      {/* 3. Main Focus: Interactive Checklist + One-Tap Broadcast / NPC Script */}
      <div
        className={`rounded-2xl ${stepCardClass} pv-hero-plaque p-4 space-y-3.5 pv-pop-in`}
        key={`${roleId}-${activeStep.id}`}
      >
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0">
              <div
                className={`text-[11px] font-bold tracking-wider ${
                  isTwistStep ? 'text-rose-300' : 'text-gold-300/90'
                }`}
              >
                {activeStep.roundLabel}・{activeStep.phaseLabel}
              </div>
              <h3 className="font-serif text-base font-extrabold text-gold-200 tracking-wide mt-0.5 leading-snug">
                此刻必做清單（點選打勾）
              </h3>
              <p className={`text-xs mt-1 leading-relaxed ${isTwistStep ? 'text-[#e3d2df]' : 'text-[#b4cec2]'}`}>
                {guide.focus}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1 shrink-0">
              <span
                className={`text-[11px] font-mono tabular-nums font-extrabold px-2.5 py-1 rounded-full border whitespace-nowrap ${
                  allTasksDone
                    ? 'bg-emerald-950/80 border-emerald-400/60 text-emerald-200'
                    : 'bg-gold-400/15 border-gold-400/50 text-gold-200'
                }`}
              >
                已完成 {doneTaskCount} / {guide.checklist.length} 項
              </span>
              <span
                className={`text-[11px] font-mono tabular-nums ${
                  isTwistStep ? 'text-[#d3c1cf]' : 'text-[#9bb8ab]'
                }`}
              >
                {activeStep.meetingClock}
              </span>
            </div>
          </div>

          {/* Hairline completion progress bar */}
          <div
            aria-hidden="true"
            className={`h-1.5 w-full rounded-full overflow-hidden ${stepWellClass}`}
          >
            <div
              style={{ width: `${taskProgressPct}%` }}
              className={`h-full rounded-full transition-all duration-200 ${
                allTasksDone ? 'bg-emerald-400' : 'bg-gold-400'
              }`}
            />
          </div>
        </div>

        <div className="space-y-2" role="group" aria-label="此刻必做任務清單">
          {guide.checklist.map((item, idx) => {
            const done = isTaskChecked(idx);
            return (
              <button
                key={`${stepChecklistKey}:${idx}`}
                type="button"
                role="checkbox"
                aria-checked={done}
                onClick={() => toggleTask(idx)}
                className={`w-full min-h-[48px] text-left p-3 rounded-xl border flex items-start gap-3 transition-all active:scale-[0.99] ${
                  done
                    ? 'bg-emerald-950/55 border-emerald-400/45 text-emerald-100/75'
                    : `${stepWellClass} border-gold-500/25 hover:border-gold-400/45 text-[#f5f3ea]`
                }`}
              >
                {done ? (
                  <CheckSquare className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <Square className="w-5 h-5 text-gold-400 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span
                  className={`text-[13px] leading-relaxed ${
                    done ? 'line-through decoration-emerald-400/70' : 'font-medium'
                  }`}
                >
                  {item}
                </span>
              </button>
            );
          })}
        </div>

        {showTwistShortcut && onOpenTwistModal && (
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              onOpenTwistModal();
            }}
            className="w-full min-h-[48px] py-2.5 px-3.5 rounded-xl pv-btn-brass font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>開啟第三回合真相（廣播連結與 QR）</span>
          </button>
        )}

        {guide.alert && (
          <div
            role="note"
            className="rounded-xl bg-crimson-900/75 border border-rose-400/50 p-3 flex items-start gap-2.5 text-xs text-rose-100 leading-relaxed"
          >
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{guide.alert}</span>
          </div>
        )}

        {guide.scriptText && (
          <div className={`rounded-xl ${stepWellClass} border-gold-500/35 p-3 space-y-2.5`}>
            <div className="flex items-center justify-between gap-2">
              <div className="font-serif text-xs font-extrabold text-gold-200 min-w-0 leading-snug">
                {guide.scriptLabel ?? '廣播／NPC 台詞'}
              </div>
              <button
                type="button"
                onClick={() => void copyScript(guide.scriptText!)}
                className="min-h-[44px] px-3.5 py-1.5 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1 shrink-0 whitespace-nowrap"
              >
                <span>📋 複製</span>
              </button>
            </div>
            {copiedNotice && (
              <div role="status" aria-live="polite" className="text-xs font-bold text-emerald-300 text-center">
                {copiedNotice}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setScriptExpanded((v) => !v);
              }}
              aria-expanded={scriptExpanded}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <span>
                {scriptExpanded ? '🙈 收合完整台詞／廣播稿 ▴' : '👁️ 展開完整台詞／廣播稿 ▾'}
              </span>
            </button>
            {scriptExpanded && (
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#f5f3ea] bg-[#040d0a]/90 border border-gold-500/20 rounded-xl p-3 break-words select-text pv-pop-in">
                {guide.scriptText}
              </pre>
            )}
          </div>
        )}
      </div>

      {/* 4. Two Side-by-Side Pop-Up Modal Triggers (Unified Lucide emblems, zero emoji+Lucide doubles) */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            setActiveModal('gear');
          }}
          className="rounded-2xl pv-gold-card pv-tile p-3.5 text-left flex flex-col justify-between min-h-[104px]"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span
              aria-hidden="true"
              className="w-10 h-10 rounded-xl bg-gold-400/15 border border-gold-400/40 flex items-center justify-center text-gold-300 shrink-0"
            >
              <Backpack className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-mono tabular-nums font-bold px-2 py-0.5 rounded-full pv-well border-gold-500/35 text-gold-200">
              {doneGearCount}/{roleMeta.gearChecklist.length}
            </span>
          </div>
          <div className="pt-2.5">
            <div className="font-serif text-xs font-extrabold text-gold-200 leading-snug">
              開場前物資核對表
            </div>
            <div className="text-[11px] text-[#b4cec2] mt-0.5 leading-snug">點開逐項檢查裝備</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            setActiveModal('secrets');
          }}
          className={`rounded-2xl ${
            isTwistStep ? 'pv-twist-card' : 'pv-gold-card border-rose-400/35'
          } pv-tile p-3.5 text-left flex flex-col justify-between min-h-[104px]`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span
              aria-hidden="true"
              className="w-10 h-10 rounded-xl bg-rose-400/15 border border-rose-400/40 flex items-center justify-center text-rose-300 shrink-0"
            >
              <ShieldAlert className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full pv-twist-well border-rose-400/35 text-rose-200">
              必讀
            </span>
          </div>
          <div className="pt-2.5">
            <div className="font-serif text-xs font-extrabold text-rose-200 leading-snug">
              崗位機密守則與應變
            </div>
            <div className="text-[11px] text-[#d3c1cf] mt-0.5 leading-snug">隱藏規則・秘密入口・雨程</div>
          </div>
        </button>
      </div>

      {/* Pop-Up Modal 1: Pre-Event Gear Checklist */}
      <BottomSheetModal
        open={activeModal === 'gear'}
        onClose={() => setActiveModal(null)}
        emoji="🎒"
        title="開場前物資核對表"
        subtitle={`${roleMeta.title}（已勾選 ${doneGearCount}/${roleMeta.gearChecklist.length}）`}
      >
        <p className="text-xs text-[#b4cec2] leading-relaxed">
          請在開場前確認以下隨身與據點物資都已備齊，點一下即可打勾保存：
        </p>
        <div className="space-y-2" role="group" aria-label="開場前物資核對表">
          {roleMeta.gearChecklist.map((g, idx) => {
            const key = `${roleId}_gear_${idx}`;
            const done = Boolean(checkedGear[key]);
            return (
              <button
                key={key}
                type="button"
                role="checkbox"
                aria-checked={done}
                onClick={() => toggleGear(key)}
                className={`w-full min-h-[48px] text-left p-3 rounded-xl border flex items-start gap-3 text-[13px] transition-all active:scale-[0.99] ${
                  done
                    ? 'bg-emerald-950/55 border-emerald-400/45 text-emerald-100/75'
                    : 'pv-well border-gold-500/25 hover:border-gold-400/45 text-[#f5f3ea]'
                }`}
              >
                {done ? (
                  <CheckSquare className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <Square className="w-5 h-5 text-gold-400 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span className={`leading-relaxed ${done ? 'line-through decoration-emerald-400/70' : ''}`}>
                  {g}
                </span>
              </button>
            );
          })}
        </div>
      </BottomSheetModal>

      {/* Pop-Up Modal 2: Role Secret Rules & Emergency SOP */}
      <BottomSheetModal
        open={activeModal === 'secrets'}
        onClose={() => setActiveModal(null)}
        variant="twist"
        emoji="㊙️"
        title="崗位機密守則與應變"
        subtitle={roleMeta.title}
      >
        <div className="space-y-3 text-xs text-[#f5f3ea] leading-relaxed">
          <div className="space-y-2">
            <div className="font-serif text-sm font-extrabold text-rose-200 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
              <span>本崗位機密細則</span>
            </div>
            {roleMeta.secretNotes.map((n, i) => (
              <div key={i} className="rounded-xl pv-twist-well border-rose-400/30 p-3 text-[#f0e6ed]">
                • {n}
              </div>
            ))}
          </div>

          <div className="rounded-xl pv-well border-gold-500/35 p-3.5 space-y-1.5">
            <div className="font-serif text-sm font-extrabold text-gold-200 flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
              <span>工作人員秘密入口備忘</span>
            </div>
            <div className="text-[#dceae3]">
              • 直接開啟網址 <span className="font-mono text-gold-200">#/gm</span> 或{' '}
              <span className="font-mono text-gold-200">#/staff</span>，或掃描工作人員專用卡。
            </div>
            <div className="text-[#dceae3]">
              • 或在首頁主標題「<span className="font-bold text-white">聖誕極地山村</span>」上，於{' '}
              <span className="font-bold text-gold-200">3 秒內連點 5 下</span>，即可進入登入畫面。
            </div>
          </div>

          <div className="rounded-xl pv-well border-gold-500/30 p-3.5 space-y-1.5 text-[#cfe3da]">
            <div className="font-serif text-sm font-extrabold text-gold-200 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
              <span>突發與雨天應變</span>
            </div>
            <div>• 遇傷病、跌倒或重大爭議：立刻私訊總控暫停全場倒數並安排協助，事後補時。</div>
            <div>• 遇大雨：待總控廣播「雨天方案」，立即將戶外據點移至附近有蓋長廊或室內通道。</div>
          </div>
        </div>
      </BottomSheetModal>
    </section>
  );
};
