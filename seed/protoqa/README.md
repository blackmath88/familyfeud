# ProtoQA → German batches

Source: [ProtoQA](https://github.com/iesl/protoqa-data) (Boratko et al., 2020), CC BY 4.0, commit `9fb72b4e`.
`candidates.jsonl` is produced by `scripts/protoqa/candidates.ts`; batch N covers candidate lines
`(N-1)*20 … N*20-1` (0-based). Each candidate: `{ id, source, question, totalcount, clusters: [{count, answers[]}] }`,
clusters sorted by count, top 8. Cluster index = position in that array.
`candidates.ts --skip-ledger` only appends new lines, so these batch ranges never shift (see `docs/CONTENT.md`).

## Batch file `batch-NNN.json` (written by the translator, one per batch)

```json
{
  "batch": 1,
  "items": [
    {
      "protoqaId": "r1q2",
      "keep": true,
      "packId": "alltag",
      "text": "Nennen Sie etwas, das man vor dem Verlassen des Hauses macht.",
      "difficulty": 1,
      "answers": [
        { "label": "Zähne putzen", "aliases": ["zähneputzen", "zahnbürste", "zähne"], "clusters": [0] },
        { "label": "Frühstücken", "aliases": ["frühstück", "essen", "kaffee trinken"], "clusters": [1, 4] }
      ],
      "flags": ["merged 1+4: breakfast/coffee are one answer in German"]
    },
    { "protoqaId": "train_q42", "keep": false, "reason": "US-only (Thanksgiving)" }
  ]
}
```

- **No points in batch files.** `scripts/protoqa/build.ts` computes points = round(sum of the mapped cluster
  counts × 100 / totalcount), sorts by points, assigns ranks, and writes `seed/protoqa-<pack>.json`.
- Every candidate of the batch appears exactly once in `items` (kept or dropped with a reason).
- A cluster index may be used by at most one answer. Unmapped clusters are dropped (say why in `flags` if it
  is a top-4 cluster).
- Optional `"status": "approved"` on an item after human review; default is draft.

## Translation and adaptation rules

- Question in the show's style: "Nennen Sie etwas, das …" / "Nennen Sie einen …" / "Was …?". Hochdeutsch,
  Swiss spelling (never "ß", always "ss"). Family-friendly (kids play).
- Adapt, don't just translate: US specifics become Swiss/German equivalents only when the answer clusters still
  fit. If the question only works in the US, drop it.
- Labels: ≤ 18 characters, short (1–3 words), capitalised like normal German nouns/phrases.
- Aliases: 3–8 per answer, lowercase, what players would actually say: synonyms, singular/plural,
  dialect-neutral spoken variants, common Swiss words (e.g. "velo" for Fahrrad, "znüni"), English loanwords people use.
  Don't repeat the label itself.
- Merge clusters that are the same answer in German (list all indices). Drop clusters that make no sense in
  Switzerland.
- Drop the whole question if fewer than 4 answers remain, it is US-only, about celebrities/brands unknown here,
  adult/unsuitable for kids, or wordplay that doesn't survive translation.
- `difficulty`: 1 = obvious top answers, 2 = normal, 3 = tricky.
- Packs: `alltag` (Alltag), `essen` (Essen & Trinken), `freizeit` (Freizeit & Sport), `zuhause` (Zuhause),
  `arbeit-schule` (Arbeit & Schule), `menschen` (Menschen & Beziehungen), `tiere-natur` (Tiere & Natur).
- `flags`: note merges, dropped top clusters, adaptations ("adapted: mall → Einkaufszentrum") and unsure
  translations ("unsure: …") so the reviewer can find them.
