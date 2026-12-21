import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const VALID_ENTITY_TYPES = new Set(['player', 'ground', 'team', 'coach', 'other']);
export const VALID_RUNS = new Set([1, 2, 3, 4, 6]);
export const VALID_DIFFICULTIES = new Set(['easy', 'medium', 'hard']);
export const VALID_CLASSIFICATIONS = new Set(['closed-complete', 'open-curated']);

export const ALLOWED_TYPES_BY_CATEGORY = {
  Players: new Set(['player', 'coach']),
  Coaches: new Set(['coach', 'player']),
  Grounds: new Set(['ground']),
  Teams: new Set(['team']),
  'Records & Tournaments': new Set(['player', 'coach', 'team', 'ground']),
};

export const RUNS_TO_TIER = {
  1: 'Tap & Run',
  2: 'Quick Double',
  3: 'All-Run Three',
  4: 'Vintage Cut',
  6: 'Out of the Park',
};

export const SUBSET_IMPLICATIONS = [
  ['q_500_test_wickets', 'q_400_test_wickets'],
  ['q_100_in_100th_test', 'q_100_tests'],
  ['q_test_10k', 'q_100_tests'],
  ['q_ipl_title_winning_coaches', 'q_ipl_head_coaches'],
  ['q_captains_who_coached_ipl', 'q_ipl_head_coaches'],
  ['q_india_test_venues', 'q_indian_odi_t20_grounds'],
  ['q_odi_wc_winning_nations', 'q_full_member_teams'],
  ['q_t20_wc_winning_nations', 'q_full_member_teams'],
  ['q_wtc_nations', 'q_full_member_teams'],
  ['q_ipl_champions_teams', 'q_ipl_finalists'],
  ['q_ipl_finalists', 'q_ipl_franchises'],
  ['q_ipl_teams_never_won', 'q_ipl_franchises'],
  ['q_aus_wc_2023_squad', 'q_aus_wc_winners'],
  ['q_bbl_champions', 'q_bbl_teams'],
];

export const ATTRIBUTE_IMPLICATIONS = [
  {
    questionId: 'q_500_test_wickets',
    label: 'testWickets >= 500',
    predicate: (e) => Number(e.attributes?.testWickets || 0) >= 500,
  },
  {
    questionId: 'q_400_test_wickets',
    label: 'testWickets >= 400',
    predicate: (e) => Number(e.attributes?.testWickets || 0) >= 400,
  },
  {
    questionId: 'q_fast_bowlers_test_300',
    label: 'isPace && testWickets >= 300',
    predicate: (e) => Boolean(e.attributes?.isPace) && Number(e.attributes?.testWickets || 0) >= 300,
  },
  {
    questionId: 'q_100_tests',
    label: 'testMatches >= 100',
    predicate: (e) => Number(e.attributes?.testMatches || 0) >= 100,
  },
  {
    questionId: 'q_ipl_spinners',
    label: 'iplWickets >= 100',
    predicate: (e) => Number(e.attributes?.iplWickets || 0) >= 100,
  },
];

export const GOLDEN_MEMBERSHIP_GUARDS = [
  {
    questionId: 'q_wc_30_wickets',
    requiredIds: ['chris_woakes', 'shaun_pollock'],
    forbiddenIds: ['adam_zampa'],
  },
  {
    questionId: 'q_t20_wc_final_motm',
    requiredIds: ['craig_kieswetter', 'jess_cameron', 'sarah_coyte', 'ashleigh_gardner', 'jasprit_bumrah'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_wc_final_grounds_odi',
    requiredIds: ['dy_patil_stadium', 'lancaster_park', 'bert_sutcliffe_oval', 'supersport_park'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_t20_wc_final_grounds',
    requiredIds: ['narendra_modi_stadium', 'lords_cricket_ground'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_wc_winning_coaches',
    requiredIds: ['ruth_prideaux', 'cathryn_fitzpatrick', 'paul_farbrace', 'vasbert_drakes'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_100_tests',
    requiredIds: ['mark_boucher', 'brendon_mccullum', 'daniel_vettori', 'michael_atherton'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_indian_openers',
    requiredIds: ['kris_srikkanth', 'pankaj_roy', 'thirush_kamini', 'wasim_jaffer', 'sadagoppan_ramesh'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_leg_spinners',
    requiredIds: ['danish_kaneria', 'karn_sharma', 'ish_sodhi', 'fawad_ahmed', 'samuel_badree', 'devendra_bishoo'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_off_spinners',
    requiredIds: ['dilruwan_perera', 'johan_botha', 'ajantha_mendis', 'prosper_utseya'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_left_arm_fast_bowlers',
    requiredIds: ['sheldon_cottrell', 't_natarajan', 'marco_jansen', 'obed_mccoy', 'dirk_nannes'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_indian_womens_stars',
    requiredIds: ['ekta_bisht', 'veda_krishnamurthy', 'yastika_bhatia', 'rajeshwari_gayakwad'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_300_odi_matches',
    requiredIds: ['tillakaratne_dilshan', 'steve_waugh', 'aravinda_de_silva', 'virat_kohli'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_test_300',
    requiredIds: ['wiaan_mulder', 'harry_brook'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_left_arm_orthodox',
    requiredIds: ['sulieman_benn', 'pragyan_ojha'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_icc_cricketer_of_year',
    requiredIds: ['shelley_nitschke', 'claire_taylor', 'jhulan_goswami'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_ashes_player_series',
    requiredIds: ['chris_broad', 'david_boon', 'ian_bell'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_5000_t20_runs',
    requiredIds: ['luke_wright', 'james_vince', 'colin_munro'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_ipl_600_run_seasons',
    requiredIds: ['ambati_rayudu'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_south_africa_grounds',
    requiredIds: ['willowmoore_park'],
    forbiddenIds: [],
  },
  {
    questionId: 'q_bbl_captains',
    requiredIds: ['moises_henriques'],
    forbiddenIds: [],
  },
];

export function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

export function sha256File(filePath) {
  return sha256Buffer(readFileSync(filePath));
}

export function computeTierHistogram(answers) {
  const hist = { '1': 0, '2': 0, '3': 0, '4': 0, '6': 0 };
  for (const ans of Object.values(answers || {})) {
    const k = String(ans?.runs ?? '');
    if (Object.hasOwn(hist, k)) {
      hist[k] += 1;
    }
  }
  return hist;
}

export function computeQuestionContentHash(question) {
  const canonicalAnswers = Object.keys(question.answers || {})
    .sort()
    .map((id) => `${id}:${question.answers[id]?.runs ?? 0}`);
  const payload = JSON.stringify({
    id: question.id,
    prompt: question.prompt,
    category: question.category,
    difficulty: question.difficulty,
    classification: question.classification,
    verifiedThrough: question.verifiedThrough,
    answers: canonicalAnswers,
  });
  return sha256Buffer(Buffer.from(payload, 'utf8'));
}

export function renderPoolAuditDoc({ entities, questions, dailyOvers }) {
  const closedCount = questions.filter((q) => q.classification === 'closed-complete').length;
  const openCount = questions.length - closedCount;
  const groundCount = entities.filter((e) => e.type === 'ground').length;

  const lines = [
    '# SIXER Answer Pool Audit & Source Ledger',
    '',
    '> Spoiler-free structural ledger. Individual answer keys and player facts remain obfuscated (anti-spoiler ChaCha20 + HMAC-SHA256 + gzip packing) inside `public/data/sixer.dat` and gitignored under `data-src/`.',
    '',
    '## Dataset Summary',
    `- **Verified Through:** 2026-12`,
    `- **Entities:** ${entities.length} (${groundCount} international/franchise grounds with normalized city metadata)`,
    `- **Question Prompts:** ${questions.length} (${closedCount} \`closed-complete\`, ${openCount} \`open-curated\`)`,
    `- **Curated Daily Overs:** ${Object.keys(dailyOvers || {}).length} ISO date schedules`,
    '',
    '## Classification Policy',
    '- **`closed-complete`**: Exhaustive enumerable cricket record or tournament set verified through `2026-12` (never uses vague "notable" phrasing). Checked at build time against entity statistical predicates and subset rules.',
    '- **`open-curated`**: Broad historical or thematic category where an unbounded universe is impractical; prompt explicitly indicates curated scope (`notable ...`) and expands continuously via player reports.',
    '',
    '## Cross-Pool & Predicate Validation Rules',
    `- **Subset Implication Rules:** ${SUBSET_IMPLICATIONS.length} enforced subset checks (e.g. 500+ Test wkts -> 400+ Test wkts, Test 10k & 100-in-100th -> 100+ Tests, IPL Title Coaches -> IPL Head Coaches, India Test Venues -> Indian Intl Grounds).`,
    `- **Entity Attribute Predicates:** ${ATTRIBUTE_IMPLICATIONS.length} enforced build-time statistical consistency rules (\`testMatches\`, \`testWickets\`, \`isPace\`, \`iplWickets\`).`,
    '',
    '## Complete Prompt Inventory',
    '',
    '| Question ID | Category | Difficulty | Classification | Pool Size | Verified Through | Source |',
    '| :--- | :--- | :--- | :--- | ---: | :--- | :--- |',
  ];

  const sorted = [...questions].sort((a, b) => a.id.localeCompare(b.id));
  for (const q of sorted) {
    const poolSize = Object.keys(q.answers || {}).length;
    const sourceText = String(q.source || 'ESPNcricinfo Statsguru').replace(/\|/g, '/');
    lines.push(
      `| \`${q.id}\` | ${q.category} | ${q.difficulty} | \`${q.classification}\` | ${poolSize} | ${q.verifiedThrough} | ${sourceText} |`
    );
  }
  lines.push('');
  return lines.join('\n');
}

export function buildManifestObject({ entities, questions, dailyOvers, datBuffer, auditDocText }) {
  const sortedQuestions = [...questions]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((q) => ({
      id: q.id,
      category: q.category,
      difficulty: q.difficulty,
      classification: q.classification,
      poolSize: Object.keys(q.answers || {}).length,
      verifiedThrough: q.verifiedThrough,
      tierHistogram: computeTierHistogram(q.answers),
      contentHash: computeQuestionContentHash(q),
    }));

  const closedCount = sortedQuestions.filter((q) => q.classification === 'closed-complete').length;

  return {
    version: 1,
    generatedThrough: '2026-12',
    entityCount: entities.length,
    questionCount: questions.length,
    closedCount,
    openCount: questions.length - closedCount,
    dailyOverCount: Object.keys(dailyOvers || {}).length,
    encryptedBlobPath: 'public/data/sixer.dat',
    encryptedBytes: datBuffer.length,
    encryptedSha256: sha256Buffer(datBuffer),
    auditDocPath: 'docs/POOL_AUDIT.md',
    auditDocSha256: sha256Buffer(Buffer.from(auditDocText, 'utf8')),
    questions: sortedQuestions,
  };
}
