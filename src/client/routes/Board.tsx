import { useEffect, useRef, useState } from 'react';
import { BoardStage, type BulbMode, type ScorePop } from '../board/BoardStage';
import { demoFixtures } from '../board/demoFixtures';
import { playSfx, unlockAudio } from '../audio/sfx';
import { ACTIVE_GAME_ID_KEY } from '../state/GameContext';
import { useBoardSync } from '../sync/useBoardSync';
import type { BoardView, Phase } from '../../game/types';

function restingMode(phase: Phase): BulbMode {
  return phase === 'gameOver' ? 'gameOver' : phase === 'roundEnd' ? 'roundEnd' : 'idle';
}

export function Board() {
  const params = new URLSearchParams(location.search);
  const demo = params.get('demo') === '1';
  const animateFirstIntro = useRef(params.get('intro') === '1');
  const [storedGameId, setStoredGameId] = useState(() => localStorage.getItem(ACTIVE_GAME_ID_KEY) ?? '');
  const gameId = params.get('game') || storedGameId;
  const synced = useBoardSync(demo ? '' : gameId);
  const [demoIndex, setDemoIndex] = useState(0);
  const [mode, setMode] = useState<BulbMode>('idle');
  const [revealRank, setRevealRank] = useState<number | null>(null);
  const [showDuplicate, setShowDuplicate] = useState(false);
  const [pop, setPop] = useState<ScorePop | null>(null);
  const [animateIntro, setAnimateIntro] = useState(false);
  const [animateRoundEnd, setAnimateRoundEnd] = useState(false);
  const [audioReady, setAudioReady] = useState(false);
  const lastSeq = useRef<number | null>(null);
  const lastPhase = useRef<string | null>(null);
  const previousView = useRef<BoardView | null>(null);
  const timers = useRef<number[]>([]);
  const clearTimers = () => { timers.current.forEach((timer) => clearTimeout(timer)); timers.current = []; };
  const view = demo ? demoFixtures[demoIndex].view : synced;

  useEffect(() => {
    const followNewGame = (event: StorageEvent) => {
      if (event.key === ACTIVE_GAME_ID_KEY) {
        if (event.newValue && event.newValue !== storedGameId) animateFirstIntro.current = true;
        setStoredGameId(event.newValue ?? '');
      }
    };
    window.addEventListener('storage', followNewGame);
    return () => window.removeEventListener('storage', followNewGame);
  }, [storedGameId]);

  useEffect(() => {
    if (!demo) return;
    const move = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') setDemoIndex((index) => (index + 1) % demoFixtures.length);
      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') setDemoIndex((index) => (index - 1 + demoFixtures.length) % demoFixtures.length);
    };
    window.addEventListener('keydown', move);
    return () => window.removeEventListener('keydown', move);
  }, [demo]);

  useEffect(() => {
    clearTimers();
    lastSeq.current = null;
    lastPhase.current = null;
    setMode('idle');
    setRevealRank(null);
    setShowDuplicate(false);
    setPop(null);
    setAnimateIntro(false);
    setAnimateRoundEnd(false);
    previousView.current = null;
  }, [gameId]);

  useEffect(() => {
    if (!view) return;
    const priorView = previousView.current;
    previousView.current = view;
    const firstSnapshot = lastPhase.current === null;
    if (view.phase === 'roundIntro' && ((!firstSnapshot && lastPhase.current !== 'roundIntro') || (firstSnapshot && animateFirstIntro.current))) {
      setAnimateIntro(true);
      playSfx('intro');
    } else if (view.phase !== 'roundIntro' || firstSnapshot) {
      setAnimateIntro(false);
    }
    if (firstSnapshot) {
      animateFirstIntro.current = false;
      if (params.get('intro') === '1') {
        params.delete('intro');
        history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}`);
      }
    }
    if (!firstSnapshot && view.phase === 'roundEnd' && lastPhase.current !== 'roundEnd') setAnimateRoundEnd(true);
    else if (view.phase !== 'roundEnd' || firstSnapshot) setAnimateRoundEnd(false);
    const phaseChanged = lastPhase.current !== view.phase;
    lastPhase.current = view.phase;
    const event = view.lastEvent;
    if (!event || (!demo && firstSnapshot) || (!demo && event.seq <= (lastSeq.current ?? -1))) {
      // No fresh event. Keep running transient effects on re-sent snapshots; settle them on a phase change.
      if (firstSnapshot || phaseChanged || !event) {
        clearTimers();
        setMode(restingMode(view.phase));
        setRevealRank(null);
        setShowDuplicate(false);
        setPop(null);
      }
      lastSeq.current = event?.seq ?? null;
      return;
    }
    lastSeq.current = event.seq;
    clearTimers();
    const later = (ms: number, run: () => void) => { timers.current.push(window.setTimeout(run, ms)); };
    const showPop = (player: number, points: number) => {
      setPop({ player, points, key: event.seq });
      later(1700, () => setPop(null));
    };
    const reveal = (rank: number) => {
      setRevealRank(rank);
      setMode('reveal');
      playSfx('ding');
      playSfx('count');
    };
    setShowDuplicate(false);
    setPop(null);
    if (event.type === 'reveal') {
      reveal(event.rank);
      showPop(event.player, event.points);
      later(800, () => { setRevealRank(null); setMode('idle'); });
    } else if (event.type === 'miss') {
      setRevealRank(null);
      setMode('miss');
      playSfx('miss');
      later(950, () => setMode('idle'));
    } else if (event.type === 'duplicate') {
      setRevealRank(null);
      setMode('idle');
      setShowDuplicate(true);
      playSfx('duplicate');
      later(1500, () => setShowDuplicate(false));
    } else if (event.type === 'roundEnd') {
      // A clearing hit ends the round in the same snapshot: play that reveal first, then celebrate.
      const finalSlot = view.slots.find((slot) =>
        slot.state === 'hit' && priorView?.slots.find((priorSlot) => priorSlot.rank === slot.rank)?.state === 'hidden',
      );
      const celebrate = () => { setRevealRank(null); setMode('roundEnd'); playSfx('tada'); playSfx('crowd'); };
      // A full lap of misses also ends the round in one snapshot: buzz the last miss first.
      const lapMiss = !finalSlot && priorView?.phase === 'playing' && view.missStreak > priorView.missStreak;
      if (finalSlot) {
        reveal(finalSlot.rank);
        if (finalSlot.by !== undefined && finalSlot.points !== undefined) showPop(finalSlot.by, finalSlot.points * view.multiplier);
        later(800, celebrate);
      } else if (lapMiss) {
        setRevealRank(null);
        setMode('miss');
        playSfx('miss');
        later(950, celebrate);
      } else celebrate();
    } else if (event.type === 'gameOver') {
      setRevealRank(null);
      setMode('gameOver');
      playSfx('swell');
    }
  }, [demo, demoIndex, view]);

  useEffect(() => clearTimers, []);

  async function enableAudio() {
    await unlockAudio();
    setAudioReady(true);
    playSfx('intro');
  }

  if (!view) return <main className="board-wait"><div className="wait-logo">FAMILIEN<br />QUIZ</div><p>Warte auf den Spielleiter …</p><small>Öffne dieses Brett über «Brett öffnen» im Host-Fenster.</small></main>;
  return <>
    <BoardStage view={view} mode={mode} revealRank={revealRank} demo={demo} showDuplicate={showDuplicate} pop={pop} animateIntro={animateIntro} animateRoundEnd={animateRoundEnd} />
    {demo && <aside className="demo-controls"><button aria-label="Vorheriger Demo-Zustand" onClick={() => setDemoIndex((demoIndex - 1 + demoFixtures.length) % demoFixtures.length)}>←</button><span><b>DEMO {demoIndex + 1}/{demoFixtures.length}</b>{demoFixtures[demoIndex].label}</span><button aria-label="Nächster Demo-Zustand" onClick={() => setDemoIndex((demoIndex + 1) % demoFixtures.length)}>→</button>{!audioReady && <button className="audio-unlock" onClick={enableAudio}>Ton aktivieren</button>}</aside>}
    {!demo && !audioReady && <button className="board-audio-unlock" onClick={enableAudio}>Ton aktivieren</button>}
  </>;
}
