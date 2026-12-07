// Both authored GLBs group by exercise muscle. Historical bakes omitted this
// marker, so the viewer can still render them with their original materials.
export function fiberStudyForGroup(group) {
  if (['biceps','triceps','forearms'].includes(group)) return 'arms';
  if (['quads','hamstrings','adductors','calves'].includes(group)) return 'thighs-calves';
  if (group==='chest' || group==='shoulders') return 'chest-shoulders';
  return null;
}

// A nonlinear fiber chart on a broad source triangle can kink at its edge.
// Refine only where the sampled midpoint disagrees with linear interpolation.
// Sharing an edge index across faces keeps the rest surface closed and unchanged.
export function refineFiberChart(data, surface, passes, tolerance=.00086) {
  let mesh={...data, UV:surface.coordinates(data.P)};
  for(let pass=0;pass<passes;pass++){
    const {P,N,C,UV,I}=mesh;
    const pos=Array.from(P), normal=Array.from(N), color=Array.from(C), uv=Array.from(UV);
    const faces=[], edges=new Map();
    const vertexCount=P.length/3;
    function midpoint(a,b){
      const key=Math.min(a,b)*vertexCount+Math.max(a,b);
      if(edges.has(key))return edges.get(key);
      const pa=3*a, pb=3*b, x=(P[pa]+P[pb])*.5, y=(P[pa+1]+P[pb+1])*.5, z=(P[pa+2]+P[pb+2])*.5;
      const sample=surface.coordinates([x,y,z]);
      const error=Math.abs(sample[0]-.5*(UV[a*2]+UV[b*2]));
      if(error<tolerance){edges.set(key,-1);return -1;}
      const m=pos.length/3;
      pos.push(x,y,z);uv.push(...sample);
      const nx=N[pa]+N[pb], ny=N[pa+1]+N[pb+1], nz=N[pa+2]+N[pb+2];
      const norm=Math.hypot(nx,ny,nz)||1;
      normal.push(nx/norm,ny/norm,nz/norm);
      color.push(.5*(C[pa]+C[pb]),Math.max(.5*(C[pa+1]+C[pb+1]),surface.mask(x,y,z)),C[pa+2]);
      edges.set(key,m);return m;
    }
    for(let i=0;i<I.length;i+=3){
      const verts=[I[i],I[i+1],I[i+2]];
      const mids=verts.map((a,j)=>midpoint(a,verts[(j+1)%3]));
      const count=mids.filter(m=>m>=0).length;
      if(!count){faces.push(...verts);continue;}
      if(count===3){
        for(let j=0;j<3;j++)faces.push(verts[j],mids[j],mids[(j+2)%3]);
        faces.push(...mids);
      }else{
        // Rotate the local triangle so the unique split (or intact) edge is AB.
        const j=mids.findIndex(m=>(m>=0)===(count===1));
        const a=verts[j], b=verts[(j+1)%3], c=verts[(j+2)%3];
        if(count===1){const ab=mids[j];faces.push(a,ab,c,ab,b,c);}
        else{const bc=mids[(j+1)%3],ca=mids[(j+2)%3];faces.push(a,b,bc,a,bc,ca,bc,c,ca);}
      }
    }
    if(faces.length===I.length)break;
    mesh={P:Float32Array.from(pos),N:Float32Array.from(normal),C:Float32Array.from(color),
          UV:Float32Array.from(uv),I:Uint32Array.from(faces)};
  }
  return mesh;
}
