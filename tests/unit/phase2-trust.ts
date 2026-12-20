import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildRoomInviteUrl,
  normalizeRoomCode,
  parseRoomCodeFromUrl,
  ROOM_CODE_LENGTH,
  sanitizeDisplayName,
  sanitizeDisplayNameInput,
} from '../../src/engine/shareLinks';
import {
  buildMissingReportGitHubUrl,
  generateRoomCode,
  MAX_PARTY_PLAYERS,
  normalizeReportText,
  PartyRoomStateTracker,
  validateDailyScoreSubmission,
} from '../../src/engine/supabaseClient';
import { pruneOldDailyStorageKeys } from '../../src/engine/wasmBridge';
import { triageMissingReports } from '../../scripts/triage-reports.mjs';

// 1. Display-name sanitization strips markup cleanly (no "bTester/b" mangling)
assert.equal(sanitizeDisplayName('<b>Tester</b>'), 'Tester');
assert.equal(sanitizeDisplayNameInput('<b>Tester</b>'), 'Tester');
assert.equal(sanitizeDisplayName('<script>alert(1)</script>'), 'alert(1)');
assert.equal(sanitizeDisplayName('  <b>   </b>  '), 'Batter');
assert.equal(sanitizeDisplayName('VeryLongCricketDisplayNameHere'), 'VeryLongCricketDis');

// 2. 6-character crypto room codes & URL parsing
assert.equal(ROOM_CODE_LENGTH, 6);
const deterministicCode = generateRoomCode(() => Uint8Array.from([0, 1, 2, 31, 32, 33]));
assert.equal(deterministicCode.length, 6);
assert.equal(deterministicCode, 'ABC9AB');
const randomCode = generateRoomCode();
assert.equal(randomCode.length, 6);
assert.match(randomCode, /^[A-Z2-9]{6}$/);
assert.equal(parseRoomCodeFromUrl('?room=ab34'), null); // 4-char legacy rejected
assert.equal(parseRoomCodeFromUrl('?room=ab34xy'), 'AB34XY');
assert.equal(normalizeRoomCode('ab-34_xy!99'), 'AB34XY');
assert.ok(buildRoomInviteUrl('ab34xy').endsWith('?room=AB34XY'));

// 3. Daily score validation (server & client parity)
const fixedNow = Date.UTC(2026, 11, 18, 12, 0, 0); // 2026-12-18
const validDevice = 'dev-abc12345';

assert.equal(
  validateDailyScoreSubmission(
    {
      dateKey: '2026-12-18',
      deviceId: validDevice,
      displayName: '<b>Tester</b>',
      totalRuns: 24,
      sixesCount: 4,
    },
    fixedNow
  ).valid,
  true
);

// Reject future / stale out-of-window date
assert.deepEqual(
  validateDailyScoreSubmission(
    {
      dateKey: '2099-01-01',
      deviceId: validDevice,
      displayName: 'Tester',
      totalRuns: 18,
      sixesCount: 2,
    },
    fixedNow
  ),
  { valid: false, reason: 'date_out_of_window' }
);

assert.deepEqual(
  validateDailyScoreSubmission(
    {
      dateKey: '2026-12-15',
      deviceId: validDevice,
      displayName: 'Tester',
      totalRuns: 18,
      sixesCount: 2,
    },
    fixedNow
  ),
  { valid: false, reason: 'date_out_of_window' }
);

// Reject invalid calendar date & forged 99/36 runs
assert.deepEqual(
  validateDailyScoreSubmission(
    {
      dateKey: '2026-02-30',
      deviceId: validDevice,
      displayName: 'Tester',
      totalRuns: 12,
      sixesCount: 1,
    },
    fixedNow
  ),
  { valid: false, reason: 'invalid_date_format' }
);

assert.deepEqual(
  validateDailyScoreSubmission(
    {
      dateKey: '2026-12-18',
      deviceId: validDevice,
      displayName: 'Tester',
      totalRuns: 99,
      sixesCount: 6,
    },
    fixedNow
  ),
  { valid: false, reason: 'score_out_of_range' }
);

// Reject inconsistent runs vs sixes (e.g. 0 sixes cannot total 30 runs; 3 sixes cannot total 10 runs)
assert.deepEqual(
  validateDailyScoreSubmission(
    {
      dateKey: '2026-12-18',
      deviceId: validDevice,
      displayName: 'Tester',
      totalRuns: 30,
      sixesCount: 0,
    },
    fixedNow
  ),
  { valid: false, reason: 'inconsistent_runs_sixes' }
);

assert.deepEqual(
  validateDailyScoreSubmission(
    {
      dateKey: '2026-12-18',
      deviceId: validDevice,
      displayName: 'Tester',
      totalRuns: 10,
      sixesCount: 3,
    },
    fixedNow
  ),
  { valid: false, reason: 'inconsistent_runs_sixes' }
);

// Reject forged short / special-char device IDs
assert.deepEqual(
  validateDailyScoreSubmission(
    {
      dateKey: '2026-12-18',
      deviceId: 'bad;id',
      displayName: 'Tester',
      totalRuns: 12,
      sixesCount: 1,
    },
    fixedNow
  ),
  { valid: false, reason: 'invalid_device_id' }
);

// 4. Party room state tracker against forged broadcasts & second-host / 7-player attacks
const tracker = new PartyRoomStateTracker();
const presence: Record<string, Array<{ playerId: string; displayName: string; isHost: boolean; joinedAt: string }>> = {
  'host_0001': [{ playerId: 'host_0001', displayName: '<b>HostOne</b>', isHost: true, joinedAt: '2026-12-18T00:00:01Z' }],
  'guest_002': [{ playerId: 'guest_002', displayName: 'GuestTwo', isHost: false, joinedAt: '2026-12-18T00:00:02Z' }],
  'rogue_003': [{ playerId: 'rogue_003', displayName: 'SecondHost', isHost: true, joinedAt: '2026-12-18T00:00:03Z' }],
  'guest_004': [{ playerId: 'guest_004', displayName: 'Player4', isHost: false, joinedAt: '2026-12-18T00:00:04Z' }],
  'guest_005': [{ playerId: 'guest_005', displayName: 'Player5', isHost: false, joinedAt: '2026-12-18T00:00:05Z' }],
  'guest_006': [{ playerId: 'guest_006', displayName: 'Player6', isHost: false, joinedAt: '2026-12-18T00:00:06Z' }],
  'extra_007': [{ playerId: 'extra_007', displayName: 'Overflow7', isHost: false, joinedAt: '2026-12-18T00:00:07Z' }],
};

const rec = tracker.reconcilePresence(presence);
assert.equal(rec.players.length, MAX_PARTY_PLAYERS);
assert.equal(rec.hasHost, true);
assert.equal(tracker.getHostId(), 'host_0001');
assert.equal(rec.players[0].displayName, 'HostOne');
// Second-host claim must be ignored / stripped
const rogueEntry = rec.players.find((p) => p.playerId === 'rogue_003');
assert.ok(rogueEntry);
assert.equal(rogueEntry.isHost, false);
// 7th player blocked in logic
assert.deepEqual(rec.rejectedOverflowIds, ['extra_007']);
assert.equal(tracker.isPlayerAdmitted('extra_007'), false);

// Guest or second-host START_MATCH must be ignored
assert.equal(
  tracker.acceptStartMatch({ type: 'START_MATCH', senderId: 'guest_002', seed: 123, difficulty: 'medium' }),
  null
);
assert.equal(
  tracker.acceptStartMatch({ type: 'START_MATCH', senderId: 'rogue_003', seed: 123, difficulty: 'medium' }),
  null
);
assert.equal(
  tracker.acceptStartMatch({ type: 'START_MATCH', seed: 123, difficulty: 'medium' }),
  null
);
// Known locked host START_MATCH accepted
const started = tracker.acceptStartMatch({
  type: 'START_MATCH',
  senderId: 'host_0001',
  seed: 4242,
  difficulty: 'easy',
  category: 'Grounds',
});
assert.ok(started);
assert.equal(started.seed, 4242);

// Forged runs: 9999, runs: 5, ballIndex: 7, unknown playerId, overflow 7th player all rejected
assert.equal(
  tracker.acceptBallResult({
    type: 'BALL_RESULT',
    playerId: 'guest_002',
    displayName: 'GuestTwo',
    ballIndex: 0,
    runs: 9999,
    tierLabel: 'Hack',
  }),
  null
);
assert.equal(
  tracker.acceptBallResult({
    type: 'BALL_RESULT',
    playerId: 'guest_002',
    displayName: 'GuestTwo',
    ballIndex: 0,
    runs: 5,
    tierLabel: 'Five',
  }),
  null
);
assert.equal(
  tracker.acceptBallResult({
    type: 'BALL_RESULT',
    playerId: 'guest_002',
    displayName: 'GuestTwo',
    ballIndex: 6,
    runs: 6,
    tierLabel: 'Out of the Park',
  }),
  null
);
assert.equal(
  tracker.acceptBallResult({
    type: 'BALL_RESULT',
    playerId: 'ghost_unknown_99',
    displayName: 'Ghost',
    ballIndex: 0,
    runs: 6,
    tierLabel: 'Out of the Park',
  }),
  null
);
assert.equal(
  tracker.acceptBallResult({
    type: 'BALL_RESULT',
    playerId: 'extra_007',
    displayName: 'Overflow7',
    ballIndex: 0,
    runs: 6,
    tierLabel: 'Out of the Park',
  }),
  null
);

// Valid ball result from admitted player accepted and displayName sanitized
const validBall = tracker.acceptBallResult({
  type: 'BALL_RESULT',
  playerId: 'guest_002',
  displayName: '<b>Tester</b>',
  ballIndex: 0,
  runs: 4,
  tierLabel: 'Vintage Cut',
  reason: 'answered',
});
assert.ok(validBall);
assert.equal(validBall.displayName, 'Tester');
assert.equal(validBall.runs, 4);

// Ball-slot overwrite after reveal MUST be ignored (no score tampering mid-match)
assert.equal(
  tracker.acceptBallResult({
    type: 'BALL_RESULT',
    playerId: 'guest_002',
    displayName: 'Tester',
    ballIndex: 0,
    runs: 6,
    tierLabel: 'Out of the Park',
    reason: 'answered',
  }),
  null
);

// Mismatched presence key, duplicate playerIds, and backdated joinedAt spoofing cannot bump existing entrants
const spoofAttempt = tracker.reconcilePresence({
  ...presence,
  'spoof_key': [{ playerId: 'guest_002', displayName: 'FakeDup', isHost: true, joinedAt: '1999-01-01T00:00:00Z' }],
  'backdate_008': [{ playerId: 'backdate_008', displayName: 'Backdater', isHost: true, joinedAt: '1999-01-01T00:00:00Z' }],
});
assert.equal(spoofAttempt.players.length, MAX_PARTY_PLAYERS);
assert.equal(tracker.getHostId(), 'host_0001');
assert.equal(tracker.isPlayerAdmitted('backdate_008'), false);
assert.ok(spoofAttempt.rejectedOverflowIds.includes('backdate_008'));

// Host presence also propagates read-only room speed & category config to guests
const withRoomConfig = tracker.reconcilePresence({
  ...presence,
  'host_0001': [{ ...presence['host_0001'][0], roomDifficulty: 'hard', roomCategory: 'Players' }],
});
assert.deepEqual(withRoomConfig.hostConfig, { difficulty: 'hard', category: 'Players' });

// Host leaving clears host status cleanly without locking room forever when unstarted
const afterHostLeave = tracker.reconcilePresence({
  'guest_002': presence['guest_002'],
});
assert.equal(afterHostLeave.hasHost, false);

// 5. Verify SQL schema explicitly drops public select policies & does not return device_id in leaderboard
const schemaSql = fs.readFileSync(path.resolve('supabase/schema.sql'), 'utf8');
assert.ok(schemaSql.includes('drop policy if exists "Allow public read of daily scores"'));
assert.ok(schemaSql.includes('drop policy if exists "Allow public read of answer picks"'));
assert.ok(schemaSql.includes('revoke all on table public.daily_scores from anon, authenticated'));
assert.ok(schemaSql.includes("'is_me', (v_device_id is not null and t.device_id = v_device_id)"));
assert.equal(schemaSql.includes("'device_id', t.device_id"), false);

// 6. Phase 3 report normalization, GitHub fallback URL & triage dedup/grouping
assert.equal(normalizeReportText('  W.V.   Ráman!! '), 'w v raman');
const ghUrl = buildMissingReportGitHubUrl({
  questionId: 'q_test_pool',
  prompt: 'Name a bowler.',
  submittedText: 'Test Bowler',
});
assert.ok(ghUrl.startsWith('https://github.com/Tarun2901/Sixer/issues/new?title='));
assert.ok(ghUrl.includes('q_test_pool'));

const grouped = triageMissingReports(
  [
    { questionId: 'q_a', submittedText: 'Andrew Symonds', deviceId: 'dev_1', createdAt: '2026-12-18T01:00:00Z' },
    { questionId: 'q_a', submittedText: 'andrew  symonds!', deviceId: 'dev_1', createdAt: '2026-12-18T01:00:00Z' },
    { questionId: 'q_a', submittedText: 'Andrew  Symonds', deviceId: 'dev_2', createdAt: '2026-12-18T02:00:00Z' },
    { questionId: 'q_b', submittedText: 'Mike Veletta', deviceId: 'dev_3', createdAt: '2026-12-18T03:00:00Z' },
  ],
  {
    entities: [
      { id: 'andrew_symonds', canonicalName: 'Andrew Symonds', type: 'player', aliases: [] },
      { id: 'mike_veletta', canonicalName: 'Mike Veletta', type: 'player', aliases: [] },
    ],
    questions: [
      { id: 'q_a', prompt: 'Prompt A', classification: 'closed-complete', answers: {} },
      { id: 'q_b', prompt: 'Prompt B', classification: 'closed-complete', answers: { mike_veletta: { runs: 6 } } },
    ],
  }
);
assert.equal(grouped.length, 2);
assert.equal(grouped[0].questionId, 'q_a');
assert.equal(grouped[0].normalizedText, 'andrew symonds');
assert.equal(grouped[0].count, 2); // Exact duplicate (dev_1 at same timestamp) collapsed
assert.equal(grouped[0].alreadyInPool, false);
assert.equal(grouped[1].questionId, 'q_b');
assert.equal(grouped[1].alreadyInPool, true);

// 7. Phase 4 daily per-date pruning, stale active clock cleanup & fallback-key guard check
const mockStoreData = new Map<string, string>([
  ['sixer_daily_v1_2026-12-01', '{}'],
  ['sixer_daily_v2_invalid', '{"bad":true}'],
  ['sixer_daily_v2_2026-12-01', JSON.stringify({ dateKey: '2026-12-01', results: [], completed: false })],
  ['sixer_daily_v2_2026-12-02', JSON.stringify({ dateKey: '2026-12-02', results: [{ runs: 6 }], completed: true })],
  ['sixer_daily_v2_2026-12-18', JSON.stringify({ dateKey: '2026-12-18', results: [], completed: false, started: true })],
  ['sixer_daily_drs_bad-date', '1'],
  ['sixer_daily_drs_2026-12-01', '1'],
  ['sixer_daily_drs_2026-12-18', '1'],
  ['sixer_daily_active_clock_v1', JSON.stringify({ dateKey: '2026-12-17', ballIndex: 0, deadlineMs: 12345 })],
]);
const mockStorage = {
  get length() {
    return mockStoreData.size;
  },
  key(index: number) {
    return Array.from(mockStoreData.keys())[index] ?? null;
  },
  getItem(k: string) {
    return mockStoreData.get(k) ?? null;
  },
  removeItem(k: string) {
    mockStoreData.delete(k);
  },
};
const prunedCount = pruneOldDailyStorageKeys(mockStorage, '2026-12-18', ['2026-12-02']);
assert.equal(prunedCount, 6); // v1 key + invalid key + stale incomplete 12-01 + invalid/stale DRS keys + stale active clock
assert.equal(mockStoreData.has('sixer_daily_v2_2026-12-02'), true);
assert.equal(mockStoreData.has('sixer_daily_v2_2026-12-18'), true);
assert.equal(mockStoreData.has('sixer_daily_drs_2026-12-18'), true);

const cryptoCpp = fs.readFileSync(path.resolve('cpp/src/crypto.cpp'), 'utf8');
assert.ok(cryptoCpp.includes('#elif defined(SIXER_ALLOW_TEST_FALLBACK_KEY)'));
assert.ok(cryptoCpp.includes('#error "Missing cpp/include/data_key.generated.hpp'));

console.log('[PASS] Phase 2, 3 & 4 trust, Party, report triage, persistence prune & fallback-key guard tests passed!');
