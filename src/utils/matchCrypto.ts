import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { randomBytes } from '@noble/ciphers/utils.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import {
  CourtHalf,
  GameScore,
  MatchConfig,
  MatchSnapshot,
  MatchState,
  MatchTermination,
  PauseEvent,
  PauseEventMeta,
  PauseEventType,
  PauseReason,
  RallyOutcome,
  RallyRecord,
  ShotRecord,
  ShotType,
  Side,
} from '../types/match';

const FILE_MAGIC = new Uint8Array([0x42, 0x4d, 0x43, 0x31]); // "BMC1"
const FORMAT_VERSION = 0x01;
const SALT_LEN = 16;
const NONCE_LEN = 24;
const HEADER_LEN = FILE_MAGIC.length + 1 + SALT_LEN + NONCE_LEN; // 45 bytes
const MIN_CIPHERTEXT_LEN = 16; // Poly1305 tag

const HKDF_INFO = strToU8('bmc-match-archive-v1');

// Obfuscated application passphrase segments (reconstructed only in memory)
const SEG_A = [0x62, 0x6d, 0x63, 0x21, 0x39, 0x34, 0x4b, 0x71];
const MASK_A = 0x5a;
const SEG_B = [0xc9, 0xeb, 0x9b, 0xf2, 0x8d, 0xd8, 0xfa, 0xb9, 0xcd, 0x93];
const MASK_B = 0xa7;
const SEG_C = [0x1c, 0x4e, 0x77, 0x3b, 0x62, 0x29, 0x51, 0x08, 0x44, 0x6d];
const MASK_C = 0x33;

function deriveMasterPasswordBytes(): Uint8Array {
  const out = new Uint8Array(SEG_A.length + SEG_B.length + SEG_C.length);
  let offset = 0;
  for (let i = 0; i < SEG_A.length; i++) {
    out[offset++] = (SEG_A[i] ^ MASK_A ^ ((i * 13) & 0xff)) & 0xff;
  }
  for (let i = 0; i < SEG_B.length; i++) {
    out[offset++] = (SEG_B[i] ^ MASK_B ^ ((i * 7 + 3) & 0xff)) & 0xff;
  }
  for (let i = 0; i < SEG_C.length; i++) {
    out[offset++] = (SEG_C[i] ^ MASK_C ^ ((i * 11 + 5) & 0xff)) & 0xff;
  }
  return out;
}

function deriveFileKey(salt: Uint8Array): Uint8Array {
  const secret = deriveMasterPasswordBytes();
  try {
    return hkdf(sha256, secret, salt, HKDF_INFO, 32);
  } finally {
    secret.fill(0);
  }
}

const OUTCOMES: RallyOutcome[] = ['IN', 'OUT', 'LET', 'FAULT'];
const SHOT_TYPES: ShotType[] = [
  'Smash',
  'Clear',
  'Drop',
  'Net Stop',
  'Drive',
  'Block',
  'Lift',
  'Serve',
];

type CompactShotTuple = [
  number, // 0: shotNumber
  number, // 1: playerIdx (-1 if null)
  number, // 2: sideCode (0=A, 1=B, -1=null)
  number, // 3: halfCode (0=left, 1=right)
  number, // 4: x
  number, // 5: y
  number, // 6: dt from rally base timestamp
  number, // 7: flags (bit 0: isAutoCorrected, bit 1: isGhost)
  number, // 8: groupIdx
];

type CompactRallyTuple = [
  number, // 0: rallyNumber
  number, // 1: gameNumber
  number, // 2: scoreBefore.A
  number, // 3: scoreBefore.B
  number, // 4: scoreAfter.A
  number, // 5: scoreAfter.B
  number, // 6: servingSide (0=A, 1=B)
  number, // 7: serverIdx (-1 if raw id)
  number, // 8: receiverIdx (-1 if raw id)
  number, // 9: outcomeIdx
  number, // 10: finishingShotTypeIdx (-1 if null)
  number, // 11: modFlags (bit 0: isBackhand, bit 1: isDeception)
  number, // 12: finishingPlayerIdx (-1 if null)
  number, // 13: winningSide (0=A, 1=B, -1=null)
  number, // 14: durationMs
  number, // 15: dt from config.createdAt
  CompactShotTuple[], // 16: shots
  string?, // 17: optional fallback serverId if not in players
  string?, // 18: optional fallback receiverId if not in players
];

type CompactPauseTuple = [
  string, // 0: id (preserved for termination.pauseEventId)
  PauseEventType, // 1: type
  PauseReason[] | null, // 2: reasons
  string, // 3: detail
  string | null, // 4: note
  number, // 5: changeOfEnds (1 or 0)
  number, // 6: playerIdx (-1 if none)
  string | null, // 7: playerName fallback
  number, // 8: gameNumber
  number, // 9: afterRallyNumber (-1 if undefined)
  number, // 10: scoreAtEvent.A
  number, // 11: scoreAtEvent.B
  number, // 12: dt from config.createdAt
  number, // 13: durationMs (-1 if undefined)
  PauseEventMeta?, // 14: optional language-neutral event metadata
];

type CompactSnapshotTuple = [
  number, // 0: currentGame
  number, // 1: scoreA
  number, // 2: scoreB
  number, // 3: gamesWonA
  number, // 4: gamesWonB
  [number, number, number, number][], // 5: completedGames [gameNumber, sA, sB, winner(-1|0|1)]
  number, // 6: sideMapping.left (0=A, 1=B)
  number, // 7: servingSide (0=A, 1=B)
  number, // 8: currentServerIdx
  number, // 9: teamABoxes.right idx
  number, // 10: teamABoxes.left idx
  number, // 11: teamBBoxes.right idx
  number, // 12: teamBBoxes.left idx
  number, // 13: flags (bit 0: decidingIntervalSwitched, bit 1: midGameIntervalTaken)
  number, // 14: matchWinner (-1|0|1)
];

interface CompactWirePayloadV2 {
  v: 2;
  c: MatchConfig;
  s: [
    number, // 0: currentGame
    number, // 1: scoreA
    number, // 2: scoreB
    number, // 3: gamesWonA
    number, // 4: gamesWonB
    [number, number, number, number][], // 5: completedGames
    number, // 6: sideMapping.left (0=A, 1=B)
    number, // 7: servingSide (0=A, 1=B)
    number, // 8: currentServerIdx (-1 fallback)
    number, // 9: teamABoxes.right idx
    number, // 10: teamABoxes.left idx
    number, // 11: teamBBoxes.right idx
    number, // 12: teamBBoxes.left idx
    number, // 13: flags (bit 0: decidingIntervalSwitched, bit 1: midGameIntervalTaken)
    number, // 14: matchWinner (-1|0|1)
    number, // 15: shuttlesUsed
    string?, // 16: fallback currentServerId if -1
  ];
  r: CompactRallyTuple[];
  p: CompactPauseTuple[];
  h?: CompactSnapshotTuple[];
  t?: MatchTermination | null;
  m?: string | null; // lastEndsSwitchMessage
}

function sideToInt(side: Side | null | undefined): number {
  if (side === 'A') return 0;
  if (side === 'B') return 1;
  return -1;
}

function intToSide(code: number): Side | null {
  if (code === 0) return 'A';
  if (code === 1) return 'B';
  return null;
}

function compactSnapshot(
  snap: MatchSnapshot,
  playerIndexMap: Map<string, number>
): CompactSnapshotTuple {
  const idx = (id: string) => playerIndexMap.get(id) ?? -1;
  const flags =
    (snap.decidingIntervalSwitched ? 1 : 0) |
    (snap.midGameIntervalTaken ? 2 : 0);
  return [
    snap.currentGame,
    snap.scoreA,
    snap.scoreB,
    snap.gamesWonA,
    snap.gamesWonB,
    snap.completedGames.map((g) => [
      g.gameNumber,
      g.scoreA,
      g.scoreB,
      sideToInt(g.winner),
    ]),
    sideToInt(snap.sideMapping.left),
    sideToInt(snap.servingSide),
    idx(snap.currentServerId),
    idx(snap.teamABoxes.right),
    idx(snap.teamABoxes.left),
    idx(snap.teamBBoxes.right),
    idx(snap.teamBBoxes.left),
    flags,
    sideToInt(snap.matchWinner),
  ];
}

function expandSnapshot(
  tuple: CompactSnapshotTuple,
  players: MatchConfig['players'],
  fallbackBoxes?: {
    aRight: string;
    aLeft: string;
    bRight: string;
    bLeft: string;
    serverId: string;
  }
): MatchSnapshot {
  const byIdx = (i: number, fb: string) =>
    i >= 0 && i < players.length ? players[i].id : fb;
  const left: Side = intToSide(tuple[6]) ?? 'A';
  const completedGames: GameScore[] = (tuple[5] || []).map((g) => ({
    gameNumber: g[0],
    scoreA: g[1],
    scoreB: g[2],
    winner: intToSide(g[3]),
  }));
  return {
    currentGame: tuple[0],
    scoreA: tuple[1],
    scoreB: tuple[2],
    gamesWonA: tuple[3],
    gamesWonB: tuple[4],
    completedGames,
    sideMapping: { left, right: left === 'A' ? 'B' : 'A' },
    servingSide: intToSide(tuple[7]) ?? 'A',
    currentServerId: byIdx(tuple[8], fallbackBoxes?.serverId ?? ''),
    teamABoxes: {
      right: byIdx(tuple[9], fallbackBoxes?.aRight ?? ''),
      left: byIdx(tuple[10], fallbackBoxes?.aLeft ?? ''),
    },
    teamBBoxes: {
      right: byIdx(tuple[11], fallbackBoxes?.bRight ?? ''),
      left: byIdx(tuple[12], fallbackBoxes?.bLeft ?? ''),
    },
    decidingIntervalSwitched: (tuple[13] & 1) !== 0,
    midGameIntervalTaken: (tuple[13] & 2) !== 0,
    matchWinner: intToSide(tuple[14]),
  };
}

function encodeMatchCompact(state: MatchState): CompactWirePayloadV2 {
  const baseTime = state.config.createdAt || 0;
  const playerIndexMap = new Map<string, number>();
  state.config.players.forEach((p, idx) => playerIndexMap.set(p.id, idx));

  const getPlayerIdx = (id: string | null | undefined) =>
    id ? (playerIndexMap.get(id) ?? -1) : -1;

  const rallies: CompactRallyTuple[] = state.rallies.map((rally) => {
    const rallyBaseTs = rally.shots[0]?.timestamp ?? rally.timestamp;
    const groupMap = new Map<string, number>();
    let nextGroupIdx = 0;

    const shots: CompactShotTuple[] = rally.shots.map((shot) => {
      let groupIdx = groupMap.get(shot.actionGroupId);
      if (groupIdx === undefined) {
        groupIdx = nextGroupIdx++;
        groupMap.set(shot.actionGroupId, groupIdx);
      }
      const flags =
        (shot.isAutoCorrected ? 1 : 0) | (shot.isGhost ? 2 : 0);
      return [
        shot.shotNumber,
        getPlayerIdx(shot.playerId),
        sideToInt(shot.side),
        shot.courtHalf === 'right' ? 1 : 0,
        shot.x,
        shot.y,
        shot.timestamp - rallyBaseTs,
        flags,
        groupIdx,
      ];
    });

    const srvIdx = getPlayerIdx(rally.serverId);
    const rcvIdx = getPlayerIdx(rally.receiverId);
    const tuple: CompactRallyTuple = [
      rally.rallyNumber,
      rally.gameNumber,
      rally.scoreBefore.A,
      rally.scoreBefore.B,
      rally.scoreAfter.A,
      rally.scoreAfter.B,
      sideToInt(rally.servingSide),
      srvIdx,
      rcvIdx,
      Math.max(0, OUTCOMES.indexOf(rally.outcome)),
      rally.finishingShotType ? SHOT_TYPES.indexOf(rally.finishingShotType) : -1,
      (rally.isBackhand ? 1 : 0) | (rally.isDeception ? 2 : 0),
      getPlayerIdx(rally.finishingPlayerId),
      sideToInt(rally.winningSide),
      rally.durationMs,
      rally.timestamp - baseTime,
      shots,
    ];
    if (srvIdx === -1 && rally.serverId) tuple[17] = rally.serverId;
    if (rcvIdx === -1 && rally.receiverId) tuple[18] = rally.receiverId;
    return tuple;
  });

  const pauseEvents: CompactPauseTuple[] = state.pauseEvents.map((pe) => {
    const tuple: CompactPauseTuple = [
      pe.id,
      pe.type,
      pe.reasons ?? null,
      pe.detail,
      pe.note ?? null,
      pe.changeOfEnds ? 1 : 0,
      getPlayerIdx(pe.playerId),
      pe.playerId ? null : (pe.playerName ?? null),
      pe.gameNumber,
      pe.afterRallyNumber ?? -1,
      pe.scoreAtEvent.A,
      pe.scoreAtEvent.B,
      pe.timestamp - baseTime,
      pe.durationMs ?? -1,
    ];
    if (pe.meta) {
      tuple[14] = pe.meta;
    }
    return tuple;
  });

  const snapTuple = compactSnapshot(state, playerIndexMap);
  const s: CompactWirePayloadV2['s'] = [
    snapTuple[0],
    snapTuple[1],
    snapTuple[2],
    snapTuple[3],
    snapTuple[4],
    snapTuple[5],
    snapTuple[6],
    snapTuple[7],
    snapTuple[8],
    snapTuple[9],
    snapTuple[10],
    snapTuple[11],
    snapTuple[12],
    snapTuple[13],
    snapTuple[14],
    state.shuttlesUsed,
  ];
  if (snapTuple[8] === -1 && state.currentServerId) {
    s[16] = state.currentServerId;
  }

  const wire: CompactWirePayloadV2 = {
    v: 2,
    c: state.config,
    s,
    r: rallies,
    p: pauseEvents,
  };

  if (state.historyStack.length > 0) {
    wire.h = state.historyStack.map((snap) =>
      compactSnapshot(snap, playerIndexMap)
    );
  }
  if (state.termination) {
    wire.t = state.termination;
  }
  if (state.lastEndsSwitchMessage) {
    wire.m = state.lastEndsSwitchMessage;
  }

  return wire;
}

function expandWireV2ToMatchState(wire: CompactWirePayloadV2): MatchState {
  const config = wire.c;
  const players = config.players || [];
  const baseTime = config.createdAt || 0;

  const fallbackBoxes = {
    aRight: config.lineup?.teamABoxes?.right ?? '',
    aLeft: config.lineup?.teamABoxes?.left ?? '',
    bRight: config.lineup?.teamBBoxes?.right ?? '',
    bLeft: config.lineup?.teamBBoxes?.left ?? '',
    serverId: wire.s[16] ?? '',
  };

  const mainSnap = expandSnapshot(
    wire.s.slice(0, 15) as CompactSnapshotTuple,
    players,
    fallbackBoxes
  );

  const rallies: RallyRecord[] = (wire.r || []).map((rt) => {
    const rallyTs = baseTime + rt[15];
    const rallyBaseTs = rallyTs - Math.max(0, rt[14]);
    const shots: ShotRecord[] = (rt[16] || []).map((st) => {
      const pIdx = st[1];
      const shotTs = rallyBaseTs + st[6];
      const isGhost = (st[7] & 2) !== 0;
      const half: CourtHalf = st[3] === 1 ? 'right' : 'left';
      return {
        id: `shot_${shotTs}_${st[0]}${isGhost ? '_ghost' : ''}`,
        shotNumber: st[0],
        playerId: pIdx >= 0 && pIdx < players.length ? players[pIdx].id : null,
        side: intToSide(st[2]),
        courtHalf: half,
        x: st[4],
        y: st[5],
        timestamp: shotTs,
        isAutoCorrected: (st[7] & 1) !== 0,
        isGhost,
        actionGroupId: `grp_${rallyTs}_${st[8]}`,
      };
    });

    const srvIdx = rt[7];
    const rcvIdx = rt[8];
    const finIdx = rt[12];
    const shotTypeIdx = rt[10];

    return {
      id: `rally_${rallyTs}_${rt[0]}`,
      rallyNumber: rt[0],
      gameNumber: rt[1],
      scoreBefore: { A: rt[2], B: rt[3] },
      scoreAfter: { A: rt[4], B: rt[5] },
      servingSide: intToSide(rt[6]) ?? 'A',
      serverId:
        srvIdx >= 0 && srvIdx < players.length
          ? players[srvIdx].id
          : (rt[17] ?? ''),
      receiverId:
        rcvIdx >= 0 && rcvIdx < players.length
          ? players[rcvIdx].id
          : (rt[18] ?? ''),
      shots,
      outcome: OUTCOMES[rt[9]] ?? 'IN',
      finishingShotType:
        shotTypeIdx >= 0 && shotTypeIdx < SHOT_TYPES.length
          ? SHOT_TYPES[shotTypeIdx]
          : null,
      isBackhand: (rt[11] & 1) !== 0,
      isDeception: (rt[11] & 2) !== 0,
      finishingPlayerId:
        finIdx >= 0 && finIdx < players.length ? players[finIdx].id : null,
      winningSide: intToSide(rt[13]),
      durationMs: rt[14],
      timestamp: rallyTs,
    };
  });

  const pauseEvents: PauseEvent[] = (wire.p || []).map((pt) => {
    const pIdx = pt[6];
    const player =
      pIdx >= 0 && pIdx < players.length ? players[pIdx] : undefined;
    return {
      id: pt[0],
      type: pt[1],
      reasons: pt[2] ?? undefined,
      detail: pt[3],
      meta: pt[14] ?? undefined,
      note: pt[4] ?? undefined,
      changeOfEnds: pt[5] === 1 ? true : undefined,
      playerId: player?.id,
      playerName: player?.name ?? pt[7] ?? undefined,
      gameNumber: pt[8],
      afterRallyNumber: pt[9] >= 0 ? pt[9] : undefined,
      scoreAtEvent: { A: pt[10], B: pt[11] },
      timestamp: baseTime + pt[12],
      durationMs: pt[13] >= 0 ? pt[13] : undefined,
    };
  });

  const historyStack: MatchSnapshot[] = (wire.h || []).map((ht) =>
    expandSnapshot(ht, players, fallbackBoxes)
  );

  return {
    ...mainSnap,
    config,
    rallies,
    pauseEvents,
    shuttlesUsed: wire.s[15] ?? 1,
    historyStack,
    lastEndsSwitchMessage: wire.m ?? null,
    lastEvent: null,
    termination: wire.t ?? null,
    pendingInterval: null,
  };
}

function isValidMatchConfig(cfg: unknown): cfg is MatchConfig {
  if (!cfg || typeof cfg !== 'object') return false;
  const c = cfg as Partial<MatchConfig>;
  return (
    typeof c.id === 'string' &&
    typeof c.matchName === 'string' &&
    (c.matchClass === 'singles' || c.matchClass === 'doubles') &&
    Array.isArray(c.players) &&
    c.players.length >= 2 &&
    !!c.rules &&
    typeof c.rules.gamesToWin === 'number' &&
    typeof c.rules.pointsPerGame === 'number' &&
    typeof c.rules.maxPoints === 'number' &&
    !!c.lineup
  );
}

function expandLegacyJsonToMatchState(parsed: unknown): MatchState | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Record<string, unknown>;

  // Direct MatchState JSON
  if (isValidMatchConfig(obj.config) && Array.isArray(obj.rallies)) {
    const raw = obj as unknown as MatchState;
    return {
      ...raw,
      pauseEvents: Array.isArray(raw.pauseEvents) ? raw.pauseEvents : [],
      completedGames: Array.isArray(raw.completedGames) ? raw.completedGames : [],
      historyStack: Array.isArray(raw.historyStack) ? raw.historyStack : [],
      shuttlesUsed: typeof raw.shuttlesUsed === 'number' ? raw.shuttlesUsed : 1,
      lastEndsSwitchMessage: raw.lastEndsSwitchMessage ?? null,
      lastEvent: null,
      pendingInterval: null,
    };
  }

  // Legacy exportMatchAsJSON payload ({ matchConfig, scoreSummary, rallies, pauseEvents })
  if (isValidMatchConfig(obj.matchConfig) && Array.isArray(obj.rallies)) {
    const cfg = obj.matchConfig;
    const summary = (obj.scoreSummary ?? {}) as {
      currentGame?: number;
      scoreA?: number;
      scoreB?: number;
      gamesWonA?: number;
      gamesWonB?: number;
      completedGames?: GameScore[];
      matchWinner?: Side | null;
      shuttlesUsed?: number;
    };
    const rallies = obj.rallies as RallyRecord[];
    const pauseEvents = Array.isArray(obj.pauseEvents)
      ? (obj.pauseEvents as PauseEvent[])
      : [];
    const completedGames = Array.isArray(summary.completedGames)
      ? summary.completedGames
      : [];
    const sideMapping: { left: Side; right: Side } =
      cfg.lineup.sideAHalf === 'left'
        ? { left: 'A', right: 'B' }
        : { left: 'B', right: 'A' };

    return {
      config: cfg,
      currentGame:
        typeof summary.currentGame === 'number'
          ? summary.currentGame
          : Math.max(1, completedGames.length + 1),
      scoreA: typeof summary.scoreA === 'number' ? summary.scoreA : 0,
      scoreB: typeof summary.scoreB === 'number' ? summary.scoreB : 0,
      gamesWonA:
        typeof summary.gamesWonA === 'number'
          ? summary.gamesWonA
          : completedGames.filter((g) => g.winner === 'A').length,
      gamesWonB:
        typeof summary.gamesWonB === 'number'
          ? summary.gamesWonB
          : completedGames.filter((g) => g.winner === 'B').length,
      completedGames,
      sideMapping,
      servingSide: cfg.lineup.firstServerSide,
      currentServerId:
        cfg.lineup.firstServerSide === 'A'
          ? cfg.lineup.teamABoxes.right
          : cfg.lineup.teamBBoxes.right,
      teamABoxes: { ...cfg.lineup.teamABoxes },
      teamBBoxes: { ...cfg.lineup.teamBBoxes },
      decidingIntervalSwitched: false,
      midGameIntervalTaken: false,
      matchWinner: summary.matchWinner ?? null,
      rallies,
      pauseEvents,
      shuttlesUsed:
        typeof summary.shuttlesUsed === 'number' ? summary.shuttlesUsed : 1,
      historyStack: [],
      lastEndsSwitchMessage: null,
      lastEvent: null,
      termination: null,
      pendingInterval: null,
    };
  }

  return null;
}

/**
 * Serializes, maximally compresses (DEFLATE level 9), and encrypts (XChaCha20-Poly1305)
 * a MatchState using the embedded app secret. Synchronous so mobile browsers preserve user gesture.
 */
export function encodeEncryptedMatchFile(state: MatchState): Uint8Array {
  const wire = encodeMatchCompact(state);
  const compactJsonBytes = strToU8(JSON.stringify(wire));
  const compressed = deflateSync(compactJsonBytes, { level: 9, mem: 8 });

  const salt = randomBytes(SALT_LEN);
  const nonce = randomBytes(NONCE_LEN);

  const header = new Uint8Array(HEADER_LEN);
  header.set(FILE_MAGIC, 0);
  header[4] = FORMAT_VERSION;
  header.set(salt, 5);
  header.set(nonce, 5 + SALT_LEN);

  const key = deriveFileKey(salt);
  try {
    const cipher = xchacha20poly1305(key, nonce, header);
    const ciphertext = cipher.encrypt(compressed);

    const output = new Uint8Array(HEADER_LEN + ciphertext.length);
    output.set(header, 0);
    output.set(ciphertext, HEADER_LEN);
    return output;
  } finally {
    key.fill(0);
  }
}

/**
 * Produces the smallest encrypted BMC1 payload suitable for share URLs by omitting
 * the undo historyStack while keeping every rally, shot, pause event, score, and setting.
 */
export function encodeEncryptedMatchShareBytes(state: MatchState): Uint8Array {
  return encodeEncryptedMatchFile({
    ...state,
    historyStack: [],
  });
}

export type MatchImportErrorCode =
  | 'invalid_format'
  | 'decryption_failed'
  | 'corrupt_data';

export class MatchImportError extends Error {
  code: MatchImportErrorCode;
  constructor(code: MatchImportErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

function hasMagicHeader(bytes: Uint8Array): boolean {
  if (bytes.length < FILE_MAGIC.length) return false;
  for (let i = 0; i < FILE_MAGIC.length; i++) {
    if (bytes[i] !== FILE_MAGIC[i]) return false;
  }
  return true;
}

/**
 * Decrypts, decompresses, and validates an exported match file (supports both encrypted BMC1
 * format and legacy plain-JSON exports).
 */
export function decodeImportedMatchFile(bytes: Uint8Array): MatchState {
  if (hasMagicHeader(bytes)) {
    if (
      bytes.length < HEADER_LEN + MIN_CIPHERTEXT_LEN ||
      bytes[4] !== FORMAT_VERSION
    ) {
      throw new MatchImportError('invalid_format', 'Unsupported match file version');
    }

    const header = bytes.subarray(0, HEADER_LEN);
    const salt = bytes.subarray(5, 5 + SALT_LEN);
    const nonce = bytes.subarray(5 + SALT_LEN, HEADER_LEN);
    const ciphertext = bytes.subarray(HEADER_LEN);

    let compressed: Uint8Array;
    const key = deriveFileKey(salt);
    try {
      const cipher = xchacha20poly1305(key, nonce, header);
      compressed = cipher.decrypt(ciphertext);
    } catch {
      throw new MatchImportError(
        'decryption_failed',
        'Could not decrypt match file'
      );
    } finally {
      key.fill(0);
    }

    try {
      const jsonBytes = inflateSync(compressed);
      const parsed = JSON.parse(strFromU8(jsonBytes)) as unknown;
      if (
        parsed &&
        typeof parsed === 'object' &&
        (parsed as CompactWirePayloadV2).v === 2 &&
        isValidMatchConfig((parsed as CompactWirePayloadV2).c)
      ) {
        return expandWireV2ToMatchState(parsed as CompactWirePayloadV2);
      }
      const legacy = expandLegacyJsonToMatchState(parsed);
      if (legacy) return legacy;
      throw new MatchImportError('corrupt_data', 'Invalid match payload');
    } catch (err) {
      if (err instanceof MatchImportError) throw err;
      throw new MatchImportError('corrupt_data', 'Corrupt compressed payload');
    }
  }

  // Fallback for legacy unencrypted JSON exports
  try {
    const text = strFromU8(bytes).trim();
    if (!text.startsWith('{')) {
      throw new MatchImportError('invalid_format', 'Unrecognized match file');
    }
    const parsed = JSON.parse(text) as unknown;
    const expanded = expandLegacyJsonToMatchState(parsed);
    if (!expanded) {
      throw new MatchImportError('corrupt_data', 'Invalid match JSON structure');
    }
    return expanded;
  } catch (err) {
    if (err instanceof MatchImportError) throw err;
    throw new MatchImportError('invalid_format', 'Unrecognized match file');
  }
}
