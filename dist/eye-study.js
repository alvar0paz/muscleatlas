// A procedural albedo for the existing eye meshes. Different eyes have different
// stromal patterns; the corneal highlight always comes from the shared lights.
import {Box3, Matrix4, MeshPhysicalMaterial, Vector3} from './vendor/three.module.min.js';

function eyeFrames(source) {
  const bounds = [new Box3(), new Box3()];
  const point = new Vector3();
  const positions = source.geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i).applyMatrix4(source.matrixWorld);
    bounds[Number(point.x > 0)].expandByPoint(point);
  }
  return {
    eyeCenters: {value: bounds.map(box => box.getCenter(new Vector3()))},
    eyeRadii: {value: bounds.map(box => box.getSize(new Vector3()).multiplyScalar(.5))},
    eyeRestMatrix: {value: source.matrixWorld.clone()},
    eyeInverseRest: {value: new Matrix4().copy(source.matrixWorld).invert()}
  };
}

const varyings = `
varying vec3 vEyePosition;
varying float vEyeSeed;
#ifdef ATLAS_CORNEA
 varying vec3 vEyeToViewer;
#endif
`;

const vertex = `
vec3 eyePoint = (eyeRestMatrix * vec4(position, 1.)).xyz;
int eyeSide = eyePoint.x > 0. ? 1 : 0;
vEyePosition = (eyePoint-eyeCenters[eyeSide]) / eyeRadii[eyeSide];
vEyeSeed = eyeSide == 1 ? 1.9 : 4.3;
#ifdef ATLAS_CORNEA
 mat3 eyeToView = mat3(modelViewMatrix);
 #ifdef USE_SKINNING
  eyeToView *= mat3(skinMatrix);
 #endif
 eyeToView *= mat3(eyeInverseRest);
 vec3 toViewer = isOrthographic ? vec3(0.,0.,1.) : normalize(-mvPosition.xyz);
 vEyeToViewer = vec3(dot(normalize(eyeToView[0]),toViewer),
                     dot(normalize(eyeToView[1]),toViewer),
                     dot(normalize(eyeToView[2]),toViewer));
#endif
`;

// The iris is optically recessed. Refract a view ray toward an illustrative
// iris plane, using the cap's measured height to fade displacement at the rim.
const irisColor = `
vec2 surface = vEyePosition.xy;
float capRadius = length(surface);
vec3 capNormal = normalize(vec3(surface*.72, sqrt(max(.12,1.-.50*dot(surface,surface)))));
vec3 transmitted = refract(-normalize(vEyeToViewer),capNormal,1./1.376);
float recess = .26*clamp(.5+.5*vEyePosition.z,0.,1.);
vec2 irisPoint = surface + transmitted.xy * recess / max(.30,-transmitted.z);
float r = length(irisPoint);
float angle = atan(irisPoint.y,irisPoint.x) + vEyeSeed;
float edge = max(.009,.75*fwidth(r));
float collarette = .53 + .036*sin(7.*angle+vEyeSeed) + .019*sin(15.*angle+1.);
float architecturalDetail = 1.-smoothstep(.075,.20,fwidth(r));
float fiberPhase = angle*56.+1.6*sin(angle*9.+r*4.)+1.1*sin(r*12.+angle*4.);
float fiber = sin(fiberPhase)*(1.-smoothstep(.65,2.8,fwidth(fiberPhase)));
float crypts = smoothstep(.17,.84,sin(13.*angle+sin(5.*angle)+r*7.))
             * exp(-pow(abs(r-collarette+.036)/.07,2.));
float furrowRadius = .79+.033*sin(3.*angle+.7)+.018*sin(6.*angle);
float furrow = exp(-pow(abs(r-furrowRadius)/.022,2.))*smoothstep(-.7,.65,sin(2.*angle+vEyeSeed));
float ridge = exp(-pow(abs(r-collarette)/.03,2.));
vec3 pigment = mix(vec3(.225,.129,.065),vec3(.104,.077,.044),smoothstep(.32,.90,r));
pigment *= 1.+architecturalDetail*(.24*fiber-.47*crypts-.24*furrow+.25*ridge);
pigment *= 1.-.48*smoothstep(.81-edge,.95+edge,r);
vec3 pupil = vec3(.006,.0045,.004);
vec3 underCornea = mix(pupil,pigment,smoothstep(.33-edge,.33+edge,r));
float limbus = smoothstep(.915-edge,1.+edge,capRadius);
diffuseColor.rgb *= mix(underCornea,vec3(.56,.53,.47),limbus);
`;

// Quiet branching vessels are confined to the anterior globe and fade well
// before the edge of the cornea. All widths are filtered at the current zoom.
const scleraColor = `
vec2 p = vEyePosition.xy;
float r = length(p);
float a = atan(p.y,p.x)+vEyeSeed;
float phase = 17.*a+1.45*sin(a*5.+r*9.)+.62*sin(a*9.-r*13.);
float width = max(.09,.5*fwidth(phase));
float trunk = 1.-smoothstep(.07,.07+width,abs(sin(phase)));
float branch = 1.-smoothstep(.05,.05+width,abs(sin(phase+.95-3.9*r)));
float visibility = smoothstep(.54,.89,r)*smoothstep(-.18,.50,vEyePosition.z);
visibility *= (1.-smoothstep(.6,2.7,fwidth(phase)));
float vessels = visibility*(trunk+.45*branch);
diffuseColor.rgb *= mix(vec3(1.),vec3(.95,.63,.64),clamp(vessels*.54,0.,1.));
`;

export function createEyeMaterial(id, source, occlusion) {
  const cornea = id === 'cornea';
  const material = new MeshPhysicalMaterial({
    // Single smooth dielectric reflection on the clear surface, with a rough
    // iris-colored base below it. No photographed or painted catchlight.
    color: cornea ? 0xffffff : 0xe5e0d7,
    roughness: cornea ? .68 : .37,
    ior: 1.376,
    clearcoat: cornea ? .88 : .22,
    clearcoatRoughness: cornea ? .085 : .17,
    vertexColors: true
  });
  material.defines = {...material.defines, ...(cornea ? {ATLAS_CORNEA: 1} : {})};
  material.customProgramCacheKey = () => 'atlas-eye-study-' + id;
  const frames = eyeFrames(source);
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, frames);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + varyings + `
uniform vec3 eyeCenters[2], eyeRadii[2];
uniform mat4 eyeRestMatrix, eyeInverseRest;`)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + vertex);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + varyings)
      .replace('#include <color_fragment>', cornea ? irisColor : scleraColor)
      .replace('#include <aomap_fragment>', occlusion);
  };
  return material;
}
