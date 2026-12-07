// The bake identifies each named facial muscle in the blue vertex channel.
// These reference-guided fields use the rest coordinates of the Écorché model.
export const facialCoordinates = `
// Continuous elongated patches let fascicles merge and reappear along a path.
float fascicleHash(vec2 cell) {
 vec3 q=fract(vec3(cell.xyx)*vec3(.1031,.1030,.0973));
 q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
}
float fascicleField(vec2 uv) {
 vec2 cell=floor(uv), f=fract(uv);
 f=f*f*(3.0-2.0*f);
 float a=mix(fascicleHash(cell),fascicleHash(cell+vec2(1,0)),f.x);
 float b=mix(fascicleHash(cell+vec2(0,1)),fascicleHash(cell+1.0),f.x);
 float visible=1.0-smoothstep(.4,1.4,max(fwidth(uv.x),fwidth(uv.y)));
 return (2.0*mix(a,b,f.y)-1.0)*visible;
}
float facialAcross(float kind) {
 vec3 p=vTissuePosition;
 float x=abs(p.x);
 if(kind==1.0) {
  // Frontalis ascends from the brow and follows the curvature of the forehead.
  float height=clamp((p.y-3.215)/.140,0.0,1.0);
  return x*(1.0-.18*height)+.003*sin(height*3.14+x*18.0);
 }
 if(kind==2.0 || kind==3.0) {
  // The lateral canthus recedes in Z; measure both oculi arcs in a local
  // oblique plane to keep their curvature around the outer eye.
  float lateral=dot(vec2(x-.059,p.z-.182),normalize(vec2(.92,-.40)));
  float vertical=p.y-3.189-.055*lateral;
  return length(vec2(lateral,vertical*(kind==3.0 ? 1.47 : 1.12)));
 }
 if(kind==4.0) {
  float vertical=p.y-3.069+.0015*cos(p.x*72.0);
  // Long labial slips run across the center and turn into the commissures.
  // Keep the field continuous between the paired source meshes at the midline.
  float radial=pow(pow(x,3.0)+pow(abs(1.43*vertical),3.0),1.0/3.0);
  float central=(1.0-smoothstep(.006,.049,x))*smoothstep(.001,.021,vertical);
  return radial+central*.32*p.x;
 }
 if(kind==5.0) {
  // The temporal sheet converges toward the mandibular coronoid region.
  return .11*atan(p.z-.13,max(.007,p.y-3.09));
 }
 if(kind==6.0 || kind==7.0) {
  // Superficial fibers descend posteroinferiorly, deep fibers more vertically.
  float slope=kind==6.0 ? .56 : .04;
  return p.z-slope*(p.y-3.03)+.20*x;
 }
 return vFiberCoordinates.x;
}
`;

export const facialSurface = `
float tendon=smoothstep(.10,.86,vColor.g);
float kind=floor(vColor.b*8.0+.5);
float across=facialAcross(kind), along=vFiberCoordinates.y;
vec3 p=vTissuePosition;
// A coarse ribbon and a strand field have independent spacing and run lengths.
// This avoids an embossed ring pattern around the eyelid and mouth openings.
if(kind==4.0) along=p.x;
vec2 bundleUV=vec2(across*470.0,along*36.0);
float drift=fascicleField(vec2(across*46.0+1.8,along*21.0-1.6));
float bundle=fascicleField(bundleUV+vec2(.47*drift,.24));
float fine=fascicleField(vec2(across*1590.0+.73*drift,along*69.0));
if(kind==4.0) {
 float crossing=(1.0-smoothstep(.006,.042,abs(p.x)))*smoothstep(3.073,3.093,p.y);
 float oblique=fascicleField(vec2((p.y-.27*p.x)*980.0,p.x*56.0)-4.3);
 fine=mix(fine,oblique,.65*crossing);
}
// Subtle perimysial variation. Palpebral bundles are especially delicate.
float softness=kind==3.0 ? .60 : kind==4.0 ? .74 : 1.0;
float septum=smoothstep(.36,.79,bundle)*(.46+.23*drift);
float aponeurosis=kind==1.0 ? smoothstep(3.317,3.353,p.y)*(.29+.10*septum) : 0.0;
float connective=max(tendon,aponeurosis);
vec3 pigment=mix(uBase,uPale,connective);
pigment=mix(pigment,uPale,septum*(1.0-connective)*.044*softness);
float relief=softness*mix(.28*bundle+.09*fine,.12*bundle+.05*fine,connective);
diffuseColor.rgb*=pigment*(1.0+softness*(.067*bundle+.037*fine));`;
