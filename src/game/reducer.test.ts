import { describe, expect, it } from 'vitest';
import { gameReducer, initialGameState } from './reducer';
import type { GameAction, GameConfig, GameState, Question } from './types';

const players = [
  { name: 'Anna', avatar: 'fuchs' }, { name: 'Beat', avatar: 'igel' }, { name: 'Carla', avatar: 'hase' },
];

const config: GameConfig = {
  title: 'FAMILIEN-QUIZ',
  players,
  rounds: 3,
  multipliers: [1, 2, 2],
  packIds: ['test'], allowRepeats: false, hostSeesAnswers: false,
  voice: { enabled: false, lang: 'de-CH', wakeWord: 'antwort' },
  llm: { enabled: false, autoAcceptAt: null },
};

function question(id: string): Question {
  return {
    id, packId: 'test', text: `Frage ${id}?`, surveySize: 100, difficulty: 1, status: 'approved',
    answers: [
      { rank: 1, label: 'Apfel', points: 40, aliases: ['äpfel'] },
      { rank: 2, label: 'Birne', points: 25, aliases: [] },
      { rank: 3, label: 'Banane', points: 20, aliases: [] },
      { rank: 4, label: 'Kiwi', points: 10, aliases: [] },
    ],
  };
}

function run(state: GameState, ...actions: GameAction[]): GameState {
  return actions.reduce(gameReducer, state);
}

function start(cfg: GameConfig = config): GameState {
  return gameReducer(initialGameState, { type: 'START_GAME', gameId: 'g1', config: cfg, queue: [question('1'), question('2'), question('3')] });
}

function playing(cfg: GameConfig = config): GameState {
  return gameReducer(start(cfg), { type: 'NEXT' });
}

const accept = (rank: number): GameAction => ({ type: 'ACCEPT', rank });
const miss: GameAction = { type: 'MISS' };
const next: GameAction = { type: 'NEXT' };

describe('game reducer (free-for-all lap rule)', () => {
  it('plays a scripted 3-player game', () => {
    let state = start();
    expect(state).toMatchObject({
      phase: 'roundIntro', scores: [0, 0, 0], turn: 0,
      round: { index: 0, starter: 0, missStreak: 0, gains: [0, 0, 0], multiplier: 1 },
    });
    state = gameReducer(state, next);
    expect(state.phase).toBe('playing');

    // Anna hits (typed, sure match auto-accepts), Beat hits, Carla misses, Anna hits, Beat clears the board.
    state = gameReducer(state, { type: 'GUESS', text: 'Apfel' });
    expect(state).toMatchObject({ turn: 1, scores: [40, 0, 0], pending: null });
    expect(state.lastEvent).toMatchObject({ type: 'reveal', rank: 1, player: 0, points: 40 });
    expect(state.round?.slots[0]).toMatchObject({ revealed: 'hit', revealedBy: 0 });
    state = run(state, accept(2));
    expect(state).toMatchObject({ turn: 2, scores: [40, 25, 0] });
    state = gameReducer(state, miss);
    expect(state).toMatchObject({ turn: 0, round: { missStreak: 1 } });
    expect(state.lastEvent).toMatchObject({ type: 'miss', player: 2, streak: 1 });
    state = gameReducer(state, accept(3)); // hit resets the miss streak
    expect(state).toMatchObject({ turn: 1, scores: [60, 25, 0], round: { missStreak: 0, pot: 85 } });
    state = gameReducer(state, accept(4));
    expect(state).toMatchObject({ phase: 'roundEnd', scores: [60, 35, 0], pending: null });
    expect(state.lastEvent).toMatchObject({ type: 'roundEnd', leaders: [0] });

    // Round 2 (x2): starter rotates to Beat; a full lap of misses ends the round with no leaders.
    state = run(state, next);
    expect(state).toMatchObject({ phase: 'roundIntro', turn: 1, round: { index: 1, starter: 1, multiplier: 2, gains: [0, 0, 0] } });
    state = run(state, next, miss, miss);
    expect(state).toMatchObject({ phase: 'playing', turn: 0, round: { missStreak: 2 } });
    state = gameReducer(state, miss);
    expect(state.phase).toBe('roundEnd');
    expect(state.lastEvent).toMatchObject({ type: 'roundEnd', leaders: [] });
    expect(state.round?.slots.every((slot) => slot.revealed === 'end')).toBe(true);

    // Round 3: last round is forced x3; starter is Carla; host ends the round early.
    state = run(state, next);
    expect(state).toMatchObject({ turn: 2, round: { starter: 2, multiplier: 3 } });
    state = run(state, next, accept(1));
    expect(state.scores).toEqual([60, 35, 120]);
    expect(state.lastEvent).toMatchObject({ type: 'reveal', player: 2, points: 120 });
    state = gameReducer(state, next);
    expect(state.phase).toBe('roundEnd');
    expect(state.lastEvent).toMatchObject({ type: 'roundEnd', leaders: [2] });
    state = gameReducer(state, next);
    expect(state.phase).toBe('gameOver');
    expect(state.lastEvent).toMatchObject({ type: 'gameOver', winners: [2] });
  });

  it('reports every top scorer on a tie', () => {
    const started = start();
    const state: GameState = { ...started, phase: 'roundEnd', scores: [100, 100, 40], round: { ...started.round!, index: 2 } };
    expect(gameReducer(state, next).lastEvent).toMatchObject({ type: 'gameOver', winners: [0, 1] });
  });

  it('lets a single player end a round with one miss', () => {
    const solo = { ...config, players: [players[0]] };
    let state = playing(solo);
    state = gameReducer(state, accept(1));
    expect(state).toMatchObject({ phase: 'playing', turn: 0, scores: [40] });
    state = gameReducer(state, miss);
    expect(state.phase).toBe('roundEnd');
    state = run(state, next, next, miss);
    expect(state).toMatchObject({ phase: 'roundEnd', round: { index: 1, starter: 0 } });
  });

  it('rejects a game without players or questions', () => {
    expect(gameReducer(initialGameState, { type: 'START_GAME', gameId: 'x', config: { ...config, players: [] }, queue: [question('1')] })).toBe(initialGameState);
    expect(gameReducer(initialGameState, { type: 'START_GAME', gameId: 'x', config, queue: [] })).toBe(initialGameState);
  });

  it('ignores guesses and decisions outside the playing phase', () => {
    const intro = start();
    for (const action of [{ type: 'GUESS', text: 'Apfel' }, accept(1), miss] as GameAction[]) {
      expect(gameReducer(intro, action)).toBe(intro);
    }
    expect(gameReducer(initialGameState, next)).toBe(initialGameState);
    const ended = run(playing(), next);
    expect(gameReducer(ended, accept(1))).toBe(ended);
  });

  it('ignores a numeric shortcut for a rank that is not on the board', () => {
    const state = playing();
    expect(gameReducer(state, accept(8))).toBe(state);
  });

  it('keeps unsure or missed guesses pending until the host decides', () => {
    let state = gameReducer(playing(), { type: 'GUESS', text: 'Mondrakete' });
    expect(state.pending).toMatchObject({ text: 'Mondrakete', player: 0 });
    expect(state.turn).toBe(0);
    state = gameReducer(state, miss);
    expect(state).toMatchObject({ pending: null, turn: 1, round: { missStreak: 1 } });
  });

  it('flags a duplicate guess, then the host records a miss', () => {
    let state = run(playing(), accept(1)); // Anna reveals Apfel, Beat is next
    state = gameReducer(state, { type: 'GUESS', text: 'Apfel' });
    expect(state.pending).toMatchObject({ player: 1, match: { kind: 'duplicate' } });
    expect(state.lastEvent).toMatchObject({ type: 'duplicate', player: 1 });
    expect(state.turn).toBe(1);
    state = gameReducer(state, miss);
    expect(state).toMatchObject({ pending: null, turn: 2, round: { missStreak: 1 } });
    expect(state.scores).toEqual([40, 0, 0]);
  });

  it('treats accepting an already revealed rank as a duplicate without scoring', () => {
    const state = run(playing(), accept(1), accept(1));
    expect(state.lastEvent).toMatchObject({ type: 'duplicate', player: 1 });
    expect(state).toMatchObject({ turn: 1, scores: [40, 0, 0] });
  });

  it('applies a judge result only while a guess is pending', () => {
    const judge = { rank: 2, confidence: 0.9, reason: 'ok' };
    const base = playing();
    expect(gameReducer(base, { type: 'JUDGE_RESULT', judge })).toBe(base);
    const pending = run(base, { type: 'GUESS', text: 'Mondrakete' }, { type: 'JUDGE_RESULT', judge });
    expect(pending.pending?.judge).toEqual(judge);
  });

  it('restores the exact prior snapshot with undo for every undoable action', () => {
    const strip = ({ history: _h, ...rest }: GameState) => rest;
    const cases: [string, GameState, GameAction][] = [
      ['NEXT intro', start(), next],
      ['ACCEPT', playing(), accept(1)],
      ['GUESS auto-accept', playing(), { type: 'GUESS', text: 'Birne' }],
      ['MISS', playing(), miss],
      ['MISS ending round', run(playing(), miss, miss), miss],
      ['NEXT early end', run(playing(), accept(1)), next],
      ['ACCEPT clearing board', run(playing(), accept(1), accept(2), accept(3)), accept(4)],
      ['NEXT next round', run(playing(), next), next],
      ['NEXT game over', run(playing(), next, next, next, next, next, next), next],
    ];
    for (const [name, before, action] of cases) {
      const after = gameReducer(before, action);
      expect(after, name).not.toBe(before);
      expect(strip(gameReducer(after, { type: 'UNDO' })), name).toEqual(strip(before));
    }
  });

  it('removes a discarded guess from undo history', () => {
    const beforeGuess = run(playing(), accept(1));
    const discarded = run(beforeGuess, { type: 'GUESS', text: 'Mondrakete' }, { type: 'DISCARD' });
    expect(discarded.pending).toBeNull();
    expect(discarded.turn).toBe(1);
    expect(discarded.history).toHaveLength(beforeGuess.history.length);
    expect(gameReducer(discarded, { type: 'UNDO' }).round?.slots[0].revealed).toBeNull();
  });

  it('preserves earlier history when discarding a decision restored by undo', () => {
    const beforeGuess = run(playing(), accept(1));
    const decided = run(beforeGuess, { type: 'GUESS', text: 'Mondrakete' }, miss);
    const pendingAgain = gameReducer(decided, { type: 'UNDO' });
    expect(pendingAgain.pending).not.toBeNull();
    const discarded = gameReducer(pendingAgain, { type: 'DISCARD' });
    expect(discarded.history).toHaveLength(beforeGuess.history.length);
    expect(gameReducer(discarded, { type: 'UNDO' }).round?.slots[0].revealed).toBeNull();
  });

  it('caps history at 50 entries', () => {
    let state = playing();
    for (let i = 0; i < 60; i += 1) state = gameReducer({ ...state, round: { ...state.round!, missStreak: 0 } }, miss);
    expect(state.history.length).toBe(50);
  });

  it('starts a replacement game with an empty undo history', () => {
    const completedAction = playing();
    expect(completedAction.history.length).toBeGreaterThan(0);
    const replacement = gameReducer(completedAction, {
      type: 'START_GAME', gameId: 'g2', config, queue: [question('4'), question('5'), question('6')],
    });
    expect(replacement).toMatchObject({ gameId: 'g2', phase: 'roundIntro', history: [] });
    expect(gameReducer(replacement, { type: 'UNDO' })).toBe(replacement);
  });
});

describe('REPLACE_QUESTION', () => {
  const replacement: Question = { ...question('neu'), text: 'Ersatzfrage?' };

  it('takes back this round\'s points and restarts the round with the new question', () => {
    // Round 2 (×2): Beat starts. Beat hits Apfel (80), Carla misses.
    let state = run(playing(), { type: 'ACCEPT', rank: 1 }, { type: 'NEXT' }, { type: 'NEXT' }, { type: 'NEXT' });
    expect(state.round?.index).toBe(1);
    const before = [...state.scores];
    state = run(state, { type: 'ACCEPT', rank: 1 }, { type: 'MISS' });
    expect(state.scores[1]).toBe(before[1] + 80);
    state = gameReducer(state, { type: 'REPLACE_QUESTION', question: replacement });
    expect(state.phase).toBe('roundIntro');
    expect(state.scores).toEqual(before);
    expect(state.queue[1].id).toBe('neu');
    expect(state.round).toMatchObject({ index: 1, multiplier: 2, starter: 1, missStreak: 0, pot: 0, gains: [0, 0, 0] });
    expect(state.round?.question.text).toBe('Ersatzfrage?');
    expect(state.round?.slots.every((slot) => slot.revealed === null)).toBe(true);
    expect(state.turn).toBe(1);
  });

  it('is undoable and ignored outside roundIntro/playing', () => {
    const state = run(playing(), { type: 'ACCEPT', rank: 1 });
    const replaced = gameReducer(state, { type: 'REPLACE_QUESTION', question: replacement });
    const { history: _a, ...undone } = gameReducer(replaced, { type: 'UNDO' });
    const { history: _b, ...original } = state;
    expect(undone).toEqual(original);
    const ended = gameReducer(state, { type: 'NEXT' });
    expect(ended.phase).toBe('roundEnd');
    expect(gameReducer(ended, { type: 'REPLACE_QUESTION', question: replacement })).toBe(ended);
  });
});
