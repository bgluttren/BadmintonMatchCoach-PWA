import React, { useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, Copy, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { MATCH_SAVED_EVENT } from '../utils/storage';

export const SaveMatchToast: React.FC = () => {
  const { t } = useI18n();
  const [savedFilename, setSavedFilename] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const clearAutoHide = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const handleSaved = (event: Event) => {
      const customEvent = event as CustomEvent<{ filename?: string }>;
      const filename = customEvent.detail?.filename;
      if (!filename) return;
      clearAutoHide();
      setCopied(false);
      setSavedFilename(filename);
      timerRef.current = window.setTimeout(() => {
        setSavedFilename(null);
        timerRef.current = null;
      }, 9000);
    };

    window.addEventListener(MATCH_SAVED_EVENT, handleSaved);
    return () => {
      window.removeEventListener(MATCH_SAVED_EVENT, handleSaved);
      clearAutoHide();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (!savedFilename) return null;

  const handleClose = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setSavedFilename(null);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(savedFilename);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable (e.g. non-secure context or denied permission)
    }
  };

  return (
    <div
      className="fixed inset-x-0 top-4 z-[80] flex justify-center px-4 pointer-events-none"
      style={{ paddingTop: 'env(safe-area-inset-top)' }}
      role="status"
      aria-live="polite"
    >
      <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-emerald-400/50 bg-[#0B241E]/95 p-3.5 shadow-2xl backdrop-blur-md">
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-white">
                {t('common.matchSavedTitle')}
              </span>
              <button
                type="button"
                onClick={handleClose}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-emerald-200/80 transition-colors hover:bg-emerald-950 hover:text-white"
                aria-label={t('common.close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-emerald-800/70 bg-[#061814] px-2.5 py-2">
              <span className="min-w-0 flex-1 break-all font-mono text-[11px] font-medium leading-snug text-emerald-200 select-text">
                {savedFilename}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-emerald-700/70 bg-[#0B241E] px-2.5 text-[11px] font-semibold text-emerald-100 transition-colors hover:border-emerald-400 hover:text-white"
                aria-label={t('common.copyFilename')}
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{t('common.filenameCopied')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{t('common.copyFilename')}</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-emerald-100/70">
              {t('common.matchSavedHint')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
