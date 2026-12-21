import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  FileUp,
  FolderCog,
  FolderOpen,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Trophy,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { MatchState } from '../types/match';
import { getMatchCategoryDisplay } from '../utils/bwfEngine';
import {
  DirectoryMatchFileEntry,
  getSavedCustomDirectoryHandle,
  listMatchFilesInDirectory,
  loadSavedImportPathConfig,
  pickCustomDirectoryFromDevice,
  pickMatchFileFromDevice,
  resetImportPathToDownloads,
  SavedImportPathConfig,
  saveImportPathConfig,
  supportsDirectoryPicker,
  supportsOpenFilePicker,
  WellKnownImportFolder,
} from '../utils/filePicker';
import { MatchImportError } from '../utils/matchCrypto';
import { importMatchFromFile } from '../utils/storage';

interface LoadSavedMatchModalProps {
  isOpen: boolean;
  existingActiveMatch: MatchState | null;
  onClose: () => void;
  onImportMatchToArchive: (match: MatchState) => void;
  onAnalyseMatch: (match: MatchState) => void;
  onLoadAsActiveMatch: (match: MatchState) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export const LoadSavedMatchModal: React.FC<LoadSavedMatchModalProps> = ({
  isOpen,
  existingActiveMatch,
  onClose,
  onImportMatchToArchive,
  onAnalyseMatch,
  onLoadAsActiveMatch,
}) => {
  const { t } = useI18n();
  const [pathConfig, setPathConfig] = useState<SavedImportPathConfig>(() =>
    loadSavedImportPathConfig()
  );
  const [customDirHandle, setCustomDirHandle] =
    useState<FileSystemDirectoryHandle | null>(null);
  const [dirFiles, setDirFiles] = useState<DirectoryMatchFileEntry[]>([]);
  const [dirPermissionNeeded, setDirPermissionNeeded] = useState(false);
  const [isPathPanelOpen, setIsPathPanelOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadedInfo, setLoadedInfo] = useState<{
    match: MatchState;
    fileName: string;
    fileSize: number;
  } | null>(null);
  const [confirmReplaceActive, setConfirmReplaceActive] = useState(false);

  const hasOpenPicker = supportsOpenFilePicker();
  const hasDirPicker = supportsDirectoryPicker();

  const refreshDirectoryListing = useCallback(
    async (
      handle: FileSystemDirectoryHandle | null,
      requestPermission: boolean
    ) => {
      if (!handle) {
        setDirFiles([]);
        setDirPermissionNeeded(false);
        return;
      }
      const res = await listMatchFilesInDirectory(handle, requestPermission);
      setDirFiles(res.files);
      setDirPermissionNeeded(res.permissionDenied);
    },
    []
  );

  useEffect(() => {
    if (!isOpen) {
      setErrorMsg(null);
      setConfirmReplaceActive(false);
      return;
    }
    const savedCfg = loadSavedImportPathConfig();
    setPathConfig(savedCfg);
    void getSavedCustomDirectoryHandle().then((handle) => {
      setCustomDirHandle(handle);
      if (savedCfg.mode === 'custom' && handle) {
        void refreshDirectoryListing(handle, false);
      } else {
        setDirFiles([]);
        setDirPermissionNeeded(false);
      }
    });
  }, [isOpen, refreshDirectoryListing]);

  if (!isOpen) return null;

  const getActivePathLabel = (): string => {
    if (pathConfig.mode === 'custom') {
      return (
        customDirHandle?.name ||
        pathConfig.customLabel ||
        t('loadMatchModal.pathCustomFallback')
      );
    }
    return t(`loadMatchModal.folders.${pathConfig.mode}`);
  };

  const processSelectedFile = async (file: File) => {
    setIsLoading(true);
    setErrorMsg(null);
    setConfirmReplaceActive(false);
    try {
      const match = await importMatchFromFile(file);
      onImportMatchToArchive(match);
      setLoadedInfo({
        match,
        fileName: file.name,
        fileSize: file.size,
      });
    } catch (err) {
      setLoadedInfo(null);
      if (err instanceof MatchImportError) {
        setErrorMsg(t(`loadMatchModal.errors.${err.code}`));
      } else {
        setErrorMsg(t('loadMatchModal.errors.invalid_format'));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handlePickFromDefaultOrActivePath = async (
    forceNativeInput: boolean = false
  ) => {
    setErrorMsg(null);
    const startIn: WellKnownImportFolder =
      pathConfig.mode === 'custom' ? 'downloads' : pathConfig.mode;
    const { file, cancelled } = await pickMatchFileFromDevice({
      startIn,
      directoryHandle:
        pathConfig.mode === 'custom' ? customDirHandle : undefined,
      forceNativeInput,
    });
    if (cancelled || !file) return;
    await processSelectedFile(file);
  };

  const handleSelectWellKnownFolder = async (folder: WellKnownImportFolder) => {
    const next: SavedImportPathConfig = { mode: folder };
    saveImportPathConfig(next);
    setPathConfig(next);
    setDirFiles([]);
    setDirPermissionNeeded(false);
  };

  const handlePickCustomDirectory = async () => {
    setErrorMsg(null);
    const startIn: WellKnownImportFolder =
      pathConfig.mode === 'custom' ? 'downloads' : pathConfig.mode;
    const { handle, cancelled } = await pickCustomDirectoryFromDevice(startIn);
    if (cancelled || !handle) return;
    setCustomDirHandle(handle);
    setPathConfig({ mode: 'custom', customLabel: handle.name });
    await refreshDirectoryListing(handle, true);
  };

  const handleResetToDownloads = async () => {
    await resetImportPathToDownloads();
    setCustomDirHandle(null);
    setPathConfig({ mode: 'downloads' });
    setDirFiles([]);
    setDirPermissionNeeded(false);
  };

  const handleLoadDirectoryEntry = async (entry: DirectoryMatchFileEntry) => {
    try {
      const file = await entry.handle.getFile();
      await processSelectedFile(file);
    } catch {
      setErrorMsg(t('loadMatchModal.errors.invalid_format'));
    }
  };

  const handleResumeImported = () => {
    if (!loadedInfo) return;
    const hasDifferentActive =
      !!existingActiveMatch &&
      !existingActiveMatch.matchWinner &&
      existingActiveMatch.config.id !== loadedInfo.match.config.id;
    if (hasDifferentActive && !confirmReplaceActive) {
      setConfirmReplaceActive(true);
      return;
    }
    onLoadAsActiveMatch(loadedInfo.match);
    onClose();
  };

  const loadedMatch = loadedInfo?.match ?? null;
  const sideAPlayers = loadedMatch
    ? loadedMatch.config.players
        .filter((p) => p.side === 'A')
        .map((p) => p.name)
        .join(' / ')
    : '';
  const sideBPlayers = loadedMatch
    ? loadedMatch.config.players
        .filter((p) => p.side === 'B')
        .map((p) => p.name)
        .join(' / ')
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-emerald-800/80 bg-[#0B241E] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-emerald-900/70 px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
              <FolderOpen className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate font-display text-2xl font-bold text-white">
                {t('loadMatchModal.title')}
              </h2>
              <p className="truncate text-xs text-emerald-100/70">
                {t('loadMatchModal.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl bg-emerald-950 text-emerald-200 hover:bg-emerald-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Active Folder / Path Row */}
          <div className="rounded-2xl border border-emerald-900/70 bg-[#061814] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300/80">
                  {t('loadMatchModal.currentPathLabel')}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-sm font-bold text-white">
                  <FolderOpen className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span className="truncate">{getActivePathLabel()}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPathPanelOpen((v) => !v)}
                aria-expanded={isPathPanelOpen}
                className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-700/70 bg-[#0B241E] px-3 py-1.5 text-xs font-semibold text-emerald-200 transition-colors hover:border-emerald-500/70 hover:text-white"
              >
                <FolderCog className="h-3.5 w-3.5 text-amber-300" />
                {t('loadMatchModal.changePathBtn')}
              </button>
            </div>

            {/* Primary File Picker CTA */}
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void handlePickFromDefaultOrActivePath(false)}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 shadow-md transition-colors hover:bg-emerald-400 active:scale-[0.99] disabled:opacity-50"
            >
              <FileUp className="h-4 w-4" />
              {isLoading
                ? t('loadMatchModal.loadingFile')
                : t('loadMatchModal.pickFileCta')}
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-emerald-200/70">
              <Lock className="h-3 w-3 shrink-0 text-emerald-400" />
              <span>{t('loadMatchModal.encryptedHint')}</span>
            </div>
          </div>

          {/* Change Path / Folder Section */}
          {isPathPanelOpen && (
            <div className="rounded-2xl border border-amber-500/35 bg-[#061814] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-amber-200">
                  {t('loadMatchModal.changePathTitle')}
                </div>
                {pathConfig.mode !== 'downloads' && (
                  <button
                    type="button"
                    onClick={() => void handleResetToDownloads()}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-800/70 px-2 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-950"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {t('loadMatchModal.resetToDownloads')}
                  </button>
                )}
              </div>

              {hasOpenPicker && (
                <div>
                  <div className="mb-1.5 text-[11px] font-medium text-emerald-100/75">
                    {t('loadMatchModal.quickFolderPresets')}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['downloads', 'documents', 'desktop'] as WellKnownImportFolder[]).map(
                      (folder) => {
                        const active = pathConfig.mode === folder;
                        return (
                          <button
                            key={folder}
                            type="button"
                            onClick={() => void handleSelectWellKnownFolder(folder)}
                            className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl border px-2 text-xs font-semibold transition-colors ${
                              active
                                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                : 'border-emerald-800/70 bg-[#0B241E] text-emerald-100/75 hover:border-emerald-600'
                            }`}
                          >
                            {active && <Check className="h-3 w-3 shrink-0" />}
                            <span className="truncate">
                              {t(`loadMatchModal.folders.${folder}`)}
                            </span>
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {hasDirPicker && (
                  <button
                    type="button"
                    onClick={() => void handlePickCustomDirectory()}
                    className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-amber-400/15 px-3 py-2 text-xs font-bold text-amber-100 hover:bg-amber-400/25"
                  >
                    <FolderOpen className="h-4 w-4 text-amber-300" />
                    {t('loadMatchModal.pickCustomFolderBtn')}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handlePickFromDefaultOrActivePath(true)}
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-700/70 bg-[#0B241E] px-3 py-2 text-xs font-semibold text-emerald-100 hover:border-emerald-500/70 hover:text-white"
                >
                  <FileUp className="h-4 w-4 text-emerald-300" />
                  {t('loadMatchModal.browseAnyFolderMobileBtn')}
                </button>
              </div>

              {/* Files found in chosen custom directory */}
              {pathConfig.mode === 'custom' && customDirHandle && (
                <div className="space-y-2 border-t border-emerald-900/60 pt-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-emerald-200/85">
                      {t('loadMatchModal.filesInFolderTitle', {
                        folder: customDirHandle.name,
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void refreshDirectoryListing(customDirHandle, true)
                      }
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-950"
                    >
                      <RefreshCw className="h-3 w-3" />
                      {t('loadMatchModal.refreshFolder')}
                    </button>
                  </div>

                  {dirPermissionNeeded ? (
                    <button
                      type="button"
                      onClick={() =>
                        void refreshDirectoryListing(customDirHandle, true)
                      }
                      className="w-full rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
                    >
                      {t('loadMatchModal.grantFolderPermission')}
                    </button>
                  ) : dirFiles.length === 0 ? (
                    <p className="text-xs text-emerald-100/60">
                      {t('loadMatchModal.noFilesInFolder')}
                    </p>
                  ) : (
                    <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                      {dirFiles.map((entry) => (
                        <button
                          key={entry.name}
                          type="button"
                          onClick={() => void handleLoadDirectoryEntry(entry)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border border-emerald-800/70 bg-[#0B241E] px-3 py-2 text-left text-xs hover:border-emerald-400"
                        >
                          <span className="min-w-0 truncate font-semibold text-white">
                            {entry.name}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-emerald-300/85">
                            {formatBytes(entry.size)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <p className="text-[11px] leading-relaxed text-emerald-100/65">
                {t('loadMatchModal.mobilePathGuide')}
              </p>
            </div>
          )}

          {/* Error Banner */}
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-2xl border border-rose-500/45 bg-rose-500/15 px-3.5 py-3 text-xs font-semibold text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Loaded Match Preview & Actions */}
          {loadedMatch && loadedInfo && (
            <div className="rounded-2xl border border-emerald-500/50 bg-[#061814] p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
                    <Check className="h-3.5 w-3.5" />
                    <span>{t('loadMatchModal.loadedSuccessBadge')}</span>
                    <span className="text-emerald-100/50">·</span>
                    <span className="font-mono text-emerald-200/80">
                      {formatBytes(loadedInfo.fileSize)}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-base font-bold text-white">
                    {loadedMatch.config.matchName}
                  </div>
                  {(loadedMatch.config.tournamentName ||
                    loadedMatch.config.courtName) && (
                    <div className="truncate text-xs text-emerald-200/75">
                      {[
                        loadedMatch.config.tournamentName,
                        loadedMatch.config.courtName,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
                </div>
                {loadedMatch.matchWinner && (
                  <Trophy className="h-5 w-5 shrink-0 text-amber-400" />
                )}
              </div>

              <div className="rounded-xl border border-emerald-900/70 bg-[#0B241E] p-3 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-emerald-300">
                    {getMatchCategoryDisplay(loadedMatch.config)}
                  </span>
                  <span className="font-mono font-semibold text-white tabular-nums">
                    {loadedMatch.gamesWonA}–{loadedMatch.gamesWonB}{' '}
                    {t('common.sets')} · {loadedMatch.rallies.length}{' '}
                    {t('common.rallies')}
                  </span>
                </div>
                <div className="text-emerald-100/85">
                  <span className="font-semibold text-emerald-300">
                    {sideAPlayers}
                  </span>{' '}
                  <span className="text-emerald-100/50">vs</span>{' '}
                  <span className="font-semibold text-amber-300">
                    {sideBPlayers}
                  </span>
                </div>
                {loadedMatch.completedGames.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1 font-mono text-[11px] tabular-nums text-emerald-100/80">
                    {loadedMatch.completedGames.map((g) => (
                      <span
                        key={g.gameNumber}
                        className="rounded bg-[#061814] px-2 py-0.5 border border-emerald-900/60"
                      >
                        G{g.gameNumber}: {g.scoreA}–{g.scoreB}
                      </span>
                    ))}
                  </div>
                )}
                {loadedMatch.termination && (
                  <div className="pt-1 text-[11px] font-semibold text-rose-200">
                    {t(
                      `completeModal.terminationReasons.${loadedMatch.termination.reason}`,
                      { player: loadedMatch.termination.playerName }
                    )}
                  </div>
                )}
              </div>

              {confirmReplaceActive && (
                <div className="rounded-xl border border-amber-500/45 bg-amber-500/15 p-3 text-xs text-amber-100 space-y-2">
                  <p>{t('loadMatchModal.replaceActiveWarning')}</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmReplaceActive(false)}
                      className="min-h-[36px] flex-1 rounded-lg border border-amber-400/40 px-3 text-xs font-semibold text-amber-100 hover:bg-amber-500/20"
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="button"
                      onClick={handleResumeImported}
                      className="min-h-[36px] flex-1 rounded-lg bg-amber-400 px-3 text-xs font-bold text-slate-950 hover:bg-amber-300"
                    >
                      {t('loadMatchModal.confirmReplaceActive')}
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    onAnalyseMatch(loadedMatch);
                    onClose();
                  }}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  <BarChart3 className="h-4 w-4" />
                  {t('loadMatchModal.analyseLoadedBtn')}
                </button>
                {!loadedMatch.matchWinner && (
                  <button
                    type="button"
                    onClick={handleResumeImported}
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-4 text-xs font-bold text-emerald-100 hover:bg-emerald-500/25"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {t('loadMatchModal.resumeLoadedBtn')}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-emerald-900/70 bg-[#091E19] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] w-full rounded-xl border border-emerald-800/70 text-xs font-semibold text-emerald-200 hover:bg-emerald-950"
          >
            {t('common.close')}
          </button>
        </div>
      </div>
    </div>
  );
};
