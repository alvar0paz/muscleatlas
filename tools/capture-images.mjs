// Renders the atlas's still images with the real 3D model, in headless Chrome:
//   dist/images/home.webp                 the standing body, for the home page
//   dist/images/plates/<muscle>.webp      each plate's figure, its muscle highlighted
//   dist/images/movements/<slug>.webp     each movement mid-repetition
//   dist/images/share/<page>.jpg          1200 x 630 share cards for links
// The posters show while the live model loads, and stand in for it without WebGL.
// Run `npm run build:images` after changing the model, the rig or the poses; then `npm run build:pages`.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {muscles,exercises,coaching} from '../dist/data.js';
import {muscleSlug,moveSlug,movesFor} from './build-pages.mjs';

const DIST=fileURLToPath(new URL('../dist/',import.meta.url));
const PAGE=fileURLToPath(new URL('./capture.html',import.meta.url));
const CHROME=process.env.CHROME||['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>fs.existsSync(p));
if(!CHROME)throw new Error('Chrome not found: set CHROME to its executable');

const pad=n=>String(n).padStart(2,'0');
const jobs=[
 {file:'images/home.webp',share:'images/share/home.jpg',w:560,h:700,eyebrow:`${muscles.length} muscle groups · ${Object.keys(exercises).length} movements`,title:'Your body, explained.',sub:'Pick a muscle. Watch the movements that train it.'},
 ...muscles.map((m,i)=>{const ex=exercises[m.exercise];return {file:`images/plates/${muscleSlug(m.id)}.webp`,share:`images/share/${muscleSlug(m.id)}.jpg`,w:560,h:700,
  muscle:m.id,supporting:ex.works.filter(id=>id!==m.id),back:!!m.back,eyebrow:`Plate ${pad(i+1)} / ${muscles.length}`,title:m.name,sub:m.latin,note:`${movesFor(m).length} movement${movesFor(m).length===1?'':'s'}`};}),
 ...Object.entries(exercises).map(([k,ex])=>({file:`images/movements/${moveSlug(k)}.webp`,share:`images/share/movements-${moveSlug(k)}.jpg`,w:960,h:540,
  muscle:ex.works[0],supporting:ex.works.slice(1),motion:ex.motion,joint:coaching[ex.motion].joint,camera:coaching[ex.motion].angle,
  eyebrow:'Movement',title:ex.name,sub:`${ex.reps} · ${ex.level}`}))
];

const types={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.glb':'model/gltf-binary','.json':'application/json'};
let finished,failed;const done=new Promise((res,rej)=>{finished=res;failed=rej;});let saved=0;
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://x');
 if(req.method==='POST'&&url.pathname==='/save'){
  const file=url.searchParams.get('file');
  if(!/^images\/[a-z0-9/-]+\.(webp|jpg)$/.test(file)){res.writeHead(400).end();return;}
  const chunks=[];req.on('data',c=>chunks.push(c));req.on('end',()=>{
   const to=path.join(DIST,file);fs.mkdirSync(path.dirname(to),{recursive:true});
   fs.writeFileSync(to,Buffer.from(Buffer.concat(chunks).toString().split(',')[1],'base64'));saved++;
   process.stdout.write(`\r${saved} images`);res.writeHead(204).end();
  });return;
 }
 if(url.pathname==='/done'){res.writeHead(204).end();finished();return;}
 if(url.pathname==='/fail'){let b='';req.on('data',c=>b+=c);req.on('end',()=>{res.writeHead(204).end();failed(new Error(b));});return;}
 if(url.pathname==='/jobs.json'){res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(jobs));return;}
 const file=url.pathname==='/capture'?PAGE:path.join(DIST,decodeURIComponent(url.pathname));
 if(!file.startsWith(DIST)&&file!==PAGE||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404).end();return;}
 res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const {port}=server.address(),profile=fs.mkdtempSync(path.join(os.tmpdir(),'atlas-capture-'));
const chrome=spawn(CHROME,['--headless=new','--use-angle=swiftshader','--enable-unsafe-swiftshader','--force-device-scale-factor=2','--window-size=1300,900','--hide-scrollbars','--no-first-run','--no-default-browser-check',`--user-data-dir=${profile}`,`http://127.0.0.1:${port}/capture`],{stdio:'ignore'});
const timer=setTimeout(()=>failed(new Error('Timed out after 10 minutes')),600000);
try{await done;console.log(`\nWrote ${saved} images to dist/images/`);}
finally{
 clearTimeout(timer);server.close();
 // Chrome keeps writing its profile while it exits: wait for it before removing the folder.
 if(chrome.exitCode===null){const exited=new Promise(r=>chrome.once('exit',r));chrome.kill();await Promise.race([exited,new Promise(r=>setTimeout(r,5000))]);}
 try{fs.rmSync(profile,{recursive:true,force:true});}catch(error){console.warn(`Could not remove ${profile}: ${error.message}`);}
}
