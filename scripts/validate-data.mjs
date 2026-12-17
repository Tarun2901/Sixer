import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const VALID_ENTITY_TYPES = new Set(['player', 'ground', 'team', 'coach', 'other']);
const VALID_RUNS = new Set([1, 2, 3, 4, 6]);
const VALID_DIFFICULTIES = new Set(['easy', 'medium', 'hard']);
const ALLOWED_TYPES_BY_CATEGORY = {
  Players: new Set(['player', 'coach']),
  Coaches: new Set(['coach', 'player']),
  Grounds: new Set(['ground']),
  Teams: new Set(['team']),
  'Records & Tournaments': new Set(['player', 'coach', 'team', 'ground']),
};
const RUNS_TO_TIER = {
  1: 'Tap & Run',
  2: 'Quick Double',
  3: 'All-Run Three',
  4: 'Vintage Cut',
  6: 'Out of the Park',
};

const entitiesPath = resolve(process.cwd(), 'data-src/entities.json');
const questionsPath = resolve(process.cwd(), 'data-src/questions.json');
const dailyOversPath = resolve(process.cwd(), 'data-src/daily_overs.json');

if (!existsSync(entitiesPath) || !existsSync(questionsPath) || !existsSync(dailyOversPath)) {
  console.log(
    'Skipping plaintext data validation: local data-src/ directory is absent (CI uses committed public/data/sixer.dat).'
  );
  process.exit(0);
}

const entities = JSON.parse(readFileSync(entitiesPath, 'utf8'));
const questions = JSON.parse(readFileSync(questionsPath, 'utf8'));
const dailyOvers = JSON.parse(readFileSync(dailyOversPath, 'utf8'));

const errors = [];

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
  if (!Array.isArray(e.aliases)) {
    errors.push(`Entity ${e.id} aliases must be an array.`);
  }
  entityMap.set(e.id, e);
}

const normalizeAlias = (s) =>
  String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const aliasOwners = new Map();
for (const e of entities) {
  const forms = [e.canonicalName, ...(Array.isArray(e.aliases) ? e.aliases : [])];
  for (const rawForm of forms) {
    if (typeof rawForm !== 'string') {
      errors.push(`Entity ${e.id} has non-string alias/name: ${JSON.stringify(rawForm)}.`);
      continue;
    }
    const norm = normalizeAlias(rawForm);
    if (!norm) {
      errors.push(`Entity ${e.id} has an empty normalized alias/name ("${rawForm}").`);
      continue;
    }
    const existing = aliasOwners.get(norm);
    if (existing && existing !== e.id) {
      errors.push(
        `Alias collision on "${rawForm}" (normalized "${norm}") between "${existing}" and "${e.id}".`
      );
    } else {
      aliasOwners.set(norm, e.id);
    }
  }
}

const seenQuestionIds = new Set();
const difficultyCounts = { easy: 0, medium: 0, hard: 0 };

for (const q of questions) {
  if (!q || typeof q.id !== 'string' || !q.id.trim()) {
    errors.push(`Invalid question id: ${JSON.stringify(q)}`);
    continue;
  }
  if (seenQuestionIds.has(q.id)) {
    errors.push(`Duplicate question id: ${q.id}`);
  }
  seenQuestionIds.add(q.id);

  if (!VALID_DIFFICULTIES.has(q.difficulty)) {
    errors.push(`Question ${q.id} has invalid difficulty "${q.difficulty}".`);
  } else {
    difficultyCounts[q.difficulty] += 1;
  }

  const allowedTypes = Object.hasOwn(ALLOWED_TYPES_BY_CATEGORY, q.category)
    ? ALLOWED_TYPES_BY_CATEGORY[q.category]
    : null;
  if (!allowedTypes) {
    errors.push(`Question ${q.id} has invalid category "${q.category}".`);
  }

  if (typeof q.prompt !== 'string' || q.prompt.trim().length < 10) {
    errors.push(`Question ${q.id} prompt is too short or missing.`);
  }
  if (!q.answers || typeof q.answers !== 'object') {
    errors.push(`Question ${q.id} is missing answers map.`);
    continue;
  }

  let ones = 0;
  let sixes = 0;
  let highTierHints = 0;
  const tiers = new Set();
  const answerDomains = new Set();

  for (const [entityId, ans] of Object.entries(q.answers)) {
    const entity = entityMap.get(entityId);
    if (!entity) {
      errors.push(`Question ${q.id} references missing entity "${entityId}".`);
    } else {
      if (allowedTypes && !allowedTypes.has(entity.type)) {
        errors.push(
          `Question ${q.id} (${q.category}) -> ${entityId} has incompatible entity type "${entity.type}".`
        );
      }
      const domain = entity.type === 'player' || entity.type === 'coach' ? 'person' : entity.type;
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
          errors.push(
            `Question ${q.id} -> ${entityId} (${ans.runs} runs) is missing a DRS hint (>= 12 chars).`
          );
        } else {
          highTierHints += 1;
          if (/krillion/i.test(ans.hint)) {
            errors.push(`Question ${q.id} -> ${entityId} hint contains forbidden Krillion terminology.`);
          }
        }
      }
    }
    if (typeof ans.fact !== 'string' || ans.fact.trim().length < 12) {
      errors.push(`Question ${q.id} -> ${entityId} has missing/short fact.`);
    }
    if (/krillion/i.test(ans.fact) || /krillion/i.test(ans.tierLabel ?? '')) {
      errors.push(`Question ${q.id} -> ${entityId} contains forbidden Krillion terminology.`);
    }
  }

  if (answerDomains.size > 1) {
    errors.push(
      `Question ${q.id} mixes incompatible answer entity domains (${[...answerDomains].join(', ')}).`
    );
  }

  if (ones < 2) {
    errors.push(`Question ${q.id} must have at least 2 1-run ("Tap & Run") answers (found ${ones}).`);
  }
  if (sixes < 2) {
    errors.push(`Question ${q.id} must have at least 2 6-run ("Out of the Park") answers (found ${sixes}).`);
  }
  if (highTierHints < 2) {
    errors.push(
      `Question ${q.id} must have at least 2 DRS hints on 4/6-run answers (found ${highTierHints}).`
    );
  }
  for (const tier of VALID_RUNS) {
    if (!tiers.has(tier)) {
      errors.push(`Question ${q.id} is missing tier ${tier} (${RUNS_TO_TIER[tier]}).`);
    }
  }
}

for (const diff of VALID_DIFFICULTIES) {
  if (difficultyCounts[diff] < 60) {
    errors.push(`Expected at least 60 "${diff}" questions for full overs, found ${difficultyCounts[diff]}.`);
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

if (errors.length > 0) {
  console.error(`Data validation failed with ${errors.length} error(s):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `Data validation passed: ${entities.length} entities, ${questions.length} questions (${difficultyCounts.easy} easy / ${difficultyCounts.medium} medium / ${difficultyCounts.hard} hard), ${Object.keys(dailyOvers).length} curated daily overs verified.`
);
