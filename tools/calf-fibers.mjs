// Inside each gastrocnemius head, fascicles meet the tendon plate at angles
// that vary with position along the belly.
// Huijing (1985), https://doi.org/10.1159/000146047
// The soleus has a posterior sheet and anterior fibers attaching to a median
// septum. Bolsterlee et al., cadaver digitizations and images, Figs. 1–2:
// https://doi.org/10.7717/peerj.4610
import {Box3, MathUtils, Vector3} from '../dist/vendor/three.module.min.js';
import {section} from './anatomy-sections.mjs';
import {footTissue} from './foot-material.mjs';

const clamp=(x,lo,hi)=>MathUtils.clamp(x,lo,hi);
const smooth=(lo,hi,x)=>MathUtils.smoothstep(x,lo,hi);
const vertical=new Vector3(0,1,0);

// Local mediolateral and anterior axes follow the turned-out foot. Cross
// sections are taken separately on each head, preserving their different
// footprints, the longer medial belly and the short curved plantaris belly.
function sectionProfile(structure,low,length){
  const rows=[];
  for(let i=0;i<=8;i++){
    const station=.012+.976*i/8;
    const cut=section(structure.data,vertical,low+station*length);
    let minW=Infinity,maxW=-Infinity,minD=Infinity,maxD=-Infinity;
    for(const p of cut){
      const x=structure.side*p.x, w=.90*x-.436*p.z, d=.436*x+.90*p.z;
      minW=Math.min(minW,w);maxW=Math.max(maxW,w);
      minD=Math.min(minD,d);maxD=Math.max(maxD,d);
    }
    rows.push([(minW+maxW)/2,(minD+maxD)/2,(maxW-minW)/2,(maxD-minD)/2]);
  }
  return function sample(t,col){
    const s=clamp((t-.012)*8/.976,0,8),i=Math.min(7,Math.floor(s)),f=s-i;
    const a=rows[Math.max(0,i-1)][col],b=rows[i][col],c=rows[i+1][col],d=rows[Math.min(8,i+2)][col];
    return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*b-3*c+d-a)));
  };
}

export function calfFibers(s){
  const name=s.name.toLowerCase();
  const code=/^medial head of (left|right) gastrocnemius$/.test(name)?130:
    /^lateral head of (left|right) gastrocnemius$/.test(name)?131:
    /^(left|right) soleus$/.test(name)?132:
    /^(left|right) plantaris$/.test(name)?133:0;
  if(!code)return null;
  const bounds=s.bounds??new Box3().setFromArray(s.data.P);
  const low=bounds.min.y, length=bounds.max.y-low, sample=sectionProfile(s,low,length);
  const plantaris=code===133?footTissue({...s,part:'shin',tissue:'muscle'}):null;
  function chart(P,cross){
    const uv=new Float32Array(P.length/3*2);
    for(let i=0,j=0;i<P.length;i+=3,j+=2){
      const y=P[i+1],t=clamp((y-low)/length,0,1),x=P[i]*s.side,z=P[i+2];
      const w=.90*x-.436*z-sample(t,0),d=.436*x+.90*z-sample(t,1);
      const h=y-low;
      let u;
      if(code===132){
        // A smooth radial field in the anterior compartment leads into the
        // septum. The posterior field crosses the belly toward the Achilles
        // sheet. The surfaces blend around its margins without an etched seam.
        const depth=d/Math.max(.016,sample(t,3));
        const anterior=smooth(-.18,.69,depth);
        const septum=w+.010-.017*t;
        const fan=Math.hypot(septum,.016)-.36*h;
        const posterior=.95*w+.30*d-.16*h+.014*length*Math.sin(Math.PI*t);
        u=MathUtils.lerp(posterior,fan+.20*h-.026,anterior);
        if(cross){
          // Viewed edge-on the deep septum can collapse in the first chart.
          // Radial fibers descend to the posterior sheet on this sagittal view.
          u=.93*d-.18*w-h*(.20+.055*t);
        }
      }else if(code===133){
        // Grain turns with the slender belly and follows its long medial cord.
        u=cross ? .87*d-.50*w+.07*length*Math.max(0,t-.70)
                : .87*w+.50*d-.10*length*Math.max(0,t-.70);
      }else{
        const medial=code===130;
        // Increasing tilt toward the distal plate follows the measured
        // regional variation. The two heads approach from different sides.
        const drift=h*(medial?.19:-.14)+(medial?-.055:.042)*h*h/length;
        u=cross ? (medial?.90:.96)*d-(medial?.41:-.27)*w+h*(.26-.07*t)
                : (medial?.90:.96)*w+(medial?.41:-.27)*d+drift;
      }
      uv[j]=.36+u;
      uv[j+1]=.5*h;
    }
    return uv;
  }
  function mask(x,y,z){
    const t=clamp((y-low)/length,0,1),sx=x*s.side;
    const w=(.90*sx-.436*z-sample(t,0))/Math.max(.009,sample(t,2));
    const d=(.436*sx+.90*z-sample(t,1))/Math.max(.009,sample(t,3));
    if(code===133)return plantaris.mask(x,y,z);
    // Distinct apposed sheets unite above the free Achilles. The pale distal
    // transition climbs the deep face of gastrocnemius and the posterior face
    // of soleus. Its width and extent diminish toward the muscular margins.
    // Kinugasa et al., dissection, Fig. 1: https://doi.org/10.1002/phy2.147
    const face=code===132?-d:d;
    const sheet=smooth(-.12,.84,face)*(1-.67*smooth(.25,1.0,Math.abs(w)));
    const reach=code===132?.60:code===130?.52:.48;
    const end=1-smooth(.025,.14,t);
    const aponeurosis=sheet*(1-smooth(.08,reach,t));
    const origin=(code===130?.42:.25)*smooth(.82,.98,t)*smooth(-.2,.72,d);
    return Math.max(.92*end,.81*aponeurosis,origin);
  }
  return {code,coordinates:P=>chart(P,false),crossCoordinates:P=>chart(P,true),mask};
}
