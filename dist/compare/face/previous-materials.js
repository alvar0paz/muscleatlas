// Frozen rest-pose materials from Muscle Atlas v10, for a matched facial comparison.
import * as T from '../../vendor/three.module.min.js';
export const palette={
 muscle:[0x98403a,0xe3d8c8],bone:[0xdacbb1,0xdacbb1],
 selected:[0xe88b43,0xf5e3c9],support:[0x91a579,0xe4e5cf]
};
const surfaceTissues={
 skeleton:{color:palette.bone[0],roughness:.68},
 cartilage:{color:0xc9d2cd,roughness:.42},
 tooth:{color:0xe7dcc4,roughness:.29},
 sclera:{color:0xe1dcd1,roughness:.29},
 cornea:{color:0xffffff,roughness:.19}
};

// Decode the bake's softened ambient-occlusion channel and apply it at r169's
// indirect lighting stage, so cavities still respond to direct studio light.
const tissueOcclusion = `
float atlasAO = pow(saturate(2.0 * vColor.r - 1.0), 1.0 / .85);
reflectedLight.indirectDiffuse *= atlasAO;
#ifdef USE_CLEARCOAT
 clearcoatSpecularIndirect *= atlasAO;
#endif
#ifdef USE_ENVMAP
 float atlasDotNV = saturate(dot(geometryNormal, geometryViewDir));
 reflectedLight.indirectSpecular *= computeSpecularOcclusion(atlasDotNV, atlasAO, material.roughness);
#endif
`;

function surfaceMaterial(id){
 const {color,roughness}=surfaceTissues[id];
 const parameters={color,roughness,vertexColors:true,side:T.DoubleSide};
 // A smooth dielectric top layer reflects the studio over the iris tint.
 const material=id==='cornea'
  ? new T.MeshPhysicalMaterial({...parameters,roughness:.46,ior:1.38,clearcoat:.82,clearcoatRoughness:.07})
  : new T.MeshStandardMaterial(parameters);
 material.customProgramCacheKey=()=>id==='cornea'?'atlas-cornea':'atlas-hard-tissue';
 material.onBeforeCompile=shader=>{
  // The source has a cornea and sclera but no separate iris mesh. The bake measures
  // a radial coordinate on each corneal cap. Its tint illustrates the visible iris.
  const color=id==='cornea'?`
float radial=vColor.g;
float feather=clamp(fwidth(radial),.025,.12);
vec3 iris=mix(vec3(.139,.092,.055),vec3(.042,.047,.038),smoothstep(.35,.87,radial));
iris=mix(iris,vec3(.008,.011,.010),1.0-smoothstep(.32-feather,.32+feather,radial));
diffuseColor.rgb*=mix(iris,vec3(.76,.73,.66),smoothstep(.91-feather,.96+feather,radial));
`:'';
  shader.fragmentShader=shader.fragmentShader
   .replace('#include <color_fragment>',color)
   .replace('#include <aomap_fragment>',tissueOcclusion);
 };
 return material;
}

const fanGroups=['chest','shoulders','lats'];
function muscleMaterial(id,restMatrix){
 const uniforms={
  uBase:{value:new T.Color(palette.muscle[0])},uPale:{value:new T.Color(palette.muscle[1])},
  uFanGroup:{value:fanGroups.indexOf(id)},uRestMatrix:{value:restMatrix.clone()}
 };
 const material=new T.MeshPhysicalMaterial({
  vertexColors:true,roughness:.52,ior:1.4,anisotropy:.48,side:T.DoubleSide
 });
 material.userData.uniforms=uniforms;
 material.customProgramCacheKey=()=> 'atlas-structure-fibers-v3';
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
uniform mat4 uRestMatrix;
varying vec3 vTissuePosition;
varying vec2 vFiberCoordinates;`).replace('#include <begin_vertex>',`#include <begin_vertex>
vTissuePosition=(uRestMatrix*vec4(position,1.0)).xyz;
vFiberCoordinates=vec2(uv.x,uv.y*2.0);`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
uniform vec3 uBase, uPale;
uniform float uFanGroup;
varying vec3 vTissuePosition;
varying vec2 vFiberCoordinates;

float transverseCoordinate(){
 vec3 p=vTissuePosition;
 float x=abs(p.x);
 // Broad fibers converge toward the humeral attachment on these three groups.
 if(uFanGroup==0.0) return atan(p.y-2.76,x-.49)*.093+p.z*.04;
 if(uFanGroup==1.0) return atan(x-.51,p.y-2.43)*.094+p.z*.083;
 if(uFanGroup==2.0) return atan(p.y-2.67,x-.44)*.093+p.z*.04;
 return vFiberCoordinates.x;
}
float resolvedWave(float phase){
 return sin(phase)*(1.0-smoothstep(.75,2.7,fwidth(phase)));
}
`).replace('#include <color_fragment>',`
float tendon=smoothstep(.10,.86,vColor.g);
float across=transverseCoordinate(), along=vFiberCoordinates.y;
// Slight deviation follows the length of a bundle, while narrower strands run
// inside it. Each frequency fades separately before it reaches the pixel limit.
float phase=across*600.0+.38*sin(along*22.0+across*45.0);
float bundle=resolvedWave(phase);
float fine=resolvedWave(phase*3.65+.55*sin(along*30.0+across*84.0));
float relief=mix(bundle+.23*fine,.30*bundle+.24*fine,tendon);
// Fine fibers change the reflection and relief more than the pigment.
diffuseColor.rgb*=mix(uBase,uPale,tendon)*(1.0+.036*relief);
`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
roughnessFactor=mix(.52,.34,tendon)-.018*bundle;
`).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition);
vec3 rx=cross(dy,normal), ry=cross(normal,dx);
float det=dot(dx,rx);
vec3 gradient=(rx*dFdx(relief)+ry*dFdy(relief))/max(abs(det),1e-8)*sign(det);
normal=normalize(normal-.00016*gradient);
// Level curves of the transverse coordinate follow the bundle, including
// circular and fan-shaped muscles. Feed this direction to Three's optical model.
vec3 transverse=rx*dFdx(across)+ry*dFdy(across);
vec3 fiber=cross(normal,transverse);
if(dot(fiber,fiber)<1e-25){
 vec3 axis=abs(normal.y)<.90?vec3(0.,1.,0.):vec3(1.,0.,0.);
 fiber=cross(normal,axis);
}
tbn=mat3(normalize(fiber),normalize(cross(normal,fiber)),normal);
`).replace('#include <aomap_fragment>',tissueOcclusion);
 };
 return material;
}
export function createDisplayMaterial(source) {
 const id = source.userData.group;
 return surfaceTissues[id] ? surfaceMaterial(id) : muscleMaterial(id, source.matrixWorld);
}
