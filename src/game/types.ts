// Familien-Quiz — shared type contract.
// All lanes build against this file. Change it only in its own commit and log the reason in docs/DECISIONS.md.

// ───────────────────────── Content ─────────────────────────

export type PackSource = 'manual' | 'protoqa' | 'survey';

export interface Pack {
  id: string; // slug
  name: string;
  source: PackSource;
  questionCount?: number; // approved questions, returned by GET /api/packs
}

export interface Answer {
  rank: number; // 1..8, contiguous
  label: string; // as typed, e.g. "Zähne putzen"; board renders UPPERCASE; ≤ 18 chars
  points: number; // people who gave this answer
  aliases: string[]; // lowercase variants/synonyms
}

export interface Question {
  id: string;
  packId: string;
  text: string;
  surveySize: number; // default 100
  difficulty: 1 | 2 | 3;
  status: 'draft' | 'approved';
  answers: Answer[]; // 4..8, sorted by rank
  source?: PackSource; // of the question's pack; filled by GET /api/questions (board shows "UMFRAGE USA" for protoqa)
}

export type QuestionInput = Omit<Question, 'id'> & { id?: string };

export interface PackFile {
  pack: Pack;
  questions: QuestionInput[];
}

// ───────────────────────── Config ─────────────────────────

export interface PlayerConfig {
  name: string; // e.g. "Anna"
  avatar: string; // animal id from src/client/avatars (e.g. "fuchs")
}

export interface GameConfig {
  title: string; // default "FAMILIEN-QUIZ"
  players: PlayerConfig[]; // 1..10, everyone plays for themselves; array index = player id
  rounds: number; // 3..10
  multipliers: number[]; // per round; missing entries → last value; last round forced ×3
  packIds: string[];
  allowRepeats: boolean;
  hostSeesAnswers: boolean; // Spielleiter-Modus
  voice: {
    enabled: boolean;
    lang: 'de-DE' | 'de-CH';
    wakeWord: string; // default "antwort"
  };
  llm: {
    enabled: boolean; // use /api/judge for unsure/miss
    autoAcceptAt: number | null; // e.g. 0.9; null = always ask host (default)
  };
}

// ───────────────────────── Matching ─────────────────────────

export type MatchKind = 'sure' | 'unsure' | 'miss' | 'duplicate';
export type MatchVia = 'exact' | 'contains' | 'phonetic' | 'fuzzy' | null;

export interface MatchResult {
  kind: MatchKind;
  rank: number | null; // best candidate (null for clear miss)
  score: number; // 0..1
  via: MatchVia;
  normalizedGuess: string;
}

export interface AnswerRef {
  rank: number;
  label: string;
  aliases: string[];
  revealed: boolean;
}

export interface JudgeRequest {
  question: string;
  answers: { rank: number; label: string; aliases: string[] }[];
  guess: string;
}

export interface JudgeResponse {
  rank: number | null;
  confidence: number; // 0..1
  reason: string; // short German explanation, or "judge_unavailable"
}

// ───────────────────────── Game state ─────────────────────────
// Free-for-all "lap rule": players guess in turn, one guess each. A hit scores points × multiplier for the
// guesser immediately. A miss passes to the next player. The round ends when every slot is revealed, or when
// missStreak reaches the number of players (a full lap without a hit). The starting player rotates per round.

export type Phase = 'setup' | 'roundIntro' | 'playing' | 'roundEnd' | 'gameOver';

export type SlotReveal = null | 'hit' | 'end'; // 'end' = shown after the round, no points

export interface Slot extends Answer {
  revealed: SlotReveal;
  revealedBy?: number; // player index
}

export interface RoundState {
  index: number; // 0-based
  question: Question;
  multiplier: number;
  slots: Slot[];
  starter: number; // player index who guessed first this round (= index % players)
  missStreak: number; // consecutive misses since the last hit; round ends at players.length
  pot: number; // sum of raw points revealed as 'hit' (before multiplier)
  gains: number[]; // points (× multiplier) each player scored this round, index = player
}

export interface PendingGuess {
  text: string; // raw transcript or typed text
  player: number;
  match: MatchResult;
  judge?: JudgeResponse; // filled by JUDGE_RESULT
}

export type BoardEvent =
  | { seq: number; type: 'reveal'; rank: number; player: number; points: number } // points incl. multiplier
  | { seq: number; type: 'miss'; player: number; streak: number }
  | { seq: number; type: 'duplicate'; player: number }
  | { seq: number; type: 'roundEnd'; leaders: number[] } // players with the highest gain this round ([] if nobody scored)
  | { seq: number; type: 'gameOver'; winners: number[] }; // highest total score, several on a tie

export interface GameSnapshot {
  gameId: string;
  config: GameConfig;
  phase: Phase;
  queue: Question[]; // questions for all rounds, index = round index
  round: RoundState | null;
  scores: number[]; // total per player, index = player
  turn: number; // player index whose guess is next (playing phase)
  pending: PendingGuess | null;
  lastEvent: BoardEvent | null;
}

export interface GameState extends GameSnapshot {
  history: GameSnapshot[]; // undo stack, max 50
}

// ───────────────────────── Actions ─────────────────────────
// The reducer is pure: matching happens inside GUESS (matcher is pure too); the async judge call happens
// outside and its result comes back as JUDGE_RESULT.

export type GameAction =
  | { type: 'START_GAME'; gameId: string; config: GameConfig; queue: Question[] }
  | { type: 'NEXT' } // roundIntro→playing, playing→roundEnd (host ends round early), roundEnd→roundIntro|gameOver
  | { type: 'GUESS'; text: string } // player = state.turn; sure non-duplicate hit auto-accepts
  | { type: 'JUDGE_RESULT'; judge: JudgeResponse }
  | { type: 'ACCEPT'; rank: number } // confirm pending as hit on rank (J, or manual 1–8 without pending)
  | { type: 'MISS' } // confirm miss/duplicate, or player passes (X); next player's turn
  | { type: 'DISCARD' } // drop pending, same player tries again (R / Esc)
  | { type: 'REPLACE_QUESTION'; question: Question } // "Frage überspringen": roundIntro/playing only; undoes this round's
  //   points and restarts the round (same index, multiplier and starter) with the replacement from POST /api/games/:id/skip
  | { type: 'UNDO' };

// ───────────────────────── Board view (sent to /board) ─────────────────────────
// Derived by toBoardView(state, ui). Hidden slots carry NO label and NO points.

export interface BoardSlot {
  rank: number;
  state: 'hidden' | 'hit' | 'end';
  label?: string; // UPPERCASE, only when not hidden
  points?: number; // only when not hidden
  by?: number; // player index who found it ('hit' only)
}

export interface BoardPlayer {
  name: string;
  avatar: string;
  score: number; // game total
  roundGain: number; // scored this round (× multiplier)
  rank: number; // 1-based standing by score, ties share a rank
}

export interface BoardView {
  title: string;
  phase: Phase;
  roundNumber: number; // 1-based, 0 before the first round
  roundsTotal: number;
  multiplier: number;
  question: string | null; // UPPERCASE
  surveySize: number;
  surveySource: PackSource | null; // current question's pack source; 'protoqa' → "UMFRAGE USA" label
  slots: BoardSlot[];
  pot: number;
  players: BoardPlayer[];
  currentPlayer: number | null; // index whose turn it is (playing only)
  missStreak: number;
  lapLength: number; // = players.length; round ends when missStreak reaches it
  winners: number[]; // roundEnd: round leaders; gameOver: game winners; otherwise []
  lastEvent: BoardEvent | null;
  mic: 'off' | 'listening' | 'capturing'; // from the voice hook, not game state
  transcript: string | null; // live text of the current guess
}

// ───────────────────────── Sync messages ─────────────────────────

export type SyncMessage =
  | { type: 'hello' } // board → host: please send a snapshot
  | { type: 'board'; view: BoardView }; // host → board(s)
