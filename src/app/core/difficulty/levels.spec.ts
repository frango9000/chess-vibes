import { LEVELS, levelById } from './levels';
import type { Level } from './levels';

describe('LEVELS', () => {
  it('should list eight levels with ids 1 to 8 and their names when read in order', () => {
    const ids: number[] = LEVELS.map((level: Level): number => level.id);
    const names: string[] = LEVELS.map((level: Level): string => level.name);

    expect(ids).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(names).toEqual([
      'Newcomer',
      'Beginner',
      'Casual',
      'Improver',
      'Club',
      'Strong',
      'Expert',
      'Maximum',
    ]);
  });

  it('should never raise the weak move chance when the level id rises', () => {
    const chances: number[] = LEVELS.map((level: Level): number => level.weakMoveChance);

    const sorted: number[] = [...chances].sort((a: number, b: number): number => b - a);

    expect(chances).toEqual(sorted);
  });

  it('should never lower the skill level when the level id rises', () => {
    const skills: number[] = LEVELS.map((level: Level): number => level.skillLevel);

    const sorted: number[] = [...skills].sort((a: number, b: number): number => a - b);

    expect(skills).toEqual(sorted);
  });

  it('should play at full strength when the level is the highest', () => {
    const maximum: Level = levelById(8);

    expect(maximum.weakMoveChance).toBe(0);
    expect(maximum.weakMoveKind).toBe('none');
    expect(maximum.skillLevel).toBe(20);
  });

  it('should have a weak move chance above zero exactly when the weak move kind is not none', () => {
    LEVELS.forEach((level: Level): void => {
      expect(level.weakMoveChance > 0).toBe(level.weakMoveKind !== 'none');
    });
  });

  it('should give every level a search limit when it is listed', () => {
    LEVELS.forEach((level: Level): void => {
      const { depth, moveTimeMs }: Level['limit'] = level.limit;

      expect(depth !== undefined || moveTimeMs !== undefined).toBe(true);
    });
  });
});

describe('levelById', () => {
  it('should return the matching level when the id exists', () => {
    expect(levelById(3).name).toBe('Casual');
  });

  it('should throw RangeError when the id is unknown', () => {
    expect((): Level => levelById(9)).toThrow(RangeError);
  });
});
