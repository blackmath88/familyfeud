# Concept

## The idea

A survey quiz for the family living room. A question appears ("Nennen Sie etwas, das man vor dem Schlafengehen macht"),
the board hides the top answers people gave, and the players take turns guessing them, everyone for themselves. It's not about being right,
it's about guessing what most people said. That is the fun: arguing about what "die Leute" think.

Played with: one laptop (host), one TV (board), 4–12 people, 30–60 minutes.

## Roles

- **Host**: one person runs `/host`. Can confirm, override, undo. Also plays if they want (no secrets on the host screen
  until an answer is revealed, except in "Spielleiter-Modus", see below).
- **Players**: 1–10, everyone plays for themselves. Each player has a name and a pixel-art animal avatar.
- **Board**: `/board` on the TV, fullscreen, no controls.

## Setup (`/setup`)

1. Players: name + avatar per row (add/remove rows). A new player gets a random free animal; click the
   avatar to cycle to the next free one.
2. Number of rounds: 3–10 (default 5).
3. Multipliers: default `1,1,2,2,3`; last round always ×3. Editable as a simple comma list.
4. Question packs: checkboxes (e.g. "Alltag", "Essen", "Familie intern"). Questions already played in earlier games
   are skipped unless "Wiederholungen erlauben" is checked.
5. Voice: on/off, language `de-DE` (default) or `de-CH`, wake word (default "Antwort").
6. Spielleiter-Modus: on = host sees all answers from the start (classic host). Off = host sees answers only when revealed
   (host plays along). Default off.
7. "Spiel starten" → creates the game in D1, opens `/host`, shows a button "Brett öffnen" that opens `/board` in a new window.

## Round flow

```
roundIntro → playing → roundEnd → next round | gameOver
```

### roundIntro
Board shows "RUNDE 2 · ×1" and the question typed out letter by letter. All slots show `--`.

### playing (lap rule)
- Players guess in turn order, **one guess each**. The starting player rotates every round.
- Hit → slot reveals (typewriter + ding); the guesser immediately scores points × round multiplier.
- Miss, or a duplicate of a revealed answer ("SCHON GENANNT") → no points, the next player's turn.
- The round ends when all slots are revealed, or after a **full lap without a hit**
  (consecutive misses = number of players). The host can also end the round with "Runde beenden".

### roundEnd
- The board shows who scored the most this round.
- Remaining hidden answers are revealed one after another (dimmed, no points). Families love this part.
- Host presses `N` for the next round.

### gameOver
- Board shows the final standings and the winner(s) with their avatars. Host can "Neues Spiel (gleiche Spieler)".

## Scoring

- Each answer's points = number of surveyed people who gave it (out of the survey size, typically 100).
- Board shows up to 8 slots; questions have 4–8 answers. Answers beyond slot 8 are dropped on import.
- A player's round score = sum of the answers they found × round multiplier. No points for answers revealed at `roundEnd`.

## Answering

Three ways, all equivalent:
1. **Wake word**: player says "Antwort … Zähne putzen". Everything after the wake word until ~1.5 s silence is the guess.
2. **Push-to-talk**: host holds Space, player talks, release = submit.
3. **Typing**: host types the guess, Enter.

Each guess goes through the matcher (see ARCHITECTURE). Result:
- **sure hit** → reveal automatically.
- **unsure** → host sees "Meinst du **HÄNDE**? (J/N)". J = hit; N = wrong answer, next player; R = same player again. Mistral may already have been asked; its suggestion is shown.
- **miss** → host sees "Kein Treffer — Weiter (X) / Nochmal (R)". Host confirms so a bad
  transcription never costs a turn automatically.

Host can always reveal a slot directly with `1`–`8` (for the current player), pass the turn with `X`, and undo with `Z`.

## Keyboard (host)

| Key | Action |
|---|---|
| Space (hold) | push-to-talk |
| Enter | submit typed guess |
| `1`–`8` | reveal slot manually (counts as hit for the current player) |
| `X` | miss / pass, next player |
| `J` / `N` | confirm / reject "Meinst du …?" |
| `R` | discard guess, listen again |
| `Z` | undo last action |
| `N` | next phase / next round (not during play; use "Runde beenden") |
| `M` | mute/unmute mic |
| `Esc` | cancel current input |

## Question editor (`/editor`)

Simple table: packs on the left, questions in the middle, the selected question's answers on the right
(text, points, synonyms as comma list). Add/edit/delete, import/export JSON per pack. Validation: points
descending, sum ≤ survey size, 4–8 answers.

## Family survey (Phase 5)

`/umfrage/:packId` — a mobile page to send to relatives: shows the pack's questions one by one, free-text answer each.
Host later opens the survey results in the editor, clusters answers (Mistral suggests clusters, host confirms),
and the counts become the points. Board line then reads "Wir haben 14 Verwandte gefragt".

## Out of scope for v1 (backlog)

- Fast-Money final round ("Doppelt oder nichts")
- Physical buzzers / phone buzzers
- Team mode
- Voxtral (Mistral speech-to-text) instead of browser speech recognition
- Public hosting for other families
