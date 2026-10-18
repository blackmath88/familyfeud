# Visual spec — v3 (amber monochrome, player podiums)

**Warm amber CRT board inside a playful game-show set, with one podium per player.**

The inner screen is a 1990s-style monochrome amber phosphor display. The surrounding studio adds
the party: gold bulb marquee, violet set, light bars, reflective floor and a row of player podiums.
The screen is the calm, readable centre (decision 17 supersedes the grey screen and lime bars of v2).

## References and scope

- `docs/reference/board-original.png`: CRT mood, VT323 monospace, dotted leaders, hidden `--` values.
- `docs/reference/title-wall-original.png`: pixel-lettering mood only; keep our own **FAMILIEN-QUIZ**.
- `docs/reference/set-us-2000s.png`: atmosphere only (bulb arches, chase lights, glossy floor).
  Never reproduce its logo, oval board outline or the RTL logo.

Board code: `src/client/board/` (`BoardStage.tsx`, `board.css`, `demoFixtures.ts`),
`src/client/routes/Board.tsx`, `src/client/audio/sfx.ts`. No image or audio assets; avatars are the
code-drawn SVGs from `src/client/avatars` rendered in `currentColor`.

## Stage layout (`/board`)

Everything sits in a 16:9 frame (`.board-frame`, `container-type: size`); sizes use `cqw`, so 1920×1080
and 1280×720 look identical. Non-16:9 screens letterbox onto the studio gradient.

| Layer | Treatment |
| --- | --- |
| Studio | Indigo-to-violet gradient, faint warm star field |
| Light bars | Amber bar left, violet/lavender bar right; slow breathe, never over text |
| Marquee | Gold rounded rectangle, 48 round bulbs, top 3 %, 74 cqw wide, 67 % high |
| CRT | Amber monochrome screen inside a dark bronze bezel |
| Podiums | One card per player across the bottom (bottom 2 %, 23 % high), over the floor |
| Floor | Bottom 26 %; blurred, faded amber mirror of the marquee (decorative, `aria-hidden`) |

The floor reflection is pure CSS (no duplicated live component), so it never triggers sounds.

## Tokens (scoped under `.board-stage`)

Every board rule is scoped under `.board-stage` and board keyframes are prefixed `board-`, so
`board.css` (bundled for all routes) never restyles /host or /setup.

| Token | Value | Use / contrast on `--screen` |
| --- | --- | --- |
| `--screen` | `#120c06` | CRT background (radial `#22160a` centre → `#0a0603` edge) |
| `--amber` | `#ffb43a` | main phosphor text, points, LED digits — 10.9:1 (≥ 9.9:1 at centre) |
| `--amber-hot` | `#ffe9c0` | white-hot: question, revealed labels, current player, overlays — 16.3:1 |
| `--amber-mid` | `#e39a32` | rank numbers, secondary labels — 8.3:1 |
| `--amber-dim` | `#b98336` | hidden rows/dots, `end` answers, off pips — 5.9:1 (≥ 5.3:1 at centre) |
| `--amber-ink` | `#1c1004` | dark text on inverted amber bars — 10.5:1 |
| `--glow` | `0 0 .06em` amber + `0 0 .28em` 32 % | tight phosphor glow; no wide blur |
| `--neon-amber` / `--neon-violet` | `#ffb02e` / `#a77bff` | light bars |

## CRT screen

- **VT323**, uppercase. Rows: `N.` + label + dotted leader + finder avatar + right-aligned points.
  Hidden row: `N.` + dots + `--`; hidden slots never carry labels or points (fixtures, DOM, aria).
- Answer size scales with row count (2.9 cqw for 4 rows … 2.2 cqw for 8). No scrolling.
- Round bar and total bar are **inverted amber** (dark ink on amber scanline stripes).
  Round bar: `RUNDE n/N · ×m` and `WIR HABEN 100 LEUTE GEFRAGT`. Total bar: `SUMME` + round pot.
- Status line above the total bar: live transcript (`» …`), `SCHON GENANNT` or `RUNDE BEENDET`.
- Bottom strip: `<avatar> ANNA IST DRAN`, miss-streak pips (`lapLength` boxes, `missStreak` filled,
  label `OHNE TREFFER`, playing only) and the mic lamp.
- Scanlines 2 px / 2 px at ~16 %; vignette; 8 s flicker (off with reduced motion).
- Miss: one white-hot ✕ stamp over a darkened screen for ~0.9 s. Duplicate: inverted
  `SCHON GENANNT` plate for ~1.5 s. Both stay in the amber family (no red/yellow).
- Round end: total bar shows `RUNDENSIEG <avatar> ANNA +96` (or `GLEICHSTAND`, `KEINE PUNKTE`);
  remaining answers reveal dimmed in sequence.
- Game over: `ENDSTAND`, the winner avatar(s) large in a glowing frame, `ANNA GEWINNT` or
  `UNENTSCHIEDEN` with the tied names, then the final standings (two columns above five players).
- Title wall: our own large VT323 lettering **FAMILIEN / QUIZ** in amber, `DRÜCKT N ZUM START`.

## Player podiums

- A centred row of cards; width `min(15.5 cqw, fit)`; at 9–10 players a compact variant
  (smaller avatar, name and digits). Names shrink to fit, then ellipsis.
- Card: dark bronze arcade panel with bevel, corner screws and a foot; rank badge top-left
  (`1.` gold-inverted); avatar in a small amber CRT window; name plate (bold sans, uppercase);
  score in a recessed LED window, VT323, 3 digits with dimmed leading zeros.
- Current player: lifted, glowing amber frame, `DRAN` tab; others slightly dimmed.
- Reveal: `+points` pops over the guesser's card (~1.6 s) and the LED score counts up.
- Round end: every card shows its round gain chip (top-right); leaders lifted with `RUNDENSIEG` tab.
- Game over: winners lifted with a pulsing `SIEG` tab and warmer panel.

## Bulb modes

`idle`, `reveal`, `miss`, `roundEnd`, `gameOver` are renderer modes derived from `lastEvent` + phase.

| Mode | Trigger | Standard motion | Reduced motion |
| --- | --- | --- | --- |
| `idle` | no fresh event | slow warm chase | static warm bulbs |
| `reveal` | fresh `reveal` | white sparkle on every third bulb, 0.8 s | static highlight |
| `miss` | fresh `miss` (or a lap-ending miss) | all bulbs flash white-hot twice | static white |
| `roundEnd` | fresh `roundEnd` | fast chase, alternate bulbs white | static alternating |
| `gameOver` | `gameOver` phase/event | gold chase with white sparkles | static gold + white |

Events: `reveal` → ding + count-up ticks + pop; `miss` → buzzer + ✕; `duplicate` → two dull blips
+ plate; `roundEnd` → ta-da + crowd (a clearing hit first plays its reveal, a full lap of misses first
plays the miss); `gameOver` → rising chord swell; round intro → arpeggio + typewriter ticks.
Deduplicate by `seq`; the first snapshot after (re)connect restores state silently; re-sent snapshots
never restart effects; mute (`fq:muted`) and the "Ton aktivieren" unlock apply. Reduced motion: no
chase/flicker/typewriter/float; pops and overlays are static; counts are instant.

## Demo and acceptance

`/board?demo=1` cycles fixtures with arrow keys (compact panel top-left): title, round intro,
playing with 2/4/8/10 players and 4/6/8 answers, reveal (4 and 10 players), miss streak 2/4 and 4/6,
duplicate, round end with a leader and a tie, game over single winner and tie.

- [x] Readable at 1280×720 and 1920×1080; no overflow or scrolling (Playwright screenshots).
- [x] Contrast: main text ≥ 7:1, dimmed/hidden ≥ 4.5:1 (computed, see tokens).
- [ ] Sustained 60 fps on the real TV laptop over HDMI (not measured headless).

## Host screen (`/host`)

Not retro; a clean, dark, functional control panel (laptop, also usable on a phone).

- Header: game title, round x/y, multiplier, mute/volume, "Brett öffnen", undo button.
- Left column: mini board (slot list; in Spielleiter-Modus with all answers, else only revealed ones),
  strikes, pot, scores.
- Center: **answer input** — big mic button (shows status), live transcript, text field, and the decision panel:
  - sure hit → green flash "TREFFER: ZÄHNE PUTZEN" (auto)
  - unsure → "Meinst du **HÄNDE**?" `J`/`N` (+ "KI: 92 %" if judged)
  - miss → "Kein Treffer" `X` strike / `R` nochmal
- Right column: teams & players, whose turn, control buttons (`A`/`B`), phase button (`N`).
- Keyboard cheatsheet in a collapsible footer.

## Setup (`/setup`) and Editor (`/editor`)

Same clean dark style as host. Big inputs, works on a phone. German labels.
