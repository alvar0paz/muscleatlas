// Surface charts fitted to the named structures in the Écorché source. X is
// mirrored to the radial side; y rises toward the elbow and +z is anterior.
import {Box3, Vector3} from '../dist/vendor/three.module.min.js';
import {section} from './anatomy-sections.mjs';
import {distalTendonMask} from './hand-material.mjs';

const muscles = {
  // [code, direction across belly in the XZ plane (degrees), tangent of
  // surface pennation]. The same physical units are used for all charts.
  'brachioradialis': [160, -64, .031],
  'humeral head of pronator teres': [161, -16, .24],
  'ulnar head of pronator teres': [162, -35, .16],
  'pronator quadratus': [163, 0, 0],
  'supinator': [164, 0, 0],
  'flexor carpi radialis': [165, -16, .24],
  'humeral head of flexor carpi ulnaris': [166, 53, .30],
  'ulnar head of flexor carpi ulnaris': [167, 64, .27],
  'palmaris longus': [168, 9, .075],
  'flexor digitorum superficialis': [169, 4, .15],
  'flexor digitorum superficialis (2)': [170, -6, -.14],
  'flexor digitorum profundus': [171, 15, .13],
  'flexor pollicis longus': [172, -23, .13],
  'extensor carpi radialis longus': [173, 61, -.12],
  'extensor carpi radialis brevis': [174, 44, .24],
  'extensor carpi ulnaris': [175, -26, .24],
  'extensor carpi ulnaris (2)': [176, -36, .19],
  'extensor digitorum': [177, 16, -.13],
  'extensor digiti minimi': [178, -20, -.13],
  'extensor indicis': [179, -33, -.12],
  'abductor pollicis longus': [180, 45, -.17],
  'extensor pollicis brevis': [181, 48, .13],
  'extensor pollicis longus': [182, 33, .11],
  'abductor pollicis brevis': [183, 40, .14]
};
const radial = new Vector3(1,0,0), up = new Vector3(0,1,0);
const clamp = value => Math.max(0,Math.min(1,value));
const mix = (a,b,t) => a+(b-a)*t;
function smooth(lo,hi,x) {
  const t=clamp((x-lo)/(hi-lo));
  return t*t*(3-2*t);
}

// The section routine returns the two endpoints of each intersected triangle.
// Reassemble individual loops below the wrist so each digital tendon can
// follow its own digit after fanning away from the common muscle belly.
function branchCenters(points,side) {
  const labels=new Map(), groups=[];
  const key=p=>Math.round(p.x*1e6)+','+Math.round(p.z*1e6);
  function root(i) {
    while(groups[i].parent!==i)i=groups[i].parent;
    return i;
  }
  for(let i=0;i<points.length;i+=2){
    const a=points[i],b=points[i+1],ka=key(a),kb=key(b);
    let id=labels.get(ka)??labels.get(kb)??groups.length;
    if(id===groups.length)groups.push({parent:id,points:[]});
    id=root(id);
    if(labels.has(kb)){
      const other=root(labels.get(kb));
      if(other!==id){groups[id].points.push(...groups[other].points);groups[other].parent=id;}
    }
    labels.set(ka,id);labels.set(kb,id);
    groups[id].points.push(a,b);
  }
  return groups.filter((g,i)=>g.parent===i).map(g=>{
    const c=new Box3().setFromPoints(g.points).getCenter(new Vector3());
    return [side*c.x,c.z];
  });
}

function nearest(points,x,z) {
  let best=points[0],min=Infinity;
  for(const p of points){
    const d=(p[0]-x)**2+(p[1]-z)**2;
    if(d<min){best=p;min=d;}
  }
  return best;
}

function sampleSections(s,bounds,angle,digital,distal) {
  const lo=bounds.min.y, length=bounds.max.y-lo,margin=.009;
  const ca=Math.cos(angle),sa=Math.sin(angle),rows=[],branches=[];
  const count=digital?32:18,dy=length*(1-2*margin)/count;
  for(let i=0;i<=count;i++){
    const y=lo+margin*length+dy*i,cut=section(s.data,up,y);
    if(!cut.length)throw Error('Missing forearm cross-section in '+s.name+' at '+y);
    const whole=new Box3().setFromPoints(cut),c=whole.getCenter(new Vector3());
    let minW=Infinity,maxW=-Infinity,minD=Infinity,maxD=-Infinity;
    for(const p of cut){
      const dx=s.side*(p.x-c.x),dz=p.z-c.z,w=ca*dx+sa*dz,d=-sa*dx+ca*dz;
      minW=Math.min(w,minW);maxW=Math.max(w,maxW);minD=Math.min(d,minD);maxD=Math.max(d,maxD);
    }
    rows.push([s.side*c.x,c.z,(maxW-minW)/2,(maxD-minD)/2,0,0]);
    branches.push(digital && y<1.79 ? branchCenters(cut,s.side) : [[s.side*c.x,c.z]]);
  }
  const curve=rows.map((r,i)=>r.map((v,j)=>
    i===0 || i===count ? v : (rows[i-1][j]+4*v+rows[i+1][j])/6));
  curve[0][4]=margin*length;
  for(let i=1;i<=count;i++){
    const prev=curve[i-1],r=curve[i],y=lo+margin*length+dy*(i-.5);
    const ds=Math.hypot(r[0]-prev[0],dy,r[1]-prev[1]);
    r[4]=prev[4]+ds;
    // Integrate inclination along contractile tissue only. A cord below the
    // myotendinous transition carries parallel longitudinal collagen.
    const belly=1-distal(s.side*.5*(r[0]+prev[0]),y,.5*(r[1]+prev[1]));
    r[5]=prev[5]+ds*belly;
  }
  const frame=new Float64Array(6);
  return function at(x,y,z){
    const station=count*clamp(((y-lo)/length-margin)/(1-2*margin));
    const i=Math.min(count-1,Math.floor(station)),f=station-i;
    const a=curve[Math.max(0,i-1)],b=curve[i],c=curve[i+1],d=curve[Math.min(count,i+2)];
    for(let k=0;k<6;k++){
      frame[k]=b[k]+.5*f*(c[k]-a[k]+f*(2*a[k]-5*b[k]+4*c[k]-d[k]+f*(3*b[k]-3*c[k]+d[k]-a[k])));
    }
    if(digital && y<1.78){
      const near=1-smooth(1.72,1.78,y);
      const p=nearest(branches[i],x,z),q=nearest(branches[i+1],x,z);
      frame[0]=mix(frame[0],mix(p[0],q[0],f),near);
      frame[1]=mix(frame[1],mix(p[1],q[1],f),near);
    }
    if(y<lo+margin*length)frame[4]=y-lo;
    if(y>lo+(1-margin)*length)frame[4]+=y-lo-(1-margin)*length;
    return frame;
  };
}

// Midline of the proximal radius in this atlas, from transverse bone sections.
// The angular branch cut faces the ulna, outside the muscle's scanned envelope.
const radiusCenter=[
  [2.022,.4930,.0122],[2.048,.4880,.0082],[2.080,.4817,.0073],
  [2.116,.4757,.0061],[2.145,.4687,.0048],[2.170,.4643,.0006],
  [2.196,.4621,-.0113],[2.209,.4615,-.0158],[2.222,.4627,-.0123],
  [2.245,.4573,-.0190],[2.276,.4515,-.0265]
];
function supinatorChart(x,y,z,out) {
  let i=0;
  while(i<radiusCenter.length-2 && y>radiusCenter[i+1][0])i++;
  const a=radiusCenter[i],b=radiusCenter[i+1],f=clamp((y-a[0])/(b[0]-a[0]));
  const dx=x-mix(a[1],b[1],f),dz=z-mix(a[2],b[2],f);
  // Unroll the radial surface before applying the spiral. A constant screen-
  // or body-space diagonal would reverse on the back of this curved sheet.
  const around=.028*Math.atan2(dz,dx),along=y-2.02;
  const lateral=smooth(.008,.043,Math.hypot(dx,dz));
  const pitch=mix(1.08,.75,lateral);
  out[0]=.27+around+pitch*along;
  out[1]=.27+Math.hypot(dx,dz)+.13*(around+pitch*along);
  out[2]=.50*(.12+.82*along-.57*around);
}

function quadratusChart(s,bounds) {
  // Follow the ulna-to-radius direction on both faces of this short plate.
  // Measure an oblique transverse axis in the local distal forearm frame.
  // Johnson and Shrewsbury, 15 forearm dissections: https://pubmed.ncbi.nlm.nih.gov/1018088/
  const c=bounds.getCenter(new Vector3()),cx=s.side*c.x;
  const cut=section(s.data,radial,s.side*cx),mid=new Box3().setFromPoints(cut).getCenter(new Vector3());
  return (x,y,z,out)=>{
    const dx=x-cx,h=y-mid.y,d=z-mid.z+.35*h;
    const deep=1-smooth(-.009,.009,d);
    out[0]=.27+h-dx*(.13-.32*deep);
    out[1]=.27+d-.06*dx;
    out[2]=.50*(.12+dx+.15*h-.05*d);
  };
}

// Li et al., Figs. 4–7, serial dissection and 3D digitization, including
// brachioradialis, FCU, FDP, EPL, pronator teres and supinator:
// https://doi.org/10.1080/21681163.2013.868779
// Liu et al., Fig. 1, dissection of central tendon compartments in FCR,
// FCU, ECU and ECRB: https://doi.org/10.1111/joa.12193
export function forearmFibers(s) {
  const name=s.name.toLowerCase().replace(/\b(left|right) /,'');
  const spec=muscles[name];
  if(!spec)return null;
  const [code,degrees,pitch]=spec,angle=degrees*Math.PI/180;
  const ca=Math.cos(angle),sa=Math.sin(angle);
  const bounds=s.bounds??new Box3().setFromArray(s.data.P);
  const lo=bounds.min.y,length=bounds.max.y-lo;
  const wristMask=distalTendonMask(s.name,code===168?8:1);
  function distal(x,y,z) {
    if(wristMask)return wristMask(x,y,z);
    if(code===160)return .94*(1-smooth(1.946,2.048,y));
    if(code===161 || code===162)return .76*(1-smooth(.06,.21,(y-lo)/length));
    return 0;
  }
  const digital=code===168 || code===169 || code===171 || code===177;
  const at=sampleSections(s,bounds,angle,digital,distal);
  const thenar=code===183;
  const special=code===163?quadratusChart(s,bounds):code===164?supinatorChart:null;
  const sample=new Float64Array(3);
  function layout(x,y,z,out) {
    if(special){special(s.side*x,y,z,out);return;}
    const sx=s.side*x,frame=at(sx,y,z),dx=sx-frame[0],dz=z-frame[1];
    const w=dx*ca+dz*sa,d=-dx*sa+dz*ca;
    const t=clamp((y-lo)/length), distalValue=distal(x,y,z),belly=1-distalValue;
    const along=frame[5],flankDrift=code===161?-.11:code===162?.10:pitch*.24;
    let width=w,slope=pitch;
    if(code===165 || code===174 || code===175 || code===176 || code===166 || code===167){
      // A rounded mid-belly transition leads to the central distal tendon.
      // FCU's distal region is unipennate, with larger local inclination.
      const fcu=code===166||code===167;
      const bipennation=belly*(fcu?smooth(.38,.65,t):1);
      const soft=Math.max(.0023,.27*frame[2]),midline=w+.16*d;
      width=mix(w,Math.hypot(midline,soft)-soft+.09*d,bipennation);
      if(fcu)slope*=1.15-.20*t;
    }else if(code===169 || code===171 || code===177){
      // Short divergent terminal fascicles enter different digital tendons.
      // A shallow sweep retains the continuity of the broad parent belly.
      width+=belly*.23*Math.hypot(w,.007);
    }
    out[0]=.31+width+slope*along;
    out[1]=.31+d+flankDrift*along;
    out[2]=.5*frame[4];
  }
  function coordinates(P,cross){
    const result=new Float32Array(2*P.length/3);
    for(let i=0,j=0;i<P.length;i+=3,j+=2){
      layout(P[i],P[i+1],P[i+2],sample);
      result[j]=sample[cross?1:0];result[j+1]=sample[2];
    }
    return result;
  }
  function mask(x,y,z) {
    const t=clamp((y-lo)/length),sx=s.side*x,f=at(sx,y,z);
    const dx=ca*(sx-f[0])+sa*(z-f[1]),dz=-sa*(sx-f[0])+ca*(z-f[1]);
    const w=dx/Math.max(.003,f[2]),d=dz/Math.max(.003,f[3]);
    if(code===163)return .48*smooth(.52,1.02,Math.abs(w))*(.65+.35*smooth(-.4,.8,d));
    if(code===164)return .48*smooth(.74,.99,t)*smooth(-.35,.75,-d);
    const cord=distal(x,y,z);
    if(thenar)return Math.max(.55*(1-smooth(.045,.17,t)),.23*smooth(.83,1,t));
    const proximal=.34*smooth(.85,1,t);
    if(code===160)return Math.max(cord,.56*(1-smooth(.32,.59,t))*smooth(.12,.90,d),proximal);
    if(code===161 || code===162)return Math.max(cord,.55*(1-smooth(.14,.49,t))*smooth(-.12,.8,w),proximal);
    // Taper the visible margin of the distal sheet up one face, preserving the
    // full thickness of the free cord. The original per-muscle wrist junction
    // and the hand's palmar aponeurosis continue across the crease.
    const extensor=code>=173;
    const face=extensor?-d:d;
    const tongue=(1-smooth(.10,.94,Math.abs(w+.16*d)))*smooth(-.24,.65,face);
    const reach=code===168?.21:code===174||code===175||code===165?.59:.43;
    return Math.max(cord,reach*tongue*(1-smooth(.46,.80,t)),proximal);
  }
  return {code,coordinates:P=>coordinates(P,false),crossCoordinates:P=>coordinates(P,true),mask};
}
