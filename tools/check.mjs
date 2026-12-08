// Parses every hand-written module with `node --check`, one file per run (given several files,
// node checks only the first): the browser modules in dist/ (not the third-party dist/vendor/),
// tools/*.mjs, tests/*.mjs and the inline module of tools/capture.html. It catches syntax errors
// in files no test imports, such as site.js, search.js and the build tools. `npm test` runs it first.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SKIP = new Set(['dist/vendor', 'dist/assets', 'dist/images']);

function walk(dir, ext) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return SKIP.has(file) ? [] : walk(file, ext);
    return entry.name.endsWith(ext) ? [file] : [];
  });
}
const flat = (dir, ext) =>
  fs
    .readdirSync(path.join(ROOT, dir))
    .filter((name) => name.endsWith(ext))
    .map((name) => `${dir}/${name}`);

// Returns node's error output for a file that does not parse, or '' if it does.
function check(file) {
  const run = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  return run.status === 0 ? '' : run.stderr.trim() || `exited with ${run.status}`;
}

const failures = [];
const files = [...walk('dist', '.js'), ...flat('tools', '.mjs'), ...flat('tests', '.mjs')];
for (const file of files) {
  const error = check(path.join(ROOT, file));
  if (error) failures.push(`${file}\n${error}`);
}

// capture.html's inline module, padded with blank lines so reported line numbers are the page's.
const page = 'tools/capture.html';
const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
const modules = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)];
if (!modules.length) failures.push(`${page}\nno inline module found`);
// Real path, because node reports errors at the real path (on macOS tmpdir() is a symlink).
const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'muscle-atlas-check-')));
try {
  for (const [, code] of modules) {
    const before = html.slice(0, html.indexOf(code)).split('\n').length - 1;
    const file = path.join(temp, 'capture.mjs');
    fs.writeFileSync(file, '\n'.repeat(before) + code);
    const error = check(file);
    if (error) failures.push(`${page} (inline module)\n${error.split(file).join(page)}`);
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}

if (failures.length) {
  console.error(failures.join('\n\n'));
  process.exit(1);
}
console.log(`check: ${files.length + modules.length} modules parse`);
