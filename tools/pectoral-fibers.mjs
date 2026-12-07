// Registration of the three named pectoralis major portions in the Écorché rest pose.
// Atlas scale is two units per metre. Haładaj et al., Fig. 1, and Fung et al.
// describe a uniform clavicular portion over a segmented, converging sternal fan.
// https://doi.org/10.1155/2019/6212039 | https://pubmed.ncbi.nlm.nih.gov/19291757/
import {CatmullRomCurve3, Vector3} from '../dist/vendor/three.module.min.js';

// Each pair is the inferior/superior guide measured in oblique sections of the
// source mesh (height minus 0.30 × anterior depth). At the medial edge the
// guides continue past the cut contour, allowing successive fibers to attach
// along the clavicle or costal cartilages. At the humerus the sheet stays wide.
const portions = {
 clavicular: {
  code:91, vertical:-.45, qStart:-.05, qStep:.10, width:.09,
  guides:[[2.766,2.846],[2.741,2.828],[2.709,2.797],[2.682,2.752],[2.657,2.711],[2.613,2.670]],
  tendon:[.020,.036]
 },
 sternocostal: {
  code:92, vertical:0, qStart:-.14, qStep:.09, width:.29,
  guides:[[2.267,2.760],[2.308,2.754],[2.380,2.745],[2.481,2.731],[2.592,2.719],[2.647,2.708],[2.635,2.688]],
  tendon:[.080,.076]
 },
 abdominal: {
  code:93, vertical:.57, qStart:-.12, qStep:.10, width:.061,
  guides:[[2.240,2.306],[2.313,2.375],[2.390,2.438],[2.480,2.517],[2.576,2.604],[2.643,2.672],[2.685,2.716]],
  tendon:[.064,.075]
 }
};

// The source paints exposed tendon at BOTH ends. Isolate the humeral patch,
// then use the inferior and superior ends of its tinted vertices as landmarks.
// Huang et al. measured 9–19 mm of anterior clavicular tendon and 38–41 mm
// for the sternal tendon. The abdominal transition follows the deep sheet.
// https://pubmed.ncbi.nlm.nih.gov/32169467/ (Figs. 1–3).
function humeralFootprint({P,C}) {
 let maxX=0;
 for(let i=0;i<P.length;i+=3)maxX=Math.max(maxX,Math.abs(P[i]));
 const patch=[];
 for(let i=0;i<P.length;i+=3){
  if(Math.abs(P[i])>.76*maxX && C[i+1]>.50*C[i]){
   patch.push(new Vector3(Math.abs(P[i]), P[i+1], P[i+2]));
  }
 }
 if(patch.length<2)throw new Error('Cannot locate pectoral insertion in source vertex colors');
 patch.sort((a,b)=>a.y-b.y);
 const count=Math.max(1,Math.floor(.20*patch.length));
 const lower=new Vector3(),upper=new Vector3();
 for(let i=0;i<count;i++){
  lower.add(patch[i]);upper.add(patch[patch.length-1-i]);
 }
 return [lower.multiplyScalar(1/count), upper.multiplyScalar(1/count)];
}

export function pectoralFibers(s) {
 const part=/^(clavicular|sternocostal|abdominal) part of (?:left|right) pectoralis major$/i.exec(s.name);
 if(!part)return null;
 const spec=portions[part[1].toLowerCase()];
 const {vertical,qStart,qStep,guides,width,tendon}=spec;
 const curve=new CatmullRomCurve3(guides.map(([lo,hi])=>new Vector3(lo,hi,0)),false,'catmullrom');
 const range=qStep*(guides.length-1),axisLength=Math.hypot(1,.55,vertical);
 const referenceY=spec.code===91?2.75:2.5;
 const section=new Vector3();
 function longitudinal(x,y,z){return Math.abs(x)-.55*z+vertical*(y-referenceY);}
 function transverse(q,y,z){
  curve.getPoint(Math.max(0,Math.min(1,(q-qStart)/range)),section);
  return width*(y-.30*z-section.x)/(section.y-section.x);
 }
 // Use the complete source to set the zero so different levels of detail
 // always sample the same texture phase.
 const {P}=s.data;
 let minU=Infinity,minQ=Infinity;
 for(let i=0;i<P.length;i+=3){
  const q=longitudinal(P[i],P[i+1],P[i+2]);
  minU=Math.min(minU,transverse(q,P[i+1],P[i+2])); minQ=Math.min(minQ,q);
 }
 const [lower,upper]=humeralFootprint(s.data);
 const axis=upper.clone().sub(lower),lengthSq=axis.lengthSq();
 const offset=new Vector3();
 return {
  code:spec.code,
  coordinates(positions){
   const uv=new Float32Array(positions.length/3*2);
   for(let i=0,j=0;i<positions.length;i+=3,j+=2){
    const q=longitudinal(positions[i],positions[i+1],positions[i+2]);
    uv[j]=Math.max(0, transverse(q,positions[i+1],positions[i+2])-minU);
    uv[j+1]=Math.max(0,q-minQ)/axisLength*.5;
   }
   return uv;
  },
  mask(x,y,z){
   offset.set(Math.abs(x),y,z).sub(lower);
   const height=Math.max(0,Math.min(1,offset.dot(axis)/Math.max(lengthSq,1e-10)));
   const distance=offset.addScaledVector(axis,-height).length();
   const length=tendon[0]+height*(tendon[1]-tendon[0]);
   // A short graded junction lets the existing source tint remain visible
   // between bundles where the attachment changes from muscle to tendon.
   const t=Math.max(0,Math.min(1,(length-distance)/(.48*length)));
   return .91*t*t*(3-2*t);
  }
 };
}
