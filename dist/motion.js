import * as T from './vendor/three.module.min.js';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
function stand(){const p={hip:V(0,1.78,0),shoulder:V(0,2.97,0),head:V(0,3.38,0)};for(const s of [-1,1])p[s]={hip:V(s*.18,1.78,0),shoulder:V(s*.45,2.93,0),elbow:V(s*.62,2.35,0),wrist:V(s*.71,1.84,.025),hand:V(s*.74,1.64,.035),knee:V(s*.19,.91,.025),ankle:V(s*.21,.14,0)};return p;}
function rawPose(type='stand',t=0){const p=stand(),u=(1-Math.cos(t*Math.PI*2))/2,side=Math.floor(t)%2?1:-1;
 if(type==='squat'){p.hip.y-=.65*u;p.hip.z=-.5*u;p.shoulder.y-=.76*u;p.shoulder.z=-.12*u;p.head.y-=.78*u;p.head.z=.02*u;for(const s of [-1,1]){const a=p[s];a.hip.y=p.hip.y;a.hip.z=p.hip.z;a.shoulder.y-=.76*u;a.shoulder.z=-.12*u;a.knee.set(s*.3,.84-.10*u,.36*u);a.ankle.x=s*.32;a.elbow.set(s*.47,2.45-.55*u,.48*u);a.wrist.set(s*.40,2.2-.3*u,.88*u);a.hand.copy(a.wrist).add(V(0,-.13,.12));}}
 if(type==='calf'){for(const k of ['hip','shoulder','head'])p[k].y+=.18*u;for(const s of [-1,1])for(const v of Object.values(p[s]))v.y+=.18*u;p.footTilt=-.4*u;}
 if(type==='lateral'){const v=side*u;p.hip.set(v*.45,1.78-u*.38,-.23*u);p.shoulder.set(v*.42,2.97-u*.45,-.03*u);p.head.set(v*.42,3.38-u*.47,.02*u);for(const s of [-1,1]){const a=p[s],near=s===side;a.hip.copy(p.hip).add(V(s*.18,0,0));a.ankle.x=s*.78;a.knee.set(s*(near?.69:.52),.84-u*(near?.13:0),near?.29*u:0);a.shoulder.copy(p.shoulder).add(V(s*.45,-.04,0));a.elbow.copy(p.shoulder).add(V(s*.46,-.45,.27));a.wrist.copy(p.shoulder).add(V(s*.15,-.45,.65));a.hand.copy(a.wrist).add(V(-s*.08,0,.1));}}
 if(type==='wrist'){const a=p[-1],b=p[1];a.elbow.set(-.43,2.38,.04);const ang=1.1;a.wrist.copy(a.elbow).add(V(0,-Math.cos(ang)*.51,Math.sin(ang)*.51));a.hand.copy(a.wrist).add(V(0,.02+u*.1,Math.sin(ang)*.16));b.elbow.set(.36,2.38,.25);b.wrist.copy(a.wrist).add(V(.06,.06,.01));b.hand.copy(a.hand).add(V(.04,.03,0));}
 if(type==='pushup'){p.hip.set(0,.62-.22*u,-.30);p.shoulder.set(0,.8-.43*u,.85);p.head.set(0,.82-.43*u,1.27);for(const s of [-1,1]){const a=p[s];a.hip.copy(p.hip).add(V(s*.18,0,0));a.shoulder.copy(p.shoulder).add(V(s*.43,0,0));a.elbow.set(s*(.43+.21*u),.43-.16*u,.72-.18*u);a.wrist.set(s*.46,.12,1.04);a.hand.set(s*.46,.10,1.23);a.knee.set(s*.2,.13,-.98);a.ankle.set(s*.2,.47,-1.63);}}
 if(type==='pulldown'){p.hip.set(0,.27,-.35);p.shoulder.set(0,.32,.8);p.head.set(0,.33,1.19);for(const s of [-1,1]){const a=p[s];a.hip.copy(p.hip).add(V(s*.18,0,0));a.shoulder.copy(p.shoulder).add(V(s*.43,0,0));a.elbow.set(s*(.51+.18*u),.35,1.35-.7*u);a.wrist.set(s*(.38+.32*u),.38,1.88-.72*u);a.hand.copy(a.wrist).add(V(0,0,.18));a.knee.set(s*.2,.19,-1.16);a.ankle.set(s*.21,.14,-1.91);}}
 if(type==='birddog'){p.hip.set(0,.93,-.45);p.shoulder.set(0,.99,.72);p.head.set(0,1.02,1.13);for(const s of [-1,1]){const a=p[s],arm=s===side?u:0,leg=s===-side?u:0;a.hip.copy(p.hip).add(V(s*.18,0,0));a.shoulder.copy(p.shoulder).add(V(s*.42,0,0));a.elbow.set(s*.43,.5+arm*.5,.74+arm*.55);a.wrist.set(s*.43,.12+arm*.88,.77+arm*1.02);a.hand.copy(a.wrist).add(V(0,-.02,.17));a.knee.set(s*.2,.15+leg*.80,-.47-leg*.75);a.ankle.set(s*.2,.13+leg*.8,-1.2-leg*.75);}}
 if(type==='deadbug'||type==='bridge'){const bridge=type==='bridge';p.twist=Math.PI;p.hip.set(0,.26+(bridge?.42*u:0),-.38);p.shoulder.set(0,.25,.77);p.head.set(0,.27,1.19);for(const s of [-1,1]){const a=p[s],arm=s===side?u:0,leg=s===-side?u:0;a.hip.copy(p.hip).add(V(s*.18,0,0));a.shoulder.copy(p.shoulder).add(V(s*.42,0,0));if(bridge){a.elbow.set(s*.48,.16,.2);a.wrist.set(s*.50,.13,-.30);a.hand.set(s*.5,.12,-.48);a.knee.set(s*.23,.91,-.83);a.ankle.set(s*.24,.15,-1.04);}else{a.elbow.set(s*.42,.83-.36*arm,.77+.45*arm);a.wrist.set(s*.42,1.34-.85*arm,.77+.95*arm);a.hand.copy(a.wrist).add(V(0,.16*(1-arm),.17*arm));a.knee.set(s*.2,1.07-.5*leg,-.4-.65*leg);a.ankle.set(s*.2,1.08-.85*leg,-1.16-.63*leg);}}}
 if(type==='sideplank'){p.twist=Math.PI/2;p.hip.set(0,.38+.24*u,-.35);p.shoulder.set(0,.53+.17*u,.79);p.head.set(0,.57+.17*u,1.20);for(const s of [-1,1]){const a=p[s];a.hip.set(0,p.hip.y+s*.16,-.35);a.shoulder.set(0,p.shoulder.y+s*.4,.79);a.knee.set(0,.15+(s+1)*.07,-1.1);a.ankle.set(-.6,.14+(s+1)*.07,-1.3);if(s===-1){a.elbow.set(0,.11,.77);a.wrist.set(-.5,.11,.80);a.hand.set(-.69,.11,.8);}else{a.elbow.set(0,1.3+.24*u,.45);a.wrist.set(0,1.01+.24*u,.05);a.hand.set(0,.87+.24*u,-.05);}}}
 return p;
}

export const lengths={upperArm:.57,forearm:.50,thigh:.86,shin:.80,spine:1.12};
const smooth=x=>{const v=T.MathUtils.clamp(x,0,1);return v*v*(3-2*v);};
export function cycle(time,type){
 const t=((time%1)+1)%1;
 if(['sideplank','plank','leghold'].includes(type)){
  const phase=t<.12?0:t<.28?1:t<.82?2:3;
  return {phase,amount:t<.12?0:t<.28?smooth((t-.12)/.16):t<.82?1:1-smooth((t-.82)/.18),fraction:t};
 }
 const phase=t<.12?0:t<.44?1:t<.58?2:3;
 return {phase,amount:t<.12?0:t<.44?smooth((t-.12)/.32):t<.58?1:1-smooth((t-.58)/.42),fraction:t};
}
// Analytic two-bone IK preserves segment lengths throughout every movement.
// The hint chooses a physiological bend direction; unreachable targets are clamped.
export function solveLimb(start,target,hint,a,b){
 const axis=target.clone().sub(start),d=T.MathUtils.clamp(axis.length(),Math.abs(a-b)+.00001,a+b-.00001);axis.normalize();
 const end=start.clone().addScaledVector(axis,d),along=(a*a-b*b+d*d)/(2*d);
 let bend=hint.clone().sub(start);bend.addScaledVector(axis,-bend.dot(axis));
 if(bend.lengthSq()<1e-8){bend=V(0,0,1).addScaledVector(axis,-axis.z);if(bend.lengthSq()<1e-8)bend=V(1,0,0).addScaledVector(axis,-axis.x);}
 bend.normalize();return {joint:start.clone().addScaledVector(axis,along).addScaledVector(bend,Math.sqrt(Math.max(0,a*a-along*along))),end};
}
export function pose(type='stand',time=0,transition=true){
 const {amount:u}=cycle(time,type);const rawTime=Math.acos(1-2*u)/(Math.PI*2)+Math.floor(time);let p=rawPose(type,rawTime);
 if(type==='stand'){p.hip.y=1.76;}
 if(type==='legcurl'||type==='leghold'){
  // The right palm follows the underside of the same thigh. There is no
  // across-body arm swap; a set ends before the user changes sides.
  p.hip.set(0,1.02,0);p.shoulder.copy(p.hip).add(V(0,Math.cos(.72),Math.sin(.72)).multiplyScalar(lengths.spine));
  for(const s of [-1,1]){
   const a=p[s],theta=s===1?.04+.32*u:-.1165;
   a.knee.set(s*.16,1.02+lengths.thigh*Math.sin(theta),lengths.thigh*Math.cos(theta));
   a.ankle.copy(a.knee).add(V(0,-lengths.shin,0));
   if(s===1){
    a.hand.copy(a.knee).add(V(0,-.16,-.16));
    a.wrist.copy(a.hand).add(V(.18,-.015,-.059));
    a.elbow.set(.55,1.35,.35);
   }else{
    a.hand.copy(a.knee).add(V(-.08,.16,-.16));
    a.wrist.copy(a.hand).add(V(-.18,.015,-.059));
    a.elbow.set(-.60,1.38,.45);
   }
  }
  p.handFront={1:V(0,1,0),'-1':V(0,-1,0)};
 }

 if(type==='squat'){
  p.hip.set(0,1.76-.62*u,-.40*u);p.shoulder.copy(p.hip).add(V(0,Math.cos(.08+.36*u),Math.sin(.08+.36*u)).multiplyScalar(lengths.spine));
  for(const s of [-1,1]){p[s].ankle.set(s*.30,.12,0);p[s].knee.set(s*.28,.90-.18*u,.45*u);p[s].wrist.copy(p.shoulder).add(V(s*.28,-.16,.85));p[s].elbow.copy(p.shoulder).add(V(s*.4,-.36,.4));p[s].hand.copy(p[s].wrist).add(V(0,0,.18));}
 }
 if(type==='pushup'||type==='fullpushup'||type==='plank'){
  const full=type!=='pushup',alpha=type==='plank'?Math.asin(.39/2.78):full?.318-.104*u:.56-.24*u,axis=V(0,Math.sin(alpha),Math.cos(alpha)),anchor=V(0,full?.30:.12,full?-1.78:-.55);
  p.hip.copy(anchor).addScaledVector(axis,full?1.66:.86);p.shoulder.copy(p.hip).addScaledVector(axis,lengths.spine);
  for(const s of [-1,1]){const a=p[s];a.ankle.set(s*.18,full?.30:.44,full?-1.78:-1.27);a.knee.copy(anchor).add(V(s*.18,0,0));a.wrist.set(s*.43,.10,.89);a.elbow.set(s*(.48+.12*u),.35,.58);a.hand.set(s*.43,.085,1.08);}
  if(type==='plank'){for(const s of [-1,1]){p[s].wrist.set(s*.39,.12,1.50);p[s].elbow.set(s*.39,.12,1.0);p[s].hand.set(s*.39,.12,1.69);}}
 }
 if(type==='reverse'){
  const s=Math.floor(time)%2?-1:1;
  p.hip.set(0,1.76-.55*u,-.12*u);p.shoulder.copy(p.hip).add(V(0,1.12,.06));
  for(const k of [-1,1]){const a=p[k];a.ankle.set(k*.20,.12+(k===s?.14*u:0),k===s?-1.0*u:.03);a.knee.set(k*.20,k===s?.89-.61*u:.89-.08*u,k===s?-.5*u:.40*u);a.elbow.copy(p.shoulder).add(V(k*.42,-.4,.25));a.wrist.copy(p.shoulder).add(V(k*.16,-.40,.63));a.hand.copy(a.wrist).add(V(-k*.04,.04,.16));}
 }
 if(type==='sideplank'){
  // Isometric hold: grounded forearm and knees, with a straight shoulder–hip–knee line.
  const alpha=Math.atan(.23/1.98)+Math.asin(.57/Math.hypot(1.98,.23)),up=V(0,Math.sin(alpha),Math.cos(alpha)),right=V(0,Math.cos(alpha),-Math.sin(alpha)),k=V(0,.12,-.9);
  p.hip.copy(k).addScaledVector(up,.86).addScaledVector(right,.16);p.shoulder.copy(p.hip).addScaledVector(up,1.12);
  for(const s of [-1,1]){const a=p[s];a.shoulder.copy(p.shoulder).addScaledVector(right,s*.39);a.knee.copy(k).addScaledVector(right,(s+1)*.16);a.ankle.copy(a.knee).add(V(-.8,0,0));if(s===-1){a.elbow.copy(a.shoulder).add(V(0,-.57,0));a.wrist.copy(a.elbow).add(V(.5,0,0));a.hand.copy(a.wrist).add(V(.19,0,0));}else{a.elbow.copy(a.shoulder).add(V(.1,-.22,-.47));a.wrist.copy(p.hip).addScaledVector(right,.22).add(V(.12,0,0));a.hand.copy(a.wrist).add(V(0,-.08,-.17));}}
 }
 if(type==='bridge'){
  p.shoulder.set(0,.25,.77);p.hip.set(0,.25+.38*u,.77-Math.sqrt(lengths.spine**2-(.38*u)**2));
  for(const s of [-1,1]){p[s].ankle.set(s*.22,.12,-1.10);p[s].knee.set(s*.22,.92,-1.1);}
 }
 if(type==='birddog'){
  p.hip.set(0,.98,-.45);p.shoulder.set(0,1.17,.654);const side=Math.floor(time)%2?1:-1;
  for(const s of [-1,1]){const a=p[s],ar=s===side?u:0,le=s===-side?u:0;a.wrist.set(s*.39,.10+1.07*ar,.654+1.065*ar);a.elbow.set(s*.39,.62+.55*ar,.654+.56*ar);a.hand.copy(a.wrist).add(V(0,0,.19));a.knee.set(s*.16,.12+.72*le,-.45-.84*le);a.ankle.set(s*.16,.12+.58*le,-1.25-.84*le);}
 }
 if(type==='crunch'||type==='legraise'){
  p.hip.set(0,.24,-.38);p.shoulder.set(0,.24,.74);p.spineBend=type==='crunch'?.32*u:0;
  for(const k of [-1,1]){const a=p[k];
   if(type==='crunch'){a.ankle.set(k*.21,.12,-1.13);a.knee.set(k*.21,.92,-1.05);a.elbow.set(k*.48,.37,.18);a.wrist.set(k*.20,.48,.44);a.hand.copy(a.wrist).add(V(-k*.12,0,.10));}
   else {const theta=.30+1.24*u;a.ankle.set(k*.16,.24+1.655*Math.sin(theta),-.38-1.655*Math.cos(theta));a.knee.set(k*.16,.24+.86*Math.sin(theta)+.02,-.38-.86*Math.cos(theta));a.elbow.set(k*.43,.15,.22);a.wrist.set(k*.45,.13,-.27);a.hand.copy(a.wrist).add(V(0,0,-.19));}
  }
 }
 if(type==='twist'){
  p.hip.set(0,.23,-.35);p.shoulder.copy(p.hip).add(V(0,1.04,-.416));p.chestTwist=(Math.floor(time)%2?-1:1)*.45*u;
  for(const k of [-1,1]){const a=p[k];a.ankle.set(k*.22,.12,.93);a.knee.set(k*.22,.78,.28);a.elbow.copy(p.shoulder).add(V(k*.39,-.38,.31));a.wrist.copy(p.shoulder).add(V(k*.10,-.28,.70));a.hand.copy(a.wrist).add(V(-k*.08,0,.10));}
 }
 if(type==='split'||type==='lunge'){
  const moving=type==='lunge',step=moving?u:1,lead=moving?(Math.floor(time)%2?-1:1):1;
  p.hip.set(0,(moving?1.76:1.48)-(moving?.66:.49)*u,moving?.45*u:.08);p.shoulder.copy(p.hip).add(V(0,1.12,.08));
  for(const k of [-1,1]){const a=p[k],front=k===lead;a.ankle.set(k*.20,front?.12:.12+.10*step,front?(moving?1.2*u:.72):(moving?0:-.62));a.knee.set(k*.20,front?.87-.10*u:.84-.59*u,front?(moving?1.25*u:.85):(moving?.65:-.26)*step);a.elbow.copy(p.shoulder).add(V(k*.40,-.44,.15));a.wrist.copy(p.shoulder).add(V(k*.16,-.4,.60));a.hand.copy(a.wrist).add(V(-k*.05,.02,.16));}
 }
 if(type==='pistol'){
  p.hip.set(.16,1.74-1.00*u,-.43*u);p.shoulder.copy(p.hip).add(V(0,Math.cos(.10+.58*u),Math.sin(.10+.58*u)).multiplyScalar(lengths.spine));
  for(const k of [-1,1]){const a=p[k];if(k===1){a.ankle.set(.32,.12,0);a.knee.set(.32,.90-.10*u,.35+.36*u);}else{const theta=.13+1.24*u;a.ankle.copy(p.hip).add(V(-.16,-1.65*Math.cos(theta),1.65*Math.sin(theta)));a.knee.copy(p.hip).add(V(-.16,-.86*Math.cos(theta),.86*Math.sin(theta)));}a.elbow.copy(p.shoulder).add(V(k*.39,-.14,.55));a.wrist.copy(p.shoulder).add(V(k*.28,-.18,1.0));a.hand.copy(a.wrist).add(V(0,0,.19));}
 }
 if(type==='calf'){p.footTilt=.4*u;for(const k of ['hip','shoulder','head'])p[k].y-=.08*u;for(const s of [-1,1])for(const v of Object.values(p[s]))v.y-=.08*u;}
 if(type==='toeraise')p.footTilt=-.35*u;
 p.footAngles={};
 for(const s of [-1,1]){
  if(['fullpushup','plank'].includes(type))p.footAngles[s]=[1.2,0,0];
  if(type==='pushup')p.footAngles[s]=[2.1,0,0];
  if(['pulldown','birddog'].includes(type))p.footAngles[s]=[Math.PI,0,0];
  if(['deadbug','legraise'].includes(type))p.footAngles[s]=[-Math.PI/2,0,0];
  if(type==='crunch')p.footAngles[s]=[0,Math.PI,0];
  if(type==='split'&&s===-1)p.footAngles[s]=[.65,0,0];
  if(type==='lunge'&&s!==(Math.floor(time)%2?-1:1))p.footAngles[s]=[.65*u,0,0];
  if(type==='pistol'&&s===-1)p.footAngles[s]=[-1.25*u,0,0];
  if(type==='bridge')p.footAngles[s]=[0,Math.PI,0];
  if(type==='reverse'&&s===(Math.floor(time)%2?-1:1))p.footAngles[s]=[.8*u,0,0];
 }
 const supine=['deadbug','bridge','crunch','legraise'].includes(type);
 if(supine)for(const s of [-1,1])for(const v of Object.values(p[s]))v.x*=-1;
 const up=p.shoulder.clone().sub(p.hip).normalize();
 p.shoulder.copy(p.hip).addScaledVector(up,lengths.spine);p.head.copy(p.shoulder).addScaledVector(up,.355);
 let right=type==='sideplank'?V(0,1,0):V(supine?-1:1,0,0);right.addScaledVector(up,-right.dot(up)).normalize();
 for(const s of [-1,1]){
  const a=p[s];a.hip.copy(p.hip).addScaledVector(right,s*.16);a.shoulder.copy(p.shoulder).addScaledVector(right,s*.39);
  const handDir=a.hand.clone().sub(a.wrist).normalize(),arm=solveLimb(a.shoulder,a.wrist,a.elbow,lengths.upperArm,lengths.forearm);
  a.elbow.copy(arm.joint);a.wrist.copy(arm.end);a.hand.copy(a.wrist).addScaledVector(handDir,.19);
  const leg=solveLimb(a.hip,a.ankle,a.knee,lengths.thigh,lengths.shin);a.knee.copy(leg.joint);a.ankle.copy(leg.end);
 }
 if(p.spineBend||p.chestTwist){
  const pivot=p.hip.clone().addScaledVector(up,.45),q=new T.Quaternion().setFromAxisAngle(right,p.spineBend||0),twist=new T.Quaternion().setFromAxisAngle(up,p.chestTwist||0);q.premultiply(twist);
  const rotate=v=>v.sub(pivot).applyQuaternion(q).add(pivot);
  p.chestCenter=rotate(p.shoulder.clone());rotate(p.head);
  for(const k of [-1,1])for(const key of ['shoulder','elbow','wrist','hand'])rotate(p[k][key]);
 }
 if(type==='wrist'){
  // Mirror the second repetition so both arms can be studied.
  if(Math.floor(time)%2){const left=p[-1],rightArm=p[1];p[-1]=rightArm;p[1]=left;for(const s of [-1,1])for(const v of Object.values(p[s]))v.x*=-1;}
 }
 if(transition&&type==='wrist'&&cycle(time,type).fraction>.88){
  const next=pose(type,Math.floor(time)+1,false),mix=smooth((cycle(time,type).fraction-.88)/.12);
  for(const s of [-1,1]){const a=p[s],b=next[s],target=a.wrist.clone().lerp(b.wrist,mix),hint=a.elbow.clone().lerp(b.elbow,mix),direction=a.hand.clone().sub(a.wrist).lerp(b.hand.clone().sub(b.wrist),mix).normalize(),arm=solveLimb(a.shoulder,target,hint,lengths.upperArm,lengths.forearm);a.elbow.copy(arm.joint);a.wrist.copy(arm.end);a.hand.copy(a.wrist).addScaledVector(direction,.19);}
 }
 return p;
}
export function jointAngle(a,b,c){const ab=a.clone().sub(b).normalize(),cb=c.clone().sub(b).normalize();return Math.round(T.MathUtils.radToDeg(Math.acos(T.MathUtils.clamp(ab.dot(cb),-1,1))));}
