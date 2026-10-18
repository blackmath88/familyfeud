// Downloads the pinned ProtoQA files (CC BY 4.0, https://github.com/iesl/protoqa-data) into seed/protoqa/raw/.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const COMMIT = '9fb72b4e7d41a7d3a9766c33ef66c78d7a100b41';
const FILES = ['data/dev/crowdsource_dev.jsonl', 'data/train/protoqa_train.jsonl'];
const rawDirectory = path.join(process.cwd(), 'seed', 'protoqa', 'raw');

await mkdir(rawDirectory, { recursive: true });
for (const file of FILES) {
  const url = `https://raw.githubusercontent.com/iesl/protoqa-data/${COMMIT}/${file}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const target = path.join(rawDirectory, path.basename(file));
  await writeFile(target, await response.text());
  console.log(`${file} → ${path.relative(process.cwd(), target)}`);
}
