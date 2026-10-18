import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { GameConfig, Pack } from '../../game/types';
import { createGame, getPacks, getQuestions } from '../api';
import { Avatar, AVATARS, nextAvatar, pickAvatar } from '../avatars';
import { useGame } from '../state/GameContext';
import '../setup-host.css';

const MAX_PLAYERS = 10;
const MAX_NAME = 24;

interface PlayerRow { key: number; name: string; avatar: string }

export function Setup() {
  const navigate = useNavigate();
  const { dispatch } = useGame();
  const [packs, setPacks] = useState<Pack[]>([]);
  const keyRef = useRef(2);
  const [players, setPlayers] = useState<PlayerRow[]>(() => {
    const first = pickAvatar([]);
    return [{ key: 0, name: 'Anna', avatar: first }, { key: 1, name: 'Beat', avatar: pickAvatar([first]) }];
  });
  const focusLast = useRef(false);
  const [rounds, setRounds] = useState(3);
  const [multipliers, setMultipliers] = useState('1,1,3');
  const [allowRepeats, setAllowRepeats] = useState(false);
  const [hostSeesAnswers, setHostSeesAnswers] = useState(false);
  const [selectedPacks, setSelectedPacks] = useState<string[]>(['beispiel']);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getPacks().then((result) => {
      setPacks(result);
      if (result.length && !result.some((pack) => pack.id === 'beispiel')) setSelectedPacks([result[0].id]);
    }).catch(() => setError('Lokale Datenbank noch nicht bereit. Bitte Migration und Seed ausführen.'));
  }, []);

  useEffect(() => {
    if (!focusLast.current) return;
    focusLast.current = false;
    const inputs = document.querySelectorAll<HTMLInputElement>('[data-player-input]');
    inputs[inputs.length - 1]?.focus();
  }, [players.length]);

  function updatePlayer(key: number, patch: Partial<PlayerRow>) {
    setPlayers((current) => current.map((player) => player.key === key ? { ...player, ...patch } : player));
  }

  function addPlayer() {
    if (players.length >= MAX_PLAYERS) return;
    focusLast.current = true;
    setPlayers((current) => [...current, { key: keyRef.current++, name: '', avatar: pickAvatar(current.map((player) => player.avatar)) }]);
  }

  function focusInput(index: number) {
    document.querySelectorAll<HTMLInputElement>('[data-player-input]')[index]?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    const names = players.map((player) => player.name.trim());
    const multiplierTokens = multipliers.split(',').map((value) => value.trim());
    const multiplierList = multiplierTokens.map(Number);
    if (!names.length || names.some((name) => !name)) {
      setError(names.length ? 'Bitte jeden Namen ausfüllen oder die leere Zeile entfernen.' : 'Bitte mindestens eine Spielerin oder einen Spieler eintragen.');
      return;
    }
    if (names.some((name) => name.length > MAX_NAME)) {
      setError(`Namen dürfen höchstens ${MAX_NAME} Zeichen lang sein.`);
      return;
    }
    if (new Set(names.map((name) => name.toLowerCase())).size !== names.length) {
      setError('Jeder Name darf nur einmal vorkommen.');
      return;
    }
    if (!selectedPacks.length) {
      setError('Bitte mindestens ein Fragepaket wählen.');
      return;
    }
    if (!Number.isInteger(rounds) || rounds < 3 || rounds > 10) {
      setError('Bitte zwischen 3 und 10 Runden wählen.');
      return;
    }
    if (!multiplierTokens.length || multiplierTokens.some((token, index) => !token || !Number.isFinite(multiplierList[index]) || multiplierList[index] <= 0)) {
      setError('Multiplikatoren müssen positive Zahlen sein, mit Kommas getrennt.');
      return;
    }
    setBusy(true);
    try {
      const config: GameConfig = {
        title: 'FAMILIEN-QUIZ', players: players.map((player, index) => ({ name: names[index], avatar: player.avatar })),
        rounds, multipliers: multiplierList, packIds: selectedPacks,
        allowRepeats, hostSeesAnswers, voice: { enabled: false, lang: 'de-DE', wakeWord: 'antwort' },
        llm: { enabled: false, autoAcceptAt: null },
      };
      const questions = await getQuestions(selectedPacks, rounds, !allowRepeats);
      if (questions.length < rounds) throw new Error(`Nur ${questions.length} passende Fragen verfügbar.`);
      const game = await createGame(config, questions.map((question) => question.id));
      dispatch({ type: 'START_GAME', gameId: game.id, config, queue: questions });
      navigate('/host');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Spiel konnte nicht gestartet werden.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="app-shell setup-page">
      <header className="app-header"><div><span className="eyebrow">WOHNZIMMER · QUIZ</span><h1>Familien-Quiz</h1></div><a href="/board?demo=1">Board-Demo</a></header>
      <form className="setup-card" onSubmit={submit}>
        <section><h2>Wer spielt?</h2>
          <p className="hint">Alle spielen für sich selbst. Reihenfolge = Reihenfolge am Brett. Ein Klick aufs Tier wechselt es.</p>
          <ul className="player-list">
            {players.map((player, index) => (
              <li className="player-row" key={player.key}>
                <button type="button" className="avatar-pick" aria-label={`Tier wechseln (${AVATARS.find((a) => a.id === player.avatar)?.name})`} title="Tier wechseln" onClick={() => updatePlayer(player.key, { avatar: nextAvatar(player.avatar, players.map((other) => other.avatar)) })}><Avatar id={player.avatar} size={48} /></button>
                <input aria-label={`Name Spieler ${index + 1}`} value={player.name} maxLength={MAX_NAME + 8} placeholder="Name" data-player-input onChange={(event) => updatePlayer(player.key, { name: event.target.value })} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (index === players.length - 1) addPlayer(); else focusInput(index + 1); } }} />
                <button type="button" className="remove-player" aria-label={`${player.name || 'Spieler'} entfernen`} title="Entfernen" disabled={players.length <= 1} onClick={() => setPlayers((current) => current.filter((other) => other.key !== player.key))}>✕</button>
              </li>
            ))}
          </ul>
          <button type="button" className="add-player" disabled={players.length >= MAX_PLAYERS} onClick={addPlayer}>+ Spieler hinzufügen <small>{players.length}/{MAX_PLAYERS}</small></button>
        </section>
        <section><h2>Spiel</h2><div className="form-grid">
          <label>Runden<input required type="number" min="3" max="10" value={rounds} onChange={(event) => setRounds(Number(event.target.value))} /></label>
          <label>Multiplikatoren<input value={multipliers} onChange={(event) => setMultipliers(event.target.value)} /></label>
        </div>
          <fieldset><legend>Fragepakete</legend>{packs.map((pack) => <label className="check" key={pack.id}><input type="checkbox" checked={selectedPacks.includes(pack.id)} onChange={() => setSelectedPacks((current) => current.includes(pack.id) ? current.filter((id) => id !== pack.id) : [...current, pack.id])} />{pack.name} <small>{pack.questionCount ?? 0} Fragen</small></label>)}</fieldset>
          <p className="notice">Die Punkte im Beispielpaket sind Schätzwerte und stammen nicht aus einer echten Umfrage.</p>
          <label className="check"><input type="checkbox" checked={allowRepeats} onChange={(event) => setAllowRepeats(event.target.checked)} />Wiederholungen erlauben</label>
          <label className="check"><input type="checkbox" checked={hostSeesAnswers} onChange={(event) => setHostSeesAnswers(event.target.checked)} />Spielleiter-Modus: Antworten vorab zeigen</label>
        </section>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Wird vorbereitet …' : 'Spiel starten'}</button>
      </form>
    </main>
  );
}
