import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { MatchState, PauseEventType, ShotRecord } from '../types/match';
import {
  CENTER_Y,
  COURT_LENGTH,
  COURT_WIDTH,
  getActiveServiceInfo,
  getMatchCategoryDisplay,
  getPlayerScreenPlacements,
  getSideForHalf,
  LEFT_DOUBLES_LONG_X,
  LEFT_SHORT_SERVICE_X,
  NET_X,
  PORTRAIT_VIEWBOX_H,
  PORTRAIT_VIEWBOX_W,
  PORTRAIT_VIEWBOX_X,
  PORTRAIT_VIEWBOX_Y,
  RIGHT_DOUBLES_LONG_X,
  RIGHT_SHORT_SERVICE_X,
  SINGLES_BOTTOM_Y,
  SINGLES_TOP_Y,
  VIEWBOX_H,
  VIEWBOX_W,
  VIEWBOX_X,
  VIEWBOX_Y,
} from '../utils/bwfEngine';
import {
  formatPauseEventDetail,
  formatPauseEventTypeLabel,
} from '../utils/pauseEventText';

interface BadmintonCourtProps {
  matchState: MatchState;
  currentShots: ShotRecord[];
  redoStack: ShotRecord[][];
  isModalOpen: boolean;
  onRegisterTap: (
    courtX: number,
    courtY: number,
    now: number
  ) => { ghostCount: number; autoCorrected: boolean; ignored: boolean };
  onUpdateLastShotPosition: (x: number, y: number) => void;
  onUndoShot: () => void;
  onRedoShot: () => void;
  onOpenResultMenu: () => void;
  onOpenPauseMenu: () => void;
}

interface ActiveGesture {
  pointerId: number;
  pointerType: string;
  downAt: number;
  lastActivityAt: number;
  startedOnLastShot: boolean;
  startClientX: number;
  startClientY: number;
  lastClientX: number;
  lastClientY: number;
  startCourtX: number;
  startCourtY: number;
  lastCourtX: number;
  lastCourtY: number;
  mode: 'pending' | 'dragging_end';
  timerId: number | null;
}

export const BadmintonCourt: React.FC<BadmintonCourtProps> = ({
  matchState,
  currentShots,
  redoStack,
  isModalOpen,
  onRegisterTap,
  onUpdateLastShotPosition,
  onUndoShot,
  onRedoShot,
  onOpenResultMenu,
  onOpenPauseMenu,
}) => {
  const { t, tList } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gesturesRef = useRef<Map<number, ActiveGesture>>(new Map());
  const shotsCountRef = useRef<number>(currentShots.length);
  shotsCountRef.current = currentShots.length;
  const currentShotsRef = useRef<ShotRecord[]>(currentShots);
  currentShotsRef.current = currentShots;
  const isModalOpenRef = useRef<boolean>(isModalOpen);
  isModalOpenRef.current = isModalOpen;
  const suppressContextMenuUntilRef = useRef<number>(0);

  const [viewport, setViewport] = useState<{ width: number; height: number }>(
    () => ({
      width: typeof window !== 'undefined' ? window.innerWidth : 1024,
      height: typeof window !== 'undefined' ? window.innerHeight : 768,
    })
  );

  const [isDraggingEnd, setIsDraggingEnd] = useState(false);
  const [dragCoords, setDragCoords] = useState<{ x: number; y: number } | null>(
    null
  );
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  // Track exact container size so court always adapts to device orientation & fills 100%
  useEffect(() => {
    const updateSize = () => {
      const target = svgRef.current ?? containerRef.current;
      if (target) {
        const rect = target.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setViewport({ width: rect.width, height: rect.height });
          return;
        }
      }
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };

    updateSize();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => updateSize());
      if (svgRef.current) ro.observe(svgRef.current);
      if (containerRef.current) ro.observe(containerRef.current);
    }
    window.addEventListener('resize', updateSize);
    window.addEventListener('orientationchange', updateSize);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('orientationchange', updateSize);
    };
  }, []);

  const isPortrait = viewport.height > viewport.width;

  const vbX = isPortrait ? PORTRAIT_VIEWBOX_X : VIEWBOX_X;
  const vbY = isPortrait ? PORTRAIT_VIEWBOX_Y : VIEWBOX_Y;
  const vbW = isPortrait ? PORTRAIT_VIEWBOX_W : VIEWBOX_W;
  const vbH = isPortrait ? PORTRAIT_VIEWBOX_H : VIEWBOX_H;

  // Aspect-ratio compensation so text, shot circles & icons never look stretched
  // even when preserveAspectRatio="none" fills 100% of any screen shape.
  const { compX, compY } = useMemo(() => {
    const pxPerX = Math.max(0.01, viewport.width / vbW);
    const pxPerY = Math.max(0.01, viewport.height / vbH);
    const uniformPx = Math.sqrt(pxPerX * pxPerY);
    return {
      compX: uniformPx / pxPerX,
      compY: uniformPx / pxPerY,
    };
  }, [viewport.width, viewport.height, vbW, vbH]);

  const toScreen = useCallback(
    (courtX: number, courtY: number): { x: number; y: number } => {
      if (!isPortrait) {
        return { x: courtX, y: courtY };
      }
      // 90° clockwise rotation: canonical left half -> top half, right half -> bottom half
      return {
        x: COURT_WIDTH - courtY,
        y: courtX,
      };
    },
    [isPortrait]
  );

  const showFeedback = useCallback((msg: string) => {
    setFeedbackBanner(msg);
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedbackBanner(null);
    }, 1600);
  }, []);

  useEffect(() => {
    if (matchState.lastEvent) {
      let params = matchState.lastEvent.params;
      if (matchState.lastEvent.key === 'engineEvents.pauseEventToast') {
        const pauseEventId =
          typeof params?.pauseEventId === 'string'
            ? params.pauseEventId
            : undefined;
        const matchedPause = pauseEventId
          ? matchState.pauseEvents.find((p) => p.id === pauseEventId)
          : undefined;
        if (matchedPause) {
          const playersById = new Map(
            matchState.config.players.map((p) => [p.id, p])
          );
          const localizedType = formatPauseEventTypeLabel(matchedPause, t);
          const baseDetail = formatPauseEventDetail(
            matchedPause,
            t,
            tList,
            playersById
          );
          const note = matchedPause.note?.trim() || '';
          const localizedDetail =
            note && baseDetail && baseDetail !== note
              ? `${baseDetail} — ${note}`
              : baseDetail || note;
          params = { type: localizedType, detail: localizedDetail };
        } else if (params?.type) {
          const typeMap: Record<PauseEventType, string> = {
            'Umpire Call': t('pauseModal.umpireCall'),
            Cleaning: t('pauseModal.cleaning'),
            'Shuttle Change': t('pauseModal.shuttleChange'),
            'Video Call': t('pauseModal.videoCall'),
            Interval: t('pauseModal.intervalLabel'),
            Sync: t('pauseModal.syncLabel'),
            Other: t('pauseModal.other'),
            Combined: t('analyseModal.rallyList.pauseRowBadge'),
          };
          const mappedType =
            typeMap[params.type as PauseEventType] ?? String(params.type);
          params = { ...params, type: mappedType };
        }
      }
      showFeedback(t(matchState.lastEvent.key, params));
    } else if (matchState.lastEndsSwitchMessage) {
      showFeedback(matchState.lastEndsSwitchMessage);
    }
  }, [
    matchState.lastEvent,
    matchState.lastEndsSwitchMessage,
    matchState.pauseEvents,
    matchState.config.players,
    matchState.rallies.length,
    showFeedback,
    t,
    tList,
  ]);

  const cancelAllGestures = useCallback(() => {
    let wasDragging = false;
    gesturesRef.current.forEach((g) => {
      if (g.timerId !== null) {
        window.clearTimeout(g.timerId);
        g.timerId = null;
      }
      if (g.mode === 'dragging_end') {
        wasDragging = true;
      }
    });
    gesturesRef.current.clear();
    if (wasDragging) {
      setIsDraggingEnd(false);
      setDragCoords(null);
    }
  }, []);

  useEffect(() => {
    if (isModalOpen) {
      cancelAllGestures();
    }
  }, [isModalOpen, cancelAllGestures]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        cancelAllGestures();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', cancelAllGestures);
    window.addEventListener('pagehide', cancelAllGestures);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', cancelAllGestures);
      window.removeEventListener('pagehide', cancelAllGestures);
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      gesturesRef.current.forEach((g) => {
        if (g.timerId !== null) {
          window.clearTimeout(g.timerId);
        }
      });
      gesturesRef.current.clear();
    };
  }, [cancelAllGestures]);

  // Block native mobile long-press / image callout menus on the court surface
  // (and briefly after long-press release when Outcome/Pause modal opens).
  useEffect(() => {
    const container = containerRef.current;

    const handleContextMenu = (e: Event) => {
      const target = e.target as Node | null;
      const onCourt = Boolean(container && target && container.contains(target));
      if (
        onCourt ||
        gesturesRef.current.size > 0 ||
        Date.now() < suppressContextMenuUntilRef.current
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const handleCourtTouch = (e: TouchEvent) => {
      if (!isModalOpenRef.current) {
        e.preventDefault();
      }
    };

    const handleCourtSelectOrDrag = (e: Event) => {
      e.preventDefault();
    };

    window.addEventListener('contextmenu', handleContextMenu, {
      capture: true,
      passive: false,
    });
    if (container) {
      container.addEventListener('touchstart', handleCourtTouch, {
        passive: false,
      });
      container.addEventListener('touchmove', handleCourtTouch, {
        passive: false,
      });
      container.addEventListener('selectstart', handleCourtSelectOrDrag);
      container.addEventListener('dragstart', handleCourtSelectOrDrag);
    }

    return () => {
      window.removeEventListener('contextmenu', handleContextMenu, {
        capture: true,
      });
      if (container) {
        container.removeEventListener('touchstart', handleCourtTouch);
        container.removeEventListener('touchmove', handleCourtTouch);
        container.removeEventListener('selectstart', handleCourtSelectOrDrag);
        container.removeEventListener('dragstart', handleCourtSelectOrDrag);
      }
    };
  }, []);

  const clientToCourt = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const svg = svgRef.current;
      let svgX = NET_X;
      let svgY = CENTER_Y;

      if (svg) {
        let usedCtm = false;
        try {
          const ctm = svg.getScreenCTM();
          if (ctm) {
            const pt = svg.createSVGPoint();
            pt.x = clientX;
            pt.y = clientY;
            const transformed = pt.matrixTransform(ctm.inverse());
            if (
              Number.isFinite(transformed.x) &&
              Number.isFinite(transformed.y)
            ) {
              svgX = transformed.x;
              svgY = transformed.y;
              usedCtm = true;
            }
          }
        } catch {
          usedCtm = false;
        }
        if (!usedCtm) {
          const rect = svg.getBoundingClientRect();
          svgX = vbX + ((clientX - rect.left) / Math.max(1, rect.width)) * vbW;
          svgY = vbY + ((clientY - rect.top) / Math.max(1, rect.height)) * vbH;
        }
      }

      if (!isPortrait) {
        return { x: svgX, y: svgY };
      }
      // Inverse of 90° clockwise rotation
      return {
        x: svgY,
        y: COURT_WIDTH - svgX,
      };
    },
    [isPortrait, vbX, vbY, vbW, vbH]
  );

  const lastDragCoordsRef = useRef<{ x: number; y: number } | null>(null);

  const applyDragPosition = useCallback(
    (clientX: number, clientY: number) => {
      const pos = clientToCourt(clientX, clientY);
      const rx = Math.round(pos.x);
      const ry = Math.round(pos.y);
      if (!Number.isFinite(rx) || !Number.isFinite(ry)) return;
      const prev = lastDragCoordsRef.current;
      if (prev && prev.x === rx && prev.y === ry) return;
      lastDragCoordsRef.current = { x: rx, y: ry };
      setDragCoords({ x: rx, y: ry });
      onUpdateLastShotPosition(rx, ry);
    },
    [clientToCourt, onUpdateLastShotPosition]
  );

  const finishGesture = useCallback(
    (
      pointerId: number,
      eventType: string,
      clientX: number,
      clientY: number
    ) => {
      const active = gesturesRef.current.get(pointerId);
      if (!active) return;

      if (active.timerId !== null) {
        window.clearTimeout(active.timerId);
        active.timerId = null;
      }
      gesturesRef.current.delete(pointerId);

      const container = containerRef.current;
      if (container) {
        try {
          if (container.hasPointerCapture(pointerId)) {
            container.releasePointerCapture(pointerId);
          }
        } catch {
          // Ignore
        }
      }

      if (active.mode === 'dragging_end') {
        suppressContextMenuUntilRef.current = Date.now() + 800;
        lastDragCoordsRef.current = null;
        setIsDraggingEnd(false);
        setDragCoords(null);
        if (eventType !== 'pointercancel') {
          onOpenResultMenu();
        }
        return;
      }

      if (eventType === 'pointercancel') return;

      const dx = clientX - active.startClientX;
      const dy = clientY - active.startClientY;
      const dist = Math.hypot(dx, dy);

      // Swipe Left / Right Detection
      if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        if (dx < 0) {
          if (shotsCountRef.current > 0) {
            onUndoShot();
            if (navigator.vibrate) navigator.vibrate(12);
            showFeedback(t('court.undoShot'));
          } else if (matchState.rallies.length > 0) {
            onUndoShot();
            if (navigator.vibrate) navigator.vibrate(16);
          }
        } else {
          if (redoStack.length > 0) {
            onRedoShot();
            if (navigator.vibrate) navigator.vibrate(12);
            showFeedback(t('court.redoShot'));
          }
        }
        return;
      }

      // Standard Quick Tap -> Register Shot
      if (dist < 30) {
        const courtPos = clientToCourt(clientX, clientY);
        const result = onRegisterTap(courtPos.x, courtPos.y, Date.now());
        if (result.ignored) {
          showFeedback(t('court.duplicateTapIgnored'));
          return;
        }
        shotsCountRef.current += 1;
        if (navigator.vibrate) navigator.vibrate(10);
        if (result.ghostCount > 0) {
          showFeedback(
            t(
              result.ghostCount > 1
                ? 'court.ghostShotsAdded'
                : 'court.ghostShotAdded',
              { count: result.ghostCount }
            )
          );
        }
      }
    },
    [
      clientToCourt,
      matchState.rallies.length,
      onOpenResultMenu,
      onRedoShot,
      onRegisterTap,
      onUndoShot,
      redoStack.length,
      showFeedback,
      t,
    ]
  );

  const isNearLastShotOnScreen = useCallback(
    (clientX: number, clientY: number): boolean => {
      const shots = currentShotsRef.current;
      if (shots.length === 0) return false;
      const svg = svgRef.current;
      if (!svg) return false;
      const last = shots[shots.length - 1];
      const screenSvg = toScreen(last.x, last.y);
      try {
        const ctm = svg.getScreenCTM();
        if (ctm) {
          const pt = svg.createSVGPoint();
          pt.x = screenSvg.x;
          pt.y = screenSvg.y;
          const mapped = pt.matrixTransform(ctm);
          if (Number.isFinite(mapped.x) && Number.isFinite(mapped.y)) {
            return Math.hypot(clientX - mapped.x, clientY - mapped.y) <= 56;
          }
        }
      } catch {
        // Fallback to bounding rect calculation below
      }
      const rect = svg.getBoundingClientRect();
      const px =
        rect.left + ((screenSvg.x - vbX) / Math.max(1, vbW)) * rect.width;
      const py =
        rect.top + ((screenSvg.y - vbY) / Math.max(1, vbH)) * rect.height;
      return Math.hypot(clientX - px, clientY - py) <= 56;
    },
    [toScreen, vbX, vbY, vbW, vbH]
  );

  const processPointerMove = useCallback(
    (pointerId: number, clientX: number, clientY: number) => {
      const active = gesturesRef.current.get(pointerId);
      if (!active) return false;

      active.lastActivityAt = Date.now();
      active.lastClientX = clientX;
      active.lastClientY = clientY;

      if (active.mode === 'dragging_end') {
        applyDragPosition(clientX, clientY);
        return true;
      }

      const courtPos = clientToCourt(clientX, clientY);
      active.lastCourtX = courtPos.x;
      active.lastCourtY = courtPos.y;

      const dx = clientX - active.startClientX;
      const dy = clientY - active.startClientY;
      const elapsed = active.lastActivityAt - active.downAt;

      // Only cancel long-press on a quick, clearly horizontal swipe gesture
      // (so moving toward a landing position slightly early never breaks drag).
      if (
        !active.startedOnLastShot &&
        elapsed < 260 &&
        Math.abs(dx) >= 70 &&
        Math.abs(dx) > Math.abs(dy) * 2 &&
        active.timerId !== null
      ) {
        window.clearTimeout(active.timerId);
        active.timerId = null;
      }
      return false;
    },
    [applyDragPosition, clientToCourt]
  );

  const processPointerMoveRef = useRef(processPointerMove);
  processPointerMoveRef.current = processPointerMove;
  const finishGestureRef = useRef(finishGesture);
  finishGestureRef.current = finishGesture;

  // Keep window fallback listeners active for BOTH pending and dragging_end gestures
  // so a lost pointer capture never drops a hold or drags off the court.
  useEffect(() => {
    const onWindowPointerMove = (e: PointerEvent) => {
      if (!gesturesRef.current.has(e.pointerId)) return;
      processPointerMoveRef.current(e.pointerId, e.clientX, e.clientY);
    };

    const onWindowPointerEnd = (e: PointerEvent) => {
      if (!gesturesRef.current.has(e.pointerId)) return;
      finishGestureRef.current(e.pointerId, e.type, e.clientX, e.clientY);
    };

    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerEnd);
    window.addEventListener('pointercancel', onWindowPointerEnd);

    return () => {
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerEnd);
      window.removeEventListener('pointercancel', onWindowPointerEnd);
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isModalOpen) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const svgRect = svgRef.current?.getBoundingClientRect();
    if (
      svgRect &&
      (e.clientX < svgRect.left ||
        e.clientX > svgRect.right ||
        e.clientY < svgRect.top ||
        e.clientY > svgRect.bottom)
    ) {
      return;
    }

    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic events; window listeners keep tracking
    }

    const now = Date.now();
    // Prune stale zombie pointers aggressively so a missed pointerup never blocks long-press
    let prunedDragging = false;
    gesturesRef.current.forEach((g, id) => {
      if (
        (e.pointerType === 'mouse' && g.pointerType === 'mouse') ||
        (g.mode === 'pending' && now - g.lastActivityAt > 2500) ||
        (g.mode === 'dragging_end' && now - g.lastActivityAt > 5000)
      ) {
        if (g.timerId !== null) {
          window.clearTimeout(g.timerId);
          g.timerId = null;
        }
        if (g.mode === 'dragging_end') {
          prunedDragging = true;
        }
        gesturesRef.current.delete(id);
      }
    });
    if (prunedDragging) {
      lastDragCoordsRef.current = null;
      setIsDraggingEnd(false);
      setDragCoords(null);
    }

    const courtPos = clientToCourt(e.clientX, e.clientY);
    const startedOnLastShot =
      shotsCountRef.current > 0 && isNearLastShotOnScreen(e.clientX, e.clientY);

    // If a second finger touches down (e.g. rapid two-thumb tapping), cancel pending long-press timers
    // without disturbing an already active landing-position drag.
    const isSinglePointer = gesturesRef.current.size === 0;
    if (!isSinglePointer) {
      gesturesRef.current.forEach((g) => {
        if (g.mode === 'pending' && g.timerId !== null) {
          window.clearTimeout(g.timerId);
          g.timerId = null;
        }
      });
    }

    const holdDelayMs = startedOnLastShot ? 180 : 360;
    const timerId = isSinglePointer
      ? window.setTimeout(() => {
          const active = gesturesRef.current.get(e.pointerId);
          if (!active || gesturesRef.current.size !== 1) return;

          if (navigator.vibrate) {
            navigator.vibrate(25);
          }

          suppressContextMenuUntilRef.current = Date.now() + 1200;

          if (shotsCountRef.current === 0) {
            // Long-press between rallies opens Pause Menu
            active.timerId = null;
            gesturesRef.current.delete(e.pointerId);
            onOpenPauseMenu();
          } else {
            // Long-press during/end of rally enters Free Landing Position Drag
            active.mode = 'dragging_end';
            active.lastActivityAt = Date.now();
            active.timerId = null;
            const rx = Math.round(active.lastCourtX);
            const ry = Math.round(active.lastCourtY);
            lastDragCoordsRef.current = { x: rx, y: ry };
            setIsDraggingEnd(true);
            setDragCoords({ x: rx, y: ry });
            onUpdateLastShotPosition(rx, ry);
          }
        }, holdDelayMs)
      : null;

    gesturesRef.current.set(e.pointerId, {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      downAt: now,
      lastActivityAt: now,
      startedOnLastShot,
      startClientX: e.clientX,
      startClientY: e.clientY,
      lastClientX: e.clientX,
      lastClientY: e.clientY,
      startCourtX: courtPos.x,
      startCourtY: courtPos.y,
      lastCourtX: courtPos.x,
      lastCourtY: courtPos.y,
      mode: 'pending',
      timerId,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const isDragging = processPointerMove(e.pointerId, e.clientX, e.clientY);
    if (isDragging) {
      e.preventDefault();
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    finishGesture(e.pointerId, e.type, e.clientX, e.clientY);
  };

  const handleLostPointerCapture = () => {
    // Do NOT cancel pending or dragging gestures when pointer capture is lost;
    // window fallback listeners continue tracking move/up/cancel reliably.
  };

  const serviceInfo = useMemo(
    () => getActiveServiceInfo(matchState),
    [matchState]
  );
  const placements = useMemo(
    () => getPlayerScreenPlacements(matchState),
    [matchState]
  );

  const leftSide = getSideForHalf('left', matchState.sideMapping);
  const rightSide = getSideForHalf('right', matchState.sideMapping);
  const leftScore = leftSide === 'A' ? matchState.scoreA : matchState.scoreB;
  const rightScore = rightSide === 'A' ? matchState.scoreA : matchState.scoreB;
  const leftGames =
    leftSide === 'A' ? matchState.gamesWonA : matchState.gamesWonB;
  const rightGames =
    rightSide === 'A' ? matchState.gamesWonA : matchState.gamesWonB;

  const isSingles = matchState.config.matchClass === 'singles';
  const isIdle = currentShots.length === 0;

  const previousRally = useMemo(() => {
    if (!isIdle || matchState.rallies.length === 0) return null;
    const last = matchState.rallies[matchState.rallies.length - 1];
    return last && last.shots.length > 0 ? last : null;
  }, [isIdle, matchState.rallies]);

  // Screen positions for upright text & icons
  const half1ScorePos = toScreen(335, CENTER_Y);
  const half2ScorePos = toScreen(1005, CENTER_Y);
  const metaCourtY = isPortrait ? CENTER_Y : CENTER_Y - 50;
  const half1MetaPos = toScreen(38, metaCourtY);
  const half2MetaPos = toScreen(1302, metaCourtY);
  const serveIconPos = toScreen(
    serviceInfo.serverRect.x + serviceInfo.serverRect.width / 2,
    serviceInfo.serverRect.y + serviceInfo.serverRect.height / 2
  );
  const headerPos = isPortrait
    ? { x: CENTER_Y, y: -22 }
    : { x: NET_X, y: -22 };
  const hintPos = isPortrait
    ? { x: CENTER_Y, y: COURT_LENGTH + 30 }
    : { x: NET_X, y: COURT_WIDTH + 30 };

  return (
    <div
      ref={containerRef}
      className="court-touch-surface fixed inset-0 overflow-hidden bg-[#06221B]"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      onLostPointerCapture={handleLostPointerCapture}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Full-Screen Court SVG: Always fills 100% of screen and matches device orientation */}
      <svg
        ref={svgRef}
        viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
        preserveAspectRatio="none"
        className="pointer-events-none block h-full w-full select-none"
      >
        <defs>
          <radialGradient id="courtVignette" cx="50%" cy="50%" r="70%">
            <stop offset="0%" stopColor="#106652" />
            <stop offset="100%" stopColor="#0C4F40" />
          </radialGradient>
        </defs>

        {/* Outer Surround Mat (0.5m / 50cm boundary outside court lines) */}
        <rect
          x={vbX}
          y={vbY}
          width={vbW}
          height={vbH}
          fill="#06221B"
        />

        {/* Rotated Court Geometry Group (canonical 1340x610 rotated 90° CW in portrait) */}
        <g
          transform={
            isPortrait ? `translate(${COURT_WIDTH}, 0) rotate(90)` : undefined
          }
          pointerEvents="none"
        >
          {/* Main Court Floor */}
          <rect
            x={0}
            y={0}
            width={COURT_LENGTH}
            height={COURT_WIDTH}
            fill="url(#courtVignette)"
          />

          {/* Singles Mode: Mute Outer Doubles Tramlines so Singles Court Pops */}
          {isSingles && (
            <g>
              <rect
                x={0}
                y={0}
                width={COURT_LENGTH}
                height={SINGLES_TOP_Y}
                fill="#072D24"
                fillOpacity={0.72}
              />
              <rect
                x={0}
                y={SINGLES_BOTTOM_Y}
                width={COURT_LENGTH}
                height={COURT_WIDTH - SINGLES_BOTTOM_Y}
                fill="#072D24"
                fillOpacity={0.72}
              />
            </g>
          )}

          {/* Active Service Boxes Illumination (Visible before rally starts) */}
          {isIdle && (
            <g>
              <rect
                x={serviceInfo.receiverRect.x}
                y={serviceInfo.receiverRect.y}
                width={serviceInfo.receiverRect.width}
                height={serviceInfo.receiverRect.height}
                fill="#34D399"
                fillOpacity={0.14}
                stroke="#34D399"
                strokeWidth={4}
                strokeDasharray="14 10"
              />
              <rect
                x={serviceInfo.serverRect.x}
                y={serviceInfo.serverRect.y}
                width={serviceInfo.serverRect.width}
                height={serviceInfo.serverRect.height}
                fill="#F59E0B"
                fillOpacity={0.26}
                stroke="#FBBF24"
                strokeWidth={6}
              />
            </g>
          )}

          {/* Official BWF Court Lines */}
          <g fill="none">
            <rect
              x={0}
              y={0}
              width={COURT_LENGTH}
              height={COURT_WIDTH}
              stroke="#F8FAFC"
              strokeWidth={isSingles ? 2.5 : 5}
              strokeOpacity={isSingles ? 0.35 : 1}
            />
            <line
              x1={0}
              y1={SINGLES_TOP_Y}
              x2={COURT_LENGTH}
              y2={SINGLES_TOP_Y}
              stroke="#F8FAFC"
              strokeWidth={isSingles ? 5 : 3.5}
              strokeOpacity={isSingles ? 1 : 0.75}
            />
            <line
              x1={0}
              y1={SINGLES_BOTTOM_Y}
              x2={COURT_LENGTH}
              y2={SINGLES_BOTTOM_Y}
              stroke="#F8FAFC"
              strokeWidth={isSingles ? 5 : 3.5}
              strokeOpacity={isSingles ? 1 : 0.75}
            />
            <line
              x1={LEFT_SHORT_SERVICE_X}
              y1={isSingles ? SINGLES_TOP_Y : 0}
              x2={LEFT_SHORT_SERVICE_X}
              y2={isSingles ? SINGLES_BOTTOM_Y : COURT_WIDTH}
              stroke="#F8FAFC"
              strokeWidth={4.5}
            />
            <line
              x1={RIGHT_SHORT_SERVICE_X}
              y1={isSingles ? SINGLES_TOP_Y : 0}
              x2={RIGHT_SHORT_SERVICE_X}
              y2={isSingles ? SINGLES_BOTTOM_Y : COURT_WIDTH}
              stroke="#F8FAFC"
              strokeWidth={4.5}
            />
            <line
              x1={LEFT_DOUBLES_LONG_X}
              y1={0}
              x2={LEFT_DOUBLES_LONG_X}
              y2={COURT_WIDTH}
              stroke="#F8FAFC"
              strokeWidth={isSingles ? 2.5 : 5}
              strokeOpacity={isSingles ? 0.3 : 1}
            />
            <line
              x1={RIGHT_DOUBLES_LONG_X}
              y1={0}
              x2={RIGHT_DOUBLES_LONG_X}
              y2={COURT_WIDTH}
              stroke="#F8FAFC"
              strokeWidth={isSingles ? 2.5 : 5}
              strokeOpacity={isSingles ? 0.3 : 1}
            />
            <line
              x1={0}
              y1={CENTER_Y}
              x2={LEFT_SHORT_SERVICE_X}
              y2={CENTER_Y}
              stroke="#F8FAFC"
              strokeWidth={4.5}
            />
            <line
              x1={RIGHT_SHORT_SERVICE_X}
              y1={CENTER_Y}
              x2={COURT_LENGTH}
              y2={CENTER_Y}
              stroke="#F8FAFC"
              strokeWidth={4.5}
            />
            <line
              x1={NET_X}
              y1={-18}
              x2={NET_X}
              y2={COURT_WIDTH + 18}
              stroke="#F8FAFC"
              strokeWidth={7}
              strokeDasharray="18 10"
            />
          </g>

          {/* Previous Rally Trajectory Lines (remain visible after outcome until next serve is tapped) */}
          {previousRally && previousRally.shots.length > 1 && (
            <g>
              {previousRally.shots.map((shot, idx) => {
                if (idx === 0) return null;
                const prev = previousRally.shots[idx - 1];
                const isDashed = shot.isGhost || prev.isGhost;
                return (
                  <g key={`prev_line_${shot.id}`}>
                    <line
                      x1={prev.x}
                      y1={prev.y}
                      x2={shot.x}
                      y2={shot.y}
                      stroke="#051A15"
                      strokeWidth={isDashed ? 5.5 : 6.5}
                      strokeOpacity={0.36}
                      strokeLinecap="round"
                      strokeDasharray={isDashed ? '11 9' : undefined}
                    />
                    <line
                      x1={prev.x}
                      y1={prev.y}
                      x2={shot.x}
                      y2={shot.y}
                      stroke={isDashed ? '#94A3B8' : '#7DD3FC'}
                      strokeWidth={isDashed ? 3.5 : 4.2}
                      strokeOpacity={isDashed ? 0.52 : 0.72}
                      strokeLinecap="round"
                      strokeDasharray={isDashed ? '11 9' : undefined}
                    />
                  </g>
                );
              })}
            </g>
          )}

          {/* Connecting Trajectory Lines (transformed seamlessly with the court) */}
          {currentShots.map((shot, idx) => {
            if (idx === 0) return null;
            const prev = currentShots[idx - 1];
            const isDashed = shot.isGhost || prev.isGhost;
            return (
              <line
                key={`line_${shot.id}`}
                x1={prev.x}
                y1={prev.y}
                x2={shot.x}
                y2={shot.y}
                stroke={isDashed ? '#CBD5E1' : '#F8FAFC'}
                strokeWidth={isDashed ? 4 : 5}
                strokeOpacity={isDashed ? 0.65 : 0.85}
                strokeDasharray={isDashed ? '12 10' : undefined}
              />
            );
          })}
        </g>

        {/* Upright Match Info in Top 0.5m Surround */}
        {(() => {
          const gamesSuffix =
            matchState.completedGames.length > 0
              ? ` (${matchState.completedGames
                  .map((g) => `${g.scoreA}-${g.scoreB}`)
                  .join(', ')})`
              : '';
          const headerText = [
            matchState.config.tournamentName,
            matchState.config.matchName,
            matchState.config.courtName,
            getMatchCategoryDisplay(matchState.config),
            `${t('court.gameUpper')} ${matchState.currentGame}${gamesSuffix}`,
          ]
            .filter(Boolean)
            .join(' · ')
            .toUpperCase();
          const baseSize = isPortrait ? 19 : 22;
          const adaptiveFontSize =
            isPortrait && headerText.length > 46
              ? Math.max(13, Math.floor((baseSize * 46) / headerText.length))
              : !isPortrait && headerText.length > 90
                ? Math.max(15, Math.floor((baseSize * 90) / headerText.length))
                : baseSize;

          return (
            <g
              transform={`translate(${headerPos.x}, ${headerPos.y}) scale(${compX}, ${compY})`}
              pointerEvents="none"
            >
              <text
                x={0}
                y={0}
                textAnchor="middle"
                dominantBaseline="central"
                fill="#A7F3D0"
                fillOpacity={0.7}
                fontSize={adaptiveFontSize}
                fontWeight={700}
                fontFamily="Barlow Condensed, sans-serif"
                letterSpacing="0.06em"
              >
                {headerText}
              </text>
            </g>
          );
        })()}

        {/* Giant High-Contrast Background Scores (Upright & Aspect-Compensated) */}
        <g pointerEvents="none">
          <g
            transform={`translate(${half1ScorePos.x}, ${half1ScorePos.y}) scale(${compX}, ${compY})`}
          >
            <text
              x={0}
              y={0}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#FFFFFF"
              fillOpacity={0.2}
              fontSize={isPortrait ? 200 : 230}
              fontWeight={800}
              fontFamily="Barlow Condensed, sans-serif"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {leftScore}
            </text>
          </g>

          <g
            transform={`translate(${half2ScorePos.x}, ${half2ScorePos.y}) scale(${compX}, ${compY})`}
          >
            <text
              x={0}
              y={0}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#FFFFFF"
              fillOpacity={0.2}
              fontSize={isPortrait ? 200 : 230}
              fontWeight={800}
              fontFamily="Barlow Condensed, sans-serif"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {rightScore}
            </text>
          </g>

          {/* Set & Score Metadata Anchored Near Each Baseline (0.5m above center line in landscape) */}
          <g
            transform={`translate(${half1MetaPos.x}, ${half1MetaPos.y}) scale(${compX}, ${compY})`}
          >
            <text
              x={0}
              y={0}
              textAnchor={isPortrait ? 'middle' : 'start'}
              dominantBaseline="central"
              fill={leftSide === serviceInfo.servingSide ? '#FBBF24' : '#E2E8F0'}
              fillOpacity={0.94}
              fontSize={isPortrait ? 19 : 21}
              fontWeight={700}
              fontFamily="JetBrains Mono, monospace"
              style={{
                fontVariantNumeric: 'tabular-nums',
                paintOrder: 'stroke',
                stroke: '#051A15',
                strokeWidth: 4,
                strokeLinejoin: 'round',
              }}
            >
              {t('court.sideUpper')} {leftSide} · {t('court.gamesUpper')}{' '}
              {leftGames} · {t('court.ptsUpper')} {leftScore}
            </text>
          </g>

          <g
            transform={`translate(${half2MetaPos.x}, ${half2MetaPos.y}) scale(${compX}, ${compY})`}
          >
            <text
              x={0}
              y={0}
              textAnchor={isPortrait ? 'middle' : 'end'}
              dominantBaseline="central"
              fill={rightSide === serviceInfo.servingSide ? '#FBBF24' : '#E2E8F0'}
              fillOpacity={0.94}
              fontSize={isPortrait ? 19 : 21}
              fontWeight={700}
              fontFamily="JetBrains Mono, monospace"
              style={{
                fontVariantNumeric: 'tabular-nums',
                paintOrder: 'stroke',
                stroke: '#051A15',
                strokeWidth: 4,
                strokeLinejoin: 'round',
              }}
            >
              {t('court.sideUpper')} {rightSide} · {t('court.gamesUpper')}{' '}
              {rightGames} · {t('court.ptsUpper')} {rightScore}
            </text>
          </g>
        </g>

        {/* Previous Rally Shot Nodes (subtle upright trail underneath active serve & player labels) */}
        {previousRally && (
          <g pointerEvents="none" opacity={0.82}>
            {previousRally.shots.map((shot, idx) => {
              const screenPos = toScreen(shot.x, shot.y);
              const isServe = idx === 0;
              const isLast = idx === previousRally.shots.length - 1;
              const radius = isServe || isLast ? 15 : 13;

              let fill = '#0F172A';
              let stroke = '#7DD3FC';
              let textFill = '#E0F2FE';

              if (isLast) {
                if (previousRally.outcome === 'IN') {
                  fill = '#059669';
                  stroke = '#6EE7B7';
                  textFill = '#ECFDF5';
                } else if (
                  previousRally.outcome === 'OUT' ||
                  previousRally.outcome === 'FAULT'
                ) {
                  fill = '#E11D48';
                  stroke = '#FDA4AF';
                  textFill = '#FFF1F2';
                } else {
                  fill = '#D97706';
                  stroke = '#FDE68A';
                  textFill = '#FFFBEB';
                }
              } else if (shot.isGhost) {
                fill = 'rgba(15, 23, 42, 0.55)';
                stroke = '#94A3B8';
                textFill = '#CBD5E1';
              } else if (isServe) {
                fill = '#0369A1';
                stroke = '#BAE6FD';
                textFill = '#F0F9FF';
              }

              return (
                <g
                  key={`prev_node_${shot.id}`}
                  transform={`translate(${screenPos.x}, ${screenPos.y}) scale(${compX}, ${compY})`}
                >
                  {isLast && (
                    <circle
                      cx={0}
                      cy={0}
                      r={22}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={2.5}
                      strokeOpacity={0.65}
                      strokeDasharray="6 4"
                    />
                  )}
                  <circle
                    cx={0}
                    cy={0}
                    r={radius}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={shot.isGhost ? 2.2 : 2.6}
                    strokeDasharray={shot.isGhost ? '5 4' : undefined}
                  />
                  <text
                    x={0}
                    y={0}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={textFill}
                    fontSize={14}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {shot.shotNumber}
                  </text>
                </g>
              );
            })}
          </g>
        )}

        {/* Upright Serve Shuttlecock Icon inside Server's Highlighted Box */}
        {isIdle && (
          <g
            transform={`translate(${serveIconPos.x}, ${serveIconPos.y}) scale(${compX}, ${compY})`}
            pointerEvents="none"
          >
            <g transform="translate(0, 56)">
              <circle cx={0} cy={0} r={22} fill="#FBBF24" fillOpacity={0.94} />
              <path d="M-9 -10 L9 -10 L5 3 L-5 3 Z" fill="#051A15" />
              <circle cx={0} cy={7} r={5} fill="#051A15" />
            </g>
          </g>
        )}

        {/* Player Names Positioned Directly Inside Their Active Quadrants (Upright!) */}
        <g pointerEvents="none">
          {placements.map((pl) => {
            const screenPos = toScreen(pl.centerX, pl.centerY);
            const labelColor = pl.isServer
              ? '#FDE68A'
              : pl.isReceiver
                ? '#A7F3D0'
                : '#F8FAFC';
            const subLabel = pl.isServer
              ? t('court.servingUpper')
              : pl.isReceiver
                ? t('court.receivingUpper')
                : '';

            return (
              <g
                key={pl.player.id}
                transform={`translate(${screenPos.x}, ${screenPos.y}) scale(${compX}, ${compY})`}
              >
                <text
                  x={0}
                  y={-6}
                  textAnchor="middle"
                  fill={labelColor}
                  fontSize={isPortrait ? 24 : 30}
                  fontWeight={700}
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  style={{
                    paintOrder: 'stroke',
                    stroke: '#051A15',
                    strokeWidth: 6,
                    strokeLinejoin: 'round',
                  }}
                >
                  {pl.player.name}
                  {pl.player.nationality ? ` (${pl.player.nationality})` : ''}
                </text>
                {(subLabel || pl.player.club) && (
                  <text
                    x={0}
                    y={20}
                    textAnchor="middle"
                    fill={pl.isServer ? '#FBBF24' : '#CBD5E1'}
                    fillOpacity={0.92}
                    fontSize={isPortrait ? 15 : 17}
                    fontWeight={600}
                    fontFamily="JetBrains Mono, monospace"
                    style={{
                      paintOrder: 'stroke',
                      stroke: '#051A15',
                      strokeWidth: 4.5,
                      strokeLinejoin: 'round',
                    }}
                  >
                    {[subLabel, pl.player.club].filter(Boolean).join(' · ')}
                  </text>
                )}
              </g>
            );
          })}
        </g>

        {/* Upright Circular Shot Nodes (Serve #1, Manual, Ghost, Last Landing Target) */}
        {currentShots.length > 0 && (
          <g pointerEvents="none">
            {currentShots.map((shot, idx) => {
              const screenPos = toScreen(shot.x, shot.y);
              const isServe = idx === 0;
              const isLast = idx === currentShots.length - 1;
              const radius = isServe ? 24 : isLast ? 22 : 18;

              let fill = '#0F172A';
              let stroke = '#F8FAFC';
              let textFill = '#F8FAFC';

              if (shot.isGhost) {
                fill = 'rgba(15, 23, 42, 0.48)';
                stroke = '#CBD5E1';
                textFill = '#E2E8F0';
              } else if (isServe) {
                fill = '#F59E0B';
                stroke = '#FFFBEB';
                textFill = '#051A15';
              } else if (isLast) {
                fill = '#34D399';
                stroke = '#FFFFFF';
                textFill = '#051A15';
              } else if (shot.isAutoCorrected) {
                fill = '#0284C7';
                stroke = '#BAE6FD';
                textFill = '#FFFFFF';
              }

              return (
                <g
                  key={shot.id}
                  transform={`translate(${screenPos.x}, ${screenPos.y}) scale(${compX}, ${compY})`}
                >
                  {isLast && (
                    <circle
                      cx={0}
                      cy={0}
                      r={isDraggingEnd ? 52 : 34}
                      fill="none"
                      stroke={isDraggingEnd ? '#FBBF24' : '#34D399'}
                      strokeWidth={isDraggingEnd ? 4.5 : 3}
                      strokeOpacity={isDraggingEnd ? 0.95 : 0.65}
                      strokeDasharray={isDraggingEnd ? undefined : '8 6'}
                    />
                  )}

                  {isLast && isDraggingEnd && (
                    <g stroke="#FBBF24" strokeWidth={2.5} opacity={0.85}>
                      <line x1={-72} y1={0} x2={-30} y2={0} />
                      <line x1={30} y1={0} x2={72} y2={0} />
                      <line x1={0} y1={-72} x2={0} y2={-30} />
                      <line x1={0} y1={30} x2={0} y2={72} />
                    </g>
                  )}

                  <circle
                    cx={0}
                    cy={0}
                    r={radius}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={shot.isGhost ? 3 : 3.5}
                    strokeDasharray={shot.isGhost ? '7 5' : undefined}
                  />
                  <text
                    x={0}
                    y={0}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={textFill}
                    fontSize={20}
                    fontWeight={800}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {shot.shotNumber}
                  </text>
                </g>
              );
            })}
          </g>
        )}

        {/* Quiet Bottom 0.5m Surround Hint ONLY when idle (never during active rally) */}
        {isIdle && (
          <g
            transform={`translate(${hintPos.x}, ${hintPos.y}) scale(${compX}, ${compY})`}
            pointerEvents="none"
          >
            <text
              x={0}
              y={0}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#A7F3D0"
              fillOpacity={0.6}
              fontSize={isPortrait ? 16 : 19}
              fontWeight={600}
              fontFamily="Plus Jakarta Sans, sans-serif"
            >
              {t('court.idleHint')}
            </text>
          </g>
        )}
      </svg>

      {/* Live Drag Coordinate Readout during Free End-Point Adjustment */}
      {isDraggingEnd && dragCoords && (
        <div className="pointer-events-none fixed top-4 left-1/2 -translate-x-1/2 rounded-xl border border-amber-400/60 bg-[#051A15]/90 px-4 py-1.5 font-mono text-xs font-semibold tabular-nums text-amber-300 shadow-lg">
          {t('court.landingReadout', { x: dragCoords.x, y: dragCoords.y })}
        </div>
      )}

      {/* Brief Transient Gesture Toast */}
      {feedbackBanner && !isDraggingEnd && (
        <div className="pointer-events-none fixed top-4 left-1/2 -translate-x-1/2 rounded-xl border border-emerald-500/50 bg-[#051A15]/90 px-4 py-1.5 text-xs font-semibold text-emerald-200 shadow-lg">
          {feedbackBanner}
        </div>
      )}
    </div>
  );
};
