# Content: questions & answers

## Sources

| Pack | Source | Status |
|---|---|---|
| `beispiel` | `seed/questions.sample.json`, 10 hand-written questions, **points are estimates** | ready (Phase 0) |
| `alltag`, `essen`, `freizeit`, … | ProtoQA, translated and adapted by Claude Code, human-reviewed (decision 19) | Phase 5 |
| `familie` | own family survey via `/umfrage/:packId` | Phase 5 |

### ProtoQA

- Research dataset of Family-Feud-style prompts with ranked answer clusters and counts.
  Paper: <https://arxiv.org/abs/2005.00771>. Hugging Face: `community-datasets/proto_qa`.
- The train set (~9.7k questions) comes from Family-Feud-style sources with answer counts; the dev/test sets
  (a few hundred) were collected by surveying ~100 people per question.
- **Agent task before import:** inspect the actual dataset fields (download a sample first; do not assume field names),
  check the license on the dataset card, and add the required attribution to `README.md`.
- English only, US culture → needs adaptation, not just translation.

## ProtoQA pipeline (Claude Code, no Mistral; Phase 5)

Scripts live in `scripts/protoqa/`; batch format and translation rules are in `seed/protoqa/README.md`.

1. `npm run protoqa:fetch` downloads the raw ProtoQA files (once) into `seed/protoqa/raw/`.
2. `npm run protoqa:candidates` filters by rule (no US-only or adult topics, 4+ clusters) and writes `seed/protoqa/candidates.jsonl`.
3. Claude Code translates and adapts the candidates in batches of 20 (`seed/protoqa/batch-NNN.json`). It only maps German
   answers to ProtoQA cluster indices; it never writes points.
4. `npm run protoqa:build` computes points from the real counts (scaled to 100, ranks, sum <= 100), writes
   `seed/protoqa-<pack>.json` (status `draft`), `seed/protoqa/ledger.json` (used/dropped candidates) and `seed/protoqa/REVIEW.md`.
5. `npm run protoqa:validate` checks all `seed/*.json` (ranks, points, 4-8 answers, label length, lowercase unique aliases,
   no "ß", no duplicate question text or id).
6. Human review in `REVIEW.md`; corrections are applied by Claude Code, which sets `"status": "approved"` per item in the batch file.
7. `npm run db:seed` loads the packs (only approved questions are played). The original English text is kept in
   `questions.source_ref`. The board shows "UMFRAGE USA" for `protoqa` packs, since the respondents were Americans.

Attribution (CC BY 4.0) is in `README.md` under Credits.

## Weitere ProtoQA-Fragen

To add more questions later:

1. `npm run protoqa:fetch` (only if `seed/protoqa/raw/` is missing).
2. `npm run protoqa:candidates -- --skip-ledger --count N` appends N new candidates to `candidates.jsonl`. Ids already in the
   ledger or in `candidates.jsonl` are skipped. Existing lines never move, so batch N always covers lines
   (N-1)*20 to N*20-1 and old batch files stay valid. Use a multiple of 20 for N. Without `--skip-ledger` the file is rewritten
   from scratch (only do that before any batch exists).
3. Translate the new lines in batches of 20 per `seed/protoqa/README.md`; batch numbers continue (`batch-009.json`, ...).
4. `npm run protoqa:build`, then `npm run protoqa:validate`.
5. Review `seed/protoqa/REVIEW.md`, give corrections to Claude Code, set the items to `approved`, build again.
6. `npm run db:seed` (local) and `npm run db:seed:remote` (production).

## Family survey (Phase 5)

1. In the editor: create pack `familie`, enter question texts only (no answers).
2. Share `/umfrage/familie` (behind Cloudflare Access or a simple pack-level share token — decide in Phase 5,
   note in DECISIONS).
3. Relatives answer free text. Stored in `survey_responses`.
4. Editor → "Antworten clustern": Mistral groups raw answers into clusters with a label + aliases; host merges/splits,
   counts become points, `survey_size` = number of respondents.
5. Board line shows "WIR HABEN 14 LEUTE GEFRAGT" (uses `survey_size`).

## JSON format (`seed/*.json`, import/export)

```json
{
  "pack": { "id": "beispiel", "name": "Beispiel", "source": "manual" },
  "questions": [
    {
      "id": "bsp-001",
      "text": "Nennen Sie etwas, das man vor dem Schlafengehen macht.",
      "surveySize": 100,
      "difficulty": 1,
      "status": "approved",
      "answers": [
        { "rank": 1, "label": "Zähne putzen", "points": 38, "aliases": ["zahnbürste", "zähneputzen"] }
      ]
    }
  ]
}
```

Rules (validated by `seed-d1.ts` and the editor): ranks 1..n contiguous, points non-increasing,
sum ≤ `surveySize`, 4–8 answers, label ≤ 18 characters, aliases lowercase.
