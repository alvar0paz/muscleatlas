// The generated pages: up to date with data.js, one per muscle and movement at its slug, every
// internal link, #fragment and asset resolves, no page depends on relative paths, nothing generated
// is left over in dist/, the posters and share cards have their declared sizes, the legend swatches
// match the 3D highlight colours, and the explorer preloads exactly the modules it imports.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { palette } from '../dist/anatomy.js';
import { muscles, movements } from '../dist/data.js';
import { GENERATED_MARKER, pages } from '../tools/build-pages.mjs';
import { CAPTURE_SCALE, SHARE, SITE_URL, figures } from '../tools/site-model.mjs';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const out = pages({ siteUrl: SITE_URL });
const htmlPages = Object.entries(out).filter(([file]) => file.endsWith('.html'));
const explorer = fs.readFileSync(path.join(DIST, 'explore/index.html'), 'utf8');

// Resolve a root-relative URL to a file in dist/, as a static host would.
function target(url) {
  const clean = url.split(/[?#]/)[0];
  if (clean === '/' || clean === '') return path.join(DIST, 'index.html');
  return path.join(DIST, clean.endsWith('/') ? clean + 'index.html' : clean);
}
const isFile = (file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
const idsIn = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
// The ids on the page a URL leads to; generated pages are read from pages().
const anchorsAt = (url) => {
  const file = target(url);
  const html = out[path.relative(DIST, file)] ?? fs.readFileSync(file, 'utf8');
  const anchors = idsIn(html);
  if (url.startsWith('/compare/')) {
    for (const [, preset] of html.matchAll(/<button\b[^>]*\sdata-region="([^"]+)"/g)) anchors.add(preset);
  }
  return anchors;
};
const isExternal = (url) => /^(https?:|mailto:|#)/.test(url);
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : [file];
  });
const relative = (file) => path.relative(DIST, file).split(path.sep).join('/');

describe('freshness', () => {
  it('every generated file on disk equals what build-pages produces', () => {
    for (const [file, content] of Object.entries(out)) {
      const onDisk = path.join(DIST, file);
      assert.ok(fs.existsSync(onDisk), `${file} is missing: run npm run build:pages`);
      assert.equal(
        fs.readFileSync(onDisk, 'utf8'),
        content,
        `${file} is stale: run npm run build:pages`,
      );
    }
  });

  it('every muscle and movement has its page at its slug', () => {
    for (const m of muscles) assert.ok(out[`${m.slug}/index.html`], `No plate for ${m.id}`);
    for (const [key, move] of Object.entries(movements)) {
      assert.ok(out[`movements/${move.slug}/index.html`], `No page for ${key}`);
    }
  });
});

describe('page structure and links', () => {
  for (const [file, html] of htmlPages) {
    it(`${file}: one h1, a title, a canonical URL and a share image`, () => {
      assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, `${file} needs exactly one h1`);
      assert.match(html, /<title>[^<]+<\/title>/, `${file} has no title`);
      assert.match(
        html,
        /<link rel="canonical" href="https:\/\/[^"]+">/,
        `${file} has no canonical URL`,
      );
      const share = html.match(/<meta property="og:image" content="https:\/\/[^/]+(\/[^"]+)">/);
      assert.ok(
        share && isFile(target(share[1])),
        `${file} has no share image: run npm run build:images`,
      );
    });

    it(`${file}: every internal link and #fragment resolves`, () => {
      for (const [, url] of html.matchAll(/(?:href|src)="([^"]*)"/g)) {
        if (isExternal(url)) continue;
        assert.ok(url.startsWith('/'), `${file} uses a relative path: ${url}`);
        assert.ok(isFile(target(url)), `${file} links to ${url}, which does not exist`);
        const hash = url.split('#')[1];
        if (hash !== undefined) {
          assert.ok(anchorsAt(url).has(hash), `${file} links to ${url}, but that page has no #${hash}`);
        }
      }
      const ids = idsIn(html);
      for (const [, hash] of html.matchAll(/href="#([^"]+)"/g)) {
        assert.ok(ids.has(hash), `${file} links to missing #${hash}`);
      }
    });
  }
});

describe('comparison links', () => {
  it('recognizes viewer presets alongside ordinary HTML anchors', () => {
    const arms = anchorsAt('/compare/arms/');
    assert.ok(arms.has('biceps') && arms.has('stage'));
    assert.ok(!arms.has('bicep'));
    assert.ok(!anchorsAt('/about/').has('biceps'));
  });

  it('resolves relative navigation, assets and presets in each comparison', () => {
    for (const file of walk(path.join(DIST, 'compare')).filter((name) => name.endsWith('.html'))) {
      const base = new URL('/' + relative(file), SITE_URL);
      const html = fs.readFileSync(file, 'utf8');
      for (const [, value] of html.matchAll(/(?:href|src)="([^"]*)"/g)) {
        const url = new URL(value, base);
        if (url.origin !== base.origin) continue;
        assert.ok(isFile(target(url.pathname)), relative(file) + ' links to ' + value);
        if (url.hash) assert.ok(anchorsAt(url.pathname).has(url.hash.slice(1)), value);
      }
    }
  });
});

describe('explorer page', () => {
  it('uses root-relative paths to files that exist', () => {
    for (const [, url] of explorer.matchAll(/(?:href|src)="([^"]*)"/g)) {
      if (isExternal(url)) continue;
      assert.ok(url.startsWith('/') && isFile(target(url)), `explore/index.html: bad path ${url}`);
    }
  });

  it('modulepreloads exactly the modules its script statically imports', () => {
    // Root-relative URL (no query) of each module statically imported by the module at `url`.
    const STATIC_IMPORT = /\b(?:import|export)\s*(?:[^'";]*?\bfrom\s*)?['"]([^'"\n]+)['"]/g;
    const importsOf = (url) =>
      [...fs.readFileSync(target(url), 'utf8').matchAll(STATIC_IMPORT)].map(
        ([, specifier]) => {
          const imported = new URL(specifier, `https://site${url}`);
          return imported.pathname + imported.search;
        },
      );
    const entry = explorer.match(/<script type="module" src="([^"]+)"/)?.[1];
    assert.ok(entry, 'explore/index.html has no module script');
    const graph = new Set();
    const pending = importsOf(entry);
    while (pending.length) {
      const url = pending.pop();
      if (graph.has(url)) continue;
      graph.add(url);
      pending.push(...importsOf(url));
    }
    graph.delete(entry);
    const preloads = new Set(
      [...explorer.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map(([, href]) => href),
    );
    const missing = [...graph].filter((url) => !preloads.has(url));
    const extra = [...preloads].filter((url) => !graph.has(url));
    assert.deepEqual(
      { missing, extra },
      { missing: [], extra: [] },
      'explore/index.html modulepreloads: ' +
        `imported but not preloaded ${missing.join(', ') || '-'}; ` +
        `preloaded but not imported ${extra.join(', ') || '-'}`,
    );
  });
});

describe('leftovers', () => {
  it('every HTML file with the generator marker is still generated', () => {
    for (const file of walk(DIST).filter((f) => f.endsWith('.html'))) {
      if (!fs.readFileSync(file, 'utf8').includes(GENERATED_MARKER)) continue;
      assert.ok(relative(file) in out, `${relative(file)} is no longer generated: delete it`);
    }
  });

  it("every image is a figure's poster or share card", () => {
    const images = new Set(figures().flatMap((f) => [f.poster.slice(1), f.share.slice(1)]));
    for (const file of walk(path.join(DIST, 'images'))) {
      if (path.basename(file).startsWith('.')) continue;
      assert.ok(
        images.has(relative(file)),
        `${relative(file)} is no page's poster or card: delete it`,
      );
    }
  });
});

// Pixel size from a WebP (VP8, VP8L or VP8X) or JPEG header.
function imageSize(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = b.toString('ascii', 12, 16);
    if (chunk === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (chunk === 'VP8L') {
      const bits = b.readUInt32LE(21);
      return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length; i += 2 + b.readUInt16BE(i + 2)) {
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      }
    }
  }
  throw new Error(`${file} is not a WebP or JPEG image`);
}

describe('images', () => {
  it('posters and share cards have their declared sizes', () => {
    // Posters are their figure's capture frame at CAPTURE_SCALE (the size the page declares), and
    // share cards are SHARE (the og:image size).
    for (const f of figures()) {
      const poster = { w: f.frame.w * CAPTURE_SCALE, h: f.frame.h * CAPTURE_SCALE };
      assert.deepEqual(
        imageSize(path.join(DIST, f.poster)),
        poster,
        `${f.poster} has the wrong size`,
      );
      assert.deepEqual(imageSize(path.join(DIST, f.share)), SHARE, `${f.share} has the wrong size`);
    }
  });
});

describe('legend', () => {
  it('site.css swatches equal the 3D highlight colours in anatomy.js', () => {
    const css = fs.readFileSync(path.join(DIST, 'site.css'), 'utf8');
    const hex = (colour) => `#${colour.toString(16).padStart(6, '0')}`;
    for (const [name, colour] of [
      ['--sel', palette.selected[0]],
      ['--sup', palette.support[0]],
    ]) {
      assert.equal(
        css.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6});`, 'i'))?.[1].toLowerCase(),
        hex(colour),
        `site.css ${name} must equal its anatomy.js palette colour`,
      );
    }
  });
});
