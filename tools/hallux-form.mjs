// Register the Z-Anatomy first MTP joint to the Écorché pose. Both source feet
// are exact reflections to within a micrometre. Store one copy of the native
// geometry and fit each side independently. Atlas units are half-metres.
import fs from 'node:fs';
import * as T from '../dist/vendor/three.module.min.js';

const {meshes} = JSON.parse(fs.readFileSync(new URL('./data/z-anatomy-hallux.json', import.meta.url)));
const fit = {
  left: {
    rotation: [.97191454,-.01057762,.23509623, .01048973,.99994366,.00162446, -.23510017,.00088726,.97197074],
    offset: [.01561903,-.00669148,.09453123]
  },
  right: {
    rotation: [.97163094,.00938668,-.23631592, -.00919679,.99995589,.00190583, .23632338,.00032159,.97167441],
    offset: [-.01530245,-.00645586,.09453948]
  }
};
// Rigid, fixed-scale fit against both hallux phalanges, first and second
// metatarsals and medial cuneiform: nearest-surface residual, trimmed at 80%
// within each landmark. Reference sesamoids and tendons move with their M1.
function registered(name, side) {
  const src = meshes[name], transform = side===1 ? fit.left : fit.right;
  const rotation = new T.Matrix3().set(...transform.rotation);
  const offset = new T.Vector3(...transform.offset), v = new T.Vector3();
  const P = new Float32Array(src.P.length), I = Uint32Array.from(src.I);
  for (let k=0; k<P.length; k+=3) {
    v.set(side*src.P[k],src.P[k+1],src.P[k+2]).multiplyScalar(.000002);
    v.applyMatrix3(rotation).add(offset).toArray(P,k);
  }
  if (side<0) for (let k=0; k<I.length; k+=3) [I[k+1],I[k+2]]=[I[k+2],I[k+1]];
  return {P,I,surface:src.surface};
}

// One tangent-plane (Phong) interpolation step. Keep every original point.
// A shared midpoint per edge avoids cracks across the cartilage seams. Limit
// the displacement from the linear midpoint to 0.14 mm on these small bones.
function interpolateBone(mesh) {
  const {P,I,surface}=mesh,N=normals(P,I),p=Array.from(P),faces=[],materials=[],edges=new Map();
  const na=new T.Vector3(),nb=new T.Vector3(),edge=new T.Vector3(),delta=new T.Vector3();
  function midpoint(a,b){
    const key=Math.min(a,b)+','+Math.max(a,b);
    if(edges.has(key))return edges.get(key);
    na.fromArray(N,3*a);nb.fromArray(N,3*b);
    edge.set(P[3*b]-P[3*a],P[3*b+1]-P[3*a+1],P[3*b+2]-P[3*a+2]);
    delta.copy(na).multiplyScalar(-.25*edge.dot(na)).addScaledVector(nb,.25*edge.dot(nb));
    delta.clampLength(0,.00028);
    const index=p.length/3;edges.set(key,index);
    p.push((P[3*a]+P[3*b])*.5+delta.x,(P[3*a+1]+P[3*b+1])*.5+delta.y,(P[3*a+2]+P[3*b+2])*.5+delta.z);
    return index;
  }
  for(let i=0;i<I.length;i+=3){
    const a=I[i],b=I[i+1],c=I[i+2],ab=midpoint(a,b),bc=midpoint(b,c),ca=midpoint(c,a);
    faces.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca);
    const m=surface[i/3];materials.push(m,m,m,m);
  }
  return {P:Float32Array.from(p),I:Uint32Array.from(faces),surface:materials};
}

// Relax the donor’s locally interpenetrating articular surfaces against their
// matched partner along the joint axis. Preserve the native tendon routes,
// cortex and opposing surfaces. Atlas axes are Y dorsal, Z anterior.
function fitCartilage(moving,fixed,axis) {
  const horizontal=axis===1?2:1;
  const extent=new T.Box3();
  for(const s of fixed)extent.union(new T.Box3().setFromArray(s.P));
  const step=.0004; // 0.2 mm projected sampling
  const nx=1+Math.ceil((extent.max.x-extent.min.x)/step);
  const nz=1+Math.ceil((extent.max.getComponent(horizontal)-extent.min.getComponent(horizontal))/step);
  const top=new Float64Array(nx*nz).fill(-Infinity), bottom=new Float64Array(nx*nz).fill(Infinity);
  const face=new Int32Array(nx*nz).fill(-1), uGrid=new Float64Array(nx*nz),vGrid=new Float64Array(nx*nz);
  function raster({P,I},visit){
    for(let t=0;t<I.length;t+=3){
      const a=I[t]*3,b=I[t+1]*3,c=I[t+2]*3;
      const x=(P[a]-extent.min.x)/step, z=(P[a+horizontal]-extent.min.getComponent(horizontal))/step;
      const bx=(P[b]-P[a])/step,bz=(P[b+horizontal]-P[a+horizontal])/step,cx=(P[c]-P[a])/step,cz=(P[c+horizontal]-P[a+horizontal])/step;
      const det=bx*cz-bz*cx;
      if(Math.abs(det)<1e-8)continue;
      const left=Math.max(0,Math.ceil(x+Math.min(0,bx,cx))), right=Math.min(nx-1,Math.floor(x+Math.max(0,bx,cx)));
      const rear=Math.max(0,Math.ceil(z+Math.min(0,bz,cz))), front=Math.min(nz-1,Math.floor(z+Math.max(0,bz,cz)));
      for(let j=rear;j<=front;j++)for(let i=left;i<=right;i++){
        const u=((i-x)*cz-(j-z)*cx)/det,v=(bx*(j-z)-bz*(i-x))/det;
        if(u>=0 && v>=0 && u+v<=1)visit(j*nx+i,P[a+axis]+u*(P[b+axis]-P[a+axis])+v*(P[c+axis]-P[a+axis]),t,u,v);
      }
    }
  }
  for(const s of fixed)raster(s,(k,y)=>{top[k]=Math.max(top[k],y);});
  raster(moving,(k,y,t,u,v)=>{if(y<bottom[k]){bottom[k]=y;face[k]=t;uGrid[k]=u;vGrid[k]=v;}});
  const constraints=[];
  for(let k=0;k<top.length;k++){
    const t=face[k],overlap=top[k]-bottom[k];
    if(t<0 || moving.surface[t/3]!==1 || overlap<0)continue;
    const u=uGrid[k],v=vGrid[k],w=1-u-v;
    constraints.push({a:moving.I[t],b:moving.I[t+1],c:moving.I[t+2],w,u,v,norm:w*w+u*u+v*v,min:overlap+.00004});
  }
  // Smooth displacements along the connected cartilage patch. Restore every
  // violated contact constraint after each smoothing pass. Anchoring to zero
  // outside the measured contact keeps the shaft and distal joint unchanged.
  const offsets=new Float64Array(moving.P.length/3);
  const neighbors=Array.from(offsets,()=>new Set());
  for(let t=0;t<moving.I.length;t+=3)if(moving.surface[t/3]===1){
    for(let k=0;k<3;k++){
      const a=moving.I[t+k],b=moving.I[t+(k+1)%3];neighbors[a].add(b);neighbors[b].add(a);
    }
  }
  for(let pass=0;pass<24;pass++){
    if(pass<19){
      const last=offsets.slice();
      for(let i=0;i<last.length;i++)if(neighbors[i].size){
        let sum=0;for(const j of neighbors[i])sum+=last[j];
        offsets[i]=.42*last[i]+.53*sum/neighbors[i].size;
      }
    }
    for(const {a,b,c,w,u,v,norm,min} of constraints){
      const gap=min-(w*offsets[a]+u*offsets[b]+v*offsets[c]);
      if(gap<=0)continue;
      offsets[a]+=w*gap/norm;offsets[b]+=u*gap/norm;offsets[c]+=v*gap/norm;
    }
  }
  if(!constraints.length || Math.max(...offsets)>.0028)throw Error('Unexpected hallux articular fit');
  for(let i=0;i<offsets.length;i++)moving.P[3*i+axis]+=offsets[i];
}

function normals(P,I) {
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(P,3));
  g.setIndex(new T.BufferAttribute(I,1));g.computeVertexNormals();
  return g.attributes.normal.array;
}

// Keep the atlas tissue colour and occlusion on the registered anatomy.
// Interpolate over nearby original vertices to keep the lower-density source
// colours continuous on the more detailed mesh.
function sampleColours({P},source) {
  const C=new Float32Array(P.length);
  for(let i=0;i<P.length;i+=3){
    const distances=[Infinity,Infinity,Infinity], ids=[0,0,0];
    for(let j=0;j<source.P.length;j+=3){
      const dx=P[i]-source.P[j],dy=P[i+1]-source.P[j+1],dz=P[i+2]-source.P[j+2];
      const d=dx*dx+dy*dy+dz*dz;
      if(d>=distances[2])continue;
      let k=2;
      while(k>0 && d<distances[k-1]){distances[k]=distances[k-1];ids[k]=ids[k-1];k--;}
      distances[k]=d;ids[k]=j;
    }
    const weights=distances.map(d=>1/(d+.000001)),total=weights.reduce((a,b)=>a+b);
    for(let c=0;c<3;c++) C[i+c]=weights.reduce((sum,w,k)=>sum+w*source.C[ids[k]+c]/total,0);
  }
  return C;
}

// Split at source Bone/Cartilage boundaries while preserving the normals of
// the welded bone. Blue carries the original per-face cartilage assignment.
function articularBone(reference, palette) {
  const sourceN=normals(reference.P,reference.I), sourceC=sampleColours(reference,palette);
  const P=[],N=[],C=[],I=[],cartilage=[],indices=new Map();
  for(let i=0;i<reference.I.length;i++){
    const vertex=reference.I[i],material=reference.surface[Math.floor(i/3)], key=vertex*2+material;
    if(!indices.has(key)){
      indices.set(key,P.length/3);cartilage.push(material);
      for(let c=0;c<3;c++){P.push(reference.P[3*vertex+c]);N.push(sourceN[3*vertex+c]);C.push(sourceC[3*vertex+c]);}
    }
    I.push(indices.get(key));
  }
  return {P:Float32Array.from(P),N:Float32Array.from(N),C:Float32Array.from(C),I:Uint32Array.from(I),cartilage};
}

// Keep the original long flexor in the leg, and the original abductor at the
// heel. Make a closed mesh across a short stretch of each midfoot tendon.
// Both cuts are transverse, single-loop sections proximal to the MTP complex.
function joinDistal(original,ref) {
  const P=[],C=[],I=[];
  const refC=sampleColours(ref,original);
  function clip(mesh,colours,z,upper) {
    const vertices=new Map(), cuts=new Map();
    function addVertex(point,colour) {
      const index=P.length/3;P.push(...point);C.push(...colour);return index;
    }
    function whole(v){
      if(!vertices.has(v)) vertices.set(v,addVertex(mesh.P.slice(3*v,3*v+3),colours.slice(3*v,3*v+3)));
      return vertices.get(v);
    }
    function cut(a,b){
      const key=Math.min(a,b)+','+Math.max(a,b);
      if(!cuts.has(key)){
        const t=(z-mesh.P[3*a+2])/(mesh.P[3*b+2]-mesh.P[3*a+2]);
        const mix=arr=>[0,1,2].map(k=>T.MathUtils.lerp(arr[3*a+k],arr[3*b+k],t));
        const point=mix(mesh.P);point[2]=z;cuts.set(key,addVertex(point,mix(colours)));
      }
      return cuts.get(key);
    }
    for(let i=0;i<mesh.I.length;i+=3){
      const polygon=[];
      for(let k=0;k<3;k++){
        const a=mesh.I[i+k],b=mesh.I[i+(k+1)%3],inside=(mesh.P[3*a+2]>z)===upper;
        if(inside)polygon.push(whole(a));
        if(inside!==((mesh.P[3*b+2]>z)===upper)) polygon.push(cut(a,b));
      }
      for(let k=1;k<polygon.length-1;k++)I.push(polygon[0],polygon[k],polygon[k+1]);
    }
    const loop=[...cuts.values()];
    if(loop.length<5) throw Error('Missing hallux tendon section');
    const center=[0,1].map(c=>loop.reduce((s,v)=>s+P[3*v+c],0)/loop.length);
    const angle=v=>Math.atan2(P[3*v+1]-center[1],P[3*v]-center[0]);
    loop.sort((a,b)=>angle(a)-angle(b));
    return {loop,center,angle};
  }
  const from=clip(original,original.C,.132,false);
  const startRef=P.length/3;
  const to=clip(ref,refC,.142,true);
  // Each tendon approaches its reference centreline gradually before the
  // sesamoids. This preserves both original muscle origins and the real
  // reference trajectory throughout the joint itself.
  function sectionCenter(mesh,z) {
    const points=[];
    for(let j=0;j<mesh.I.length;j+=3)for(let k=0;k<3;k++){
      const a=mesh.I[j+k]*3,b=mesh.I[j+(k+1)%3]*3;
      if((mesh.P[a+2]<z)===(mesh.P[b+2]<z))continue;
      const t=(z-mesh.P[a+2])/(mesh.P[b+2]-mesh.P[a+2]);
      points.push([T.MathUtils.lerp(mesh.P[a],mesh.P[b],t),T.MathUtils.lerp(mesh.P[a+1],mesh.P[b+1],t)]);
    }
    return [0,1].map(c=>points.reduce((sum,p)=>sum+p[c],0)/points.length);
  }
  const target=sectionCenter(original,.142);
  const anglesA=from.loop.map(from.angle),anglesB=to.loop.map(to.angle);
  for(let i=startRef;i<P.length/3;i++){
    const w=1-T.MathUtils.smoothstep(P[3*i+2],.142,.177);
    for(let c=0;c<2;c++)P[3*i+c]+=(target[c]-to.center[c])*w;
  }
  let i=0,j=0;
  const A=from.loop,B=to.loop;
  while(i<A.length || j<B.length){
    const nextA=i<A.length ? (i+1<A.length?anglesA[i+1]:anglesA[0]+Math.PI*2) : Infinity;
    const nextB=j<B.length ? (j+1<B.length?anglesB[j+1]:anglesB[0]+Math.PI*2) : Infinity;
    const a=A[i%A.length], b=B[j%B.length];
    if(nextA<nextB){I.push(a,A[(i+1)%A.length],b);i++;}
    else{I.push(a,B[(j+1)%B.length],b);j++;}
  }
  const positions=Float32Array.from(P),indices=Uint32Array.from(I);
  return {P:positions,N:normals(positions,indices),C:Float32Array.from(C),I:indices};
}

export function registerHallux(structures){
  for(const side of [-1,1]){
    const sideName=side===1?'left':'right';
    const find=n=>{
      const s=structures.find(x=>x.name.toLowerCase()===n);
      if(!s)throw Error('Missing hallux structure '+n);
      return s;
    };
    const refresh=s=>{s.bounds.setFromArray(s.data.P);s.bounds.getCenter(s.center);};
    const met=find(sideName+' first metatarsal bone'),palette=met.data;
    const metReference=interpolateBone(registered('First metatarsal bone',side));
    const sesamoids=['Medial','Lateral'].map(name=>({name,ref:interpolateBone(registered(name+' sesamoid',side))}));
    fitCartilage(metReference,sesamoids.map(x=>x.ref),1);
    met.data=articularBone(metReference,palette);
    met.halluxGroup='hallux-metatarsals';refresh(met);
    const phalanges=['Proximal','Distal'].map(portion=>({
      portion,ref:interpolateBone(registered(portion+' phalanx of first finger of foot',side))
    }));
    fitCartilage(phalanges[1].ref,[phalanges[0].ref],2);
    for(const {portion,ref} of phalanges){
      const s=find(portion.toLowerCase()+' phalanx of '+sideName+' big toe');
      s.data=articularBone(ref,s.data);
      s.halluxGroup='hallux-phalanges';refresh(s);
    }
    for(const {name:hemi,ref} of sesamoids){
      const ses={...met,name:hemi+' sesamoid of '+sideName+' great toe',halluxGroup:'hallux-sesamoids',
        center:met.center.clone(),bounds:met.bounds.clone(),data:articularBone(ref,palette)};
      refresh(ses);structures.push(ses);
    }
    for(const head of ['Medial head of flexor hallucis brevis','Lateral head of flexor hallucis brevis',
      'Oblique head of adductor hallucis','Transverse head of adductor hallucis']){
      const s=find(head.toLowerCase().replace(' of ',' of '+sideName+' ')),ref=registered(head,side);
      s.data={P:ref.P,I:ref.I,N:normals(ref.P,ref.I),C:sampleColours(ref,s.data)};refresh(s);
    }
    for(const name of ['Flexor hallucis longus','Abductor hallucis']){
      const s=find(sideName+' '+name.toLowerCase());
      s.data=joinDistal(s.data,registered(name,side));refresh(s);
    }
  }
}
