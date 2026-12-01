import { getCadreRole, getStudentTags } from '../data';
import type { Student } from '../types';

export const GAME_ROUNDS = 10;
export const MAX_ROUND_SCORE = 35;

export interface GameGuess {
  name: string;
  gender: string;
  origin: string;
  ethnicity: string;
  role: string;
  tags: string[];
}

export interface GuessEvaluation {
  name: boolean;
  gender: boolean;
  origin: boolean;
  ethnicity: boolean;
  role: boolean;
  tags: boolean;
  score: number;
}

export interface GameResult {
  student: Student;
  guess: GameGuess;
  evaluation: GuessEvaluation;
}

function normalize(value: string) {
  return value.trim().replace(/\s+/g, '').toLowerCase();
}

/** Shuffle without modifying the source list; each student appears at most once. */
export function normalizeGameCount(count: number) {
  return Number.isFinite(count) ? Math.max(1, Math.floor(count)) : GAME_ROUNDS;
}

export function buildGameDeck(students: Student[], count = GAME_ROUNDS, random = Math.random): Student[] {
  const deck = [...students];
  for (let index = deck.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    [deck[index], deck[target]] = [deck[target], deck[index]];
  }
  return deck.slice(0, Math.min(normalizeGameCount(count), deck.length));
}

export function evaluateGuess(student: Student, guess: GameGuess): GuessEvaluation {
  const name = normalize(guess.name) === normalize(student.姓名);
  const gender = normalize(guess.gender) === normalize(student.性别);
  const origin = !!normalize(guess.origin) && normalize(guess.origin) === normalize(student.学生生源地);
  const ethnicity = !!normalize(guess.ethnicity) && normalize(guess.ethnicity) === normalize(student.民族);
  const role = !!normalize(guess.role) && normalize(guess.role) === normalize(getCadreRole(student));
  const tags = normalizeTags(guess.tags).join('\u0000') === normalizeTags(getStudentTags(student)).join('\u0000');
  return { name, gender, origin, ethnicity, role, tags, score: (name ? 10 : 0) + (gender ? 5 : 0) + (origin ? 5 : 0) + (ethnicity ? 5 : 0) + (role ? 5 : 0) + (tags ? 5 : 0) };
}

function normalizeTags(tags: string[]) {
  return Array.from(new Set(tags.map(normalize).filter(Boolean))).sort();
}
