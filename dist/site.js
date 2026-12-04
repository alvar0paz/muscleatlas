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
  const {createViewer}=await import('/viewer.js');
  const faces=[...figure.querySelectorAll('[data-face]')];
  const syncFaces=()=>faces.forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.face==='back')===viewer.facingBack)));
  const demo=el.dataset.stage==='demo'?demoControls(figure):null;
  viewer=createViewer(el,{
   onPick:id=>{if(links[id]&&id!==el.dataset.muscle)location.href=links[id];},
   onView:()=>viewer&&syncFaces(),
   onFrame:demo?.frame
  });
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
