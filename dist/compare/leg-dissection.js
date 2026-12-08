// Regional export preserves the baked topology and transforms of each released
// body. Separate existing connected surfaces to expose the soleus under the
// gastrocnemius and keep its actual calcaneal tendon visible to the heel.
import {Box3, BufferAttribute, BufferGeometry, Vector3} from '../vendor/three.module.min.js';

export const legViews = {
  leg:               {at:[.166,.989,.015], height:2.10, width:.61, tilt:.02, angle:193},
  'anterior-thigh':  {at:[.191,1.338,.065], height:1.20, width:.48, tilt:.025, angle:16},
  'posterior-thigh': {at:[.142,1.21,-.024], height:1.06, width:.43, tilt:.025, angle:166},
  'medial-thigh':    {at:[.133,1.327,.040], height:1.36, width:.47, tilt:.025, angle:291},
  calf:              {at:[.146,.556,-.048], height:1.13, width:.40, tilt:.02, angle:170},
  soleus:            {at:[.150,.462,-.047], height:.92, width:.36, tilt:.04, angle:42},
};
const groups = {
  leg:['quads','hamstrings','adductors','calves','leg-soleus','leg-achilles'],
  'anterior-thigh':['quads'], 'posterior-thigh':['hamstrings'], 'medial-thigh':['adductors'],
  calf:['calves','leg-soleus','leg-achilles'], soleus:['leg-soleus','leg-achilles'],
};
export const legFocusVisible=(view,group)=>groups[view]?.includes(group);

// Identify each full surface by both ends of its measured envelope. This also
// works with archived data from before the fascicle classes were introduced.
function separateSurface(scene, group, name, lowerY, upperY) {
  const mesh=scene.getObjectByName(group);
  const geometry=mesh.geometry, positions=geometry.attributes.position, indices=geometry.index.array;
  const parents=Uint32Array.from({length:positions.count},(_,i)=>i);
  function root(i) {
    while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}
    return i;
  }
  for(let j=0;j<indices.length;j+=3){
    const first=root(indices[j]);
    parents[root(indices[j+1])]=first;
    parents[root(indices[j+2])]=first;
  }
  const boxes=new Map(), point=new Vector3();
  for(let i=0;i<positions.count;i++){
    const key=root(i);
    if(!boxes.has(key))boxes.set(key,new Box3());
    boxes.get(key).expandByPoint(point.fromBufferAttribute(positions,i).applyMatrix4(mesh.matrix));
  }
  const matches=[...boxes].filter(([,box])=>box.min.x>0 &&
    Math.abs(box.min.y-lowerY)<.012 && Math.abs(box.max.y-upperY)<.012);
  if(matches.length!==1)throw Error('Cannot locate the complete left '+name+' in this regional model');
  const chosen=matches[0][0], selected=[], remaining=[];
  for(let j=0;j<indices.length;j+=3){
    const target=root(indices[j])===chosen?selected:remaining;
    target.push(indices[j],indices[j+1],indices[j+2]);
  }
  function surface(index){
    const split=new BufferGeometry();
    for(const [key,attribute] of Object.entries(geometry.attributes))split.setAttribute(key,attribute);
    return split.setIndex(new BufferAttribute(indices.constructor.from(index),1));
  }
  const muscle=mesh.clone(false);
  muscle.name=name;
  muscle.geometry=surface(selected);
  mesh.geometry=surface(remaining);
  scene.add(muscle);
}

export function prepareLegDissection(scene) {
  separateSurface(scene,'calves','leg-soleus',.220,.875);
  separateSurface(scene,'other-muscle','leg-achilles',.044,.472);
}
