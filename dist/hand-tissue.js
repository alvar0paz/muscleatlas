// Positions use the rest frame shared by both hands (two atlas units per metre).
// The bake tags these named tissues in COLOR_0.b. Source occlusion is retained.
export const handCoordinates = `
float handRayCoordinate(vec3 p) {
 // Fingers diverge from the wrist. In the distal palm this transverse
 // coordinate gives the long tendons a separate line of reflection on each ray.
 return .20*atan(abs(p.x)-.509, max(.035, 1.835-p.y));
}
float metacarpalSpace(vec3 p) {
 // Signed transverse distance to the closest intermetacarpal space. The axes
 // follow the four intervals between the five metacarpals in this specimen.
 float x=abs(p.x), y=p.y-1.67;
 vec4 lanes=x-vec4(.483,.510,.539,.563)-y*vec4(.33,-.07,-.39,-.68);
 float d=lanes.x;
 if(abs(lanes.y)<abs(d)) d=lanes.y;
 if(abs(lanes.z)<abs(d)) d=lanes.z;
 if(abs(lanes.w)<abs(d)) d=lanes.w;
 return d;
}
`;

export const prepareHandFibers = `
float handClass=floor(vColor.b*8.+.5);
bool extrinsic=handClass==1. || handClass==8.;
float handAmount=extrinsic ? 1.-smoothstep(1.99,2.14,vTissuePosition.y) : step(1.5,handClass);
float palmarSheet=handClass==8. ? 1.-smoothstep(1.710,1.762,vTissuePosition.y) : 0.;
if(handAmount>0.) {
 vec3 p=vTissuePosition;
 float x=abs(p.x);
 if(extrinsic) {
  // G follows the individually measured junction on this muscle. From wrist
  // to fingertips its longitudinal direction fans out along the digital rays.
  float inHand=1.-smoothstep(1.748,1.79,p.y);
  float ray=handRayCoordinate(p);
  // The central aponeurosis is the broad terminal part of palmaris longus in
  // this mesh. Its longitudinal slips spread from its own measured apex.
  float sheetRay=.135*atan(x-.499,max(.021,1.775-p.y));
  across=mix(across,mix(ray,sheetRay,palmarSheet),inHand);
  along=mix(along,p.y-.35*p.z,inHand);
 } else if(handClass==2.) {
  // Transverse carpal ligament: transverse collagen with a smaller oblique family.
  tendon=1.;
  across=p.y+.30*p.z-.09*x;
  along=x;
 } else if(handClass==3.) {
  // Lumbricals have exceptionally long fascicles along each digital ray.
  across=handRayCoordinate(p);
  along=p.y-.35*p.z;
 } else if(handClass==4. || handClass==5.) {
  // Opposed slips in the dorsal interossei converge toward the local tendon.
  // The palmar interossei have a single principal family.
  float slip=metacarpalSpace(p);
  across=(handClass==4. ? abs(slip) : slip)+.19*(p.y-1.67)+.12*p.z;
  along=p.y;
 }
}`;

export const finishHandFibers = `
if(handAmount>0.) {
 // Narrow collagen fascicles share a longitudinal course but differ in
 // spacing and intensity. Filter both bands as the projected hand shrinks.
 float warp=.7*sin(along*58.+across*19.)+.35*sin(along*87.-across*41.);
 float fibers=.60*resolvedWave(across*1940.+warp)+.29*resolvedWave(across*2610.-warp);
 float slip=resolvedWave(across*335.+.34*warp);
 fibers+=palmarSheet*.62*slip;
 if(handClass==2.) fibers=.74*fibers+.26*resolvedWave((across+.35*along)*1610.);
 float belly=.65*resolvedWave(across*1160.+warp)+.18*resolvedWave(across*1760.-1.3*warp);
 bundle=mix(bundle,mix(belly,fibers,tendon),handAmount);
 relief=mix(relief,bundle*mix(.64,.49,tendon),handAmount);
}`;

export const handColor = `
if(handAmount>0. && tendon>0.) {
 // Pearl-grey cord, a warmer sheet over the palm, and the fawn retinaculum
 // differ in diffuse response as well as fiber orientation and roughness.
 vec3 collagen=handClass==2. ? vec3(.62,.54,.47)
                             : mix(vec3(.70,.79,.87),vec3(.71,.60,.52),palmarSheet);
 diffuseColor.rgb*=mix(vec3(1.),collagen,handAmount*tendon);
 diffuseColor.rgb*=1.+handAmount*tendon*bundle*mix(.035,.065,palmarSheet);
}`;

export const handRoughness = `
if(handAmount>0.) {
 float collagen=handClass==2. ? .46 : mix(.30,.425,palmarSheet);
 roughnessFactor=mix(roughnessFactor,collagen-.038*bundle,handAmount*tendon);
}`;

// For each generated annular pulley, U runs along the finger and V wraps over
// the arch. Its fibers therefore run across the finger, transverse to the tendon.
export const pulleyVertex = `
varying vec2 vPulleyUv;
`;
export const pulleySurface = `
float phase=vPulleyUv.x*1950.+.52*sin(vPulleyUv.y*8.+vPulleyUv.x*63.);
float broad=sin(phase)*(1.-smoothstep(.7,2.7,fwidth(phase)));
float narrowPhase=phase*1.69-.38*sin(vPulleyUv.y*13.);
float narrow=sin(narrowPhase)*(1.-smoothstep(.7,2.7,fwidth(narrowPhase)));
float pulleyBundle=.65*broad+.35*narrow;
float shoulder=pow(abs(2.*vPulleyUv.y-1.),1.6);
diffuseColor.rgb*=1.+.070*pulleyBundle-.13*shoulder;
`;

export const pulleyRelief = `
vec3 dpdx=dFdx(-vViewPosition), dpdy=dFdy(-vViewPosition);
vec3 tx=cross(dpdy,normal), ty=cross(normal,dpdx);
float determinant=dot(dpdx,tx);
vec3 gradient=(tx*dFdx(pulleyBundle)+ty*dFdy(pulleyBundle))*sign(determinant)/max(abs(determinant),1e-8);
normal=normalize(normal-.00009*gradient);
`;
