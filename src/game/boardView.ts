import type { BoardView, GameState } from './types';

export interface BoardUiState {
  mic?: BoardView['mic'];
  transcript?: string | null;
}

/** Players with the highest round gain, or [] when nobody scored. */
export function roundLeaders(gains: number[]): number[] {
  const best = Math.max(0, ...gains);
  return best > 0 ? gains.flatMap((gain, index) => gain === best ? [index] : []) : [];
}

/** Players with the highest total score. */
export function topScorers(scores: number[]): number[] {
  const best = Math.max(...scores);
  return scores.flatMap((score, index) => score === best ? [index] : []);
}

export function toBoardView(state: GameState, ui: BoardUiState = {}): BoardView {
  const round = state.round;
  const players = state.config.players.map((player, index) => {
    const score = state.scores[index] ?? 0;
    return {
      name: player.name,
      avatar: player.avatar,
      score,
      roundGain: round?.gains[index] ?? 0,
      rank: 1 + state.scores.filter((other) => other > score).length,
    };
  });
  const winners = state.phase === 'gameOver' ? topScorers(state.scores)
    : state.phase === 'roundEnd' && round ? roundLeaders(round.gains)
    : [];
  return {
    title: state.config.title,
    phase: state.phase,
    roundNumber: round ? round.index + 1 : 0,
    roundsTotal: state.config.rounds,
    multiplier: round?.multiplier ?? 1,
    question: round?.question.text.toLocaleUpperCase('de-CH') ?? null,
    surveySize: round?.question.surveySize ?? 0,
    surveySource: round?.question.source ?? null,
    slots: round?.slots.map((slot) => slot.revealed === null
      ? { rank: slot.rank, state: 'hidden' as const }
      : {
        rank: slot.rank, state: slot.revealed, label: slot.label.toLocaleUpperCase('de-CH'), points: slot.points,
        ...(slot.revealed === 'hit' && slot.revealedBy !== undefined ? { by: slot.revealedBy } : {}),
      }) ?? [],
    pot: round?.pot ?? 0,
    players,
    currentPlayer: state.phase === 'playing' ? state.turn : null,
    missStreak: round?.missStreak ?? 0,
    lapLength: state.config.players.length,
    winners,
    lastEvent: state.lastEvent,
    mic: ui.mic ?? 'off',
    transcript: ui.transcript ?? null,
  };
}
