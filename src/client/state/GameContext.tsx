import { createContext, useContext, useEffect, useMemo, useReducer, type Dispatch, type ReactNode } from 'react';
import { gameReducer, initialGameState } from '../../game/reducer';
import type { GameAction, GameState } from '../../game/types';
import { parseGameState, serializeGameState } from './storage';

// v2: free-for-all format. Older team-based saves live under the old key and are ignored.
const STORAGE_KEY = 'fq:active-game-v2';
export const ACTIVE_GAME_ID_KEY = 'fq:active-game-id';

interface GameContextValue {
  state: GameState;
  dispatch: Dispatch<GameAction>;
}

const GameContext = createContext<GameContextValue | null>(null);

function restore(): GameState {
  try {
    localStorage.removeItem('fq:active-game'); // legacy team-format save
    const parsed = parseGameState(localStorage.getItem(STORAGE_KEY));
    return parsed?.gameId && Array.isArray(parsed.config?.players) ? parsed : initialGameState;
  } catch {
    return initialGameState;
  }
}

export function GameProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(gameReducer, undefined, restore);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, serializeGameState(state));
      if (state.gameId) localStorage.setItem(ACTIVE_GAME_ID_KEY, state.gameId);
      else localStorage.removeItem(ACTIVE_GAME_ID_KEY);
    } catch { /* private mode can reject writes */ }
  }, [state]);
  const value = useMemo(() => ({ state, dispatch }), [state]);
  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame(): GameContextValue {
  const value = useContext(GameContext);
  if (!value) throw new Error('useGame must be used inside GameProvider');
  return value;
}
