let context: AudioContext | null = null;
let enabled = false;

export async function unlockAudio(): Promise<void> {
  context ??= new AudioContext();
  await context.resume();
  enabled = true;
}

export type SfxName = 'ding' | 'count' | 'miss' | 'duplicate' | 'intro' | 'tada' | 'swell' | 'crowd' | 'tick';

export function playSfx(name: SfxName): void {
  if (!enabled || !context || localStorage.getItem('fq:muted') === '1') return;
  const audio = context;
  const now = audio.currentTime;
  switch (name) {
    case 'crowd': return noiseSwell(audio, now, 1.2, 900, 0.055);
    case 'miss': // low buzzer: two detuned saws
      tone(audio, now, 110, 0.6, 'sawtooth', 0.1, 70);
      return tone(audio, now, 116, 0.6, 'sawtooth', 0.06, 74);
    case 'duplicate': // two short dull blips: "already said"
      [0, 0.16].forEach((offset) => tone(audio, now + offset, 330, 0.11, 'square', 0.035, 300));
      return;
    case 'tick': return tone(audio, now, 720, 0.025, 'square', 0.015);
    case 'count': // quick rising ticks while a score counts up (~0.6s)
      for (let step = 0; step < 8; step += 1) tone(audio, now + 0.12 + step * 0.065, 900 + step * 70, 0.03, 'square', 0.012);
      return;
    case 'ding': return arpeggio(audio, now, [660, 880], 0.09, 0.14);
    case 'intro': return arpeggio(audio, now, [392, 494, 587, 784], 0.12, 0.14);
    case 'tada': // short-short-long fanfare
      tone(audio, now, 523, 0.12, 'triangle', 0.07);
      tone(audio, now + 0.13, 659, 0.12, 'triangle', 0.07);
      [784, 1047].forEach((frequency) => tone(audio, now + 0.26, frequency, 0.6, 'triangle', 0.06));
      return;
    case 'swell': // rising major chord with a soft noise swell under it
      [262, 330, 392, 523, 659].forEach((frequency, index) => tone(audio, now + index * 0.14, frequency, 1.6 - index * 0.14, 'sine', 0.05));
      return noiseSwell(audio, now + 0.3, 2, 1200, 0.04);
  }
}

function arpeggio(audio: AudioContext, start: number, notes: number[], step: number, duration: number) {
  notes.forEach((frequency, index) => tone(audio, start + index * step, frequency, duration, 'sine', 0.07));
}

function tone(audio: AudioContext, start: number, frequency: number, duration: number, type: OscillatorType, volume: number, endFrequency?: number) {
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + duration);
}

function noiseSwell(audio: AudioContext, start: number, duration: number, frequency: number, volume: number) {
  const buffer = audio.createBuffer(1, Math.floor(audio.sampleRate * duration), audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + duration * 0.25);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start(start);
}
