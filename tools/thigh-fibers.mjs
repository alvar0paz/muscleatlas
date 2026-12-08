// Surface reconstructions fitted separately to each named Écorché thigh mesh.
// +X is the left side of the body, +Z is anterior. Chart units are two per metre.
import {Box3, Vector3} from '../dist/vendor/three.module.min.js';
import {section} from './anatomy-sections.mjs';

// Transverse directions point along the medial/lateral and anterior/posterior
// run of the fascicles. Inclinations below are illustrative surface slopes.
// The profile smoothly varies between the distal and proximal stations.
const muscles = {
  'rectus femoris':      {code:100, across:[1,0],       distal:.18, proximal:.10},
  'vastus lateralis':    {code:101, across:[-.63,.78],  distal:.37, proximal:.20},
  'vastus medialis':     {code:102, across:[.64,.77],   distal:.91, proximal:.27},
  'vastus intermedius':  {code:103, across:[-.82,.57],  distal:.18, proximal:.09},
  'long head of biceps femoris':  {code:104, across:[.72,-.69], distal:.20, proximal:.13},
  'short head of biceps femoris': {code:105, across:[.76,-.65], distal:.33, proximal:.24},
  'semitendinosus':      {code:106, across:[.91,-.41],  distal:.038, proximal:.066},
  'semimembranosus':     {code:107, across:[-.63,.78],  distal:.32, proximal:.22},
  'adductor longus':     {code:108, across:[.71,-.70],  distal:.07, proximal:.14},
  'adductor brevis':     {code:109, across:[.79,-.61],  distal:.10, proximal:.18},
  'adductor magnus':     {code:110, across:[.82,-.57],  distal:.07, proximal:.40},
  'adductor minimus':    {code:111, across:[.93,-.37],  distal:.13, proximal:.22},
  'gracilis':            {code:112, across:[.17,.99],   distal:.014, proximal:.026},
  'sartorius':           {code:113, across:[.81,-.59],  distal:.015, proximal:.023},
  'pectineus':           {code:114, across:[.72,-.69],  distal:.065, proximal:.12}
};

const clamp = value => Math.min(1,Math.max(0,value));
function ramp(lo,hi,x) {
  const t=clamp((x-lo)/(hi-lo));
  return t*t*(3-2*t);
}

// Cubic interpolation through centers and widths measured on the actual mesh.
// This follows the curved course of the sartorius and the narrow hamstring
// tendons through a full orbit, including across the back of the knee.
function measureSections(s) {
  const bounds=s.bounds ?? new Box3().setFromArray(s.data.P);
  const lo=bounds.min.y,length=bounds.max.y-lo,up=new Vector3(0,1,0);
  const stations=[], divisions=14, margin=.012;
  for(let j=0;j<=divisions;j++){
    const f=margin+(1-2*margin)*j/divisions;
    const slice=section(s.data,up,lo+f*length);
    if(!slice.length) throw Error('Empty thigh cross-section: '+s.name);
    const box=new Box3().setFromPoints(slice);
    stations.push([(box.min.x+box.max.x)*.5*s.side,(box.min.z+box.max.z)*.5,
                   (box.max.x-box.min.x)*.5,(box.max.z-box.min.z)*.5]);
  }
  // Small local irregularities in a surface do not propagate into a sharp
  // turn in its fibers. Retain both tips measured in the source.
  const smooth=stations.map((s,i)=>i===0 || i===divisions ? s :
    s.map((x,k)=>(stations[i-1][k]+4*x+stations[i+1][k])/6));
  let arc=0;
  smooth.forEach((p,j)=>{
    if(j)arc+=Math.hypot(p[0]-smooth[j-1][0],length*(1-2*margin)/divisions,p[1]-smooth[j-1][1]);
    p.push(arc+margin*length);
  });
  const frame=new Float64Array(5);
  return {lo,length,at(t){
    const station=clamp((t-margin)/(1-2*margin))*divisions;
    const j=Math.min(divisions-1,Math.floor(station)), u=station-j;
    const a=smooth[Math.max(0,j-1)], b=smooth[j], c=smooth[j+1], d=smooth[Math.min(divisions,j+2)];
    for(let k=0;k<5;k++){
      frame[k]=b[k]+.5*u*((c[k]-a[k])+u*(2*a[k]-5*b[k]+4*c[k]-d[k]+u*(3*b[k]-3*c[k]+d[k]-a[k])));
    }
    // Preserve lengthwise coordinates beyond the outer sampled sections.
    if(t<margin)frame[4]=t*length;
    if(t>1-margin)frame[4]+=(t-1+margin)*length;
    return frame;
  }};
}

// Attachments on the SM and long biceps femoris have opposed epimuscular
// membranes; ST has a long cord-like distal tendon. Takeda et al., Figs. 1–3:
// https://doi.org/10.1111/joa.13860 . Vasti join the quadriceps mechanism on
// different sides: https://pmc.ncbi.nlm.nih.gov/articles/PMC5713709/ .
function attachment(code,t,x,z) {
  // x and z are signed positions within this muscle's own transverse section.
  // Taper sheets toward one face and let the margin fan across its breadth.
  const distal=(end,fade)=>1-ramp(end,fade,t);
  const proximal=(start,full)=>ramp(start,full,t);
  const facing=(axisX,axisZ)=>ramp(-.18,.70,x*axisX+z*axisZ);
  const edges=Math.min(1,x*x), distalFan=t+.075*edges;
  switch(code){
    case 100: // Distal posterior sheet, continuous with the broad quadriceps tendon.
      return Math.max(.88*distal(.135,.24),.66*facing(0,-1)*(1-ramp(.23,.66,distalFan)),
                      .51*facing(0,1)*proximal(.82,.97));
    case 101:return Math.max(.72*distal(.065,.15),.55*facing(-.40,.92)*(1-ramp(.12,.34,distalFan)));
    case 102:return Math.max(.66*distal(.035,.11),.45*facing(.60,.80)*(1-ramp(.07,.24,distalFan)));
    case 103:return Math.max(.79*distal(.10,.20),.65*facing(0,1)*(1-ramp(.20,.56,distalFan)));
    case 104:return Math.max(.88*distal(.064,.16),.65*facing(.31,-.95)*(1-ramp(.18,.59,distalFan)),
                             .56*facing(-.20,.98)*proximal(.61+.08*edges,.93));
    case 105:return .30*facing(.48,-.88)*distal(.055,.16);
    case 106:return Math.max(.87*distal(.25,.36),.44*facing(-.7,.71)*(1-ramp(.30,.49,distalFan)),
                             .32*proximal(.91,.99));
    case 107:return Math.max(.80*distal(.046,.14),.65*facing(-.64,.77)*(1-ramp(.21,.57,distalFan)),
                             .72*facing(.60,-.80)*proximal(.46+.14*edges,.80),.82*proximal(.90,.98));
    case 108:return Math.max(.54*facing(.70,-.71)*distal(.08,.25),.70*facing(-.20,.98)*proximal(.77,.96));
    case 110:return Math.max(.71*distal(.04,.12),.48*facing(-.64,-.77)*distal(.125,.27));
    case 112:return .84*distal(.20,.32);
    case 113:return Math.max(.76*distal(.105,.20),.53*proximal(.92,.99));
    default:return Math.max(.53*distal(.024,.105),.50*proximal(.90,.99));
  }
}

export function thighFibers(s) {
  const name=s.name.toLowerCase().replace(/\b(left|right) /,'');
  const spec=muscles[name];
  if(!spec)return null;
  const {code,across,distal,proximal}=spec;
  const profile=measureSections(s), {lo,length}=profile;
  const belly=profile.at(.52);
  const bellyRadius=Math.hypot(belly[2]*across[0],belly[3]*across[1]);
  const flankRadius=Math.hypot(belly[2]*across[1],belly[3]*across[0]);
  // Coordinate interpolation is also sampled on long source triangle edges.
  // Keep the same phase origin for the exercise and detailed bakes.
  function chart(x,y,z,out,i,flank) {
    const t=clamp((y-lo)/length), f=profile.at(t), dx=s.side*x-f[0], dz=z-f[1];
    out[i+1]=f[4]*.5;
    if(flank){
      // A projection along the orthogonal transverse axis is well resolved
      // on the flanks, where the primary width projection becomes tangent
      // to the surface normal. Preserve the measured path of the belly;
      // the rectus direct head also sweeps posteriorly as it descends.
      const transverse=-across[1]*dx+across[0]*dz;
      const radius=Math.hypot(f[2]*across[1],f[3]*across[0]);
      const scale=.88+.12*flankRadius/Math.max(radius,.45*flankRadius);
      const sagittalDrift=code===100 ? -.095 : 0;
      out[i]=transverse*scale+sagittalDrift*length*t;
      return;
    }
    const transverse=across[0]*dx+across[1]*dz;
    // Partial width compensation fans the grain in and out of tapered bellies.
    const radius=Math.hypot(f[2]*across[0],f[3]*across[1]);
    const widthScale=.78+.22*bellyRadius/Math.max(radius,.40*bellyRadius);
    let u=transverse*widthScale;
    // Integral of the local inclination, in atlas units. Level curves of u
    // supply the long tangent of each bundle, so the sign matters on the vasti.
    if(code===102)u+=length*(proximal*t+(distal-proximal)*(1-(1-t)**4)/4);
    else if(code===100){
      // Fibers leave both sides of the deep central aponeurosis. Its anterior
      // prominence varies along the muscle; rounding the central line prevents
      // a row of sharp chevrons over the superficial direct head.
      // Hasselman et al.: https://doi.org/10.1177/036354659502300421
      u=Math.hypot(dx-.18*dz,.64*dz,.007)*widthScale+.19*dz+
        length*(distal*t+.5*(proximal-distal)*t*t);
    }else if(code===110){
      // Broad proximal adductor sheet blends into the steep, posteromedial
      // ischiocondylar fibers. The separate minimus keeps its own chart.
      // Takizawa et al.: https://doi.org/10.1111/j.1600-0838.2012.01466.x
      const anterior=ramp(-1,.7,dz/Math.max(.014,f[3]));
      u+=length*(distal*t+(proximal-distal)*(.22+.78*anterior)*t*t/2);
    }else u+=length*(distal*t+(proximal-distal)*t*t/2);
    out[i]=u;
  }
  const sample=[0,0], {P}=s.data;
  function chartFunction(flank){
    let minU=Infinity;
    for(let k=0;k<P.length;k+=3){
      chart(P[k],P[k+1],P[k+2],sample,0,flank);
      minU=Math.min(minU,sample[0]);
    }
    return positions=>{
      const uv=new Float32Array(positions.length/3*2);
      for(let k=0,i=0;k<positions.length;k+=3,i+=2){
        chart(positions[k],positions[k+1],positions[k+2],uv,i,flank);
        uv[i]=Math.max(0,.006+uv[i]-minU);
      }
      return uv;
    };
  }
  return {code,coordinates:chartFunction(false),crossCoordinates:chartFunction(true),mask(x,y,z){
    const t=clamp((y-lo)/length),f=profile.at(t);
    return attachment(code,t,(s.side*x-f[0])/Math.max(.005,f[2]),(z-f[1])/Math.max(.005,f[3]));
  }};
}
