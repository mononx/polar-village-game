import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Cloud, FileText, Home, Search, Settings, Terminal } from 'lucide-react';
import { audioFX } from '../lib/audio';
import { isLiveSyncConfigured } from '../lib/firebaseConfig';
import type { LiveConnectionStatus } from '../lib/liveSync';
import {
  INITIAL_WORKSPACE_FILE_ID,
  WORKSPACE_NOT_FOUND_MSG,
  fetchSecretWorkspaceFileInCloud,
  normalizeWorkspaceFileId,
  type SecretWorkspaceFile,
} from '../lib/secretWorkspaces';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';

export interface WorkspacePageProps {
  initialFileId?: string;
  isGmMode: boolean;
  twistUnlocked: boolean;
  liveStatus?: LiveConnectionStatus;
  liveSyncError?: string;
  onReturnHome: () => void;
  onNavigate?: (hash: string) => void;
}

export const WorkspacePage: React.FC<WorkspacePageProps> = ({
  initialFileId = '',
  isGmMode,
  twistUnlocked,
  liveStatus = 'unconfigured',
  liveSyncError = '',
  onReturnHome,
  onNavigate,
}) => {
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);
  const [codeInput, setCodeInput] = useState<string>(() =>
    initialFileId ? normalizeWorkspaceFileId(initialFileId) : '',
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [activeFile, setActiveFile] = useState<SecretWorkspaceFile | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [errorIsSystem, setErrorIsSystem] = useState<boolean>(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lookupSeqRef = useRef<number>(0);

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';

  const runLookup = useCallback(async (rawCode: string) => {
    const seq = ++lookupSeqRef.current;
    const normalized = normalizeWorkspaceFileId(rawCode);
    setCodeInput(normalized);
    setErrorMsg('');
    setErrorIsSystem(false);
    setActiveFile(null);

    if (!normalized) {
      setErrorMsg(WORKSPACE_NOT_FOUND_MSG);
      inputRef.current?.focus();
      return;
    }

    setLoading(true);
    try {
      const res = await fetchSecretWorkspaceFileInCloud(normalized);
      if (seq !== lookupSeqRef.current) return;
      if (!res.ok) {
        audioFX.playError();
        setActiveFile(null);
        setErrorMsg(res.error);
        setErrorIsSystem(res.reason === 'permission_denied' || res.reason === 'network');
        return;
      }
      audioFX.playVictory();
      setErrorMsg('');
      setErrorIsSystem(false);
      setActiveFile(res.file);
    } finally {
      if (seq === lookupSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const normalized = initialFileId ? normalizeWorkspaceFileId(initialFileId) : '';
    if (normalized) {
      void runLookup(normalized);
    }
  }, [initialFileId, runLookup]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    audioFX.unlock();
    audioFX.playTick();
    void runLookup(codeInput);
  };

  return (
    <div className="max-w-lg mx-auto px-3.5 pt-5 pb-10 space-y-4">
      {/* Terminal Header */}
      <header className={`rounded-2xl ${cardClass} pv-hero-plaque p-4 text-center space-y-2.5`}>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/40 border border-gold-400/40 font-mono text-[10px] font-bold tracking-[0.16em] text-gold-300">
            <Terminal className="w-3 h-3" aria-hidden="true" />
            <span>ARCHIVE // LINK</span>
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10.5px] font-bold shrink-0 ${
              !syncConfigured
                ? `${wellClass} border-white/15 text-[#b8d1c6]`
                : liveStatus === 'connected'
                ? 'bg-emerald-950/80 border-emerald-400/55 text-emerald-200'
                : 'bg-amber-950/80 border-amber-400/55 text-amber-200'
            }`}
          >
            <Cloud className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>
              {!syncConfigured
                ? '本機模式'
                : liveStatus === 'connected'
                ? '雲端連線'
                : liveStatus === 'offline'
                ? '已離線'
                : '連線中'}
            </span>
          </span>
        </div>

        <h1 className="font-serif text-xl sm:text-2xl font-extrabold text-gold-200 tracking-wide">
          ◈ 異空間終端 // WORKSPACE
        </h1>
        <ChristmasGarlandDivider twistUnlocked={twistUnlocked} />
        <p className="text-[11px] text-[#b4cec2] leading-relaxed">
          輸入精確檔案代碼以解封封存之紀錄。未授權檢索將立即斷開訊號。
        </p>
      </header>

      {liveSyncError && (
        <div
          role="alert"
          className="rounded-xl bg-amber-950/85 border border-amber-400/55 px-3 py-2 text-xs font-bold text-amber-100 text-center"
        >
          ⚠️ {liveSyncError}
        </div>
      )}

      {/* Search Card */}
      <section className={`rounded-2xl ${cardClass} p-4 space-y-3`}>
        <form onSubmit={handleSubmit} className="space-y-3">
          <label
            htmlFor="workspace-file-id-input"
            className="block font-serif text-sm font-extrabold text-gold-200"
          >
            檔案代碼檢索框
          </label>
          <div className="flex items-stretch gap-2">
            <input
              ref={inputRef}
              id="workspace-file-id-input"
              type="text"
              value={codeInput}
              onChange={(e) => {
                setCodeInput(normalizeWorkspaceFileId(e.target.value));
                if (errorMsg) {
                  setErrorMsg('');
                  setErrorIsSystem(false);
                }
              }}
              placeholder="輸入機密檔案代碼…"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className={`flex-1 min-w-0 min-h-[48px] px-3.5 py-2.5 rounded-xl ${wellClass} border border-gold-500/40 font-mono text-sm font-bold text-white placeholder:font-sans placeholder:font-normal placeholder:text-[#7f9c90] focus:outline-none focus:border-gold-300`}
            />
            <button
              type="submit"
              disabled={loading}
              className="min-h-[48px] px-4 py-2.5 rounded-xl pv-btn-brass text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-55"
            >
              <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{loading ? '檢索中…' : '讀取檔案'}</span>
            </button>
          </div>
        </form>

        {/* GM-only quick test controls (never rendered for players) */}
        {isGmMode && (
          <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                void runLookup(INITIAL_WORKSPACE_FILE_ID);
              }}
              className={`min-h-[36px] px-3 py-1 rounded-lg border font-mono font-extrabold ${wellClass} border-gold-400/45 text-gold-200 hover:text-white`}
            >
              🧪 測試讀取 {INITIAL_WORKSPACE_FILE_ID}
            </button>
            {onNavigate && (
              <button
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  onNavigate('#/gm?tab=ops&sub=workspace');
                }}
                className="min-h-[36px] px-3 py-1 rounded-lg pv-btn-ghost font-extrabold text-gold-200 inline-flex items-center gap-1"
              >
                <Settings className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>前往 GM 異空間管理</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* Not Found / Error Banner */}
      {errorMsg && (
        <div
          role="alert"
          className={`rounded-2xl border px-4 py-3.5 text-center text-xs font-extrabold tracking-wide pv-pop-in ${
            errorIsSystem
              ? 'bg-amber-950/85 border-amber-400/60 text-amber-100'
              : 'bg-crimson-900/80 border-rose-400/55 text-rose-100'
          }`}
        >
          {errorMsg}
        </div>
      )}

      {/* Found Secret Workspace Document */}
      {activeFile && (
        <article
          aria-label="機密檔案內容"
          className={`rounded-2xl ${cardClass} border-2 border-gold-300/60 shadow-[0_0_24px_rgba(245,208,110,0.16)] p-4 sm:p-5 space-y-3.5 pv-pop-in`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-gold-400/15 border border-gold-400/45 font-mono text-[11px] font-extrabold text-gold-200">
              <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{activeFile.fileId}</span>
            </span>
            <span className="text-[11px] font-mono font-bold text-emerald-300">
              ◈ 檔案解封
            </span>
          </div>

          <h2 className="font-serif text-xl font-extrabold text-gold-200 leading-snug">
            {activeFile.title}
          </h2>

          <div
            className={`rounded-xl ${wellClass} border border-gold-500/30 p-4 text-sm text-[#f4f7f5] leading-relaxed whitespace-pre-line break-words select-text`}
          >
            {activeFile.content}
          </div>

          {activeFile.hint && (
            <div className="rounded-xl bg-gradient-to-br from-gold-400/15 via-black/45 to-amber-500/10 border border-gold-300/45 px-3.5 py-3 space-y-1">
              <div className="text-[11px] font-extrabold text-gold-300 tracking-wide">
                ◈ 額外提示
              </div>
              <p className="text-xs text-gold-100/95 leading-relaxed whitespace-pre-line break-words select-text">
                {activeFile.hint}
              </p>
            </div>
          )}
        </article>
      )}

      {/* Return to Main Village */}
      <button
        type="button"
        onClick={() => {
          audioFX.playTick();
          onReturnHome();
        }}
        className="w-full min-h-[48px] px-4 py-3 rounded-xl pv-btn-ghost border border-gold-500/35 text-xs font-extrabold text-gold-200 flex items-center justify-center gap-1.5"
      >
        <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>返回村莊主介面</span>
      </button>
    </div>
  );
};
