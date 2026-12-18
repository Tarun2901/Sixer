import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildManifestObject, renderPoolAuditDoc } from './data-rules.mjs';

const rootDir = process.cwd();
const entitiesPath = resolve(rootDir, 'data-src/entities.json');
const questionsPath = resolve(rootDir, 'data-src/questions.json');
const dailyOversPath = resolve(rootDir, 'data-src/daily_overs.json');
const datPath = resolve(rootDir, 'public/data/sixer.dat');
const auditPath = resolve(rootDir, 'docs/POOL_AUDIT.md');
const manifestPath = resolve(rootDir, 'docs/pool-manifest.json');

const entities = JSON.parse(readFileSync(entitiesPath, 'utf8'));
const questions = JSON.parse(readFileSync(questionsPath, 'utf8'));
const dailyOvers = JSON.parse(readFileSync(dailyOversPath, 'utf8'));
const datBuffer = readFileSync(datPath);

const auditDocText = renderPoolAuditDoc({ entities, questions, dailyOvers });
writeFileSync(auditPath, `${auditDocText}\n`, 'utf8');
const writtenAuditText = readFileSync(auditPath, 'utf8');

const manifest = buildManifestObject({
  entities,
  questions,
  dailyOvers,
  datBuffer,
  auditDocText: writtenAuditText,
});

writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(
  `Generated docs/POOL_AUDIT.md and docs/pool-manifest.json (${manifest.questionCount} questions: ${manifest.closedCount} closed-complete, ${manifest.openCount} open-curated; sixer.dat=${manifest.encryptedBytes} bytes).`
);
