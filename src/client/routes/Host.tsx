import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { toBoardView } from '../../game/boardView';
import type { GameSnapshot } from '../../game/types';
import { createGame, getQuestions, persistGame, skipQuestion } from '../api';
import { Avatar } from '../avatars';
import { useGame } from '../state/GameContext';
import { useHostSync } from '../sync/useHostSync';
import '../setup-host.css';

const phaseNames = {
  setup: 'Setup', roundIntro: 'Rundenstart', playing: 'Spiel', roundEnd: 'Rundenende', gameOver: 'Finale',
};

export function Host() {
  const { state, dispatch } = useGame();
  const [guess, setGuess] = useState('');
  const [muted, setMuted] = useState(() => localStorage.getItem('fq:muted') === '1');
  const [notice, setNotice] = useState('');
  const [resetting, setResetting] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const resettingRef = useRef(false);
  const persistedRef = useRef('');
  const persistQueueRef = useRef<Promise<void>>(Promise.resolve());
  const view = useMemo(() => toBoardView(state), [state]);
  useHostSync(state.gameId, view);

  useEffect(() => {
    if (!state.gameId || !['roundEnd', 'gameOver'].includes(state.phase)) {
      persistedRef.current = '';
      return;
    }
    const signature = `${state.phase}:${state.round?.index}:${state.lastEvent?.seq}`;
    if (persistedRef.current === signature) return;
    persistedRef.current = signature;
    const { history: _history, ...snapshot } = state;
    const write = persistQueueRef.current.catch(() => undefined).then(() => persistGame(state.gameId, snapshot));
    persistQueueRef.current = write;
    write.catch(() => setNotice('Lokaler Spielstand ist sicher; D1-Sicherung fehlgeschlagen.'));
  }, [state]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
      if (typing && !['Escape'].includes(event.key)) return;
      const key = event.key.toLowerCase();
      const playing = state.phase === 'playing';
      if (playing && /^[1-8]$/.test(event.key)) dispatch({ type: 'ACCEPT', rank: Number(event.key) });
      else if (playing && key === 'x') dispatch({ type: 'MISS' });
      else if (playing && key === 'j' && state.pending?.match.rank) dispatch({ type: 'ACCEPT', rank: state.pending.match.rank });
      else if (playing && (key === 'r' || event.key === 'Escape')) dispatch({ type: 'DISCARD' });
      else if (key === 'n') {
        if (playing) { if (state.pending?.match.kind === 'unsure') dispatch({ type: 'MISS' }); } // «Meinst du …?» nein = wrong answer
        else dispatch({ type: 'NEXT' }); // never NEXT while playing: too easy to hit by accident
      }
      else if (key === 'z') dispatch({ type: 'UNDO' });
      else if (key === 'm') toggleMuted();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [dispatch, state.pending, state.phase]);

  if (!state.gameId || !state.round) return <Navigate replace to="/setup" />;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!guess.trim()) return;
    event.currentTarget.querySelector('input')?.blur();
    dispatch({ type: 'GUESS', text: guess });
    setGuess('');
  }

  function openBoard() {
    window.open('/board?intro=1', 'familien-quiz-board', 'popup,width=1280,height=720');
  }

  function toggleMuted() {
    setMuted((value) => {
      const next = !value;
      localStorage.setItem('fq:muted', next ? '1' : '0');
      return next;
    });
  }

  async function reset() {
    if (resettingRef.current) return;
    resettingRef.current = true;
    setResetting(true);
    setNotice('Neue Fragen werden vorbereitet …');
    try {
      const questions = await getQuestions(state.config.packIds, state.config.rounds, !state.config.allowRepeats);
      if (questions.length < state.config.rounds) throw new Error(`Nur ${questions.length} neue Fragen verfügbar.`);
      const game = await createGame(state.config, questions.map((question) => question.id));
      dispatch({ type: 'START_GAME', gameId: game.id, config: state.config, queue: questions });
      setNotice('');
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : 'Neues Spiel konnte nicht vorbereitet werden.');
    } finally {
      resettingRef.current = false;
      setResetting(false);
    }
  }

  const players = state.config.players;
  const round = state.round;
  const playing = state.phase === 'playing';
  const canAdvance = ['roundIntro', 'roundEnd', 'gameOver'].includes(state.phase);
  const current = playing ? players[state.turn] : null;
  const lap = players.length;

  async function skip() {
    if (!round || !window.confirm('Frage überspringen? Sie kommt nicht mehr vor, bis sie wieder freigegeben wird. Punkte dieser Runde verfallen.')) return;
    setSkipping(true);
    try {
      dispatch({ type: 'REPLACE_QUESTION', question: await skipQuestion(state.gameId, round.index) });
      setNotice('');
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : 'Frage konnte nicht ersetzt werden.');
    } finally {
      setSkipping(false);
    }
  }

  function endRound() {
    if (window.confirm('Runde jetzt beenden? Die übrigen Antworten werden aufgedeckt.')) dispatch({ type: 'NEXT' });
  }

  return (
    <main className="host-page">
      <header className="host-header">
        <div><span className="eyebrow">{phaseNames[state.phase]}</span><h1>{state.config.title}</h1><p>Runde {view.roundNumber}/{view.roundsTotal} · ×{view.multiplier}</p></div>
        <div className="header-actions"><button onClick={toggleMuted} aria-pressed={muted}>{muted ? '🔇 Stumm' : '🔊 Ton'}</button><button onClick={openBoard}>Brett öffnen</button><button onClick={() => dispatch({ type: 'UNDO' })} disabled={!state.history.length}>↶ Rückgängig</button></div>
      </header>
      {notice && <p className="notice host-notice">{notice}</p>}
      <div className="host-grid">
        <section className="host-panel mini-board"><div className="panel-title"><span>Frage {view.roundNumber}</span><strong>{view.pot} Pkt.</strong></div><h2>{round.question.text}</h2>
          <button className="skip-question" onClick={skip} disabled={skipping || !['roundIntro', 'playing'].includes(state.phase)}>{skipping ? 'Neue Frage wird geladen …' : 'Frage überspringen'}</button>
          <ol>{round.slots.map((slot) => <li key={slot.rank} className={slot.revealed ? 'shown' : ''}><span>{slot.rank}.</span><b>{slot.revealed || state.config.hostSeesAnswers ? slot.label : '••••••••'}</b><em>{slot.revealed || state.config.hostSeesAnswers ? slot.points : '--'}</em>{slot.revealed === 'hit' && slot.revealedBy !== undefined && players[slot.revealedBy] && <i className="by" title={players[slot.revealedBy].name}><Avatar id={players[slot.revealedBy].avatar} size={18} /></i>}</li>)}</ol>
        </section>
        <section className="host-panel answer-panel">
          <div className={`turn-card ${playing ? 'live' : ''}`}>
            {current ? <><Avatar id={current.avatar} size={64} className="turn-avatar" /><div><span className="eyebrow">AM ZUG</span><strong>{current.name} ist dran</strong></div></>
              : <div><span className="eyebrow">{phaseNames[state.phase].toUpperCase()}</span><strong>{state.phase === 'roundIntro' ? 'Bereit für die Runde?' : state.phase === 'roundEnd' ? 'Runde vorbei!' : 'Das war das Familien-Quiz!'}</strong>{view.winners.length > 0 && <span className="winners">{view.winners.map((index) => players[index]?.name).join(' & ')}{state.phase === 'gameOver' ? ' gewinnt!' : ' führt die Runde an.'}</span>}</div>}
          </div>
          <div className="streak" aria-label="Fehlversuche in Folge"><span>Fehlversuche in Folge: <b>{round.missStreak} / {lap}</b></span><div className="pips">{Array.from({ length: lap }, (_, index) => <i key={index} className={index < round.missStreak ? 'on' : ''} />)}</div></div>
          <form onSubmit={submit}><input autoFocus value={guess} onChange={(event) => setGuess(event.target.value)} placeholder="Antwort tippen …" aria-label="Antwort" disabled={!playing || !!state.pending} /><button className="primary" disabled={!playing || !!state.pending || !guess.trim()}>Prüfen ↵</button></form>
          {state.pending && <Decision state={state} onAccept={() => state.pending?.match.rank && dispatch({ type: 'ACCEPT', rank: state.pending.match.rank })} onMiss={() => dispatch({ type: 'MISS' })} onDiscard={() => dispatch({ type: 'DISCARD' })} />}
          <div className="quick-actions"><button disabled={!playing} onClick={() => dispatch({ type: 'MISS' })}>Passen X</button><button disabled={!playing} onClick={endRound}>Runde beenden</button><button disabled={!canAdvance} onClick={() => dispatch({ type: 'NEXT' })}>Weiter N</button></div>
        </section>
        <section className="host-panel teams-panel">
          <h3 className="panel-heading">Punktestand</h3>
          <ol className="scoreboard">
            {players.map((player, index) => <li key={`${player.name}-${index}`} className={playing && state.turn === index ? 'current' : ''}><Avatar id={player.avatar} size={36} /><span className="name">{player.name}</span>{(round.gains[index] ?? 0) > 0 && <em className="gain">+{round.gains[index]}</em>}<b>{state.scores[index]}</b></li>)}
          </ol>
          {state.phase === 'gameOver' && <button className="primary reset-button" onClick={reset} disabled={resetting}>{resetting ? 'Neue Fragen werden vorbereitet …' : 'Neues Spiel (gleiche Spieler)'}</button>}
          <Link className="text-link" to="/setup">Zur Einrichtung</Link>
        </section>
      </div>
      <details className="cheatsheet"><summary>Tastatur</summary><div><kbd>Enter</kbd> Antwort prüfen · <kbd>1–8</kbd> Antwort aufdecken · <kbd>X</kbd> Fehlversuch / Passen · <kbd>J</kbd>/<kbd>N</kbd> «Meinst du …?» ja / nein (= Fehlversuch) · <kbd>R</kbd>/<kbd>Esc</kbd> nochmal · <kbd>Z</kbd> zurück · <kbd>N</kbd> weiter (nur vor/nach der Runde) · <kbd>M</kbd> Ton</div></details>
    </main>
  );
}

function Decision({ state, onAccept, onMiss, onDiscard }: { state: ReturnType<typeof useGame>['state']; onAccept: () => void; onMiss: () => void; onDiscard: () => void }) {
  const pending = state.pending!;
  const label = pending.match.rank ? state.round?.slots.find((slot) => slot.rank === pending.match.rank)?.label : null;
  if (pending.match.kind === 'duplicate') return <div className="decision duplicate"><span>Schon genannt</span><strong>{label}</strong><div><button onClick={onMiss}>Weiter (X)</button><button onClick={onDiscard}>Nochmal (R)</button></div></div>;
  if (pending.match.kind === 'unsure') return <div className="decision unsure"><span>Meinst du …</span><strong>{label}?</strong><div><button onClick={onAccept}>J · Ja</button><button onClick={onMiss}>N · Nein, weiter</button><button onClick={onDiscard}>Nochmal (R)</button></div></div>;
  return <div className="decision miss"><span>Kein Treffer</span><strong>«{pending.text}»</strong><div><button onClick={onMiss}>Kein Treffer — Weiter (X)</button><button onClick={onDiscard}>Nochmal (R)</button></div></div>;
}
