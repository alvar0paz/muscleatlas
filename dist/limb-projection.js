export const limbProjection = `
vec2 vd=vec2(dFdx(along),dFdy(along));
vec2 perpendicular=vec2(vd.y,-vd.x);
vec2 ud=vec2(dFdx(across),dFdy(across));
vec2 sideDeriv=vec2(dFdx(vCrossWidth),dFdy(vCrossWidth));
float mainArea=abs(dot(ud,perpendicular)),sideArea=abs(dot(sideDeriv,perpendicular));
float primary=smoothstep(.22,.58,mainArea/max(1e-16,mainArea+sideArea));
// A chart can retain area while bending transversely near a cap. Favor the
// second field there, allowing steeper anatomical angles at the medial knee
// and in the adductor and soleus portions.
vec3 px=dFdx(vRest), py=dFdy(vRest);
vec3 restCross=cross(px,py), rn=restCross/max(length(restCross),1e-12);
vec3 ex=cross(py,rn), ey=cross(rn,px);
vec3 mainAxis=cross(rn,ex*ud.x+ey*ud.y), longAxis=ex*vd.x+ey*vd.y;
float align=abs(dot(mainAxis,longAxis))/max(1e-28,length(mainAxis)*length(longAxis));
`;

export const limbTendonDirection = `
vec3 sideFiber=cross(normal,rx*sideDeriv.x+ry*sideDeriv.y);
if(dot(sideFiber,sideFiber)>1e-26){
  sideFiber=normalize(sideFiber);
  if(dot(sideFiber,fiber)<0.)sideFiber=-sideFiber;
  fiber=normalize(mix(sideFiber,fiber,primary));
}
vec3 lengthGradient=(rx*vd.x+ry*vd.y)*sign(det);
lengthGradient-=normal*dot(normal,lengthGradient);
if(dot(lengthGradient,lengthGradient)>1e-25){
  vec3 tendonTangent=normalize(lengthGradient);
  if(dot(fiber,tendonTangent)<0.)tendonTangent=-tendonTangent;
  fiber=normalize(mix(fiber,tendonTangent,smoothstep(.15,.89,tendon)));
}
`;
