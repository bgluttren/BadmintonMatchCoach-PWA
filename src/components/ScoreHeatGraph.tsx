import React, { useMemo, useState } from 'react';
import { Eye, Flame, TrendingUp } from 'lucide-react';
import { useI18n } from '../i18n';
import { MatchState, RallyRecord, Side } from '../types/match';
import { LONG_RALLY_MIN_SHOTS } from './RallyLengthCard';

interface ScoreHeatGraphProps {
  matchState: MatchState;
  sideALabel: string;
  sideBLabel: string;
  onPreviewRally?: (rally: RallyRecord) => void;
}

interface HeatPoint {
  index: number;
  rally: RallyRecord;
  gameNumber: number;
  isGameStart: boolean;
  prevScoreA: number;
  prevScoreB: number;
  scoreA: number;
  scoreB: number;
  wonByA: boolean;
  heat: number; // [-1 (Side B momentum), +1 (Side A momentum)]
  streakAOrB: number; // +N for Side A streak, -N for Side B streak
  isMomentumShift: boolean;
  isLeadChange: boolean;
  isIntervalPoint: boolean;
}

interface RunSummary {
  length: number;
  fromScore: string;
  toScore: string;
}

interface GameSegment {
  gameNumber: number;
  startStepIndex: number; // 0-based index of first rally in this set
  startScoreA: number;
  startScoreB: number;
  points: HeatPoint[];
}

function heatToColor(heat: number): string {
  const clamped = Math.max(-1, Math.min(1, heat));
  if (clamped >= 0) {
    // Neutral slate (#233A34) -> Side A Emerald (#34D399)
    const t = clamped;
    const r = Math.round(35 + (52 - 35) * t);
    const g = Math.round(58 + (211 - 58) * t);
    const b = Math.round(52 + (153 - 52) * t);
    return `rgb(${r}, ${g}, ${b})`;
  }
  // Neutral slate (#233A34) -> Side B Amber (#FBBF24)
  const t = Math.abs(clamped);
  const r = Math.round(35 + (251 - 35) * t);
  const g = Math.round(58 + (191 - 58) * t);
  const b = Math.round(52 + (36 - 52) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

export const ScoreHeatGraph: React.FC<ScoreHeatGraphProps> = ({
  matchState,
  sideALabel,
  sideBLabel,
  onPreviewRally,
}) => {
  const { t } = useI18n();
  const [inspectedIndex, setInspectedIndex] = useState<number | null>(null);

  const analysis = useMemo(() => {
    const scoredRallies = matchState.rallies
      .filter((r) => r.outcome !== 'LET' && r.winningSide !== null)
      .sort((a, b) => a.rallyNumber - b.rallyNumber);

    const intervalTarget = Math.ceil(matchState.config.rules.pointsPerGame / 2);
    const intervalMarkedGames = new Set<number>();

    const points: HeatPoint[] = [];
    const gameSegments: GameSegment[] = [];

    let currentStreak = 0;
    let prevLeader: Side | null = null;
    let leadChanges = 0;
    let momentumShifts = 0;

    let bestARun: RunSummary | null = null;
    let bestBRun: RunSummary | null = null;
    let runStartIdx = 0;

    const formatScore = (s: { A: number; B: number }) => `${s.A}–${s.B}`;

    scoredRallies.forEach((rally, idx) => {
      const wonByA = rally.winningSide === 'A';
      const scoreA = rally.scoreAfter.A;
      const scoreB = rally.scoreAfter.B;
      const prevRally = idx > 0 ? scoredRallies[idx - 1] : null;
      const isGameStart =
        idx === 0 || prevRally?.gameNumber !== rally.gameNumber;

      if (isGameStart) {
        currentStreak = 0;
        prevLeader = null;
        runStartIdx = idx;
      }

      const prevWonByAInGame =
        !isGameStart && prevRally ? prevRally.winningSide === 'A' : null;
      const isMomentumShift =
        !isGameStart && prevWonByAInGame !== null && prevWonByAInGame !== wonByA;
      if (isMomentumShift) {
        momentumShifts += 1;
        runStartIdx = idx;
      }

      if (wonByA) {
        currentStreak = currentStreak > 0 ? currentStreak + 1 : 1;
      } else {
        currentStreak = currentStreak < 0 ? currentStreak - 1 : -1;
      }

      const runStartRally = scoredRallies[runStartIdx];
      if (currentStreak > 0) {
        if (!bestARun || currentStreak > bestARun.length) {
          bestARun = {
            length: currentStreak,
            fromScore: formatScore(runStartRally.scoreBefore),
            toScore: formatScore(rally.scoreAfter),
          };
        }
      } else {
        const bLen = Math.abs(currentStreak);
        if (!bestBRun || bLen > bestBRun.length) {
          bestBRun = {
            length: bLen,
            fromScore: formatScore(runStartRally.scoreBefore),
            toScore: formatScore(rally.scoreAfter),
          };
        }
      }

      const currentLeader: Side | null =
        scoreA > scoreB ? 'A' : scoreB > scoreA ? 'B' : null;
      let isLeadChange = false;
      if (currentLeader !== null) {
        if (prevLeader !== null && currentLeader !== prevLeader) {
          isLeadChange = true;
          leadChanges += 1;
        }
        prevLeader = currentLeader;
      }

      // Rolling momentum heat within the same set (+1 = Side A surge, -1 = Side B surge)
      const weights: Array<[number, number]> = [
        [0, 0.42],
        [-1, 0.28],
        [-2, 0.16],
        [-3, 0.08],
        [1, 0.06],
      ];
      let weightedSum = 0;
      let weightTotal = 0;
      weights.forEach(([offset, w]) => {
        const target = scoredRallies[idx + offset];
        if (!target || target.gameNumber !== rally.gameNumber) return;
        const val = target.winningSide === 'A' ? 1 : -1;
        weightedSum += val * w;
        weightTotal += w;
      });
      const rawHeat = weightTotal > 0 ? weightedSum / weightTotal : 0;
      const streakBoost =
        Math.abs(currentStreak) >= 3
          ? Math.sign(currentStreak) *
            Math.min(0.2, (Math.abs(currentStreak) - 2) * 0.07)
          : 0;
      const heat = Math.max(-1, Math.min(1, rawHeat + streakBoost));

      let isIntervalPoint = false;
      if (
        !intervalMarkedGames.has(rally.gameNumber) &&
        Math.max(scoreA, scoreB) === intervalTarget
      ) {
        intervalMarkedGames.add(rally.gameNumber);
        isIntervalPoint = true;
      }

      const point: HeatPoint = {
        index: idx,
        rally,
        gameNumber: rally.gameNumber,
        isGameStart,
        prevScoreA: rally.scoreBefore.A,
        prevScoreB: rally.scoreBefore.B,
        scoreA,
        scoreB,
        wonByA,
        heat,
        streakAOrB: currentStreak,
        isMomentumShift,
        isLeadChange,
        isIntervalPoint,
      };
      points.push(point);

      if (isGameStart) {
        gameSegments.push({
          gameNumber: rally.gameNumber,
          startStepIndex: idx,
          startScoreA: rally.scoreBefore.A,
          startScoreB: rally.scoreBefore.B,
          points: [point],
        });
      } else {
        gameSegments[gameSegments.length - 1].points.push(point);
      }
    });

    const maxScore = Math.max(
      5,
      ...points.map((p) => Math.max(p.scoreA, p.scoreB, p.prevScoreA, p.prevScoreB))
    );

    const scoreSummaryParts = gameSegments.map((seg) => {
      const last = seg.points[seg.points.length - 1];
      return `${last.scoreA}–${last.scoreB}`;
    });
    const matchScoreText =
      scoreSummaryParts.length > 0 ? scoreSummaryParts.join(' · ') : '0 – 0';

    return {
      points,
      gameSegments,
      maxScore,
      bestARun: bestARun as RunSummary | null,
      bestBRun: bestBRun as RunSummary | null,
      leadChanges,
      momentumShifts,
      intervalTarget,
      matchScoreText,
    };
  }, [matchState]);

  const activeInspectIndex =
    inspectedIndex !== null && inspectedIndex < analysis.points.length
      ? inspectedIndex
      : null;
  const inspectedPoint =
    activeInspectIndex !== null ? analysis.points[activeInspectIndex] : null;

  // SVG Layout Constants
  const SVG_W = 760;
  const SVG_H = 252;
  const PAD_L = 36;
  const PAD_R = 26;
  const PAD_T = 26;
  const CHART_H = 138;
  const PLOT_BOTTOM_Y = PAD_T + CHART_H;
  const HEAT_Y = PLOT_BOTTOM_Y + 18;
  const HEAT_H = 28;
  const AXIS_Y = HEAT_Y + HEAT_H + 18;

  const plotW = SVG_W - PAD_L - PAD_R;
  const count = analysis.points.length;

  const getXForStep = (stepZeroBased: number) => {
    if (count === 0) return PAD_L;
    return PAD_L + (stepZeroBased / count) * plotW;
  };

  const getYForScore = (score: number) => {
    const ratio = score / analysis.maxScore;
    return PLOT_BOTTOM_Y - ratio * CHART_H;
  };

  const buildPath = (pts: Array<{ x: number; y: number }>) =>
    pts
      .map(
        (p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`
      )
      .join(' ');

  // Build per-set curves & gap polygons so set resets don't slash diagonally across set dividers
  const segmentVisuals = analysis.gameSegments.map((seg) => {
    const ptsA = [
      {
        x: getXForStep(seg.startStepIndex),
        y: getYForScore(seg.startScoreA),
      },
      ...seg.points.map((pt) => ({
        x: getXForStep(pt.index + 1),
        y: getYForScore(pt.scoreA),
      })),
    ];
    const ptsB = [
      {
        x: getXForStep(seg.startStepIndex),
        y: getYForScore(seg.startScoreB),
      },
      ...seg.points.map((pt) => ({
        x: getXForStep(pt.index + 1),
        y: getYForScore(pt.scoreB),
      })),
    ];

    const gaps: Array<{
      key: string;
      points: string;
      leader: Side;
      crossPoint?: { x: number; y: number };
    }> = [];

    seg.points.forEach((pt) => {
      const x0 = getXForStep(pt.index);
      const x1 = getXForStep(pt.index + 1);
      const a0 = pt.prevScoreA;
      const a1 = pt.scoreA;
      const b0 = pt.prevScoreB;
      const b1 = pt.scoreB;
      const yA0 = getYForScore(a0);
      const yA1 = getYForScore(a1);
      const yB0 = getYForScore(b0);
      const yB1 = getYForScore(b1);

      const d0 = a0 - b0;
      const d1 = a1 - b1;

      if (d0 * d1 < 0) {
        const t = (b0 - a0) / (a1 - a0 - (b1 - b0));
        const xCross = x0 + (x1 - x0) * t;
        const yCross = getYForScore(a0 + (a1 - a0) * t);

        gaps.push({
          key: `gap_${pt.rally.id}_1`,
          points: `${x0.toFixed(1)},${yA0.toFixed(1)} ${xCross.toFixed(1)},${yCross.toFixed(1)} ${x0.toFixed(1)},${yB0.toFixed(1)}`,
          leader: d0 > 0 ? 'A' : 'B',
        });
        gaps.push({
          key: `gap_${pt.rally.id}_2`,
          points: `${xCross.toFixed(1)},${yCross.toFixed(1)} ${x1.toFixed(1)},${yA1.toFixed(1)} ${x1.toFixed(1)},${yB1.toFixed(1)}`,
          leader: d1 > 0 ? 'A' : 'B',
          crossPoint: { x: xCross, y: yCross },
        });
      } else if (d0 !== 0 || d1 !== 0) {
        const leader: Side = d0 + d1 >= 0 ? 'A' : 'B';
        gaps.push({
          key: `gap_${pt.rally.id}`,
          points: `${x0.toFixed(1)},${yA0.toFixed(1)} ${x1.toFixed(1)},${yA1.toFixed(1)} ${x1.toFixed(1)},${yB1.toFixed(1)} ${x0.toFixed(1)},${yB0.toFixed(1)}`,
          leader,
        });
      }
    });

    return {
      gameNumber: seg.gameNumber,
      startStepIndex: seg.startStepIndex,
      pathA: buildPath(ptsA),
      pathB: buildPath(ptsB),
      gaps,
    };
  });

  // Mid-scale horizontal reference line (prefer official interval target if within range)
  const midRefScore =
    analysis.intervalTarget > 2 && analysis.intervalTarget < analysis.maxScore
      ? analysis.intervalTarget
      : Math.round(analysis.maxScore / 2);

  // End-of-match score badges at right end of final curves
  const lastPt = analysis.points[analysis.points.length - 1];
  const finalX = lastPt ? getXForStep(lastPt.index + 1) : PAD_L;
  let endLabelYA = lastPt ? getYForScore(lastPt.scoreA) : PLOT_BOTTOM_Y;
  let endLabelYB = lastPt ? getYForScore(lastPt.scoreB) : PLOT_BOTTOM_Y;
  if (lastPt && Math.abs(endLabelYA - endLabelYB) < 13) {
    const midY = (endLabelYA + endLabelYB) / 2;
    if (lastPt.scoreA >= lastPt.scoreB) {
      endLabelYA = midY - 7;
      endLabelYB = midY + 7;
    } else {
      endLabelYB = midY - 7;
      endLabelYA = midY + 7;
    }
  }

  const playerNameById = useMemo(
    () => new Map(matchState.config.players.map((p) => [p.id, p.name] as const)),
    [matchState.config.players]
  );

  return (
    <div className="rounded-2xl border border-emerald-900/70 bg-[#0B241E] p-4 space-y-3.5">
      {/* Header & Legend */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Flame className="h-4 w-4 text-amber-400 shrink-0" />
            <h3 className="text-sm font-bold text-white">
              {t('analyseModal.heatGraph.title')}
            </h3>
            <span className="rounded-md border border-emerald-800/80 bg-[#061814] px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300 tabular-nums">
              {analysis.matchScoreText}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-emerald-100/65">
            {t('analyseModal.heatGraph.subtitle')}
          </p>
        </div>

        {/* Curve Color Legend (Side A & Side B) */}
        <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-emerald-900/70 bg-[#061814] px-2.5 py-1.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shrink-0" />
            <span className="max-w-[130px] truncate" title={sideALabel}>
              {sideALabel}
            </span>
          </span>
          <span className="text-emerald-800">vs</span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400 shrink-0" />
            <span className="max-w-[130px] truncate" title={sideBLabel}>
              {sideBLabel}
            </span>
          </span>
        </div>
      </div>

      {analysis.points.length === 0 ? (
        <div className="rounded-xl border border-emerald-900/60 bg-[#061814] px-4 py-8 text-center text-xs text-emerald-100/60">
          {t('analyseModal.heatGraph.noRalliesYet')}
        </div>
      ) : (
        <>
          {/* Summary KPI Pills */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-[#061814] px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-300/90">
                  <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {t('analyseModal.heatGraph.bestRunLabel')} ({sideALabel})
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-white tabular-nums">
                  {analysis.bestARun ? (
                    <>
                      {t('analyseModal.heatGraph.streakValue', {
                        count: analysis.bestARun.length,
                      })}{' '}
                      <span className="text-xs font-normal text-emerald-200/75">
                        {t('analyseModal.heatGraph.scoreRange', {
                          from: analysis.bestARun.fromScore,
                          to: analysis.bestARun.toScore,
                        })}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-emerald-100/50">
                      {t('analyseModal.heatGraph.noneYet')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-[#061814] px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-300/90">
                  <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {t('analyseModal.heatGraph.bestRunLabel')} ({sideBLabel})
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-white tabular-nums">
                  {analysis.bestBRun ? (
                    <>
                      {t('analyseModal.heatGraph.streakValue', {
                        count: analysis.bestBRun.length,
                      })}{' '}
                      <span className="text-xs font-normal text-amber-200/75">
                        {t('analyseModal.heatGraph.scoreRange', {
                          from: analysis.bestBRun.fromScore,
                          to: analysis.bestBRun.toScore,
                        })}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-emerald-100/50">
                      {t('analyseModal.heatGraph.noneYet')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-800/60 bg-[#061814] px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-emerald-100/75 truncate">
                  {t('analyseModal.heatGraph.shiftsLabel')}
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-white tabular-nums">
                  {t('analyseModal.heatGraph.shiftsValue', {
                    leads: analysis.leadChanges,
                    swings: analysis.momentumShifts,
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Full-Match Dual-Curve Chart & Momentum Strip */}
          <div className="rounded-xl border border-emerald-900/70 bg-[#061814] p-2.5 sm:p-3">
            <svg
              viewBox={`0 0 ${SVG_W} ${SVG_H}`}
              className="h-auto w-full select-none overflow-visible"
              onMouseLeave={() => setInspectedIndex(null)}
            >
              {/* Horizontal Score Gridlines & Labels */}
              <line
                x1={PAD_L}
                y1={getYForScore(analysis.maxScore)}
                x2={SVG_W - PAD_R}
                y2={getYForScore(analysis.maxScore)}
                stroke="#134E4A"
                strokeWidth={1}
                strokeDasharray="3 4"
                opacity={0.6}
              />
              <text
                x={PAD_L - 6}
                y={getYForScore(analysis.maxScore) + 3.5}
                textAnchor="end"
                fill="#94A3B8"
                fontSize={10}
                fontFamily="JetBrains Mono, monospace"
                fontWeight={600}
              >
                {analysis.maxScore}
              </text>

              {midRefScore > 0 && midRefScore < analysis.maxScore && (
                <>
                  <line
                    x1={PAD_L}
                    y1={getYForScore(midRefScore)}
                    x2={SVG_W - PAD_R}
                    y2={getYForScore(midRefScore)}
                    stroke="#0F766E"
                    strokeWidth={1}
                    strokeDasharray="3 4"
                    opacity={0.55}
                  />
                  <text
                    x={PAD_L - 6}
                    y={getYForScore(midRefScore) + 3.5}
                    textAnchor="end"
                    fill="#5EEAD4"
                    fontSize={10}
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight={600}
                  >
                    {midRefScore}
                  </text>
                </>
              )}

              <line
                x1={PAD_L}
                y1={PLOT_BOTTOM_Y}
                x2={SVG_W - PAD_R}
                y2={PLOT_BOTTOM_Y}
                stroke="#334155"
                strokeWidth={1.1}
                opacity={0.75}
              />
              <text
                x={PAD_L - 6}
                y={PLOT_BOTTOM_Y + 3.5}
                textAnchor="end"
                fill="#94A3B8"
                fontSize={10}
                fontFamily="JetBrains Mono, monospace"
                fontWeight={600}
              >
                0
              </text>

              {/* Shaded Lead Gap Between Curve A and Curve B (Per Set) */}
              <g pointerEvents="none">
                {segmentVisuals.map((seg) =>
                  seg.gaps.map((poly) => (
                    <polygon
                      key={poly.key}
                      points={poly.points}
                      fill={poly.leader === 'A' ? '#10B981' : '#F59E0B'}
                      fillOpacity={0.14}
                    />
                  ))
                )}
              </g>

              {/* Set / Game Boundary Divider Lines (Set 2, Set 3, ...) */}
              {analysis.gameSegments.slice(1).map((seg) => {
                const gx = getXForStep(seg.startStepIndex);
                return (
                  <g key={`game_div_${seg.gameNumber}`} pointerEvents="none">
                    <line
                      x1={gx}
                      y1={PAD_T - 4}
                      x2={gx}
                      y2={HEAT_Y + HEAT_H}
                      stroke="#38BDF8"
                      strokeWidth={1.75}
                      strokeDasharray="5 3"
                      opacity={0.85}
                    />
                    <rect
                      x={gx - 20}
                      y={PAD_T - 20}
                      width={40}
                      height={15}
                      rx={4}
                      fill="#0369A1"
                      stroke="#38BDF8"
                      strokeWidth={0.8}
                      strokeOpacity={0.7}
                    />
                    <text
                      x={gx}
                      y={PAD_T - 9.5}
                      textAnchor="middle"
                      fill="#E0F2FE"
                      fontSize={9}
                      fontWeight={700}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {t('analyseModal.heatGraph.setMarker', {
                        game: seg.gameNumber,
                      })}
                    </text>
                  </g>
                );
              })}

              {/* 11-Point Interval Marker Lines (Every Set) */}
              {analysis.points
                .filter((pt) => pt.isIntervalPoint)
                .map((pt) => {
                  const ix = getXForStep(pt.index + 1);
                  return (
                    <g key={`interval_${pt.rally.id}`} pointerEvents="none">
                      <line
                        x1={ix}
                        y1={PAD_T - 4}
                        x2={ix}
                        y2={HEAT_Y + HEAT_H}
                        stroke="#2DD4BF"
                        strokeWidth={1.4}
                        strokeDasharray="4 3"
                        opacity={0.75}
                      />
                      <rect
                        x={ix - 18}
                        y={PAD_T - 20}
                        width={36}
                        height={15}
                        rx={4}
                        fill="#0F766E"
                      />
                      <text
                        x={ix}
                        y={PAD_T - 9.5}
                        textAnchor="middle"
                        fill="#CCFBF1"
                        fontSize={9}
                        fontWeight={700}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {t('analyseModal.heatGraph.intervalMarker', {
                          points: analysis.intervalTarget,
                        })}
                      </text>
                    </g>
                  );
                })}

              {/* Simultaneous Score Curves: Side A (Emerald) & Side B (Amber) per Set */}
              {segmentVisuals.map((seg) => (
                <g key={`curves_${seg.gameNumber}`} pointerEvents="none">
                  {seg.pathB && (
                    <path
                      d={seg.pathB}
                      fill="none"
                      stroke="#FBBF24"
                      strokeWidth={2.75}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {seg.pathA && (
                    <path
                      d={seg.pathA}
                      fill="none"
                      stroke="#34D399"
                      strokeWidth={2.75}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                </g>
              ))}

              {/* Lead-Change Crossover Diamonds */}
              {segmentVisuals.map((seg) =>
                seg.gaps.map((poly) =>
                  poly.crossPoint ? (
                    <polygon
                      key={`cross_${poly.key}`}
                      points={`${poly.crossPoint.x},${poly.crossPoint.y - 5.5} ${poly.crossPoint.x + 5.5},${poly.crossPoint.y} ${poly.crossPoint.x},${poly.crossPoint.y + 5.5} ${poly.crossPoint.x - 5.5},${poly.crossPoint.y}`}
                      fill="#FFFFFF"
                      stroke="#061814"
                      strokeWidth={1.4}
                      pointerEvents="none"
                    />
                  ) : null
                )
              )}

              {/* Point Markers on the Winning Side's Curve + Inspected Pair */}
              {analysis.points.map((pt) => {
                const cx = getXForStep(pt.index + 1);
                const cyA = getYForScore(pt.scoreA);
                const cyB = getYForScore(pt.scoreB);
                const isInspected = activeInspectIndex === pt.index;

                const isLongRally =
                  pt.rally.shots.length >= LONG_RALLY_MIN_SHOTS;

                return (
                  <g key={`pt_${pt.rally.id}`} pointerEvents="none">
                    {isInspected ? (
                      <>
                        <circle
                          cx={cx}
                          cy={cyA}
                          r={5}
                          fill="#34D399"
                          stroke="#FFFFFF"
                          strokeWidth={2}
                        />
                        <circle
                          cx={cx}
                          cy={cyB}
                          r={5}
                          fill="#FBBF24"
                          stroke="#FFFFFF"
                          strokeWidth={2}
                        />
                      </>
                    ) : (
                      <>
                        {isLongRally && (
                          <circle
                            cx={cx}
                            cy={pt.wonByA ? cyA : cyB}
                            r={count > 45 ? 4.4 : 5.2}
                            fill="none"
                            stroke="#38BDF8"
                            strokeWidth={1.5}
                            opacity={0.9}
                          />
                        )}
                        <circle
                          cx={cx}
                          cy={pt.wonByA ? cyA : cyB}
                          r={count > 45 ? 2.1 : 2.8}
                          fill={pt.wonByA ? '#34D399' : '#FBBF24'}
                          stroke="#061814"
                          strokeWidth={1}
                        />
                      </>
                    )}
                  </g>
                );
              })}

              {/* Final Score Badges at Right End of Curves */}
              {lastPt && (
                <g pointerEvents="none">
                  <text
                    x={finalX + 6}
                    y={endLabelYA + 3.5}
                    textAnchor="start"
                    fill="#34D399"
                    fontSize={10.5}
                    fontWeight={800}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {lastPt.scoreA}
                  </text>
                  <text
                    x={finalX + 6}
                    y={endLabelYB + 3.5}
                    textAnchor="start"
                    fill="#FBBF24"
                    fontSize={10.5}
                    fontWeight={800}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {lastPt.scoreB}
                  </text>
                </g>
              )}

              {/* Heat Strip Title on Left */}
              <text
                x={PAD_L - 6}
                y={HEAT_Y + HEAT_H / 2 + 3.5}
                textAnchor="end"
                fill="#94A3B8"
                fontSize={9}
                fontWeight={700}
                fontFamily="JetBrains Mono, monospace"
              >
                HEAT
              </text>

              {/* Heat Strip Cells (Emerald = Side A Surge, Amber = Side B Surge) */}
              {analysis.points.map((pt) => {
                const colWidth = plotW / count;
                const cellX = PAD_L + pt.index * colWidth;
                const gap = colWidth > 10 ? 1.5 : 0.6;
                const rectW = Math.max(2, colWidth - gap);
                const isInspected = activeInspectIndex === pt.index;
                const fill = heatToColor(pt.heat);
                const tickStep = count > 60 ? 10 : count > 25 ? 5 : 3;

                return (
                  <g key={`heat_${pt.rally.id}`}>
                    <rect
                      x={cellX + gap / 2}
                      y={HEAT_Y}
                      width={rectW}
                      height={HEAT_H}
                      rx={colWidth > 12 ? 4 : 2}
                      fill={fill}
                      stroke={
                        isInspected
                          ? '#FFFFFF'
                          : pt.isMomentumShift
                            ? 'rgba(255,255,255,0.4)'
                            : 'none'
                      }
                      strokeWidth={isInspected ? 2 : pt.isMomentumShift ? 1 : 0}
                    />

                    {pt.isMomentumShift && (
                      <circle
                        cx={cellX + colWidth / 2}
                        cy={HEAT_Y - 5}
                        r={count > 55 ? 1.7 : 2.1}
                        fill="#E2E8F0"
                      />
                    )}

                    {(pt.index === 0 ||
                      pt.index === count - 1 ||
                      (pt.index + 1) % tickStep === 0) && (
                      <text
                        x={cellX + colWidth / 2}
                        y={AXIS_Y}
                        textAnchor="middle"
                        fill="#94A3B8"
                        fontSize={9.5}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {pt.index + 1}
                      </text>
                    )}

                    {/* Full-height invisible hit target for easy hover/tap */}
                    <rect
                      x={cellX}
                      y={PAD_T - 8}
                      width={colWidth}
                      height={HEAT_Y + HEAT_H + 14 - (PAD_T - 8)}
                      fill="transparent"
                      className="cursor-pointer"
                      onMouseEnter={() => setInspectedIndex(pt.index)}
                      onClick={() =>
                        setInspectedIndex((cur) =>
                          cur === pt.index ? null : pt.index
                        )
                      }
                    />
                  </g>
                );
              })}

              {/* Inspected Column Guideline */}
              {inspectedPoint && (
                <line
                  x1={getXForStep(inspectedPoint.index + 1)}
                  y1={PAD_T - 4}
                  x2={getXForStep(inspectedPoint.index + 1)}
                  y2={HEAT_Y + HEAT_H}
                  stroke="#FFFFFF"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  opacity={0.55}
                  pointerEvents="none"
                />
              )}
            </svg>

            {/* Interactive Rally Detail Strip */}
            <div className="mt-2 flex min-h-[34px] flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-900/60 bg-[#0B241E] px-3 py-1.5 text-xs">
              {inspectedPoint ? (
                <>
                  <span className="font-medium text-slate-100 tabular-nums">
                    {t('analyseModal.heatGraph.selectedPointSummary', {
                      game: inspectedPoint.gameNumber,
                      rally: inspectedPoint.rally.rallyNumber,
                      scoreA: inspectedPoint.scoreA,
                      scoreB: inspectedPoint.scoreB,
                      winner: inspectedPoint.wonByA ? sideALabel : sideBLabel,
                      shot: inspectedPoint.rally.finishingShotType
                        ? t(
                            `shotTypes.${inspectedPoint.rally.finishingShotType}`
                          )
                        : t(
                            `resultModal.outcomes.${inspectedPoint.rally.outcome}.label`
                          ),
                    })}
                    {inspectedPoint.rally.finishingPlayerId &&
                      playerNameById.get(
                        inspectedPoint.rally.finishingPlayerId
                      ) && (
                        <span className="text-emerald-200/75">
                          {' '}
                          (
                          {t('analyseModal.rallyList.byPlayer', {
                            name: playerNameById.get(
                              inspectedPoint.rally.finishingPlayerId
                            )!,
                          })}
                          )
                        </span>
                      )}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {inspectedPoint.rally.shots.length > 0 && (
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                          inspectedPoint.rally.shots.length >=
                          LONG_RALLY_MIN_SHOTS
                            ? 'bg-sky-400/20 text-sky-200 ring-1 ring-sky-400/40'
                            : 'border border-emerald-800/70 bg-emerald-950 text-emerald-100/80'
                        }`}
                      >
                        {t('analyseModal.rallyLength.longRallyBadge', {
                          count: inspectedPoint.rally.shots.length,
                        })}
                      </span>
                    )}
                    {inspectedPoint.isLeadChange && (
                      <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {t('analyseModal.heatGraph.legendLeadChange')}
                      </span>
                    )}
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                        inspectedPoint.streakAOrB > 0
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : 'bg-amber-400/20 text-amber-200'
                      }`}
                    >
                      {t('analyseModal.heatGraph.streakBadge', {
                        winner: inspectedPoint.wonByA ? sideALabel : sideBLabel,
                        count: Math.abs(inspectedPoint.streakAOrB),
                      })}
                    </span>
                    {onPreviewRally && (
                      <button
                        type="button"
                        onClick={() => onPreviewRally(inspectedPoint.rally)}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-500/50 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                      >
                        <Eye className="h-3 w-3" />
                        {t('analyseModal.rallyPreview.buttonLabel')}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <span className="text-[11px] text-emerald-100/60">
                  {t('analyseModal.heatGraph.inspectHint')}
                </span>
              )}
            </div>
          </div>

          {/* Heat Scale & Marker Legend */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-emerald-100/75">
            <div className="flex items-center gap-2">
              <span className="font-medium text-amber-300 truncate max-w-[110px]">
                {sideBLabel}
              </span>
              <div className="h-2.5 w-28 rounded-full bg-gradient-to-r from-amber-400 via-slate-600 to-emerald-400 sm:w-36" />
              <span className="font-medium text-emerald-300 truncate max-w-[110px]">
                {sideALabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3.5">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rotate-45 bg-white" />
                {t('analyseModal.heatGraph.legendLeadChange')}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-slate-200" />
                {t('analyseModal.heatGraph.legendShift')}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-0.5 border-l border-dashed border-teal-300" />
                {t('analyseModal.heatGraph.intervalMarker', {
                  points: analysis.intervalTarget,
                })}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-0.5 border-l border-dashed border-sky-400" />
                {t('analyseModal.heatGraph.legendSetChange')}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-sky-400" />
                {t('analyseModal.rallyLength.longRange')}
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
