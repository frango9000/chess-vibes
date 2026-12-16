# chess-vibes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build chess-vibes, an installable, offline, single-player chess web app with eight difficulty
levels, published to GitHub Pages.

**Architecture:** Chess logic lives in plain TypeScript modules with no Angular imports
(`src/app/core/`): game rules over chess.js, a UCI client over a small transport interface, the
difficulty chooser, storage and the match rules for tuning. An Angular signal store runs the turn flow
on top of them, and components render the board (chessground) and the shell. Stockfish runs in a Web
Worker in the browser and through the same UCI client under Node for the tuning script.

**Tech Stack:** Angular 22 (standalone, zoneless, signals), TypeScript 6, Yarn 1.22, chess.js 1.4.0,
@lichess-org/chessground 10.5.0, stockfish 19.0.2 (lite single-threaded), @angular/service-worker,
Vitest 5 with jsdom, Playwright 1.66, angular-eslint 22, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-16-chess-vibes-design.md`. Read it before any task.

## Global Constraints

- Node `^24.15.0`, Yarn 1.22 only (`yarn add`, `yarn ng ...`). Never `npm install`, never `nvm use`,
  nothing installed globally.
- Exact versions: `chess.js@1.4.0`, `@lichess-org/chessground@10.5.0`, `stockfish@19.0.2`. The only
  engine files used are `stockfish-19-lite-single.js` and `stockfish-19-lite-single.wasm`.
- Licence GPL-3.0-or-later. Everything needed at run time is bundled: no CDN, no network request at
  play time.
- English only. Light theme only. At most two bundled font families.
- `src/app/core/**` imports nothing from `@angular/*`.
- TypeScript: explicit types on declarations and return values. Never mutate an input; return a new
  object. Functions under 50 lines, files under 800. No comments unless they explain a non-obvious
  why. No `console.log`.
- Tests: Vitest, never Jasmine or Karma. Names read `should <behaviour> when <condition>`. Three
  parts separated by blank lines, without Arrange/Act/Assert comments. Deterministic: fake timers and
  an injected random source, no sleeps, no real network.
- Commits: `<type>(<scope>): <subject>`, imperative, lower case, no trailing dot, lines up to 100
  characters, scope is the module name. Run `gitleaks git --pre-commit --staged` before each commit.
  Commits use the repository's local git identity; never change global git config. The machine
  has a global `prepare-commit-msg` hook that adds a `Co-Authored-By` line for AI-edited files when
  the message has none. A commit carries at most one such line: write one naming your own model, or
  leave it to the hook. Never commit with `--no-verify`.
- The base path `/chess-vibes/` lives in `angular.json`, never on a command line: Git Bash rewrites
  arguments that start with `/` (otherwise set `MSYS_NO_PATHCONV=1`).
- The owner's laptop runs endpoint security. Never copy, rename or execute system binaries, never
  run unknown executables, and ask the owner before downloading any browser binaries other than
  Playwright's Chromium and WebKit, which the owner approved. If a tool or network call suddenly
  fails with a connection error in the middle of a run, the machine may have been isolated: stop
  and tell the owner instead of retrying.
- Run `actionlint` after every workflow edit.
- All work after Task 1 happens on `feat/initial-app`. No push, repository creation or GitHub
  setting change without the owner's go-ahead at that step.

## Review Focus

1. **Reopening while it is the computer's turn.** The computer moves by itself; the game never
   waits for a move that will not come. (Task 8)
2. **Stored data that cannot be trusted.** Malformed JSON, another version, wrong field types, a
   move list that no longer replays, storage unavailable or full: the app starts fresh or keeps
   playing, and never crashes. (Tasks 7, 8)
3. **Input during the computer's turn.** Board moves, repeated Take back, New game, Resign: one
   consistent position results and a late engine answer is ignored. (Tasks 5, 8)
4. **An engine that fails.** It does not load, stops answering, or returns no usable move: an error
   with a retry appears within 15 seconds, never an endless "thinking". (Tasks 5, 6, 8)
5. **The board after special moves.** En passant, castling, promotion (also by capture, and a
   cancelled picker): the board shows the game's real position. (Tasks 4, 9, 12)

## File Structure

```
.github/workflows/ci.yml           lint, unit tests, build, end-to-end, deploy
e2e/static-server.mjs              serves the production build under /chess-vibes/
e2e/helpers.ts                     clickSquare, startGame, seedGame
e2e/engine-offline.spec.ts         engine worker online and offline (Task 3)
e2e/game-flow.spec.ts              playing, take back, restore, promotion (Task 12)
e2e/layout.spec.ts                 layout at phone and desktop sizes (Task 12)
playwright.config.ts
tools/tune/node-transport.ts       stockfish package as an EngineTransport
tools/tune/tune.ts                 tuning runner (Task 13)
src/app/core/game/game.ts          GameRecord, Position, rules over chess.js
src/app/core/engine/transport.ts   EngineTransport interface
src/app/core/engine/uci-client.ts  UCI protocol client
src/app/core/difficulty/levels.ts  the eight levels
src/app/core/difficulty/choose-move.ts
src/app/core/storage/storage.ts    settings and game in local storage
src/app/core/tuning/match.ts       adjudication, novice stand-in, series
src/app/engine/worker-transport.ts browser Worker as an EngineTransport
src/app/engine/engine-gateway.ts   lazily started engine for the app
src/app/play/play-store.ts         turn flow, signals, persistence
src/app/play/play.ts|html|css      the page (layout A)
src/app/play/player-strip.ts  move-list.ts  controls.ts
src/app/play/new-game-dialog.ts  settings-dialog.ts  game-over-dialog.ts  confirm-dialog.ts
src/app/play/sound.ts
src/app/board/board-config.ts      pure mapping to chessground config
src/app/board/board.ts|css         chessground wrapper and promotion picker
src/styles.css  src/styles/tokens.css
public/manifest.webmanifest  public/icons/
```

Each `*.ts` above has a `*.spec.ts` beside it unless a task says otherwise. Angular 22 naming: a
file `play.ts` exports the class `Play`.

---

### Task 1: Repository bootstrap

Run by the session lead together with the owner, not by a subagent: the commit identity is the
owner's personal one and is deliberately not written in this public file.

**Files:**
- Create: `LICENSE`, `README.md`, `.gitignore`, `package.json`
- Existing: `docs/superpowers/specs/2026-12-16-chess-vibes-design.md`, this plan

**Interfaces:**
- Produces: branches `main` (tagged `v0.0.0`), `development`, `feat/initial-app`.

- [ ] **Step 1:** `git init -b main` in the project folder. Set `user.name` and `user.email` with
  `git config --local` to the values the owner gave. Run `git config user.email` and confirm it
  prints the owner's personal address, not the machine's global one.
- [ ] **Step 2:** Create the files. `LICENSE`: the GPL-3.0 text from
  `gh api licenses/gpl-3.0 --jq .body`. `README.md`: the name, one paragraph saying what the app is,
  the licence, a link to the design doc. `.gitignore`: `.superpowers/`, `node_modules/`, `dist/`.
  `package.json`: exactly `{"name": "chess-vibes", "version": "0.0.0", "license": "GPL-3.0-or-later", "private": true}`.
- [ ] **Step 3:** Stage those four files and the design doc only (not this plan). Run gitleaks.
  Commit `chore(project): add licence, readme and design`. Tag it: `git tag -a v0.0.0 -m "v0.0.0"`.
- [ ] **Step 4:** `git switch -c development`. Set the version to `0.1.0-SNAPSHOT`, commit
  `chore(project): increase version to 0.1.0-SNAPSHOT`. Add this plan, commit
  `docs(project): add implementation plan`.
- [ ] **Step 5:** `git switch -c feat/initial-app`. Verify with
  `git log --oneline --decorate --all`: three commits, `v0.0.0` on the first, `main` on the first,
  `development` and `feat/initial-app` on the third.

### Task 2: Angular project, lint, unit tests, CI

**Files:**
- Create: the Angular workspace at the repository root, `.github/workflows/ci.yml`
- Modify: `package.json`, `.gitignore`, `src/app/app.ts`, `src/app/app.html`, `src/app/app.spec.ts`

**Interfaces:**
- Produces: scripts `yarn lint` (`ng lint`), `yarn test` (`ng test --watch=false`), `yarn test:coverage`
  (`ng test --watch=false --coverage --coverage-reporters text`), `yarn build`; project name `chess-vibes`; build output in
  `dist/chess-vibes/browser`.

- [ ] **Step 1: Generate.** In a temporary folder outside the repository run
  `npx -y @angular/cli@22.3.1 new chess-vibes --package-manager yarn --skip-git --defaults`. Copy
  everything except `node_modules` and `.vscode` into the repository root (IDE files are never
  committed). Keep the existing `README.md` and
  `LICENSE`. Merge `.gitignore` (generated entries plus `.superpowers/`). In `package.json` keep the
  generated content and set `"version": "0.1.0-SNAPSHOT"` and `"license": "GPL-3.0-or-later"`.
- [ ] **Step 2: Add tooling.** `yarn install`, then
  `yarn ng add @angular/pwa@22.3.1 --skip-confirmation`,
  `yarn ng add angular-eslint@22.8.0 --skip-confirmation`,
  `yarn add chess.js@1.4.0 @lichess-org/chessground@10.5.0 stockfish@19.0.2`,
  `yarn add -D @vitest/coverage-v8`. Add the scripts listed under Interfaces.
- [ ] **Step 3: Write the failing test.** Replace `src/app/app.spec.ts` with one test,
  `should render the app name when created`, expecting the `h1` text to be `chess-vibes`.
  Run `yarn test`. Expected: FAIL (the generated template has another heading).
- [ ] **Step 4: Implement.** Reduce `app.html` to `<main><h1>chess-vibes</h1></main>` and remove the
  generated placeholder styles. Set `<title>chess-vibes</title>` in `src/index.html`.
- [ ] **Step 5: Verify.** `yarn test` passes, `yarn lint` reports no problems, `yarn build` ends
  with `dist/chess-vibes/browser/index.html` present.
- [ ] **Step 6: CI.** Create `.github/workflows/ci.yml`: triggers `push` and `pull_request`; one
  job `verify` on `ubuntu-latest` with `actions/checkout@v7`, `actions/setup-node@v7`
  (`node-version: 24`, `cache: yarn`), then `yarn install --frozen-lockfile`, `yarn lint`,
  `yarn test:coverage`, `yarn build`. Run `actionlint`; expected: no output.
- [ ] **Step 7: Commit** `chore(project): scaffold angular app with lint, tests and ci`.

### Task 3: Engine in the browser, offline, under the real base path

This proves the parts no earlier check ran: the engine as a build asset, the Web Worker, the service
worker entry and the content security policy.

**Files:**
- Create: `e2e/static-server.mjs`, `playwright.config.ts`, `e2e/engine-offline.spec.ts`
- Modify: `angular.json`, `ngsw-config.json`, `src/index.html`, `public/manifest.webmanifest`,
  `package.json`, `.github/workflows/ci.yml`, `.gitignore`

**Interfaces:**
- Produces: the engine served at `engine/stockfish-19-lite-single.js` relative to the base path;
  script `yarn e2e` (`playwright test`); Playwright `baseURL` `http://localhost:4321/chess-vibes/`.

- [ ] **Step 1: Write the failing tests** in `e2e/engine-offline.spec.ts`. A helper
  `bestMoveFromWorker(page: Page): Promise<string>` runs in the page: it creates
  `new Worker('engine/stockfish-19-lite-single.js')`, posts `uci`, `position startpos`,
  `go depth 1`, and resolves with the first message that starts with `bestmove`. Every test
  collects console errors and fails if one mentions `Content Security Policy`.
  - `should return a best move from the engine worker when online`: expects
    `/^bestmove [a-h][1-8][a-h][1-8]/`.
  - `should return a best move from the engine worker when offline after the first visit`
    (Chromium only, `test.skip` elsewhere): wait for `navigator.serviceWorker.ready`, reload, wait
    until `navigator.serviceWorker.controller` is set and `caches.match` finds the `.wasm` file
    (the service worker prefetches after it activates), `context.setOffline(true)`, reload, same
    expectation. Timeout 60 s.
- [ ] **Step 2: Test harness.** `yarn add -D @playwright/test@1.66.0`. `e2e/static-server.mjs`:
  a `node:http` server on port 4321 that serves `dist/chess-vibes/browser` under `/chess-vibes/`
  with correct content types (`.wasm` as `application/wasm`) and 404 elsewhere. `playwright.config.ts`:
  `testDir: 'e2e'`, the `baseURL` above, `webServer: { command: 'node e2e/static-server.mjs', url: <the baseURL>, reuseExistingServer: false }`
  (a `url`, not a `port`: the server answers 404 at `/`),
  projects `chromium` (Desktop Chrome) and `webkit` (Desktop Safari). Add `test-results/` and
  `playwright-report/` to `.gitignore`.
- [ ] **Step 3: Browsers.** Run `yarn playwright install chromium webkit`. The owner approved this
  download to their laptop on 2026-12-16 (no Playwright browsers were installed). If the endpoint
  security tool blocks it, stop and tell the owner; do not work around it.
- [ ] **Step 4: Run to see it fail.** `yarn build && yarn e2e`. Expected: FAIL, the worker script is
  a 404.
- [ ] **Step 5: Implement.**
  - `angular.json`, build options `assets`: add
    `{ "glob": "stockfish-19-lite-single.{js,wasm}", "input": "node_modules/stockfish/bin", "output": "engine" }`.
    Production configuration: add `"baseHref": "/chess-vibes/"`.
  - `ngsw-config.json`: add an asset group `engine`, `installMode: "prefetch"`, files
    `/engine/stockfish-19-lite-single.js` and `/engine/stockfish-19-lite-single.wasm`.
  - `public/manifest.webmanifest`: `name` and `short_name` `chess-vibes`, `display` `standalone`,
    `scope` and `start_url` `./`, `theme_color` and `background_color` `#f6f2e9`.
  - `src/index.html`: a `Content-Security-Policy` meta tag with `default-src 'self'; script-src 'self';
    style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self';
    worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'`. This
    exact policy was run in Edge on 2026-12-16: the engine answered online and offline with no
    violation. WebKit is unverified, and a policy error raised inside a worker may never reach the
    page console: if the online worker test fails in WebKit for any reason, a timeout included, add
    `'wasm-unsafe-eval'` to `script-src`, rerun, and name that in the commit body. If a later build starts inlining critical CSS
    with an `onload` handler (the tests then report a policy error), set
    `optimization.styles.inlineCritical` to `false` for production.
  - Add no update prompt and no `SwUpdate` code: the service worker's default (a new version takes
    effect on the next start) is what the spec asks for.
- [ ] **Step 6: Run to see it pass.** `yarn build && yarn e2e`. Expected: PASS in Chromium; in
  WebKit the online test passes and the offline test is skipped.
- [ ] **Step 7: CI.** Add to the `verify` job, after the build:
  `yarn playwright install --with-deps chromium webkit` and `yarn e2e`. Run `actionlint`.
- [ ] **Step 8: Commit** `feat(engine): serve stockfish offline under the pages base path`.

### Task 4: Game rules

**Files:**
- Create: `src/app/core/game/game.ts`, `src/app/core/game/game.spec.ts`

**Interfaces:**
- Produces:

```ts
import type { Chess, Color, PieceSymbol, Square } from 'chess.js';

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
export interface MoveInput { readonly from: Square; readonly to: Square; readonly promotion?: PromotionPiece; }
export interface GameRecord {
  readonly playerColor: Color;
  readonly levelId: number;
  readonly sanMoves: readonly string[];
  readonly resigned: boolean;
}
export type DrawReason = 'stalemate' | 'insufficient-material' | 'threefold-repetition' | 'fifty-moves';
export type Outcome =
  | { readonly kind: 'playing' }
  | { readonly kind: 'checkmate'; readonly winner: Color }
  | { readonly kind: 'resigned'; readonly winner: Color }
  | { readonly kind: 'draw'; readonly reason: DrawReason };
export interface Position {
  readonly fen: string;
  readonly turn: Color;
  readonly inCheck: boolean;
  readonly outcome: Outcome;
  readonly legalMoves: readonly MoveInput[];
  readonly lastMove: readonly [Square, Square] | null;
  readonly capturedBy: { readonly w: readonly PieceSymbol[]; readonly b: readonly PieceSymbol[] };
}
export class IllegalMoveError extends Error {}
export function newGame(playerColor: Color, levelId: number): GameRecord;
export function positionOf(record: GameRecord): Position;
export function outcomeOf(chess: Chess, resignedBy: Color | null): Outcome;
export function playMove(record: GameRecord, move: MoveInput): GameRecord;
export function takeBack(record: GameRecord): GameRecord;
export function resign(record: GameRecord): GameRecord;
export function toUci(move: MoveInput): string;
export function fromUci(uci: string): MoveInput;
```

- [ ] **Step 1: Write the failing tests.** Cover, with these values:
  - `positionOf(newGame('w', 3))`: turn `w`, 20 legal moves, outcome `playing`, `lastMove` null.
  - `playMove` returns a new record with the SAN appended (`e4`) and leaves its input unchanged;
    an illegal move throws `IllegalMoveError`.
  - Fool's mate (`f3 e5 g4 Qh4#`): outcome `{ kind: 'checkmate', winner: 'b' }`.
  - `outcomeOf` on positions loaded from FEN: `7k/5Q2/6K1/8/8/8/8/8 b - - 0 1` is `stalemate`;
    `k7/8/n7/8/8/8/8/7K b - - 0 1` is `insufficient-material`;
    `8/8/8/8/8/4k3/8/R3K3 w - - 100 80` is `fifty-moves`. Threefold repetition from the move list
    `Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8`. `outcomeOf(chess, 'w')` is `{ kind: 'resigned', winner: 'b' }`.
  - En passant (`e4 a6 e5 d5 exd6`): the FEN has no pawn on d5 and `capturedBy.w` is `['p']`.
    Castling (`e4 e5 Nf3 Nc6 Bc4 Bc5 O-O`): the FEN's first rank reads `RNBQ1RK1`.
  - Promotion: after `h4 g5 hxg5 h6 gxh6 Bg7 hxg7 Nf6`, `legalMoves` holds four entries for
    `g7` to `g8` and four for `g7` to `h8`, one per `PromotionPiece`.
  - `takeBack`: with the player to move it removes the last two moves; after the player's
    checkmating move it removes one; with no player move yet (player black, only White's first move)
    it returns the record unchanged; it clears `resigned`.
  - `resign` sets `resigned`; `positionOf` then reports `{ kind: 'resigned', winner: <the computer's colour> }`.
  - `toUci({ from: 'e7', to: 'e8', promotion: 'q' })` is `e7e8q`, and `fromUci` reverses it.
- [ ] **Step 2: Run** `yarn test --include "**/game.spec.ts"`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `game.ts`. `positionOf` replays `sanMoves` in a fresh `Chess`. `outcomeOf`
  checks in this order: resignation, `isCheckmate`, `isStalemate`, `isInsufficientMaterial`,
  `isThreefoldRepetition`, `isDrawByFiftyMoves`; it does not use `isDraw`. `capturedBy` comes from
  the verbose history's `captured` field. `takeBack` removes trailing moves until it is the player's
  turn and at least one player move is gone.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(game): add game record, position and rules`.

### Task 5: UCI client

**Files:**
- Create: `src/app/core/engine/transport.ts`, `src/app/core/engine/uci-client.ts`,
  `src/app/core/engine/uci-client.spec.ts`

**Interfaces:**
- Produces:

```ts
export interface EngineTransport {
  send(line: string): void;
  onLine(listener: (line: string) => void): void;
  onError(listener: (reason: string) => void): void;
  terminate(): void;
}
export interface SearchLimit { readonly depth?: number; readonly moveTimeMs?: number; }
export interface SearchRequest {
  readonly fen: string;
  readonly skillLevel: number;
  readonly multiPv: number;
  readonly limit: SearchLimit;
}
export interface SearchResult { readonly bestMove: string; readonly candidates: readonly string[]; }
export class EngineError extends Error {}
export class SearchCancelledError extends Error {}
export const ENGINE_TIMEOUT_MS: number; // 15000
export class UciClient {
  constructor(transport: EngineTransport);
  init(): Promise<void>;
  search(request: SearchRequest): Promise<SearchResult>;
  cancel(): void;
  dispose(): void;
}
```

`candidates[0]` is the engine's top-ranked move; moves are UCI strings such as `e2e4` or `e7e8q`.

- [ ] **Step 1: Write the failing tests** against a fake transport that records sent lines and lets
  the test feed lines back:
  - `should resolve init when uciok arrives` (after it sent `uci`).
  - `should reject init with EngineError when uciok does not arrive in 15000 ms` (fake timers).
  - `should send skill, multipv, position and go in order when searching`: for
    `{ fen: F, skillLevel: 3, multiPv: 4, limit: { depth: 6 } }` the lines are
    `setoption name Skill Level value 3`, `setoption name MultiPV value 4`, `position fen F`,
    `go depth 6`. With `{ moveTimeMs: 500 }` the last line is `go movetime 500`.
  - `should return ranked candidates when info lines precede the best move`: feeding
    `info depth 4 multipv 1 score cp 30 pv g8f6 d2d4`, `info depth 4 multipv 2 score cp 10 pv b8c6`,
    `bestmove b8c6 ponder d2d4` gives `{ bestMove: 'b8c6', candidates: ['g8f6', 'b8c6'] }`.
  - `should reject with EngineError when no best move arrives in 15000 ms` (fake timers).
  - `should reject with EngineError when the transport reports an error`.
  - `should reject with EngineError when the best move is (none)`.
  - `should send stop and reject with SearchCancelledError when cancelled`.
  - `should ignore the best move of a cancelled search when the next search is running`: cancel,
    start a second search, feed the first `bestmove`, then the second; the second search resolves
    with the second move.
- [ ] **Step 2: Run** `yarn test --include "**/uci-client.spec.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement.** One search at a time: a new `search` cancels a pending one. Count
  cancelled searches and drop that many incoming `bestmove` lines. Keep the latest `pv` move per
  `multipv` number.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(engine): add uci client over a transport interface`.

### Task 6: Difficulty levels

**Files:**
- Create: `src/app/core/difficulty/levels.ts`, `src/app/core/difficulty/choose-move.ts`,
  `src/app/core/difficulty/choose-move.spec.ts`, `src/app/core/difficulty/levels.spec.ts`

**Interfaces:**
- Consumes: `Position`, `MoveInput`, `fromUci` (Task 4); `SearchRequest`, `SearchResult`,
  `SearchLimit`, `EngineError` (Task 5).
- Produces:

```ts
export type WeakMoveKind = 'none' | 'random' | 'lower-candidate';
export interface Level {
  readonly id: number;
  readonly name: string;
  readonly description: string;
  readonly weakMoveChance: number;
  readonly weakMoveKind: WeakMoveKind;
  readonly skillLevel: number;
  readonly limit: SearchLimit;
}
export const LEVELS: readonly Level[];
export function levelById(id: number): Level; // throws RangeError
export interface MoveSearcher { search(request: SearchRequest): Promise<SearchResult>; }
export const LOWER_CANDIDATE_MULTI_PV: number; // 4
export function chooseMove(level: Level, position: Position, searcher: MoveSearcher, random: () => number): Promise<MoveInput>;
```

Starting values (tuned in Task 13):

| id | name | weakMoveChance | weakMoveKind | skillLevel | limit | description |
|---|---|---|---|---|---|---|
| 1 | Newcomer | 0.8 | random | 0 | depth 1 | Moves almost at random. A good first opponent. |
| 2 | Beginner | 0.5 | random | 0 | depth 1 | Plays a real move about half the time. |
| 3 | Casual | 0.25 | lower-candidate | 0 | depth 2 | Sees simple threats, still makes frequent mistakes. |
| 4 | Improver | 0.1 | lower-candidate | 3 | depth 4 | Mostly sensible, with the occasional slip. |
| 5 | Club | 0 | none | 7 | depth 6 | Steady play that punishes loose pieces. |
| 6 | Strong | 0 | none | 12 | depth 10 | Plans a few moves ahead and rarely blunders. |
| 7 | Expert | 0 | none | 17 | 500 ms | Stronger than most club players. |
| 8 | Maximum | 0 | none | 20 | 1000 ms | The engine at full strength. |

- [ ] **Step 1: Write the failing tests.** The random source in tests is a queue of fixed numbers.
  - `levels.spec.ts` pins structure, not tunable numbers: eight levels with ids 1 to 8 and the names
    above; `weakMoveChance` never rises and `skillLevel` never falls with the id; level 8 has
    chance 0 and skill 20; `levelById(9)` throws `RangeError`.
  - `should return a random legal move without asking the engine when the roll is under the chance`:
    level 1, rolls `[0.79, 0.5]`, 20 legal moves: returns `legalMoves[10]`, searcher not called.
  - `should return the engine's best move when the roll reaches the chance`: level 1, roll `0.8`:
    the request is `{ fen, skillLevel: 0, multiPv: 1, limit: { depth: 1 } }`.
  - `should pick a lower-ranked candidate when the roll is under the chance on level 3`: rolls
    `[0.1, 0.99]`, candidates `['e2e4', 'd2d4', 'g1f3', 'c2c4']`: returns `c2c4`, request `multiPv` 4.
  - `should return the best move when only one candidate exists`.
  - `should throw EngineError when the engine's move is not legal`.
  - Level 7 asks with `limit: { moveTimeMs: 500 }`.
- [ ] **Step 2: Run** `yarn test --include "**/difficulty/*.spec.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement.** Algorithm of `chooseMove`:
  1. `roll = random()`. The move is weak when `roll < level.weakMoveChance`.
  2. Weak and `random`: return `legalMoves[Math.floor(random() * legalMoves.length)]`.
  3. Weak and `lower-candidate`: search with `multiPv` 4; with more than one candidate return
     `candidates[1 + Math.floor(random() * (candidates.length - 1))]`, else the best move.
  4. Otherwise search with `multiPv` 1 and return the best move.
  5. A move from the engine that is not in `legalMoves` throws `EngineError`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(difficulty): add eight levels and the move chooser`.

### Task 7: Storage

**Files:**
- Create: `src/app/core/storage/storage.ts`, `src/app/core/storage/storage.spec.ts`

**Interfaces:**
- Consumes: `GameRecord`, `positionOf` (Task 4); `LEVELS` (Task 6).
- Produces:

```ts
export type ColorChoice = 'w' | 'b' | 'random';
export interface Settings {
  readonly soundOn: boolean;
  readonly boardFlipped: boolean;
  readonly lastLevelId: number;
  readonly lastColorChoice: ColorChoice;
}
export const DEFAULT_SETTINGS: Settings; // { soundOn: true, boardFlipped: false, lastLevelId: 1, lastColorChoice: 'w' }
export const SETTINGS_KEY: string; // 'chess-vibes.settings'
export const GAME_KEY: string;     // 'chess-vibes.game'
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
export function loadSettings(store: KeyValueStore): Settings;
export function saveSettings(store: KeyValueStore, settings: Settings): boolean;
export function loadGame(store: KeyValueStore): GameRecord | null;
export function saveGame(store: KeyValueStore, record: GameRecord | null): boolean;
```

Each entry is stored as `{"version": 1, "data": ...}`.

- [ ] **Step 1: Write the failing tests** with an in-memory store:
  - defaults and `null` when the store is empty; settings and game survive a save and load.
  - `loadSettings` returns the defaults when the JSON is malformed, the version is not 1, a field has
    the wrong type, or `lastLevelId` is outside 1 to 8.
  - `loadGame` returns `null` and removes the entry when the version is not 1, `playerColor` is not
    `w` or `b`, `levelId` is outside 1 to 8, or the move list does not replay
    (`sanMoves: ['e4', 'Qh7']`).
  - `saveGame(store, null)` removes the entry.
  - `should return false and not throw when the store rejects a write`; loads return defaults and
    `null` when `getItem` throws.
- [ ] **Step 2: Run** `yarn test --include "**/storage.spec.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement.** Validate field by field; never cast parsed JSON to a type unchecked.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(storage): add versioned settings and game storage`.

### Task 8: Turn flow

**Files:**
- Create: `src/app/engine/worker-transport.ts`, `src/app/engine/engine-gateway.ts`,
  `src/app/play/play-store.ts`, `src/app/play/play-store.spec.ts`

**Interfaces:**
- Consumes: Tasks 4 to 7.
- Produces:

```ts
export interface EngineGateway extends MoveSearcher { cancel(): void; }
export const ENGINE_GATEWAY: InjectionToken<EngineGateway>; // default: BrowserEngineGateway
export const KEY_VALUE_STORE: InjectionToken<KeyValueStore>; // default: localStorage
export const RANDOM: InjectionToken<() => number>;           // default: Math.random
export const MIN_REPLY_DELAY_MS: number; // 500

@Injectable({ providedIn: 'root' })
export class PlayStore {
  readonly record: Signal<GameRecord | null>;
  readonly position: Signal<Position | null>;
  readonly level: Signal<Level | null>;
  readonly settings: Signal<Settings>;
  readonly orientation: Signal<Color>;
  readonly thinking: Signal<boolean>;
  readonly engineError: Signal<boolean>;
  restore(): void;
  startNewGame(colorChoice: ColorChoice, levelId: number): void;
  playerMove(move: MoveInput): void;
  takeBack(): void;
  resign(): void;
  retryEngine(): void;
  updateSettings(patch: Partial<Settings>): void;
}
```

`BrowserEngineGateway` starts the worker (`engine/stockfish-19-lite-single.js`, resolved against
`document.baseURI`) on the first search, calls `UciClient.init()`, and after an `EngineError`
disposes the client so the next search starts a fresh worker. `worker-transport.ts` exports
`createWorkerTransport(worker: Worker): EngineTransport`. The gateway gets its worker from
`ENGINE_WORKER_FACTORY: InjectionToken<() => Worker>` (default:
`new Worker(new URL('engine/stockfish-19-lite-single.js', document.baseURI))`), because jsdom has no
`Worker` and tests must supply a fake.

- [ ] **Step 1: Write the failing tests** with a fake gateway, an in-memory store, a queued random
  source and fake timers:
  - `should have no game when storage is empty`.
  - `should save the game when the player moves`.
  - `should apply the computer's reply only after 500 ms when the engine answers at once`.
  - `should let the computer move first when the player is black`.
  - `should choose the colour from the random source when the choice is random` (`< 0.5` is white).
  - `should move for the computer when a restored game has the computer to move`.
  - `should ignore a board move when the computer is thinking`, and when the game is over.
  - `should ignore the engine's answer when the player takes back during thinking`; the gateway's
    `cancel` was called and the position has no computer move.
  - `should discard the pending reply when a new game starts during thinking`.
  - `should cancel the search when the player resigns during thinking`.
  - `should not ask the engine when the player's move ends the game`.
  - `should set engineError and stop thinking when the search fails`, and `retryEngine` searches
    again and clears the error.
  - `should keep playing when saving fails`.
  - `orientation` is the player's colour, reversed when `boardFlipped` is set.
  - `startNewGame` stores the level and colour choice as the last used ones.
  - `worker-transport.spec.ts`: lines posted by a fake worker reach `onLine`; a worker `error` event
    reaches `onError`; `send` posts the line; `terminate` terminates the worker.
  - `engine-gateway.spec.ts`, with a fake worker factory: `should start one worker when the first
    search runs`; `should start a fresh worker when a search follows an EngineError`.
- [ ] **Step 2: Run** `yarn test --include "**/play-store.spec.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement.** Each computer turn takes a new turn number; an answer is applied only
  if its number is still current. `SearchCancelledError` is swallowed; any other failure sets
  `engineError`. The reply is applied at `max(answer time, turn start + MIN_REPLY_DELAY_MS)`.
  `position`, `level` and `orientation` are `computed` signals.
- [ ] **Step 4: Run** `yarn test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(play): add turn flow store and browser engine gateway`.

### Task 9: Board

**Files:**
- Create: `src/app/board/board-config.ts`, `src/app/board/board-config.spec.ts`,
  `src/app/board/board.ts`, `src/app/board/board.css`, `src/app/board/board.spec.ts`
- Modify: `angular.json` (styles)

**Interfaces:**
- Consumes: `MoveInput`, `PromotionPiece` (Task 4).
- Produces:

```ts
export interface BoardView {
  readonly fen: string;
  readonly orientation: Color;
  readonly turn: Color;
  readonly movableColor: Color | null;
  readonly legalMoves: readonly MoveInput[];
  readonly lastMove: readonly [Square, Square] | null;
  readonly inCheck: boolean;
}
export function destsOf(legalMoves: readonly MoveInput[]): Map<Key, Key[]>;
export function promotionChoices(legalMoves: readonly MoveInput[], from: Square, to: Square): readonly PromotionPiece[];
export function toChessgroundConfig(view: BoardView, onMove: (from: Key, to: Key) => void, reducedMotion: boolean): Config;

export const CHESSGROUND: InjectionToken<(element: HTMLElement, config?: Config) => Api>; // default: Chessground

@Component({ selector: 'app-board' })
export class Board {
  readonly view: InputSignal<BoardView>;      // input.required
  readonly moved: OutputEmitterRef<MoveInput>;
}
```

`Key`, `Config` and `Api` come from `@lichess-org/chessground/types`, `/config` and `/api`. The
component gets chessground through the `CHESSGROUND` token, so tests provide a fake instead of
mocking the module (module mocks are unreliable under Angular's test builder).

- [ ] **Step 1: Write the failing tests.** jsdom has no layout, so pointer interaction is left to
  Task 12.
  - `destsOf` groups destinations by origin square and lists a promotion destination once.
  - `promotionChoices` returns `['q', 'r', 'b', 'n']` for `g7` to `g8` in the promotion position of
    Task 4 and an empty list for `e2` to `e4`.
  - `toChessgroundConfig`: `orientation` and `turnColor` become `white` or `black`;
    `movable` is `{ free: false, color, dests, showDests: true }` with `color` undefined when
    `movableColor` is null; `check` is true only when `inCheck`; `premovable.enabled` and
    `drawable.enabled` are false; `animation.enabled` is false when `reducedMotion` is true.
  - `board.spec.ts`, with a fake provided for `CHESSGROUND` that captures the config and returns a
    fake `Api`: a normal move emits `moved` with `{ from, to }`; a promotion move shows the picker and
    emits `{ from, to, promotion }` after a choice; cancelling the picker emits nothing and calls
    `api.set` with the view's FEN; a changed `view` calls `api.set`; destroying the component
    calls `api.destroy`.
- [ ] **Step 2: Run** `yarn test --include "**/board/*.spec.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement.** Add `node_modules/@lichess-org/chessground/assets/chessground.base.css`
  and `node_modules/@lichess-org/chessground/assets/chessground.cburnett.css` to the `styles` array
  in `angular.json`; do not use `chessground.brown.css`. `board.css` paints the squares from the `--board-light` and `--board-dark`
  custom properties and sizes the board as a square filling its container. The picker is four
  buttons labelled Queen, Rook, Bishop, Knight plus Cancel. `reducedMotion` comes from
  `matchMedia('(prefers-reduced-motion: reduce)')`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(board): add chessground board with promotion picker`.

### Task 10: Play page and look

**Files:**
- Create: `src/styles/tokens.css`, `src/app/play/play.ts`, `play.html`, `play.css`, `play.spec.ts`,
  `src/app/play/player-strip.ts`, `move-list.ts`, `move-list.spec.ts`, `controls.ts`,
  `controls.spec.ts`, `public/icons/icon.svg`
- Modify: `src/styles.css`, `angular.json` (styles), `src/app/app.ts`, `app.html`, `app.spec.ts`,
  `public/icons/*.png`, `public/manifest.webmanifest`

**Interfaces:**
- Consumes: `PlayStore` (Task 8), `Board`, `BoardView` (Task 9).
- Produces: `data-testid` hooks used by Tasks 11 and 12: `board`, `opponent-strip`, `player-strip`,
  `move-list`, `take-back`, `resign`, `new-game`, `settings`.
  `export function toMoveRows(sanMoves: readonly string[]): readonly MoveRow[]` with
  `MoveRow { readonly number: number; readonly white: string; readonly black: string | null }`.

- [ ] **Step 1: Write the failing tests.**
  - `toMoveRows(['e4', 'e5', 'Nf3'])` is `[{ number: 1, white: 'e4', black: 'e5' }, { number: 2, white: 'Nf3', black: null }]`.
  - `controls`: Take back is disabled when `canTakeBack` is false; Resign is disabled when the game
    is not being played; each button emits its output.
  - `play`: the opponent strip reads `Computer · Level 3 of 8` for a level 3 game and adds
    `thinking…` while `thinking` is true; the player strip reads `You · your move` on the player's
    turn; the latest move in the move list carries the class `latest`; the page calls
    `PlayStore.restore()` once on creation; a move from the board calls `playerMove`; the board's
    `movableColor` is the player's colour only on the player's turn in a game still being played,
    and null otherwise; after `e4 d5 exd5` the player strip shows one captured pawn.
- [ ] **Step 2: Run** `yarn test --include "**/play/*.spec.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement the look.** `yarn add @fontsource/playfair-display @fontsource/courier-prime`
  and add `node_modules/@fontsource/playfair-display/700.css` and
  `node_modules/@fontsource/courier-prime/400.css` to `angular.json` styles. `tokens.css` defines: `--paper: #f6f2e9`, `--ink: #161514`,
  `--panel: #ebe5d8`, `--accent: #c8321f`, `--board-light: #fbf9f3`, `--board-dark: #b7b1a4`,
  `--font-masthead: 'Playfair Display', serif`, `--font-moves: 'Courier Prime', monospace`,
  `--font-ui: system-ui, sans-serif`. Rules from the spec: sharp corners everywhere, a double rule
  under the masthead, small uppercase strip labels, the accent only on the latest move and the
  primary action, visible focus outlines on every control.
- [ ] **Step 4: Implement the page** as in the spec's two sketches. From `900px` wide: board on the
  left with the two strips, panel on the right with masthead, settings button, full move list and
  buttons. Narrower: stacked, and the move list is one line showing the latest moves. The board is
  the largest square that fits the viewport without scrolling. Captured pieces show beside each
  player.
- [ ] **Step 5: Icons.** `icon.svg`: a 2 by 2 checkerboard in the two board colours on the paper
  colour, with the bottom-right square in the accent colour. Render it to the eight PNG sizes the
  manifest lists (72 to 512) with the Playwright installed in Task 3: a throwaway script that opens
  the SVG at each size and saves a screenshot. Commit the PNGs, not the script.
- [ ] **Step 6: Run** `yarn test && yarn lint && yarn build`. Expected: all pass, and the build
  stays inside the bundle budgets in `angular.json`.
- [ ] **Step 7: Commit** `feat(play): add play page in the newspaper look`.

### Task 11: Dialogs, settings, credits and sound

**Files:**
- Create: `src/app/play/new-game-dialog.ts`, `settings-dialog.ts`, `game-over-dialog.ts`,
  `confirm-dialog.ts`, `sound.ts`, each with a spec; `src/testing/setup.ts`
- Modify: `src/app/play/play.ts`, `play.html`, `play.spec.ts`, `angular.json` (test `setupFiles`)

**Interfaces:**
- Consumes: `PlayStore`, `LEVELS`, `Outcome`, `Settings`.
- Produces: `data-testid` hooks `new-game-dialog`, `color-w`, `color-b`, `color-random`,
  `level-slider`, `start`, `settings-dialog`, `sound-toggle`, `flip-toggle`, `game-over-dialog`,
  `confirm-dialog`, `confirm-yes`, `confirm-no`, `engine-error`, `engine-retry`.
  `export function outcomeText(outcome: Outcome, playerColor: Color): string`.
  `SoundPlayer.play(kind: 'move' | 'capture' | 'check' | 'game-over'): void`.

All dialogs are native `<dialog>` elements opened with `showModal()`. jsdom 31 has neither
`showModal()` nor `close()`: create `src/testing/setup.ts`, register it as `setupFiles` in the `test`
target of `angular.json`, and have it add both to `HTMLDialogElement.prototype` (they set and remove
the `open` attribute, and `close()` dispatches a `close` event). Real dialog behaviour is covered in
Task 12.

- [ ] **Step 1: Write the failing tests.**
  - New game dialog: starts on the last used colour and level; moving the slider to 3 shows
    `Level 3 · Casual` and that level's description; Start emits `{ colorChoice, levelId }`.
  - `outcomeText`: `Checkmate. You win.`, `Checkmate. The computer wins.`, `You resigned.`,
    `Draw by stalemate.`, `Draw: not enough pieces left to checkmate.`,
    `Draw by threefold repetition.`, `Draw by the fifty-move rule.`
  - Page: the new-game dialog opens by itself when there is no game; the game-over dialog opens
    when the outcome stops being `playing`; Resign and New game during a game open the confirm
    dialog (`Resign this game?`, `Start a new game? The current game will be lost.`) and act only
    on yes; New game with no game in progress skips the confirmation; `engineError` shows
    `The chess engine did not respond.` with a `Try again` button that calls `retryEngine`.
  - Settings dialog: the two toggles call `updateSettings`; the credits list names Stockfish,
    chessground, chess.js, the cburnett piece set, Playfair Display and Courier Prime, each with a
    link, and links to `https://github.com/frango9000/chess-vibes`.
  - `SoundPlayer`: creates no `AudioContext` when `soundOn` is false or `AudioContext` is missing;
    plays once per call otherwise (fake `AudioContext`).
- [ ] **Step 2: Run** `yarn test --include "**/play/*.spec.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement.** The page plays `capture` when the new move's SAN contains `x`, `check`
  when the position is in check, `game-over` when the outcome changes, else `move`. Sounds are
  short oscillator tones; no audio files.
- [ ] **Step 4: Run** `yarn test && yarn lint`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(play): add dialogs, settings, credits and sound`.

### Task 12: End-to-end tests

**Files:**
- Create: `e2e/helpers.ts`, `e2e/game-flow.spec.ts`, `e2e/layout.spec.ts`

**Interfaces:**
- Consumes: the `data-testid` hooks of Tasks 10 and 11; `GAME_KEY` and the stored shape of Task 7.
- Produces:

```ts
export function clickSquare(page: Page, square: string, orientation: 'w' | 'b'): Promise<void>;
export function startGame(page: Page, color: 'w' | 'b', levelId: number): Promise<void>;
export function seedGame(page: Page, record: { playerColor: 'w' | 'b'; levelId: number; sanMoves: string[]; resigned: boolean }): Promise<void>;
```

`clickSquare` computes the square's centre from the board's bounding box and uses
`page.mouse.click`, because chessground ignores untrusted events. No test asserts which move the
computer plays.

- [ ] **Step 1: Write the tests.** `game-flow.spec.ts`, in Chromium and WebKit:
  - `should show the computer's reply when the player moves on level 1`: play `e2` to `e4`; the
    move list shows `e4` and, within 10 s, a second move.
  - `should remove both moves when take back is used`.
  - `should restore the game when the page is reloaded`.
  - `should let the computer move first when the player is black`.
  - `should show the result when the player resigns`: confirm, then `You resigned.`
  - `should promote through the picker`: seed `['h4', 'g5', 'hxg5', 'h6', 'gxh6', 'Bg7', 'hxg7', 'Nf6']`
    as White on level 1, play `g7` to `g8`, choose Queen; the move list shows a move starting `g8=Q`.
  - `should put the pawn back when the promotion picker is cancelled`: same seed; after Cancel the
    move list still has eight moves and `g7` to `g8` can be played again.
  - `should castle on the board`: seed `['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']` as White, play
    `e1` to `g1`; the move list shows `O-O`.
  - `should capture en passant on the board`: seed `['e4', 'a6', 'e5', 'd5']` as White, play `e5`
    to `d6`; the move list shows `exd6`.
  - `should start a game with the keyboard alone`: Tab to Start in the new-game dialog and press
    Enter; the dialog closes and the board is shown.

  `layout.spec.ts`, Chromium, at 320×568, 375×812, 768×1024, 1280×800 and 740×360:
  - no horizontal scrolling (`scrollWidth <= innerWidth`);
  - the whole board and the three buttons are inside the viewport;
  - at 1280×800 the move list is to the right of the board; at 375×812 it is below it.
- [ ] **Step 2: Run** `yarn build && yarn e2e`. Expected: PASS. A failure here is a defect in an
  earlier task: fix it there, with a unit test where one can catch it.
- [ ] **Step 3: Coverage.** Run `yarn test:coverage`. Expected: at least 80% of lines covered in
  `src/app/core/**` and in `src/app/play/play-store.ts`. Add unit tests where it falls short.
- [ ] **Step 4: Commit** `test(e2e): cover game flow, promotion and layout`.

### Task 13: Tuning script and tuned levels

**Files:**
- Create: `src/app/core/tuning/match.ts`, `match.spec.ts`, `tools/tune/node-transport.ts`,
  `tools/tune/tune.ts`, `tools/tsconfig.json`, `docs/tuning/levels.md`
- Modify: `package.json`, `src/app/core/difficulty/levels.ts`

**Interfaces:**
- Consumes: Tasks 4 to 6.
- Produces:

```ts
export type Mover = (record: GameRecord, random: () => number) => Promise<MoveInput>;
export const MATERIAL_LEAD: number; // 9
export const LEAD_PLIES: number;    // 10
export const MAX_PLIES: number;     // 400
export function seededRandom(seed: number): () => number;
export function materialLead(fen: string): number; // white minus black; p 1, n 3, b 3, r 5, q 9
export const noviceMover: Mover;
export function levelMover(level: Level, searcher: MoveSearcher): Mover;
export function playGame(white: Mover, black: Mover, random: () => number): Promise<Color | 'draw'>;
export interface SeriesScore { readonly wins: number; readonly draws: number; readonly losses: number; }
export function playSeries(first: Mover, second: Mover, games: number, random: () => number): Promise<SeriesScore>;
```

`playSeries` alternates colours and scores from `first`'s side. Script `yarn tune` runs
`tsx tools/tune/tune.ts`; options `--pair <novice|2|3|...|8>` and `--games <n>` (default 100).

- [ ] **Step 1: Write the failing tests** with scripted movers:
  - `materialLead` of the start position is 0, and 9 without Black's queen.
  - `noviceMover` takes an undefended queen in preference to an undefended pawn, and does not take
    a defended piece when an undefended one is available.
  - `playGame` gives the win to the side that stays 9 or more points ahead for 10 plies in a row,
    returns the winner on checkmate, `draw` on a draw by the rules and `draw` at 400 plies.
  - `playSeries` gives `first` White in even-numbered games and Black in odd ones.
  - `seededRandom(1)` returns the same sequence twice.
- [ ] **Step 2: Run** `yarn test --include "**/tuning/*.spec.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement** `match.ts`, then the runner: `yarn add -D tsx @types/node@24`.
  `node-transport.ts` wraps `require('stockfish')('lite-single', onLine)` (`processCommand`,
  `terminate`) as an `EngineTransport`. `tune.ts` prints one line per series and exits with code 1
  when a rule fails. Rules from the spec: each level scores at least 60 of 100 against the level
  below (win 1, draw a half); the novice wins at least 80 of 100 against level 1.
  `tools/tsconfig.json` type-checks `tools/` with `noEmit`; add script
  `"tune:check": "tsc -p tools/tsconfig.json"`.
- [ ] **Step 4: Run** `yarn test && yarn tune:check`. Expected: PASS.
- [ ] **Step 5: Tune.** Run `yarn tune` in the background: the series for levels 7 and 8 search for
  0.5 to 1 s per move and can each take more than an hour. Change only `weakMoveChance`,
  `weakMoveKind`, `skillLevel` and `limit` in `levels.ts` until every rule passes. If one pair still
  fails after three adjustments, stop and report its scores to the owner: the 60-point rule has
  never been run, and near the top of the range drawn games may keep it out of reach. Changing the
  rule, or running fewer than 100 games, is a change to the spec and the owner's call. Write the final table and scores to
  `docs/tuning/levels.md`.
- [ ] **Step 6: Commit** `feat(difficulty): tune the eight levels against the acceptance rules`.

### Task 14: Publish

Run by the session lead with the owner. Every numbered step below that changes something on GitHub
needs the owner's go-ahead when it is reached.

The owner chose to create the repository here, at the end. CI therefore runs for the first time in
this task: expect to fix failures that only show on Linux or in CI's WebKit before the pull request
can merge.

**Files:**
- Modify: `.github/workflows/ci.yml`

- [ ] **Step 1: Deploy job.** Add a job `deploy` that needs `verify` and runs only when
  `github.ref == 'refs/heads/development'`: permissions `pages: write` and `id-token: write`,
  environment `github-pages`, steps `actions/checkout@v7`, `actions/setup-node@v7`,
  `yarn install --frozen-lockfile`, `yarn build`, `actions/configure-pages@v6`,
  `actions/upload-pages-artifact@v5` with `path: dist/chess-vibes/browser`, `actions/deploy-pages@v5`.
  Run `actionlint`. Commit `ci(project): deploy development to github pages`.
- [ ] **Step 2: Push identity.** Pushes must go out as `frango9000`. The machine's git credential
  helper is the system-wide Git Credential Manager, which may hold another account. In this
  repository only, run `git config --local credential.https://github.com.helper ""` and then
  `git config --local --add credential.https://github.com.helper "!gh auth git-credential"`.
  Confirm `gh auth status` shows `frango9000` as the active account.
- [ ] **Step 3: Create and push.** `gh repo create frango9000/chess-vibes --public --source . --remote origin`,
  then push `main`, the tag `v0.0.0`, `development` and `feat/initial-app`. If creating the
  repository, pushing the workflow file or a later settings change is refused, the token lacks that
  permission: stop and ask the owner to do that step in the browser or to sign in again.
- [ ] **Step 4: Settings, in this order.** First make `development` the default branch. Then enable
  Pages with GitHub Actions as the source. GitHub's documentation recommends a rule that lets only
  the default branch deploy to the `github-pages` environment, and an environment that already
  exists keeps its old rule. After the first deploy attempt, check
  `gh api repos/frango9000/chess-vibes/environments/github-pages/deployment-branch-policies` and
  make sure `development` may deploy.
- [ ] **Step 5: Pull request** from `feat/initial-app` into `development`, titled
  `feat(project): add playable chess app`. Wait for CI to pass. The owner merges it.
- [ ] **Step 6: Verify.** The deploy job succeeds; `https://frango9000.github.io/chess-vibes/`
  loads and a level 1 game can be played. The owner installs it from Chrome on their Android phone
  and plays a move in aeroplane mode.

Releasing `0.1.0` to `main` is the owner's call and is not part of this plan.
