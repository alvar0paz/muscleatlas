// At the distal phalanx the long flexor has an insertion unique among the
// surfaces in 'other-muscle'. Starting there preserves the tendon, muscle,
// paint and normals exactly as they appear in each baked comparison model.
import {BufferAttribute,BufferGeometry,Vector3} from '../vendor/three.module.min.js';

export function mountHalluxFlexor(scene){
 const source=scene.getObjectByName('other-muscle');
 const geometry=source.geometry, positions=geometry.attributes.position;
 const parents=Uint32Array.from({length:positions.count},(_,i)=>i);
 function root(i){
  while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}
  return i;
 }
 const indices=geometry.index.array;
 for(let i=0;i<indices.length;i+=3){
  const a=root(indices[i]);
  parents[root(indices[i+1])]=a;
  parents[root(indices[i+2])]=a;
 }
 const insertion=new Vector3(.21404,.02261,.28796);
 const p=new Vector3();
 let tip=-1, nearest=Infinity;
 for(let i=0;i<positions.count;i++){
  p.fromBufferAttribute(positions,i).applyMatrix4(source.matrix);
  const d=p.distanceToSquared(insertion);
  if(d<nearest){nearest=d;tip=i;}
 }
 if(nearest>.004**2)throw Error('The left hallux long-flexor insertion is missing');
 const muscle=root(tip);
 const triangles=[];
 for(let i=0;i<indices.length;i+=3)if(root(indices[i])===muscle)
  triangles.push(indices[i],indices[i+1],indices[i+2]);
 const isolated=new BufferGeometry();
 for(const [name,attribute] of Object.entries(geometry.attributes))isolated.setAttribute(name,attribute);
 isolated.setIndex(new BufferAttribute(indices.constructor.from(triangles),1));
 const flexor=source.clone(false);
 flexor.geometry=isolated;
 flexor.name='hallux-long-flexor';
 flexor.visible=false;
 scene.add(flexor);
 return flexor;
}
