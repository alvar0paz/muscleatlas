// Only the fine cortical relief is procedural. The articular mask comes
// directly from the bone and cartilage material assignments in the mesh.
export function prepareJointSurface(shader,restMatrix,facetTint){
 shader.uniforms.jointRestMatrix={value:restMatrix};
 shader.uniforms.atlasArticularTint={value:facetTint};
 shader.vertexShader=shader.vertexShader
  .replace('#include <common>',`#include <common>
   uniform mat4 jointRestMatrix;
   varying vec3 jointPosition;`)
  .replace('#include <begin_vertex>',`#include <begin_vertex>
   jointPosition=(jointRestMatrix*vec4(position,1.0)).xyz;`);
 shader.fragmentShader=shader.fragmentShader
  .replace('#include <common>',`#include <common>
   uniform vec3 atlasArticularTint;
   varying vec3 jointPosition;
   float corticalHash(vec3 p){
    p=fract(p*vec3(.1031,.11369,.13787));
    p+=dot(p,p.yzx+19.19);
    return fract((p.x+p.y)*p.z);
   }
   float corticalGrain(vec3 p){
    vec3 cell=floor(p), f=fract(p);
    vec3 blend=f*f*(3.0-2.0*f);
    vec3 x=vec3(1.,0.,0.), y=x.zxy, z=x.yzx;
    vec2 row0=mix(vec2(corticalHash(cell),corticalHash(cell+z)),vec2(corticalHash(cell+x),corticalHash(cell+x+z)),blend.x);
    vec2 row1=mix(vec2(corticalHash(cell+y),corticalHash(cell+y+z)),vec2(corticalHash(cell+x+y),corticalHash(cell+x+y+z)),blend.x);
    vec2 layers=mix(row0,row1,blend.y);
    float pixel=max(max(fwidth(p.x),fwidth(p.y)),fwidth(p.z));
    return (mix(layers.x,layers.y,blend.z)-.5)*(1.-smoothstep(.35,.9,pixel));
   }`)
  .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
   float atlasFacet=smoothstep(0.1,0.9,vColor.b);
   float grain=(1.-atlasFacet)*corticalGrain(jointPosition*680.);
   diffuseColor.rgb*=mix(vec3(1.0),atlasArticularTint,atlasFacet)*(1.+.032*grain);
   roughnessFactor=mix(roughnessFactor,0.40,atlasFacet)+.065*grain;`)
  .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);
   vec3 rx=cross(sy,normal),ry=cross(normal,sx);
   float det=dot(sx,rx);
   vec3 slope=(rx*dFdx(grain)+ry*dFdy(grain))*sign(det)/max(abs(det),1e-9);
   normal=normalize(normal-.000047*slope);`);
}
