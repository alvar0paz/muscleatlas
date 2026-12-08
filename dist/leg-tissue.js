import {limbProjection} from './limb-projection.js';
export {limbTendonDirection as legTendonDirection} from './limb-projection.js';

// Two charts are fitted to perpendicular cross-sections of each muscle.
// Across the flanks of a curved belly, a single projection would collapse
// and leave concentric rings. Evaluate the grains independently on the
// overlapping charts so interpolation never creates a false reversal.
export const legFunctions = `
varying float vCrossWidth;
struct LegGrain { float warm, bed, film, septum, strand, relief; };
LegGrain sampleBundles(float across,float along,vec2 seed,float calf) {
  float warp=mottling(vec2(across*31.,along*12.)+seed)-.5;
  float spacing=mottling(vec2(across*94.,along*9.)+seed+3.3)-.5;
  float u=across+.0043*warp+.0016*spacing;
  float broad=resolved(u*mix(259.,320.,calf)+2.3*warp+seed.x);
  float bundle=resolved(u*mix(790.,910.,calf)+broad*.71+spacing*3.4+seed.y);
  float fine=resolved(u*2420.+bundle*.83+spacing*1.35);
  float bed=mottling(vec2(u*160.,along*12.)+seed);
  float breaks=mottling(vec2(u*54.,along*32.)+seed+6.1);
  float ridge=broad*(.19+.63*breaks);
  float seam=smoothstep(.61,.97,broad)*smoothstep(.35,.82,breaks);
  float threads=(mottling(vec2(u*630.,along*43.)+seed+11.)-.5)*(1.-smoothstep(.25,.84,fwidth(u)*630.));
  return LegGrain(.76+.26*bed+.073*ridge+.059*bundle+.025*fine+.052*threads,bed,
                  .13+.34*breaks+.28*seam,seam,.61*bundle+.24*fine+.15*ridge,
                  .44*ridge+.51*bundle+.18*fine+.24*seam);
}
`;

export const legAppearance = `
float part=floor(255.*vColor.b+.5);
float across=vBundleUV.x, along=vBundleUV.y;
vec2 seed=vec2(part*.81+step(0.,vRest.x)*19.7,part*.43);
float calf=step(129.5,part);
LegGrain mainGrain=sampleBundles(across,along,seed,calf);
LegGrain flankGrain=sampleBundles(vCrossWidth,along,seed+vec2(15.4,7.3),calf);
${limbProjection}
bool oblique=part==102. || part==105. || part==110. || part==111. || part==132.;
primary*=smoothstep(oblique?.18:.26,oblique?.47:.60,align);
float bed=mix(flankGrain.bed,mainGrain.bed,primary);
float warm=mix(flankGrain.warm,mainGrain.warm,primary);
float film=mix(flankGrain.film,mainGrain.film,primary);
float seam=mix(flankGrain.septum,mainGrain.septum,primary);
float tendon=smoothstep(.12,.94,vColor.g);
// Pale collagen continues lengthwise into the tendon at the ends of oblique
// fascicles. Both collagen grain fields are attached to the undeformed mesh.
vec3 rp=vec3(abs(vRest.x),vRest.y,vRest.z);
float front=abs(rn.z)/max(.001,abs(rn.x)+abs(rn.z));
float cx=(rp.x-.075*rp.y)*810.+1.12*sin(rp.y*28.+rp.z*9.);
float cz=(rp.z+.045*rp.y)*840.+.82*sin(rp.y*24.+rp.x*17.);
float collagen=mix(resolved(cz)+.32*resolved(cz*2.7),resolved(cx)+.32*resolved(cx*2.7),front);
float strand=mix(mix(flankGrain.strand,mainGrain.strand,primary),.44*collagen,tendon);
float relief=mix(mix(flankGrain.relief,mainGrain.relief,primary),.30*collagen,tendon);
vec3 belly=uBase*vec3(warm*1.05,warm*(.88+.18*bed),warm*(.88+.20*bed));
belly=mix(belly,uPale,.025*film+.045*seam);
vec3 collagenTint=uPale*vec3(.86,.86,.84)*(.98+.045*collagen);
diffuseColor.rgb*=mix(belly,collagenTint,pow(tendon,.98)*.96);
`;
