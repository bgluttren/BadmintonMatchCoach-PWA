import React, { useMemo, useState } from 'react';
import { Activity, Eye } from 'lucide-react';
import { useI18n } from '../i18n';
import { MatchState, RallyRecord } from '../types/match';

interface RallyLengthCardProps {
  matchState: MatchState;
  sideALabel: string;
  sideBLabel: string;
  onPreviewRally?: (rally: RallyRecord) => void;
}

export const LONG_RALLY_MIN_SHOTS = 10;

interface BucketStats {
  key: 'short' | 'medium' | 'long';
  labelKey: string;
  rangeKey: string;
  wonA: number;
  wonB: number;
  total: number;
  pctA: number;
  pctB: number;
}

export const RallyLengthCard: React.FC<RallyLengthCardProps> = ({
  matchState,
  sideALabel,
  sideBLabel,
  onPreviewRally,
}) => {
  const { t } = useI18n();
  const [gameFilter, setGameFilter] = useState<'ALL' | number>('ALL');

  const availableGames = useMemo(
    () =>
      Array.from(
        new Set(
          matchState.rallies
            .filter(
              (r) =>
                r.outcome !== 'LET' &&
                r.winningSide !== null &&
                r.shots.length > 0
            )
            .map((r) => r.gameNumber)
        )
      ).sort((a, b) => a - b),
    [matchState.rallies]
  );

  const effectiveGameFilter =
    gameFilter === 'ALL' || availableGames.includes(gameFilter)
      ? gameFilter
      : 'ALL';

  const stats = useMemo(() => {
    const eligible = matchState.rallies.filter(
      (r) =>
        r.outcome !== 'LET' &&
        r.winningSide !== null &&
        r.shots.length > 0 &&
        (effectiveGameFilter === 'ALL' || r.gameNumber === effectiveGameFilter)
    );

    const makeBucket = (
      key: 'short' | 'medium' | 'long',
      labelKey: string,
      rangeKey: string,
      wonA: number,
      wonB: number
    ): BucketStats => {
      const total = wonA + wonB;
      return {
        key,
        labelKey,
        rangeKey,
        wonA,
        wonB,
        total,
        pctA: total > 0 ? Math.round((wonA / total) * 100) : 0,
        pctB: total > 0 ? Math.round((wonB / total) * 100) : 0,
      };
    };

    let shortA = 0;
    let shortB = 0;
    let medA = 0;
    let medB = 0;
    let longA = 0;
    let longB = 0;
    let longestRally: RallyRecord | null = null;

    for (const r of eligible) {
      const shotCount = r.shots.length;
      const isA = r.winningSide === 'A';
      if (shotCount >= LONG_RALLY_MIN_SHOTS) {
        if (isA) longA += 1;
        else longB += 1;
      } else if (shotCount >= 5) {
        if (isA) medA += 1;
        else medB += 1;
      } else {
        if (isA) shortA += 1;
        else shortB += 1;
      }

      if (!longestRally || shotCount > longestRally.shots.length) {
        longestRally = r;
      }
    }

    return {
      totalCount: eligible.length,
      buckets: [
        makeBucket(
          'short',
          'analyseModal.rallyLength.shortLabel',
          'analyseModal.rallyLength.shortRange',
          shortA,
          shortB
        ),
        makeBucket(
          'medium',
          'analyseModal.rallyLength.mediumLabel',
          'analyseModal.rallyLength.mediumRange',
          medA,
          medB
        ),
        makeBucket(
          'long',
          'analyseModal.rallyLength.longLabel',
          'analyseModal.rallyLength.longRange',
          longA,
          longB
        ),
      ],
      longestRally,
    };
  }, [matchState.rallies, effectiveGameFilter]);

  return (
    <div className="rounded-2xl border border-emerald-900/70 bg-[#0B241E] p-4 space-y-3">
      {/* Header + Set Filter */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="space-y-0.5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <Activity className="h-4 w-4 text-sky-400" />
            {t('analyseModal.rallyLength.title')}
          </h3>
          <p className="text-[11px] text-emerald-100/65">
            {t('analyseModal.rallyLength.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availableGames.length > 1 && (
            <div className="flex flex-wrap rounded-lg border border-emerald-900/70 bg-[#061814] p-0.5">
              <button
                type="button"
                onClick={() => setGameFilter('ALL')}
                className={`min-h-[28px] rounded-md px-2 text-xs font-semibold ${
                  effectiveGameFilter === 'ALL'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-emerald-100/70 hover:text-white'
                }`}
              >
                {t('analyseModal.rallyList.allGames')}
              </button>
              {availableGames.map((gNum) => (
                <button
                  key={gNum}
                  type="button"
                  onClick={() => setGameFilter(gNum)}
                  className={`min-h-[28px] rounded-md px-2 text-xs font-semibold tabular-nums ${
                    effectiveGameFilter === gNum
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-emerald-100/70 hover:text-white'
                  }`}
                >
                  {t('analyseModal.gameLabel', { game: gNum })}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 text-[11px] text-emerald-100/75">
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span className="truncate max-w-[100px]">{sideALabel}</span>
            </span>
            <span className="text-emerald-100/35">·</span>
            <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              <span className="truncate max-w-[100px]">{sideBLabel}</span>
            </span>
          </div>
        </div>
      </div>

      {stats.totalCount === 0 ? (
        <div className="rounded-xl border border-emerald-900/60 bg-[#061814] px-4 py-6 text-center text-xs text-emerald-100/60">
          {t('analyseModal.rallyLength.empty')}
        </div>
      ) : (
        <div className="space-y-2.5">
          {stats.buckets.map((b) => {
            const widthA = b.total > 0 ? (b.wonA / b.total) * 100 : 0;
            const widthB = b.total > 0 ? (b.wonB / b.total) * 100 : 0;
            const isLong = b.key === 'long';

            return (
              <div
                key={b.key}
                className={`rounded-xl border px-3 py-2.5 space-y-2 ${
                  isLong
                    ? 'border-sky-400/35 bg-sky-500/[0.06]'
                    : 'border-emerald-900/60 bg-[#061814]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs font-bold ${
                        isLong ? 'text-sky-200' : 'text-white'
                      }`}
                    >
                      {t(b.labelKey)}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                        isLong
                          ? 'bg-sky-400/20 text-sky-200'
                          : 'bg-emerald-950 text-emerald-200/80 border border-emerald-800/60'
                      }`}
                    >
                      {t(b.rangeKey)}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                    <span className="min-w-[4.5rem] text-right font-semibold text-emerald-300">
                      {b.wonA > 0 ? `${b.wonA} (${b.pctA}%)` : ''}
                    </span>
                    <span className="min-w-[4.5rem] text-right font-semibold text-amber-300">
                      {b.wonB > 0 ? `${b.wonB} (${b.pctB}%)` : ''}
                    </span>
                    <span className="min-w-[3.2rem] text-right text-[11px] text-emerald-100/60">
                      {b.total > 0
                        ? t('analyseModal.rallyLength.totalBadge', {
                            count: b.total,
                          })
                        : ''}
                    </span>
                  </div>
                </div>

                {/* Split Horizontal Bar (Side A left, Side B right) */}
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#0B241E]">
                  {b.total > 0 && (
                    <>
                      <div
                        style={{ width: `${widthA}%` }}
                        className="bg-emerald-400 transition-all"
                      />
                      <div
                        style={{ width: `${widthB}%` }}
                        className="bg-amber-400 transition-all"
                      />
                    </>
                  )}
                </div>
              </div>
            );
          })}

          {/* Longest Rally Highlight Row */}
          {stats.longestRally && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-900/60 bg-[#061814] px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-300/90">
                  {t('analyseModal.rallyLength.longestLabel')}
                </span>
                <span className="font-mono text-xs font-bold text-slate-100 tabular-nums">
                  {t('analyseModal.rallyLength.longestValue', {
                    shots: stats.longestRally.shots.length,
                    game: stats.longestRally.gameNumber,
                    scoreA: stats.longestRally.scoreAfter.A,
                    scoreB: stats.longestRally.scoreAfter.B,
                    winner:
                      stats.longestRally.winningSide === 'A'
                        ? sideALabel
                        : sideBLabel,
                  })}
                </span>
              </div>
              {onPreviewRally && (
                <button
                  type="button"
                  onClick={() => onPreviewRally(stats.longestRally!)}
                  className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                >
                  <Eye className="h-3.5 w-3.5" />
                  {t('analyseModal.rallyPreview.buttonLabel')}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
