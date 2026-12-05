// Checks the generated pages: up to date with data.js, one per muscle and movement,
// every internal link and asset resolves, and no page depends on relative paths.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {muscles,exercises} from '../dist/data.js';
import {pages,muscleSlug,moveSlug} from '../tools/build-pages.mjs';

const DIST=fileURLToPath(new URL('../dist/',import.meta.url));
const out=pages();

for(const [file,content] of Object.entries(out)){
 const onDisk=path.join(DIST,file);
 assert.ok(fs.existsSync(onDisk),`${file} is missing: run npm run build:pages`);
 assert.equal(fs.readFileSync(onDisk,'utf8'),content,`${file} is stale: run npm run build:pages`);
}
for(const m of muscles)assert.ok(out[`${muscleSlug(m.id)}/index.html`],`No plate for ${m.id}`);
for(const k of Object.keys(exercises))assert.ok(out[`movements/${moveSlug(k)}/index.html`],`No page for ${k}`);
assert.equal(new Set(Object.keys(exercises).map(moveSlug)).size,Object.keys(exercises).length,'Two movements share an address');
assert.equal(new Set(muscles.map(m=>muscleSlug(m.id))).size,muscles.length,'Two muscles share an address');

// Resolve a root-relative URL to a file in dist/, as a static host would.
function target(url){
 const clean=url.split(/[?#]/)[0];
 if(clean==='/'||clean==='')return path.join(DIST,'index.html');
 return path.join(DIST,clean.endsWith('/')?clean+'index.html':clean);
}
let links=0;
for(const [file,html] of Object.entries(out)){
 if(!file.endsWith('.html'))continue;
 assert.equal((html.match(/<h1[\s>]/g)||[]).length,1,`${file} needs exactly one h1`);
 assert.match(html,/<title>[^<]+<\/title>/,`${file} has no title`);
 assert.match(html,/<link rel="canonical" href="https:\/\/[^"]+">/,`${file} has no canonical URL`);
 for(const [,url] of html.matchAll(/(?:href|src)="([^"]*)"/g)){
  if(/^(https?:|mailto:|#)/.test(url))continue;
  assert.ok(url.startsWith('/'),`${file} uses a relative path: ${url}`);
  assert.ok(fs.existsSync(target(url)),`${file} links to ${url}, which does not exist`);
  links++;
 }
 const share=html.match(/<meta property="og:image" content="https:\/\/[^/]+(\/[^"]+)">/);
 assert.ok(share&&fs.existsSync(target(share[1])),`${file} has no share image: run npm run build:images`);
 const ids=new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]));
 for(const [,hash] of html.matchAll(/href="#([^"]+)"/g))assert.ok(ids.has(hash),`${file} links to missing #${hash}`);
}
// The explorer moved to /explore/; its assets must be root-relative too.
const explorer=fs.readFileSync(path.join(DIST,'explore/index.html'),'utf8');
for(const [,url] of explorer.matchAll(/(?:href|src)="([^"]*)"/g)){
 if(/^(https?:|mailto:|#)/.test(url))continue;
 assert.ok(url.startsWith('/')&&fs.existsSync(target(url)),`explore/index.html: bad path ${url}`);
}
console.log(`PASS: ${Object.keys(out).length} generated files up to date, ${muscles.length} plates, ${Object.keys(exercises).length} movement pages, ${links} internal links resolve.`);
