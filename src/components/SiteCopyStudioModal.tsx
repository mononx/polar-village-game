import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  Pencil,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useSiteCopy, type StudioTabId } from '../context/SiteCopyContext';
import { SITE_COPY_CATALOG, SITE_COPY_MAP, type SiteCopyCategory } from '../data/siteCopyCatalog';
import {
  FORMAL_MISSION_COUNT,
  PHYSICAL_PUZZLES,
  type PhysicalPuzzleDef,
} from '../data/physicalPuzzles';
import { PUZZLE_REGISTRY } from '../puzzles/registry';
import {
  bulkSaveSiteCopyInCloud,
  exportMissionsToCsv,
  exportSiteTextsToCsv,
  previewCsvImport,
  resetAllPuzzleOverridesInCloud,
  resetPuzzleOverrideInCloud,
  resetSiteCopyTextOverride,
  resolvePhysicalPuzzle,
  resolveSiteText,
  resolveWebPuzzleMeta,
  savePuzzleOverrideInCloud,
  saveSiteCopyTextOverride,
  type CsvImportPreview,
  type PuzzleOverrideInput,
} from '../lib/siteCopy';
import { downloadCsvFile, downloadJsonFile } from '../lib/csvCodec';
import { audioFX } from '../lib/audio';
import { BottomSheetModal } from './ui/BottomSheetModal';

export const SiteCopyFloatingBar: React.FC = () => {
  const { canEdit, editMode, toggleEditMode, openStudio, toastMsg } = useSiteCopy();
  if (!canEdit) return null;

  return (
    <>
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[calc(env(safe-area-inset-top)+0.75rem)] left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] px-4 py-2 rounded-full bg-emerald-950/95 border border-emerald-400/75 text-emerald-100 text-xs font-extrabold shadow-2xl pv-pop-in"
        >
          ✓ {toastMsg}
        </div>
      )}

      {editMode && (
        <div className="fixed top-[calc(env(safe-area-inset-top)+0.5rem)] left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-lg z-40 rounded-2xl bg-[#1f1608]/95 border border-gold-300/80 px-3 py-2 flex items-center justify-between gap-2 shadow-2xl backdrop-blur-md pv-pop-in">
          <div className="min-w-0 text-xs font-extrabold text-gold-200 leading-snug">
            ✏️ 直編模式開啟中・點擊畫面上<span className="underline decoration-dashed">金色虛線文字</span>即可修改
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                openStudio('texts');
              }}
              className="min-h-[36px] px-2.5 py-1 rounded-xl bg-gold-400 text-pine-950 text-[11px] font-extrabold"
            >
              總表 / Excel
            </button>
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                toggleEditMode();
              }}
              aria-label="結束直編模式"
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 flex items-center justify-center text-gold-200"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <div className="fixed right-3 bottom-[calc(env(safe-area-inset-bottom)+74px)] z-30 flex items-center gap-1.5 pointer-events-none">
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            toggleEditMode();
          }}
          className={`pointer-events-auto min-h-[40px] px-3 py-1.5 rounded-full border text-xs font-extrabold shadow-xl flex items-center gap-1.5 backdrop-blur-md transition-transform active:scale-95 ${
            editMode
              ? 'bg-amber-400 text-pine-950 border-amber-200'
              : 'bg-pine-950/92 text-gold-200 border-gold-400/60 hover:border-gold-300'
          }`}
        >
          <Pencil className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{editMode ? '直編中（點我關閉）' : '✏️ 點字直編'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            openStudio('texts');
          }}
          className="pointer-events-auto min-h-[40px] px-3 py-1.5 rounded-full bg-pine-950/92 border border-gold-400/60 hover:border-gold-300 text-xs font-extrabold text-gold-200 shadow-xl flex items-center gap-1.5 backdrop-blur-md transition-transform active:scale-95"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>文案＆36題</span>
        </button>
      </div>
    </>
  );
};

export const SiteCopyQuickEditModal: React.FC = () => {
  const { publicState, editingKey, closeKeyEditor, openStudio, showCopyToast } = useSiteCopy();
  const meta = editingKey ? SITE_COPY_MAP[editingKey] : undefined;
  const currentVal = editingKey
    ? resolveSiteText(publicState, editingKey, meta?.defaultValue ?? '')
    : '';
  const hasOverride = Boolean(editingKey && publicState.texts[editingKey]);

  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!editingKey) return;
    setDraft(currentVal);
    setErrorMsg('');
  }, [editingKey, currentVal]);

  if (!editingKey) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const trimmed = draft.trim();
    if (!trimmed) {
      setErrorMsg('文案不可留空；如需恢復預設字樣請按「還原預設」。');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    const res = await saveSiteCopyTextOverride(editingKey, trimmed);
    setBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setErrorMsg(res.error);
      return;
    }
    audioFX.playVictory();
    showCopyToast('已更新文案並即時同步至全場！');
    closeKeyEditor();
  };

  const handleReset = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg('');
    const res = await resetSiteCopyTextOverride(editingKey);
    setBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setErrorMsg(res.error);
      return;
    }
    audioFX.playTick();
    showCopyToast('已還原為系統預設文案');
    closeKeyEditor();
  };

  return (
    <BottomSheetModal
      open={Boolean(editingKey)}
      onClose={closeKeyEditor}
      emoji="✏️"
      title={meta ? `${meta.section}・${meta.label}` : '編輯網頁文案'}
      subtitle={`地址 ID：${editingKey}${meta?.postTwist ? '（下半場反轉後顯示）' : ''}`}
    >
      <form onSubmit={(e) => void handleSave(e)} className="space-y-3 text-xs">
        {meta && (
          <div className="rounded-xl pv-well p-3 space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-gold-300">
              <span>系統原本預設內容（對照用）</span>
              {meta.postTwist ? (
                <span className="px-2 py-0.5 rounded-full bg-crimson-900/75 border border-rose-400/45 text-[10px] text-rose-200">
                  下半場限定
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-emerald-950/75 border border-emerald-400/40 text-[10px] text-emerald-200">
                  全場／上半場
                </span>
              )}
            </div>
            <p className="text-[11.5px] text-[#bfd7cd] leading-relaxed whitespace-pre-wrap select-text">
              {meta.defaultValue}
            </p>
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="quick-copy-textarea" className="block font-extrabold text-gold-200">
            修改後顯示文字（最長 4000 字）
          </label>
          <textarea
            id="quick-copy-textarea"
            rows={meta?.multiline ? 5 : 3}
            maxLength={4000}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (errorMsg) setErrorMsg('');
            }}
            className="w-full px-3 py-2.5 rounded-xl pv-well border border-gold-500/45 focus:border-gold-300 focus:outline-none text-sm font-medium text-white leading-relaxed select-text"
          />
          <div className="flex items-center justify-between text-[10.5px] text-[#9bb8ab]">
            <span>{hasOverride ? '⚡ 目前為雲端自訂文案' : '目前使用系統預設文案'}</span>
            <span className="font-mono tabular-nums">{draft.length} / 4000</span>
          </div>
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

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            disabled={busy || !hasOverride}
            onClick={() => void handleReset()}
            className="min-h-[46px] px-3 py-2 rounded-xl pv-btn-ghost font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-45"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>↩️ 還原預設</span>
          </button>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[46px] px-3 py-2 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-45"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>{busy ? '儲存中…' : '💾 儲存並即時生效'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            closeKeyEditor();
            openStudio('texts');
          }}
          className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10 text-[11px] font-bold text-[#bfd7cd] hover:text-gold-200"
        >
          想改更多隱藏文字、{FORMAL_MISSION_COUNT} 題題庫或用 Excel 匯入？點此打開「文案與 {FORMAL_MISSION_COUNT} 題總表」→
        </button>
      </form>
    </BottomSheetModal>
  );
};

interface SiteCopyStudioModalProps {
  onNavigate?: (hash: string) => void;
}

export const SiteCopyStudioModal: React.FC<SiteCopyStudioModalProps> = ({ onNavigate }) => {
  const {
    publicState,
    staffState,
    studioOpen,
    studioTab,
    studioMissionSlug,
    openStudio,
    closeStudio,
    openKeyEditor,
    editMode,
    toggleEditMode,
    showCopyToast,
  } = useSiteCopy();

  const [activeTab, setActiveTab] = useState<StudioTabId>(studioTab);

  // Tab 1: Texts state
  const [textQuery, setTextQuery] = useState('');
  const [textFilter, setTextFilter] = useState<'all' | 'overridden' | SiteCopyCategory>('all');

  // Tab 2: 36 Missions state
  const [missionQuery, setMissionQuery] = useState('');
  const [missionFilter, setMissionFilter] = useState<
    'all' | 'overridden' | 'placeholder' | 'R1' | 'R2' | 'R3' | 'R4' | 'web' | 'physical'
  >('all');
  const [selectedSlug, setSelectedSlug] = useState<string>('shi-r1-2');
  const [mCode, setMCode] = useState('');
  const [mLookup, setMLookup] = useState('');
  const [mStage, setMStage] = useState('R1');
  const [mCategory, setMCategory] = useState('失落村史');
  const [mRequiresTwist, setMRequiresTwist] = useState(false);
  const [mDuration, setMDuration] = useState(300);
  const [mTitle, setMTitle] = useState('');
  const [mSubtitle, setMSubtitle] = useState('');
  const [mIntroText, setMIntroText] = useState('');
  const [mContentText, setMContentText] = useState('');
  const [mPostSolveClue, setMPostSolveClue] = useState('');
  const [mPlaceholder, setMPlaceholder] = useState('');
  const [mRewardText, setMRewardText] = useState('');
  const [mAnswersCsv, setMAnswersCsv] = useState('');
  const [mHint, setMHint] = useState('');
  const [mGmQuick, setMGmQuick] = useState('');
  const [missionBusy, setMissionBusy] = useState(false);
  const [missionAlert, setMissionAlert] = useState<{ ok: boolean; msg: string } | null>(null);

  // Tab 3: CSV / Excel state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [csvRawText, setCsvRawText] = useState('');
  const [csvPreview, setCsvPreview] = useState<CsvImportPreview | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvAlert, setCsvAlert] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (!studioOpen) return;
    setActiveTab(studioTab);
    if (studioMissionSlug) {
      setSelectedSlug(studioMissionSlug);
    }
  }, [studioOpen, studioTab, studioMissionSlug]);

  const allMissions = useMemo(() => {
    const webItems = PUZZLE_REGISTRY.map((w) => ({
      kind: 'web' as const,
      isPlaceholder: false,
      isDirectTest: false,
      base: w,
      resolved: resolveWebPuzzleMeta(w, publicState, staffState),
    }));
    const physItems = PHYSICAL_PUZZLES.map((p) => {
      const resolved = resolvePhysicalPuzzle(p, publicState, staffState);
      return {
        kind: 'physical' as const,
        isPlaceholder: Boolean(p.isPlaceholder && !resolved.isOverridden),
        isDirectTest: p.slug === 't000' || Boolean(p.directComplete),
        base: p,
        resolved,
      };
    });
    return [...webItems, ...physItems];
  }, [publicState, staffState]);

  const placeholderRemainingCount = useMemo(
    () => allMissions.filter((m) => m.isPlaceholder).length,
    [allMissions],
  );

  const overriddenMissionCount = useMemo(
    () => allMissions.filter((m) => m.resolved.isOverridden).length,
    [allMissions],
  );

  const filteredMissions = useMemo(() => {
    const q = missionQuery.trim().toLowerCase();
    return allMissions.filter((m) => {
      if (missionFilter === 'overridden' && !m.resolved.isOverridden) return false;
      if (missionFilter === 'placeholder' && !m.isPlaceholder) return false;
      if (missionFilter === 'web' && m.kind !== 'web') return false;
      if (missionFilter === 'physical' && m.kind !== 'physical') return false;
      if (missionFilter === 'R1' || missionFilter === 'R2' || missionFilter === 'R3' || missionFilter === 'R4') {
        const stg = String(m.resolved.stage).toUpperCase();
        const roundTag = missionFilter;
        const matchesStage =
          stg === roundTag ||
          m.base.slug.toLowerCase().includes(`-${roundTag.toLowerCase()}-`) ||
          (roundTag === 'R1' && stg.includes('一')) ||
          (roundTag === 'R2' && stg.includes('二')) ||
          (roundTag === 'R3' && stg.includes('三')) ||
          (roundTag === 'R4' && stg.includes('四'));
        if (!matchesStage) return false;
      }
      if (!q) return true;
      return (
        m.base.slug.toLowerCase().includes(q) ||
        m.resolved.code.toLowerCase().includes(q) ||
        m.resolved.lookupCode.toLowerCase().includes(q) ||
        m.resolved.title.toLowerCase().includes(q)
      );
    });
  }, [allMissions, missionFilter, missionQuery]);

  const selectedMission = useMemo(
    () =>
      filteredMissions.find((m) => m.base.slug === selectedSlug) ??
      filteredMissions[0] ??
      allMissions.find((m) => m.base.slug === selectedSlug) ??
      allMissions[0],
    [filteredMissions, allMissions, selectedSlug],
  );

  useEffect(() => {
    if (!selectedMission) return;
    setMissionAlert(null);
    if (selectedMission.kind === 'web') {
      const r = selectedMission.resolved;
      setMCode(r.code);
      setMLookup(r.lookupCode);
      setMStage(r.stage);
      setMCategory(r.category);
      setMRequiresTwist(r.requiresTwist);
      setMDuration(r.durationSec);
      setMTitle(r.title);
      setMSubtitle(r.subtitle);
      setMIntroText(r.rawIntro);
      setMContentText(r.rawContent);
      setMPostSolveClue(r.postSolveClue);
      setMPlaceholder('');
      setMRewardText(r.rewardText);
      setMAnswersCsv('');
      setMHint('');
      setMGmQuick(r.gmQuickAnswer);
    } else {
      const r = selectedMission.resolved;
      const normStage = /^[1-4]$/.test(r.stage.trim()) ? `R${r.stage.trim()}` : r.stage;
      setMCode(r.code);
      setMLookup(r.lookupCode);
      setMStage(normStage);
      setMCategory(r.category);
      setMRequiresTwist(r.requiresTwist);
      setMDuration(r.durationSec);
      setMTitle(r.title);
      setMSubtitle(r.subtitle);
      setMIntroText(r.rawIntro);
      setMContentText(r.rawContent);
      setMPostSolveClue(r.postSolveClue);
      setMPlaceholder(r.answerPlaceholder);
      setMRewardText(r.customRewardText ?? '');
      setMAnswersCsv(r.acceptedAnswers.join('|'));
      setMHint(r.hint);
      setMGmQuick('');
    }
  }, [selectedMission]);

  const overriddenTextCount = useMemo(
    () => Object.keys(publicState.texts).length,
    [publicState.texts],
  );

  const filteredTexts = useMemo(() => {
    const q = textQuery.trim().toLowerCase();
    return SITE_COPY_CATALOG.filter((item) => {
      if (textFilter === 'overridden' && !publicState.texts[item.key]) return false;
      if (
        textFilter !== 'all' &&
        textFilter !== 'overridden' &&
        item.category !== textFilter
      ) {
        return false;
      }
      if (!q) return true;
      const cur = resolveSiteText(publicState, item.key, item.defaultValue);
      return (
        item.key.toLowerCase().includes(q) ||
        item.section.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.defaultValue.toLowerCase().includes(q) ||
        cur.toLowerCase().includes(q)
      );
    });
  }, [textQuery, textFilter, publicState]);

  if (!studioOpen) return null;

  const handleSaveMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMission || missionBusy) return;
    if (!mTitle.trim()) {
      setMissionAlert({ ok: false, msg: '請輸入任務標題。' });
      return;
    }

    const input: PuzzleOverrideInput = {
      code: mCode.trim(),
      lookupCode: mLookup.trim().toUpperCase(),
      stage: mStage.trim(),
      category: mCategory.trim(),
      requiresTwist: mRequiresTwist,
      durationSec:
        Number.isFinite(Number(mDuration)) && Math.floor(Number(mDuration)) <= 0
          ? 0
          : Math.max(60, Math.min(3600, Math.floor(Number(mDuration) || 300))),
      title: mTitle.trim(),
      subtitle: mSubtitle.trim(),
      introText: mIntroText.trim(),
      contentText: mContentText.trim(),
      prompt: mContentText.trim(),
      postSolveClue: mPostSolveClue.trim(),
      rewardText: mRewardText.trim() || undefined,
    };

    if (selectedMission.kind === 'physical') {
      const answers = mAnswersCsv
        .split(/[|｜]/)
        .map((a) => a.trim())
        .filter(Boolean);
      if (answers.length === 0) {
        setMissionAlert({ ok: false, msg: '實體題請至少填寫一個可接受答案。' });
        return;
      }
      input.answerPlaceholder = mPlaceholder.trim() || '輸入本題答案';
      input.acceptedAnswers = answers;
      input.hint = mHint.trim();
    } else {
      if (mGmQuick.trim()) {
        input.gmQuickAnswer = mGmQuick.trim();
      }
    }

    setMissionBusy(true);
    setMissionAlert(null);
    const res = await savePuzzleOverrideInCloud(selectedMission.base.slug, input);
    setMissionBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setMissionAlert({ ok: false, msg: res.error });
      return;
    }
    audioFX.playVictory();
    showCopyToast(`已更新「${mCode.trim()}・${mTitle.trim()}」並即時同步！`);
    setMissionAlert({ ok: true, msg: '✅ 已儲存並即時同步至所有裝置！' });
  };

  const handleResetMission = async () => {
    if (!selectedMission || missionBusy) return;
    setMissionBusy(true);
    setMissionAlert(null);
    const res = await resetPuzzleOverrideInCloud(selectedMission.base.slug);
    setMissionBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setMissionAlert({ ok: false, msg: res.error });
      return;
    }
    audioFX.playTick();
    showCopyToast('已還原此任務預設設定');
    setMissionAlert({ ok: true, msg: '↩️ 已還原為程式預設任務內容。' });
  };

  const handleResetAllMissions = async () => {
    if (missionBusy || overriddenMissionCount === 0) return;
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        `確定要清除全部 ${overriddenMissionCount} 筆雲端題目覆寫，改用程式碼內最新的 Google Sheet 文本與粗體／顏色格式嗎？`,
      )
    ) {
      return;
    }
    setMissionBusy(true);
    setMissionAlert(null);
    const res = await resetAllPuzzleOverridesInCloud();
    setMissionBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setMissionAlert({ ok: false, msg: res.error });
      return;
    }
    audioFX.playVictory();
    showCopyToast('已清除全部雲端題目覆寫，全部恢復為最新題庫！');
    setMissionAlert({
      ok: true,
      msg: '✅ 已清除全部雲端舊覆寫，所有題目現已改用最新 Google Sheet 文本與格式。',
    });
  };

  const handleRunPreview = (raw: string) => {
    setCsvAlert(null);
    setCsvRawText(raw);
    if (!raw.trim()) {
      setCsvPreview(null);
      return;
    }
    setCsvPreview(previewCsvImport(raw, publicState, staffState));
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      handleRunPreview(content);
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleApplyCsvImport = async () => {
    if (!csvPreview || !csvPreview.ok || csvBusy) return;
    const totalChanges = csvPreview.textChanges.length + csvPreview.puzzleChanges.length;
    if (totalChanges === 0) return;

    setCsvBusy(true);
    setCsvAlert(null);

    const textsPatch: Record<string, string | null> = {};
    for (const k of csvPreview.resetTextKeys) {
      textsPatch[k] = null;
    }
    for (const ch of csvPreview.textChanges) {
      if (!csvPreview.resetTextKeys.includes(ch.key)) {
        textsPatch[ch.key] = ch.after;
      }
    }

    const puzzlesPatch: Record<string, PuzzleOverrideInput | null> = {};
    for (const p of csvPreview.puzzleChanges) {
      puzzlesPatch[p.slug] = p.override;
    }

    const res = await bulkSaveSiteCopyInCloud({
      texts: Object.keys(textsPatch).length > 0 ? textsPatch : undefined,
      puzzles: Object.keys(puzzlesPatch).length > 0 ? puzzlesPatch : undefined,
    });
    setCsvBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setCsvAlert({ ok: false, msg: res.error });
      return;
    }
    audioFX.playVictory();
    showCopyToast(`已批量同步 ${totalChanges} 項變更至全場！`);
    setCsvAlert({ ok: true, msg: `✅ 已成功匯入並同步 ${totalChanges} 項變更！` });
    setCsvRawText('');
    setCsvPreview(null);
  };

  return (
    <BottomSheetModal
      open={studioOpen}
      onClose={closeStudio}
      emoji="📝"
      title={`全站文案與 ${FORMAL_MISSION_COUNT} 題編輯工作台`}
      subtitle={`已自訂 ${overriddenTextCount} 段文案・正式任務 ${FORMAL_MISSION_COUNT} 題（待填 ${placeholderRemainingCount} 題）`}
    >
      <div className="space-y-3.5 text-xs">
        {/* Top Action Strip: Inline Mode Switch + 3 Sub-Tabs */}
        <div className="rounded-xl pv-well p-2.5 flex items-center justify-between gap-2 flex-wrap">
          <div className="text-[11px] text-[#bfd7cd] leading-snug">
            不懂代碼也沒關係：開「網頁直編」可直接點畫面改字，或匯出 CSV 用 Excel 填好再匯入。
          </div>
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              toggleEditMode();
              if (!editMode) {
                closeStudio();
                showCopyToast('已開啟直編模式！點選畫面上金色虛線文字即可修改');
              }
            }}
            className={`min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-extrabold border shrink-0 flex items-center gap-1.5 ${
              editMode
                ? 'bg-amber-400 text-pine-950 border-amber-200'
                : 'pv-btn-brass'
            }`}
          >
            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{editMode ? '直編模式：開啟中' : '切換網頁點字直編'}</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl pv-well">
          {(
            [
              { id: 'texts', label: `📋 全站文案 (${SITE_COPY_CATALOG.length})` },
              { id: 'missions', label: `🧩 ${FORMAL_MISSION_COUNT} 題` },
              { id: 'csv', label: '📊 Excel / CSV' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                audioFX.playTick();
                setActiveTab(t.id);
                openStudio(t.id);
              }}
              className={`min-h-[42px] px-2 py-1.5 rounded-lg text-[11px] font-extrabold transition-colors whitespace-nowrap ${
                activeTab === t.id
                  ? 'bg-gold-400 text-pine-950 shadow-sm'
                  : 'text-[#c2dad0] hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* ==================== TAB 1: 全站文案搜尋清單 ==================== */}
        {activeTab === 'texts' && (
          <div className="space-y-2.5">
            <div className="relative">
              <Search
                className="w-4 h-4 text-gold-300/80 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={textQuery}
                onChange={(e) => setTextQuery(e.target.value)}
                placeholder="搜尋任何字詞或地址 ID（例如：煙囪屋、藍隊、校巴）…"
                className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl pv-well border border-gold-500/40 text-xs font-medium text-white focus:outline-none focus:border-gold-300"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: '全部' },
                  { id: 'overridden', label: `⚡ 已自訂 (${overriddenTextCount})` },
                  { id: 'home', label: '首頁規則' },
                  { id: 'lore', label: '據點事件卡' },
                  { id: 'timeline', label: '時段廣播' },
                  { id: 'pages', label: '各頁引導' },
                ] as const
              ).map((flt) => (
                <button
                  key={flt.id}
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setTextFilter(flt.id);
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                    textFilter === flt.id
                      ? 'bg-gold-400 text-pine-950 border-gold-200'
                      : 'pv-well border-white/15 text-[#c2dad0]'
                  }`}
                >
                  {flt.label}
                </button>
              ))}
            </div>

            <div className="max-h-[48dvh] overflow-y-auto space-y-2 pr-0.5">
              {filteredTexts.length === 0 ? (
                <div className="rounded-xl pv-well p-4 text-center text-[#9bb8ab]">
                  找不到符合搜尋條件的文案。
                </div>
              ) : (
                filteredTexts.map((item) => {
                  const val = resolveSiteText(publicState, item.key, item.defaultValue);
                  const isCustom = Boolean(publicState.texts[item.key]);
                  return (
                    <div
                      key={item.key}
                      className={`rounded-xl p-3 space-y-1.5 border ${
                        isCustom
                          ? 'bg-amber-950/35 border-gold-400/60'
                          : 'pv-well border-white/10'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-extrabold text-gold-200 leading-snug">
                            {item.section} · {item.label}
                            {isCustom && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-gold-400/20 border border-gold-300/50 text-[10px] text-gold-200">
                                已修改
                              </span>
                            )}
                            {item.postTwist && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-crimson-900/75 border border-rose-400/40 text-[10px] text-rose-200">
                                下半場
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[10px] text-[#84a697] truncate">
                            {item.key}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            audioFX.playTick();
                            openKeyEditor(item.key);
                          }}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg pv-btn-brass text-[11px] font-extrabold shrink-0"
                        >
                          編輯
                        </button>
                      </div>
                      <p className="text-[11.5px] text-[#e5f2ec] leading-relaxed line-clamp-3 whitespace-pre-wrap">
                        {val}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 2: 36 題任務管理與填寫 ==================== */}
        {activeTab === 'missions' && (
          <div className="space-y-3">
            <div className="relative">
              <Search
                className="w-4 h-4 text-gold-300/80 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={missionQuery}
                onChange={(e) => setMissionQuery(e.target.value)}
                placeholder="搜尋題碼（例如 S102、Y301、逃R1.1）或標題…"
                className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl pv-well border border-gold-500/40 text-xs font-medium text-white focus:outline-none focus:border-gold-300"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `全部 (${allMissions.length})` },
                  { id: 'overridden', label: `☁️ 已覆寫 (${overriddenMissionCount})` },
                  { id: 'placeholder', label: `✏️ 待填槽位 (${placeholderRemainingCount})` },
                  { id: 'R1', label: 'R1' },
                  { id: 'R2', label: 'R2' },
                  { id: 'R3', label: 'R3' },
                  { id: 'R4', label: 'R4' },
                  { id: 'web', label: `網頁 (${PUZZLE_REGISTRY.length})` },
                  { id: 'physical', label: `實體 (${PHYSICAL_PUZZLES.length})` },
                ] as const
              ).map((flt) => (
                <button
                  key={flt.id}
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setMissionFilter(flt.id);
                  }}
                  className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold border ${
                    missionFilter === flt.id
                      ? 'bg-gold-400 text-pine-950 border-gold-200'
                      : 'pv-well border-white/15 text-[#c2dad0]'
                  }`}
                >
                  {flt.label}
                </button>
              ))}
            </div>

            {overriddenMissionCount > 0 && (
              <div className="rounded-xl bg-amber-950/55 border border-amber-400/50 p-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-100">
                <span className="leading-snug">
                  ⚠ 偵測到 <strong>{overriddenMissionCount}</strong> 題仍有雲端覆寫（優先權高於程式碼最新文本）。若線索仍是舊版，可一鍵清除舊覆寫：
                </span>
                <button
                  type="button"
                  disabled={missionBusy}
                  onClick={() => void handleResetAllMissions()}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-400 text-pine-950 font-extrabold text-[11px] border border-amber-200 shrink-0 disabled:opacity-50"
                >
                  ↩️ 清除全部舊覆寫
                </button>
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="studio-mission-picker" className="block font-extrabold text-gold-300">
                選擇要編輯的題目（共篩選出 {filteredMissions.length} 題）
              </label>
              <select
                id="studio-mission-picker"
                value={selectedMission?.base.slug ?? ''}
                onChange={(e) => {
                  audioFX.playTick();
                  setSelectedSlug(e.target.value);
                }}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-well border border-gold-500/45 text-xs font-bold text-white focus:border-gold-300"
              >
                {filteredMissions.map((m) => (
                  <option key={m.base.slug} value={m.base.slug}>
                    {m.isPlaceholder ? '[待填] ' : m.resolved.isOverridden ? '[已改] ' : ''}
                    {m.resolved.code}（{m.resolved.lookupCode}）・{m.resolved.title}
                  </option>
                ))}
              </select>
            </div>

            {selectedMission && (
              <form onSubmit={(e) => void handleSaveMission(e)} className="rounded-2xl pv-gold-card p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-black/40 border border-gold-400/40 font-mono text-[10.5px] text-gold-200">
                      slug: {selectedMission.base.slug}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-sky-950/75 border border-sky-400/40 text-[10.5px] text-sky-200 font-bold">
                      {selectedMission.kind === 'web'
                        ? '🌐 網頁互動題（僅改文案／提示）'
                        : (selectedMission.base as PhysicalPuzzleDef).directComplete
                        ? '🧪 測試任務'
                        : '📄 實體題（可改題幹與答案）'}
                    </span>
                  </div>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        closeStudio();
                        onNavigate(
                          selectedMission.kind === 'web'
                            ? `#/p/${selectedMission.base.slug}`
                            : `#/q/${selectedMission.base.slug}`,
                        );
                      }}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg pv-btn-ghost text-[10.5px] font-extrabold text-gold-200 flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      <span>預覽此題頁</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10.5px] font-bold text-gold-300 mb-1">
                      No.（題號，例：逃1-1）
                    </label>
                    <input
                      type="text"
                      value={mCode}
                      onChange={(e) => setMCode(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl pv-well border border-gold-500/35 text-xs font-bold text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-bold text-gold-300 mb-1">
                      Code（任務識別碼，例：4RHF46）
                    </label>
                    <input
                      type="text"
                      value={mLookup}
                      onChange={(e) => setMLookup(e.target.value.toUpperCase())}
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl pv-well border border-gold-500/35 font-mono text-xs font-bold text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10.5px] font-bold text-gold-300 mb-1">階段（回合）</label>
                    {selectedMission.kind === 'physical' ? (
                      <select
                        value={mStage}
                        onChange={(e) => setMStage(e.target.value)}
                        className="w-full min-h-[40px] px-2 py-1.5 rounded-xl pv-well border border-gold-500/35 text-xs font-bold text-white"
                      >
                        <option value="R1">1（R1）</option>
                        <option value="R2">2（R2）</option>
                        <option value="R3">3（R3）</option>
                        <option value="R4">4（R4）</option>
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={mStage}
                        onChange={(e) => setMStage(e.target.value)}
                        className="w-full min-h-[40px] px-2 py-1.5 rounded-xl pv-well border border-gold-500/35 text-xs font-bold text-white"
                      />
                    )}
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-bold text-gold-300 mb-1">任務分類</label>
                    <select
                      value={mCategory}
                      onChange={(e) => setMCategory(e.target.value)}
                      className="w-full min-h-[40px] px-2 py-1.5 rounded-xl pv-well border border-gold-500/35 text-xs font-bold text-white"
                    >
                      <option value="失落村史">失落村史</option>
                      <option value="憶念迴響">憶念迴響</option>
                      <option value="遁逃構想">遁逃構想</option>
                      <option value="願力匯聚">願力匯聚</option>
                      <option value="極地黑匣">極地黑匣</option>
                      <option value="秘寶密令">秘寶密令</option>
                      <option value="監獄字謎">監獄字謎</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-bold text-gold-300 mb-1">限時（秒）</label>
                    <input
                      type="number"
                      min={60}
                      max={3600}
                      value={mDuration}
                      onChange={(e) => setMDuration(Number(e.target.value) || 300)}
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl pv-well border border-gold-500/35 font-mono text-xs font-bold text-white"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 rounded-xl pv-well px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mRequiresTwist}
                    onChange={(e) => setMRequiresTwist(e.target.checked)}
                    className="w-4 h-4 accent-amber-400"
                  />
                  <span className="text-[11px] font-bold text-gold-200">
                    🔒 下半場反轉後才開放（反轉前玩家掃碼會被阻擋免劇透）
                  </span>
                </label>

                <div>
                  <label className="block text-[10.5px] font-bold text-gold-300 mb-1">
                    名稱（任務標題）
                  </label>
                  <input
                    type="text"
                    value={mTitle}
                    onChange={(e) => setMTitle(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl pv-well border border-gold-500/35 text-xs font-bold text-white"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-bold text-gold-300 mb-1">副標題（選填）</label>
                  <input
                    type="text"
                    value={mSubtitle}
                    onChange={(e) => setMSubtitle(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl pv-well border border-gold-500/35 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-bold text-gold-300 mb-1">
                    ① 導入（按下「開始挑戰」前顯示於任務準備畫面）
                  </label>
                  <textarea
                    rows={3}
                    value={mIntroText}
                    onChange={(e) => setMIntroText(e.target.value)}
                    placeholder="可貼上試算表「導入」整格內容（第一行若為【小標題】會自動分出標題）…"
                    className="w-full px-3 py-2 rounded-xl pv-well border border-gold-500/35 text-xs text-white leading-relaxed"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-bold text-gold-300 mb-1">
                    ② 內容（實體題按「開始挑戰」後公開；網頁題顯示於備忘與上方抽屜）
                  </label>
                  <textarea
                    rows={4}
                    value={mContentText}
                    onChange={(e) => setMContentText(e.target.value)}
                    placeholder="可貼上試算表「內容」整格（實體題於開始挑戰後才顯示；網頁題第一行為【備忘標題】，以下每條 • 自動拆列）…"
                    className="w-full px-3 py-2 rounded-xl pv-well border border-gold-500/35 text-xs text-white leading-relaxed"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-bold text-gold-300 mb-1">
                    ③ 解謎後線索（過關畫面直接顯示，並自動收藏至玩家「線索冊」）
                  </label>
                  <textarea
                    rows={4}
                    value={mPostSolveClue}
                    onChange={(e) => setMPostSolveClue(e.target.value)}
                    placeholder="可貼上試算表「解謎後線索」整格（第一行作線索標題，以下作線索正文）…"
                    className="w-full px-3 py-2 rounded-xl pv-well border border-gold-500/35 text-xs text-white leading-relaxed"
                  />
                </div>

                {selectedMission.kind === 'physical' && (
                  <>
                    <div>
                      <label className="block text-[10.5px] font-bold text-gold-300 mb-1">
                        可接受答案（多個答案請用直線 <span className="font-mono text-white">|</span> 分隔，公開端只存雜湊值防作弊）
                      </label>
                      <input
                        type="text"
                        value={mAnswersCsv}
                        onChange={(e) => setMAnswersCsv(e.target.value)}
                        placeholder="例：炎公|炎|炎公雪具"
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-xl pv-well border border-gold-500/35 font-mono text-xs font-bold text-emerald-200"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10.5px] font-bold text-gold-300 mb-1">輸入框提示</label>
                        <input
                          type="text"
                          value={mPlaceholder}
                          onChange={(e) => setMPlaceholder(e.target.value)}
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-xl pv-well border border-gold-500/35 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-bold text-gold-300 mb-1">
                          自訂通關獎勵（留空用預設獎賞）
                        </label>
                        <input
                          type="text"
                          value={mRewardText}
                          onChange={(e) => setMRewardText(e.target.value)}
                          placeholder="留空按分類套用預設獎賞"
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-xl pv-well border border-gold-500/35 text-xs text-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-bold text-gold-300 mb-1">GM 卡關提示（不公開）</label>
                      <textarea
                        rows={2}
                        value={mHint}
                        onChange={(e) => setMHint(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl pv-well border border-gold-500/35 text-xs text-white leading-relaxed"
                      />
                    </div>
                  </>
                )}

                {selectedMission.kind === 'web' && (
                  <>
                    <div>
                      <label className="block text-[10.5px] font-bold text-gold-300 mb-1">通關獎勵說明</label>
                      <input
                        type="text"
                        value={mRewardText}
                        onChange={(e) => setMRewardText(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-xl pv-well border border-gold-500/35 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-bold text-gold-300 mb-1">GM 速查解答備註（不公開）</label>
                      <textarea
                        rows={2}
                        value={mGmQuick}
                        onChange={(e) => setMGmQuick(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl pv-well border border-gold-500/35 text-xs text-white leading-relaxed"
                      />
                    </div>
                  </>
                )}

                {missionAlert && (
                  <div
                    role="status"
                    className={`rounded-xl px-3 py-2 font-bold ${
                      missionAlert.ok
                        ? 'bg-emerald-950/75 border border-emerald-400/50 text-emerald-200'
                        : 'bg-crimson-900/80 border border-rose-400/55 text-rose-100'
                    }`}
                  >
                    {missionAlert.msg}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={missionBusy || !selectedMission.resolved.isOverridden}
                    onClick={() => void handleResetMission()}
                    className="min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-45"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>↩️ 還原預設</span>
                  </button>
                  <button
                    type="submit"
                    disabled={missionBusy}
                    className="min-h-[44px] px-3 py-2 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-45"
                  >
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{missionBusy ? '同步中…' : '💾 儲存此題'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* ==================== TAB 3: EXCEL / CSV 匯出與批量匯入 ==================== */}
        {activeTab === 'csv' && (
          <div className="space-y-3">
            <div className="rounded-2xl pv-well p-3.5 space-y-2.5">
              <div className="font-extrabold text-gold-200 flex items-center gap-1.5">
                <Download className="w-4 h-4 text-gold-300" aria-hidden="true" />
                <span>① 下載表格給組員用 Excel／試算表編輯</span>
              </div>
              <p className="text-[11px] text-[#bfd7cd] leading-relaxed">
                CSV 已自動加入 UTF-8 BOM，用 Excel 打開唔會亂碼。{FORMAL_MISSION_COUNT} 題任務表預設以「<code className="text-gold-200">No.｜階段｜名稱｜導入｜內容｜解謎後線索｜Code</code>」排於最左 7 欄，亦可直接從 Google Sheets／Excel 複製整張 7 欄試算表（保留第一行欄位標題）貼入匯入，未包含的欄位（例如答案或限時）會自動保留原設定。
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    downloadCsvFile(
                      'polar-village-site-texts.csv',
                      exportSiteTextsToCsv(publicState),
                    );
                    showCopyToast('已匯出「全站文案表.csv」');
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>下載「全站文案表」(.csv)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    downloadCsvFile(
                      `polar-village-${FORMAL_MISSION_COUNT}-missions.csv`,
                      exportMissionsToCsv(publicState, staffState),
                    );
                    showCopyToast(`已匯出「${FORMAL_MISSION_COUNT} 題任務表.csv」`);
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>下載「{FORMAL_MISSION_COUNT} 題任務表」(.csv)</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  downloadJsonFile('polar-village-copy-backup.json', {
                    publicState,
                    staffState,
                  });
                  showCopyToast('已下載文案與題庫 JSON 備份');
                }}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl pv-btn-ghost text-[11px] font-bold text-[#c2dad0]"
              >
                📦 下載完整雲端設定備份（.json）
              </button>
            </div>

            <div className="rounded-2xl pv-gold-card p-3.5 space-y-2.5">
              <div className="font-extrabold text-gold-200 flex items-center gap-1.5">
                <Upload className="w-4 h-4 text-gold-300" aria-hidden="true" />
                <span>② 匯入修改後的 Excel / CSV（自動預覽差異）</span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
                onChange={handleUploadFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  fileInputRef.current?.click();
                }}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost border border-gold-400/50 font-extrabold text-xs text-gold-200 flex items-center justify-center gap-1.5"
              >
                <FolderOpen className="w-4 h-4" aria-hidden="true" />
                <span>選擇修改好的 .csv / .tsv 檔案</span>
              </button>

              <div>
                <label htmlFor="csv-paste-box" className="block text-[11px] font-bold text-[#bfd7cd] mb-1">
                  或者直接由 Excel / Google Sheets 全選複製 7 欄題庫（<code className="text-gold-200">No.｜階段｜名稱｜導入｜內容｜解謎後線索｜Code</code>，含第一行標題列）貼到下方：
                </label>
                <textarea
                  id="csv-paste-box"
                  rows={4}
                  value={csvRawText}
                  onChange={(e) => handleRunPreview(e.target.value)}
                  placeholder="貼上 CSV 或由 Excel / Google Sheets 複製的 7 欄試算表內容…"
                  className="w-full px-3 py-2 rounded-xl pv-well border border-gold-500/35 font-mono text-[11px] text-white"
                />
              </div>

              {csvPreview && (
                <div className="rounded-xl pv-well border border-gold-400/40 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 font-extrabold text-gold-200">
                    <span>
                      🔍 預覽結果：
                      {csvPreview.kind === 'texts'
                        ? '全站文案表'
                        : csvPreview.kind === 'missions'
                        ? `${FORMAL_MISSION_COUNT} 題任務表`
                        : '格式未辨識'}
                    </span>
                    <span className="text-[10.5px] font-mono text-[#9bb8ab]">
                      未變更 {csvPreview.unchangedCount} 列
                    </span>
                  </div>

                  {csvPreview.errors.length > 0 && (
                    <div className="rounded-lg bg-crimson-900/75 border border-rose-400/50 p-2 space-y-1 text-[11px] text-rose-100">
                      {csvPreview.errors.slice(0, 6).map((err, idx) => (
                        <div key={idx}>• {err}</div>
                      ))}
                    </div>
                  )}

                  {csvPreview.kind === 'texts' && (
                    <div className="max-h-36 overflow-y-auto space-y-1.5 text-[11px]">
                      {csvPreview.textChanges.length === 0 ? (
                        <div className="text-[#9bb8ab]">沒有偵測到文案變更。</div>
                      ) : (
                        csvPreview.textChanges.map((ch) => (
                          <div key={ch.key} className="rounded-lg bg-black/35 px-2.5 py-1.5 space-y-0.5">
                            <div className="font-bold text-gold-200">{ch.label}</div>
                            <div className="text-[#9bb8ab] line-through line-clamp-1">{ch.before}</div>
                            <div className="text-emerald-200 line-clamp-2">→ {ch.after}</div>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {csvPreview.kind === 'missions' && (
                    <div className="max-h-36 overflow-y-auto space-y-1.5 text-[11px]">
                      {csvPreview.puzzleChanges.length === 0 ? (
                        <div className="text-[#9bb8ab]">沒有偵測到題目變更。</div>
                      ) : (
                        csvPreview.puzzleChanges.map((ch) => (
                          <div key={ch.slug} className="rounded-lg bg-black/35 px-2.5 py-1.5">
                            <div className="font-bold text-gold-200">{ch.label}</div>
                            <div className="text-emerald-200">{ch.summary}</div>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {csvPreview.ok &&
                    csvPreview.textChanges.length + csvPreview.puzzleChanges.length > 0 && (
                      <button
                        type="button"
                        disabled={csvBusy}
                        onClick={() => void handleApplyCsvImport()}
                        className="w-full min-h-[46px] px-3 py-2 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
                      >
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {csvBusy
                            ? '正在同步至雲端…'
                            : `☁️ 確認同步 ${
                                csvPreview.textChanges.length + csvPreview.puzzleChanges.length
                              } 項變更至全場`}
                        </span>
                      </button>
                    )}
                </div>
              )}

              {csvAlert && (
                <div
                  role="status"
                  className={`rounded-xl px-3 py-2 font-bold flex items-center gap-2 ${
                    csvAlert.ok
                      ? 'bg-emerald-950/75 border border-emerald-400/50 text-emerald-200'
                      : 'bg-crimson-900/80 border border-rose-400/55 text-rose-100'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{csvAlert.msg}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </BottomSheetModal>
  );
};
