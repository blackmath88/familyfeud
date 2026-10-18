import { match } from './matcher';
import { roundLeaders, topScorers } from './boardView';
import type { GameAction, GameSnapshot, GameState, Question, RoundState } from './types';

export const initialGameState: GameState = {
  gameId: '',
  config: {
    title: 'FAMILIEN-QUIZ',
    players: [{ name: 'Spieler 1', avatar: 'fuchs' }],
    rounds: 3,
    multipliers: [1, 1, 3],
    packIds: ['beispiel'],
    allowRepeats: false,
    hostSeesAnswers: false,
    voice: { enabled: false, lang: 'de-DE', wakeWord: 'antwort' },
    llm: { enabled: false, autoAcceptAt: null },
  },
  phase: 'setup',
  queue: [],
  round: null,
  scores: [0],
  turn: 0,
  pending: null,
  lastEvent: null,
  history: [],
};

export function gameReducer(state: GameState, action: GameAction): GameState {
  if (action.type === 'UNDO') return undo(state);
  const next = reduceAction(state, action);
  if (next === state) return state;
  if (action.type === 'START_GAME') return next;
  if (action.type === 'JUDGE_RESULT') return next;
  if (action.type === 'DISCARD') {
    const beforeGuess = state.history.at(-1);
    if (beforeGuess && sameGamePosition(beforeGuess, snapshot(next))) {
      return { ...next, lastEvent: beforeGuess.lastEvent, history: state.history.slice(0, -1) };
    }
    return { ...next, history: state.history };
  }
  return { ...next, history: [...state.history, snapshot(state)].slice(-50) };
}

function reduceAction(state: GameState, action: Exclude<GameAction, { type: 'UNDO' }>): GameState {
  switch (action.type) {
    case 'START_GAME': {
      if (!action.queue.length || !action.config.players.length) return state;
      const config = normalizeConfig(action.config, action.queue.length);
      return {
        ...initialGameState,
        gameId: action.gameId,
        config,
        queue: action.queue.slice(0, config.rounds),
        phase: 'roundIntro',
        round: createRound(action.queue[0], 0, multiplierFor(config, 0), 0, config.players.length),
        scores: Array<number>(config.players.length).fill(0),
        turn: 0,
      };
    }
    case 'NEXT':
      return advance(state);
    case 'GUESS':
      return guess(state, action.text);
    case 'JUDGE_RESULT':
      return state.pending ? { ...state, pending: { ...state.pending, judge: action.judge } } : state;
    case 'ACCEPT':
      return accept(state, action.rank);
    case 'MISS':
      return miss(state);
    case 'DISCARD':
      return state.pending ? { ...state, pending: null } : state;
    case 'REPLACE_QUESTION':
      return replaceQuestion(state, action.question);
  }
}

// Swap the current round's question: points scored this round are taken back, the round restarts from its intro.
function replaceQuestion(state: GameState, question: Question): GameState {
  const round = state.round;
  if (!round || !['roundIntro', 'playing'].includes(state.phase) || !question.answers.length) return state;
  const queue = [...state.queue];
  queue[round.index] = question;
  return {
    ...state,
    phase: 'roundIntro',
    queue,
    scores: state.scores.map((score, player) => score - (round.gains[player] ?? 0)),
    round: createRound(question, round.index, round.multiplier, round.starter, state.config.players.length),
    turn: round.starter,
    pending: null,
  };
}

function advance(state: GameState): GameState {
  const round = state.round;
  if (!round) return state;
  if (state.phase === 'roundIntro') return { ...state, phase: 'playing' };
  if (state.phase === 'playing') return finishRound(state);
  if (state.phase !== 'roundEnd') return state;
  const nextIndex = round.index + 1;
  if (nextIndex >= state.config.rounds || nextIndex >= state.queue.length) {
    return { ...state, phase: 'gameOver', lastEvent: { seq: nextSeq(state), type: 'gameOver', winners: topScorers(state.scores) } };
  }
  const starter = nextIndex % state.config.players.length;
  return {
    ...state,
    phase: 'roundIntro',
    round: createRound(state.queue[nextIndex], nextIndex, multiplierFor(state.config, nextIndex), starter, state.config.players.length),
    turn: starter,
    pending: null,
  };
}

function guess(state: GameState, text: string): GameState {
  if (!state.round || state.phase !== 'playing' || !text.trim()) return state;
  const result = match(text, state.round.slots.map((slot) => ({
    rank: slot.rank, label: slot.label, aliases: slot.aliases, revealed: slot.revealed !== null,
  })), state.config.voice.wakeWord);
  if (result.kind === 'sure' && result.rank !== null) return accept(state, result.rank);
  return {
    ...state,
    pending: { text, player: state.turn, match: result },
    lastEvent: result.kind === 'duplicate' ? { seq: nextSeq(state), type: 'duplicate', player: state.turn } : state.lastEvent,
  };
}

function accept(state: GameState, rank: number): GameState {
  const round = state.round;
  if (!round || state.phase !== 'playing') return state;
  const index = round.slots.findIndex((slot) => slot.rank === rank);
  if (index < 0) return state;
  const player = state.turn;
  if (round.slots[index].revealed !== null) {
    return {
      ...state,
      pending: state.pending ? { ...state.pending, match: { ...state.pending.match, kind: 'duplicate', rank } } : state.pending,
      lastEvent: { seq: nextSeq(state), type: 'duplicate', player },
    };
  }
  const raw = round.slots[index].points;
  const points = raw * round.multiplier;
  const slots = round.slots.map((slot, slotIndex) => slotIndex === index ? { ...slot, revealed: 'hit' as const, revealedBy: player } : slot);
  const gains = round.gains.map((gain, i) => i === player ? gain + points : gain);
  const scores = state.scores.map((score, i) => i === player ? score + points : score);
  const next: GameState = {
    ...state,
    pending: null,
    scores,
    turn: (player + 1) % state.config.players.length,
    round: { ...round, slots, pot: round.pot + raw, gains, missStreak: 0 },
    lastEvent: { seq: nextSeq(state), type: 'reveal', rank, player, points },
  };
  return slots.every((slot) => slot.revealed !== null) ? finishRound(next) : next;
}

function miss(state: GameState): GameState {
  const round = state.round;
  if (!round || state.phase !== 'playing') return state;
  const streak = round.missStreak + 1;
  const next: GameState = {
    ...state,
    pending: null,
    turn: (state.turn + 1) % state.config.players.length,
    round: { ...round, missStreak: streak },
    lastEvent: { seq: nextSeq(state), type: 'miss', player: state.turn, streak },
  };
  return streak >= state.config.players.length ? finishRound(next) : next;
}

function finishRound(state: GameState): GameState {
  const round = state.round!;
  const slots = round.slots.map((slot) => slot.revealed === null ? { ...slot, revealed: 'end' as const } : slot);
  return {
    ...state,
    phase: 'roundEnd',
    pending: null,
    round: { ...round, slots },
    lastEvent: { seq: nextSeq(state), type: 'roundEnd', leaders: roundLeaders(round.gains) },
  };
}

function createRound(question: Question, index: number, multiplier: number, starter: number, players: number): RoundState {
  return {
    index,
    question,
    multiplier,
    slots: question.answers.map((answer) => ({ ...answer, revealed: null })),
    starter,
    missStreak: 0,
    pot: 0,
    gains: Array<number>(players).fill(0),
  };
}

function normalizeConfig(config: GameState['config'], queueLength: number): GameState['config'] {
  const rounds = Math.max(1, Math.min(config.rounds, queueLength));
  const multipliers = Array.from({ length: rounds }, (_, index) => {
    if (index === rounds - 1) return 3;
    return config.multipliers[index] ?? config.multipliers.at(-1) ?? 1;
  });
  return { ...config, rounds, multipliers };
}

function multiplierFor(config: GameState['config'], index: number): number {
  return index === config.rounds - 1 ? 3 : config.multipliers[index] ?? config.multipliers.at(-1) ?? 1;
}

function nextSeq(state: GameState): number {
  return (state.lastEvent?.seq ?? 0) + 1;
}

function snapshot(state: GameState): GameSnapshot {
  const { history: _history, ...rest } = state;
  return structuredClone(rest);
}

function undo(state: GameState): GameState {
  const previous = state.history.at(-1);
  if (!previous) return state;
  let history = state.history.slice(0, -1);
  if (previous.pending && history.at(-1) && sameGamePosition(previous, history.at(-1)!)) {
    history = history.slice(0, -1);
  }
  return { ...structuredClone(previous), history };
}

function sameGamePosition(left: GameSnapshot, right: GameSnapshot): boolean {
  const { pending: _leftPending, lastEvent: _leftEvent, ...leftPosition } = left;
  const { pending: _rightPending, lastEvent: _rightEvent, ...rightPosition } = right;
  return JSON.stringify(leftPosition) === JSON.stringify(rightPosition);
}
