import { MatchState } from '../types/match';
import {
  decodeImportedMatchFile,
  encodeEncryptedMatchShareBytes,
  MatchImportError,
} from './matchCrypto';

export const CANONICAL_SHARE_BASE_URL =
  'https://luttren.nu/BGL/Badminton/index.html';
export const MATCH_SHARE_HASH_KEY = 'match=';
export const SHARE_MATCH_EVENT = 'bmc:share-match';
export const LONG_SHARE_URL_THRESHOLD = 4500;

function bytesToBase64Url(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  let base64 = b64url.trim().replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4;
  if (pad === 2) base64 += '==';
  else if (pad === 3) base64 += '=';
  else if (pad === 1) {
    throw new MatchImportError('invalid_format', 'Invalid base64url length');
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function createMatchShareUrl(state: MatchState): string {
  const bytes = encodeEncryptedMatchShareBytes(state);
  const encoded = bytesToBase64Url(bytes);
  return `${CANONICAL_SHARE_BASE_URL}#${MATCH_SHARE_HASH_KEY}${encoded}`;
}

export type SharedHashParseResult =
  | { status: 'none' }
  | { status: 'ok'; matchState: MatchState }
  | { status: 'error' };

function parseEncodedMatchPayload(payload: string): SharedHashParseResult {
  if (!payload) return { status: 'error' };
  try {
    const decodedPayload = decodeURIComponent(payload);
    const bytes = base64UrlToBytes(decodedPayload);
    const matchState = decodeImportedMatchFile(bytes);
    return { status: 'ok', matchState };
  } catch {
    return { status: 'error' };
  }
}

export function parseSharedMatchFromHash(hash: string): SharedHashParseResult {
  if (!hash || hash === '#') return { status: 'none' };
  const rawHash = hash.startsWith('#') ? hash.slice(1) : hash;
  const idx = rawHash.indexOf(MATCH_SHARE_HASH_KEY);
  if (idx === -1) return { status: 'none' };

  let payload = rawHash.slice(idx + MATCH_SHARE_HASH_KEY.length);
  const ampIdx = payload.indexOf('&');
  if (ampIdx !== -1) {
    payload = payload.slice(0, ampIdx);
  }
  return parseEncodedMatchPayload(payload);
}

/**
 * Checks #match=... first, then ?match=... (Android intent:// breakout rewrites
 * short #match= fragments to ?match= so Intent.parseUri does not strip them).
 */
export function parseSharedMatchFromLocation(
  search: string,
  hash: string
): SharedHashParseResult {
  const fromHash = parseSharedMatchFromHash(hash);
  if (fromHash.status !== 'none') return fromHash;

  if (!search || search === '?') return { status: 'none' };
  try {
    const params = new URLSearchParams(search);
    if (!params.has('match')) return { status: 'none' };
    const payload = params.get('match') ?? '';
    return parseEncodedMatchPayload(payload);
  } catch {
    return { status: 'none' };
  }
}

export function clearSharedMatchHash(): void {
  if (typeof window === 'undefined') return;
  try {
    const cleanUrl = `${window.location.pathname}${window.location.search}`;
    window.history.replaceState(null, '', cleanUrl);
  } catch {
    // Ignore history API restrictions
  }
}

export function clearSharedMatchFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const params = new URLSearchParams(window.location.search);
    params.delete('match');
    const remainingSearch = params.toString();
    const cleanUrl = `${window.location.pathname}${remainingSearch ? `?${remainingSearch}` : ''}`;
    window.history.replaceState(null, '', cleanUrl);
  } catch {
    clearSharedMatchHash();
  }
}

export function requestShareMatch(state: MatchState): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<{ matchState: MatchState }>(SHARE_MATCH_EVENT, {
      detail: { matchState: state },
    })
  );
}
