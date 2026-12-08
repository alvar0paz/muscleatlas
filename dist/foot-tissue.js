// Only the three byte values assigned by the foot bake use these fields.
// The two UV channels on cord-like structures encode the offset from the
// local center of the tendon, including the separate forks on the toes.
export const prepareFoot = `
float footClass=floor(vColor.b*255.+.5);
bool footTube=footClass==4. || footClass==8.;
bool footIntrinsic=footClass==12.;
vec2 footSlope=vec2(0.);
if(footTube){
 vec2 radial=vFiberCoordinates-vec2(.5);
 float r2=max(dot(radial,radial),.0000002);
 float angle=atan(radial.y,radial.x+.0000001);
 // A modest, smooth rotation represents the change in fascicle direction
 // approaching the calcaneal insertion. Twist varies between individuals.
 float twist=footClass==8. ? .76*smoothstep(.09,.41,vTissuePosition.y) : 0.;
 angle-=twist;
 vec2 circumferential=vec2(-radial.y,radial.x)/r2;
 footSlope=vec2(dot(circumferential,dFdx(radial)),dot(circumferential,dFdy(radial)))-vec2(dFdx(twist),dFdy(twist));
 across=angle*.012;
 along=vTissuePosition.y-vTissuePosition.z*.89-.45*abs(vTissuePosition.x);
}
`;

// Use the analytic angular derivative for filtering even where an angle
// wraps from pi to -pi. Broad fascicles and shallow surface fibers respond
// to the same longitudinal direction under the moving studio lights.
export const finishFoot = `
if(footTube){
 float theta=across/.012;
 float width=abs(footSlope.x)+abs(footSlope.y);
 float warp=.29*sin(along*39.+2.*theta)+.18*sin(along*62.-3.*theta);
 float n=footClass==8. ? 29. : 14.;
 float fibers=sin(n*theta+warp)*(1.-smoothstep(.8,2.9,n*width));
 float fineCount=n+8.;
 float superfine=sin(fineCount*theta-.46*warp)*(1.-smoothstep(.8,2.9,fineCount*width));
 float broad=sin(5.*theta+.38*sin(along*29.))*(1.-smoothstep(.8,2.9,5.*width));
 bundle=.47*fibers+.21*superfine+.32*broad;
 relief=bundle*mix(.48,.32,tendon);
} else if(footIntrinsic) {
 float warp=.36*sin(along*63.+across*41.);
 bundle=.69*resolvedWave(across*1020.+warp)+.31*resolvedWave(across*1730.-warp);
 relief=.54*bundle;
}`;

export const footColor = `
if(footTube){
 vec3 collagen=footClass==8. ? vec3(.79,.83,.84) : vec3(.69,.78,.84);
 diffuseColor.rgb*=mix(vec3(1.),collagen,tendon);
 diffuseColor.rgb*=1.+bundle*.043*tendon;
}`;

export const footRoughness = `
if(footTube){
 roughnessFactor=mix(roughnessFactor,(footClass==8. ? .355 : .315)-.037*bundle,tendon);
}`;

export const fasciaVarying='varying vec2 vFasciaUv;';
export const fasciaSurface = `
float u=vFasciaUv.x,v=vFasciaUv.y;
// U follows the width of the fan, so constant U follows the central trunk
// and ends within the same digital slip. A few oblique fibers cross the
// prevailing heel-to-toe bundles, as in Stecco et al. (J Anat 2013).
float drift=.75*sin(v*51.+u*12.)+.26*sin(v*114.-u*9.);
float major=u*91.+.52*sin(v*30.+u*11.);
float mid=u*282.+drift;
float fine=u*607.-drift;
float oblique=u*232.+v*469.;
float fascialField=.41*sin(major)*(1.-smoothstep(.8,2.8,fwidth(major)))
 +.32*sin(mid)*(1.-smoothstep(.8,2.8,fwidth(mid)))
 +.18*sin(fine)*(1.-smoothstep(.8,2.8,fwidth(fine)))
 +.09*sin(oblique)*(1.-smoothstep(.8,2.8,fwidth(oblique)));
diffuseColor.rgb*=1.+.10*fascialField;
`;
export const fasciaNormal = `
vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
vec3 rx=cross(dy,normal),ry=cross(normal,dx);
float det=dot(dx,rx);
vec3 gradient=(rx*dFdx(fascialField)+ry*dFdy(fascialField))*sign(det)/max(abs(det),1e-8);
normal=normalize(normal-.00014*gradient);
vec3 transverse=rx*dFdx(vFasciaUv.x)+ry*dFdy(vFasciaUv.x);
vec3 alongFiber=cross(normal,transverse);
if(dot(alongFiber,alongFiber)>1e-20){
 tbn=mat3(normalize(alongFiber),normalize(cross(normal,alongFiber)),normal);
}
`;
