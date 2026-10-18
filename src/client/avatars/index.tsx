// Monochrome pixel-art animal avatars. Single colour (currentColor) so the board can tint them amber.
// API is shared by setup, host and board; the artwork lives in this folder.

import { HALVES, toPath } from './art';

export interface AvatarInfo {
  id: string;
  name: string; // German display name
}

export const AVATARS: AvatarInfo[] = [
  { id: 'fuchs', name: 'Fuchs' }, { id: 'eule', name: 'Eule' }, { id: 'katze', name: 'Katze' },
  { id: 'hund', name: 'Hund' }, { id: 'hase', name: 'Hase' }, { id: 'baer', name: 'Bär' },
  { id: 'frosch', name: 'Frosch' }, { id: 'pinguin', name: 'Pinguin' }, { id: 'igel', name: 'Igel' },
  { id: 'maus', name: 'Maus' }, { id: 'drache', name: 'Drache' }, { id: 'panda', name: 'Panda' },
  { id: 'kroete', name: 'Schildkröte' }, { id: 'oktopus', name: 'Oktopus' }, { id: 'loewe', name: 'Löwe' },
  { id: 'axolotl', name: 'Axolotl' },
];

export interface AvatarProps {
  id: string;
  size?: number | string; // CSS size, default "1em"
  className?: string;
  title?: string;
}

const PATHS: Record<string, string> = Object.fromEntries(Object.entries(HALVES).map(([id, half]) => [id, toPath(half)]));

// 16x16 pixel creature in currentColor; eyes and details are holes, so any tint works.
export function Avatar({ id, size = '1em', className, title }: AvatarProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" shapeRendering="crispEdges" role="img" aria-label={title ?? AVATARS.find((avatar) => avatar.id === id)?.name ?? id}>
      <path d={PATHS[id] ?? PATHS.fuchs} fill="currentColor" />
    </svg>
  );
}

// Random avatar id not in `taken` (falls back to any if all are used). `random` is injectable for tests.
export function pickAvatar(taken: string[], random: () => number = Math.random): string {
  const free = AVATARS.filter((avatar) => !taken.includes(avatar.id));
  const pool = free.length ? free : AVATARS;
  return pool[Math.floor(random() * pool.length)].id;
}

// Next avatar after `current` that is not taken (for click-to-cycle in setup).
export function nextAvatar(current: string, taken: string[]): string {
  const start = Math.max(0, AVATARS.findIndex((avatar) => avatar.id === current));
  for (let step = 1; step <= AVATARS.length; step += 1) {
    const candidate = AVATARS[(start + step) % AVATARS.length].id;
    if (!taken.includes(candidate)) return candidate;
  }
  return current;
}
