// Filters raw ProtoQA questions by rule and writes seed/protoqa/candidates.jsonl.
// Crowdsourced dev questions first, then an evenly spread sample of train questions (topic mix).
// Usage: tsx scripts/protoqa/candidates.ts [--count N] [--skip-ledger]
// With --skip-ledger the existing candidates.jsonl is KEPT and new candidates are APPENDED (ledger ids and
// ids already in candidates.jsonl are skipped). Line numbers therefore never shift, so batch N always covers
// lines (N-1)*20 … N*20-1 and old batch files stay valid. Without the flag the file is rewritten from scratch.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface Candidate {
  id: string;
  source: 'crowdsource' | 'scraped';
  question: string;
  totalcount: number;
  clusters: { count: number; answers: string[] }[]; // top 8 by count
}

interface Raw {
  question: { question: string };
  'answers-cleaned'?: { count: number; answers: string[] }[];
  'answer-clusters'?: { count: number; answers: string[] }[];
  metadata: { id: string; totalcount: number };
}

const US_ONLY = /\b(thanksgiving|baseball|football|super ?bowl|walmart|irs|fourth of july|4th of july|nfl|nba|mlb|nascar|halloween|memorial day|labor day|congress|senator|president|republican|democrat|dollar|bucks|cents?|quarter|dime|nickel|penny|high school|college|fraternity|sorority|prom|yankees|hollywood|las vegas|texas|california|florida|new york|states?\b|american|america|usa|u\.s\.|state fair|mall|drive[- ]thru|tailgat|hot dog|peanut butter|root beer|soda pop|pickup truck|county|sheriff|marines|cheerleader|gun|rifle)\b/i;
const ADULT = /\b(sex|sexy|naked|nude|strip|drunk|beer|wine|alcohol|liquor|booze|bar\b|drug|marijuana|weed|cocaine|condom|affair|cheat|cheating|kill|murder|dead|death|die|funeral|divorce|prison|jail|crime|bra|underwear|lingerie|bedroom|honeymoon|kiss|kissing|date|dating|girlfriend|boyfriend|smoke|smoking|cigarette|casino|gambl|weapon|violence|toilet|bathroom|fart|poop|pee)\b/i;
const NOT_PLAYABLE = /numeric only|how many|how much|what year|what age|percent|\(.*\)/i;

const root = process.cwd();
const rawDirectory = path.join(root, 'seed', 'protoqa', 'raw');
const args = process.argv.slice(2);
const count = Number(args[args.indexOf('--count') + 1]) || 140;
const skipLedger = args.includes('--skip-ledger');

const candidatesFile = path.join(root, 'seed', 'protoqa', 'candidates.jsonl');
const used = new Set<string>();
let existing: string[] = [];
if (skipLedger) {
  existing = (await readFile(candidatesFile, 'utf8').catch(() => '')).split('\n').filter(Boolean);
  for (const line of existing) used.add((JSON.parse(line) as Candidate).id);
  if (existing.length % 20 !== 0) console.warn(`warning: ${existing.length} existing candidates is not a multiple of 20; batch ranges will not align`);
  const ledger = JSON.parse(await readFile(path.join(root, 'seed', 'protoqa', 'ledger.json'), 'utf8').catch(() => '{"entries":[]}')) as { entries: { id: string }[] };
  for (const entry of ledger.entries) used.add(entry.id);
}

const crowd = (await readJsonl(path.join(rawDirectory, 'crowdsource_dev.jsonl'))).map((raw) => toCandidate(raw, 'crowdsource'));
const train = (await readJsonl(path.join(rawDirectory, 'protoqa_train.jsonl'))).map((raw) => toCandidate(raw, 'scraped'));
const keep = (candidate: Candidate) => candidate.clusters.length >= 4 && candidate.totalcount >= 50
  && !US_ONLY.test(candidate.question) && !ADULT.test(candidate.question) && !NOT_PLAYABLE.test(candidate.question)
  && !used.has(candidate.id);

const crowdKept = crowd.filter(keep);
const trainKept = dedupe(train.filter(keep));
const remaining = Math.max(0, count - crowdKept.length);
// Even spread over the train file: neighbouring ids tend to share a topic, so striding mixes topics.
const stride = Math.max(1, Math.floor(trainKept.length / Math.max(1, remaining)));
const sampled = trainKept.filter((_, index) => index % stride === 0).slice(0, remaining);
const selected = [...crowdKept, ...sampled].slice(0, count);

await writeFile(candidatesFile, [...existing, ...selected.map((candidate) => JSON.stringify(candidate))].join('\n') + '\n');
console.log(`${crowdKept.length}/${crowd.length} crowdsourced and ${sampled.length} of ${trainKept.length} eligible scraped questions → ${selected.length} candidates${skipLedger ? ` appended to ${existing.length} existing (${used.size} ids skipped)` : ''}`);

function toCandidate(raw: Raw, source: Candidate['source']): Candidate {
  const clusters = (raw['answers-cleaned'] ?? raw['answer-clusters'] ?? [])
    .map((cluster) => ({ count: cluster.count, answers: cluster.answers }))
    .sort((left, right) => right.count - left.count)
    .slice(0, 8);
  return { id: raw.metadata.id, source, question: raw.question.question.trim(), totalcount: raw.metadata.totalcount, clusters };
}

function dedupe(candidates: Candidate[]): Candidate[] {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const key = candidate.question.toLowerCase().replace(/[^a-z ]/g, '').trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function readJsonl(file: string): Promise<Raw[]> {
  return (await readFile(file, 'utf8')).split('\n').filter(Boolean).map((line) => JSON.parse(line) as Raw);
}
