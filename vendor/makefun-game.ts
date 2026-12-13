// Dossier builder for the make.fun game gate (Node standard library only).
// Walks the copied output directory, enforces the competition caps, and
// returns a JSON dossier describing the game files (text included up to the
// byte cap) and the screenshots, so the scorer can read the entry as built.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export interface DossierCaps {
  text_max_bytes: number;
  screenshots: { max: number; max_bytes: number };
  game_max_files: number;
  game_max_bytes: number;
  game_path_max_bytes: number;
}

const TEXT_EXT = new Set(['.html', '.css', '.js', '.ts', '.json', '.md', '.txt', '.svg']);

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.isFile()) out.push(full);
  }
  return out.sort();
}

export function buildDossier(outDir: string, caps: DossierCaps): string {
  const gameDir = join(outDir, 'game');
  const shotDir = join(outDir, 'screenshots');
  const gameFiles = walk(gameDir);
  if (gameFiles.length > caps.game_max_files) {
    throw new Error(`game has ${gameFiles.length} files, cap is ${caps.game_max_files}`);
  }
  let totalBytes = 0;
  let textBudget = caps.text_max_bytes;
  const files = gameFiles.map((full) => {
    const rel = relative(outDir, full).split(sep).join('/');
    if (Buffer.byteLength(rel) > caps.game_path_max_bytes) {
      throw new Error(`path too long: ${rel}`);
    }
    const size = statSync(full).size;
    totalBytes += size;
    const dot = rel.lastIndexOf('.');
    const ext = dot >= 0 ? rel.slice(dot).toLowerCase() : '';
    let text: string | undefined;
    if (TEXT_EXT.has(ext) && textBudget > 0) {
      const raw = readFileSync(full);
      const slice = raw.subarray(0, Math.min(raw.length, textBudget));
      text = slice.toString('utf8');
      textBudget -= slice.length;
    }
    return text === undefined ? { path: rel, bytes: size } : { path: rel, bytes: size, text };
  });
  if (totalBytes > caps.game_max_bytes) {
    throw new Error(`game is ${totalBytes} bytes, cap is ${caps.game_max_bytes}`);
  }
  let screenshots: { path: string; bytes: number }[] = [];
  try {
    screenshots = walk(shotDir).map((full) => ({
      path: relative(outDir, full).split(sep).join('/'),
      bytes: statSync(full).size,
    }));
  } catch {
    screenshots = [];
  }
  if (screenshots.length > caps.screenshots.max) {
    throw new Error(`${screenshots.length} screenshots, cap is ${caps.screenshots.max}`);
  }
  for (const shot of screenshots) {
    if (shot.bytes > caps.screenshots.max_bytes) {
      throw new Error(`screenshot ${shot.path} is ${shot.bytes} bytes, cap is ${caps.screenshots.max_bytes}`);
    }
  }
  return JSON.stringify({
    format: 'makefun-game-dossier/v1',
    game: { files, file_count: files.length, total_bytes: totalBytes },
    screenshots,
  }, null, 2);
}
