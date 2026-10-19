import * as T from './vendor/three.module.js';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const Y=V(0,1,0);
// Continuous anatomical envelopes. Muscle regions sit on these surfaces rather
// than being disconnected primitives; all geometry is original procedural work.
export function createBody(scene){
 const root=new T.Group();scene.add(root);
 const meshes=[],occluders=[],bones={},regions=[];
 const fascia=new T.MeshStandardMaterial({color:0xc7ad96,roughness:.8});
 const tendon=new T.MeshStandardMaterial({color:0xd8c3aa,roughness:.85});
 const sphere=new T.SphereGeometry(1,32,24);
 function group(name){const g=new T.Group();root.add(g);bones[name]=g;return g;}
 function addMesh(parent,geo,mat){const m=new T.Mesh(geo,mat);m.castShadow=true;m.receiveShadow=true;parent.add(m);occluders.push(m);return m;}
 function ell(parent,pos,size,mat=fascia){const m=addMesh(parent,sphere,mat);m.position.set(...pos);m.scale.set(...size);return m;}
 function radii(profile,y){let i=0;while(i<profile.length-2&&y>profile[i+1][0])i++;const a=profile[i],b=profile[i+1],prev=profile[Math.max(0,i-1)],next=profile[Math.min(profile.length-1,i+2)],h=b[0]-a[0],u=T.MathUtils.clamp((y-a[0])/h,0,1);return [1,2].map(k=>{const m0=(b[k]-prev[k])/(b[0]-prev[0]),m1=(next[k]-a[k])/(next[0]-a[0]);return Math.max(.002,(2*u**3-3*u*u+1)*a[k]+(u**3-2*u*u+u)*h*m0+(-2*u**3+3*u*u)*b[k]+(u**3-u*u)*h*m1);});}
 function envelope(parent,profile,material=fascia){
  const point=(y,theta,offset=0)=>{const [rx,rz]=radii(profile,y);return V((rx+offset)*Math.cos(theta),y,(rz+offset)*Math.sin(theta));};
  const positions=[],indices=[],ny=64,nt=64,lo=profile[0][0],hi=profile.at(-1)[0];
  for(let j=0;j<=ny;j++)for(let i=0;i<=nt;i++){const p=point(lo+(hi-lo)*j/ny,2*Math.PI*i/nt);positions.push(p.x,p.y,p.z);}
  for(let j=0;j<ny;j++)for(let i=0;i<nt;i++){const a=j*(nt+1)+i,b=a+1,c=a+nt+1,d=c+1;indices.push(a,c,b,b,c,d);}
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setIndex(indices);geo.computeVertexNormals();addMesh(parent,geo,material);
  return {point,radii:y=>radii(profile,y)};
 }
 // Closed, gently rounded muscle boundary, attached directly to its envelope.
 function patch(parent,id,outline,surface,{bulge=.014,fibers=12,fan=false,color=0xb66d5d}={}){
  const curve=new T.CatmullRomCurve3(outline.map(p=>V(p[0],p[1],0)),true,'centripetal');
  const center=outline.reduce((v,p)=>v.add(V(p[0],p[1],0)),V()).multiplyScalar(1/outline.length);
  const around=64,rings=12,positions=[],indices=[];
  function sample(u,v,r=0){return surface(u,v,.004+bulge*(1-r*r));}
  const c=sample(center.x,center.y);positions.push(...c.toArray());
  for(let j=1;j<=rings;j++){const r=j/rings;for(let i=0;i<around;i++){const edge=curve.getPoint(i/around),q=center.clone().lerp(edge,r),p=sample(q.x,q.y,r);positions.push(...p.toArray());}}
  for(let i=0;i<around;i++)indices.push(0,1+i,1+(i+1)%around);
  for(let j=0;j<rings-1;j++)for(let i=0;i<around;i++){const a=1+j*around+i,b=1+j*around+(i+1)%around,c=a+around,d=b+around;indices.push(a,c,b,b,c,d);}
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setIndex(indices);geo.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({color,roughness:.69,side:T.DoubleSide});const m=addMesh(parent,geo,mat);m.userData.muscle=id;meshes.push(m);regions.push({m,color});
  const fiberMat=new T.LineBasicMaterial({color:0x63372e,opacity:.19,transparent:true});
  // Fibers fan from a tendon toward the broad muscle origin.
  const fiberPositions=[];
  for(let k=1;k<=fibers;k++){
   const f=k/(fibers+1),a=curve.getPoint(f*.47+.015),b=fan?curve.getPoint(.70):curve.getPoint(1-f*.47-.015),pts=[];
   for(let j=0;j<=22;j++){const t=j/22,q=a.clone().lerp(b,t).lerp(center,Math.sin(t*Math.PI)*.12);const r=.94-Math.sin(t*Math.PI)*.72;const p=sample(q.x,q.y,r);p.add(surface(q.x,q.y,.001).sub(surface(q.x,q.y,0)));pts.push(p);}
   for(let j=1;j<pts.length;j++)fiberPositions.push(...pts[j-1].toArray(),...pts[j].toArray());
  }
  const fiberGeometry=new T.BufferGeometry();fiberGeometry.setAttribute('position',new T.Float32BufferAttribute(fiberPositions,3));parent.add(new T.LineSegments(fiberGeometry,fiberMat));
  return m;
 }
 function frontSurface(env,side=1){return (x,y,offset)=>{const [rx,rz]=env.radii(y);return V(x,y,side*(rz*Math.sqrt(Math.max(.025,1-(x/rx)**2))+offset));};}
 function limbPatch(g,env,id,outline,opts){return patch(g,id,outline,(a,y,o)=>env.point(y,a,o),opts);}
 const torso=group('torso');
 const tr=envelope(torso,[[-.58,.23,.135],[-.48,.28,.16],[-.31,.265,.16],[-.13,.28,.175],[.08,.335,.205],[.28,.38,.215],[.40,.365,.19],[.48,.28,.145],[.56,.10,.095]]);
 const front=frontSurface(tr),back=frontSurface(tr,-1);
 for(const s of [-1,1]){
  const mirror=pts=>pts.map(([x,y])=>[x*s,y]);
  patch(torso,'chest',mirror([[.018,.39],[.16,.42],[.30,.40],[.37,.31],[.32,.22],[.23,.13],[.04,.16],[.015,.26]]),front,{bulge:.028,fibers:22,fan:true});
  for(let i=0;i<3;i++){const y=.075-i*.13;patch(torso,'abs',mirror([[.014,y+.044],[.094,y+.05],[.122,y+.008],[.105,y-.06],[.02,y-.06]]),front,{bulge:.017,fibers:7,color:0xb87865});}
  patch(torso,'abs',mirror([[.017,-.32],[.10,-.32],[.10,-.41],[.04,-.47],[.017,-.44]]),front,{bulge:.008,fibers:6});
  patch(torso,'obliques',mirror([[.15,.06],[.29,.11],[.265,-.13],[.25,-.31],[.15,-.45],[.12,-.29]]),front,{bulge:.014,fibers:16});
  // Serratus slips remain associated with the shoulder girdle region.
  for(let i=0;i<3;i++){const y=.17-i*.08;patch(torso,'obliques',mirror([[.27,y+.025],[.32,y+.055],[.31,y-.005],[.24,y-.035]]),front,{bulge:.008,fibers:3});}
  patch(torso,'upperback',mirror([[.015,.52],[.12,.48],[.33,.35],[.25,.24],[.12,.06],[.018,-.02]]),back,{bulge:.012,fibers:20,fan:true});
  patch(torso,'lats',mirror([[.34,.25],[.35,.04],[.27,-.21],[.10,-.43],[.04,-.25],[.12,-.01]]),back,{bulge:.018,fibers:22,fan:true});
  patch(torso,'lowerback',mirror([[.025,.02],[.075,-.02],[.10,-.24],[.075,-.45],[.018,-.47]]),back,{bulge:.012,fibers:9});
  // Clavicles and the sternum are subtle surface landmarks.
  const clav=ell(torso,[s*.16,.416,.155],[.16,.016,.014],tendon);clav.rotation.z=s*-.12;
  const shoulder=group('shoulder'+s);const sh=envelope(shoulder,[[-.18,.075,.07],[-.11,.13,.125],[0,.155,.15],[.09,.13,.125],[.15,.07,.07],[.165,.012,.012]]);
  limbPatch(shoulder,sh,'shoulders',[[-.15,-.11],[.15,.10],[1.5,.145],[3.0,.07],[3.3,-.10],[1.6,-.18]],{bulge:.009,fibers:24});
  limbPatch(shoulder,sh,'shoulders',[[3.35,.07],[4.65,.145],[6.12,.08],[6.25,-.11],[4.7,-.18],[3.4,-.10]],{bulge:.008,fibers:19});
  const arm=group('arm'+s),ae=envelope(arm,[[-.51,.083,.08],[-.39,.09,.085],[-.15,.125,.115],[.12,.135,.13],[.36,.12,.12],[.51,.10,.10]]);
  limbPatch(arm,ae,'biceps',[[.55,.35],[1.5,.43],[2.55,.28],[2.5,-.16],[1.6,-.43],[.65,-.23]],{bulge:.018,fibers:15});
  limbPatch(arm,ae,'triceps',[[3.0,.35],[4.3,.43],[5.7,.30],[5.9,-.25],[4.7,-.43],[3.35,-.22]],{bulge:.016,fibers:18});
  const fore=group('fore'+s),fe=envelope(fore,[[-.51,.054,.048],[-.36,.057,.051],[-.04,.083,.074],[.25,.105,.092],[.43,.093,.08],[.51,.082,.075]]);
  limbPatch(fore,fe,'forearms',[[.08,.38],[1.5,.44],[2.95,.32],[2.5,-.24],[1.4,-.48],[.5,-.20]],{bulge:.007,fibers:19});
  limbPatch(fore,fe,'forearms',[[3.2,.30],[4.7,.42],[6.12,.30],[5.6,-.34],[4.7,-.46],[3.6,-.20]],{bulge:.005,fibers:16});
  const hand=group('hand'+s);ell(hand,[0,.02,0],[.078,.34,.029]);
  for(let i=0;i<4;i++){const x=(i-1.5)*.034,len=[.22,.29,.27,.20][i];ell(hand,[x,-.30-len*.55,0],[.017,len,.021]);}
  const thumb=ell(hand,[-s*.081,-.03,.012],[.022,.12,.022]);thumb.rotation.z=-s*.35;
  const thigh=group('thigh'+s),te=envelope(thigh,[[-.51,.097,.095],[-.38,.12,.11],[-.18,.155,.155],[.12,.18,.18],[.35,.19,.18],[.51,.16,.15]]);
  limbPatch(thigh,{point:(y,a,o)=>{const p=te.point(y,a,o);p.x*=s;return p;}},'quads',[[.12,.35],[.75,.43],[1.02,.26],[.95,-.22],[.45,-.41],[.02,-.19]],{bulge:.012,fibers:16});
  limbPatch(thigh,{point:(y,a,o)=>{const p=te.point(y,a,o);p.x*=s;return p;}},'quads',[[1.08,.38],[1.63,.43],[2.02,.26],[1.87,-.25],[1.5,-.42],[1.12,-.25]],{bulge:.017,fibers:17});
  limbPatch(thigh,{point:(y,a,o)=>{const p=te.point(y,a,o);p.x*=s;return p;}},'quads',[[2.08,.12],[2.67,-.07],[2.92,-.32],[2.52,-.46],[2.08,-.29]],{bulge:.015,fibers:12});
  limbPatch(thigh,{point:(y,a,o)=>{const p=te.point(y,a,o);p.x*=s;return p;}},'adductors',[[2.55,.42],[3.22,.45],[3.58,.20],[3.08,-.20],[2.67,-.26]],{bulge:.009,fibers:14});
  limbPatch(thigh,te,'hamstrings',[[3.62,.36],[4.32,.43],[4.62,.12],[4.38,-.40],[3.65,-.34]],{bulge:.012,fibers:15});
  limbPatch(thigh,te,'hamstrings',[[4.72,.43],[5.68,.36],[6.0,.10],[5.6,-.43],[4.9,-.31]],{bulge:.012,fibers:14});
  const shin=group('shin'+s),se=envelope(shin,[[-.51,.061,.063],[-.36,.065,.064],[-.12,.077,.08],[.12,.118,.12],[.32,.115,.105],[.51,.093,.088]]);
  limbPatch(shin,se,'calves',[[3.30,.40],[4.26,.42],[4.6,.22],[4.45,-.13],[4.0,-.28],[3.35,-.05]],{bulge:.019,fibers:17});
  limbPatch(shin,se,'calves',[[4.75,.43],[5.68,.41],[6.0,.14],[5.5,-.25],[4.85,-.12]],{bulge:.017,fibers:15});
  limbPatch(shin,se,'calves',[[3.95,-.19],[4.55,-.15],[5.40,-.25],[4.8,-.46],[4.4,-.46]],{bulge:.004,fibers:7,color:0xc5a18b});
  // Tibialis contour and Achilles tendon landmarks.
  limbPatch(shin,se,'shins',[[.65,.39],[1.12,.40],[1.6,-.34],[1.1,-.46],[.73,-.07]],{bulge:.004,fibers:9,color:0xc1a28c});
  const foot=group('foot'+s);ell(foot,[0,0,.07],[.094,.072,.18]);ell(foot,[0,.02,0],[.072,.085,.09]);
  for(let i=0;i<5;i++)ell(foot,[(i-2)*.033,-.015,.222-i*.006],[.023-i*.001,.035,.051-i*.004]);
  const glute=group('glute'+s),ge=envelope(glute,[[-.22,.06,.07],[-.16,.15,.13],[-.02,.18,.15],[.13,.16,.13],[.20,.08,.065]]);
  limbPatch(glute,ge,'glutes',[[3.25,.12],[4.6,.20],[6.1,.10],[5.8,-.13],[4.7,-.21],[3.4,-.12]],{bulge:.01,fibers:23,fan:true});
  const knee=group('knee'+s);ell(knee,[0,0,0],[.096,.10,.09]);ell(knee,[0,0,.079],[.065,.069,.018],tendon);
  const elbow=group('elbow'+s);ell(elbow,[0,0,0],[.081,.08,.078]);
 }
 const pelvis=group('pelvis');envelope(pelvis,[[-.20,.18,.10],[-.10,.29,.17],[.04,.31,.19],[.17,.28,.16],[.22,.24,.14]]);
 const neck=group('neck');envelope(neck,[[-.51,.115,.095],[-.2,.092,.09],[.3,.085,.085],[.51,.10,.09]]);
 const head=group('head');envelope(head,[[-.215,.055,.075],[-.18,.093,.12],[-.09,.13,.14],[.02,.15,.149],[.12,.153,.15],[.205,.105,.11],[.245,.006,.007]],tendon);
 ell(head,[0,-.035,.146],[.019,.05,.035],tendon);ell(head,[0,-.132,.111],[.041,.007,.016],fascia);
 for(const s of [-1,1]){ell(head,[s*.15,-.025,-.005],[.019,.043,.025],tendon);ell(head,[s*.059,.015,.133],[.028,.009,.008],fascia);ell(head,[s*.059,.035,.132],[.032,.01,.009],tendon);}
 function orient(g,a,b,front){g.position.copy(a).add(b).multiplyScalar(.5);const y=b.clone().sub(a).normalize();let x=y.clone().cross(front).normalize();if(x.lengthSq()<.1)x=V(1,0,0);const z=x.clone().cross(y).normalize();g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));g.scale.y=a.distanceTo(b);}
 function update(p){
  const up=p.shoulder.clone().sub(p.hip).normalize(),right=p[1].shoulder.clone().sub(p[-1].shoulder).normalize(),front=right.clone().cross(up).normalize();
  orient(torso,p.hip,p.shoulder,front);pelvis.position.copy(p.hip);pelvis.quaternion.copy(torso.quaternion);
  orient(neck,p.shoulder.clone().addScaledVector(up,.055),p.head.clone().addScaledVector(up,-.14),front);head.position.copy(p.head);head.quaternion.copy(torso.quaternion);
  for(const s of [-1,1]){const a=p[s];const shoulder=bones['shoulder'+s];shoulder.position.copy(a.shoulder).addScaledVector(a.elbow.clone().sub(a.shoulder).normalize(),.045);shoulder.quaternion.copy(torso.quaternion);
   orient(bones['arm'+s],a.elbow,a.shoulder,front);orient(bones['fore'+s],a.wrist,a.elbow,front);orient(bones['hand'+s],a.hand,a.wrist,p.handFront?.[s]||front);
   orient(bones['thigh'+s],a.knee,a.hip,front);orient(bones['shin'+s],a.ankle,a.knee,front);
   const foot=bones['foot'+s];foot.position.copy(a.ankle).add(V(0,-.045,.045));foot.rotation.set(p.footTilt||0,0,0);if(p.footAngles?.[s])foot.rotation.set(...p.footAngles[s]);
   bones['knee'+s].position.copy(a.knee);bones['knee'+s].quaternion.copy(bones['shin'+s].quaternion);bones['elbow'+s].position.copy(a.elbow);
   bones['glute'+s].position.copy(a.hip).addScaledVector(front,-.07).addScaledVector(up,-.09);bones['glute'+s].quaternion.copy(torso.quaternion);
  }
 }
 function highlight(id,support=[]){for(const {m,color} of regions){const sel=m.userData.muscle===id,secondary=support.includes(m.userData.muscle);m.material.color.set(sel?0xea7b42:secondary?0x9eac7e:color);m.material.emissive.set(sel?0x6e2910:0);m.material.emissiveIntensity=.12;}}
 return {root,meshes,occluders,update,highlight};
}
