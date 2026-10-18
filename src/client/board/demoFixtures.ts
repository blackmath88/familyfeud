import type { BoardEvent, BoardPlayer, BoardSlot, BoardView, Phase } from '../../game/types';

// Safe hard-coded BoardViews for /board?demo=1. Hidden slots carry no label and no points.

const answerLabels = ['ZÄHNE PUTZEN', 'LESEN', 'SCHLAFANZUG AN', 'TOILETTE', 'WECKER STELLEN', 'HANDY SCHAUEN', 'WASSER TRINKEN', 'LICHT LÖSCHEN'];
const answerPoints = [38, 17, 12, 10, 8, 7, 4, 2];
const roster: [string, string][] = [
  ['Anna', 'fuchs'], ['Ben', 'eule'], ['Grossmami', 'katze'], ['Leo', 'hund'], ['Mia', 'hase'],
  ['Opa Heinz', 'baer'], ['Sofia', 'frosch'], ['Tim', 'pinguin'], ['Luca', 'igel'], ['Elena', 'maus'],
];
const baseScores = [124, 96, 152, 40, 88, 64, 110, 18, 72, 52];

interface SlotPlan { hit?: number; by?: number[]; end?: boolean }

function slots(count: number, { hit = 0, by = [], end = false }: SlotPlan = {}): BoardSlot[] {
  return Array.from({ length: count }, (_, index): BoardSlot => {
    if (index < hit) return { rank: index + 1, state: 'hit', label: answerLabels[index], points: answerPoints[index], by: by[index] ?? index % 4 };
    if (end) return { rank: index + 1, state: 'end', label: answerLabels[index], points: answerPoints[index] };
    return { rank: index + 1, state: 'hidden' };
  });
}

function players(count: number, scores: number[] = baseScores, gains: number[] = []): BoardPlayer[] {
  const list = roster.slice(0, count).map(([name, avatar], index) => ({ name, avatar, score: scores[index] ?? 0, roundGain: gains[index] ?? 0, rank: 0 }));
  return list.map((player) => ({ ...player, rank: 1 + list.filter((other) => other.score > player.score).length }));
}

interface FixtureInput {
  phase: Phase;
  playerCount: number;
  slotCount: number;
  plan?: SlotPlan;
  event?: BoardEvent | null;
  extras?: Partial<BoardView>;
}

function fixture(label: string, { phase, playerCount, slotCount, plan = {}, event = null, extras = {} }: FixtureInput) {
  const boardSlots = slots(slotCount, plan);
  return {
    label,
    view: {
      title: 'FAMILIEN-QUIZ', phase, roundNumber: phase === 'setup' ? 0 : 2, roundsTotal: 5, multiplier: 2,
      question: phase === 'setup' ? null : 'NENNEN SIE ETWAS, DAS MAN VOR DEM SCHLAFENGEHEN MACHT.',
      surveySize: 100, surveySource: null, slots: boardSlots,
      pot: boardSlots.filter((slot) => slot.state === 'hit').reduce((sum, slot) => sum + (slot.points ?? 0), 0),
      players: players(playerCount), currentPlayer: phase === 'playing' ? 0 : null,
      missStreak: 0, lapLength: playerCount, winners: [], lastEvent: event, mic: 'off', transcript: null,
      ...extras,
    } satisfies BoardView,
  };
}

const finalScores = [358, 214, 296, 120];

export const demoFixtures = [
  fixture('Titelwand', { phase: 'setup', playerCount: 4, slotCount: 4, extras: { players: players(4, [0, 0, 0, 0]) } }),
  fixture('Rundenstart · 6 Antworten', { phase: 'roundIntro', playerCount: 4, slotCount: 6 }),
  fixture('Spiel · 2 Spieler · 4 Antworten', { phase: 'playing', playerCount: 2, slotCount: 4, plan: { hit: 1, by: [1] }, extras: { currentPlayer: 0 } }),
  fixture('Spiel · 4 Spieler · 6 Antworten · Umfrage USA', { phase: 'playing', playerCount: 4, slotCount: 6, plan: { hit: 2, by: [2, 0] }, extras: { surveySource: 'protoqa', currentPlayer: 1, missStreak: 1, mic: 'capturing', transcript: 'zähne put' } }),
  fixture('Spiel · 8 Spieler · 8 Antworten', { phase: 'playing', playerCount: 8, slotCount: 8, plan: { hit: 3, by: [5, 2, 7] }, extras: { currentPlayer: 6, missStreak: 3 } }),
  fixture('Spiel · 10 Spieler · 8 Antworten', { phase: 'playing', playerCount: 10, slotCount: 8, plan: { hit: 4, by: [9, 2, 5, 0] }, extras: { currentPlayer: 9, missStreak: 6 } }),
  fixture('Treffer · Grossmami +24', { phase: 'playing', playerCount: 4, slotCount: 8, plan: { hit: 3, by: [0, 1, 2] }, event: { seq: 1, type: 'reveal', rank: 3, player: 2, points: 24 }, extras: { currentPlayer: 3 } }),
  fixture('Treffer · 10 Spieler', { phase: 'playing', playerCount: 10, slotCount: 6, plan: { hit: 2, by: [4, 8] }, event: { seq: 2, type: 'reveal', rank: 2, player: 8, points: 34 }, extras: { currentPlayer: 9, missStreak: 0 } }),
  fixture('Fehler · Serie 2/4', { phase: 'playing', playerCount: 4, slotCount: 6, plan: { hit: 2, by: [0, 3] }, event: { seq: 3, type: 'miss', player: 1, streak: 2 }, extras: { currentPlayer: 2, missStreak: 2 } }),
  fixture('Fehler · Serie 4/6', { phase: 'playing', playerCount: 6, slotCount: 8, plan: { hit: 2, by: [5, 1] }, event: { seq: 4, type: 'miss', player: 3, streak: 4 }, extras: { currentPlayer: 4, missStreak: 4 } }),
  fixture('Schon genannt', { phase: 'playing', playerCount: 4, slotCount: 6, plan: { hit: 2, by: [0, 2] }, event: { seq: 5, type: 'duplicate', player: 1 }, extras: { currentPlayer: 1 } }),
  fixture('Rundenende · Anna gewinnt', { phase: 'roundEnd', playerCount: 4, slotCount: 6, plan: { hit: 4, by: [0, 2, 0, 1], end: true }, event: { seq: 6, type: 'roundEnd', leaders: [0] }, extras: { winners: [0], players: players(4, baseScores, [96, 20, 24, 0]) } }),
  fixture('Rundenende · Gleichstand', { phase: 'roundEnd', playerCount: 5, slotCount: 5, plan: { hit: 3, by: [1, 3, 4], end: true }, event: { seq: 7, type: 'roundEnd', leaders: [1, 3] }, extras: { winners: [1, 3], players: players(5, baseScores, [0, 34, 0, 34, 24]) } }),
  fixture('Finale · Anna gewinnt', { phase: 'gameOver', playerCount: 4, slotCount: 8, plan: { hit: 8 }, event: { seq: 8, type: 'gameOver', winners: [0] }, extras: { winners: [0], players: players(4, finalScores) } }),
  fixture('Finale · Unentschieden', { phase: 'gameOver', playerCount: 8, slotCount: 4, plan: { hit: 4 }, event: { seq: 9, type: 'gameOver', winners: [1, 4] }, extras: { winners: [1, 4], players: players(8, [180, 250, 96, 210, 250, 120, 74, 30]) } }),
];
