// Renders the atlas's still images with the real 3D model, in headless Chrome:
//   dist/images/home.webp                 the standing body, for the home page
//   dist/images/plates/<muscle>.webp      each plate's figure, its muscle highlighted
//   dist/images/movements/<slug>.webp     each movement mid-repetition
//   dist/images/share/<page>.jpg          1200 x 630 share cards for links
// The posters show while the live model loads, and stand in for it without WebGL.
// Run `npm run build:images` after changing the model, the rig or the poses, then
// `npm run build:pages`.
// What each image shows comes from figures() in site-model.mjs, which the pages are built from
// too; tools/capture.html draws them. The run ends with an error, after removing Chrome and its
// temporary profile, when Chrome cannot start or quits early, the page reports a failure, a
// request cannot be served, an image is missing at the end, the run times out, or on SIGINT
// (Ctrl-C) or SIGTERM.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { muscles, movements } from '../dist/data.js';
import { movesFor, muscleById, plateNo, plural } from '../dist/catalog.js';
import { CAPTURE_SCALE, figures } from './site-model.mjs';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const PAGE = fileURLToPath(new URL('./capture.html', import.meta.url));
const CHROMES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];
const TIMEOUT_MS = 10 * 60 * 1000;
const types = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.glb': 'model/gltf-binary',
  '.json': 'application/json',
};

// The words on a figure's share card.
function card(f) {
  if (f.kind === 'home') {
    return {
      eyebrow: `${muscles.length} muscle groups · ${Object.keys(movements).length} movements`,
      title: 'Your body, explained.',
      sub: 'Pick a muscle. Watch the movements that train it.',
    };
  }
  if (f.kind === 'plate') {
    const m = muscleById[f.key];
    return {
      eyebrow: `Plate ${plateNo(m.id)} / ${muscles.length}`,
      title: m.name,
      sub: m.latin,
      note: plural(movesFor(m.id).length, 'movement'),
    };
  }
  const ex = movements[f.key];
  return { eyebrow: 'Movement', title: ex.name, sub: `${ex.reps} · ${ex.level}` };
}

/**
 * What tools/capture.html renders, one job per page figure: where to save the poster and the
 * share card (under dist/), the capture frame in CSS pixels, the view, and the card's words.
 */
export function jobs() {
  return figures().map((f) => {
    const job = { file: f.poster.slice(1), share: f.share.slice(1), w: f.frame.w, h: f.frame.h };
    if (f.kind === 'plate') {
      Object.assign(job, { muscle: f.muscle, supporting: f.supporting, back: f.back });
    }
    if (f.kind === 'movement') {
      Object.assign(job, {
        muscle: f.muscle,
        supporting: f.supporting,
        motion: f.motion,
        joint: f.joint,
        camera: f.camera,
      });
    }
    return Object.assign(job, card(f));
  });
}

async function capture() {
  const chromePath = process.env.CHROME || CHROMES.find((p) => fs.existsSync(p));
  if (!chromePath) throw new Error('Chrome not found: set CHROME to its executable');
  if (!fs.existsSync(chromePath)) throw new Error(`CHROME is ${chromePath}, which does not exist`);
  const list = jobs();

  let finished, failed;
  const done = new Promise((resolve, reject) => {
    finished = resolve;
    failed = reject;
  });
  let saved = 0;
  // A throw while serving a request (a malformed URL, a save with no image data) fails the run,
  // so the cleanup below still runs instead of the process crashing past it.
  const guarded = (res, handle) => {
    try {
      handle();
    } catch (error) {
      if (!res.headersSent) res.writeHead(500);
      res.end();
      failed(error);
    }
  };
  const server = http.createServer((req, res) =>
    guarded(res, () => {
      const url = new URL(req.url, 'http://x');
      if (req.method === 'POST' && url.pathname === '/save') {
        const file = url.searchParams.get('file');
        if (!/^images\/[a-z0-9/-]+\.(webp|jpg)$/.test(file)) {
          res.writeHead(400).end();
          return;
        }
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () =>
          guarded(res, () => {
            const to = path.join(DIST, file);
            fs.mkdirSync(path.dirname(to), { recursive: true });
            const data = Buffer.concat(chunks).toString().split(',')[1];
            fs.writeFileSync(to, Buffer.from(data, 'base64'));
            saved++;
            process.stdout.write(`\r${saved} images`);
            res.writeHead(204).end();
          }),
        );
        return;
      }
      if (url.pathname === '/done') {
        res.writeHead(204).end();
        finished();
        return;
      }
      if (url.pathname === '/fail') {
        let b = '';
        req.on('data', (c) => (b += c));
        req.on('end', () => {
          res.writeHead(204).end();
          failed(new Error(b));
        });
        return;
      }
      if (url.pathname === '/jobs.json') {
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(list));
        return;
      }
      const file =
        url.pathname === '/capture' ? PAGE : path.join(DIST, decodeURIComponent(url.pathname));
      if (
        (!file.startsWith(DIST) && file !== PAGE) ||
        !fs.existsSync(file) ||
        fs.statSync(file).isDirectory()
      ) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, {
        'content-type': types[path.extname(file)] || 'application/octet-stream',
      });
      fs.createReadStream(file)
        .on('error', (error) => {
          res.destroy();
          failed(error);
        })
        .pipe(res);
    }),
  );
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-capture-'));
  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      `--force-device-scale-factor=${CAPTURE_SCALE}`,
      '--window-size=1300,900',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      `--user-data-dir=${profile}`,
      `http://127.0.0.1:${port}/capture`,
    ],
    { stdio: 'ignore' },
  );
  // Chrome failing to start, or quitting before the page reports, ends the run at once instead
  // of at the timeout. Once the run is over, `done` is settled and these calls change nothing.
  chrome.once('error', failed);
  chrome.once('exit', (code, signal) =>
    failed(new Error(`Chrome exited (${signal ?? code}) before finishing`)),
  );
  // Ctrl-C or kill: end the run the same way, so the cleanup below still runs.
  const interrupt = (signal) => failed(new Error(`Interrupted by ${signal}`));
  process.on('SIGINT', interrupt).on('SIGTERM', interrupt);
  const timer = setTimeout(
    () => failed(new Error(`Timed out after ${TIMEOUT_MS / 60000} minutes`)),
    TIMEOUT_MS,
  );
  try {
    await done;
    // A save the server refused, or a job the page skipped, must not pass as a finished run.
    if (saved !== 2 * list.length) throw new Error(`Saved ${saved} of ${2 * list.length} images`);
    console.log(`\nWrote ${saved} images to dist/images/`);
  } finally {
    clearTimeout(timer);
    server.close();
    // Chrome keeps writing its profile while it exits: wait for it before removing the folder.
    if (chrome.pid !== undefined && chrome.exitCode === null && chrome.signalCode === null) {
      const exited = new Promise((r) => chrome.once('exit', r));
      chrome.kill();
      await Promise.race([exited, new Promise((r) => setTimeout(r, 5000))]);
    }
    try {
      fs.rmSync(profile, { recursive: true, force: true });
    } catch (error) {
      console.warn(`Could not remove ${profile}: ${error.message}`);
    }
    process.off('SIGINT', interrupt).off('SIGTERM', interrupt);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await capture();
