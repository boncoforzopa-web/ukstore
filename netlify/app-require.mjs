// Loads the app's CommonJS code (lib/, api/) from the deployed copy of the repository
// instead of letting the function bundler inline it. lib/ finds theme/ and data/
// relative to its own location (__dirname), which only works when it keeps its place
// in the file tree. lib/, api/ and node_modules/ are shipped via included_files.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let root;
function findRoot() {
  if (root) return root;
  // Walk up from this file (or the bundle it was inlined into) to the folder holding api/index.js.
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (;;) {
    if (fs.existsSync(path.join(dir, 'api', 'index.js')) && fs.existsSync(path.join(dir, 'lib', 'router.js'))) return (root = dir);
    const up = path.dirname(dir);
    if (up === dir) throw new Error('Could not find the app root (api/index.js)');
    dir = up;
  }
}

export function appRequire(rel) {
  const base = findRoot();
  return createRequire(path.join(base, 'package.json'))(path.join(base, rel));
}
