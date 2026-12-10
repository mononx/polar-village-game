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
  Copy,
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

  useEffect(() => {
    setScriptExpanded(false);
  }, [roleId, activeStep.id]);

  const guide = useMemo(() => {
    const base = getStaffNowGuide(roleId, activeStep);
    if (roleId === 'command' && activeStep.phaseKind === 'twist') {
      return {
        ...base,
        checklist: [
          '點下方「開啟第三回合真相」切換本機至下半場，並複製中場反轉廣播稿發到全場群組（玩家點連結即自動解封，免輸入暗號）',
          '現場亦可開啟裡面的大圖 QR 碼，方便附近隊員直接掃碼進入下半場',
          '提醒全場一起刮開銀色身份卡，給予 10 分鐘分組與閱讀下半場規則',
          '向 5 位據點關主確認暗箱就位、初始結界設為 +1，並切換成「願力匯聚」題庫',
        ],
        scriptLabel: '中場反轉緊急廣播稿（含自動解鎖連結）',
        scriptText: twistBroadcastText,
        alert:
          '玩家手機不用輸入暗號！直接發送含自動解鎖連結的廣播稿，並向大家確認本場採用的據點佔領規則（標準版或組隊版）。',
      };
    }
    if (roleId === 'command' && activeStep.id === 'r2-dawn') {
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

  const doneTaskCount = guide.checklist.filter((_, idx) => Boolean(checkedTasks[`${roleId}_${activeStep.id}_${idx}`])).length;
  const doneGearCount = roleMeta.gearChecklist.filter((_, idx) => Boolean(checkedGear[`${roleId}_gear_${idx}`])).length;

  const toggleTask = (key: string) => {
    audioFX.playTick();
    setCheckedTasks((prev) => ({ ...prev, [key]: !prev[key] }));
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
    Boolean(onOpenTwistModal) && (activeStep.id === 'r2-dawn' || activeStep.phaseKind === 'twist');

  return (
    <section className="space-y-3">
      {/* 1. Compact 1-Line Role Capsule + Collapsible 5-Role Picker */}
      <div className="rounded-2xl pv-gold-card p-2.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1 text-xs font-extrabold text-gold-200 truncate">
            🎅 崗位：{roleMeta.shortTag}（{roleMeta.title}）
          </div>
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              setRolePickerOpen((v) => !v);
            }}
            aria-expanded={rolePickerOpen}
            className={`min-h-[40px] px-3 py-1 rounded-xl border text-xs font-extrabold shrink-0 whitespace-nowrap active:scale-95 transition-colors ${
              rolePickerOpen
                ? 'bg-gold-400 text-pine-950 border-gold-200'
                : 'bg-pine-950/85 text-gold-200 border-gold-500/40'
            }`}
          >
            {rolePickerOpen ? '收合' : '切換'}
          </button>
        </div>

        {rolePickerOpen && (
          <div className="space-y-2 pt-2 border-t border-white/10 pv-pop-in">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-gold-300">🎅 選擇你的工作人員崗位</div>
              <span className="text-[11px] font-bold text-[#9bb8ab] shrink-0">{roleMeta.count}</span>
            </div>

            <div className="grid grid-cols-5 gap-1">
              {STAFF_ROLES.map((r) => {
                const btn = ROLE_BUTTONS[r.id];
                const active = roleId === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      onChangeRole(r.id);
                      setRolePickerOpen(false);
                    }}
                    className={`min-h-[48px] py-1.5 px-0.5 rounded-xl border flex flex-col items-center justify-center leading-tight whitespace-nowrap transition-all active:scale-95 ${
                      active
                        ? 'bg-gold-400 text-pine-950 border-gold-200 shadow font-extrabold'
                        : 'bg-pine-950/80 text-[#cfe3da] border-gold-500/25 font-bold'
                    }`}
                  >
                    <span className="text-sm leading-none">{btn.emoji}</span>
                    <span className="text-[11px] mt-0.5">{btn.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl bg-black/35 border border-white/10 px-3 py-2 text-xs leading-snug text-[#d6e8e0]">
              <span className="font-extrabold text-gold-200">目前崗位：{roleMeta.title}</span>
              <span className="text-gold-500/70 mx-1">｜</span>
              <span className="text-[#b8d3c7]">駐守位置：{roleMeta.location}</span>
            </div>
          </div>
        )}
      </div>

      {/* 2. Clear Phase Indicator + Optional Preview Picker */}
      <div className="rounded-2xl pv-gold-card p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-emerald-300 leading-snug min-w-0">
            {previewStepIdx === null ? (
              <span>⏱ 目前跟隨「全場計時」進度</span>
            ) : (
              <span className="text-amber-300">👀 正在預覽其他時段</span>
            )}
          </div>
          <button
            type="button"
            onClick={onJumpToClock}
            className={`min-h-[38px] px-2.5 py-1 rounded-xl border font-mono text-xs font-extrabold shrink-0 whitespace-nowrap active:scale-95 ${
              liveClockRunning
                ? 'bg-emerald-950/80 border-emerald-400/60 text-emerald-200'
                : 'bg-pine-900 border-gold-500/40 text-gold-200'
            }`}
          >
            {liveClockRunning ? '▶' : '⏸'} {formatMMSS(liveRemainingSec * 1000)}
          </button>
        </div>

        <div className="space-y-1.5">
          <select
            aria-label="切換預覽時段"
            value={activeIdx}
            onChange={(e) => {
              audioFX.playTick();
              const idx = Number(e.target.value);
              setPreviewStepIdx(idx === liveStepIdx ? null : idx);
            }}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-pine-950 border border-gold-500/40 text-xs font-bold text-white"
          >
            {TIMELINE_STEPS.map((st, idx) => (
              <option key={st.id} value={idx}>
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
              className="w-full min-h-[42px] py-2 px-3 rounded-xl bg-emerald-500 text-pine-950 text-xs font-extrabold flex items-center justify-center gap-1.5 shadow active:scale-[0.98]"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>切回目前進度（{TIMELINE_STEPS[liveStepIdx]?.phaseLabel}）</span>
            </button>
          )}
        </div>
      </div>

      {/* 3. Main Focus: Checklist + One-Tap Broadcast / NPC Script */}
      <div className="rounded-2xl pv-twist-card p-3.5 space-y-3 pv-pop-in" key={`${roleId}-${activeStep.id}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-rose-300">
              {activeStep.roundLabel}・{activeStep.phaseLabel}
            </div>
            <h3 className="text-sm font-extrabold text-gold-200 mt-0.5 leading-snug">
              🎯 此刻必做清單（點一下打勾）
            </h3>
            <p className="text-xs text-[#dfd1dc] mt-0.5 leading-snug">{guide.focus}</p>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            <span className="text-[11px] font-mono font-extrabold px-2 py-0.5 rounded-full bg-gold-400/20 border border-gold-400/50 text-gold-200">
              {doneTaskCount}/{guide.checklist.length}
            </span>
            <span className="text-[10px] font-mono text-[#c5b3c1]">{activeStep.meetingClock}</span>
          </div>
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
                className={`w-full min-h-[44px] text-left p-2.5 rounded-xl border flex items-start gap-2.5 transition-colors active:scale-[0.99] ${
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

        {showTwistShortcut && onOpenTwistModal && (
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              onOpenTwistModal();
            }}
            className="w-full min-h-[44px] py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#dfb860] via-[#f0cf80] to-[#dfb860] text-pine-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow active:scale-[0.98]"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>⚡ 開啟第三回合真相（廣播連結與 QR）</span>
          </button>
        )}

        {guide.alert && (
          <div className="rounded-xl bg-rose-950/75 border border-rose-500/50 p-2.5 flex items-start gap-2 text-xs text-rose-100 leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{guide.alert}</span>
          </div>
        )}

        {guide.scriptText && (
          <div className="rounded-xl bg-pine-950/90 border border-gold-500/40 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-gold-300 min-w-0 leading-snug">
                📢 {guide.scriptLabel ?? '廣播／NPC 台詞'}
              </div>
              <button
                type="button"
                onClick={() => void copyScript(guide.scriptText!)}
                className="min-h-[44px] px-3 py-1.5 rounded-xl bg-gold-400 text-pine-950 text-xs font-extrabold flex items-center justify-center gap-1.5 shadow shrink-0 whitespace-nowrap active:scale-[0.98]"
              >
                <Copy className="w-3.5 h-3.5 shrink-0" />
                <span>📋 複製</span>
              </button>
            </div>
            {copiedNotice && (
              <div className="text-xs font-bold text-emerald-300 text-center">{copiedNotice}</div>
            )}
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setScriptExpanded((v) => !v);
              }}
              aria-expanded={scriptExpanded}
              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-black/35 border border-gold-500/25 text-xs font-bold text-[#d6e8e0] flex items-center justify-center gap-1.5 active:scale-[0.99]"
            >
              <span>
                {scriptExpanded ? '🙈 收合完整台詞／廣播稿 ▴' : '👁️ 展開完整台詞／廣播稿 ▾'}
              </span>
            </button>
            {scriptExpanded && (
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#dceae3] bg-black/45 border border-white/10 rounded-lg p-2.5 break-words pv-pop-in">
                {guide.scriptText}
              </pre>
            )}
          </div>
        )}
      </div>

      {/* 4. Two Side-by-Side Pop-Up Modal Triggers */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            setActiveModal('gear');
          }}
          className="rounded-2xl pv-gold-card p-3 text-left flex flex-col justify-between min-h-[92px] active:scale-[0.97] transition-transform"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="w-9 h-9 rounded-xl bg-gold-400/15 border border-gold-400/40 flex items-center justify-center text-lg">
              🎒
            </span>
            <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-black/35 border border-gold-500/30 text-gold-300">
              {doneGearCount}/{roleMeta.gearChecklist.length}
            </span>
          </div>
          <div className="pt-2">
            <div className="text-xs font-extrabold text-gold-200 flex items-center gap-1">
              <Backpack className="w-3.5 h-3.5 text-gold-400 shrink-0" />
              <span>開場前物資核對表</span>
            </div>
            <div className="text-[11px] text-[#9bb8ab] mt-0.5">點開逐項檢查裝備</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            setActiveModal('secrets');
          }}
          className="rounded-2xl pv-twist-card p-3 text-left flex flex-col justify-between min-h-[92px] active:scale-[0.97] transition-transform"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="w-9 h-9 rounded-xl bg-rose-400/15 border border-rose-400/40 flex items-center justify-center text-lg">
              ㊙️
            </span>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-black/35 border border-rose-400/35 text-rose-200">
              必讀
            </span>
          </div>
          <div className="pt-2">
            <div className="text-xs font-extrabold text-rose-200 flex items-center gap-1">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span>崗位機密守則與應變</span>
            </div>
            <div className="text-[11px] text-[#cbbec6] mt-0.5">隱藏規則・秘密入口・雨程</div>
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
        <p className="text-xs text-[#b7cfc5] leading-relaxed">
          請在開場前確認以下隨身與據點物資都已備齊，點一下即可打勾保存：
        </p>
        <div className="space-y-2">
          {roleMeta.gearChecklist.map((g, idx) => {
            const key = `${roleId}_gear_${idx}`;
            const done = Boolean(checkedGear[key]);
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleGear(key)}
                className={`w-full min-h-[44px] text-left p-2.5 rounded-xl border flex items-start gap-2.5 text-xs transition-colors ${
                  done
                    ? 'bg-emerald-950/45 border-emerald-500/40 text-emerald-200/80 line-through'
                    : 'bg-black/35 border-white/15 text-[#e6f2ec]'
                }`}
              >
                {done ? (
                  <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <Square className="w-4 h-4 text-gold-400 shrink-0 mt-0.5" />
                )}
                <span className="leading-relaxed">{g}</span>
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
        <div className="space-y-2.5 text-xs text-[#e6dce3] leading-relaxed">
          <div className="space-y-2">
            <div className="font-extrabold text-rose-200">🔒 本崗位機密細則</div>
            {roleMeta.secretNotes.map((n, i) => (
              <div key={i} className="rounded-xl bg-black/40 border border-rose-500/30 p-3">
                • {n}
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-pine-950/90 border border-gold-500/35 p-3 space-y-1.5">
            <div className="font-extrabold text-gold-300 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span>🚪 工作人員秘密入口備忘</span>
            </div>
            <div>
              • 直接開啟網址 <span className="font-mono text-gold-200">#/gm</span> 或{' '}
              <span className="font-mono text-gold-200">#/staff</span>，或掃描工作人員專用卡。
            </div>
            <div>
              • 或在首頁主標題「<span className="font-bold text-white">聖誕極地山村</span>」上，於{' '}
              <span className="font-bold text-gold-200">3 秒內連點 5 下</span>，即可進入登入畫面。
            </div>
          </div>

          <div className="rounded-xl bg-pine-950/90 border border-gold-500/30 p-3 space-y-1.5 text-[#c8dcd3]">
            <div className="font-extrabold text-gold-300">🚑 突發與雨天應變</div>
            <div>• 遇傷病、跌倒或重大爭議：立刻私訊總控暫停全場倒數並安排協助，事後補時。</div>
            <div>• 遇大雨：待總控廣播「雨天方案」，立即將戶外據點移至附近有蓋長廊或室內通道。</div>
          </div>
        </div>
      </BottomSheetModal>
    </section>
  );
};
