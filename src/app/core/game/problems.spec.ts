import type { Color } from 'chess.js';
import { START_FEN } from './game';
import { isWellFormedFen, positionProblems } from './problems';
import type { PositionProblem } from './problems';

describe('positionProblems', () => {
  it('should report no problems when the position is the standard start', () => {
    expect(positionProblems(START_FEN)).toEqual([]);
  });

  it('should report a missing king when a side has none', () => {
    const fen: string = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQ1BNR w kq - 0 1';

    expect(positionProblems(fen)).toEqual([{ kind: 'missing-king', color: 'w' }]);
  });

  it('should report extra kings when a side has two', () => {
    const fen: string = 'rnbqkbnr/pppppppp/8/8/3K4/8/PPPPPPP1/RNBQKBNR w KQkq - 0 1';

    expect(positionProblems(fen)).toEqual([{ kind: 'extra-kings', color: 'w' }]);
  });

  it('should report a pawn on the back rank when a pawn stands on the last rank', () => {
    const fen: string = 'Pnbqkbnr/1ppppppp/8/8/8/8/1PPPPPPP/RNBQKBNR w KQkq - 0 1';

    expect(positionProblems(fen)).toEqual([{ kind: 'pawn-on-back-rank', color: 'w' }]);
  });

  it('should report a pawn on the back rank when a black pawn stands on the first rank', () => {
    const fen: string = 'rnbqkbnr/ppppppp1/8/8/8/8/PPPPPPPP/RNBQKBNp w KQkq - 0 1';

    expect(positionProblems(fen)).toEqual([{ kind: 'pawn-on-back-rank', color: 'b' }]);
  });

  it('should report the side not to move in check when the mover attacks its king', () => {
    const fen: string = 'rnbqkbnr/ppppQppp/8/8/8/8/PPPP1PPP/RNB1KBNR w KQkq - 0 1';

    expect(positionProblems(fen)).toEqual([{ kind: 'opponent-in-check', color: 'b' }]);
  });

  it('should not report a check when the side to move is the one in check', () => {
    const fen: string = 'rnbqkbnr/ppppQppp/8/8/8/8/PPPP1PPP/RNB1KBNR b KQkq - 0 1';

    expect(positionProblems(fen)).toEqual([]);
  });

  it.each<[string, string, Color]>([
    ['a knight', '4k3/8/3N4/8/8/8/8/4K3 w - - 0 1', 'b'],
    ['a white pawn', '8/8/8/8/8/3k4/4P3/4K3 w - - 0 1', 'b'],
    ['a black pawn', '4k3/8/8/3p4/4K3/8/8/8 b - - 0 1', 'w'],
    ['a bishop', '8/8/8/8/1k6/8/3B4/4K3 w - - 0 1', 'b'],
    ['a rook', 'R3k3/8/8/8/8/8/8/4K3 w - - 0 1', 'b'],
  ])(
    'should report the checked side when %s attacks the king',
    (_piece: string, fen: string, checked: Color) => {
      expect(positionProblems(fen)).toEqual([{ kind: 'opponent-in-check', color: checked }]);
    },
  );

  it('should not report a check when a piece blocks the line', () => {
    const fen: string = '4k3/4p3/8/8/8/8/4R3/4K3 w - - 0 1';

    expect(positionProblems(fen)).toEqual([]);
  });

  it('should skip the check test when a side lacks a king', () => {
    const fen: string = '8/8/8/8/8/8/4Q3/4K3 w - - 0 1';

    expect(positionProblems(fen)).toEqual([{ kind: 'missing-king', color: 'b' }]);
  });

  it('should list white problems before black problems when both have some', () => {
    const fen: string = '8/8/8/8/8/8/8/8 w - - 0 1';

    expect(positionProblems(fen)).toEqual([
      { kind: 'missing-king', color: 'w' },
      { kind: 'missing-king', color: 'b' },
    ]);
  });

  it('should list problems of one colour in a fixed order when it has several', () => {
    const fen: string = '4k3/8/8/8/8/8/8/P7 w - - 0 1';

    const kinds: readonly string[] = positionProblems(fen).map(
      (problem: PositionProblem): string => problem.kind,
    );

    expect(kinds).toEqual(['missing-king', 'pawn-on-back-rank']);
  });

  it('should report no problems when the board holds exactly 32 pieces', () => {
    const fen: string = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

    expect(positionProblems(fen)).toEqual([]);
  });

  it('should report too many pieces when the board holds 33', () => {
    const fen: string = 'rnbqkbnr/pppppppp/8/8/4Q3/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

    expect(positionProblems(fen)).toEqual([
      { kind: 'too-many-promoted', color: 'w' },
      { kind: 'too-many-pieces' },
    ]);
  });

  it('should list too many pieces after the problems of each colour when both apply', () => {
    const fen: string = 'rnbqkbnr/pppppppp/8/8/3KK3/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

    expect(positionProblems(fen)).toEqual([
      { kind: 'extra-kings', color: 'w' },
      { kind: 'too-many-pieces' },
    ]);
  });

  it('should report too many pawns when a side has nine', () => {
    const fen: string = 'rnbqkbnr/pppppppp/8/8/8/4P3/PPPPPPPP/RNBQKB1R w KQkq - 0 1';

    expect(positionProblems(fen)).toEqual([{ kind: 'too-many-pawns', color: 'w' }]);
  });

  it('should report too many promoted pieces when a side keeps 8 pawns and has 3 knights', () => {
    const fen: string = 'rnbqkbnr/pppppppp/8/8/8/3N4/PPPPPPPP/RN1QKBNR w KQkq - 0 1';

    expect(positionProblems(fen)).toEqual([{ kind: 'too-many-promoted', color: 'w' }]);
  });

  it('should report too many promoted pieces when a side has 7 pawns and 4 queens', () => {
    const fen: string = '4k3/8/8/8/8/8/1PPPPPPP/QQQQK3 w - - 0 1';

    expect(positionProblems(fen)).toEqual([{ kind: 'too-many-promoted', color: 'w' }]);
  });

  it('should report no problems when a side has 7 pawns and 2 queens', () => {
    const fen: string = '4k3/8/8/8/8/8/1PPPPPPP/QQ2K3 w - - 0 1';

    expect(positionProblems(fen)).toEqual([]);
  });

  it('should report no problems when a side keeps 8 pawns and its 2 bishops share a square colour', () => {
    const fen: string = 'rnbqkbnr/pppppppp/8/8/8/4B3/PPPPPPPP/RNBQK1NR w KQkq - 0 1';

    expect(positionProblems(fen)).toEqual([]);
  });

  it('should report pawn and promotion problems of both colours when each side has one', () => {
    const fen: string = 'rnnqkbnr/pppppppp/8/8/8/4P3/PPPPPPPP/RNBQKB1R w KQkq - 0 1';

    expect(positionProblems(fen)).toEqual([
      { kind: 'too-many-pawns', color: 'w' },
      { kind: 'too-many-promoted', color: 'b' },
    ]);
  });

  it('should list too many pawns between the back-rank and check problems when all apply', () => {
    const fen: string = '4k3/8/8/8/8/8/PPPPPPPP/P3K2r b - - 0 1';

    const kinds: readonly string[] = positionProblems(fen).map(
      (problem: PositionProblem): string => problem.kind,
    );

    expect(kinds).toEqual(['pawn-on-back-rank', 'too-many-pawns', 'opponent-in-check']);
  });

  it('should not throw when the position cannot be parsed', () => {
    expect(positionProblems('nope')).toEqual([
      { kind: 'missing-king', color: 'w' },
      { kind: 'missing-king', color: 'b' },
    ]);
  });
});

describe('isWellFormedFen', () => {
  it.each<[string, string]>([
    ['the standard start', START_FEN],
    ['an edited start with Black to move', 'k7/8/1K6/8/8/8/8/8 b - - 0 1'],
    ['an en passant square', 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2'],
    ['a position with no kings', '8/8/8/8/8/8/8/8 w - - 0 1'],
  ])('should accept %s', (_name: string, fen: string) => {
    expect(isWellFormedFen(fen)).toBe(true);
  });

  it.each<[string, string]>([
    ['an empty string', ''],
    ['too few fields', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -'],
    ['too many fields', `${START_FEN} extra`],
    ['seven ranks', 'rnbqkbnr/pppppppp/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'],
    ['a rank of nine squares', 'rnbqkbnr/pppppppp/9/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'],
    ['a rank of seven squares', 'rnbqkbnr/pppppppp/7/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'],
    ['an unknown piece letter', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNX w KQkq - 0 1'],
    ['a bad side to move', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR x KQkq - 0 1'],
    ['a bad castling field', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkx - 0 1'],
    ['a bad en passant square', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq e4 0 1'],
    ['a negative half-move count', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - -1 1'],
    ['a zero full-move number', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 0'],
  ])('should reject %s', (_name: string, fen: string) => {
    expect(isWellFormedFen(fen)).toBe(false);
  });
});
