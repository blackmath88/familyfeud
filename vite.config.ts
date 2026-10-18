import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { configDefaults } from 'vitest/config';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  plugins: mode === 'test' ? [react()] : [react(), cloudflare()],
  // Agent worktrees live under .claude/; keep their copies out of the test run.
  test: { exclude: [...configDefaults.exclude, '.claude/**'] },
}));
