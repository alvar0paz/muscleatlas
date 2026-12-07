// The two bakes carry the same attachment-relative coordinates. Their level
// curves follow the fibers even as the exercise rig deforms the surface.
import * as T from './vendor/three.module.min.js';
import {deltoidPennation} from './deltoid-fibers.js';
import {armFunctions,armAppearance} from './arm-tissue.js';
import {limbTendonDirection} from './limb-projection.js';
import {legFunctions, legAppearance} from './leg-tissue.js';

const fiberFunctions = `
varying vec2 vBundleUV;
varying vec3 vRest;
uniform vec3 uBase, uPale;
${deltoidPennation}

float fiberHash(vec2 p) {
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
// Directional value noise varies the spacing and strength along an individual
// bundle. A different seed on each side avoids mirrored surface markings.
float mottling(vec2 p) {
  vec2 i=floor(p), t=fract(p);
  t=t*t*(3.0-2.0*t);
  return mix(mix(fiberHash(i),fiberHash(i+vec2(1.,0.)),t.x),
             mix(fiberHash(i+vec2(0.,1.)),fiberHash(i+1.),t.x),t.y);
}
float resolved(float phase) {
  return sin(phase)*(1.0-smoothstep(.75,2.6,fwidth(phase)));
}
`;

const fiberAppearance = `
float part=floor(255.0*vColor.b+.5);
vec2 coordinates=vBundleUV;
if(part<90.5) {
  // Deep pectoralis minor ascends from ribs toward the coracoid.
  coordinates=vec2(.84*abs(vRest.x)-.45*(vRest.y-2.4)+.30*vRest.z,
                   .45*abs(vRest.x)+.84*(vRest.y-2.4));
}
float along=coordinates.y;
float across=deltoidAcross(coordinates.x,along,part);
vec2 seed=vec2(part*.79+step(0.,vRest.x)*17.8,part*.31);
float drift=mottling(vec2(across*29.,along*12.)+seed)-.5;
float spacing=mottling(vec2(across*66.,along*7.)+seed+4.1)-.5;
float u=across+.0038*drift+.0022*spacing;
float broad=resolved(u*274.+3.5*spacing+seed.x);
float bundle=resolved(u*785.+1.18*broad+7.1*spacing+seed.y);
float fine=resolved(u*2400.+1.50*bundle+1.7*drift);
float bed=mottling(vec2(u*138.,along*13.)+seed);
float broken=mottling(vec2(u*64.,along*23.)+seed+2.2);
// Perimysial boundaries are irregular and incomplete. Their fine relief
// gradually decreases where fascicles enter the denser connective tissue.
float band=broad*mix(.24,1.0,broken);
float septum=smoothstep(.70,.99,broad)*smoothstep(.25,.78,broken);
float threads=mottling(vec2(u*660.,along*29.)+seed+13.);
float strand=.60*bundle+.25*fine+.15*band;
float tendon=smoothstep(.09,.96,vColor.g);
float film=.14+.37*broken+.22*septum;
float relief=mix(.44*band+.46*bundle+.19*fine+.22*septum,
                 .12*band+.24*bundle+.14*fine,tendon);
float warm=.76+.24*bed+.075*band+.062*bundle+.029*fine+.045*(threads-.5)*(1.-smoothstep(.24,.85,fwidth(u)*660.));
vec3 belly=uBase*vec3(warm*1.06,warm*(.88+.19*bed),warm*(.86+.21*bed));
belly=mix(belly,uPale,.032*film+.045*septum);
vec3 junction=mix(belly,uPale*.82,pow(tendon,.90)*.93);
diffuseColor.rgb*=junction*(1.+.026*strand*tendon);
`;

export function fascicleMaterial(source, colors) {
  const leg=source.userData.fiberStudy==='thighs-calves';
  const arm=source.userData.fiberStudy==='arms';
  const limb=arm || leg;
  const functions=arm ? armFunctions : leg ? legFunctions : '';
  const appearance=arm ? armAppearance : leg ? legAppearance : fiberAppearance;
  const uniforms={
    uBase:{value:new T.Color(colors[0])}, uPale:{value:new T.Color(colors[1])},
    uRestMatrix:{value:source.matrixWorld.clone()}
  };
  const material=new T.MeshPhysicalMaterial({
    vertexColors:true,side:T.DoubleSide,roughness:.52,ior:1.38,anisotropy:.53
  });
  if(limb)material.defines={...material.defines,USE_UV1:''};
  material.userData.uniforms=uniforms;
  material.customProgramCacheKey=()=>arm?'atlas-arm-fascicles-v1':leg?'atlas-leg-fascicles-v1':'atlas-chest-shoulder-fascicles-v1';
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
uniform mat4 uRestMatrix;
varying vec2 vBundleUV;
varying vec3 vRest;
${limb ? 'varying float vCrossWidth;' : ''}`).replace('#include <begin_vertex>',`#include <begin_vertex>
vBundleUV=vec2(uv.x,2.*uv.y);
${limb ? 'vCrossWidth=uv1.x;' : ''}
vRest=(uRestMatrix*vec4(position,1.)).xyz;`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>', '#include <common>\n'+fiberFunctions+functions)
      .replace('#include <color_fragment>', appearance)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
roughnessFactor=mix(.59-.10*film-.034*strand,.37-.055*film+.018*${limb ? 'collagen' : 'bundle'},tendon);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition);
vec3 rx=cross(dy,normal), ry=cross(normal,dx);
float det=dot(dx,rx);
vec3 gradient=(rx*dFdx(relief)+ry*dFdy(relief))/max(abs(det),1e-12)*sign(det);
normal=normalize(normal-.00039*gradient);
vec3 transverse=rx*dFdx(across)+ry*dFdy(across);
vec3 fiber=cross(normal,transverse);
if(dot(fiber,fiber)<1e-26) fiber=cross(normal,abs(normal.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.));
fiber=normalize(fiber);
${limb ? limbTendonDirection : ''}
tbn=mat3(fiber,normalize(cross(normal,fiber)),normal);`)
      .replace('#include <aomap_fragment>',`
float tissueAO=pow(saturate(2.*vColor.r-1.),1./.85);
reflectedLight.indirectDiffuse*=tissueAO;
#ifdef USE_ENVMAP
  reflectedLight.indirectSpecular*=computeSpecularOcclusion(saturate(dot(geometryNormal,geometryViewDir)),tissueAO,material.roughness);
#endif`);
  };
  return material;
}
