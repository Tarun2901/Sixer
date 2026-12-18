import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

function normalizeReportText(raw) {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function triageMissingReports(rawReports, { entities = [], questions = [] } = {}) {
  const questionMap = new Map(questions.map((q) => [q.id, q]));
  const entityNormIndex = new Map();
  for (const e of entities) {
    const forms = [e.canonicalName, ...(e.aliases || [])];
    if (e.type === 'ground' && e.city) forms.push(`${e.canonicalName} ${e.city}`);
    for (const f of forms) {
      const n = normalizeReportText(f);
      if (!n) continue;
      if (!entityNormIndex.has(n)) entityNormIndex.set(n, []);
      entityNormIndex.get(n).push(e);
    }
  }

  const dedupeSeen = new Set();
  const grouped = new Map();

  for (const item of rawReports || []) {
    if (!item || typeof item !== 'object') continue;
    const questionId = String(item.questionId || item.question_id || '').trim();
    const submittedText = String(item.submittedText || item.submitted_text || '').trim();
    const normText = normalizeReportText(item.normalizedText || item.normalized_text || submittedText);
    if (!questionId || !normText) continue;

    const fingerprint = `${questionId}|${normText}|${String(item.deviceId || item.device_id || '')}|${String(item.createdAt || item.created_at || '')}`;
    if (dedupeSeen.has(fingerprint)) continue;
    dedupeSeen.add(fingerprint);

    const groupKey = `${questionId}::${normText}`;
    if (!grouped.has(groupKey)) {
      const q = questionMap.get(questionId);
      const matchedEntities = entityNormIndex.get(normText) || [];
      const alreadyAcceptedIds = q
        ? matchedEntities.filter((e) => Object.hasOwn(q.answers || {}, e.id)).map((e) => e.id)
        : [];
      grouped.set(groupKey, {
        questionId,
        prompt: q?.prompt || String(item.prompt || ''),
        classification: q?.classification || 'unknown',
        normalizedText: normText,
        sampleSubmissions: [],
        count: 0,
        lastReportedAt: '',
        matchedEntityIds: matchedEntities.map((e) => `${e.id} (${e.canonicalName})`),
        alreadyInPool: alreadyAcceptedIds.length > 0,
      });
    }

    const bucket = grouped.get(groupKey);
    bucket.count += 1;
    if (submittedText && !bucket.sampleSubmissions.includes(submittedText) && bucket.sampleSubmissions.length < 5) {
      bucket.sampleSubmissions.push(submittedText);
    }
    const ts = String(item.createdAt || item.created_at || '');
    if (ts > bucket.lastReportedAt) {
      bucket.lastReportedAt = ts;
    }
  }

  return Array.from(grouped.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.questionId.localeCompare(b.questionId) || a.normalizedText.localeCompare(b.normalizedText);
  });
}

function parseCliArgs(argv) {
  const opts = { input: '', out: '' };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--input' && argv[i + 1]) {
      opts.input = argv[++i];
    } else if (argv[i] === '--out' && argv[i + 1]) {
      opts.out = argv[++i];
    } else if (!argv[i].startsWith('--') && !opts.input) {
      opts.input = argv[i];
    }
  }
  return opts;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const opts = parseCliArgs(process.argv.slice(2));
  const rootDir = process.cwd();
  const entitiesPath = resolve(rootDir, 'data-src/entities.json');
  const questionsPath = resolve(rootDir, 'data-src/questions.json');
  const entities = existsSync(entitiesPath) ? JSON.parse(readFileSync(entitiesPath, 'utf8')) : [];
  const questions = existsSync(questionsPath) ? JSON.parse(readFileSync(questionsPath, 'utf8')) : [];

  let rawReports = [];
  if (opts.input) {
    rawReports = JSON.parse(readFileSync(resolve(rootDir, opts.input), 'utf8'));
  }
  const summary = triageMissingReports(rawReports, { entities, questions });
  const payload = JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      rawCount: Array.isArray(rawReports) ? rawReports.length : 0,
      groupedCount: summary.length,
      groups: summary,
    },
    null,
    2
  );
  if (opts.out) {
    writeFileSync(resolve(rootDir, opts.out), `${payload}\n`, 'utf8');
    console.log(`Wrote ${summary.length} grouped report bucket(s) to ${opts.out}.`);
  } else {
    console.log(payload);
  }
}
