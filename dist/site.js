// Mounts the 3D viewer into the generated pages' figures. The model (about 1.2 MB)
// loads only when a figure comes near the screen. Pages read fine without it.
//   data-stage="explore": turn the body, tap a muscle to open its plate.
//   data-stage="demo":    play a movement with phases, camera, guides and speed.
const links=JSON.parse(document.getElementById('atlas-links')?.textContent||'{}');
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;

for(const el of document.querySelectorAll('[data-stage]')){
 // A figure already on screen mounts at once; an observer's first callback can wait for a slow frame.
 if(el.getBoundingClientRect().top<innerHeight+300){mount(el);continue;}
 const io=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){io.disconnect();mount(el);}},{rootMargin:'300px'});
 io.observe(el);
}

async function mount(el){
 const figure=el.closest('figure')||document,status=el.querySelector('.stage-status');
 let viewer=null;
 try{
  const {createViewer}=await import('/viewer.js?v=chest-shoulders-1');
  const faces=[...figure.querySelectorAll('[data-face]')];
  const syncFaces=()=>faces.forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.face==='back')===viewer.facingBack)));
  const demo=el.dataset.stage==='demo'?demoControls(figure):null,notes=callouts(el);
  viewer=createViewer(el,{
   onPick:id=>{if(links[id]&&id!==el.dataset.muscle)location.href=links[id];},
   onView:()=>viewer&&syncFaces(),
   onFrame:f=>{demo?.frame(f);notes?.place(f.labels);}
  });
  if(notes)viewer.track(notes.ids);
  viewer.highlight(el.dataset.muscle||null,el.dataset.supporting?el.dataset.supporting.split(','):[]);
  if(!demo){viewer.face('back' in el.dataset);faces.forEach(b=>b.onclick=()=>viewer.turnTo(b.dataset.face==='back'?Math.PI:0));}
  await viewer.ready;
  if(demo){viewer.setMotion(el.dataset.motion,{joint:el.dataset.joint,camera:el.dataset.camera});viewer.playing=!reduced;demo.bind(viewer);}
  el.dataset.ready='';
 }catch(error){
  console.error(error);viewer?.destroy();el.dataset.failed='';
  status.textContent='The 3D model could not load in this browser. Everything on this page is also written out below.';
 }
}

function demoControls(figure){
 const q=s=>figure.querySelector(s),qa=s=>[...document.querySelectorAll(s)];
 const play=q('[data-play]'),speed=q('[data-speed]'),guides=q('[data-guides]'),readout=q('[data-joint-readout]');
 const phaseBtns=[...figure.querySelectorAll('[data-phase]')],phaseItems=qa('[data-phase-item]'),views=[...figure.querySelectorAll('[data-view]')];
 let viewer=null,shown=-1;
 const playLabel=()=>{play.textContent=viewer.playing?'Pause':'Play';play.setAttribute('aria-label',viewer.playing?'Pause animation':'Play animation');};
 return {
  bind(v){
   viewer=v;playLabel();
   play.onclick=()=>{viewer.playing=!viewer.playing;playLabel();};
   phaseBtns.forEach(b=>b.onclick=()=>{viewer.seekPhase(Number(b.dataset.phase));viewer.playing=false;playLabel();});
   views.forEach(b=>b.onclick=()=>{viewer.setCamera(b.dataset.view);views.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));});
   speed.onclick=()=>{viewer.speed=viewer.speed===1?.5:viewer.speed===.5?.25:1;speed.textContent=viewer.speed+'×';};
   guides.onclick=()=>{viewer.guides=!viewer.guides;guides.textContent=viewer.guides?'Guides on':'Guides off';guides.setAttribute('aria-pressed',String(viewer.guides));readout.hidden=!viewer.guides;};
  },
  // Called every frame: touch the page only when the phase or the readout changes.
  frame({state,jointText}){
   if(!state)return;
   if(state.phase!==shown){
    shown=state.phase;
    phaseBtns.forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.phase)===shown)));
    phaseItems.forEach(li=>{if(Number(li.dataset.phaseItem)===shown)li.setAttribute('aria-current','step');else li.removeAttribute('aria-current');});
   }
   if(jointText&&readout.textContent!==jointText)readout.textContent=jointText;
  }
 };
}

// Leader lines: a dot on each muscle, a line out to its name at the stage's right edge.
// Names are stacked so they never overlap; on narrow stages only the plate's own muscle is named.
function callouts(el){
 const items=[...el.querySelectorAll('[data-callout]')];if(!items.length)return null;
 const NS='http://www.w3.org/2000/svg',svg=document.createElementNS(NS,'svg');svg.setAttribute('class','leaders');svg.setAttribute('aria-hidden','true');el.append(svg);
 const parts=new Map(items.map(li=>{
  li.hidden=true;const line=document.createElementNS(NS,'polyline'),dot=document.createElementNS(NS,'circle');dot.setAttribute('r','4');svg.append(line,dot);
  return [li.dataset.callout,{li,line,dot}];
 }));
 const main=items[0].dataset.callout,GAP=24,EDGE=10;let last='';
 const hide=p=>{p.li.hidden=true;p.line.style.display=p.dot.style.display='none';};
 return {ids:[...parts.keys()],place(labels){
  const w=el.clientWidth,shown=(labels||[]).filter(l=>l.visible&&(w>=420||l.id===main)).map(l=>({...l,x:Math.round(l.x),y:Math.round(l.y)}));
  const key=w+'|'+shown.map(l=>`${l.id}:${l.x},${l.y}`).join(';');if(key===last)return;last=key;
  shown.sort((a,b)=>a.y-b.y);let prev=-Infinity;for(const l of shown){l.ly=Math.max(l.y,prev+GAP);prev=l.ly;}
  const ids=new Set(shown.map(l=>l.id));for(const [id,p] of parts)if(!ids.has(id))hide(p);
  for(const l of shown){
   const p=parts.get(l.id);p.li.hidden=false;p.li.style.transform=`translateY(${l.ly-10}px)`;
   const end=w-EDGE-p.li.offsetWidth-4,bend=Math.min(l.x+18,end);
   p.line.setAttribute('points',`${l.x},${l.y} ${bend},${l.ly} ${end},${l.ly}`);p.dot.setAttribute('cx',l.x);p.dot.setAttribute('cy',l.y);
   p.line.style.display=p.dot.style.display='';
  }
 }};
}
