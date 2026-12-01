import { describe, expect, it } from 'vitest';
import { createSeedState } from '../data';
import { buildGameDeck, evaluateGuess, GAME_ROUNDS, MAX_ROUND_SCORE, type GameGuess } from './gameEngine';

const students = createSeedState().students;
const correct: GameGuess = { name: '测试学生01', gender: '男', origin: '测试生源地甲', ethnicity: '回族', role: '班长', tags: ['学生干部', '训练骨干'] };

describe('recognition game', () => {
  it('awards full marks for a correct answer', () => {
    expect(evaluateGuess(students[0], correct).score).toBe(MAX_ROUND_SCORE);
    expect(evaluateGuess(students[0], { ...correct, name: ' 测 试 学 生 01 ' }).name).toBe(true);
    expect(evaluateGuess(students[0], { ...correct, tags: ['训练骨干', '学生干部', '训练骨干'] }).tags).toBe(true);
  });

  it('scores fields independently and treats blank answers as incorrect', () => {
    const result = evaluateGuess(students[0], { name: '', gender: '男', origin: '', ethnicity: '', role: '', tags: [] });
    expect(result).toMatchObject({ name: false, gender: true, origin: false, ethnicity: false, role: false, tags: false, score: 5 });
  });

  it('does not award points for blank answers when student information is also missing', () => {
    const result = evaluateGuess({ ...students[0], 学生生源地: '', 民族: '' }, { name: '', gender: '', origin: '', ethnicity: '', role: '', tags: [] });
    expect(result).toMatchObject({ origin: false, ethnicity: false, score: 0 });
  });

  it('builds a random deck without repeats or changes to the roster', () => {
    const original = [...students];
    const deck = buildGameDeck(students, GAME_ROUNDS, () => 0);
    expect(deck).toHaveLength(GAME_ROUNDS);
    expect(new Set(deck.map((student) => student.学号)).size).toBe(GAME_ROUNDS);
    expect(students).toEqual(original);
  });

  it('uses every available student when the roster is smaller than a full game', () => {
    const deck = buildGameDeck(students.slice(0, 3));
    expect(deck).toHaveLength(3);
    expect(new Set(deck.map((student) => student.学号))).toEqual(new Set(students.slice(0, 3).map((student) => student.学号)));
  });

  it('supports a whole class or grade with more than the default ten rounds', () => {
    const roster = Array.from({ length: 24 }, (_, index) => ({ ...students[0], 学号: `whole-scope-${index}` }));
    const deck = buildGameDeck(roster, roster.length, () => 0);
    expect(deck).toHaveLength(24);
    expect(new Set(deck.map((student) => student.学号)).size).toBe(24);
  });

  it('normalizes invalid custom counts to a safe positive integer', () => {
    expect(buildGameDeck(students, 0)).toHaveLength(1);
    expect(buildGameDeck(students, -5)).toHaveLength(1);
    expect(buildGameDeck(students, 3.8)).toHaveLength(3);
    expect(buildGameDeck(students, Number.NaN)).toHaveLength(GAME_ROUNDS);
  });

  it('supports older records without a cadre role or customizable tags', () => {
    const legacy = { ...students[0], 班级职务: undefined, cadreRole: undefined, studentTags: undefined } as unknown as typeof students[0];
    const result = evaluateGuess(legacy, { ...correct, role: '普通学生', tags: [] });
    expect(result).toMatchObject({ role: true, tags: true });
    expect(evaluateGuess(legacy, { ...correct, role: '普通学生', tags: ['训练骨干'] }).tags).toBe(false);
  });
});
