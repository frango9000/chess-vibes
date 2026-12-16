import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Config } from '@lichess-org/chessground/config';
import type { Key } from '@lichess-org/chessground/types';
import { newGame, playMove, positionOf } from '../core/game/game';
import type { GameRecord, MoveInput, Position, PromotionPiece } from '../core/game/game';
import { destsOf, promotionChoices, toChessgroundConfig } from './board-config';
import type { BoardView } from './board-config';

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
    ...overrides,
  };
}

function startPosition(): Position {
  return positionOf(newGame('w', 3));
}

function promotionPosition(): Position {
  const record: GameRecord = { ...newGame('w', 3), sanMoves: PROMOTION_MOVES };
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
      const before: GameRecord = { ...newGame('w', 3), sanMoves };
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
