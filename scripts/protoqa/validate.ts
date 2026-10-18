// Validates every seed/*.json pack file. Exit 1 with a list of problems.
// Usage: tsx scripts/protoqa/validate.ts [--root DIR]
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import type { PackFile } from '../../src/game/types';
import { validateQuestion } from '../../src/worker/index';
import { match } from '../../src/game/matcher';

const root = path.resolve(process.argv.includes('--root') ? process.argv[process.argv.indexOf('--root') + 1] : process.cwd());
const seedDirectory = path.join(root, 'seed');
const files = (await readdir(seedDirectory)).filter((file) => file.endsWith('.json')).sort();
const problems: string[] = [];
const ids = new Map<string, string>();
const texts = new Map<string, string>();
let total = 0;

for (const file of files) {
  const raw = await readFile(path.join(seedDirectory, file), 'utf8');
  if (raw.includes('ß')) problems.push(`${file}: contains "ß" (use "ss")`);
  let pack: PackFile;
  try { pack = JSON.parse(raw) as PackFile; } catch (error) { problems.push(`${file}: invalid JSON (${(error as Error).message})`); continue; }
  if (!pack.pack?.id || !pack.pack.name || !pack.pack.source || !Array.isArray(pack.questions)) { problems.push(`${file}: not a PackFile`); continue; }
  for (const question of pack.questions) {
    total += 1;
    const where = `${file}/${question.id ?? '?'}`;
    const error = validateQuestion({ ...question, packId: pack.pack.id });
    if (error) problems.push(`${where}: ${error}`);
    if (!question.id) problems.push(`${where}: missing id`);
    else if (ids.has(question.id)) problems.push(`${where}: duplicate id (also in ${ids.get(question.id)})`);
    else ids.set(question.id, file);
    const key = (question.text ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (texts.has(key)) problems.push(`${where}: duplicate question text (also ${texts.get(key)})`);
    else texts.set(key, where);
    if (!Array.isArray(question.answers)) continue;
    if (question.answers.length < 4 || question.answers.length > 8) problems.push(`${where}: needs 4–8 answers, has ${question.answers.length}`);
    let sum = 0;
    let previous = Number.POSITIVE_INFINITY;
    const aliasSeen = new Map<string, string>();
    question.answers.forEach((answer, index) => {
      if (answer.rank !== index + 1) problems.push(`${where}: rank ${answer.rank} at position ${index + 1} (ranks must be contiguous)`);
      if (answer.points > previous) problems.push(`${where}: points not non-increasing at rank ${answer.rank}`);
      previous = answer.points;
      sum += answer.points;
      if (typeof answer.label !== 'string' || !answer.label.trim() || answer.label.length > 18) problems.push(`${where}: label ${JSON.stringify(answer.label)} must be 1–18 chars`);
      for (const alias of answer.aliases ?? []) {
        if (typeof alias !== 'string' || !alias.trim()) problems.push(`${where}: empty alias at rank ${answer.rank}`);
        else {
          if (alias !== alias.toLocaleLowerCase('de-CH')) problems.push(`${where}: alias ${JSON.stringify(alias)} is not lowercase`);
          const owner = aliasSeen.get(alias);
          if (owner !== undefined) problems.push(`${where}: alias ${JSON.stringify(alias)} used by "${owner}" and "${answer.label}"`);
          else aliasSeen.set(alias, answer.label);
        }
      }
    });
    if (sum > question.surveySize) problems.push(`${where}: points sum ${sum} exceeds surveySize ${question.surveySize}`);
    // Every label and alias must reach its own answer through the real matcher, never a different one.
    const refs = question.answers.map((answer) => ({ rank: answer.rank, label: answer.label, aliases: answer.aliases, revealed: false }));
    for (const answer of question.answers) {
      for (const guess of [answer.label, ...answer.aliases]) {
        const result = match(guess, refs, 'antwort');
        if (result.rank !== answer.rank) problems.push(`${where}: "${guess}" matches ${result.rank === null ? 'nothing' : `#${result.rank}`} instead of "${answer.label}"`);
      }
    }
  }
}

if (problems.length) {
  console.error(`protoqa:validate: ${problems.length} problem(s) in ${files.length} file(s):\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
  process.exit(1);
}
console.log(`protoqa:validate: ${total} questions in ${files.length} file(s) OK.`);
