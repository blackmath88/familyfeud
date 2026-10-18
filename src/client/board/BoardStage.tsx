import { useEffect, useState, type CSSProperties } from 'react';
import type { BoardPlayer, BoardSlot, BoardView } from '../../game/types';
import { Avatar } from '../avatars';
import { playSfx } from '../audio/sfx';
import './board.css';

export type BulbMode = 'idle' | 'reveal' | 'miss' | 'roundEnd' | 'gameOver';

// Transient "+points" pop on the guesser's podium. `key` (event seq) restarts the animation.
export interface ScorePop { player: number; points: number; key: number }

interface StageProps {
  view: BoardView;
  mode: BulbMode;
  revealRank?: number | null;
  pop?: ScorePop | null;
  demo?: boolean;
  showDuplicate?: boolean;
  animateIntro?: boolean;
  animateRoundEnd?: boolean;
}

export function BoardStage({ view, mode, revealRank = null, pop = null, demo = false, showDuplicate = false, animateIntro = false, animateRoundEnd = false }: StageProps) {
  const isTitle = view.phase === 'setup';
  const gameOver = view.phase === 'gameOver';
  const revealedPoints = mode === 'reveal' && revealRank !== null
    ? view.slots.find((slot) => slot.rank === revealRank)?.points ?? 0
    : 0;
  const potFrom = Math.max(0, view.pot - revealedPoints);
  return (
    <div className={`board-stage mode-${mode} ${demo ? 'demo-mode' : ''}`} data-phase={view.phase}>
      <div className="board-frame">
        <div className="stage-stars" aria-hidden="true" />
        <div className="light-bar light-bar-a" aria-hidden="true" />
        <div className="light-bar light-bar-b" aria-hidden="true" />
        <div className="floor-reflection" aria-hidden="true"><div className="reflection-glow" /></div>
        <main className="marquee">
          <div className="bulbs" aria-hidden="true">{Array.from({ length: 48 }, (_, index) => <i key={index} />)}</div>
          <div className="title-sign" aria-label={view.title}>{view.title}</div>
          <section className="crt" aria-live="polite">
            <div className="crt-scanlines" aria-hidden="true" />
            {isTitle ? <TitleWall title={view.title} /> : gameOver ? <GameOver view={view} /> : <>
              <div className="round-bar"><span>RUNDE {view.roundNumber}/{view.roundsTotal} · ×{view.multiplier}</span><span>{view.surveySource === 'protoqa' ? `UMFRAGE USA · ${view.surveySize} LEUTE GEFRAGT` : `WIR HABEN ${view.surveySize} LEUTE GEFRAGT`}</span></div>
              <TypedQuestion text={view.question ?? ''} animate={animateIntro} />
              <div className={`answer-grid rows-${view.slots.length}`}>
                {view.slots.map((slot, index) => <AnswerRow slot={slot} finder={slot.by === undefined ? undefined : view.players[slot.by]} animateReveal={mode === 'reveal' && revealRank === slot.rank} animateEnd={animateRoundEnd && slot.state === 'end'} delay={index * 320} key={slot.rank} />)}
              </div>
              <div className="screen-status">{statusText(view, showDuplicate)}</div>
              <TotalBar view={view} potFrom={potFrom} animate={mode === 'reveal'} />
              <StatusStrip view={view} />
            </>}
            {mode === 'miss' && <div className="event-overlay miss-overlay"><span>✕</span></div>}
            {showDuplicate && mode !== 'miss' && <div className="event-overlay duplicate-overlay"><span>SCHON GENANNT</span></div>}
          </section>
        </main>
        {view.players.length > 0 && <Podiums view={view} pop={pop} />}
      </div>
    </div>
  );
}

function Podiums({ view, pop }: { view: BoardView; pop: ScorePop | null }) {
  const count = view.players.length;
  const highlight = view.phase === 'roundEnd' || view.phase === 'gameOver' ? view.winners : [];
  return (
    <div className={`podiums ${count >= 9 ? 'compact' : ''}`} style={{ '--n': count } as CSSProperties}>
      {view.players.map((player, index) => (
        <Podium
          key={index}
          player={player}
          current={view.phase === 'playing' && view.currentPlayer === index}
          highlight={highlight.includes(index) ? (view.phase === 'gameOver' ? 'winner' : 'leader') : null}
          showGain={view.phase === 'roundEnd'}
          pop={pop?.player === index ? pop : null}
        />
      ))}
    </div>
  );
}

function Podium({ player, current, highlight, showGain, pop }: { player: BoardPlayer; current: boolean; highlight: 'leader' | 'winner' | null; showGain: boolean; pop: ScorePop | null }) {
  const tab = current ? 'DRAN' : highlight === 'winner' ? 'SIEG' : highlight === 'leader' ? 'RUNDENSIEG' : null;
  return (
    <article className={`podium ${current ? 'current' : ''} ${highlight ?? ''} ${pop ? 'popping' : ''}`} aria-label={`${player.name}, Platz ${player.rank}, ${player.score} Punkte`}>
      {tab && <span className="podium-tab">{tab}</span>}
      {pop && <span className="score-pop" key={pop.key} aria-hidden="true">+{pop.points}</span>}
      <span className={`rank-badge rank-${Math.min(player.rank, 4)}`}>{player.rank}.</span>
      <div className="avatar-window"><Avatar id={player.avatar} size="72%" title={player.name} /></div>
      <strong className="podium-name" style={{ '--len': Math.max(4, player.name.length) } as CSSProperties}>{player.name}</strong>
      <div className="podium-score">
        <span className="led-value"><Padded value={player.score} from={pop ? player.score - pop.points : player.score} animate={pop !== null} /></span>
      </div>
      {showGain && <span className="podium-gain">{player.roundGain > 0 ? `+${player.roundGain}` : '±0'}</span>}
    </article>
  );
}

// LED counter: three digits, leading zeros dimmed.
function Padded({ value, from, animate }: { value: number; from: number; animate: boolean }) {
  const shown = useCountUp(value, from, animate);
  const digits = String(shown);
  const pad = Math.max(0, 3 - digits.length);
  return <><i>{'0'.repeat(pad)}</i>{digits}</>;
}

function AnswerRow({ slot, finder, animateReveal, animateEnd, delay }: { slot: BoardSlot; finder?: BoardPlayer; animateReveal: boolean; animateEnd: boolean; delay: number }) {
  return (
    <div className={`answer-row ${slot.state} ${animateReveal ? 'animate-reveal' : ''} ${animateEnd ? 'animate-end' : ''}`} style={animateEnd ? { animationDelay: `${delay}ms` } : undefined}>
      <span>{slot.rank}.</span>
      <strong>{slot.state === 'hidden' ? '' : slot.label}</strong>
      <i aria-hidden="true" />
      <em className="finder">{slot.state === 'hit' && finder ? <Avatar id={finder.avatar} size="0.9em" title={finder.name} /> : null}</em>
      <b>{slot.state === 'hidden' ? '--' : slot.points}</b>
    </div>
  );
}

function TotalBar({ view, potFrom, animate }: { view: BoardView; potFrom: number; animate: boolean }) {
  if (view.phase === 'roundEnd') {
    const leaders = view.winners.map((index) => view.players[index]).filter(Boolean);
    if (!leaders.length) return <div className="total-bar"><small>RUNDE</small><span className="total-text">KEINE PUNKTE</span></div>;
    const names = leaders.length > 3 ? `${leaders.length} GLEICHAUF` : leaders.map((player) => player.name.toUpperCase()).join(' & ');
    return (
      <div className="total-bar leaders">
        <small>{leaders.length > 1 ? 'GLEICHSTAND' : 'RUNDENSIEG'}</small>
        <span className="total-text">{leaders.slice(0, 3).map((player, index) => <Avatar key={index} id={player.avatar} size="0.8em" className="total-avatar" />)}{names} +{leaders[0].roundGain}</span>
      </div>
    );
  }
  return <div className="total-bar"><small>SUMME</small><span className="total-value"><AnimatedNumber value={view.pot} from={potFrom} animate={animate} /></span></div>;
}

function StatusStrip({ view }: { view: BoardView }) {
  const player = view.currentPlayer === null ? undefined : view.players[view.currentPlayer];
  const pips = view.phase === 'playing' ? Math.max(0, view.lapLength) : 0;
  return (
    <div className="status-strip">
      <span className="turn">{player && view.phase === 'playing' ? <><Avatar id={player.avatar} size="1em" />{player.name.toUpperCase()} IST DRAN</> : view.phase === 'roundIntro' ? 'GLEICH GEHT ES LOS' : ''}</span>
      <span className="pips" role="img" aria-label={`${view.missStreak} von ${pips} ohne Treffer`}>
        {pips > 0 && <small>OHNE TREFFER</small>}
        {Array.from({ length: pips }, (_, index) => <i key={index} className={index < view.missStreak ? 'on' : ''} />)}
      </span>
      <span className={`mic ${view.mic}`}>● MIKRO</span>
    </div>
  );
}

function TypedQuestion({ text, animate }: { text: string; animate: boolean }) {
  const [shown, setShown] = useState(text);
  useEffect(() => {
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(text); return; }
    setShown('');
    let index = 0;
    const timer = window.setInterval(() => {
      index += 1;
      setShown(text.slice(0, index));
      if (index % 2 === 0) playSfx('tick');
      if (index >= text.length) clearInterval(timer);
    }, 30);
    return () => clearInterval(timer);
  }, [animate, text]);
  return <h1 className="question">{shown}<span aria-hidden="true" className="cursor">_</span></h1>;
}

function useCountUp(value: number, from: number, animate: boolean): number {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches || from >= value) { setShown(value); return; }
    setShown(from);
    const started = performance.now();
    let frame = 0;
    const draw = (now: number) => {
      const progress = Math.min(1, (now - started) / 620);
      setShown(Math.round(from + (value - from) * progress));
      if (progress < 1) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [animate, from, value]);
  return shown;
}

function AnimatedNumber({ value, from, animate }: { value: number; from: number; animate: boolean }) {
  return <>{useCountUp(value, from, animate)}</>;
}

function TitleWall({ title }: { title: string }) {
  return <div className="pixel-wall"><span>BEREIT FÜR</span><strong>{title.split('-').map((part) => <b key={part}>{part}</b>)}</strong><em>DRÜCKT N ZUM START</em></div>;
}

function GameOver({ view }: { view: BoardView }) {
  const winners = view.winners.map((index) => view.players[index]).filter(Boolean);
  const standings = view.players.map((player, index) => ({ player, index })).sort((a, b) => a.player.rank - b.player.rank || a.index - b.index);
  const headline = winners.length === 0 ? 'UNENTSCHIEDEN' : winners.length === 1 ? `${winners[0].name.toUpperCase()} GEWINNT` : 'UNENTSCHIEDEN';
  return (
    <div className={`game-over ${winners.length > 1 ? 'tie' : ''}`}>
      <span className="game-over-kicker">ENDSTAND</span>
      <div className="winner-row">
        {winners.slice(0, 4).map((player, index) => (
          <figure key={index}><div className="winner-avatar"><Avatar id={player.avatar} size="80%" title={player.name} /></div>{winners.length > 1 && <figcaption>{player.name.toUpperCase()}</figcaption>}</figure>
        ))}
      </div>
      <strong>{headline}</strong>
      {winners.length > 0 && <em>{winners.length > 1 ? `${winners.length} SIEGER MIT ` : ''}{winners[0].score} PUNKTE{winners.length > 1 ? 'N' : ''}</em>}
      <ol className={`standings ${standings.length > 5 ? 'two-col' : ''}`}>
        {standings.map(({ player, index }) => <li key={index} className={view.winners.includes(index) ? 'won' : ''}><span>{player.rank}.</span><strong>{player.name.toUpperCase()}</strong><i aria-hidden="true" /><b>{player.score}</b></li>)}
      </ol>
    </div>
  );
}

function statusText(view: BoardView, showDuplicate: boolean): string {
  if (showDuplicate) return 'SCHON GENANNT';
  if (view.phase === 'roundEnd') return 'RUNDE BEENDET';
  if (view.phase === 'roundIntro') return '';
  return view.transcript ? `» ${view.transcript.toUpperCase()}` : '';
}
