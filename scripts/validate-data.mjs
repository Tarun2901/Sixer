import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const VALID_ENTITY_TYPES = new Set(['player', 'ground', 'team', 'coach', 'other']);
const VALID_RUNS = new Set([1, 2, 3, 4, 6]);
const RUNS_TO_TIER = {
  1: 'Tap & Run',
  2: 'Quick Double',
  3: 'All-Run Three',
  4: 'Vintage Cut',
  6: 'Out of the Park',
};

const entitiesPath = resolve(process.cwd(), 'src/data/entities.json');
const questionsPath = resolve(process.cwd(), 'src/data/questions.json');

const entities = JSON.parse(readFileSync(entitiesPath, 'utf8'));
const questions = JSON.parse(readFileSync(questionsPath, 'utf8'));

const errors = [];

if (!Array.isArray(entities) || entities.length < 100) {
  errors.push('entities.json must be a non-empty array with at least 100 entities.');
}
if (!Array.isArray(questions) || questions.length < 18) {
  errors.push('questions.json must be a non-empty array with at least 18 questions.');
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
  if (!Array.isArray(e.aliases)) {
    errors.push(`Entity ${e.id} aliases must be an array.`);
  }
  entityMap.set(e.id, e);
}

const seenQuestionIds = new Set();
for (const q of questions) {
  if (!q || typeof q.id !== 'string' || !q.id.trim()) {
    errors.push(`Invalid question id: ${JSON.stringify(q)}`);
    continue;
  }
  if (seenQuestionIds.has(q.id)) {
    errors.push(`Duplicate question id: ${q.id}`);
  }
  seenQuestionIds.add(q.id);

  if (typeof q.prompt !== 'string' || q.prompt.trim().length < 10) {
    errors.push(`Question ${q.id} prompt is too short or missing.`);
  }
  if (!q.answers || typeof q.answers !== 'object') {
    errors.push(`Question ${q.id} is missing answers map.`);
    continue;
  }

  let ones = 0;
  let sixes = 0;
  const tiers = new Set();

  for (const [entityId, ans] of Object.entries(q.answers)) {
    if (!entityMap.has(entityId)) {
      errors.push(`Question ${q.id} references missing entity "${entityId}".`);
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
    }
    if (typeof ans.fact !== 'string' || ans.fact.trim().length < 12) {
      errors.push(`Question ${q.id} -> ${entityId} has missing/short fact.`);
    }
    if (/krillion/i.test(ans.fact) || /krillion/i.test(ans.tierLabel ?? '')) {
      errors.push(`Question ${q.id} -> ${entityId} contains forbidden Krillion terminology.`);
    }
  }

  if (ones < 2) {
    errors.push(`Question ${q.id} must have at least 2 1-run ("Tap & Run") answers (found ${ones}).`);
  }
  if (sixes < 2) {
    errors.push(`Question ${q.id} must have at least 2 6-run ("Out of the Park") answers (found ${sixes}).`);
  }
  for (const tier of VALID_RUNS) {
    if (!tiers.has(tier)) {
      errors.push(`Question ${q.id} is missing tier ${tier} (${RUNS_TO_TIER[tier]}).`);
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
  `Data validation passed: ${entities.length} entities, ${questions.length} questions, all tiers & references verified.`
);
