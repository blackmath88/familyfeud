# Decisions

Short log. Newest at the bottom. Format: decision — why.

## Made during planning (2026-10-17)

1. **Repo with real backend, not a single HTML file** — questions in a database, games persisted, editor, survey.
2. **Cloudflare Worker + D1 + Access** — same stack as other projects (180° Feedback, FFOS); free tier is enough.
3. **Mistral server-side only** — key stays a Worker secret; also avoids browser CORS/hosting limits.
4. **Durable Objects only for cross-device sync (Phase 6)** — available on the Workers Free plan with the SQLite
   backend (100k requests/day, 13,000 GB-s/day); WebSocket Hibernation keeps duration near zero. v1 uses
   BroadcastChannel (two windows, one laptop), which is enough for the first game night.
5. **No XState** — ~7 phases; a pure reducer with a `switch` is easier to read and test. Undo via state history.
6. **Matcher = local pipeline first, LLM second** — normalize → aliases → Kölner Phonetik → fuzzy → confidence.
   Mistral judges only unsure/miss cases and never reveals without host confirmation (unless the setup toggle is on).
7. **A miss never costs a strike automatically** — host confirms with `X`, because speech recognition errors
   must not decide the game.
8. **Wake word "Antwort" + Space push-to-talk + typing** — all three always available; keyboard-only must work.
9. **Browser SpeechRecognition (Chrome/Edge), `de-DE` default** — Swiss German dialect is recognized poorly;
   players speak Hochdeutsch. `de-CH` selectable for testing. Voxtral = backlog.
10. **Host is authoritative, board renders a `BoardView`** — no hidden answers ever leave the host.
11. **Own title "FAMILIEN-QUIZ", own pixel logo, synthesized sounds** — "Familien Duell" is an RTL/Fremantle brand.
12. **Questions: ProtoQA (translated/adapted with Mistral, human-reviewed) + own family survey** — no structured
    German dataset exists; US rankings partly don't fit, the family survey is the more fun source anyway.
13. **Exactly 2 teams in v1**, each 1–6 players.
14. **UI German (Swiss spelling, "ss"), code/docs English.**

15. **Visual direction v2: CRT centre, playful studio surround** — preserve the original amber/VT323/dotted-line screen and lime total; add a gold bulb marquee, blue/violet set, warm/cool lights, reflective floor, team podiums and face-off pillars. Use the US set reference for atmosphere, never its logo or oval silhouette. The redirect affects Lane B and VISUAL_SPEC only; the shared types and host visual design are unchanged. All effects must support reduced motion. This user-selected direction supersedes the grey outer frame / black stage, not the CRT.

## Changed after first deploy (2026-10-18)

16. **Free-for-all instead of two teams** — the family wants everyone to play for themselves. Replaces decision 13.
    `types.ts`: `GameConfig.teams` → `players` (1–10, each with an animal avatar); face-off and steal removed.
    Lap rule: players guess in turn, one guess each; a hit scores points × multiplier for the guesser; a miss passes;
    the round ends when the board is cleared or after a full lap without a hit. Starting player rotates per round.
17. **Monochrome amber board** — the lime/yellow screen clashed with the gold marquee and violet stage; one amber
    phosphor tint, larger and less blurred text for readability. Team podiums → player podiums with avatars.
18. **Pixel-art animal avatars, own artwork** — 16×16 single-colour SVGs drawn in code (no image assets, no
    copyrighted creatures); random on add, click to cycle.
19. **ProtoQA questions translated by Claude Code, points computed by script** — no Mistral pipeline. Translators map
    each German answer to ProtoQA cluster indices; `scripts/protoqa/build.ts` computes points from the real counts
    (scaled to 100), so points are never invented. One seed file per pack (`seed/protoqa-<pack>.json`), since a
    PackFile holds one pack. `types.ts`: `Question.source` + `BoardView.surveySource` so the board can label
    ProtoQA questions "UMFRAGE USA" (the surveys were US respondents).
20. **"Frage überspringen" on the host** — the host can drop an unsuitable question mid-game. `POST /api/games/:id/skip`
    sets the question back to `draft` (so it is never dealt again until re-approved) and links a random playable
    replacement from the game's packs to that round; `REPLACE_QUESTION` restarts the round with it and takes back
    any points scored in that round. Undo restores the old question in the game, not its database status.
