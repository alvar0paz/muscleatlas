// Fascicle paths are baked independently for each source muscle. The second
// chart carries the grain across flanks where the first projection collapses.
import {limbProjection} from './limb-projection.js';

export const armFunctions = `
varying float vCrossWidth;
struct ArmGrain { float tone, seam, strand, relief, collagen; };
ArmGrain armGrain(float u,float v,vec2 seed,float frequency) {
  float drift=mottling(vec2(u*38.,v*11.)+seed)-.5;
  float spacing=mottling(vec2(u*85.,v*17.)+seed+5.1)-.5;
  float x=u+.0038*drift+.0017*spacing;
  float broad=resolved(x*frequency+1.15*spacing+seed.x);
  float middle=resolved(x*frequency*2.82+.94*broad+1.73*spacing+seed.y);
  float fine=resolved(x*frequency*7.72+1.15*middle+.56*drift);
  float breaks=mottling(vec2(x*66.,v*33.)+seed+1.7);
  float seam=smoothstep(.60,.97,broad)*smoothstep(.30,.82,breaks);
  float strand=.57*middle+.26*fine+.17*broad;
  float bed=mottling(vec2(x*157.,v*18.)+seed+7.2);
  float tone=.78+.21*bed+.089*broad*(.4+.6*breaks)+.069*middle+.032*fine;
  float relief=.39*broad*(.35+.65*breaks)+.53*middle+.21*fine+.20*seam;
  float collagen=.72*resolved(u*1320.+1.3*drift+seed.x)
                +.28*resolved(u*2690.+.64*spacing+seed.y);
  return ArmGrain(tone,seam,strand,relief,collagen);
}
`;

export const armAppearance = `
float part=floor(255.*vColor.b+.5);
float across=vBundleUV.x, along=vBundleUV.y;
vec2 seed=vec2(part*.77+19.1*step(0.,vRest.x),part*.53);
bool forearm=part>=160.;
// At wrist magnification the transverse plate resolves finer fascicles.
bool wristPlate=part==163.;
float frequency=wristPlate ? 735. : forearm ? 415. : 332.;
ArmGrain face=armGrain(across,along,seed,frequency);
ArmGrain flank=armGrain(vCrossWidth,along,seed+vec2(13.2,8.7),frequency);
${limbProjection}
// Keep the nearly transverse pronator quadratus and the supinator wrap in
// their own longitudinal frames. The triangular anconeus also spans two axes.
bool fan=part==142. || (part>=145. && part<=147.) || part==163. || part==164.;
primary*=smoothstep(fan?.09:.19,fan?.42:.53,align);
float seam=mix(flank.seam,face.seam,primary);
float warm=mix(flank.tone,face.tone,primary);
float tendon=smoothstep(.11,.93,vColor.g);
if(wristPlate)warm=mix(.91,warm,.70);
float film=.17+.28*mottling(vec2(along*27.,across*58.)+seed)+.28*seam;
float collagen=mix(flank.collagen,face.collagen,primary);
float strand=mix(mix(flank.strand,face.strand,primary),collagen*.34,tendon);
float relief=mix(mix(flank.relief,face.relief,primary),collagen*.27,tendon);
if(wristPlate)relief*=.42;
// The central palmar aponeurosis broadens beyond the wrist in the source.
float palmarSheet=part==168. ? 1.-smoothstep(1.710,1.762,vRest.y) : 0.;
vec3 belly=uBase*vec3(warm*1.065,warm*.925,warm*.94);
belly=mix(belly,uPale,.026*film+.051*seam);
vec3 pearl=uPale*mix(vec3(.91,.93,.92),vec3(.83,.77,.69),palmarSheet);
diffuseColor.rgb*=mix(belly,pearl*(.98+.046*collagen),.97*pow(tendon,.91));
`;
