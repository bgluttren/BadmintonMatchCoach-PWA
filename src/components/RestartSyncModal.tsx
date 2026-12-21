import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Minus,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { GameScore, MatchState, ServiceBox, Side } from '../types/match';
import { getMatchCategoryDisplay, oppositeSide } from '../utils/bwfEngine';
import { RestartSource } from '../utils/storage';

interface RestartSyncModalProps {
  isOpen: boolean;
  matchState: MatchState;
  source: RestartSource;
  inProgressShotsCount: number;
  lastUpdatedAt: number;
  onResumeUnchanged: () => void;
  onDiscardInProgressShots?: () => void;
  onApplySync: (params: {
    currentGame: number;
    scoreA: number;
    scoreB: number;
    completedGames: GameScore[];
    sideMapping: { left: Side; right: Side };
    servingSide: Side;
    teamABoxes: { right: string; left: string };
    teamBBoxes: { right: string; left: string };
    detailSummary: string;
    note?: string;
    toastTypeLabel?: string;
  }) => void;
}

export const RestartSyncModal: React.FC<RestartSyncModalProps> = ({
  isOpen,
  matchState,
  source,
  inProgressShotsCount,
  lastUpdatedAt,
  onResumeUnchanged,
  onDiscardInProgressShots,
  onApplySync,
}) => {
  const { t } = useI18n();

  const maxGames = matchState.config.rules.gamesToWin * 2 - 1;
  const maxPoints = matchState.config.rules.maxPoints;
  const pointsPerGame = matchState.config.rules.pointsPerGame;
  const isDoubles = matchState.config.matchClass === 'doubles';

  const [currentGame, setCurrentGame] = useState(matchState.currentGame);
  const [scoreA, setScoreA] = useState(matchState.scoreA);
  const [scoreB, setScoreB] = useState(matchState.scoreB);
  const [completedGames, setCompletedGames] = useState<GameScore[]>(() =>
    matchState.completedGames.map((g) => ({ ...g }))
  );
  const [sideMapping, setSideMapping] = useState<{ left: Side; right: Side }>(
    () => ({ ...matchState.sideMapping })
  );
  const [servingSide, setServingSide] = useState<Side>(matchState.servingSide);
  const [teamABoxes, setTeamABoxes] = useState<{ right: string; left: string }>(
    () => ({ ...matchState.teamABoxes })
  );
  const [teamBBoxes, setTeamBBoxes] = useState<{ right: string; left: string }>(
    () => ({ ...matchState.teamBBoxes })
  );
  const [note, setNote] = useState('');
  const draftScoresRef = useRef<Record<number, { scoreA: number; scoreB: number }>>({});

  // Reset local draft whenever the modal opens or matchState identity/version updates
  useEffect(() => {
    if (!isOpen) return;
    const initialDrafts: Record<number, { scoreA: number; scoreB: number }> = {};
    matchState.completedGames.forEach((g) => {
      initialDrafts[g.gameNumber] = { scoreA: g.scoreA, scoreB: g.scoreB };
    });
    initialDrafts[matchState.currentGame] = {
      scoreA: matchState.scoreA,
      scoreB: matchState.scoreB,
    };
    draftScoresRef.current = initialDrafts;

    setCurrentGame(matchState.currentGame);
    setScoreA(matchState.scoreA);
    setScoreB(matchState.scoreB);
    setCompletedGames(matchState.completedGames.map((g) => ({ ...g })));
    setSideMapping({ ...matchState.sideMapping });
    setServingSide(matchState.servingSide);
    setTeamABoxes({ ...matchState.teamABoxes });
    setTeamBBoxes({ ...matchState.teamBBoxes });
    setNote('');
  }, [isOpen, matchState]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onResumeUnchanged();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onResumeUnchanged]);

  const sideAPlayers = useMemo(
    () => matchState.config.players.filter((p) => p.side === 'A'),
    [matchState.config.players]
  );
  const sideBPlayers = useMemo(
    () => matchState.config.players.filter((p) => p.side === 'B'),
    [matchState.config.players]
  );

  const playerById = useMemo(() => {
    const map = new Map<string, (typeof matchState.config.players)[number]>();
    matchState.config.players.forEach((p) => map.set(p.id, p));
    return map;
  }, [matchState.config.players]);

  const servingScore = servingSide === 'A' ? scoreA : scoreB;
  const activeBox: ServiceBox = servingScore % 2 === 0 ? 'right' : 'left';
  const receivingSide: Side = oppositeSide(servingSide);

  const activeServerId = useMemo(() => {
    if (!isDoubles) {
      return (servingSide === 'A' ? sideAPlayers[0] : sideBPlayers[0])?.id ?? '';
    }
    return servingSide === 'A'
      ? teamABoxes[activeBox]
      : teamBBoxes[activeBox];
  }, [
    isDoubles,
    servingSide,
    sideAPlayers,
    sideBPlayers,
    teamABoxes,
    teamBBoxes,
    activeBox,
  ]);

  const activeReceiverId = useMemo(() => {
    if (!isDoubles) {
      return (
        (receivingSide === 'A' ? sideAPlayers[0] : sideBPlayers[0])?.id ?? ''
      );
    }
    return receivingSide === 'A'
      ? teamABoxes[activeBox]
      : teamBBoxes[activeBox];
  }, [
    isDoubles,
    receivingSide,
    sideAPlayers,
    sideBPlayers,
    teamABoxes,
    teamBBoxes,
    activeBox,
  ]);

  const visibleCompletedGames = useMemo(() => {
    const list: GameScore[] = [];
    for (let gNum = 1; gNum < currentGame; gNum++) {
      const existing = completedGames.find((g) => g.gameNumber === gNum);
      if (existing) {
        list.push(existing);
      } else {
        list.push({
          gameNumber: gNum,
          scoreA: pointsPerGame,
          scoreB: Math.max(0, pointsPerGame - 4),
          winner: 'A',
        });
      }
    }
    return list;
  }, [completedGames, currentGame, pointsPerGame]);

  const hasChanges = useMemo(() => {
    if (currentGame !== matchState.currentGame) return true;
    if (scoreA !== matchState.scoreA) return true;
    if (scoreB !== matchState.scoreB) return true;
    if (sideMapping.left !== matchState.sideMapping.left) return true;
    if (servingSide !== matchState.servingSide) return true;
    if (
      teamABoxes.right !== matchState.teamABoxes.right ||
      teamABoxes.left !== matchState.teamABoxes.left ||
      teamBBoxes.right !== matchState.teamBBoxes.right ||
      teamBBoxes.left !== matchState.teamBBoxes.left
    ) {
      return true;
    }
    if (visibleCompletedGames.length !== matchState.completedGames.length) {
      return true;
    }
    for (let i = 0; i < visibleCompletedGames.length; i++) {
      const a = visibleCompletedGames[i];
      const b = matchState.completedGames[i];
      if (!b || a.scoreA !== b.scoreA || a.scoreB !== b.scoreB) return true;
    }
    if (note.trim().length > 0) return true;
    return false;
  }, [
    currentGame,
    matchState,
    note,
    scoreA,
    scoreB,
    servingSide,
    sideMapping.left,
    teamABoxes.left,
    teamABoxes.right,
    teamBBoxes.left,
    teamBBoxes.right,
    visibleCompletedGames,
  ]);

  if (!isOpen) return null;

  const sideALabel =
    sideAPlayers.length === 1
      ? sideAPlayers[0].name
      : sideAPlayers.map((p) => p.name.split(' ')[0]).join(' / ');
  const sideBLabel =
    sideBPlayers.length === 1
      ? sideBPlayers[0].name
      : sideBPlayers.map((p) => p.name.split(' ')[0]).join(' / ');

  const formatSavedAgo = (ts: number): string => {
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 60) {
      return t('restartModal.savedSecondsAgo', { seconds: diffSec });
    }
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) {
      return t('restartModal.savedMinutesAgo', { minutes: mins });
    }
    const hrs = Math.floor(mins / 60);
    return t('restartModal.savedHoursAgo', { hours: hrs });
  };

  const handleSelectGame = (nextGame: number) => {
    if (nextGame === currentGame) return;

    draftScoresRef.current[currentGame] = { scoreA, scoreB };

    const nextCompleted: GameScore[] = [];
    for (let gNum = 1; gNum < nextGame; gNum++) {
      const existing = completedGames.find((g) => g.gameNumber === gNum);
      if (gNum === currentGame) {
        if (scoreA > 0 || scoreB > 0) {
          nextCompleted.push({
            gameNumber: gNum,
            scoreA,
            scoreB,
            winner: scoreA > scoreB ? 'A' : scoreB > scoreA ? 'B' : null,
          });
          continue;
        }
        if (existing) {
          nextCompleted.push(existing);
          continue;
        }
      }
      if (existing) {
        nextCompleted.push(existing);
      } else {
        const drafted = draftScoresRef.current[gNum];
        if (drafted && (drafted.scoreA > 0 || drafted.scoreB > 0)) {
          nextCompleted.push({
            gameNumber: gNum,
            scoreA: drafted.scoreA,
            scoreB: drafted.scoreB,
            winner:
              drafted.scoreA > drafted.scoreB
                ? 'A'
                : drafted.scoreB > drafted.scoreA
                  ? 'B'
                  : null,
          });
        } else {
          nextCompleted.push({
            gameNumber: gNum,
            scoreA: pointsPerGame,
            scoreB: Math.max(0, pointsPerGame - 4),
            winner: 'A',
          });
        }
      }
    }

    const existingForNext = completedGames.find((g) => g.gameNumber === nextGame);
    const draftedForNext = draftScoresRef.current[nextGame];
    const nextScores = existingForNext
      ? { scoreA: existingForNext.scoreA, scoreB: existingForNext.scoreB }
      : draftedForNext
        ? { scoreA: draftedForNext.scoreA, scoreB: draftedForNext.scoreB }
        : { scoreA: 0, scoreB: 0 };

    setCompletedGames(nextCompleted);
    setCurrentGame(nextGame);
    setScoreA(nextScores.scoreA);
    setScoreB(nextScores.scoreB);
  };

  const handleUpdateCompletedGameScore = (
    gameNumber: number,
    side: Side,
    delta: number
  ) => {
    setCompletedGames((prev) => {
      const nextList: GameScore[] = [];
      for (let gNum = 1; gNum < currentGame; gNum++) {
        const existing = prev.find((g) => g.gameNumber === gNum);
        const item: GameScore = existing ?? {
          gameNumber: gNum,
          scoreA: pointsPerGame,
          scoreB: Math.max(0, pointsPerGame - 4),
          winner: 'A',
        };
        if (item.gameNumber !== gameNumber) {
          nextList.push(item);
          continue;
        }
        const nextA =
          side === 'A'
            ? Math.max(0, Math.min(maxPoints, item.scoreA + delta))
            : item.scoreA;
        const nextB =
          side === 'B'
            ? Math.max(0, Math.min(maxPoints, item.scoreB + delta))
            : item.scoreB;
        draftScoresRef.current[gNum] = { scoreA: nextA, scoreB: nextB };
        nextList.push({
          ...item,
          scoreA: nextA,
          scoreB: nextB,
          winner: nextA > nextB ? 'A' : nextB > nextA ? 'B' : null,
        });
      }
      return nextList;
    });
  };

  const handleSwapSides = () => {
    setSideMapping((prev) => ({
      left: prev.right,
      right: prev.left,
    }));
  };

  const handleSelectServerSide = (side: Side) => {
    setServingSide(side);
  };

  const handleSelectDoublesServer = (playerId: string, side: Side) => {
    const nextScore = side === 'A' ? scoreA : scoreB;
    const boxNeeded: ServiceBox = nextScore % 2 === 0 ? 'right' : 'left';
    const otherBox: ServiceBox = boxNeeded === 'right' ? 'left' : 'right';

    setServingSide(side);
    if (side === 'A') {
      const partner = sideAPlayers.find((p) => p.id !== playerId);
      setTeamABoxes({
        [boxNeeded]: playerId,
        [otherBox]: partner?.id ?? playerId,
      } as { right: string; left: string });
    } else {
      const partner = sideBPlayers.find((p) => p.id !== playerId);
      setTeamBBoxes({
        [boxNeeded]: playerId,
        [otherBox]: partner?.id ?? playerId,
      } as { right: string; left: string });
    }
  };

  const handleSwapTeamBoxes = (side: Side) => {
    if (side === 'A') {
      setTeamABoxes((prev) => ({ right: prev.left, left: prev.right }));
    } else {
      setTeamBBoxes((prev) => ({ right: prev.left, left: prev.right }));
    }
  };

  const handleApply = () => {
    const parts: string[] = [];
    if (currentGame !== matchState.currentGame) {
      parts.push(
        t('restartModal.logGameTransition', {
          fromGame: matchState.currentGame,
          fromScoreA: matchState.scoreA,
          fromScoreB: matchState.scoreB,
          toGame: currentGame,
          toScoreA: scoreA,
          toScoreB: scoreB,
        })
      );
    } else if (
      scoreA !== matchState.scoreA ||
      scoreB !== matchState.scoreB
    ) {
      parts.push(
        t('restartModal.logScoreTransition', {
          game: currentGame,
          fromScoreA: matchState.scoreA,
          fromScoreB: matchState.scoreB,
          toScoreA: scoreA,
          toScoreB: scoreB,
        })
      );
    } else {
      parts.push(
        t('restartModal.logScorePart', {
          game: currentGame,
          scoreA,
          scoreB,
        })
      );
    }

    if (sideMapping.left !== matchState.sideMapping.left) {
      parts.push(t('restartModal.logSidesSwapped'));
    }

    const serverName = playerById.get(activeServerId)?.name;
    if (serverName) {
      parts.push(t('restartModal.logServerPart', { player: serverName }));
    }

    const receivingBoxesChanged =
      isDoubles &&
      ((receivingSide === 'A' &&
        teamABoxes.right !== matchState.teamABoxes.right) ||
        (receivingSide === 'B' &&
          teamBBoxes.right !== matchState.teamBBoxes.right));
    if (receivingBoxesChanged) {
      parts.push(t('restartModal.logReceiversSwapped'));
    }

    onApplySync({
      currentGame,
      scoreA,
      scoreB,
      completedGames: visibleCompletedGames,
      sideMapping,
      servingSide,
      teamABoxes,
      teamBBoxes,
      detailSummary: parts.join(' · '),
      note: note.trim() || undefined,
      toastTypeLabel: t('analyseModal.rallyList.pauseReasons.Sync'),
    });
  };

  const leftSide = sideMapping.left;
  const rightSide = sideMapping.right;
  const sidesSwappedFromSaved = sideMapping.left !== matchState.sideMapping.left;

  const getTeamBoxNames = (side: Side) => {
    const boxes = side === 'A' ? teamABoxes : teamBBoxes;
    const rightP = playerById.get(boxes.right);
    const leftP = playerById.get(boxes.left);
    return { rightP, leftP };
  };

  const leftTeamBoxes = getTeamBoxNames(leftSide);
  const rightTeamBoxes = getTeamBoxNames(rightSide);

  const leftSingle =
    leftSide === 'A' ? sideAPlayers[0] : sideBPlayers[0];
  const rightSingle =
    rightSide === 'A' ? sideAPlayers[0] : sideBPlayers[0];

  const renderCourtBox = (params: {
    side: Side;
    box: ServiceBox;
    player: (typeof matchState.config.players)[number] | undefined;
    showBottomBorder?: boolean;
  }) => {
    const { side, box, player, showBottomBorder } = params;
    const isActiveServer = player?.id === activeServerId;
    const isActiveReceiver = player?.id === activeReceiverId;
    const isVisibleBox = isDoubles || box === activeBox;

    return (
      <button
        type="button"
        disabled={!player || (!isDoubles && !isVisibleBox)}
        onClick={() => {
          if (!player) return;
          if (isDoubles) {
            handleSelectDoublesServer(player.id, side);
          } else {
            handleSelectServerSide(side);
          }
        }}
        className={`flex min-h-[60px] flex-col items-center justify-center px-2 py-2 text-center transition-colors ${
          showBottomBorder ? 'border-b border-white/45' : ''
        } ${
          !isVisibleBox
            ? 'opacity-45 cursor-default'
            : isActiveServer
              ? 'bg-amber-400/28 ring-2 ring-inset ring-amber-300'
              : isActiveReceiver
                ? 'bg-emerald-400/18 ring-1 ring-inset ring-emerald-300/75'
                : 'hover:bg-white/10'
        }`}
      >
        {isVisibleBox && player && (
          <>
            <span className="text-[10px] font-mono uppercase tracking-wider text-white/80">
              {box === 'right' ? t('setup.rightBox') : t('setup.leftBox')}
              {isActiveServer
                ? ` · ${t('court.servingUpper')}`
                : isActiveReceiver
                  ? ` · ${t('court.receivingUpper')}`
                  : ''}
            </span>
            <span
              className={`mt-0.5 max-w-full truncate text-xs font-bold sm:text-sm ${
                isActiveServer
                  ? 'text-amber-200'
                  : isActiveReceiver
                    ? 'text-emerald-200'
                    : 'text-white'
              }`}
            >
              {player.name}
            </span>
          </>
        )}
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-emerald-800/80 bg-[#0B241E] shadow-2xl">
        {/* Header */}
        <div className="shrink-0 flex items-start justify-between gap-3 border-b border-emerald-900/70 px-4 pt-3.5 pb-3 sm:px-5 sm:pt-4">
          <div className="min-w-0">
            <div className="truncate text-[11px] font-medium text-emerald-300/90 tabular-nums sm:text-xs">
              {[
                matchState.config.matchName,
                getMatchCategoryDisplay(matchState.config),
                source === 'recovery' ? formatSavedAgo(lastUpdatedAt) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
            <h2 className="mt-0.5 font-display text-xl font-bold leading-tight text-white sm:text-2xl">
              {source === 'recovery'
                ? t('restartModal.recoveryTitle')
                : t('restartModal.manualTitle')}
            </h2>
            <p className="mt-0.5 text-xs text-emerald-100/70">
              {source === 'recovery'
                ? t('restartModal.recoverySubtitle')
                : t('restartModal.manualSubtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onResumeUnchanged}
            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl bg-emerald-950 text-emerald-200 hover:bg-emerald-900"
            aria-label={t('common.close')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Middle */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 space-y-4 sm:px-5">
          {/* Mid-rally shots notice on recovery */}
          {inProgressShotsCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
              <span>
                {t('restartModal.inProgressRallyNotice', {
                  count: inProgressShotsCount,
                })}
              </span>
              {!hasChanges && onDiscardInProgressShots && (
                <button
                  type="button"
                  onClick={onDiscardInProgressShots}
                  className="min-h-[32px] rounded-lg border border-amber-400/50 bg-[#061814] px-2.5 text-[11px] font-semibold text-amber-200 hover:border-amber-300"
                >
                  {t('restartModal.clearInProgressShots')}
                </button>
              )}
            </div>
          )}

          {/* Section 1: Game & Score */}
          <section className="rounded-2xl border border-emerald-900/70 bg-[#061814] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                {t('restartModal.scoreSectionTitle')}
              </h3>
              {maxGames > 1 && (
                <div className="flex items-center gap-1 rounded-lg border border-emerald-900/70 bg-[#0B241E] p-0.5">
                  {Array.from({ length: maxGames }, (_, i) => i + 1).map(
                    (gNum) => (
                      <button
                        key={gNum}
                        type="button"
                        onClick={() => handleSelectGame(gNum)}
                        className={`min-h-[32px] rounded-md px-2.5 text-xs font-semibold tabular-nums transition-colors whitespace-nowrap ${
                          currentGame === gNum
                            ? 'bg-emerald-500 text-slate-950'
                            : 'text-emerald-100/75 hover:text-white'
                        }`}
                      >
                        {t('common.game')} {gNum}
                      </button>
                    )
                  )}
                </div>
              )}
            </div>

            {/* Completed earlier games if currentGame > 1 */}
            {visibleCompletedGames.length > 0 && (
              <div className="space-y-1.5 border-b border-emerald-900/60 pb-3">
                <div className="text-[11px] font-medium text-emerald-100/65">
                  {t('restartModal.previousGamesLabel')}
                </div>
                {visibleCompletedGames.map((g) => (
                  <div
                    key={g.gameNumber}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-900/60 bg-[#0B241E] px-3 py-1.5"
                  >
                    <span className="text-xs font-semibold text-emerald-200 tabular-nums">
                      {t('analyseModal.gameLabel', { game: g.gameNumber })}
                    </span>
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateCompletedGameScore(g.gameNumber, 'A', -1)
                          }
                          aria-label={`A -1`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-800/70 bg-[#061814] text-emerald-200 hover:border-emerald-500"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[24px] text-center font-mono text-sm font-bold tabular-nums text-emerald-300">
                          {g.scoreA}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateCompletedGameScore(g.gameNumber, 'A', 1)
                          }
                          aria-label={`A +1`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-800/70 bg-[#061814] text-emerald-200 hover:border-emerald-500"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <span className="text-xs font-bold text-emerald-100/50">
                        –
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateCompletedGameScore(g.gameNumber, 'B', -1)
                          }
                          aria-label={`B -1`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-700/60 bg-[#061814] text-amber-200 hover:border-amber-400"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[24px] text-center font-mono text-sm font-bold tabular-nums text-amber-300">
                          {g.scoreB}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateCompletedGameScore(g.gameNumber, 'B', 1)
                          }
                          aria-label={`B +1`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-700/60 bg-[#061814] text-amber-200 hover:border-amber-400"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Current Game A / B Steppers */}
            <div className="grid grid-cols-2 gap-2.5">
              {/* Side A */}
              <div className="rounded-xl border border-emerald-500/35 bg-[#0B241E] p-3 text-center">
                <div className="truncate text-xs font-bold text-emerald-300">
                  {sideALabel}
                </div>
                <div className="mt-0.5 text-[10px] text-emerald-100/60">
                  {sideMapping.left === 'A'
                    ? t('restartModal.onLeftTopEnd')
                    : t('restartModal.onRightBottomEnd')}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setScoreA((v) => Math.max(0, v - 1))}
                    aria-label={t('restartModal.decreaseScoreAria', {
                      side: sideALabel,
                    })}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-700/70 bg-[#061814] text-emerald-100 hover:border-emerald-400 active:scale-95"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="font-mono text-3xl font-extrabold tabular-nums text-white">
                    {scoreA}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setScoreA((v) => Math.min(maxPoints, v + 1))
                    }
                    aria-label={t('restartModal.increaseScoreAria', {
                      side: sideALabel,
                    })}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-500/60 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30 active:scale-95"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Side B */}
              <div className="rounded-xl border border-amber-400/35 bg-[#0B241E] p-3 text-center">
                <div className="truncate text-xs font-bold text-amber-300">
                  {sideBLabel}
                </div>
                <div className="mt-0.5 text-[10px] text-emerald-100/60">
                  {sideMapping.left === 'B'
                    ? t('restartModal.onLeftTopEnd')
                    : t('restartModal.onRightBottomEnd')}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setScoreB((v) => Math.max(0, v - 1))}
                    aria-label={t('restartModal.decreaseScoreAria', {
                      side: sideBLabel,
                    })}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-700/70 bg-[#061814] text-amber-100 hover:border-amber-400 active:scale-95"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="font-mono text-3xl font-extrabold tabular-nums text-white">
                    {scoreB}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setScoreB((v) => Math.min(maxPoints, v + 1))
                    }
                    aria-label={t('restartModal.increaseScoreAria', {
                      side: sideBLabel,
                    })}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-400/60 bg-amber-400/20 text-amber-200 hover:bg-amber-400/30 active:scale-95"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Section 2: Side Switch & Who Serves Next */}
          <section className="rounded-2xl border border-emerald-900/70 bg-[#061814] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                  {t('restartModal.endsAndServerTitle')}
                </h3>
                <p className="mt-0.5 text-[11px] text-emerald-100/65">
                  {t('restartModal.forgottenSideSwitchHint')}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSwapSides}
                className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  sidesSwappedFromSaved
                    ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                    : 'border-emerald-500/50 bg-[#0B241E] text-emerald-200 hover:border-emerald-400'
                }`}
              >
                <ArrowLeftRight className="h-4 w-4 shrink-0" />
                {t('restartModal.swapEndsBtn')}
              </button>
            </div>

            {/* Serving Team Selection */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-emerald-100/80">
                  {t('restartModal.servingSideLabel')}
                </span>
                <span className="font-mono text-[11px] text-amber-300 tabular-nums">
                  {activeBox === 'right'
                    ? t('restartModal.evenRightBoxBadge', {
                        score: servingScore,
                      })
                    : t('restartModal.oddLeftBoxBadge', {
                        score: servingScore,
                      })}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectServerSide('A')}
                  className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition-colors sm:text-sm ${
                    servingSide === 'A'
                      ? 'border-emerald-400 bg-emerald-500/20 text-white'
                      : 'border-emerald-900/70 bg-[#0B241E] text-emerald-100/70 hover:text-white'
                  }`}
                >
                  {servingSide === 'A' && (
                    <Check className="h-4 w-4 shrink-0 text-emerald-400" />
                  )}
                  <span className="truncate">{sideALabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectServerSide('B')}
                  className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition-colors sm:text-sm ${
                    servingSide === 'B'
                      ? 'border-amber-400 bg-amber-400/20 text-white'
                      : 'border-emerald-900/70 bg-[#0B241E] text-emerald-100/70 hover:text-white'
                  }`}
                >
                  {servingSide === 'B' && (
                    <Check className="h-4 w-4 shrink-0 text-amber-400" />
                  )}
                  <span className="truncate">{sideBLabel}</span>
                </button>
              </div>
            </div>

            {/* Doubles: Exact Server & Receiver Box Controls */}
            {isDoubles && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded-xl border border-emerald-900/70 bg-[#0B241E] p-2.5 space-y-1.5">
                  <div className="text-[11px] font-semibold text-amber-300">
                    {t('restartModal.whoServesNextLabel')}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(servingSide === 'A' ? sideAPlayers : sideBPlayers).map(
                      (p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            handleSelectDoublesServer(p.id, servingSide)
                          }
                          className={`min-h-[40px] rounded-lg px-2 text-xs font-bold truncate transition-colors ${
                            activeServerId === p.id
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-[#061814] text-emerald-100/75 hover:text-white'
                          }`}
                        >
                          {p.name}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-900/70 bg-[#0B241E] p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-emerald-300">
                      {t('restartModal.receiverBoxLabel')}
                    </span>
                    <span className="truncate text-emerald-100/80 font-medium">
                      {playerById.get(activeReceiverId)?.name ?? ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSwapTeamBoxes(receivingSide)}
                    className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-800/70 bg-[#061814] px-2.5 text-xs font-semibold text-emerald-200 hover:border-emerald-500"
                  >
                    <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                    {t('restartModal.swapReceiversBtn')}
                  </button>
                </div>
              </div>
            )}

            {/* Interactive Live Mini Court Orientation Preview */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-emerald-100/70">
                <span>
                  {t('restartModal.courtTapHint')}
                </span>
                <span className="font-mono text-emerald-300/90 tabular-nums">
                  {t('setup.end1Label')} ↔ {t('setup.end2Label')}
                </span>
              </div>
              <div className="overflow-hidden rounded-xl border border-emerald-700/60 bg-[#0E5A48] p-2">
                <div className="grid grid-cols-2 border-2 border-white/80">
                  {/* Left Half */}
                  <div className="grid grid-rows-2 border-r-2 border-dashed border-white/80">
                    {renderCourtBox({
                      side: leftSide,
                      box: isDoubles ? 'left' : activeBox,
                      player: isDoubles
                        ? leftTeamBoxes.leftP
                        : activeBox === 'left'
                          ? leftSingle
                          : undefined,
                      showBottomBorder: true,
                    })}
                    {renderCourtBox({
                      side: leftSide,
                      box: isDoubles ? 'right' : activeBox,
                      player: isDoubles
                        ? leftTeamBoxes.rightP
                        : activeBox === 'right'
                          ? leftSingle
                          : undefined,
                    })}
                  </div>

                  {/* Right Half */}
                  <div className="grid grid-rows-2">
                    {renderCourtBox({
                      side: rightSide,
                      box: isDoubles ? 'right' : activeBox,
                      player: isDoubles
                        ? rightTeamBoxes.rightP
                        : activeBox === 'right'
                          ? rightSingle
                          : undefined,
                      showBottomBorder: true,
                    })}
                    {renderCourtBox({
                      side: rightSide,
                      box: isDoubles ? 'left' : activeBox,
                      player: isDoubles
                        ? rightTeamBoxes.leftP
                        : activeBox === 'left'
                          ? rightSingle
                          : undefined,
                    })}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Optional Sync Note */}
          <div>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('restartModal.notePlaceholder')}
              className="min-h-[42px] w-full rounded-xl border border-emerald-800/70 bg-[#061814] px-3.5 py-2 text-xs text-white placeholder:text-emerald-100/45 focus:border-emerald-400 focus:outline-none"
            />
          </div>
        </div>

        {/* Pinned Footer */}
        <div className="shrink-0 border-t border-emerald-900/75 bg-[#091E19] px-4 py-2.5 sm:px-5 sm:py-3">
          {hasChanges ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={onResumeUnchanged}
                className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-emerald-800/70 px-4 text-xs font-semibold text-emerald-200 hover:bg-emerald-950 sm:w-auto"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t('restartModal.keepOriginalCta')}
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 text-sm font-bold text-slate-950 hover:bg-emerald-400 active:scale-[0.98]"
              >
                <Check className="h-4 w-4 stroke-[2.5]" />
                {t('restartModal.applyAndResumeCta')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onResumeUnchanged}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 text-sm font-bold text-slate-950 hover:bg-emerald-400 active:scale-[0.98]"
            >
              <Play className="h-4 w-4 fill-current" />
              {t('restartModal.resumeAsIsCta')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
