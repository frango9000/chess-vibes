# chess-vibes design

Date: 2026-12-16. Status: approved by the owner on 2026-12-16. Proposals below are settled.

Each decision below is marked **(owner)** when the project owner made it, and **(proposal)** when it
is a call made while writing this design that the owner has not objected to. The owner can change
any proposal while reviewing this document. Once the owner approves it, proposals are settled and
planning treats them the same as owner decisions.

## Intent

chess-vibes is a chess game for one person against the computer, played in the browser.

The owner is a senior full-stack developer who knows Angular well and is new to chess. The project
has two purposes, in this order:

1. Practise building something real with Claude Code, one step up in complexity from an earlier
   sudoku app of the same kind.
2. End up with a chess app the owner actually uses.

Because the owner is a chess novice, the easy levels matter more than the hard ones.

## Goals

- Play a full, rules-correct game of chess against the computer. **(owner)**
- Eight difficulty levels that span from "plays almost randomly" to "full engine strength". **(owner
  asked for a wide range; eight is a proposal)**
- Works in a desktop browser and on a phone. **(owner)**
- Installable, and fully playable offline after the first visit. **(owner)**
- Served as static files from GitHub Pages. No backend. **(owner)**
- No persistence beyond local storage for convenience data and settings. **(owner)**
- The game in progress counts as convenience data and is restored on reopening. **(proposal)**

## Non-goals (first version)

All **(proposal)**:

- Clocks and timed games.
- Hints, evaluation bar, post-game review or any other training aid.
- Saved game history, PGN import or export, stepping back through earlier positions.
- Multiplayer, accounts, analytics, any network call at play time.
- Languages other than English.
- A dark theme or a theme switcher. An earlier scope list offered a "board theme" setting; it was
  dropped once a single look was chosen.
- Playing moves on the board by keyboard. This covers the board only: buttons, dialogs and settings
  are fully usable by keyboard.
- The multi-threaded or full-size Stockfish builds.

## Anti-goals

All **(proposal)**. The app has failed, even if it works, when:

- The easiest level still beats a novice every time.
- The screen freezes or stutters while the computer thinks.
- Closing the tab loses the game in progress.
- It needs a network connection to play after it has been installed.
- It looks like a generic template.

## Constraints

- GitHub Pages cannot set response headers. Anything that needs cross-origin isolation is out, which
  rules out the multi-threaded engine builds.
- Stockfish and chessground are GPL-3. The repository is public and licensed GPL-3.0-or-later.
  **(owner)**
- Everything the app needs at run time ships with it: engine, fonts, piece artwork. Nothing loads
  from a CDN.
- The owner's conventions apply: Yarn, Vitest (never Jasmine or Karma), explicit TypeScript types,
  immutable data, conventional commits.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A** | Angular + chessground (board) + chess.js (rules) + Stockfish WebAssembly, with our own weakening layer for the easy levels | Fastest route to a good app and the widest strength range. GPL-3. The work is integration, offline install, layout and tuning the levels. |
| B | As A, but with a hand-built board component | More of the code is ours and testable. Touch and drag handling on phones is fiddly and slow to get right. Still GPL-3. |
| C | Angular + own board + chess.js + our own engine in TypeScript | No licence obligations and the most to learn. By far the most work, and the top level would reach only decent amateur strength. |

**Chosen: A (owner).** It gives the widest difficulty range for the least risk, and leaves B open as
a later upgrade.

Angular was kept over Svelte or React **(owner agreed with the recommendation)**: the owner can
judge generated Angular code, which matters more for this project than a smaller download.

## Verified facts

Checked on 2026-12-16 against npm and the library documentation:

| Package | Version | Licence | Note |
|---|---|---|---|
| `@angular/core`, `@angular/pwa` | 22.3.x | MIT | `ng add @angular/pwa` sets up the service worker and manifest |
| `chess.js` | 1.4.0 | BSD-2-Clause | rules, move generation, draw detection |
| `@lichess-org/chessground` | 10.5.0 | GPL-3.0-or-later | board UI; has no chess logic of its own |
| `stockfish` | 19.0.2 | GPL-3.0 | ships five engine builds |

Angular CLI 22 needs Node `^22.22.3`, `^24.15.0` or `>=26`, and Yarn `>=1.13`. The owner's machine
has Node 24.24.0 and Yarn 1.22.22. A new Angular 22 project defaults to Vitest for unit tests, to
running without zone.js, and to version `0.0.0` in `package.json`.

The engine build to use is **lite single-threaded**: `stockfish-19-lite-single.js` plus
`stockfish-19-lite-single.wasm`, about 1.9 MB together (1.87 MB on disk in version
19.0.2). GitHub Pages serves `.wasm` files with the `application/wasm` type the browser expects. It needs no special headers and is loaded
with `new Worker("stockfish-19-lite-single.js")`; the `.wasm` file must sit next to the `.js` file. Under Node
the same build loads with `require("stockfish")("lite-single", onLine)`, which the tuning script
relies on.

Stockfish's own strength limit (`UCI_Elo`) cannot go below 1320, which is far above a novice. Its
`Skill Level` option (0 to 20) goes lower, but not low enough: at `Skill Level` 0 and depth 1 the
engine won all 40 games against a scripted novice (see the measurements under Difficulty levels).
This is why the easy levels need our own weakening layer.

Checked by running the lite single-threaded build under Node on 2026-12-16:

- It exposes `Skill Level` (0 to 20), `MultiPV` (1 to 256), `UCI_LimitStrength` and `UCI_Elo`
  (1320 to 3190). `Threads` is fixed at 1.
- With `Skill Level` 0 and `MultiPV` 4 it reports four ranked candidate moves, and its chosen move
  differed from the top-ranked one in 13 of 20 searches. The app can therefore read the ranked
  candidates and pick one itself, or let `Skill Level` do the picking.

Also run on the owner's machine, in a throwaway project: Angular 22 scaffolds with Yarn,
`ng add @angular/pwa` adds the service worker, manifest and icons, the production build works with
the base path `/chess-vibes/`, and the default Vitest setup runs in Node with jsdom, without a
browser. From Git Bash the base path must be given with `MSYS_NO_PATHCONV=1` set, or kept in
`angular.json`, because Git Bash rewrites an argument that starts with `/` into a Windows path.

Run in the installed Microsoft Edge on 2026-12-16, against a production build served under
`/chess-vibes/`: the engine answered from a Web Worker with the content security policy
`script-src 'self'` in place, and answered again after an offline reload once the service worker
had cached it. That build, with chess.js and chessground included, was 287 kB before compression.

## How it is built

### Parts

Each part has one job and can be tested without the others. All **(proposal)**.

| Part | Job | Depends on |
|---|---|---|
| **Game** | Holds the position and move history. Validates and applies moves, takes moves back, reports status: whose turn, check, checkmate, stalemate, draw and its reason, resignation. No DOM. | chess.js |
| **Engine** | Owns the Stockfish worker and speaks UCI to it. Answers "what are the best N moves in this position, within these limits?" as a promise. Can cancel a search. | stockfish worker |
| **Difficulty** | Given a level and a position, decides the computer's move: a random legal move, a weaker candidate, or the engine's best. Takes its random number source as an input so tests are deterministic. | Game, Engine |
| **Board** | An Angular component wrapping chessground. Inputs: position, orientation, legal destinations, last move, check. Output: the move the player made. Includes the promotion picker. | chessground |
| **Storage** | Typed, versioned read and write of local storage. Validates what it reads and discards anything malformed. | none |
| **Shell** | The page: masthead, player strips, move list, buttons, and the new-game, settings and game-over dialogs. | all of the above |

### A turn

1. The player moves on the board. Game validates and applies it, and the state is saved.
2. If the game is not over, Difficulty is asked for the computer's move.
3. Difficulty asks Engine as needed and returns one move.
4. The move is applied after a short minimum pause (about half a second) so replies never appear
   instantly, and the state is saved again.

If the player takes back or starts a new game while the engine is thinking, the search is cancelled
and a late answer is ignored.

If the engine fails to load, the app shows a plain error with a retry button rather than hanging.

### Difficulty levels

Each level is a row of three dials. These are **starting values for tuning, not final numbers**.

| Level | Name | Chance of a deliberately weak move | Stockfish Skill Level | Search limit |
|---|---|---|---|---|
| 1 | Newcomer | 80% | 0 | depth 1 |
| 2 | Beginner | 50% | 0 | depth 1 |
| 3 | Casual | 25% | 0 | depth 2 |
| 4 | Improver | 10% | 3 | depth 4 |
| 5 | Club | 0% | 7 | depth 6 |
| 6 | Strong | 0% | 12 | depth 10 |
| 7 | Expert | 0% | 17 | 0.5 s |
| 8 | Maximum | 0% | 20 | 1 s |

A "deliberately weak move" is a random legal move on levels 1 and 2, and a pick from the engine's
lower-ranked candidates on levels 3 and 4.

Open question for the tuning: Stockfish's `Skill Level` already works this way. Below 20 it ranks
at least four candidate moves and, more often the lower the level, plays one of the weaker ones.
Levels 3 and 4 as tabled therefore weaken twice. The tuning decides whether they keep the app's own
weak-move pick, rely on `Skill Level` alone, or use random moves like levels 1 and 2.

Acceptance for the tuning is measured by a script that plays games without a screen. All
**(proposal)**:

- **Ending a game:** checkmate, a draw by the rules, or adjudication. A side that stays at least
  nine points of material ahead (a queen's worth) for five moves in a row is given the win. Without
  this, weak levels rarely deliver checkmate and most of their games would be drawn.
- **Level against level:** each level plays 100 games against the level below, alternating colours.
  A win scores 1 and a draw scores a half. The higher level must score at least 60.
- **Level 1 against a novice stand-in:** level 1 must lose at least 80 of 100 games to a scripted
  opponent that captures an undefended piece when it can and otherwise moves at random.
- **If level 1 is still too strong:** raise its share of random moves, up to 100%. Moves chosen to
  be worse than random are not used, because an opponent that gives pieces away on purpose feels
  fake.

Measured on 2026-12-16 with a throwaway script that follows the rules above. Results are the novice
stand-in's:

| Computer plays | Stand-in wins | Draws | Stand-in loses | Games |
|---|---|---|---|---|
| 100% random moves | 99 | 0 | 1 | 100 |
| Level 1 as tabled | 92 | 1 | 7 | 100 |
| Level 2 as tabled | 59 | 2 | 39 | 100 |
| `Skill Level` 0, depth 1, no random moves | 0 | 0 | 40 | 40 |

Level 1's starting values already meet its acceptance rule. The share of random moves is the dial
that matters at the bottom of the range: strength climbs steeply between 50% and 0%, so levels 3
and 4 need care to sit evenly between level 2 and level 5.

The script runs in Node with the same `stockfish` package and the same Difficulty code as the app.
It is a development tool and does not run in CI.

### Game behaviour

All **(proposal)** unless marked.

- Play as white, black or random. As black, the board is flipped and the computer moves first.
- Move by tap-then-tap or by drag. Legal destinations are shown for the selected piece.
- Promotion shows a picker with the four choices.
- Draws are declared automatically: stalemate, insufficient material, threefold repetition, fifty
  moves. Game tests each of the four with its own chess.js call so it can name the reason, and does
  not rely on the combined `isDraw()`, whose documentation lists only two of them (when run, it also returned true for
  stalemate).
- Take back undoes the player's last move and the computer's reply, without limit.
- Resign and New game ask for confirmation while a game is in progress.
- When a game ends, a dialog states the result and its reason, and offers a new game.
- The move list uses standard notation (for example `Nf3`) and highlights the latest move.
- Captured pieces are shown next to each player.
- Move sounds, on by default, generated in the browser rather than shipped as audio files.
- Settings: sound on or off, flip board.

### What is stored

Two local storage entries, each with its own version number:

- settings (sound, board flipped, last chosen level and colour);
- the game in progress (player colour, level, and the list of moves in standard notation, replayed
  on load).

Finished games are not kept. An unreadable entry is discarded and that part starts fresh.

There is no migration code in the first version **(proposal)**. If a later version changes one
entry's format, only that entry is discarded. Accepted risk: an update that changes the game format
drops a game in progress once. A plain move list should rarely need to change.

### Offline and install

- `@angular/pwa` provides the manifest and service worker. The app name is `chess-vibes`.
- The service worker caches the app and the engine files on first visit, so the first game can be
  played offline straight after.
- Angular's default service worker configuration does not cover the engine. It prefetches only
  `.js` and `.css` files at the top level of the build and has no rule for `.wasm`, so the engine's
  two files need a prefetch entry of their own.
- A new version downloads in the background and takes effect the next time the app is opened. There
  is no update prompt. **(proposal)**

## What it looks like

### Layout: everything on screen (owner)

The move list and labelled buttons are always visible.

Wide screens, board on the left and a panel on the right:

```
+--------------------------------+----------------------+
| Computer · Level 3    captured | chess-vibes    ⚙     |
| +----------------------------+ | 1. e4    e5          |
| |                            | | 2. Nf3   Nc6         |
| |           board            | | 3. Bc4   Bc5         |
| |                            | | ...                  |
| +----------------------------+ | [Take back] [Resign] |
| You · your move       captured | [     New game     ] |
+--------------------------------+----------------------+
```

Phones and narrow screens, stacked:

```
+--------------------------+
| chess-vibes            ⚙ |
| Computer · Level 3   cap |
| +----------------------+ |
| |        board         | |
| +----------------------+ |
| You · your move      cap |
| 4. Nc3 Nf6 5. d3 O-O ... |
| [Back] [Resign] [New]    |
+--------------------------+
```

On a phone the move list is a single line showing the most recent moves.

New game dialog: choose colour (White, Black, Random), a difficulty slider from 1 to 8 with the
level's name and a one-line description of how it plays, and a Start button.

The board is always the largest square that fits. The approved mockups (`layout.html`,
`visual-style.html`) are under `.superpowers/brainstorm/` on the owner's machine only; that folder
is not committed.

### Look: newspaper column (owner)

Like the chess problem in a printed daily paper.

- Paper background, ink text, one red accent used for the latest move and the primary action.
- Sharp corners throughout. A double rule under the masthead. Small uppercase labels.
- Two bundled font families: a serif for the masthead and a typewriter-style face for the move
  list. Other interface text uses one of those two or the device's own font. (The mockup used three
  families; the limit is two.)
- Starting palette from the approved mockup: paper `#f6f2e9`, ink `#161514`, panel `#ebe5d8`,
  accent `#c8321f`, light squares `#fbf9f3`, dark squares `#b7b1a4`.
- Light only in the first version.

Styling is plain CSS with design tokens as custom properties. Angular Material is not used
**(proposal)**: the board dominates the screen and Material's look would fight the print style.

## Testing and delivery

All **(proposal)** unless marked.

- **Unit tests (Vitest):** Game, Difficulty (with a seeded random source), Storage validation, the
  UCI message handling in Engine (against a fake worker). Target 80% coverage of this logic.
- **End-to-end (Playwright):** start a game on level 1, make moves, see the computer reply, take
  back, reload and find the game restored; reload offline against the production build; check the
  layout at phone and desktop widths. Playwright was chosen over Cypress (the owner's tool at work)
  because it can run the same tests in a Safari-like browser and can switch the network off.
- **Browsers:** current Chrome, Edge, Firefox and Safari. End-to-end tests run in Chromium and
  WebKit, except the offline reload, which runs in Chromium only: service worker
  behaviour in Playwright's WebKit was not verified. Installing is checked
  by hand in Chrome on the owner's Android phone **(owner)**. Installing on an iPhone is not a
  target of the first version.
- **CI (GitHub Actions):** on every push, install, lint, unit tests, production build, end-to-end
  tests. The build is published to GitHub Pages from `development` **(owner)**, so the live app
  follows `development` and `main` holds tagged releases only.
- **Branching (owner):**
  - `main` starts with one docs-only commit at version `0.0.0`, tagged `v0.0.0`. It contains the
    licence, a README, `.gitignore`, this design doc and a minimal `package.json` (name, version,
    licence, private flag).
  - `development` is created from that commit and set to version `0.1.0-SNAPSHOT`.
  - Feature branches are created from `development`. The Angular project itself is generated on
    the first feature branch.
- The production build uses the base path `/chess-vibes/`.

## Left to the builder

- Angular project structure and state handling (signals are the expected choice), following the
  current `ng new` defaults.
- Generating the Angular project into the existing repository, where it collides with the README,
  `.gitignore` and minimal `package.json` already there. The version stays `0.1.0-SNAPSHOT`.
- How the engine files get into the build output and into the service worker's cache list.
- The exact piece artwork and fonts. Both must be freely licensed, bundled with the app, and suit
  the print look. Chessground ships one piece set (`chessground.cburnett.css`), which is an
  acceptable default. At most two font
  families.
- The final difficulty numbers, found by tuning against the acceptance rule above.
- The exact breakpoint between the wide and stacked layouts.
- A content security policy delivered by meta tag, as tight as the engine and Angular allow.
- A credits section in settings naming Stockfish, chessground, chess.js, the piece set and the
  fonts, with a link to the source repository, as the GPL requires.
- App icons.

## Repository setup (owner)

Decided on 2026-12-16. None of it has been carried out yet; it is the first step of the build.

- The public repository is `chess-vibes` under the GitHub account `frango9000`. The live app is at
  `https://frango9000.github.io/chess-vibes/`.
- Commits carry the owner's personal name and email, set in this repository's own git config. The
  machine's global git identity is left untouched and must not appear in this repository's history.
- The first commit, the `v0.0.0` tag and the `development` branch follow the Branching rules under
  Testing and delivery.
- GitHub's documentation recommends a rule that lets only the default branch deploy to the
  `github-pages` environment, and community reports say an existing environment keeps its old rule
  when the default branch changes. `development` is therefore made the default branch before Pages
  is enabled, and the rule is checked after the first deploy.

## Settled with the approval

Two choices followed from publishing from `development`. The owner approved the document without
changing them, so both proposals stand.

1. **Default branch of the repository.** Proposal: `development`. Pages then deploys without
   changing the environment rule, and pull requests target `development` by default.
2. **When `development` is merged into `main`.** Proposal: whenever the owner calls a version done.
   The version drops its `-SNAPSHOT` suffix, `main` gets the merge and a `vX.Y.Z` tag, and
   `development` moves to the next `-SNAPSHOT` version. The first release, `0.1.0`, is the first
   fully playable version.
