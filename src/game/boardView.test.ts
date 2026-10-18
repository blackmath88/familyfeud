import { describe, expect, it } from 'vitest';
import { toBoardView } from './boardView';
import { gameReducer, initialGameState } from './reducer';
import type { GameAction, GameConfig, GameState, Question } from './types';

const config: GameConfig = {
  title: 'FAMILIEN-QUIZ',
  players: [{ name: 'Anna', avatar: 'fuchs' }, { name: 'Beat', avatar: 'igel' }, { name: 'Carla', avatar: 'hase' }, { name: 'Dani', avatar: 'baer' }],
  rounds: 3, multipliers: [1, 1, 3],
  packIds: ['test'], allowRepeats: false, hostSeesAnswers: false,
  voice: { enabled: false, lang: 'de-CH', wakeWord: 'antwort' },
  llm: { enabled: false, autoAcceptAt: null },
};

const question: Question = {
  id: '1', packId: 'test', text: 'Was isst man süss?', surveySize: 100, difficulty: 1, status: 'approved',
  answers: [
    { rank: 1, label: 'Apfel', points: 40, aliases: [] },
    { rank: 2, label: 'Straße', points: 25, aliases: [] },
    { rank: 3, label: 'Banane', points: 20, aliases: [] },
    { rank: 4, label: 'Kiwi', points: 10, aliases: [] },
  ],
};

const run = (state: GameState, ...actions: GameAction[]) => actions.reduce(gameReducer, state);
const start = () => gameReducer(initialGameState, { type: 'START_GAME', gameId: 'g', config, queue: [question, question, question] });

describe('toBoardView', () => {
  it('never serializes hidden answer labels or points', () => {
    const view = toBoardView(run(start(), { type: 'NEXT' }));
    expect(view.slots.every((slot) => slot.state === 'hidden' && !('label' in slot) && !('points' in slot) && !('by' in slot))).toBe(true);
    const json = JSON.stringify(view);
    for (const secret of ['Apfel', 'APFEL', 'Banane', '40']) expect(json).not.toContain(secret);
  });

  it('reveals hits with label, points and finder, uppercase de-CH', () => {
    const view = toBoardView(run(start(), { type: 'NEXT' }, { type: 'ACCEPT', rank: 2 }, { type: 'ACCEPT', rank: 1 }));
    expect(view.question).toBe('WAS ISST MAN SÜSS?');
    expect(view.slots[1]).toEqual({ rank: 2, state: 'hit', label: 'STRASSE', points: 25, by: 0 });
    expect(view.slots[0]).toMatchObject({ state: 'hit', by: 1 });
    expect(view.slots[2]).toEqual({ rank: 3, state: 'hidden' });
    expect(view).toMatchObject({ pot: 65, lapLength: 4, missStreak: 0, currentPlayer: 2, winners: [] });
    expect(view.players.map((p) => p.roundGain)).toEqual([25, 40, 0, 0]);
  });

  it('shows ended slots without a finder and round leaders at roundEnd', () => {
    const view = toBoardView(run(start(), { type: 'NEXT' }, { type: 'ACCEPT', rank: 1 }, { type: 'NEXT' }));
    expect(view.phase).toBe('roundEnd');
    expect(view.slots[0]).toMatchObject({ state: 'hit', by: 0 });
    expect(view.slots[1]).toEqual({ rank: 2, state: 'end', label: 'STRASSE', points: 25 });
    expect(view.winners).toEqual([0]);
    expect(view.currentPlayer).toBeNull();
  });

  it('exposes the question source for the survey label', () => {
    expect(toBoardView(run(start(), { type: 'NEXT' })).surveySource).toBeNull();
    const view = toBoardView(gameReducer(initialGameState, { type: 'START_GAME', gameId: 'g', config, queue: [{ ...question, source: 'protoqa' }, question, question] }));
    expect(view.surveySource).toBe('protoqa');
  });

  it('has no round leaders when nobody scored', () => {
    const view = toBoardView(run(start(), { type: 'NEXT' }, { type: 'NEXT' }));
    expect(view.winners).toEqual([]);
  });

  it('ranks players by score with competition ranking', () => {
    const view = toBoardView({ ...start(), scores: [100, 80, 80, 50] });
    expect(view.players.map((p) => p.rank)).toEqual([1, 2, 2, 4]);
    expect(view.players[0]).toMatchObject({ name: 'Anna', avatar: 'fuchs', score: 100 });
  });

  it('sets currentPlayer only while playing', () => {
    const intro = start();
    expect(toBoardView(intro).currentPlayer).toBeNull();
    const playing = gameReducer(intro, { type: 'NEXT' });
    expect(toBoardView(playing).currentPlayer).toBe(0);
    expect(toBoardView(run(playing, { type: 'MISS' })).currentPlayer).toBe(1);
    expect(toBoardView(run(playing, { type: 'NEXT' })).currentPlayer).toBeNull();
    expect(toBoardView(initialGameState).currentPlayer).toBeNull();
  });

  it('lists all top scorers as winners at game over', () => {
    const base = start();
    const over: GameState = { ...base, phase: 'roundEnd', scores: [60, 90, 90, 10], round: { ...base.round!, index: 2 } };
    expect(toBoardView(gameReducer(over, { type: 'NEXT' }))).toMatchObject({ phase: 'gameOver', winners: [1, 2] });
  });
});
