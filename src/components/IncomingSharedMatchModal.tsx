import React from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Play,
  Trophy,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { MatchState } from '../types/match';
import { getMatchCategoryDisplay } from '../utils/bwfEngine';

export type IncomingSharedState =
  | { kind: 'ok'; matchState: MatchState }
  | { kind: 'error' }
  | null;

interface IncomingSharedMatchModalProps {
  incoming: IncomingSharedState;
  hasActiveUnfinishedMatch: boolean;
  onClose: () => void;
  onAnalyse: (match: MatchState) => void;
  onResumeOnCourt: (match: MatchState) => void;
}

export const IncomingSharedMatchModal: React.FC<
  IncomingSharedMatchModalProps
> = ({
  incoming,
  hasActiveUnfinishedMatch,
  onClose,
  onAnalyse,
  onResumeOnCourt,
}) => {
  const { t } = useI18n();
  if (!incoming) return null;

  if (incoming.kind === 'error') {
    return (
      <div
        className="fixed inset-0 z-[78] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
      >
        <div className="w-full max-w-md rounded-3xl border border-rose-500/45 bg-[#0B241E] p-6 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-rose-500/40 bg-rose-500/15 text-rose-300">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl bg-emerald-950 text-emerald-200 hover:bg-emerald-900"
              aria-label={t('common.close')}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <h2 className="mt-4 font-display text-2xl font-bold text-white">
            {t('shareModal.errorTitle')}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-emerald-100/80">
            {t('shareModal.errorBody')}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="mt-5 min-h-[44px] w-full rounded-xl bg-emerald-500 text-sm font-bold text-slate-950 hover:bg-emerald-400"
          >
            {t('common.close')}
          </button>
        </div>
      </div>
    );
  }

  const { matchState } = incoming;
  const isFinished = Boolean(matchState.matchWinner);

  return (
    <div
      className="fixed inset-0 z-[78] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-3xl border border-emerald-500/45 bg-[#0B241E] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            {t('shareModal.incomingBadge')}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl bg-emerald-950 text-emerald-200 hover:bg-emerald-900"
            aria-label={t('common.close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h2 className="mt-3 font-display text-2xl font-bold text-white">
          {t('shareModal.incomingTitle')}
        </h2>

        <div className="mt-3 rounded-2xl border border-emerald-900/70 bg-[#061814] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-white truncate">
              {matchState.config.matchName}
            </span>
            {isFinished && <Trophy className="h-4 w-4 shrink-0 text-amber-400" />}
          </div>
          {(matchState.config.tournamentName || matchState.config.courtName) && (
            <div className="mt-0.5 truncate text-xs text-emerald-200/75">
              {[matchState.config.tournamentName, matchState.config.courtName]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
          <div className="mt-1.5 text-xs text-emerald-100/75 tabular-nums">
            <span className="font-mono font-semibold text-emerald-300">
              {getMatchCategoryDisplay(matchState.config)}
            </span>{' '}
            · {matchState.gamesWonA}–{matchState.gamesWonB} {t('common.sets')}{' '}
            · {matchState.rallies.length} {t('common.rallies')}
          </div>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-emerald-100/75">
          {isFinished
            ? t('shareModal.incomingFinishedNote')
            : t('shareModal.incomingUnfinishedNote')}
        </p>

        {!isFinished && hasActiveUnfinishedMatch && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/45 bg-amber-500/15 px-3 py-2 text-xs text-amber-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <span>{t('shareModal.replaceActiveWarning')}</span>
          </div>
        )}

        <div className="mt-5 space-y-2.5">
          <button
            type="button"
            onClick={() => onAnalyse(matchState)}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-slate-950 hover:bg-emerald-400"
          >
            <BarChart3 className="h-4 w-4" />
            {t('shareModal.analyseBtn')}
          </button>

          {!isFinished && (
            <button
              type="button"
              onClick={() => onResumeOnCourt(matchState)}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-600/70 bg-[#061814] text-sm font-semibold text-emerald-100 hover:bg-emerald-950"
            >
              <Play className="h-4 w-4 text-emerald-400" />
              {hasActiveUnfinishedMatch
                ? t('shareModal.confirmReplaceBtn')
                : t('shareModal.resumeBtn')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
