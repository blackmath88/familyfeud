# Five-minute smoke check

Prerequisite: Node.js and Chrome installed. The sample pack is intentionally labelled as estimated data.

1. Run `npm install`, `npm run db:migrate`, and `npm run db:seed`.
2. Start `npm run dev`, then open `http://127.0.0.1:5173/setup` in Chrome.
3. In **Wer spielt?** keep Anna and Beat, press **+ Spieler hinzufügen**, type "Cleo", and click Cleo's animal to change it (the animals stay unique). Set **Multiplikatoren** to `2,1,3`, select **Beispiel**, and press **Spiel starten**. Try an empty name, a duplicate name and `1,foo,3` first: each shows an error.
4. Press **Brett öffnen**. Put the board window on the second display and keep the host window focused.
5. Click **Ton aktivieren** once on the board. Toggle **Ton/Stumm** in the host and confirm the board obeys it. Press `N` to start round 1: Anna is **DRAN** on the board and the host shows "Anna ist dran".
6. Press `1`: Anna scores the answer's points x2 (only Anna), and **DRAN** moves to Beat. Press `Z` and confirm the score and turn go back, then `1` again. Type the revealed answer and press Enter: the board shows **SCHON GENANNT**; press `R` to discard (Beat stays on turn).
7. Press `X` three times (full lap of misses). The board shows the pips fill up under **OHNE TREFFER**, then the round ends: remaining answers appear one after another, Anna gets **RUNDENSIEG**. Press `N`.
8. Round 2: press `N` twice; Beat starts (the starter rotates). Press `2` for Beat, then reload the host and the board and confirm the same scores and **DRAN** return and no old sound or flash replays. Press `3` for Cleo, then **Runde beenden** and confirm the dialog: the rest is revealed.
9. Round 3 starts with Cleo and counts x3. Reveal every answer with `1`-`8` to finish it, then press `N`. The board shows **ENDSTAND** and "NAME GEWINNT" (or **UNENTSCHIEDEN** on equal scores).
10. Press **Neues Spiel (gleiche Spieler)**: fresh questions load, scores are 0, and the open board reconnects to round 1. For a tie, miss a full lap in all three rounds and confirm **UNENTSCHIEDEN** with all three on the podium.

Automated browser coverage: with the dev server running, `npm run smoke` (set `SMOKE_BASE_URL` if the server is not on `http://127.0.0.1:5173`; use `http://localhost:PORT` when Vite only listens on localhost) plays a three-player game in two pages. It checks setup validation (empty/duplicate names, rounds, multipliers), adding a third player and changing an avatar, the intro handoff, audio activation/mute, turn rotation (**DRAN**), points x multiplier for the guesser only, undo, duplicate discard, a round ended by a full lap of misses with staggered answers, **Runde beenden**, starter rotation, host and board reload without replayed effects, the winner screen, **Neues Spiel (gleiche Spieler)** with a fresh game, a tie game, hidden-answer safety, BroadcastChannel sync, that the board never reads authoritative game storage, and the board layout at 1920×1080, 1280×720, 390×844 (8 and 10 players) and with reduced motion. Screenshots are written to `docs/screenshots/` (old ones are deleted first) and committed with the PR.

The 60fps laptop/HDMI target still requires a physical display check: connect the TV as an extended 1920×1080 display, record Chrome DevTools Performance for one reveal and one miss sequence, and confirm frames remain near 16.7ms without sustained drops. Headless screenshots are not evidence for this criterion.
