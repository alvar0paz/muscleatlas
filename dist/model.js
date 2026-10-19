import * as T from './vendor/three.module.js';
const V=(x,y,z)=>new T.Vector3(x,y,z);
export function createBody(scene){
 const root=new T.Group();scene.add(root);const meshes=[],bones={},plain=new T.MeshStandardMaterial({color:0xdad8c7,roughness:.8}),muscleColor=0xbc8f7c;
 const sphere=new T.SphereGeometry(1,24,18);
 function ell(parent,pos,size,id,rotation=0){const mat=id?new T.MeshStandardMaterial({color:muscleColor,roughness:.68}):plain;const m=new T.Mesh(sphere,mat);m.position.set(...pos);m.scale.set(...size);m.rotation.z=rotation;m.castShadow=true;m.receiveShadow=true;parent.add(m);if(id){m.userData.muscle=id;meshes.push(m);const fiberMat=new T.LineBasicMaterial({color:0x8f6355,transparent:true,opacity:.18});for(let k=-2;k<=2;k++){const pts=[];const x=k*.23;for(let j=0;j<=20;j++){const t=-1.12+j*.112;pts.push(V(x,Math.sin(t)*.94,Math.cos(t)*Math.sqrt(1-x*x)*1.006));}const line=new T.Line(new T.BufferGeometry().setFromPoints(pts),fiberMat);m.add(line);}}return m;}
 function bone(name){const g=new T.Group();root.add(g);bones[name]=g;return g;}
 const torso=bone('torso');
 const profile=[[-.53,.25,.145],[-.40,.28,.16],[-.20,.265,.17],[0,.31,.18],[.20,.385,.195],[.37,.415,.17],[.46,.33,.14],[.55,.12,.105]];
 const verts=[],indices=[],n=48;for(const [y,rx,rz] of profile)for(let i=0;i<n;i++){const a=i/n*Math.PI*2;verts.push(Math.cos(a)*rx,y,Math.sin(a)*rz);}
 for(let j=0;j<profile.length-1;j++)for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n,c=(j+1)*n+i,d=(j+1)*n+(i+1)%n;indices.push(a,c,b,b,c,d);}
 const trunkGeo=new T.BufferGeometry();trunkGeo.setAttribute('position',new T.Float32BufferAttribute(verts,3));trunkGeo.setIndex(indices);trunkGeo.computeVertexNormals();const trunk=new T.Mesh(trunkGeo,plain);trunk.castShadow=true;trunk.receiveShadow=true;torso.add(trunk);

 for(const s of [-1,1]){
 const pec=ell(torso,[s*.209,.29,.164],[.214,.145,.073],'chest',s*-.07);pec.geometry=sphere.clone();const pos=pec.geometry.attributes.position;for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);pos.setXYZ(i,Math.sign(x)*Math.pow(Math.abs(x),.77)*(1+.07*y),Math.sign(y)*Math.pow(Math.abs(y),.78),z);}pec.geometry.computeVertexNormals();
 for(let i=0;i<4;i++)ell(torso,[s*.092,.03-i*.105,.19],[.087,.067,.052],'abs',s*.04);
 ell(torso,[s*.26,-.15,.095],[.1,.28,.075],'obliques',s*-.23);
 ell(torso,[s*.20,.29,-.17],[.205,.22,.067],'upperback',s*.4);
 ell(torso,[s*.265,-.025,-.15],[.16,.29,.09],'lats',s*-.22);
 ell(torso,[s*.075,-.25,-.17],[.065,.27,.055],'lowerback');
 const shoulder=bone('shoulder'+s);ell(shoulder,[0,0,0],[.17,.185,.17],'shoulders');
 const arm=bone('arm'+s);ell(arm,[0,0,0],[.12,.52,.115]);ell(arm,[0,-.04,.079],[.125,.39,.10],'biceps',s*-.04);ell(arm,[0,.02,-.075],[.128,.4,.1],'triceps');
 const fore=bone('fore'+s);ell(fore,[0,0,0],[.088,.51,.084]);ell(fore,[0,.08,.035],[.105,.42,.075],'forearms');ell(fore,[s*.045,.11,-.03],[.067,.37,.074],'forearms');
 const hand=bone('hand'+s);ell(hand,[0,0,0],[.079,.48,.043]);for(let i=0;i<4;i++)ell(hand,[(i-1.5)*.037,-.42,0],[.021,.31-i*.025,.025]);ell(hand,[-s*.087,.06,.01],[.026,.27,.028],null,s*-.45);
 const thigh=bone('thigh'+s);ell(thigh,[0,0,0],[.168,.51,.15]);ell(thigh,[s*.072,.07,.071],[.132,.44,.135],'quads',s*.045);ell(thigh,[-s*.04,-.12,.11],[.095,.31,.10],'quads',s*-.10);ell(thigh,[0,.05,-.095],[.14,.44,.105],'hamstrings');ell(thigh,[-s*.12,.19,.005],[.077,.32,.102],'adductors',s*.15);
 const shin=bone('shin'+s);ell(shin,[0,0,0],[.083,.51,.086]);ell(shin,[s*.04,.11,-.073],[.10,.35,.10],'calves',s*-.05);ell(shin,[-s*.035,.14,-.065],[.078,.34,.105],'calves');ell(shin,[s*.04,.02,.035],[.052,.39,.063]);
 const foot=bone('foot'+s);ell(foot,[0,0,.055],[.105,.085,.22]);for(let j=0;j<5;j++)ell(foot,[(j-2)*.035,0,.24],[.025,.048,.065-j*.005]);
 const glute=bone('glute'+s);ell(glute,[0,0,0],[.205,.22,.17],'glutes');
 const knee=bone('knee'+s);ell(knee,[0,0,0],[.105,.10,.105]);
 }
 const pelvis=bone('pelvis');ell(pelvis,[0,0,0],[.29,.17,.18]);
 const neck=bone('neck');ell(neck,[0,0,0],[.105,.52,.1]);
 const head=bone('head');ell(head,[0,0,0],[.165,.235,.167]);ell(head,[0,-.065,.075],[.125,.14,.113]);ell(head,[0,-.025,.172],[.027,.054,.04]);for(const s of [-1,1]){ell(head,[s*.166,-.018,0],[.026,.05,.035]);const eye=ell(head,[s*.064,.023,.159],[.027,.012,.009]);eye.material=new T.MeshStandardMaterial({color:0x837f71,roughness:1});}ell(head,[0,-.103,.17],[.04,.006,.004]);
 function between(name,a,b){const g=bones[name];g.position.copy(a).add(b).multiplyScalar(.5);g.quaternion.setFromUnitVectors(V(0,1,0),b.clone().sub(a).normalize());g.scale.y=a.distanceTo(b);}
 function update(p){between('torso',p.hip,p.shoulder);if(p.twist)bones.torso.rotateY(p.twist);bones.pelvis.position.copy(p.hip);between('neck',p.shoulder.clone().add(V(0,.08,0)),p.head);bones.head.position.copy(p.head);bones.head.quaternion.copy(bones.torso.quaternion);for(const s of [-1,1]){const a=p[s];bones['shoulder'+s].position.copy(a.shoulder);between('arm'+s,a.elbow,a.shoulder);between('fore'+s,a.wrist,a.elbow);between('hand'+s,a.hand,a.wrist);between('thigh'+s,a.knee,a.hip);between('shin'+s,a.ankle,a.knee);bones['foot'+s].position.copy(a.ankle).add(V(0,-.035,.05));bones['foot'+s].rotation.x=p.footTilt||0;bones['knee'+s].position.copy(a.knee);bones['glute'+s].position.copy(a.hip).add(V(0,-.045,-.11).applyQuaternion(bones.torso.quaternion));bones['glute'+s].quaternion.copy(bones.torso.quaternion);}}
 function highlight(id,support=[]){for(const m of meshes){const sel=m.userData.muscle===id,secondary=support.includes(m.userData.muscle);m.material.color.set(sel?0xe97b49:secondary?0xb1bd93:muscleColor);m.material.emissive.set(sel?0x46200c:0x000000);m.material.emissiveIntensity=.13;}}
 return {root,meshes,update,highlight};
}
function stand(){const p={hip:V(0,1.78,0),shoulder:V(0,2.97,0),head:V(0,3.38,0)};for(const s of [-1,1])p[s]={hip:V(s*.18,1.78,0),shoulder:V(s*.45,2.93,0),elbow:V(s*.62,2.35,0),wrist:V(s*.71,1.84,.025),hand:V(s*.74,1.64,.035),knee:V(s*.19,.91,.025),ankle:V(s*.21,.14,0)};return p;}
export function pose(type='stand',t=0){const p=stand(),u=(1-Math.cos(t*Math.PI*2))/2,side=Math.floor(t)%2?1:-1;
 if(type==='squat'){p.hip.y-=.65*u;p.hip.z=-.5*u;p.shoulder.y-=.76*u;p.shoulder.z=-.12*u;p.head.y-=.78*u;p.head.z=.02*u;for(const s of [-1,1]){const a=p[s];a.hip.y=p.hip.y;a.hip.z=p.hip.z;a.shoulder.y-=.76*u;a.shoulder.z=-.12*u;a.knee.set(s*.3,.84-.10*u,.36*u);a.ankle.x=s*.32;a.elbow.set(s*.47,2.45-.55*u,.48*u);a.wrist.set(s*.40,2.2-.3*u,.88*u);a.hand.copy(a.wrist).add(V(0,-.13,.12));}}
 if(type==='calf'){for(const k of ['hip','shoulder','head'])p[k].y+=.18*u;for(const s of [-1,1])for(const v of Object.values(p[s]))v.y+=.18*u;p.footTilt=-.4*u;}
 if(type==='lateral'){const v=side*u;p.hip.set(v*.45,1.78-u*.38,-.23*u);p.shoulder.set(v*.42,2.97-u*.45,-.03*u);p.head.set(v*.42,3.38-u*.47,.02*u);for(const s of [-1,1]){const a=p[s],near=s===side;a.hip.copy(p.hip).add(V(s*.18,0,0));a.ankle.x=s*.78;a.knee.set(s*(near?.69:.52),.84-u*(near?.13:0),near?.29*u:0);a.shoulder.copy(p.shoulder).add(V(s*.45,-.04,0));a.elbow.copy(p.shoulder).add(V(s*.46,-.45,.27));a.wrist.copy(p.shoulder).add(V(s*.15,-.45,.65));a.hand.copy(a.wrist).add(V(-s*.08,0,.1));}}
 if(type==='curl'||type==='wrist'){const a=p[-1],b=p[1];a.elbow.set(-.43,2.38,.04);let ang=type==='curl'?.2+u*1.4:1.1;a.wrist.copy(a.elbow).add(V(0,-Math.cos(ang)*.51,Math.sin(ang)*.51));a.hand.copy(a.wrist).add(V(0,type==='wrist'?.02+u*.1:-Math.cos(ang)*.16,Math.sin(ang)*.16));b.elbow.set(.36,2.38,.25);b.wrist.copy(a.wrist).add(V(.06,.06,.01));b.hand.copy(a.hand).add(V(.04,.03,0));}
 if(type==='pushup'){p.hip.set(0,.62-.22*u,-.30);p.shoulder.set(0,.8-.43*u,.85);p.head.set(0,.82-.43*u,1.27);for(const s of [-1,1]){const a=p[s];a.hip.copy(p.hip).add(V(s*.18,0,0));a.shoulder.copy(p.shoulder).add(V(s*.43,0,0));a.elbow.set(s*(.43+.21*u),.43-.16*u,.72-.18*u);a.wrist.set(s*.46,.12,1.04);a.hand.set(s*.46,.10,1.23);a.knee.set(s*.2,.13,-.98);a.ankle.set(s*.2,.47,-1.63);}}
 if(type==='pulldown'){p.hip.set(0,.27,-.35);p.shoulder.set(0,.32,.8);p.head.set(0,.33,1.19);for(const s of [-1,1]){const a=p[s];a.hip.copy(p.hip).add(V(s*.18,0,0));a.shoulder.copy(p.shoulder).add(V(s*.43,0,0));a.elbow.set(s*(.51+.18*u),.35,1.35-.7*u);a.wrist.set(s*(.38+.32*u),.38,1.88-.72*u);a.hand.copy(a.wrist).add(V(0,0,.18));a.knee.set(s*.2,.19,-1.16);a.ankle.set(s*.21,.14,-1.91);}}
 if(type==='birddog'){p.hip.set(0,.93,-.45);p.shoulder.set(0,.99,.72);p.head.set(0,1.02,1.13);for(const s of [-1,1]){const a=p[s],arm=s===side?u:0,leg=s===-side?u:0;a.hip.copy(p.hip).add(V(s*.18,0,0));a.shoulder.copy(p.shoulder).add(V(s*.42,0,0));a.elbow.set(s*.43,.5+arm*.5,.74+arm*.55);a.wrist.set(s*.43,.12+arm*.88,.77+arm*1.02);a.hand.copy(a.wrist).add(V(0,-.02,.17));a.knee.set(s*.2,.15+leg*.80,-.47-leg*.75);a.ankle.set(s*.2,.13+leg*.8,-1.2-leg*.75);}}
 if(type==='deadbug'||type==='bridge'){const bridge=type==='bridge';p.twist=Math.PI;p.hip.set(0,.26+(bridge?.42*u:0),-.38);p.shoulder.set(0,.25,.77);p.head.set(0,.27,1.19);for(const s of [-1,1]){const a=p[s],arm=s===side?u:0,leg=s===-side?u:0;a.hip.copy(p.hip).add(V(s*.18,0,0));a.shoulder.copy(p.shoulder).add(V(s*.42,0,0));if(bridge){a.elbow.set(s*.48,.16,.2);a.wrist.set(s*.50,.13,-.30);a.hand.set(s*.5,.12,-.48);a.knee.set(s*.23,.91,-.83);a.ankle.set(s*.24,.15,-1.04);}else{a.elbow.set(s*.42,.83-.36*arm,.77+.45*arm);a.wrist.set(s*.42,1.34-.85*arm,.77+.95*arm);a.hand.copy(a.wrist).add(V(0,.16*(1-arm),.17*arm));a.knee.set(s*.2,1.07-.5*leg,-.4-.65*leg);a.ankle.set(s*.2,1.08-.85*leg,-1.16-.63*leg);}}}
 if(type==='sideplank'){p.twist=Math.PI/2;p.hip.set(0,.38+.24*u,-.35);p.shoulder.set(0,.53+.17*u,.79);p.head.set(0,.57+.17*u,1.20);for(const s of [-1,1]){const a=p[s];a.hip.set(0,p.hip.y+s*.16,-.35);a.shoulder.set(0,p.shoulder.y+s*.4,.79);a.knee.set(0,.15+(s+1)*.07,-1.1);a.ankle.set(-.6,.14+(s+1)*.07,-1.3);if(s===-1){a.elbow.set(0,.11,.77);a.wrist.set(-.5,.11,.80);a.hand.set(-.69,.11,.8);}else{a.elbow.set(0,1.3+.24*u,.45);a.wrist.set(0,1.01+.24*u,.05);a.hand.set(0,.87+.24*u,-.05);}}}
 return p;
}
