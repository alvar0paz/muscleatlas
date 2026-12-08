// Distal and proximal limits of the muscle-to-tendon junction, in the rest
// frame of this specimen. Limits follow the rise in the named mesh's
// cross-sectional area sampled at 10 mm intervals along the lower leg.
const junctions = [
 ['extensor digitorum longus', .215, .335],
 ['extensor hallucis longus', .207, .293],
 ['flexor digitorum longus', .151, .263],
 ['flexor hallucis longus', .145, .242],
 ['tibialis anterior', .247, .358],
 ['tibialis posterior', .228, .339],
 ['fibularis longus', .267, .397],
 ['fibularis brevis', .134, .224],
 ['fibularis tertius', .126, .225],
 ['plantaris', .728, .832],
];
// Intrinsic muscles with a distinct distal tendon. These cross-sections were
// sampled along the long axis of the foot from the heel toward the toes.
const distalFoot = [
 ['extensor hallucis brevis', .106, .145],
 ['flexor digitorum brevis', .155, .209],
 ['abductor hallucis', .080, .124],
];
const lengthwise = (x,z) => .45 * (Math.abs(x)-.15) + .89 * z;
const smooth = t => { t=Math.max(0, Math.min(1,t)); return t*t*(3-2*t); };

// Small byte values occupy the unused interval below the first hand/face
// class. Long tendons share display primitives with other parts of the body.
export function footTissue(s) {
 if (s.tissue!=='muscle' || !['foot','shin'].includes(s.part)) return null;
 const name=s.name.toLowerCase();
 if (name.includes('calcaneal tendon')) return {code:8,mask:()=>1};
 for (const [part,low,high] of junctions) {
  if (name.includes(part)) return {code:4,mask:(x,y)=>smooth((high-y)/(high-low))};
 }
 for (const [part,low,high] of distalFoot) {
  if (name.includes(part)) return {code:4,mask:(x,y,z)=>smooth((lengthwise(x,z)-low)/(high-low))};
 }
 return s.part==='foot' ? {code:12} : null;
}

// Intersect the same source mesh at successive oblique planes. A plane cuts
// both the vertical ankle and the horizontal foot. Connected contours track
// individual slips as they diverge toward the toes. Their two transverse
// coordinates let the shader shade all sides without a texture seam.
export function tendonCoordinates({P,I}, vertices) {
 const across=[], depth=[], along=[];
 for (let i=0;i<P.length;i+=3) {
  const x=Math.abs(P[i])-.15, y=P[i+1], z=P[i+2], s=lengthwise(P[i],z);
  across.push(.89*x-.45*z); depth.push((s+y)*Math.SQRT1_2); along.push(s-y);
 }
 const spacing=.012, start=Math.floor(Math.min(...along)/spacing)*spacing;
 const count=1+Math.ceil((Math.max(...along)-start)/spacing);
 const slices=Array.from({length:count},()=>new Map());
 for (let k=0;k<I.length;k+=3) {
  const triangle=[I[k],I[k+1],I[k+2]];
  const lo=Math.min(...triangle.map(i=>along[i])), hi=Math.max(...triangle.map(i=>along[i]));
  for (let row=Math.max(0, Math.ceil((lo-start)/spacing)); row<count && start+row*spacing<hi; row++) {
   const s=start+row*spacing, nodes=[];
   for(let edge=0;edge<3;edge++) {
    const a=triangle[edge], b=triangle[(edge+1)%3];
    if((along[a]<=s)===(along[b]<=s))continue;
    const key=Math.min(a,b)+':'+Math.max(a,b);
    const slice=slices[row];
    if(!slice.has(key)) {
     const t=(s-along[a])/(along[b]-along[a]);
     slice.set(key,{u:across[a]+t*(across[b]-across[a]),v:depth[a]+t*(depth[b]-depth[a]),neighbors:[]});
    }
    nodes.push(slice.get(key));
   }
   if(nodes.length===2) {nodes[0].neighbors.push(nodes[1]); nodes[1].neighbors.push(nodes[0]);}
  }
 }
 const centers=slices.map(slice=>{
  const found=new Set(),result=[];
  for(const point of slice.values()) {
   if(found.has(point))continue;
   const queue=[point];found.add(point);
   let su=0,sv=0,perimeter=0;
   for(let i=0;i<queue.length;i++) {
    const p=queue[i];
    for(const q of p.neighbors) {
     const edge=Math.hypot(q.u-p.u,q.v-p.v);
     perimeter+=edge;su+=edge*(p.u+q.u)*.5;sv+=edge*(p.v+q.v)*.5;
     if(!found.has(q)){found.add(q);queue.push(q);}
    }
   }
   if(perimeter>1e-6)result.push([su/perimeter,sv/perimeter]);
  }
  return result;
 });
 function nearest(row,u,v) {
  if(!centers[row].length) return null;
  return centers[row].reduce((a,b)=>Math.hypot(b[0]-u,b[1]-v)<Math.hypot(a[0]-u,a[1]-v)?b:a);
 }
 const uv=new Float32Array(vertices.length/3*2);
 for(let i=0,j=0;i<vertices.length;i+=3,j+=2) {
  const x=vertices[i],y=vertices[i+1],z=vertices[i+2],s=lengthwise(x,z);
  const u=.89*(Math.abs(x)-.15)-.45*z,v=(s+y)*Math.SQRT1_2;
  const pos=Math.max(0,Math.min(count-1,(s-y-start)/spacing)),idx=Math.min(count-2,Math.floor(pos)),t=pos-idx;
  const left=nearest(idx,u,v),right=nearest(idx+1,u,v);
  const a=left??right??[u,v], b=right??a;
  uv[j]=.5+u-(a[0]*(1-t)+b[0]*t);
  uv[j+1]=(.5+v-(a[1]*(1-t)+b[1]*t))*.5;
 }
 return uv;
}
