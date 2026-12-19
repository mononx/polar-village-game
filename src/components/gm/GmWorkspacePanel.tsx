import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Lock,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { audioFX } from '../../lib/audio';
import { isLiveSyncConfigured } from '../../lib/firebaseConfig';
import type { LiveConnectionStatus, StaffCloudRole } from '../../lib/liveSync';
import {
  deleteGmSecretWorkspaceFileInCloud,
  ensureInitialWorkspaceFileInCloud,
  isValidWorkspaceFileId,
  loadSingleWorkspaceFileForGmInCloud,
  normalizeWorkspaceFileId,
  saveGmSecretWorkspaceFileInCloud,
  subscribeGmSecretWorkspaces,
  type SecretWorkspaceFile,
} from '../../lib/secretWorkspaces';

export interface GmWorkspacePanelProps {
  syncConfigured?: boolean;
  liveStatus?: LiveConnectionStatus;
  cloudRole?: StaffCloudRole;
  serverTimeOffsetMs?: number;
  onOpenCloudLogin?: () => void;
  onNavigate?: (hash: string) => void;
  onToast?: (msg: string) => void;
}

interface WorkspaceDraft {
  isEditingExisting: boolean;
  fileId: string;
  title: string;
  content: string;
  hint: string;
}

function suggestNextFileId(files: readonly SecretWorkspaceFile[]): string {
  const used = new Set(files.map((f) => f.fileId));
  for (let i = 1; i <= 999; i += 1) {
    const candidate = `id_${String(i).padStart(3, '0')}`;
    if (!used.has(candidate)) return candidate;
  }
  return `id_${Date.now().toString(36).slice(-5)}`;
}

export const GmWorkspacePanel: React.FC<GmWorkspacePanelProps> = ({
  syncConfigured: syncConfiguredProp,
  liveStatus = 'unconfigured',
  cloudRole = 'none',
  serverTimeOffsetMs = 0,
  onOpenCloudLogin,
  onNavigate,
  onToast,
}) => {
  const syncConfigured = useMemo(
    () => syncConfiguredProp ?? isLiveSyncConfigured(),
    [syncConfiguredProp],
  );
  const isCloudStaff = syncConfigured && (cloudRole === 'command' || cloudRole === 'staff');
  const isCommand = !syncConfigured || cloudRole === 'command';

  const [files, setFiles] = useState<SecretWorkspaceFile[]>([]);
  const [syncError, setSyncError] = useState('');
  const [draft, setDraft] = useState<WorkspaceDraft | null>(null);
  const [pullCode, setPullCode] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  useEffect(() => {
    if (!isCommand) return;
    void ensureInitialWorkspaceFileInCloud(Date.now() + serverTimeOffsetRef.current);
  }, [isCommand]);

  useEffect(() => {
    if (syncConfigured && !isCloudStaff) {
      setFiles([]);
      setSyncError('');
      return;
    }
    return subscribeGmSecretWorkspaces({
      onFiles: (list) => {
        setSyncError('');
        setFiles(list);
      },
      onError: setSyncError,
    });
  }, [syncConfigured, isCloudStaff]);

  const notify = (ok: boolean, msg: string) => {
    setFeedback({ ok, msg });
    onToast?.(msg);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || !isCommand || busyKey) return;
    audioFX.unlock();
    const normId = normalizeWorkspaceFileId(draft.fileId);
    if (!isValidWorkspaceFileId(normId)) {
      audioFX.playError();
      notify(false, '檔案代碼格式無效（請用 2–32 位小寫英數字、_ 或 -，例如 id_001）。');
      return;
    }

    setBusyKey('save');
    setFeedback(null);
    const res = await saveGmSecretWorkspaceFileInCloud({
      fileId: normId,
      title: draft.title,
      content: draft.content,
      hint: draft.hint,
      updatedAtMs: Date.now() + serverTimeOffsetRef.current,
      updatedBy: isCommand ? '總控' : undefined,
    });
    setBusyKey(null);

    if (!res.ok) {
      audioFX.playError();
      notify(false, res.error);
      return;
    }
    audioFX.playVictory();
    setDraft(null);
    notify(true, `✅ 已儲存異空間檔案「${res.file.fileId}」（${res.file.title}）`);
  };

  const handlePullByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyKey) return;
    audioFX.unlock();
    const normId = normalizeWorkspaceFileId(pullCode);
    if (!isValidWorkspaceFileId(normId)) {
      audioFX.playError();
      notify(false, '請輸入有效的檔案代碼（例如 id_001）。');
      return;
    }
    setBusyKey('pull');
    const res = await loadSingleWorkspaceFileForGmInCloud(normId);
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      notify(false, res.error);
      return;
    }
    audioFX.playTick();
    setPullCode('');
    setDraft({
      isEditingExisting: true,
      fileId: res.file.fileId,
      title: res.file.title,
      content: res.file.content,
      hint: res.file.hint ?? '',
    });
    setFeedback({ ok: true, msg: `已載入「${res.file.fileId}」，修改後請按儲存檔案。` });
  };

  const handleDelete = async (fileId: string) => {
    if (!isCommand || busyKey) return;
    if (confirmDeleteId !== fileId) {
      audioFX.playWarningTick();
      setConfirmDeleteId(fileId);
      return;
    }
    setConfirmDeleteId(null);
    setBusyKey(`del:${fileId}`);
    const res = await deleteGmSecretWorkspaceFileInCloud(fileId);
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      notify(false, res.error);
      return;
    }
    audioFX.playTick();
    if (draft?.fileId === fileId) setDraft(null);
    notify(true, `已刪除異空間檔案「${fileId}」`);
  };

  const handleCopyCode = async (fileId: string) => {
    audioFX.playTick();
    try {
      await navigator.clipboard?.writeText(fileId);
      onToast?.(`已複製檔案代碼：${fileId}`);
    } catch {
      onToast?.(`請手動複製代碼：${fileId}`);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Status Banner */}
      {syncConfigured && !isCommand && (
        <div className="rounded-xl bg-amber-950/75 border border-amber-400/45 px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-amber-100 font-bold leading-snug">
            <Lock className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
            <span>
              {cloudRole === 'staff'
                ? '目前為關主唯讀檢視；僅限總控帳號可新增或修改異空間機密檔案。'
                : '請先登入總控帳號（gm@polar-village.hk），方可管理異空間機密檔案。'}
            </span>
          </div>
          {onOpenCloudLogin && cloudRole === 'none' && (
            <button
              type="button"
              onClick={onOpenCloudLogin}
              className="min-h-[36px] px-2.5 py-1 rounded-lg pv-btn-brass text-[11px] font-extrabold shrink-0"
            >
              前往登入
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-bold ${
            !syncConfigured
              ? 'pv-twist-well border-white/15 text-[#d5c3d1]'
              : liveStatus === 'connected'
              ? 'bg-emerald-950/80 border-emerald-400/50 text-emerald-200'
              : 'bg-amber-950/80 border-amber-400/50 text-amber-200'
          }`}
        >
          <Cloud className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>
            {syncConfigured
              ? isCommand
                ? `☁️ 總控管理中・共 ${files.length} 份檔案`
                : `👁️ 關主檢視（共 ${files.length} 份）`
              : `本機模式・共 ${files.length} 份檔案`}
          </span>
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          {onNavigate && (
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                onNavigate('#/workspace?role=gm');
              }}
              className="min-h-[36px] px-2.5 py-1 rounded-lg pv-btn-ghost border border-gold-400/40 text-gold-200 font-extrabold inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>預覽 /workspace</span>
            </button>
          )}
          {isCommand && (
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setFeedback(null);
                setDraft({
                  isEditingExisting: false,
                  fileId: suggestNextFileId(files),
                  title: '',
                  content: '',
                  hint: '',
                });
              }}
              className="min-h-[36px] px-3 py-1 rounded-lg pv-btn-brass font-extrabold inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>新增機密檔案</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Pull by Exact Code (for files manually created in Firebase Console) */}
      {isCloudStaff && (
        <form onSubmit={(e) => void handlePullByCode(e)} className="flex items-stretch gap-2">
          <input
            type="text"
            value={pullCode}
            onChange={(e) => setPullCode(normalizeWorkspaceFileId(e.target.value))}
            placeholder="輸入既有代碼以載入編輯（如 id_001）…"
            className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 rounded-xl pv-twist-well border border-gold-500/30 font-mono text-xs text-white placeholder:font-sans placeholder:text-[#9c8b98]"
          />
          <button
            type="submit"
            disabled={busyKey === 'pull'}
            className="min-h-[38px] px-3 py-1.5 rounded-xl pv-btn-ghost border border-gold-500/35 text-gold-200 font-bold inline-flex items-center gap-1 shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>載入</span>
          </button>
        </form>
      )}

      {syncError && (
        <div
          role="alert"
          className="rounded-xl bg-amber-950/85 border border-amber-400/55 px-3 py-2 text-[11px] font-bold text-amber-100"
        >
          ⚠️ {syncError}
        </div>
      )}

      {feedback && (
        <div
          role={feedback.ok ? 'status' : 'alert'}
          className={`rounded-xl px-3 py-2 border text-[11px] font-bold ${
            feedback.ok
              ? 'bg-emerald-950/85 border-emerald-400/55 text-emerald-100'
              : 'bg-crimson-900/85 border-rose-400/55 text-rose-100'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* Editor Form */}
      {draft && isCommand && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="rounded-2xl bg-black/45 border-2 border-gold-400/55 p-3.5 space-y-3 pv-pop-in"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="font-serif font-extrabold text-sm text-gold-200">
              {draft.isEditingExisting ? `✏️ 編輯檔案：${draft.fileId}` : '✨ 新增異空間機密檔案'}
            </div>
            <button
              type="button"
              aria-label="關閉編輯器"
              onClick={() => setDraft(null)}
              className="w-8 h-8 rounded-lg pv-btn-ghost flex items-center justify-center text-[#d5c3d1]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block text-[10.5px] font-bold text-gold-300">
                檔案代碼（fileId・小寫英數/底線/橫線）
              </label>
              <input
                type="text"
                required
                disabled={draft.isEditingExisting}
                value={draft.fileId}
                onChange={(e) =>
                  setDraft({ ...draft, fileId: normalizeWorkspaceFileId(e.target.value) })
                }
                placeholder="例如 id_002"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl pv-twist-well border border-gold-500/40 font-mono text-xs font-bold text-white disabled:opacity-60"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10.5px] font-bold text-gold-300">檔案標題（title）</label>
              <input
                type="text"
                required
                maxLength={120}
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="例如 村莊隱藏軼聞・檔案 002"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl pv-twist-well border border-gold-500/40 text-xs font-bold text-white"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[10.5px] font-bold text-gold-300">
              隱藏文本內容（content・支援多行換行分段）
            </label>
            <textarea
              required
              rows={7}
              maxLength={8000}
              value={draft.content}
              onChange={(e) => setDraft({ ...draft, content: e.target.value })}
              placeholder="輸入要顯示給玩家的機密長文，直接按 Enter 換行即可分段…"
              className="w-full px-3 py-2 rounded-xl pv-twist-well border border-gold-500/40 text-xs text-white leading-relaxed"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[10.5px] font-bold text-gold-300">
              額外提示（hint・選填）
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={draft.hint}
              onChange={(e) => setDraft({ ...draft, hint: e.target.value })}
              placeholder="選填：於內文下方以微光金邊提示框顯示…"
              className="w-full px-3 py-2 rounded-xl pv-twist-well border border-gold-500/40 text-xs text-white leading-relaxed"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={busyKey === 'save'}
              className="flex-1 min-h-[42px] px-4 py-2 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-55"
            >
              <Save className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{busyKey === 'save' ? '儲存中…' : '儲存檔案'}</span>
            </button>
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="min-h-[42px] px-4 py-2 rounded-xl pv-btn-ghost text-xs font-bold text-[#d5c3d1]"
            >
              取消
            </button>
          </div>
        </form>
      )}

      {/* Managed Files List */}
      <div className="space-y-2">
        {files.length === 0 ? (
          <div className="rounded-xl pv-twist-well p-4 text-center text-[#c9b4c4]">
            尚未建立異空間檔案。總控登入後會自動建立初始檔案 <span className="font-mono text-gold-200">id_001</span>（或點擊上方「新增機密檔案」）。
          </div>
        ) : (
          files.map((file) => (
            <div
              key={file.fileId}
              className="rounded-xl pv-twist-well border border-gold-400/35 p-3 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-gold-400/15 border border-gold-400/45 font-mono text-[10.5px] font-extrabold text-gold-200">
                      <FileText className="w-3 h-3 shrink-0" aria-hidden="true" />
                      {file.fileId}
                    </span>
                    <span className="font-serif font-extrabold text-sm text-gold-100 truncate">
                      {file.title}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#e0d2dc] whitespace-pre-line line-clamp-3 leading-relaxed">
                    {file.content}
                  </p>
                  {file.hint && (
                    <div className="text-[10.5px] text-gold-200/90 truncate">
                      ◈ 提示：{file.hint}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => void handleCopyCode(file.fileId)}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg pv-btn-ghost text-[10.5px] font-bold text-gold-200 inline-flex items-center gap-1"
                >
                  <Copy className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>複製代碼</span>
                </button>
                {isCommand && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        audioFX.playTick();
                        setDraft({
                          isEditingExisting: true,
                          fileId: file.fileId,
                          title: file.title,
                          content: file.content,
                          hint: file.hint ?? '',
                        });
                      }}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg pv-btn-ghost border border-gold-400/35 text-[10.5px] font-bold text-gold-200 inline-flex items-center gap-1"
                    >
                      <Pencil className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>編輯</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === `del:${file.fileId}`}
                      onClick={() => void handleDelete(file.fileId)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[10.5px] font-bold inline-flex items-center gap-1 ${
                        confirmDeleteId === file.fileId
                          ? 'bg-crimson-700 border-amber-300 text-white'
                          : 'pv-btn-ghost border-rose-500/40 text-rose-200'
                      }`}
                    >
                      <Trash2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>{confirmDeleteId === file.fileId ? '確認刪除' : '刪除'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
