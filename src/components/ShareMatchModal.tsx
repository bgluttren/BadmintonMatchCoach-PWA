import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Link2,
  Share2,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { MatchState } from '../types/match';
import { getMatchCategoryDisplay } from '../utils/bwfEngine';
import {
  createMatchShareUrl,
  LONG_SHARE_URL_THRESHOLD,
  SHARE_MATCH_EVENT,
} from '../utils/shareMatch';
import { exportMatchAsJSON } from '../utils/storage';

export const ShareMatchModal: React.FC = () => {
  const { t } = useI18n();
  const [targetMatch, setTargetMatch] = useState<MatchState | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const handleOpenShare = (event: Event) => {
      const custom = event as CustomEvent<{ matchState?: MatchState }>;
      if (!custom.detail?.matchState) return;
      setCopied(false);
      setTargetMatch(custom.detail.matchState);
    };
    window.addEventListener(SHARE_MATCH_EVENT, handleOpenShare);
    return () => {
      window.removeEventListener(SHARE_MATCH_EVENT, handleOpenShare);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!targetMatch) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setTargetMatch(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [targetMatch]);

  const shareUrl = useMemo(() => {
    if (!targetMatch) return '';
    return createMatchShareUrl(targetMatch);
  }, [targetMatch]);

  if (!targetMatch) return null;

  const isLongUrl = shareUrl.length > LONG_SHARE_URL_THRESHOLD;
  const approxKb = Math.max(0.1, Math.round((shareUrl.length / 1024) * 10) / 10);
  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleClose = () => {
    setTargetMatch(null);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard API unavailable — leave textarea selectable
    }
  };

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: targetMatch.config.matchName,
        text: t('shareModal.shareText', {
          match: targetMatch.config.matchName,
        }),
        url: shareUrl,
      });
    } catch {
      // User cancelled share sheet or unsupported payload
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) handleClose();
      }}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onPointerCancel={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-emerald-800/80 bg-[#0B241E] shadow-2xl">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 border-b border-emerald-900/70 px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
              <Share2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="share-modal-title"
                className="font-display text-2xl font-bold leading-tight text-white truncate"
              >
                {t('shareModal.title')}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl bg-emerald-950 text-emerald-200 transition-colors hover:bg-emerald-900"
            aria-label={t('common.close')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="setup-scroll-surface min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <p className="text-xs leading-relaxed text-emerald-100/75 sm:text-sm">
            {t('shareModal.subtitle')}
          </p>

          {/* Match Summary */}
          <div className="rounded-2xl border border-emerald-900/70 bg-[#061814] px-4 py-3">
            <div className="font-bold text-white truncate">
              {targetMatch.config.matchName}
            </div>
            <div className="mt-0.5 text-xs text-emerald-100/70 tabular-nums">
              <span className="font-mono font-semibold text-emerald-300">
                {getMatchCategoryDisplay(targetMatch.config)}
              </span>{' '}
              · {targetMatch.gamesWonA}–{targetMatch.gamesWonB}{' '}
              {t('common.sets')} · {targetMatch.rallies.length}{' '}
              {t('common.rallies')}
            </div>
          </div>

          {/* Link Field */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-emerald-200">
                <Link2 className="h-3.5 w-3.5 text-emerald-400" />
                {t('shareModal.linkLabel')}
              </label>
              <span className="font-mono text-[11px] text-emerald-100/60 tabular-nums">
                {t('shareModal.sizeInfo', {
                  chars: shareUrl.length,
                  kb: approxKb,
                })}
              </span>
            </div>
            <textarea
              readOnly
              value={shareUrl}
              rows={3}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full resize-none break-all rounded-xl border border-emerald-800/70 bg-[#061814] px-3 py-2 font-mono text-[11px] leading-relaxed text-emerald-100/90 focus:border-emerald-400 focus:outline-none select-text"
            />
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 stroke-[3]" />
                  {t('shareModal.copiedBtn')}
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  {t('shareModal.copyLinkBtn')}
                </>
              )}
            </button>
            {canNativeShare && (
              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-emerald-500/45 bg-[#061814] px-4 text-sm font-semibold text-emerald-100 transition-colors hover:border-emerald-400 hover:bg-emerald-950"
              >
                <Share2 className="h-4 w-4 text-emerald-400" />
                {t('shareModal.nativeShareBtn')}
              </button>
            )}
          </div>

          {/* Long URL Warning + File Fallback */}
          {isLongUrl && (
            <div className="space-y-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5">
              <div className="flex items-start gap-2 text-xs leading-relaxed text-amber-100">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <span>{t('shareModal.longLinkWarning')}</span>
              </div>
              <button
                type="button"
                onClick={() => exportMatchAsJSON(targetMatch)}
                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-amber-400/50 bg-[#061814] px-3 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-950/40"
              >
                <Download className="h-3.5 w-3.5" />
                {t('shareModal.saveFileFallbackBtn')}
              </button>
            </div>
          )}

          <p className="rounded-xl border border-emerald-800/60 bg-emerald-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-200/85">
            {t('shareModal.privacyNote')}
          </p>
        </div>
      </div>
    </div>
  );
};
