// Bundle charts in atlas units (two per metre). Each outline is sampled
// on the named source mesh, including the curved tendon over the humeral head.
import {CatmullRomCurve3, MathUtils, Vector3} from '../dist/vendor/three.module.min.js';
import {section} from './anatomy-sections.mjs';

const codes = {
  'long head of biceps brachii': 140, 'short head of biceps brachii': 141,
  'brachialis': 142, 'coracobrachialis': 143,
  'long head of triceps brachii': 144, 'lateral head of triceps brachii': 145,
  'medial head of triceps brachii': 146, 'anconeus': 147
};
const clamp = x => MathUtils.clamp(x,0,1);
const ramp = (lo,hi,x) => MathUtils.smoothstep(x,lo,hi);

function measure(structure, code) {
  // The long head's proximal tendon crosses back over the shoulder.
  // An oblique slicing axis follows it continuously through that bend.
  const lean = code===140 ? .73 : .15;
  const up = Math.sqrt(1-lean*lean);
  const axis = new Vector3(-structure.side*lean,up,0);
  const {P} = structure.data;
  let low=Infinity,high=-Infinity;
  for(let i=0;i<P.length;i+=3){
    const h=axis.x*P[i]+up*P[i+1];
    low=Math.min(low,h); high=Math.max(high,h);
  }
  const length=high-low, centers=[], radii=[], divisions=24, margin=.008;
  const span=length*(1-2*margin);
  let arc=margin*length;
  for(let j=0;j<=divisions;j++){
    const cut=section(structure.data,axis,low+margin*length+span*j/divisions);
    let left=Infinity,right=-Infinity,back=Infinity,front=-Infinity;
    for(const p of cut){
      const w=up*structure.side*p.x+lean*p.y;
      left=Math.min(left,w); right=Math.max(right,w);
      back=Math.min(back,p.z); front=Math.max(front,p.z);
    }
    if(!cut.length)throw Error('Empty upper-arm cross-section in '+structure.name);
    const x=(left+right)/2,z=(back+front)/2;
    if(j)arc+=Math.hypot(x-centers[j-1].x,span/divisions,z-centers[j-1].z);
    centers.push(new Vector3(x,arc,z));
    radii.push(new Vector3((right-left)/2,0,(front-back)/2));
  }
  const tangents=centers.map((_,i)=>{
    const a=Math.max(0,i-1),b=Math.min(divisions,i+1);
    return new Vector3(centers[b].x-centers[a].x,span*(b-a)/divisions,
      centers[b].z-centers[a].z).normalize();
  });
  const axes=new CatmullRomCurve3(tangents,false,'catmullrom',.40);
  const tangent=new Vector3();
  const path=new CatmullRomCurve3(centers,false,'catmullrom',.40);
  const outline=new CatmullRomCurve3(radii,false,'catmullrom',.40);
  const center=new Vector3(),radius=new Vector3(),belly=outline.getPoint(.5);
  const total=arc+margin*length;
  return function locate(x,y,z){
    const sx=structure.side*x, height=(-lean*sx+up*y-low)/length;
    const station=(height-margin)/(1-2*margin);
    path.getPoint(clamp(station),center); outline.getPoint(clamp(station),radius);
    const w=up*sx+lean*y-center.x,d=z-center.z;
    axes.getPoint(clamp(station),tangent).normalize();
    // Project back onto the local course after taking an oblique slice. This
    // also steers the collagen highlight along the proximal biceps tendon as
    // it crosses the humeral head and bends down to its attachment.
    const arc=MathUtils.clamp(center.y+span*(station-clamp(station))+w*tangent.x+d*tangent.z,0,total);
    const wn=w/Math.max(.003,radius.x),dn=d/Math.max(.003,radius.z);
    // Partial width compensation lets fibers converge into the tendon while
    // keeping the surface from pinching all the grain into a single point.
    const widthScale=.74+.26*belly.x/Math.max(radius.x,.46*belly.x);
    const depthScale=.74+.26*belly.z/Math.max(radius.z,.46*belly.z);
    return {t:clamp(arc/total),arc,total,sx,y,w:w*widthScale,d:d*depthScale,wn,dn};
  };
}

function fiberField(code,p,cross) {
  const {t,arc:h,total:L,w,d,wn,dn}=p;
  let width=w, depth=d, along=h;
  switch(code){
    case 140:
    case 141: {
      // Dissected bundles approach the deep band between heads. On the long
      // head the shaft rotates externally between the elbow and radial tuberosity.
      // https://pmc.ncbi.nlm.nih.gov/articles/PMC4622363/ figures 2–5
      const sign=code===140?1:-1;
      width-=sign*.055*h;
      depth+=L*.055*t*(1-.5*t);
      if(code===140){
        const twist=.5*Math.PI*(1-ramp(.015,.18,t));
        const c=Math.cos(twist),s=Math.sin(twist);
        const u=c*width-s*depth;
        depth=s*width+c*depth;
        width=u;
      }
      break;
    }
    case 142: {
      // Leonello et al. found longitudinal fibers superficially and a
      // smaller oblique fan deep to them. The source has a single envelope.
      // https://pubmed.ncbi.nlm.nih.gov/17545433/
      const deep=ramp(-.25,.82,-dn-.23*wn);
      // Anchor this deviation in the center of the deep belly so its blend
      // with the superficial field remains smooth around the muscle margins.
      width+=deep*(h-.34*L)*(.34-.13*t);
      depth+=.075*h;
      break;
    }
    case 143:
      width-=.027*h;
      depth+=.033*h;
      break;
    case 144:
    case 145: {
      // Opposed slopes meet at the posterior central tendon: the long head is
      // medial and the lateral head approaches the same sheet from the outside.
      const long=code===144;
      width+=(long?.20:-.32)*L*(t-.40*t*t);
      depth+=L*(.23*t-.10*t*t);
      break;
    }
    case 146:
      width-=L*(.24*t-.10*t*t);
      depth+=L*(.27*t-.075*t*t);
      break;
    case 147: {
      // Fibers leave successive points along the anconeus tendon. The
      // proximal fibers are transverse, becoming oblique and then closer to
      // its axis distally. https://pmc.ncbi.nlm.nih.gov/articles/PMC9989790/
      const lateral=.82*w+.57*d, flank=-.57*w+.82*d;
      width=lateral-L*(.17*t+.33*t*t+.35*t**5);
      depth=flank-L*(.07*t+.09*t*t);
      along=h+.65*t*lateral;
      break;
    }
  }
  // Both transverse fields are centered away from the signed-UV boundary.
  return [.42+(cross?depth:width),Math.max(0,along*.5)];
}

function attachment(code,p){
  const {t,wn:w,dn:d,sx,y}=p;
  const distal=(end,fade)=>1-ramp(end,fade,t);
  switch(code){
    case 140:
    case 141:{
      const long=code===140;
      const inner=ramp(.05,.88,(long?-w:w)-.37*d);
      // The broad internal aponeurosis is deep. Only its exposed margin
      // catches light; the superficial belly continues into the junction.
      return Math.max(long?.96*distal(.133,.23):.70*distal(.023,.12),
        inner*(long?.66:.52)*distal(long?.23:.07,long?.39:.26),
        (long?.94:.76)*ramp(long?.66:.78,long?.78:.93,t));
    }
    case 142:
      return Math.max(.89*distal(.045,.15),.59*ramp(-.15,.70,-d)*distal(.12,.29));
    case 143:
      return Math.max(.40*distal(.022,.12),.71*ramp(.77,.96,t));
    case 144:
    case 145:{
      // Shared center in the source rest pose, from the olecranon up the
      // posterior arm between the long and lateral heads. Barco et al., fig. 3.
      // https://pmc.ncbi.nlm.nih.gov/articles/PMC6340860/
      const center=.418-.12*(y-2.22), halfWidth=.045-.026*ramp(.015,.45,t);
      const ribbon=1-ramp(.28,1.22,Math.abs(sx-center)/halfWidth);
      const back=ramp(-.17,.68,-d);
      return Math.max(.92*distal(.054,.15),.88*back*ribbon*distal(.20,.55),
        (code===144?.62:.37)*ramp(.86,.97,t));
    }
    case 146:
      // The dissected medial head has a muscular insertion almost to bone.
      return Math.max(.64*distal(.006,.041),.30*ramp(.87,.99,t));
    case 147:
      return Math.max(.66*ramp(.83,.99,t),.36*ramp(.16,.87,w)*ramp(.28,.72,t));
  }
}

export function upperArmFibers(structure){
  const name=structure.name.toLowerCase().replace(/\b(left|right) /,'');
  const code=codes[name];
  if(!code)return null;
  const locate=measure(structure,code);
  function chart(P,cross){
    const uv=new Float32Array(2*P.length/3);
    for(let i=0,j=0;i<P.length;i+=3,j+=2){
      const point=locate(P[i],P[i+1],P[i+2]);
      const [u,v]=fiberField(code,point,cross);
      uv[j]=u; uv[j+1]=v;
    }
    return uv;
  }
  return {code,coordinates:P=>chart(P,false),crossCoordinates:P=>chart(P,true),
    mask:(x,y,z)=>attachment(code,locate(x,y,z))};
}
