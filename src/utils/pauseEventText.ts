import { en } from '../i18n/en';
import {
  PauseEvent,
  PauseEventMeta,
  PauseReason,
  PauseSyncMeta,
  Player,
} from '../types/match';

export type TranslateFn = (
  key: string,
  params?: Record<string, string | number>
) => string;

export type TranslateListFn = (key: string) => string[];

function lookupPath(dict: unknown, path: string): unknown {
  const parts = path.split('.');
  let cur: unknown = dict;
  for (const part of parts) {
    if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

function interpolate(
  template: string,
  params?: Record<string, string | number>
): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    params[name] !== undefined ? String(params[name]) : match
  );
}

const translateEn: TranslateFn = (key, params) => {
  const val = lookupPath(en, key);
  if (typeof val === 'string') return interpolate(val, params);
  return key;
};

const translateEnList: TranslateListFn = (key) => {
  const val = lookupPath(en, key);
  return Array.isArray(val) ? val.map((item) => String(item)) : [];
};

export function getPauseReasonsList(pause: PauseEvent): PauseReason[] {
  if (pause.reasons && pause.reasons.length > 0) {
    return pause.reasons;
  }
  if (pause.type === 'Combined') return ['Other'];
  return [pause.type];
}

function resolvePlayerName(
  playerId: string | undefined,
  fallbackName: string | undefined,
  playersById?: Map<string, Player>
): string | undefined {
  if (playerId && playersById?.has(playerId)) {
    return playersById.get(playerId)?.name ?? fallbackName;
  }
  return fallbackName;
}

export function formatSyncMeta(
  sync: PauseSyncMeta,
  t: TranslateFn,
  playersById?: Map<string, Player>
): string {
  const parts: string[] = [];
  if (sync.toGame !== sync.fromGame) {
    parts.push(
      t('restartModal.logGameTransition', {
        fromGame: sync.fromGame,
        fromScoreA: sync.fromScoreA,
        fromScoreB: sync.fromScoreB,
        toGame: sync.toGame,
        toScoreA: sync.toScoreA,
        toScoreB: sync.toScoreB,
      })
    );
  } else if (
    sync.toScoreA !== sync.fromScoreA ||
    sync.toScoreB !== sync.fromScoreB
  ) {
    parts.push(
      t('restartModal.logScoreTransition', {
        game: sync.toGame,
        fromScoreA: sync.fromScoreA,
        fromScoreB: sync.fromScoreB,
        toScoreA: sync.toScoreA,
        toScoreB: sync.toScoreB,
      })
    );
  } else {
    parts.push(
      t('restartModal.logScorePart', {
        game: sync.toGame,
        scoreA: sync.toScoreA,
        scoreB: sync.toScoreB,
      })
    );
  }

  if (sync.sidesSwapped) {
    parts.push(t('restartModal.logSidesSwapped'));
  }

  const serverName = resolvePlayerName(
    sync.serverPlayerId,
    sync.serverPlayerName,
    playersById
  );
  if (serverName) {
    parts.push(t('restartModal.logServerPart', { player: serverName }));
  }

  if (sync.receiversSwapped) {
    parts.push(t('restartModal.logReceiversSwapped'));
  }

  return parts.join(' · ');
}

export function formatPauseEventMeta(
  meta: PauseEventMeta,
  t: TranslateFn,
  tList: TranslateListFn,
  options?: {
    note?: string;
    playersById?: Map<string, Player>;
    fallbackPlayerId?: string;
    fallbackPlayerName?: string;
  }
): string {
  const note = options?.note?.trim() || '';
  const playersById = options?.playersById;

  const appendEnds = (text: string, changeOfEnds?: boolean) =>
    changeOfEnds
      ? `${text} · ${t('analyseModal.rallyList.endsSwitchBadge')}`
      : text;

  const appendFaultPenalty = (text: string, faultPenalty?: boolean) =>
    faultPenalty ? `${text} (${t('pauseModal.faultPointTag')})` : text;

  switch (meta.kind) {
    case 'interval': {
      const base =
        meta.intervalKind === 'between_games'
          ? t('pauseModal.betweenGameIntervalLogDetail', {
              game: meta.gameNumber,
              nextGame: meta.nextGameNumber ?? meta.gameNumber + 1,
              seconds: meta.seconds,
            })
          : t('pauseModal.midGameIntervalLogDetail', {
              points: meta.points ?? 11,
              seconds: meta.seconds,
            });
      return appendEnds(base, meta.changeOfEnds);
    }

    case 'cleaning':
      return t('pauseModal.cleaningLogDetail', { seconds: meta.seconds });

    case 'shuttle':
      return t('pauseModal.shuttleLogDetail', { count: meta.shuttleNumber });

    case 'other':
      return note || t('pauseModal.otherLogDetail', { seconds: meta.seconds });

    case 'umpire': {
      const rulingLabel = t(`pauseModal.umpireRulingItems.${meta.rulingId}`);
      const playerName = resolvePlayerName(
        meta.playerId ?? options?.fallbackPlayerId,
        meta.playerName ?? options?.fallbackPlayerName,
        playersById
      );
      const base = playerName
        ? t('pauseModal.rulingForPlayerDetail', {
            ruling: rulingLabel,
            player: playerName,
          })
        : rulingLabel;
      return appendEnds(
        appendFaultPenalty(base, meta.faultPenalty),
        meta.changeOfEnds
      );
    }

    case 'video': {
      const verdicts = tList('pauseModal.videoVerdicts');
      const enVerdicts = translateEnList('pauseModal.videoVerdicts');
      const verdict =
        verdicts[meta.verdictIndex] ??
        enVerdicts[meta.verdictIndex] ??
        verdicts[0] ??
        '';
      const base = t('pauseModal.videoLogDetail', {
        verdict,
        seconds: meta.seconds,
      });
      return appendEnds(base, meta.changeOfEnds);
    }

    case 'sync':
      return formatSyncMeta(meta.sync, t, playersById);

    case 'combined': {
      if (meta.rulingId) {
        const rulingLabel = t(`pauseModal.umpireRulingItems.${meta.rulingId}`);
        const playerName = resolvePlayerName(
          meta.playerId ?? options?.fallbackPlayerId,
          meta.playerName ?? options?.fallbackPlayerName,
          playersById
        );
        const base = playerName
          ? t('pauseModal.rulingForPlayerDetail', {
              ruling: rulingLabel,
              player: playerName,
            })
          : rulingLabel;
        return appendEnds(
          appendFaultPenalty(base, meta.faultPenalty),
          meta.changeOfEnds
        );
      }

      if (meta.videoVerdictIndex !== undefined) {
        const verdicts = tList('pauseModal.videoVerdicts');
        const enVerdicts = translateEnList('pauseModal.videoVerdicts');
        const verdict =
          verdicts[meta.videoVerdictIndex] ??
          enVerdicts[meta.videoVerdictIndex] ??
          verdicts[0] ??
          '';
        const base = t('pauseModal.videoLogDetail', {
          verdict,
          seconds: meta.seconds,
        });
        return appendEnds(base, meta.changeOfEnds);
      }

      const reasonLabels = meta.reasons
        .map((reason) => t(`analyseModal.rallyList.pauseReasons.${reason}`))
        .join(' + ');
      const base = t('pauseModal.combinedLogDetail', {
        reasons: reasonLabels,
        seconds: meta.seconds,
      });
      return appendEnds(base, meta.changeOfEnds);
    }
  }
}

export function formatPauseEventMetaEnglish(
  meta: PauseEventMeta,
  options?: {
    note?: string;
    playersById?: Map<string, Player>;
    fallbackPlayerId?: string;
    fallbackPlayerName?: string;
  }
): string {
  return formatPauseEventMeta(meta, translateEn, translateEnList, options);
}

export function formatPauseEventTypeLabel(
  pause: PauseEvent,
  t: TranslateFn
): string {
  const reasons = getPauseReasonsList(pause);
  if (reasons.length > 1) {
    return reasons
      .map((reason) => t(`analyseModal.rallyList.pauseReasons.${reason}`))
      .join(' + ');
  }
  return t(`analyseModal.rallyList.pauseReasons.${reasons[0]}`);
}

export function formatPauseEventTypeLabelEnglish(pause: PauseEvent): string {
  return formatPauseEventTypeLabel(pause, translateEn);
}

export function formatPauseEventDetail(
  pause: PauseEvent,
  t: TranslateFn,
  tList: TranslateListFn,
  playersById?: Map<string, Player>
): string {
  if (pause.meta) {
    return formatPauseEventMeta(pause.meta, t, tList, {
      note: pause.note,
      playersById,
      fallbackPlayerId: pause.playerId,
      fallbackPlayerName: pause.playerName,
    });
  }
  return pause.detail;
}

export function formatPauseEventDescription(
  pause: PauseEvent,
  t: TranslateFn,
  tList: TranslateListFn,
  playersById?: Map<string, Player>
): string {
  const isSyncEvent = pause.type === 'Sync';
  const reasons = getPauseReasonsList(pause);
  const localizedDetail = formatPauseEventDetail(pause, t, tList, playersById);
  const note = pause.note?.trim() || '';

  const showPrimaryDetail =
    isSyncEvent ||
    pause.type === 'Interval' ||
    reasons.includes('Interval') ||
    pause.type === 'Umpire Call' ||
    pause.type === 'Video Call' ||
    (pause.meta !== undefined && pause.meta.kind !== 'other');

  const primaryDetail = showPrimaryDetail ? localizedDetail : '';

  if (note && primaryDetail && primaryDetail !== note) {
    return `${primaryDetail} — ${note}`;
  }
  if (note) return note;
  return primaryDetail || localizedDetail;
}

export function withFaultPenaltyMeta(
  meta: PauseEventMeta | undefined
): PauseEventMeta | undefined {
  if (!meta) return undefined;
  if (meta.kind === 'umpire' || meta.kind === 'combined') {
    return { ...meta, faultPenalty: true };
  }
  return meta;
}
