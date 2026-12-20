import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ALLOWED_TYPES_BY_CATEGORY,
  ATTRIBUTE_IMPLICATIONS,
  GOLDEN_MEMBERSHIP_GUARDS,
  RUNS_TO_TIER,
  SUBSET_IMPLICATIONS,
  VALID_CLASSIFICATIONS,
  VALID_DIFFICULTIES,
  VALID_ENTITY_TYPES,
  VALID_RUNS,
  computeQuestionContentHash,
  computeTierHistogram,
  sha256Buffer,
  sha256File,
} from './data-rules.mjs';

const args = new Set(process.argv.slice(2));
const forceCiMode = args.has('--ci');
const skipManifest = args.has('--skip-manifest');

const rootDir = process.cwd();
const entitiesPath = resolve(rootDir, 'data-src/entities.json');
const questionsPath = resolve(rootDir, 'data-src/questions.json');
const dailyOversPath = resolve(rootDir, 'data-src/daily_overs.json');
const regressionPath = resolve(rootDir, 'data-src/regression_pairs.json');
const manifestPath = resolve(rootDir, 'docs/pool-manifest.json');
const auditPath = resolve(rootDir, 'docs/POOL_AUDIT.md');
const datPath = resolve(rootDir, 'public/data/sixer.dat');

const hasLocalPlaintext =
  !forceCiMode &&
  existsSync(entitiesPath) &&
  existsSync(questionsPath) &&
  existsSync(dailyOversPath);

const errors = [];

function validateCommittedArtifactsAndManifest() {
  if (!existsSync(manifestPath)) {
    errors.push('Missing committed docs/pool-manifest.json.');
    return null;
  }
  if (!existsSync(auditPath)) {
    errors.push('Missing committed docs/POOL_AUDIT.md.');
    return null;
  }
  if (!existsSync(datPath)) {
    errors.push('Missing committed public/data/sixer.dat.');
    return null;
  }

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    errors.push(`Invalid JSON in docs/pool-manifest.json: ${String(err)}`);
    return null;
  }

  if (manifest.version !== 1) {
    errors.push(`Unexpected pool-manifest.json version: ${manifest.version}`);
  }
  if (typeof manifest.entityCount !== 'number' || manifest.entityCount < 400) {
    errors.push(`Manifest entityCount must be >= 400 (got ${manifest.entityCount}).`);
  }
  if (typeof manifest.questionCount !== 'number' || manifest.questionCount < 200) {
    errors.push(`Manifest questionCount must be >= 200 (got ${manifest.questionCount}).`);
  }
  if (typeof manifest.dailyOverCount !== 'number' || manifest.dailyOverCount < 30) {
    errors.push(`Manifest dailyOverCount must be >= 30 (got ${manifest.dailyOverCount}).`);
  }
  if (!Array.isArray(manifest.questions) || manifest.questions.length !== manifest.questionCount) {
    errors.push('Manifest questions array length does not match questionCount.');
  }

  const datBuf = readFileSync(datPath);
  if (
    datBuf.length < 58 ||
    datBuf.subarray(0, 3).toString('ascii') !== 'SXR' ||
    datBuf[3] !== 0x02 ||
    (datBuf[12] & ~0x01) !== 0
  ) {
    errors.push('public/data/sixer.dat is missing valid SXR2 versioned header/flags or is truncated.');
  }
  if (datBuf.length !== manifest.encryptedBytes) {
    errors.push(
      `Encrypted blob drift: public/data/sixer.dat has ${datBuf.length} bytes, manifest expects ${manifest.encryptedBytes}.`
    );
  }
  const actualDatSha = sha256Buffer(datBuf);
  if (actualDatSha !== manifest.encryptedSha256) {
    errors.push(
      `Encrypted blob checksum drift: public/data/sixer.dat SHA-256 ${actualDatSha} != manifest ${manifest.encryptedSha256}.`
    );
  }
  for (const leak of ['Belinda Clark', 'Kochi Tuskers', 'Brendon McCullum']) {
    if (datBuf.includes(leak)) {
      errors.push(`Plaintext answer "${leak}" leaked into public/data/sixer.dat.`);
    }
  }

  const actualAuditText = readFileSync(auditPath, 'utf8');
  const actualAuditSha = sha256File(auditPath);
  if (actualAuditSha !== manifest.auditDocSha256) {
    errors.push(
      `Audit doc drift: docs/POOL_AUDIT.md SHA-256 ${actualAuditSha} != manifest ${manifest.auditDocSha256}. Run npm run pack:data.`
    );
  }

  const diffCounts = { easy: 0, medium: 0, hard: 0 };
  const seenManifestIds = new Set();
  let computedClosedCount = 0;
  let computedOpenCount = 0;
  for (const qm of manifest.questions || []) {
    if (!qm.id || seenManifestIds.has(qm.id)) {
      errors.push(`Manifest has duplicate/missing question id: ${qm.id}`);
      continue;
    }
    seenManifestIds.add(qm.id);
    if (!VALID_DIFFICULTIES.has(qm.difficulty)) {
      errors.push(`Manifest question ${qm.id} has invalid difficulty "${qm.difficulty}".`);
    } else {
      diffCounts[qm.difficulty] += 1;
    }
    if (!VALID_CLASSIFICATIONS.has(qm.classification)) {
      errors.push(`Manifest question ${qm.id} has invalid classification "${qm.classification}".`);
    } else if (qm.classification === 'closed-complete') {
      computedClosedCount += 1;
    } else {
      computedOpenCount += 1;
    }
    if (typeof qm.poolSize !== 'number' || qm.poolSize < 5) {
      errors.push(`Manifest question ${qm.id} has suspiciously small poolSize (${qm.poolSize}).`);
    }
    if (!/^[0-9a-f]{64}$/.test(qm.contentHash || '')) {
      errors.push(`Manifest question ${qm.id} is missing valid SHA-256 contentHash.`);
    }
    const hist = qm.tierHistogram || {};
    const histSum = ['1', '2', '3', '4', '6'].reduce((acc, k) => acc + Number(hist[k] || 0), 0);
    if (histSum !== qm.poolSize) {
      errors.push(`Manifest question ${qm.id} tierHistogram sum (${histSum}) != poolSize (${qm.poolSize}).`);
    }
    if (Number(hist['1'] || 0) < 2 || Number(hist['6'] || 0) < 2) {
      errors.push(`Manifest question ${qm.id} must have >= 2 one-run and >= 2 six-run answers.`);
    }
    for (const tierKey of ['1', '2', '3', '4', '6']) {
      if (Number(hist[tierKey] || 0) < 1) {
        errors.push(`Manifest question ${qm.id} is missing tier ${tierKey}.`);
      }
    }
    const expectedRowPrefix = `| \`${qm.id}\` | ${qm.category} | ${qm.difficulty} | \`${qm.classification}\` | ${qm.poolSize} | ${qm.verifiedThrough} |`;
    if (!actualAuditText.includes(expectedRowPrefix)) {
      errors.push(
        `docs/POOL_AUDIT.md row drift for ${qm.id} (expected "${expectedRowPrefix}").`
      );
    }
  }
  if (computedClosedCount !== manifest.closedCount || computedOpenCount !== manifest.openCount) {
    errors.push(
      `Manifest classification tally mismatch: closed=${manifest.closedCount} (computed ${computedClosedCount}), open=${manifest.openCount} (computed ${computedOpenCount}).`
    );
  }
  if (computedClosedCount + computedOpenCount !== manifest.questionCount) {
    errors.push(
      `Manifest closedCount + openCount (${computedClosedCount + computedOpenCount}) != questionCount (${manifest.questionCount}).`
    );
  }

  // Cross-check docs/POOL_AUDIT.md summary counters & table row count against manifest
  const entSummaryMatch = actualAuditText.match(/\*\*Entities:\*\*\s*(\d+)/);
  const qSummaryMatch = actualAuditText.match(
    /\*\*Question Prompts:\*\*\s*(\d+)\s*\((\d+)\s*`closed-complete`,\s*(\d+)\s*`open-curated`\)/
  );
  const dailySummaryMatch = actualAuditText.match(/\*\*Curated Daily Overs:\*\*\s*(\d+)/);
  if (!entSummaryMatch || Number(entSummaryMatch[1]) !== manifest.entityCount) {
    errors.push(
      `Audit doc Entities summary (${entSummaryMatch?.[1]}) != manifest.entityCount (${manifest.entityCount}).`
    );
  }
  if (
    !qSummaryMatch ||
    Number(qSummaryMatch[1]) !== manifest.questionCount ||
    Number(qSummaryMatch[2]) !== manifest.closedCount ||
    Number(qSummaryMatch[3]) !== manifest.openCount
  ) {
    errors.push('Audit doc Question Prompts summary does not match manifest counts.');
  }
  if (!dailySummaryMatch || Number(dailySummaryMatch[1]) !== manifest.dailyOverCount) {
    errors.push(
      `Audit doc Curated Daily Overs summary (${dailySummaryMatch?.[1]}) != manifest.dailyOverCount (${manifest.dailyOverCount}).`
    );
  }
  const auditRows = actualAuditText.match(/^\| `q_[^`]+` \|/gm) || [];
  if (auditRows.length !== manifest.questionCount) {
    errors.push(
      `Audit doc table row count (${auditRows.length}) != manifest.questionCount (${manifest.questionCount}).`
    );
  }

  for (const d of VALID_DIFFICULTIES) {
    if (diffCounts[d] < 60) {
      errors.push(`Manifest expects >= 60 "${d}" questions (found ${diffCounts[d]}).`);
    }
  }

  return manifest;
}

function validateExampleSchema() {
  const exEntitiesPath = resolve(rootDir, 'data-src.example/entities.json');
  const exQuestionsPath = resolve(rootDir, 'data-src.example/questions.json');
  const exDailyPath = resolve(rootDir, 'data-src.example/daily_overs.json');
  for (const p of [exEntitiesPath, exQuestionsPath, exDailyPath]) {
    if (!existsSync(p)) {
      errors.push(`Missing example schema file: ${p}`);
      return;
    }
  }
  const exEntities = JSON.parse(readFileSync(exEntitiesPath, 'utf8'));
  const exQuestions = JSON.parse(readFileSync(exQuestionsPath, 'utf8'));
  if (!Array.isArray(exEntities) || exEntities.length === 0 || !VALID_ENTITY_TYPES.has(exEntities[0].type)) {
    errors.push('data-src.example/entities.json invalid schema.');
  }
  if (
    !Array.isArray(exQuestions) ||
    exQuestions.length === 0 ||
    !VALID_CLASSIFICATIONS.has(exQuestions[0].classification) ||
    !exQuestions[0].source ||
    !exQuestions[0].verifiedThrough
  ) {
    errors.push('data-src.example/questions.json must reflect classification, source, and verifiedThrough fields.');
  }
}

validateExampleSchema();

if (!hasLocalPlaintext) {
  // CI mode: data-src/ is intentionally gitignored; validate committed artifacts & manifest with zero silent skipping!
  const manifest = validateCommittedArtifactsAndManifest();
  if (errors.length > 0) {
    console.error(`CI dataset & manifest validation failed with ${errors.length} error(s):`);
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  console.log(
    `Validated CI dataset manifest (${manifest.questionCount} questions: ${manifest.closedCount} closed-complete, ${manifest.openCount} open-curated; ${manifest.entityCount} entities; sixer.dat=${manifest.encryptedBytes} bytes; checksum verified).`
  );
  process.exit(0);
}

// Local mode: full plaintext audit + structural rules + optional manifest sync check
const entities = JSON.parse(readFileSync(entitiesPath, 'utf8'));
const questions = JSON.parse(readFileSync(questionsPath, 'utf8'));
const dailyOvers = JSON.parse(readFileSync(dailyOversPath, 'utf8'));

if (!Array.isArray(entities) || entities.length < 400) {
  errors.push('entities.json must be a non-empty array with at least 400 entities.');
}
if (!Array.isArray(questions) || questions.length < 200) {
  errors.push('questions.json must be a non-empty array with at least 200 questions.');
}

const entityMap = new Map();
for (const e of entities) {
  if (!e || typeof e.id !== 'string' || !e.id.trim()) {
    errors.push(`Invalid entity id: ${JSON.stringify(e)}`);
    continue;
  }
  if (entityMap.has(e.id)) {
    errors.push(`Duplicate entity id: ${e.id}`);
  }
  if (typeof e.canonicalName !== 'string' || !e.canonicalName.trim()) {
    errors.push(`Entity ${e.id} is missing canonicalName.`);
  }
  if (!VALID_ENTITY_TYPES.has(e.type)) {
    errors.push(`Entity ${e.id} has invalid type "${e.type}".`);
  }
  if (e.type === 'ground' && (typeof e.city !== 'string' || !e.city.trim())) {
    errors.push(`Ground entity ${e.id} (${e.canonicalName}) is missing required city metadata.`);
  }
  if (!Array.isArray(e.aliases)) {
    errors.push(`Entity ${e.id} must have an aliases array.`);
  }
  entityMap.set(e.id, e);
}

const seenQuestionIds = new Set();
const questionMap = new Map();
const difficultyCounts = { easy: 0, medium: 0, hard: 0 };

for (const q of questions) {
  if (!q || typeof q.id !== 'string' || !q.id.trim()) {
    errors.push(`Invalid question object: ${JSON.stringify(q)}`);
    continue;
  }
  if (seenQuestionIds.has(q.id)) {
    errors.push(`Duplicate question id: ${q.id}`);
  }
  seenQuestionIds.add(q.id);
  questionMap.set(q.id, q);

  if (typeof q.prompt !== 'string' || q.prompt.trim().length < 15) {
    errors.push(`Question ${q.id} has invalid/short prompt.`);
  }
  if (!ALLOWED_TYPES_BY_CATEGORY[q.category]) {
    errors.push(`Question ${q.id} has unknown category "${q.category}".`);
  }
  if (!VALID_DIFFICULTIES.has(q.difficulty)) {
    errors.push(`Question ${q.id} has invalid difficulty "${q.difficulty}".`);
  } else {
    difficultyCounts[q.difficulty] += 1;
  }
  if (!VALID_CLASSIFICATIONS.has(q.classification)) {
    errors.push(`Question ${q.id} has invalid/missing classification "${q.classification}".`);
  } else {
    if (q.classification === 'closed-complete' && /\bnotable\b/i.test(q.prompt || '')) {
      errors.push(`Closed-complete question ${q.id} must not use vague "notable" phrasing.`);
    }
    if (
      q.classification === 'open-curated' &&
      !/\b(notable|featured|famous|selected)\b/i.test(q.prompt || '')
    ) {
      errors.push(`Open-curated question ${q.id} prompt should clearly indicate curated scope (e.g. "notable").`);
    }
  }
  if (typeof q.source !== 'string' || q.source.trim().length < 6) {
    errors.push(`Question ${q.id} is missing source citation.`);
  }
  if (!/^\d{4}-\d{2}$/.test(q.verifiedThrough || '')) {
    errors.push(`Question ${q.id} has invalid verifiedThrough "${q.verifiedThrough}".`);
  }

  if (!q.answers || typeof q.answers !== 'object') {
    errors.push(`Question ${q.id} is missing answers object.`);
    continue;
  }

  const answerEntries = Object.entries(q.answers);
  if (answerEntries.length < 5) {
    errors.push(`Question ${q.id} must have at least 5 valid answers (found ${answerEntries.length}).`);
  }

  let ones = 0;
  let sixes = 0;
  let highTierHints = 0;
  const tiers = new Set();
  const allowedTypes = ALLOWED_TYPES_BY_CATEGORY[q.category];
  const answerDomains = new Set();

  for (const [entityId, ans] of answerEntries) {
    if (!entityMap.has(entityId)) {
      errors.push(`Question ${q.id} references unknown entity "${entityId}".`);
    } else {
      const entity = entityMap.get(entityId);
      if (allowedTypes && !allowedTypes.has(entity.type)) {
        errors.push(
          `Question ${q.id} (${q.category}) references incompatible entity "${entityId}" (type "${entity.type}").`
        );
      }
      const domain = entity.type === 'coach' || entity.type === 'player' ? 'person' : entity.type;
      answerDomains.add(domain);
    }
    if (!VALID_RUNS.has(ans.runs)) {
      errors.push(`Question ${q.id} -> ${entityId} has invalid runs: ${ans.runs}`);
    } else {
      tiers.add(ans.runs);
      if (ans.runs === 1) ones += 1;
      if (ans.runs === 6) sixes += 1;
      if (ans.tierLabel !== RUNS_TO_TIER[ans.runs]) {
        errors.push(
          `Question ${q.id} -> ${entityId} has tierLabel "${ans.tierLabel}", expected "${RUNS_TO_TIER[ans.runs]}".`
        );
      }
      if (ans.runs === 4 || ans.runs === 6) {
        if (typeof ans.hint !== 'string' || ans.hint.trim().length < 12) {
          errors.push(`Question ${q.id} -> ${entityId} (${ans.runs} runs) is missing a DRS hint.`);
        } else {
          highTierHints += 1;
        }
      }
    }
    if (typeof ans.fact !== 'string' || ans.fact.trim().length < 12) {
      errors.push(`Question ${q.id} -> ${entityId} has missing/short fact.`);
    }
    if (/krillion/i.test(ans.fact) || /krillion/i.test(ans.hint || '') || /krillion/i.test(ans.tierLabel || '')) {
      errors.push(`Question ${q.id} -> ${entityId} contains forbidden terminology.`);
    }
  }

  if (answerDomains.size > 1) {
    errors.push(`Question ${q.id} mixes incompatible answer entity domains (${[...answerDomains].join(', ')}).`);
  }
  if (ones < 2) errors.push(`Question ${q.id} needs >= 2 1-run answers (found ${ones}).`);
  if (sixes < 2) errors.push(`Question ${q.id} needs >= 2 6-run answers (found ${sixes}).`);
  if (highTierHints < 2) errors.push(`Question ${q.id} needs >= 2 DRS hints on 4/6-run answers.`);
  for (const tier of VALID_RUNS) {
    if (!tiers.has(tier)) errors.push(`Question ${q.id} is missing tier ${tier}.`);
  }
}

for (const diff of VALID_DIFFICULTIES) {
  if (difficultyCounts[diff] < 60) {
    errors.push(`Expected >= 60 "${diff}" questions, found ${difficultyCounts[diff]}.`);
  }
}

// Subset implication rules
for (const [subId, supId] of SUBSET_IMPLICATIONS) {
  const sub = questionMap.get(subId);
  const sup = questionMap.get(supId);
  if (!sub || !sup) {
    errors.push(`Subset implication rule references missing question: ${subId} -> ${supId}`);
    continue;
  }
  for (const entityId of Object.keys(sub.answers)) {
    if (!Object.hasOwn(sup.answers, entityId)) {
      errors.push(`Subset implication violation: "${entityId}" is in ${subId} but missing from ${supId}.`);
    }
  }
}

// Entity attribute predicates
for (const rule of ATTRIBUTE_IMPLICATIONS) {
  const q = questionMap.get(rule.questionId);
  if (!q) {
    errors.push(`Attribute implication rule references missing question ${rule.questionId}`);
    continue;
  }
  for (const e of entities) {
    if (rule.predicate(e) && !Object.hasOwn(q.answers, e.id)) {
      errors.push(
        `Attribute predicate violation (${rule.label}): "${e.canonicalName}" (${e.id}) must belong to ${rule.questionId}.`
      );
    }
  }
}

// Golden membership checks
for (const guard of GOLDEN_MEMBERSHIP_GUARDS) {
  const q = questionMap.get(guard.questionId);
  if (!q) {
    errors.push(`Golden guard references missing question ${guard.questionId}`);
    continue;
  }
  for (const reqId of guard.requiredIds) {
    if (!Object.hasOwn(q.answers, reqId)) {
      errors.push(`Golden member missing: "${reqId}" must belong to ${guard.questionId}.`);
    }
  }
  for (const forbId of guard.forbiddenIds) {
    if (Object.hasOwn(q.answers, forbId)) {
      errors.push(`Golden exclusion violated: "${forbId}" must NOT belong to ${guard.questionId}.`);
    }
  }
}

// Regression pairs file validation
if (!existsSync(regressionPath)) {
  errors.push('Missing data-src/regression_pairs.json.');
} else {
  const reg = JSON.parse(readFileSync(regressionPath, 'utf8'));
  const norm = (s) =>
    String(s)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const findByInput = (input) => {
    const n = norm(input);
    return entities.filter((e) => {
      const forms = [e.canonicalName, ...(e.aliases || [])];
      if (e.type === 'ground' && e.city) {
        forms.push(`${e.canonicalName} ${e.city}`);
      }
      for (const f of forms) {
        const nf = norm(f);
        if (nf === n) return true;
        if (e.type === 'player' || e.type === 'coach') {
          const toks = nf.split(' ').filter(Boolean);
          if (toks.length >= 3 && `${toks[0]} ${toks[toks.length - 1]}` === n) {
            return true;
          }
        }
      }
      return false;
    });
  };
  for (const ac of reg.accept_cases || []) {
    const q = questionMap.get(ac.questionId);
    if (!q) {
      errors.push(`regression_pairs references unknown question ${ac.questionId}`);
      continue;
    }
    for (const ansText of ac.answers || []) {
      const hits = findByInput(ansText);
      const inPool = hits.some((h) => Object.hasOwn(q.answers, h.id));
      if (!inPool) {
        errors.push(`regression_pairs accept_case missing from pool: ${ac.questionId} -> "${ansText}"`);
      }
    }
  }
}

if (!dailyOvers || typeof dailyOvers !== 'object' || Array.isArray(dailyOvers)) {
  errors.push('daily_overs.json must be a JSON object mapping ISO dates to 6-question ID arrays.');
} else {
  const dateEntries = Object.entries(dailyOvers);
  if (dateEntries.length < 30) {
    errors.push(`daily_overs.json must contain at least 30 curated dates (found ${dateEntries.length}).`);
  }
  for (const [dateKey, qIds] of dateEntries) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      errors.push(`daily_overs.json has invalid ISO date key "${dateKey}".`);
    }
    if (!Array.isArray(qIds) || qIds.length !== 6) {
      errors.push(`daily_overs.json[${dateKey}] must contain exactly 6 question IDs.`);
      continue;
    }
    const uniqueIds = new Set(qIds);
    if (uniqueIds.size !== 6) {
      errors.push(`daily_overs.json[${dateKey}] contains duplicate question IDs.`);
    }
    for (const qId of qIds) {
      if (!seenQuestionIds.has(qId)) {
        errors.push(`daily_overs.json[${dateKey}] references unknown question ID "${qId}".`);
      }
    }
  }
}

if (!skipManifest) {
  const manifest = validateCommittedArtifactsAndManifest();
  if (manifest) {
    if (manifest.entityCount !== entities.length) {
      errors.push(`Manifest entityCount (${manifest.entityCount}) != entities.json (${entities.length}). Run npm run pack:data.`);
    }
    if (manifest.questionCount !== questions.length) {
      errors.push(`Manifest questionCount (${manifest.questionCount}) != questions.json (${questions.length}). Run npm run pack:data.`);
    }
    const mMap = new Map((manifest.questions || []).map((qm) => [qm.id, qm]));
    for (const q of questions) {
      const qm = mMap.get(q.id);
      if (!qm) {
        errors.push(`Manifest missing question ${q.id}. Run npm run pack:data.`);
        continue;
      }
      const expectedHash = computeQuestionContentHash(q);
      if (qm.contentHash !== expectedHash) {
        errors.push(`Manifest contentHash drift on ${q.id}. Run npm run pack:data.`);
      }
      const expectedHist = computeTierHistogram(q.answers);
      if (JSON.stringify(qm.tierHistogram) !== JSON.stringify(expectedHist)) {
        errors.push(`Manifest tierHistogram drift on ${q.id}. Run npm run pack:data.`);
      }
    }
  }
}

if (errors.length > 0) {
  console.error(`Data validation failed with ${errors.length} error(s):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `Validated ${entities.length} entities, ${questions.length} questions (${questions.filter((q) => q.classification === 'closed-complete').length} closed-complete), ${SUBSET_IMPLICATIONS.length} subset rules, ${ATTRIBUTE_IMPLICATIONS.length} attribute predicates, and ${Object.keys(dailyOvers).length} curated daily overs cleanly.`
);
