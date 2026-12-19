import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Config } from '@lichess-org/chessground/config';
import type { Key } from '@lichess-org/chessground/types';
import type { Square } from 'chess.js';
import { START_FEN, newGame, playMove, positionOf } from '../core/game/game';
import type { GameRecord, MoveInput, Position, PromotionPiece } from '../core/game/game';
import {
  NO_HINTS,
  destsOf,
  hintsFor,
  menuAnchor,
  promotionChoices,
  sameHints,
  squareAt,
  toChessgroundConfig,
  toHintClasses,
} from './board-config';
import type { BoardView, HintState } from './board-config';

const PROMOTION_MOVES: readonly string[] = ['h4', 'g5', 'hxg5', 'h6', 'gxh6', 'Bg7', 'hxg7', 'Nf6'];

function viewOf(position: Position, overrides: Partial<BoardView> = {}): BoardView {
  return {
    fen: position.fen,
    orientation: 'w',
    turn: position.turn,
    movableColor: position.turn,
    legalMoves: position.legalMoves,
    lastMove: position.lastMove,
    inCheck: position.inCheck,
    paused: false,
    ...overrides,
  };
}

function startPosition(): Position {
  return positionOf(newGame('w', 3));
}

function promotionPosition(): Position {
  const record: GameRecord = {
    ...newGame('w', 3),
    segments: [{ startFen: START_FEN, sanMoves: PROMOTION_MOVES }],
  };
  return positionOf(record);
}

describe('board config', () => {
  describe('destsOf', () => {
    it('should group destinations by origin square when moves share an origin', () => {
      const dests: Map<Key, Key[]> = destsOf(startPosition().legalMoves);

      expect(dests.size).toBe(10);
      expect(dests.get('e2')).toEqual(['e3', 'e4']);
      expect(dests.get('g1')).toEqual(['f3', 'h3']);
    });

    it('should list a promotion destination once when four promotions are legal', () => {
      const dests: Map<Key, Key[]> = destsOf(promotionPosition().legalMoves);

      expect(dests.get('g7')).toEqual(['g8', 'h8']);
    });

    it('should return an empty map when there are no legal moves', () => {
      expect(destsOf([]).size).toBe(0);
    });
  });

  describe('promotionChoices', () => {
    it('should offer queen, rook, bishop and knight when a pawn promotes', () => {
      const choices: readonly PromotionPiece[] = promotionChoices(
        promotionPosition().legalMoves,
        'g7',
        'g8',
      );

      expect(choices).toEqual(['q', 'r', 'b', 'n']);
    });

    it('should offer the same choices when the pawn promotes by capture', () => {
      const choices: readonly PromotionPiece[] = promotionChoices(
        promotionPosition().legalMoves,
        'g7',
        'h8',
      );

      expect(choices).toEqual(['q', 'r', 'b', 'n']);
    });

    it('should return an empty list when the move is not a promotion', () => {
      const choices: readonly PromotionPiece[] = promotionChoices(
        startPosition().legalMoves,
        'e2',
        'e4',
      );

      expect(choices).toEqual([]);
    });

    it('should return an empty list when the move is not legal', () => {
      const legalMoves: readonly MoveInput[] = startPosition().legalMoves;

      expect(promotionChoices(legalMoves, 'e2', 'e5')).toEqual([]);
    });
  });

  describe('toHintClasses', () => {
    it('should name each square after its hint when the squares differ', () => {
      const classes: Map<Key, string> = toHintClasses({
        risky: ['c4'],
        attackers: ['d5'],
        preview: [],
        previewCaptures: [],
      });

      expect(classes).toEqual(
        new Map<Key, string>([
          ['c4', 'risky'],
          ['d5', 'attacker'],
        ]),
      );
    });

    it('should join the classes with a space when a square is in two lists', () => {
      const classes: Map<Key, string> = toHintClasses({
        risky: ['c4'],
        attackers: ['c4'],
        preview: ['c4'],
        previewCaptures: [],
      });

      expect(classes.get('c4')).toBe('risky attacker preview');
    });

    it('should add the oc class to preview squares when they are captures', () => {
      const classes: Map<Key, string> = toHintClasses({
        risky: [],
        attackers: [],
        preview: ['d5', 'e5'],
        previewCaptures: ['d5'],
      });

      expect(classes).toEqual(
        new Map<Key, string>([
          ['d5', 'preview oc'],
          ['e5', 'preview'],
        ]),
      );
    });

    it('should return an empty map when there are no hints', () => {
      expect(toHintClasses(NO_HINTS).size).toBe(0);
    });
  });

  describe('squareAt', () => {
    const bounds: DOMRectReadOnly = new DOMRect(0, 0, 400, 400);

    it('should map the bottom-left corner to a1 and the top-right to h8 when white is at the bottom', () => {
      expect(squareAt(bounds, 'w', 25, 375)).toBe('a1');
      expect(squareAt(bounds, 'w', 375, 25)).toBe('h8');
    });

    it('should map the bottom-left corner to h8 and the top-right to a1 when black is at the bottom', () => {
      expect(squareAt(bounds, 'b', 25, 375)).toBe('h8');
      expect(squareAt(bounds, 'b', 375, 25)).toBe('a1');
    });

    it('should return null when the point is outside the board', () => {
      expect(squareAt(bounds, 'w', -1, 100)).toBeNull();
      expect(squareAt(bounds, 'w', 100, -1)).toBeNull();
      expect(squareAt(bounds, 'w', 400, 100)).toBeNull();
      expect(squareAt(bounds, 'w', 100, 400)).toBeNull();
    });

    it('should subtract the board offset when the board is not at the page origin', () => {
      const offset: DOMRectReadOnly = new DOMRect(100, 50, 400, 400);

      expect(squareAt(offset, 'w', 125, 425)).toBe('a1');
      expect(squareAt(offset, 'w', 99, 425)).toBeNull();
    });

    it('should return null when the board has no size', () => {
      expect(squareAt(new DOMRect(0, 0, 0, 0), 'w', 0, 0)).toBeNull();
    });
  });

  describe('menuAnchor', () => {
    it('should anchor below the square when the square is in the top half', () => {
      expect(menuAnchor('a8', 'w')).toEqual({ x: 6.25, below: true, y: 12.5 });
    });

    it('should anchor above the square when the square is in the bottom half', () => {
      expect(menuAnchor('e4', 'w')).toEqual({ x: 56.25, below: false, y: 50 });
    });

    it('should anchor through the board orientation when black is at the bottom', () => {
      expect(menuAnchor('a8', 'b')).toEqual({ x: 93.75, below: false, y: 12.5 });
      expect(menuAnchor('h1', 'b')).toEqual({ x: 6.25, below: true, y: 12.5 });
    });
  });

  describe('hintsFor', () => {
    const risky: ReadonlyMap<Square, readonly Square[]> = new Map<Square, readonly Square[]>([
      ['c4', ['d5']],
      ['a6', ['b7']],
    ]);

    it('should list the risky squares and the attackers of the pointed square when a piece is held', () => {
      const hints: HintState = hintsFor(startPosition().fen, 'f1', risky, 'c4');

      expect(hints).toEqual({
        risky: ['c4', 'a6'],
        attackers: ['d5'],
        preview: [],
        previewCaptures: [],
      });
    });

    it('should show no attackers when the pointed square is not risky', () => {
      const hints: HintState = hintsFor(startPosition().fen, 'f1', risky, 'e2');

      expect(hints.attackers).toEqual([]);
    });

    it('should preview the pointed piece when nothing is held', () => {
      const hints: HintState = hintsFor(startPosition().fen, null, new Map(), 'g8');

      expect(hints).toEqual({
        risky: [],
        attackers: [],
        preview: ['f6', 'h6'],
        previewCaptures: [],
      });
    });

    it('should flag the occupied squares as captures when the previewed piece can capture', () => {
      const afterE4D5: string = positionOf({
        ...newGame('w', 3),
        segments: [{ startFen: START_FEN, sanMoves: ['e4', 'd5'] }],
      }).fen;

      const hints: HintState = hintsFor(afterE4D5, null, new Map(), 'e4');

      expect(hints.preview).toEqual(['d5', 'e5']);
      expect(hints.previewCaptures).toEqual(['d5']);
    });

    it('should show nothing when nothing is held and nothing is pointed at', () => {
      expect(hintsFor(startPosition().fen, null, new Map(), null)).toEqual(NO_HINTS);
    });
  });

  describe('sameHints', () => {
    it('should compare the squares in each list when two states are given', () => {
      const one: HintState = { risky: ['c4'], attackers: [], preview: [], previewCaptures: [] };

      expect(sameHints(one, { ...one })).toBe(true);
      expect(sameHints(one, { ...one, risky: [], attackers: ['c4'] })).toBe(false);
      expect(sameHints(one, NO_HINTS)).toBe(false);
      expect(sameHints(NO_HINTS, { ...NO_HINTS, previewCaptures: ['d5'] })).toBe(false);
    });
  });

  describe('toChessgroundConfig', () => {
    const noop: (from: Key, to: Key) => void = (): void => undefined;

    it('should map colours to white and black when the view is white', () => {
      const config: Config = toChessgroundConfig(viewOf(startPosition()), noop, false);

      expect(config.fen).toBe(startPosition().fen);
      expect(config.orientation).toBe('white');
      expect(config.turnColor).toBe('white');
      expect(config.movable?.color).toBe('white');
    });

    it('should map colours to black when the view is black', () => {
      const view: BoardView = viewOf(startPosition(), {
        orientation: 'b',
        turn: 'b',
        movableColor: 'b',
      });

      const config: Config = toChessgroundConfig(view, noop, false);

      expect(config.orientation).toBe('black');
      expect(config.turnColor).toBe('black');
      expect(config.movable?.color).toBe('black');
    });

    it('should describe movable as a restricted move set when the player can move', () => {
      const config: Config = toChessgroundConfig(viewOf(startPosition()), noop, false);

      expect(config.movable).toEqual({
        free: false,
        color: 'white',
        dests: destsOf(startPosition().legalMoves),
        showDests: true,
      });
    });

    it('should leave the movable colour undefined when nobody may move', () => {
      const config: Config = toChessgroundConfig(
        viewOf(startPosition(), { movableColor: null }),
        noop,
        false,
      );

      expect(config.movable?.color).toBeUndefined();
      expect(config.movable?.free).toBe(false);
    });

    it('should set check only when the side to move is in check', () => {
      const quiet: Config = toChessgroundConfig(viewOf(startPosition()), noop, false);
      const checked: Config = toChessgroundConfig(
        viewOf(startPosition(), { inCheck: true }),
        noop,
        false,
      );

      expect(quiet.check).toBe(false);
      expect(checked.check).toBe(true);
    });

    it('should pass the last move when there is one and none otherwise', () => {
      const withMove: Config = toChessgroundConfig(
        viewOf(startPosition(), { lastMove: ['e2', 'e4'] }),
        noop,
        false,
      );
      const without: Config = toChessgroundConfig(viewOf(startPosition()), noop, false);

      expect(withMove.lastMove).toEqual(['e2', 'e4']);
      expect(without.lastMove).toBeUndefined();
    });

    it('should disable premoves and drawing when building any config', () => {
      const config: Config = toChessgroundConfig(viewOf(startPosition()), noop, false);

      expect(config.premovable?.enabled).toBe(false);
      expect(config.drawable?.enabled).toBe(false);
    });

    it('should disable animation only when reduced motion is requested', () => {
      const still: Config = toChessgroundConfig(viewOf(startPosition()), noop, true);
      const animated: Config = toChessgroundConfig(viewOf(startPosition()), noop, false);

      expect(still.animation?.enabled).toBe(false);
      expect(animated.animation?.enabled).toBe(true);
    });

    it('should switch on the last-move and check highlights and leave the custom ones out', () => {
      const config: Config = toChessgroundConfig(viewOf(startPosition()), noop, false);

      expect(config.highlight).toEqual({ lastMove: true, check: true });
    });

    it('should report a selection through the callback when chessground selects a square', () => {
      const onSelect: (key: Key) => void = vi.fn<(key: Key) => void>();
      const config: Config = toChessgroundConfig(viewOf(startPosition()), noop, false, onSelect);

      config.events?.select?.('f1');

      expect(onSelect).toHaveBeenCalledWith('f1');
    });

    it('should report a user move through the callback when chessground moves a piece', () => {
      const onMove: (from: Key, to: Key) => void = vi.fn<(from: Key, to: Key) => void>();
      const config: Config = toChessgroundConfig(viewOf(startPosition()), onMove, false);

      config.events?.move?.('e2', 'e4');

      expect(onMove).toHaveBeenCalledWith('e2', 'e4');
    });
  });

  describe('real chessground', () => {
    const noop: (from: Key, to: Key) => void = (): void => undefined;

    function placementOf(fen: string): string {
      return fen.split(' ')[0];
    }

    function expectMovableFor(api: Api, view: BoardView): void {
      const colour: 'white' | 'black' = view.turn === 'w' ? 'white' : 'black';
      expect(api.state.turnColor).toBe(colour);
      expect(api.state.movable.color).toBe(view.movableColor === 'w' ? 'white' : 'black');
      expect(api.state.movable.dests).toEqual(destsOf(view.legalMoves));
    }

    function showsRealPositionAfter(
      sanMoves: readonly string[],
      move: MoveInput,
      visuallyMoved: readonly [Key, Key],
    ): void {
      const before: GameRecord = {
        ...newGame('w', 3),
        segments: [{ startFen: START_FEN, sanMoves }],
      };
      const beforeView: BoardView = viewOf(positionOf(before));
      const afterView: BoardView = viewOf(positionOf(playMove(before, move)));
      const api: Api = Chessground(
        document.createElement('div'),
        toChessgroundConfig(beforeView, noop, true),
      );
      api.move(visuallyMoved[0], visuallyMoved[1]);

      api.set(toChessgroundConfig(afterView, noop, true));

      expect(api.getFen()).toBe(placementOf(afterView.fen));
      expectMovableFor(api, afterView);
      api.destroy();
    }

    it('should remove the captured pawn when the move is en passant', () => {
      showsRealPositionAfter(['e4', 'a6', 'e5', 'd5'], { from: 'e5', to: 'd6' }, ['e5', 'd6']);
    });

    it('should move the rook when the move is a castle', () => {
      showsRealPositionAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'], { from: 'e1', to: 'g1' }, [
        'e1',
        'g1',
      ]);
    });

    it('should show the chosen piece when the move is a promotion', () => {
      showsRealPositionAfter(PROMOTION_MOVES, { from: 'g7', to: 'g8', promotion: 'n' }, [
        'g7',
        'g8',
      ]);
    });

    it('should show the chosen piece when the move is a promotion by capture', () => {
      showsRealPositionAfter(PROMOTION_MOVES, { from: 'g7', to: 'h8', promotion: 'q' }, [
        'g7',
        'h8',
      ]);
    });

    it('should restore the old position when a cancelled move leaves the pawn on the last rank', () => {
      const view: BoardView = viewOf(promotionPosition());
      const api: Api = Chessground(
        document.createElement('div'),
        toChessgroundConfig(view, noop, true),
      );
      api.selectSquare('g7');
      api.selectSquare('g8');

      api.set(toChessgroundConfig(view, noop, true));

      expect(api.getFen()).toBe(placementOf(view.fen));
      expectMovableFor(api, view);
      api.destroy();
    });
  });
});
