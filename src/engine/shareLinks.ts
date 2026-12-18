import { CATEGORY_OPTIONS, type CategoryFilter, type DifficultyMode } from '../types';

export interface ParsedChallenge extends Record<string, unknown> {
  seed: number;
  diff: DifficultyMode;
  cat?: CategoryFilter;
  rivalScore: number;
  rivalBalls: number[];
}

export function getShareBaseUrl(): string {
  if (typeof window === 'undefined' || !window.location) return '';
  return `${window.location.origin}${window.location.pathname}`;
}

function toBase64Url(str: string): string {
  const utf8 = encodeURIComponent(str).replace(/%([0-9A-F]{2})/g, (_, hex: string) =>
    String.fromCharCode(parseInt(hex, 16))
  );
  return btoa(utf8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(raw: string): string {
  let b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  const bin = atob(b64);
  const bytes = Array.from(bin, (ch) => `%${ch.charCodeAt(0).toString(16).padStart(2, '0')}`).join('');
  return decodeURIComponent(bytes);
}

export function buildChallengeUrl(payload: {
  seed: number;
  diff: DifficultyMode;
  cat?: CategoryFilter;
  rivalScore: number;
  rivalBalls: number[];
}): string {
  const cleanPayload: Record<string, unknown> = {
    seed: payload.seed,
    diff: payload.diff,
    rivalScore: payload.rivalScore,
    rivalBalls: payload.rivalBalls,
  };
  if (payload.cat && payload.cat !== 'all') {
    cleanPayload.cat = payload.cat;
  }
  const encoded = toBase64Url(JSON.stringify(cleanPayload));
  return `${getShareBaseUrl()}?challenge=${encoded}`;
}

export function normalizeCategoryFilter(raw: unknown): CategoryFilter {
  if (typeof raw !== 'string') return 'all';
  const match = CATEGORY_OPTIONS.find((opt) => opt.id === raw);
  return match ? match.id : 'all';
}

export function parseChallengeFromUrl(
  search: string = typeof window !== 'undefined' ? window.location.search : ''
): ParsedChallenge | null {
  try {
    const params = new URLSearchParams(search);
    const raw = params.get('challenge');
    if (!raw) return null;

    const json = JSON.parse(fromBase64Url(raw)) as Partial<ParsedChallenge>;
    if (!json || typeof json !== 'object') return null;
    if (typeof json.seed !== 'number' || !Number.isFinite(json.seed)) return null;

    const diff: DifficultyMode =
      json.diff === 'easy' || json.diff === 'hard' || json.diff === 'medium' ? json.diff : 'medium';
    const cat = normalizeCategoryFilter(json.cat);

    const rivalScore =
      typeof json.rivalScore === 'number' && Number.isFinite(json.rivalScore)
        ? Math.max(0, Math.min(36, Math.round(json.rivalScore)))
        : 0;

    if (!Array.isArray(json.rivalBalls) || json.rivalBalls.length !== 6) return null;
    const validRuns = new Set([0, 1, 2, 3, 4, 6]);
    const rivalBalls = json.rivalBalls.map((r) => (typeof r === 'number' && validRuns.has(r) ? r : 0));

    return {
      seed: json.seed >>> 0,
      diff,
      cat,
      rivalScore,
      rivalBalls,
    };
  } catch {
    return null;
  }
}

export const ROOM_CODE_LENGTH = 6;

export function sanitizeDisplayNameInput(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .slice(0, 18);
}

export function sanitizeDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Batter';
  const cleaned = sanitizeDisplayNameInput(raw).replace(/\s+/g, ' ').trim();
  return cleaned || 'Batter';
}

export function buildRoomInviteUrl(roomCode: string): string {
  return `${getShareBaseUrl()}?room=${encodeURIComponent(normalizeRoomCode(roomCode))}`;
}

export function parseRoomCodeFromUrl(
  search: string = typeof window !== 'undefined' ? window.location.search : ''
): string | null {
  try {
    const params = new URLSearchParams(search);
    const raw = params.get('room');
    if (!raw) return null;
    const cleaned = normalizeRoomCode(raw);
    return cleaned.length === ROOM_CODE_LENGTH ? cleaned : null;
  } catch {
    return null;
  }
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH);
}

export function clearUrlQueryParams(): void {
  try {
    const cleanUrl = `${window.location.pathname}${window.location.hash}`;
    window.history.replaceState({}, '', cleanUrl);
  } catch {
    // Ignore history API errors
  }
}
