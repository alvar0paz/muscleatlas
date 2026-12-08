// The U coordinate follows the bridge from bone to bone. The V coordinate
// runs along the big toe. Histology shows collagen families in both directions.
import * as T from './vendor/three.module.min.js';

export function intersesamoidMaterial(color,roughness,occlusion){
 const material=new T.MeshPhysicalMaterial({
  color,roughness,vertexColors:true,side:T.DoubleSide,ior:1.42,anisotropy:.34
 });
 material.customProgramCacheKey=()=>'atlas-intersesamoid-ligament-v1';
 material.onBeforeCompile=shader=>{
  const varying='varying vec2 vLigamentUV;';
  shader.vertexShader=shader.vertexShader
   .replace('#include <common>','#include <common>\n'+varying)
   .replace('#include <begin_vertex>','#include <begin_vertex>\nvLigamentUV=uv;');
  shader.fragmentShader=shader.fragmentShader
   .replace('#include <common>','#include <common>\n'+varying+`
    vec3 ligamentWave(float phase){
     vec2 slope=vec2(dFdx(phase),dFdy(phase));
     float visible=1.-smoothstep(.75,2.8,abs(slope.x)+abs(slope.y));
     return visible*vec3(sin(phase),cos(phase)*slope);
    }`)
   .replace('#include <color_fragment>',`
    float u=vLigamentUV.x,v=vLigamentUV.y;
    float crimp=.57*sin(13.*u+5.*v)+.31*sin(22.*u-9.*v);
    float across=v+.010*sin(16.*v+.6*sin(5.*u));
    vec3 fiber=.27*ligamentWave(53.*across+crimp)
             +.38*ligamentWave(147.*across+1.6*crimp)
             +.24*ligamentWave(213.*across-.7*crimp)
             +.11*ligamentWave(111.*u+1.1*sin(17.*v+3.*u));
    diffuseColor.rgb*=1.+.038*fiber.x;`)
   .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor-=.031*fiber.x;')
   .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    vec3 dpdx=dFdx(-vViewPosition),dpdy=dFdy(-vViewPosition);
    vec3 tx=cross(dpdy,normal),ty=cross(normal,dpdx);
    float det=dot(dpdx,tx);
    vec3 surfaceSlope=(tx*fiber.y+ty*fiber.z)*sign(det)/max(abs(det),1.e-10);
    normal=normalize(normal-.000010*surfaceSlope);
    vec3 acrossBand=tx*dFdx(v)+ty*dFdy(v);
    vec3 alongBand=cross(normal,acrossBand);
    if(dot(alongBand,alongBand)>1.e-20)
     tbn=mat3(normalize(alongBand),normalize(cross(normal,alongBand)),normal);`)
   .replace('#include <aomap_fragment>',occlusion);
 };
 return material;
}
