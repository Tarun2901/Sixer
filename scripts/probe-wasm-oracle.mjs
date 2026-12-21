import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function vecToArray(vec) {
  const out = [];
  const size = vec.size();
  for (let i = 0; i < size; i += 1) {
    out.push(vec.get(i));
  }
  vec.delete?.();
  return out;
}

async function loadShippedWasmEngine(wasmJsPath, wasmBinPath, datPath) {
  const wasmBytes = readFileSync(wasmBinPath);
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, ...rest) => {
    if (String(url).endsWith('.wasm')) {
      return new Response(wasmBytes, {
        status: 200,
        headers: { 'Content-Type': 'application/wasm' },
      });
    }
    return origFetch(url, ...rest);
  };

  try {
    const mod = await import(pathToFileURL(wasmJsPath).href);
    const wasmModule = await mod.default();
    const engine = new wasmModule.GameEngine();
    const datBytes = new Uint8Array(readFileSync(datPath));
    const ok = engine.initEncrypted(datBytes);
    assert.equal(ok, true, 'Shipped sixer.dat failed Wasm SXR2 decryption/verification.');
    return engine;
  } finally {
    globalThis.fetch = origFetch;
  }
}

async function main() {
  const rootDir = process.cwd();
  const customJsArg = process.argv.find((a) => a.startsWith('--wasm-js='));
  const customBinArg = process.argv.find((a) => a.startsWith('--wasm-bin='));

  const wasmJsPath = resolve(rootDir, customJsArg ? customJsArg.split('=')[1] : 'src/wasm/sixer_engine.js');
  const wasmBinPath = resolve(rootDir, customBinArg ? customBinArg.split('=')[1] : 'src/wasm/sixer_engine.wasm');
  const datPath = resolve(rootDir, 'public/data/sixer.dat');
  const manifest = JSON.parse(readFileSync(resolve(rootDir, 'docs/pool-manifest.json'), 'utf8'));

  const engine = await loadShippedWasmEngine(wasmJsPath, wasmBinPath, datPath);

  // 1. Live Wasm <-> committed manifest exact parity
  assert.equal(engine.entityCount(), manifest.entityCount, 'entityCount drifted from manifest');
  assert.equal(engine.questionCount(), manifest.questionCount, 'questionCount drifted from manifest');
  const curatedDates = vecToArray(engine.getCuratedDailyDates());
  assert.equal(curatedDates.length, manifest.dailyOverCount, 'dailyOverCount drifted from manifest');

  // 2. Sweep seeds to reach every question in manifest without requiring plaintext data-src/
  const manifestById = new Map(manifest.questions.map((q) => [q.id, q]));
  const questionLocator = new Map();
  for (const diff of ['easy', 'medium', 'hard']) {
    const targetIds = manifest.questions.filter((q) => q.difficulty === diff).map((q) => q.id);
    for (let seed = 1; seed <= 800; seed += 1) {
      engine.startEndlessNetsFiltered(seed >>> 0, diff, 'all');
      const snap = engine.getGameState();
      const qIds = vecToArray(snap.questionIds);
      for (let idx = 0; idx < qIds.length; idx += 1) {
        const qid = qIds[idx];
        assert.ok(manifestById.has(qid), `Wasm served unknown question ID ${qid}`);
        if (!questionLocator.has(qid)) {
          questionLocator.set(qid, { diff, seed: seed >>> 0, ballIndex: idx });
        }
      }
      if (targetIds.every((id) => questionLocator.has(id))) {
        break;
      }
    }
  }
  assert.equal(
    questionLocator.size,
    manifest.questionCount,
    `Seed sweep reached ${questionLocator.size}/${manifest.questionCount} questions`
  );

  const openQuestionAtBall = (qid) => {
    const loc = questionLocator.get(qid);
    assert.ok(loc, `Missing locator for question ${qid}`);
    engine.startEndlessNetsFiltered(loc.seed, loc.diff, 'all');
    for (let i = 0; i < loc.ballIndex; i += 1) {
      engine.recordSkip();
      assert.equal(engine.nextBall(), true);
    }
    const snap = engine.getGameState();
    assert.equal(snap.currentQuestionId, qid);
    return loc;
  };

  const submitOnQuestion = (qid, text, useDrs = false) => {
    openQuestionAtBall(qid);
    if (useDrs) engine.markDrsUsedOnCurrentBall();
    return engine.submitAnswer(text);
  };

  // 3. D1 forged 36/36 out-of-pool restore rejection on real shipped .dat
  openQuestionAtBall('q_odi_10k');
  const q0Snap = engine.getGameState();
  const realQIds = vecToArray(q0Snap.questionIds);
  const forgedSave = realQIds.map((qid) => ({
    questionId: qid,
    reason: 'answered',
    entityId: 'wankhede_stadium',
    runs: 6,
    usedDrs: false,
  }));
  const locOdi10k = questionLocator.get('q_odi_10k');
  assert.equal(
    engine.restoreEndlessOver(locOdi10k.seed, locOdi10k.diff, 'all', JSON.stringify(forgedSave)),
    false,
    'Forged 36/36 out-of-pool restore MUST fail!'
  );
  assert.equal(engine.getGameState().totalRuns, 0);

  // 4. Natural 6 -> DRS max-4 cap proof + Wayne Phillips rejection
  const naturalVeletta = submitOnQuestion('q_aus_wc_winners', 'Mike Veletta', false);
  assert.equal(naturalVeletta.status, 'VALID');
  assert.equal(naturalVeletta.runs, 6);
  const drsVeletta = submitOnQuestion('q_aus_wc_winners', 'Mike Veletta', true);
  assert.equal(drsVeletta.status, 'VALID');
  assert.equal(drsVeletta.runs, 4);
  const symonds = submitOnQuestion('q_aus_wc_winners', 'Andrew Symonds', false);
  assert.equal(symonds.status, 'VALID');
  const phillips = submitOnQuestion('q_aus_wc_winners', 'Wayne Phillips', false);
  assert.notEqual(phillips.status, 'VALID');

  // 5. Verified v1-v3 regression cases on live encrypted .dat
  const regressionPairs = [
    ['q_fast_bowlers_test_300', 'Chaminda Vaas'],
    ['q_fast_bowlers_test_300', 'Makhaya Ntini'],
    ['q_fast_bowlers_test_300', 'Brett Lee'],
    ['q_ipl_spinners', 'Mohit Sharma'],
    ['q_ipl_spinners', 'Sandeep Sharma'],
    ['q_ipl_spinners', 'Harshal Patel'],
    ['q_indian_openers', 'Thirush Kamini'],
    ['q_indian_openers', 'Wasim Jaffer'],
    ['q_indian_openers', 'Sadagoppan Ramesh'],
    ['q_leg_spinners', 'Fawad Ahmed'],
    ['q_leg_spinners', 'Samuel Badree'],
    ['q_leg_spinners', 'Devendra Bishoo'],
    ['q_left_arm_fast_bowlers', 'Dirk Nannes'],
    ['q_off_spinners', 'Ajantha Mendis'],
    ['q_off_spinners', 'Prosper Utseya'],
    ['q_indian_womens_stars', 'Rajeshwari Gayakwad'],
    ['q_100_tests', 'Mark Boucher'],
    ['q_t20_wc_final_motm', 'Craig Kieswetter'],
    ['q_wc_winning_coaches', 'Ruth Prideaux'],
    ['q_wc_winning_coaches', 'Cathryn Fitzpatrick'],
    ['q_wc_final_grounds_odi', 'DY Patil Stadium'],
    ['q_ipl_home_grounds', 'Green Park'],
    ['q_india_test_venues', 'Brabourne Stadium'],
    ['q_india_test_venues', 'Gymkhana Ground'],
    ['q_south_africa_grounds', 'Wanderers Stadium Johannesburg'],
    ['q_100_tests', 'Jacques Henry Kallis'],
    ['q_fast_bowlers_90mph', 'Shaun Tait'],
    ['q_ipl_head_coaches', 'Geoff Lawson'],
    ['q_ipl_head_coaches', 'Ray Jennings'],
    ['q_womens_national_coaches', 'WV Raman'],
    // D3 pool completeness & alias additions
    ['q_indian_openers', 'Kris Srikkanth'],
    ['q_indian_openers', 'Pankaj Roy'],
    ['q_leg_spinners', 'Danish Kaneria'],
    ['q_leg_spinners', 'Karn Sharma'],
    ['q_leg_spinners', 'Ish Sodhi'],
    ['q_off_spinners', 'Dilruwan Perera'],
    ['q_off_spinners', 'Johan Botha'],
    ['q_left_arm_fast_bowlers', 'Sheldon Cottrell'],
    ['q_left_arm_fast_bowlers', 'T Natarajan'],
    ['q_left_arm_fast_bowlers', 'Marco Jansen'],
    ['q_left_arm_fast_bowlers', 'Obed McCoy'],
    ['q_indian_womens_stars', 'Ekta Bisht'],
    ['q_indian_womens_stars', 'Veda Krishnamurthy'],
    ['q_indian_womens_stars', 'Yastika Bhatia'],
    ['q_odi_10k', 'Sachin Ramesh Tendulkar'],
    ['q_300_odi_matches', 'Virat Kohli'],
    ['q_300_odi_matches', 'Steve Waugh'],
    ['q_test_300', 'Wiaan Mulder'],
    ['q_ipl_hat_trick', 'Yuzvendra Chahal'],
    ['q_100_t20i_wickets', 'Arshdeep Singh'],
    ['q_100_t20i_wickets', 'Sophie Ecclestone'],
    // Player-card chase playtest regression pairs
    ['q_left_arm_orthodox', 'Sulieman Benn'],
    ['q_left_arm_orthodox', 'Pragyan Ojha'],
    ['q_icc_cricketer_of_year', 'Shelley Nitschke'],
    ['q_icc_cricketer_of_year', 'Claire Taylor'],
    ['q_icc_cricketer_of_year', 'Jhulan Goswami'],
    ['q_ashes_player_series', 'Chris Broad'],
    ['q_ashes_player_series', 'David Boon'],
    ['q_ashes_player_series', 'Ian Bell'],
    ['q_5000_t20_runs', 'Luke Wright'],
    ['q_5000_t20_runs', 'James Vince'],
    ['q_5000_t20_runs', 'Colin Munro'],
    ['q_ipl_600_run_seasons', 'Ambati Rayudu'],
    ['q_south_africa_grounds', 'Willowmoore Park'],
    ['q_aus_sa_wi_grounds', 'Willowmoore Park'],
    ['q_bbl_captains', 'Moises Henriques'],
  ];

  for (const [qid, answer] of regressionPairs) {
    const res = submitOnQuestion(qid, answer, false);
    assert.equal(res.status, 'VALID', `Expected ${answer} to be VALID on ${qid}, got ${res.status}: ${res.message}`);
  }

  // 6. Fuzzy self-resolution, typos, surname picker, duplicate rejection & cross-category guard
  const typoKohli = submitOnQuestion('q_odi_10k', 'Kholi', false);
  assert.equal(typoKohli.status, 'VALID');
  assert.equal(typoKohli.canonicalName, 'Virat Kohli');

  const ambig = submitOnQuestion('q_3_plus_ipl_teams', 'Sharma', false);
  assert.equal(ambig.status, 'AMBIGUOUS');
  assert.ok(ambig.candidates.size() >= 2);
  ambig.candidates.delete?.();

  const crossCat = submitOnQuestion('q_india_test_venues', 'Virat Kohli', false);
  assert.equal(crossCat.status, 'WRONG_FOR_PROMPT');
  assert.equal(crossCat.canonicalName, 'Virat Kohli');

  console.log(
    `[wasm-oracle] PASS: ${manifest.questionCount}/${manifest.questionCount} questions reachable, ${manifest.entityCount} entities, D1 forged 36/36 rejected, DRS max-4 proof + ${regressionPairs.length} regression pairs VALID.`
  );
}

main().catch((err) => {
  console.error('[wasm-oracle] FAIL:', err);
  process.exit(1);
});
