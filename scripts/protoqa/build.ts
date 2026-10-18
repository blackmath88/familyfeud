// Builds seed/protoqa-<pack>.json, seed/protoqa/ledger.json and seed/protoqa/REVIEW.md from
// seed/protoqa/candidates.jsonl + seed/protoqa/batch-*.json. Idempotent: every run rewrites all outputs.
// Usage: tsx scripts/protoqa/build.ts [--root DIR]   (DIR defaults to the repo root; used by tests)
// Batch N covers candidates.jsonl lines (N-1)*20 … N*20-1 (0-based). candidates.ts --skip-ledger only appends,
// so these ranges never shift when more candidates are generated later.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { PackFile, QuestionInput } from '../../src/game/types';
import type { Candidate } from './candidates';

export const BATCH_SIZE = 20;
const PROTOQA_COMMIT = '9fb72b4e…';
const SURVEY_SIZE = 100;
const PACK_NAMES: Record<string, string> = {
  alltag: 'Alltag', essen: 'Essen & Trinken', freizeit: 'Freizeit & Sport', zuhause: 'Zuhause',
  'arbeit-schule': 'Arbeit & Schule', menschen: 'Menschen & Beziehungen', 'tiere-natur': 'Tiere & Natur',
};

interface BatchAnswer { label: string; aliases: string[]; clusters: number[] }
interface BatchItem {
  protoqaId: string; keep: boolean; reason?: string; packId?: string; text?: string; difficulty?: 1 | 2 | 3;
  answers?: BatchAnswer[]; flags?: string[]; status?: 'draft' | 'approved';
}
interface BatchFile { batch: number; items: BatchItem[] }
type SeedQuestion = QuestionInput & { id: string; sourceRef: string };
interface Built { question: SeedQuestion; item: BatchItem; candidate: Candidate; batch: number; points: number[] }
interface Dropped { candidate: Candidate; batch: number; reason: string }
interface LedgerEntry { id: string; status: 'used' | 'dropped'; questionId?: string; reason?: string }

const root = path.resolve(process.argv.includes('--root') ? process.argv[process.argv.indexOf('--root') + 1] : process.cwd());

/** Points per answer from the mapped cluster counts, scaled to 100 and forced to sum ≤ 100. */
export function computePoints(counts: number[], totalcount: number): number[] {
  const points = counts.map((count) => Math.round(count * SURVEY_SIZE / totalcount));
  let excess = points.reduce((sum, value) => sum + value, 0) - SURVEY_SIZE;
  for (let index = points.length - 1; excess > 0 && index >= 0;) {
    if (points[index] === 0) { index -= 1; continue; }
    points[index] -= 1;
    excess -= 1;
  }
  return points;
}

export function sanitizeId(protoqaId: string): string {
  return `pqa-${protoqaId.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')}`;
}

async function main(): Promise<void> {
  const protoDir = path.join(root, 'seed', 'protoqa');
  const candidates = (await readFile(path.join(protoDir, 'candidates.jsonl'), 'utf8')).split('\n').filter(Boolean)
    .map((line) => JSON.parse(line) as Candidate);
  const batchFiles = (await readdir(protoDir)).filter((file) => /^batch-\d+\.json$/.test(file)).sort();
  const errors: string[] = [];
  const built: Built[] = [];
  const dropped: Dropped[] = [];
  const seenIds = new Set<string>();
  const seenQuestionIds = new Map<string, string>();
  const batchNumbers: number[] = [];

  for (const file of batchFiles) {
    let batch: BatchFile;
    try { batch = JSON.parse(await readFile(path.join(protoDir, file), 'utf8')) as BatchFile; } catch (error) {
      errors.push(`${file}: invalid JSON (${(error as Error).message})`);
      continue;
    }
    const number = Number(file.match(/\d+/)![0]);
    if (batch.batch !== number) errors.push(`${file}: "batch" is ${String(batch.batch)}, expected ${number}`);
    if (!Array.isArray(batch.items)) { errors.push(`${file}: "items" must be an array`); continue; }
    batchNumbers.push(number);
    const range = candidates.slice((number - 1) * BATCH_SIZE, number * BATCH_SIZE);
    if (!range.length) errors.push(`${file}: no candidates in lines ${(number - 1) * BATCH_SIZE}…${number * BATCH_SIZE - 1}`);
    const byId = new Map(range.map((candidate) => [candidate.id, candidate]));
    const itemIds = new Set<string>();
    for (const item of batch.items) {
      const where = `${file}/${item.protoqaId}`;
      const candidate = byId.get(item.protoqaId);
      if (!candidate) { errors.push(`${where}: protoqaId is not in the candidate range of this batch`); continue; }
      if (itemIds.has(item.protoqaId)) { errors.push(`${where}: appears twice in the batch`); continue; }
      itemIds.add(item.protoqaId);
      if (seenIds.has(item.protoqaId)) { errors.push(`${where}: already used in another batch`); continue; }
      seenIds.add(item.protoqaId);
      if (!item.keep) {
        if (!item.reason) errors.push(`${where}: dropped items need a "reason"`);
        dropped.push({ candidate, batch: number, reason: item.reason ?? 'no reason given' });
        continue;
      }
      const result = buildQuestion(item, candidate, number, where, errors);
      if (!result) continue;
      if ('reason' in result) { dropped.push({ candidate, batch: number, reason: result.reason }); continue; }
      const other = seenQuestionIds.get(result.question.id);
      if (other) { errors.push(`${where}: question id ${result.question.id} collides with ${other}`); continue; }
      seenQuestionIds.set(result.question.id, where);
      built.push(result);
    }
    for (const candidate of range) {
      if (!itemIds.has(candidate.id)) errors.push(`${file}: candidate ${candidate.id} is missing from items`);
    }
  }

  if (errors.length) {
    console.error(`protoqa:build failed with ${errors.length} error(s):\n${errors.map((error) => `  - ${error}`).join('\n')}`);
    process.exit(1);
  }

  // Pack files (only packs with questions).
  const byPack = new Map<string, Built[]>();
  for (const entry of built) {
    const list = byPack.get(entry.question.packId) ?? [];
    list.push(entry);
    byPack.set(entry.question.packId, list);
  }
  for (const [packId, entries] of byPack) {
    const file: PackFile = { pack: { id: packId, name: PACK_NAMES[packId], source: 'protoqa' }, questions: entries.map((entry) => entry.question) };
    await writeFile(path.join(root, 'seed', `protoqa-${packId}.json`), `${JSON.stringify(file, null, 2)}\n`);
  }

  // Ledger.
  const entries: LedgerEntry[] = [
    ...built.map((entry): LedgerEntry => ({ id: entry.candidate.id, status: 'used', questionId: entry.question.id })),
    ...dropped.map((entry): LedgerEntry => ({ id: entry.candidate.id, status: 'dropped', reason: entry.reason })),
  ].sort((left, right) => candidates.findIndex((c) => c.id === left.id) - candidates.findIndex((c) => c.id === right.id));
  await mkdir(protoDir, { recursive: true });
  await writeFile(path.join(protoDir, 'ledger.json'), `${JSON.stringify({ commit: PROTOQA_COMMIT, entries }, null, 2)}\n`);
  await writeFile(path.join(protoDir, 'REVIEW.md'), renderReview(built, dropped, batchNumbers));

  const packSummary = [...byPack].map(([id, list]) => `${id}: ${list.length}`).join(', ') || 'none';
  console.log(`${built.length} questions built (${packSummary}), ${dropped.length} dropped, from ${batchFiles.length} batch file(s).`);
}

function buildQuestion(item: BatchItem, candidate: Candidate, batch: number, where: string, errors: string[]): Built | { reason: string } | null {
  const before = errors.length;
  if (!item.packId || !(item.packId in PACK_NAMES)) errors.push(`${where}: unknown packId ${JSON.stringify(item.packId)}`);
  if (typeof item.text !== 'string' || !item.text.trim()) errors.push(`${where}: missing "text"`);
  if (![1, 2, 3].includes(item.difficulty as number)) errors.push(`${where}: difficulty must be 1, 2 or 3`);
  if (!Array.isArray(item.answers) || !item.answers.length) { errors.push(`${where}: missing "answers"`); return null; }
  const used = new Set<number>();
  const mapped = item.answers.map((answer, position) => {
    if (!Array.isArray(answer.clusters) || !answer.clusters.length) errors.push(`${where}: answer ${position + 1} has no clusters`);
    let count = 0;
    for (const index of answer.clusters ?? []) {
      if (!Number.isInteger(index) || index < 0 || index >= candidate.clusters.length) {
        errors.push(`${where}: cluster index ${String(index)} out of range (0…${candidate.clusters.length - 1})`);
      } else if (used.has(index)) {
        errors.push(`${where}: cluster index ${index} used twice`);
      } else {
        used.add(index);
        count += candidate.clusters[index].count;
      }
    }
    return { answer, count, position };
  });
  if (errors.length > before) return null;

  const points = computePoints(mapped.map((entry) => entry.count), candidate.totalcount);
  const ranked = mapped.map((entry, index) => ({ ...entry, points: points[index] }))
    .sort((left, right) => right.points - left.points || left.position - right.position) // stable
    .filter((entry) => entry.points > 0);
  if (ranked.length < 4) return { reason: 'fewer than 4 answers after build' };

  const id = sanitizeId(candidate.id);
  const question: SeedQuestion = {
    id, packId: item.packId!, text: item.text!.trim(), surveySize: SURVEY_SIZE, difficulty: item.difficulty!,
    status: item.status ?? 'draft',
    answers: ranked.map((entry, index) => ({ rank: index + 1, label: entry.answer.label, points: entry.points, aliases: entry.answer.aliases ?? [] })),
    sourceRef: JSON.stringify({ protoqaId: candidate.id, en: candidate.question, totalcount: candidate.totalcount, source: candidate.source }),
  };
  return { question, item, candidate, batch, points: ranked.map((entry) => entry.points) };
}

function cell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function renderReview(built: Built[], dropped: Dropped[], batchNumbers: number[]): string {
  const lines = [
    '# ProtoQA review',
    '',
    'Generated by `npm run protoqa:build` from `seed/protoqa/batch-*.json` — do not edit this file by hand, it is rewritten on every build.',
    '',
    '**How to review**',
    '',
    '1. Read each question below: English original, German question, answers with points and aliases, and the flags.',
    '2. Note corrections in your own words next to the question (copy its id, e.g. `pqa-r1q2`) in a "Korrekturen" note,',
    '   for example "Antwort 3 streichen", "Label: Zähneputzen", "Alias zahnpasta ergänzen", "Frage verwerfen".',
    '3. Give the notes to Claude Code and ask it to apply them and set `status` to `approved` in the batch files',
    '   (only approved questions are played), then rebuild with `npm run protoqa:build` and `npm run protoqa:validate`.',
    '',
    `Points are computed by the build script from the original survey counts (scaled to ${SURVEY_SIZE}); they are never invented.`,
    '',
    `Total: ${built.length} questions (${built.filter((entry) => entry.question.status === 'approved').length} approved), ${dropped.length} dropped.`,
    '',
  ];
  for (const batch of [...batchNumbers].sort((a, b) => a - b)) {
    lines.push(`## Batch ${String(batch).padStart(3, '0')}`, '');
    const kept = built.filter((entry) => entry.batch === batch);
    if (!kept.length) lines.push('_No questions kept._', '');
    for (const entry of kept) {
      const { question, candidate, item } = entry;
      const answers = question.answers.map((answer) => `${answer.rank}. **${cell(answer.label)}** (${answer.points})${answer.aliases.length ? ` — ${cell(answer.aliases.join(', '))}` : ''}`).join('<br>');
      lines.push(
        `### ${question.id}`, '',
        '| | |', '|---|---|',
        `| English | ${cell(candidate.question)} (${candidate.source}, n=${candidate.totalcount}) |`,
        `| Frage | ${cell(question.text)} |`,
        `| Paket | ${question.packId} |`,
        `| Schwierigkeit | ${question.difficulty} |`,
        `| Status | ${question.status} |`,
        `| Antworten | ${answers} |`,
        `| Flags | ${item.flags?.length ? cell(item.flags.join('; ')) : '—'} |`,
        '| Korrekturen | |', '',
      );
    }
    const drops = dropped.filter((entry) => entry.batch === batch);
    if (drops.length) {
      lines.push(`### Dropped in batch ${String(batch).padStart(3, '0')}`, '');
      for (const entry of drops) lines.push(`- \`${entry.candidate.id}\` ${entry.candidate.question} — _${entry.reason}_`);
      lines.push('');
    }
  }
  return `${lines.join('\n')}\n`;
}

await main();
