/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnalyseModal } from './components/AnalyseModal';
import { BadmintonCourt } from './components/BadmintonCourt';
import { InAppBrowserBreakout } from './components/InAppBrowserBreakout';
import { MatchCompleteModal } from './components/MatchCompleteModal';
import { MatchSetup } from './components/MatchSetup';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PauseMenuModal } from './components/PauseMenuModal';
import {
  createInitialResultDraft,
  ResultMenuModal,
} from './components/ResultMenuModal';
import {
  IncomingSharedMatchModal,
  IncomingSharedState,
} from './components/IncomingSharedMatchModal';
import { RestartSyncModal } from './components/RestartSyncModal';
import { SaveMatchToast } from './components/SaveMatchToast';
import { ShareMatchModal } from './components/ShareMatchModal';
import { SplashScreen } from './components/SplashScreen';
import {
  GameScore,
  MatchConfig,
  MatchState,
  MatchTerminationReason,
  PauseEventMeta,
  PauseEventType,
  PauseReason,
  PauseSyncMeta,
  RallyOutcome,
  ShotRecord,
  ShotType,
  Side,
} from './types/match';
import {
  formatPauseEventMetaEnglish,
  formatPauseEventTypeLabelEnglish,
  withFaultPenaltyMeta,
} from './utils/pauseEventText';
import {
  applyManualMatchSync,
  applyRallyOutcome,
  buildTapShots,
  createInitialMatchState,
  oppositeSide,
  undoLastCompletedRally,
} from './utils/bwfEngine';
import {
  captureInitialLaunchUrl,
  detectInAppBrowser,
} from './utils/inAppBrowser';
import {
  exitImmersiveFullscreen,
  isInFullscreen,
  requestImmersiveFullscreen,
} from './utils/fullscreen';
import {
  clearSharedMatchFromUrl,
  parseSharedMatchFromLocation,
} from './utils/shareMatch';
import {
  ActiveSessionState,
  archiveMatch,
  clearActiveMatch,
  CorrectionTimingState,
  hydrateFromIndexedDB,
  loadActiveSession,
  loadArchivedMatches,
  PauseDraftState,
  requestPersistentStorage,
  ResultDraftState,
  saveActiveSession,
  saveRallyDraft,
} from './utils/storage';

function prepareRecoveredSession(loaded: ActiveSessionState): ActiveSessionState {
  if (
    loaded.viewMode === 'court' &&
    loaded.matchState &&
    !loaded.matchState.matchWinner
  ) {
    return {
      ...loaded,
      activeModal: 'restart',
      restartSource: loaded.restartSource ?? 'recovery',
    };
  }
  return loaded;
}

function getInitialSession(): {
  initial: ActiveSessionState;
  recoveredFromUpdatedAt: number | null;
} {
  const loaded = loadActiveSession();
  if (loaded) {
    return {
      initial: prepareRecoveredSession(loaded),
      recoveredFromUpdatedAt: loaded.updatedAt,
    };
  }
  return {
    initial: {
      viewMode: 'setup',
      matchState: null,
      currentShots: [],
      redoStack: [],
      correctionTiming: null,
      activeModal: 'none',
      restartSource: null,
      resultDraft: null,
      pauseDraft: null,
      updatedAt: Date.now(),
    },
    recoveredFromUpdatedAt: null,
  };
}

export default function App() {
  const [{ initial, recoveredFromUpdatedAt: initialRecoveredAt }] = useState(
    () => getInitialSession()
  );
  const [session, setSession] = useState<ActiveSessionState>(initial);
  const [recoveredFromUpdatedAt, setRecoveredFromUpdatedAt] = useState<number>(
    () => initialRecoveredAt ?? Date.now()
  );
  const sessionRef = useRef<ActiveSessionState>(session);
  sessionRef.current = session;

  const [archivedMatches, setArchivedMatches] = useState<MatchState[]>(() =>
    loadArchivedMatches()
  );
  const [archiveAnalyseTarget, setArchiveAnalyseTarget] =
    useState<MatchState | null>(null);
  const [incomingShared, setIncomingShared] =
    useState<IncomingSharedState>(null);
  const [showSplash, setShowSplash] = useState(true);
  const handleCloseSplash = useCallback(() => setShowSplash(false), []);
  const [isFullscreen, setIsFullscreen] = useState(() => isInFullscreen());
  const fullscreenOptOutRef = useRef(false);

  const rallySaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const syncFullscreen = () => {
      setIsFullscreen(isInFullscreen());
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  // Keep screen awake during an active match on the court
  const isCourtActive =
    session.viewMode === 'court' &&
    !!session.matchState &&
    !session.matchState.matchWinner;
  useEffect(() => {
    if (!isCourtActive) return;
    type WakeLockSentinelLike = { release?: () => Promise<void> };
    const navWithWakeLock = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (!navWithWakeLock.wakeLock) return;

    let sentinel: WakeLockSentinelLike | null = null;
    let released = false;

    const acquire = async () => {
      try {
        if (document.visibilityState === 'visible' && !released) {
          sentinel = await navWithWakeLock.wakeLock!.request('screen');
        }
      } catch {
        // Wake lock unavailable or denied
      }
    };

    void acquire();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      released = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (sentinel?.release) {
        void sentinel.release().catch(() => {});
      }
    };
  }, [isCourtActive]);

  // Hydrate from IndexedDB & request persistent storage when running in real browser/PWA
  useEffect(() => {
    const iab = detectInAppBrowser();
    if (!iab.isInApp) {
      void requestPersistentStorage();
    }

    let cancelled = false;
    void hydrateFromIndexedDB().then(({ session: idbSession, archivedMatches: idbArchived }) => {
      if (cancelled) return;
      if (idbArchived && idbArchived.length > 0) {
        setArchivedMatches(idbArchived);
      }
      if (
        idbSession &&
        idbSession.matchState &&
        idbSession.updatedAt > sessionRef.current.updatedAt &&
        !sessionRef.current.matchState
      ) {
        setRecoveredFromUpdatedAt(idbSession.updatedAt);
        const prepared = prepareRecoveredSession(idbSession);
        sessionRef.current = prepared;
        setSession(prepared);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Detect and open shared match links (#match=... or ?match=...) on load or hash navigation
  useEffect(() => {
    const inspectLocation = () => {
      captureInitialLaunchUrl();
      const parsed = parseSharedMatchFromLocation(
        window.location.search,
        window.location.hash
      );
      if (parsed.status === 'none') return;
      clearSharedMatchFromUrl();
      setShowSplash(false);
      if (parsed.status === 'error') {
        setIncomingShared({ kind: 'error' });
        return;
      }
      archiveMatch(parsed.matchState);
      setArchivedMatches(loadArchivedMatches());
      setIncomingShared({ kind: 'ok', matchState: parsed.matchState });
    };

    inspectLocation();
    window.addEventListener('hashchange', inspectLocation);
    return () => window.removeEventListener('hashchange', inspectLocation);
  }, []);

  const scheduleLightweightRallySave = useCallback(() => {
    if (rallySaveTimerRef.current !== null) {
      window.clearTimeout(rallySaveTimerRef.current);
    }
    rallySaveTimerRef.current = window.setTimeout(() => {
      rallySaveTimerRef.current = null;
      const cur = sessionRef.current;
      if (cur.matchState) {
        saveRallyDraft(
          cur.matchState.config.id,
          cur.currentShots,
          cur.redoStack,
          cur.updatedAt,
          cur.correctionTiming ?? null
        );
      }
    }, 700);
  }, []);

  const commitSession = useCallback(
    (
      updater: (prev: ActiveSessionState) => ActiveSessionState,
      persistMode: 'immediate' | 'deferred_rally' | 'memory_only' = 'immediate'
    ) => {
      const next = updater(sessionRef.current);
      if (next === sessionRef.current) return;
      const stamped: ActiveSessionState = {
        ...next,
        updatedAt: Date.now(),
      };
      sessionRef.current = stamped;

      if (persistMode === 'immediate') {
        if (rallySaveTimerRef.current !== null) {
          window.clearTimeout(rallySaveTimerRef.current);
          rallySaveTimerRef.current = null;
        }
        saveActiveSession(stamped);
        if (stamped.matchState?.matchWinner) {
          archiveMatch(stamped.matchState);
          setArchivedMatches(loadArchivedMatches());
        }
      } else if (persistMode === 'deferred_rally') {
        scheduleLightweightRallySave();
      }

      setSession(stamped);
    },
    [scheduleLightweightRallySave]
  );

  // Flush session immediately when app is backgrounded, receives a phone call, or unloads
  useEffect(() => {
    const flushNow = () => {
      if (rallySaveTimerRef.current !== null) {
        window.clearTimeout(rallySaveTimerRef.current);
        rallySaveTimerRef.current = null;
      }
      saveActiveSession(sessionRef.current);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushNow();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', flushNow);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', flushNow);
      if (rallySaveTimerRef.current !== null) {
        window.clearTimeout(rallySaveTimerRef.current);
      }
    };
  }, []);

  const handleStartMatch = useCallback(
    (config: MatchConfig) => {
      fullscreenOptOutRef.current = false;
      void requestImmersiveFullscreen();
      const initialMatch = createInitialMatchState(config);
      commitSession(() => ({
        viewMode: 'court',
        matchState: initialMatch,
        currentShots: [],
        redoStack: [],
        correctionTiming: null,
        activeModal: 'none',
        restartSource: null,
        resultDraft: null,
        pauseDraft: null,
        updatedAt: Date.now(),
      }));
    },
    [commitSession]
  );

  const handleResumeMatch = useCallback(() => {
    fullscreenOptOutRef.current = false;
    void requestImmersiveFullscreen();
    commitSession((prev) => {
      if (!prev.matchState) return prev;
      return {
        ...prev,
        viewMode: 'court',
        activeModal: 'none',
        restartSource: null,
        pauseDraft: null,
      };
    });
  }, [commitSession]);

  const handleOpenRestartFromSetup = useCallback(() => {
    setRecoveredFromUpdatedAt(sessionRef.current.updatedAt);
    commitSession((prev) => {
      if (!prev.matchState) return prev;
      return {
        ...prev,
        viewMode: 'court',
        activeModal: 'restart',
        restartSource: 'setup',
        pauseDraft: null,
      };
    });
  }, [commitSession]);

  const handleOpenRestartFromPause = useCallback(() => {
    setRecoveredFromUpdatedAt(sessionRef.current.updatedAt);
    commitSession((prev) => {
      if (!prev.matchState) return prev;
      return {
        ...prev,
        activeModal: 'restart',
        restartSource: 'pause',
        pauseDraft: null,
      };
    });
  }, [commitSession]);

  const handleResumeUnchangedFromRestart = useCallback(() => {
    if (!fullscreenOptOutRef.current) {
      void requestImmersiveFullscreen();
    }
    commitSession((prev) => ({
      ...prev,
      activeModal: 'none',
      restartSource: null,
    }));
  }, [commitSession]);

  const handleDiscardInProgressShots = useCallback(() => {
    commitSession((prev) => ({
      ...prev,
      currentShots: [],
      redoStack: [],
      correctionTiming: null,
    }));
  }, [commitSession]);

  const handleApplyManualSync = useCallback(
    (params: {
      currentGame: number;
      scoreA: number;
      scoreB: number;
      completedGames: GameScore[];
      sideMapping: { left: Side; right: Side };
      servingSide: Side;
      teamABoxes: { right: string; left: string };
      teamBBoxes: { right: string; left: string };
      detailSummary: string;
      syncMeta?: PauseSyncMeta;
      note?: string;
      toastTypeLabel?: string;
    }) => {
      if (!fullscreenOptOutRef.current) {
        void requestImmersiveFullscreen();
      }
      commitSession((prev) => {
        if (!prev.matchState) return prev;
        const syncedMatch = applyManualMatchSync(prev.matchState, params);
        return {
          ...prev,
          matchState: syncedMatch,
          currentShots: [],
          redoStack: [],
          correctionTiming: null,
          activeModal: 'none',
          restartSource: null,
          pauseDraft: null,
          resultDraft: null,
        };
      });
    },
    [commitSession]
  );

  const handleRegisterTap = useCallback(
    (
      courtX: number,
      courtY: number,
      now: number
    ): { ghostCount: number; autoCorrected: boolean; ignored: boolean } => {
      const cur = sessionRef.current;
      if (!cur.matchState) {
        return { ghostCount: 0, autoCorrected: false, ignored: false };
      }

      let tapTimestamp = now;
      let disableGhostFill = false;
      let nextCorrectionTiming: CorrectionTimingState | null =
        cur.correctionTiming ?? null;

      if (nextCorrectionTiming) {
        disableGhostFill = true;
        if (nextCorrectionTiming.remainingTimestamps.length > 0) {
          tapTimestamp = nextCorrectionTiming.remainingTimestamps[0];
          nextCorrectionTiming = {
            remainingTimestamps: nextCorrectionTiming.remainingTimestamps.slice(1),
            lastRealTapAt: now,
          };
        } else {
          const prevShot = cur.currentShots[cur.currentShots.length - 1];
          const delta =
            nextCorrectionTiming.lastRealTapAt !== null
              ? Math.max(1, now - nextCorrectionTiming.lastRealTapAt)
              : 0;
          tapTimestamp = prevShot ? prevShot.timestamp + delta : now;
          nextCorrectionTiming = {
            remainingTimestamps: [],
            lastRealTapAt: now,
          };
        }
      } else if (cur.redoStack.length > 0) {
        const undoneTimestamps: number[] = [];
        for (let i = cur.redoStack.length - 1; i >= 0; i--) {
          const grp = cur.redoStack[i];
          for (let j = 0; j < grp.length; j++) {
            undoneTimestamps.push(grp[j].timestamp);
          }
        }
        // If only a single serve was undone back to an empty court, start a fresh rally
        if (cur.currentShots.length > 0 || undoneTimestamps.length >= 2) {
          disableGhostFill = true;
          tapTimestamp = undoneTimestamps[0] ?? now;
          nextCorrectionTiming = {
            remainingTimestamps: undoneTimestamps.slice(1),
            lastRealTapAt: now,
          };
        }
      }

      const prevShot = cur.currentShots[cur.currentShots.length - 1];
      if (prevShot && tapTimestamp <= prevShot.timestamp) {
        tapTimestamp = prevShot.timestamp + 1;
      }

      const result = buildTapShots(
        cur.matchState,
        cur.currentShots,
        courtX,
        courtY,
        tapTimestamp,
        { disableGhostFill }
      );
      if (result.ignored || result.addedShots.length === 0) {
        return {
          ghostCount: 0,
          autoCorrected: false,
          ignored: true,
        };
      }
      commitSession(
        (prev) => ({
          ...prev,
          currentShots: [...prev.currentShots, ...result.addedShots],
          redoStack: [],
          correctionTiming: nextCorrectionTiming,
        }),
        'deferred_rally'
      );
      return {
        ghostCount: result.ghostCount,
        autoCorrected: result.autoCorrected,
        ignored: false,
      };
    },
    [commitSession]
  );

  const handleUpdateLastShotPosition = useCallback(
    (x: number, y: number) => {
      commitSession((prev) => {
        if (prev.currentShots.length === 0) return prev;
        const updated = [...prev.currentShots];
        const lastIdx = updated.length - 1;
        updated[lastIdx] = {
          ...updated[lastIdx],
          x,
          y,
          isAutoCorrected: false,
        };
        return {
          ...prev,
          currentShots: updated,
        };
      }, 'memory_only');
    },
    [commitSession]
  );

  const handleUndoShot = useCallback(() => {
    const cur = sessionRef.current;
    if (cur.currentShots.length > 0) {
      commitSession((prev) => {
        if (prev.currentShots.length === 0) return prev;
        const lastGroupId =
          prev.currentShots[prev.currentShots.length - 1].actionGroupId;
        const removedGroup = prev.currentShots.filter(
          (s) => s.actionGroupId === lastGroupId
        );
        const remaining = prev.currentShots.filter(
          (s) => s.actionGroupId !== lastGroupId
        );
        const nextCorrectionTiming = prev.correctionTiming
          ? {
              ...prev.correctionTiming,
              remainingTimestamps: [
                ...removedGroup.map((s) => s.timestamp),
                ...prev.correctionTiming.remainingTimestamps,
              ],
            }
          : null;
        return {
          ...prev,
          currentShots: remaining,
          redoStack: [...prev.redoStack, removedGroup],
          correctionTiming: nextCorrectionTiming,
        };
      }, 'deferred_rally');
      return;
    }

    if (cur.matchState && cur.matchState.rallies.length > 0) {
      commitSession((prev) => {
        if (!prev.matchState || prev.matchState.rallies.length === 0) {
          return prev;
        }
        const lastRally =
          prev.matchState.rallies[prev.matchState.rallies.length - 1];
        return {
          ...prev,
          matchState: undoLastCompletedRally(prev.matchState),
          currentShots: lastRally.shots.map((s) => ({ ...s })),
          redoStack: [],
          correctionTiming: null,
        };
      }, 'immediate');
    }
  }, [commitSession]);

  const handleRedoShot = useCallback(() => {
    commitSession((prev) => {
      if (prev.redoStack.length === 0) return prev;
      const groupToRestore = prev.redoStack[prev.redoStack.length - 1];
      const nextCorrectionTiming = prev.correctionTiming
        ? {
            ...prev.correctionTiming,
            remainingTimestamps: prev.correctionTiming.remainingTimestamps.slice(
              groupToRestore.length
            ),
          }
        : null;
      return {
        ...prev,
        currentShots: [...prev.currentShots, ...groupToRestore],
        redoStack: prev.redoStack.slice(0, -1),
        correctionTiming: nextCorrectionTiming,
      };
    }, 'deferred_rally');
  }, [commitSession]);

  const handleOpenResultMenu = useCallback(() => {
    commitSession((prev) => {
      if (!prev.matchState) return prev;
      return {
        ...prev,
        activeModal: 'result',
        resultDraft: createInitialResultDraft(
          prev.matchState,
          prev.currentShots
        ),
      };
    });
  }, [commitSession]);

  const handleResultDraftChange = useCallback(
    (draft: ResultDraftState) => {
      commitSession((prev) => ({
        ...prev,
        resultDraft: draft,
      }));
    },
    [commitSession]
  );

  const handleCancelResultMenu = useCallback(() => {
    commitSession((prev) => ({
      ...prev,
      activeModal: 'none',
      resultDraft: null,
    }));
  }, [commitSession]);

  const handleOpenPauseMenu = useCallback(() => {
    commitSession((prev) => ({
      ...prev,
      activeModal: 'pause',
      pauseDraft: {
        subView: 'menu',
        timerStartedAt: null,
        openedAt: Date.now(),
        selectedCleaning: false,
        selectedShuttleChange: false,
        selectedOther: false,
        otherNote: '',
      },
    }));
  }, [commitSession]);

  const handlePauseDraftChange = useCallback(
    (draft: PauseDraftState) => {
      commitSession((prev) => ({
        ...prev,
        pauseDraft: draft,
      }));
    },
    [commitSession]
  );

  const handleClosePauseMenu = useCallback(() => {
    if (!fullscreenOptOutRef.current) {
      void requestImmersiveFullscreen();
    }
    commitSession((prev) => ({
      ...prev,
      activeModal: 'none',
      pauseDraft: null,
    }));
  }, [commitSession]);

  const handleOpenMatchSettings = useCallback(() => {
    commitSession((prev) => {
      if (!prev.matchState) return prev;
      return { ...prev, activeModal: 'settings' };
    });
  }, [commitSession]);

  const handleCancelMatchSettings = useCallback(() => {
    commitSession((prev) => {
      if (!prev.matchState) return prev;
      return { ...prev, activeModal: 'pause' };
    });
  }, [commitSession]);

  const handleSaveMatchSettings = useCallback(
    (config: MatchConfig) => {
      commitSession((prev) => {
        if (!prev.matchState) return prev;
        return {
          ...prev,
          activeModal: 'pause',
          matchState: { ...prev.matchState, config },
        };
      });
    },
    [commitSession]
  );

  const handleToggleFullscreen = useCallback(() => {
    if (isInFullscreen()) {
      fullscreenOptOutRef.current = true;
      void exitImmersiveFullscreen();
    } else {
      fullscreenOptOutRef.current = false;
      void requestImmersiveFullscreen();
    }
  }, []);

  const handleOpenAnalyse = useCallback(() => {
    commitSession((prev) => ({
      ...prev,
      activeModal: 'analyse',
      pauseDraft: prev.activeModal === 'pause' ? prev.pauseDraft : null,
    }));
  }, [commitSession]);

  const handleCloseAnalyse = useCallback(() => {
    commitSession((prev) => ({
      ...prev,
      activeModal: prev.pauseDraft ? 'pause' : 'none',
    }));
  }, [commitSession]);

  const handleConfirmRally = useCallback(
    (params: {
      outcome: RallyOutcome;
      finishingShotType: ShotType | null;
      isBackhand: boolean;
      isDeception: boolean;
      winningSide: Side | null;
      finishingPlayerId: string | null;
    }) => {
      commitSession((prev) => {
        if (!prev.matchState) return prev;
        const nextMatch = applyRallyOutcome(
          prev.matchState,
          prev.currentShots,
          params.outcome,
          params.finishingShotType,
          params.isBackhand,
          params.isDeception,
          params.winningSide,
          params.finishingPlayerId
        );
        const interval = !nextMatch.matchWinner
          ? nextMatch.pendingInterval
          : null;
        const cleanedMatch = nextMatch.pendingInterval
          ? { ...nextMatch, pendingInterval: null }
          : nextMatch;

        return {
          ...prev,
          matchState: cleanedMatch,
          currentShots: [],
          redoStack: [],
          correctionTiming: null,
          activeModal: interval ? 'pause' : 'none',
          resultDraft: null,
          pauseDraft: interval
            ? {
                subView: 'menu',
                timerStartedAt: null,
                openedAt: Date.now(),
                selectedCleaning: false,
                selectedShuttleChange: false,
                selectedOther: false,
                selectedInterval: true,
                otherNote: '',
                countdownDurationSec: interval.durationSeconds,
                intervalKind: interval.kind,
                intervalGameNumber: interval.gameNumber,
                intervalNextGameNumber: interval.nextGameNumber,
                intervalPoints: interval.pointsAtInterval,
                intervalChangeOfEnds: interval.changeOfEnds,
              }
            : null,
        };
      });
    },
    [commitSession]
  );

  const handleLogPauseEvent = useCallback(
    (
      type: PauseEventType,
      detail: string,
      durationMs?: number,
      options?: {
        reasons?: PauseReason[];
        meta?: PauseEventMeta;
        note?: string;
        toastTypeLabel?: string;
        incrementShuttle?: boolean;
        closePauseMenu?: boolean;
        changeOfEnds?: boolean;
        playerId?: string;
        playerName?: string;
        faultPenalty?: boolean;
        terminateMatch?: {
          reason: MatchTerminationReason;
          playerId: string;
          playerName: string;
          offendingSide: Side;
        };
      }
    ) => {
      if (options?.closePauseMenu && !fullscreenOptOutRef.current) {
        void requestImmersiveFullscreen();
      }
      commitSession((prev) => {
        if (!prev.matchState) return prev;
        const nextShuttlesUsed = options?.incrementShuttle
          ? prev.matchState.shuttlesUsed + 1
          : prev.matchState.shuttlesUsed;
        const pauseId = `pause_${Date.now()}`;
        const term = options?.terminateMatch;

        // Red Card (Fault Misconduct): +1 point and serve to the opposing side, player continues playing
        let baseMatch = prev.matchState;
        let triggeredInterval: MatchState['pendingInterval'] = null;
        let faultPenaltyApplied = false;
        let faultEndsSwitched = false;
        let nextMeta = options?.meta;
        let detailWithPenalty = detail;

        if (!term && options?.faultPenalty && options.playerId) {
          const faultPlayer = prev.matchState.config.players.find(
            (p) => p.id === options.playerId
          );
          if (faultPlayer) {
            const penalizedMatch = applyRallyOutcome(
              prev.matchState,
              [],
              'FAULT',
              null,
              false,
              false,
              oppositeSide(faultPlayer.side),
              faultPlayer.id
            );
            triggeredInterval = !penalizedMatch.matchWinner
              ? penalizedMatch.pendingInterval
              : null;
            faultEndsSwitched =
              penalizedMatch.sideMapping.left !==
              prev.matchState.sideMapping.left;
            baseMatch = penalizedMatch.pendingInterval
              ? { ...penalizedMatch, pendingInterval: null }
              : penalizedMatch;
            faultPenaltyApplied = true;
            nextMeta = withFaultPenaltyMeta(nextMeta);
            detailWithPenalty = nextMeta
              ? formatPauseEventMetaEnglish(nextMeta, {
                  note: options?.note,
                  fallbackPlayerId: options?.playerId,
                  fallbackPlayerName: options?.playerName,
                })
              : `${detail} (+1 pt)`;
          }
        }

        const afterRallyNumber =
          baseMatch.rallies[baseMatch.rallies.length - 1]?.rallyNumber ?? 0;
        const winningSide = term
          ? oppositeSide(term.offendingSide)
          : baseMatch.matchWinner;
        const didChangeEnds =
          Boolean(options?.changeOfEnds) || faultEndsSwitched;
        if (
          faultEndsSwitched &&
          nextMeta &&
          (nextMeta.kind === 'umpire' || nextMeta.kind === 'combined')
        ) {
          nextMeta = { ...nextMeta, changeOfEnds: true };
          detailWithPenalty = formatPauseEventMetaEnglish(nextMeta, {
            note: options?.note,
            fallbackPlayerId: options?.playerId,
            fallbackPlayerName: options?.playerName,
          });
        }

        const nextModal = triggeredInterval
          ? 'pause'
          : options?.closePauseMenu
            ? 'none'
            : prev.activeModal;
        const nextPauseDraft: PauseDraftState | null = triggeredInterval
          ? {
              subView: 'menu',
              timerStartedAt: null,
              openedAt: Date.now(),
              selectedCleaning: false,
              selectedShuttleChange: false,
              selectedOther: false,
              selectedInterval: true,
              otherNote: '',
              countdownDurationSec: triggeredInterval.durationSeconds,
              intervalKind: triggeredInterval.kind,
              intervalGameNumber: triggeredInterval.gameNumber,
              intervalNextGameNumber: triggeredInterval.nextGameNumber,
              intervalPoints: triggeredInterval.pointsAtInterval,
              intervalChangeOfEnds: triggeredInterval.changeOfEnds,
            }
          : options?.closePauseMenu
            ? null
            : prev.pauseDraft;

        const newPauseEvent = {
          id: pauseId,
          type,
          reasons: options?.reasons,
          detail: detailWithPenalty,
          meta: nextMeta,
          note: options?.note,
          changeOfEnds: didChangeEnds || undefined,
          playerId: options?.playerId,
          playerName: options?.playerName,
          gameNumber: baseMatch.currentGame,
          afterRallyNumber,
          scoreAtEvent: {
            A: baseMatch.scoreA,
            B: baseMatch.scoreB,
          },
          timestamp: Date.now(),
          durationMs,
        };
        const englishToastType =
          formatPauseEventTypeLabelEnglish(newPauseEvent);

        return {
          ...prev,
          activeModal: nextModal,
          pauseDraft: nextPauseDraft,
          currentShots: faultPenaltyApplied ? [] : prev.currentShots,
          redoStack: faultPenaltyApplied ? [] : prev.redoStack,
          correctionTiming: faultPenaltyApplied
            ? null
            : (prev.correctionTiming ?? null),
          matchState: {
            ...baseMatch,
            shuttlesUsed: nextShuttlesUsed,
            matchWinner: winningSide,
            termination: term
              ? {
                  reason: term.reason,
                  playerId: term.playerId,
                  playerName: term.playerName,
                  offendingSide: term.offendingSide,
                  winningSide: oppositeSide(term.offendingSide),
                  pauseEventId: pauseId,
                  previousMatchWinner: prev.matchState.matchWinner,
                }
              : baseMatch.termination,
            pauseEvents: [...baseMatch.pauseEvents, newPauseEvent],
            lastEndsSwitchMessage: `${englishToastType}: ${detailWithPenalty}`,
            lastEvent: {
              key: 'engineEvents.pauseEventToast',
              params: { pauseEventId: pauseId },
            },
          },
        };
      });
    },
    [commitSession]
  );

  const handleIncrementShuttle = useCallback(() => {
    commitSession((prev) => {
      if (!prev.matchState) return prev;
      return {
        ...prev,
        matchState: {
          ...prev.matchState,
          shuttlesUsed: prev.matchState.shuttlesUsed + 1,
        },
      };
    });
  }, [commitSession]);

  const handleUndoLastRally = useCallback(() => {
    commitSession((prev) => {
      if (!prev.matchState) return prev;
      return {
        ...prev,
        matchState: undoLastCompletedRally(prev.matchState),
      };
    });
  }, [commitSession]);

  const handleEndMatchToSetup = useCallback(() => {
    fullscreenOptOutRef.current = false;
    void exitImmersiveFullscreen();
    commitSession((prev) => {
      if (prev.matchState && prev.matchState.rallies.length > 0) {
        archiveMatch(prev.matchState);
        setArchivedMatches(loadArchivedMatches());
      }
      const isFinished = !!prev.matchState?.matchWinner;
      if (isFinished) {
        clearActiveMatch();
      }
      return {
        ...prev,
        viewMode: 'setup',
        matchState: isFinished ? null : prev.matchState,
        currentShots: isFinished ? [] : prev.currentShots,
        redoStack: isFinished ? [] : prev.redoStack,
        correctionTiming: isFinished ? null : prev.correctionTiming ?? null,
        activeModal: 'none',
        resultDraft: null,
        pauseDraft: null,
      };
    });
  }, [commitSession]);

  const handleImportMatchToArchive = useCallback((imported: MatchState) => {
    archiveMatch(imported);
    setArchivedMatches(loadArchivedMatches());
  }, []);

  const handleLoadImportedMatchAsActive = useCallback(
    (imported: MatchState) => {
      fullscreenOptOutRef.current = false;
      void requestImmersiveFullscreen();
      setRecoveredFromUpdatedAt(Date.now());
      commitSession(() => ({
        viewMode: 'court',
        matchState: imported,
        currentShots: [],
        redoStack: [],
        correctionTiming: null,
        activeModal: imported.matchWinner ? 'none' : 'restart',
        restartSource: 'recovery',
        resultDraft: null,
        pauseDraft: null,
        updatedAt: Date.now(),
      }));
    },
    [commitSession]
  );

  const {
    viewMode,
    matchState,
    currentShots,
    redoStack,
    activeModal,
    restartSource,
    resultDraft,
    pauseDraft,
  } = session;

  const isResultOpen = activeModal === 'result';
  const isPauseOpen = activeModal === 'pause';
  const isAnalyseOpen = activeModal === 'analyse';
  const isRestartOpen = activeModal === 'restart';
  const isMatchSettingsOpen = activeModal === 'settings';

  return (
    <>
      {viewMode === 'setup' || !matchState ? (
        <>
          <MatchSetup
            existingActiveMatch={matchState}
            archivedMatches={archivedMatches}
            isSplashVisible={showSplash}
            suppressAutoHelp={Boolean(incomingShared)}
            onStartMatch={handleStartMatch}
            onResumeMatch={handleResumeMatch}
            onOpenRestartSync={handleOpenRestartFromSetup}
            onOpenArchiveAnalyse={(m) => setArchiveAnalyseTarget(m)}
            onImportMatchToArchive={handleImportMatchToArchive}
            onLoadImportedMatchAsActive={handleLoadImportedMatchAsActive}
          />
        </>
      ) : (
        <>
          <BadmintonCourt
            matchState={matchState}
            currentShots={currentShots}
            redoStack={redoStack}
            isModalOpen={
              showSplash ||
              isResultOpen ||
              isPauseOpen ||
              isAnalyseOpen ||
              isRestartOpen ||
              isMatchSettingsOpen ||
              !!matchState.matchWinner
            }
            onRegisterTap={handleRegisterTap}
            onUpdateLastShotPosition={handleUpdateLastShotPosition}
            onUndoShot={handleUndoShot}
            onRedoShot={handleRedoShot}
            onOpenResultMenu={handleOpenResultMenu}
            onOpenPauseMenu={handleOpenPauseMenu}
          />

          <ResultMenuModal
            isOpen={isResultOpen}
            matchState={matchState}
            shots={currentShots}
            draft={resultDraft}
            onDraftChange={handleResultDraftChange}
            onCancel={handleCancelResultMenu}
            onConfirm={handleConfirmRally}
          />

          <PauseMenuModal
            isOpen={isPauseOpen}
            matchState={matchState}
            draft={pauseDraft}
            onDraftChange={handlePauseDraftChange}
            onClose={handleClosePauseMenu}
            onOpenAnalyse={handleOpenAnalyse}
            onOpenRestartSync={handleOpenRestartFromPause}
            onLogPauseEvent={handleLogPauseEvent}
            onIncrementShuttle={handleIncrementShuttle}
            onOpenSettings={handleOpenMatchSettings}
            onEndMatchToSetup={handleEndMatchToSetup}
            isFullscreen={isFullscreen}
            onToggleFullscreen={handleToggleFullscreen}
          />

          <RestartSyncModal
            isOpen={isRestartOpen}
            matchState={matchState}
            source={restartSource ?? 'pause'}
            inProgressShotsCount={currentShots.length}
            lastUpdatedAt={recoveredFromUpdatedAt}
            onResumeUnchanged={handleResumeUnchangedFromRestart}
            onDiscardInProgressShots={handleDiscardInProgressShots}
            onApplySync={handleApplyManualSync}
          />

          <AnalyseModal
            isOpen={isAnalyseOpen}
            matchState={matchState}
            onClose={handleCloseAnalyse}
          />

          <MatchCompleteModal
            matchState={matchState}
            onOpenAnalyse={handleOpenAnalyse}
            onUndoLastRally={handleUndoLastRally}
            onStartNewMatch={handleEndMatchToSetup}
          />

          {isMatchSettingsOpen && (
            <MatchSetup
              mode="active-match-settings"
              existingActiveMatch={matchState}
              archivedMatches={[]}
              onSaveActiveMatch={handleSaveMatchSettings}
              onCancelActiveMatch={handleCancelMatchSettings}
            />
          )}
        </>
      )}

      {archiveAnalyseTarget && (
        <AnalyseModal
          isOpen={true}
          matchState={archiveAnalyseTarget}
          onClose={() => setArchiveAnalyseTarget(null)}
        />
      )}
      <IncomingSharedMatchModal
        incoming={incomingShared}
        hasActiveUnfinishedMatch={
          !!matchState && !matchState.matchWinner
        }
        onClose={() => setIncomingShared(null)}
        onAnalyse={(m) => {
          setIncomingShared(null);
          setArchiveAnalyseTarget(m);
        }}
        onResumeOnCourt={(m) => {
          setIncomingShared(null);
          handleLoadImportedMatchAsActive(m);
        }}
      />
      <ShareMatchModal />
      <OfflineIndicator />
      <SaveMatchToast />
      <InAppBrowserBreakout />
      {showSplash && <SplashScreen onComplete={handleCloseSplash} />}
    </>
  );
}
