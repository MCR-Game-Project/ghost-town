// Feet, seconds and radians; forward is +z. Reusable for any town.
const TAU=2*Math.PI;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=t=>t*t*(3-2*t);
export const HORSE_DIMENSIONS={driving:{height:4.95,scale:1,halfWidth:.88},draft:{height:5.35,scale:1.08,halfWidth:1.02}};
// Four-beat walk (left hind, left fore, right hind, right fore).
// Diagonal pairs for trot. Stance displacement exactly cancels travel at
// constant forward speed; swing passes the planted leg above the road.
export function hoofMotion(distance,speed,leg,scale=1,seed=0){
 const trot=speed>7.2,stride=(trot?8.2:5.1)*scale,stance=trot?.49:.65;
 const phases=trot?[0,.5,.5,0]:[.25,.75,0,.5]; // LF RF LH RH
 const q=((distance/stride+phases[leg]+seed*.117)%1+1)%1;
 const move=clamp(speed/.9,0,1);
 let z,lift,tilt;
 if(q<stance){z=stride*(stance/2-q);lift=0;tilt=0;}
 else {const t=(q-stance)/(1-stance);z=stride*stance*(smooth(t)-.5);lift=(trot?.77:.49)*scale*Math.sin(Math.PI*t)**1.45;tilt=.34*Math.sin(TAU*t);}
 return {z:z*move,lift:lift*move,tilt:tilt*move,contact:q<stance||move===0,phase:q};
}
// Two-link sagittal plane solve. Choose anterior carpus or posterior hock.
export function solveLowerLeg(y0,z0,y1,z1,l1,l2,bend){
 const dy=y1-y0,dz=z1-z0,dist=Math.hypot(dy,dz),d=clamp(dist,.001,l1+l2-.001);
 const uy=dy/(dist||1),uz=dz/(dist||1);
 const along=(l1*l1-l2*l2+d*d)/(2*d),perp=Math.sqrt(Math.max(0,l1*l1-along*along));
 return {y:y0+uy*along+uz*perp*bend,z:z0+uz*along-uy*perp*bend};
}
// Capsule-shaped path along a broad straight street, U-turns with finite
// radius. No reversing in place, instantaneous heading change or teleport.
export function ovalRoute({axis="x",at,from,to,radius=11,speed=4.6,phase=0}){
 const length=Math.max(1,to-from),total=2*length+TAU*radius;
 return {axis,at,from,to,radius,speed,phase,length,total};
}
export function ovalPose(route,elapsed){
 const {axis,at,from,to,radius:r,length:L,total,speed}=route;
 const distance=Math.max(0,elapsed)*speed+route.phase;
 let d=((distance%total)+total)%total,s,c,ds,dc,curvature=0,turn=Math.floor(distance/total)*TAU;
 if(d<L){s=from+d;c=-r;ds=1;dc=0;}
 else if(d<L+Math.PI*r){const a=(d-L)/r;s=to+r*Math.sin(a);c=-r*Math.cos(a);ds=Math.cos(a);dc=Math.sin(a);curvature=Math.sin(Math.PI*a/Math.PI)**.5/r;turn+=a;}
 else if(d<2*L+Math.PI*r){turn+=Math.PI;s=to-(d-L-Math.PI*r);c=r;ds=-1;dc=0;}
 else {const a=(d-2*L-Math.PI*r)/r;s=from-r*Math.sin(a);c=r*Math.cos(a);ds=-Math.cos(a);dc=-Math.sin(a);curvature=Math.sin(a)**.5/r;turn+=Math.PI+a;}
 return axis==="x"?{x:s,z:at+c,yaw:Math.atan2(ds,dc),distance,speed,curvature:-curvature,turnRadians:-turn}:{x:at+c,z:s,yaw:Math.atan2(dc,ds),distance,speed,curvature,turnRadians:turn};
}
export function wheelAngle(distance,radius){return distance/Math.max(.01,radius);}

// Choose a broad roadway from the actual town records. Reserve one loop
// per street, inside an uninterrupted block, clear of the cross-street
// mouths and building setbacks. No Bushnell coordinate constants.
export function routeForWagon(data,prop,used=new Set(),{minWidth=58,avoidStreet}={}){
 const roads=(data.streets||[]).filter(s=>s.axis&&!s.points&&s.width>=minWidth);
 const candidates=roads.filter(s=>!used.has(s.name)&&s.name!==avoidStreet).map(s=>{
  const along=s.axis==="x"?prop.x:prop.z,across=s.axis==="x"?prop.z:prop.x;
  return {s,along,gap:Math.abs(across-s.at)+Math.max(0,s.from-along,along-s.to)};
 }).sort((a,b)=>a.gap-b.gap);
 for(const {s,along,gap} of candidates){
  if(gap>45)continue;
  const cuts=(data.streets||[]).filter(o=>o.axis&&o.axis!==s.axis&&o.from<=s.at&&o.to>=s.at&&o.at>s.from&&o.at<s.to).map(o=>[o.at-o.width/2,o.at+o.width/2]).sort((a,b)=>a[0]-b[0]);
  const spans=[];let end=s.from;
  for(const [a,b] of cuts){if(a>end)spans.push([end,a]);end=Math.max(end,b);}
  if(end<s.to)spans.push([end,s.to]);
  const viable=spans.map(([a,b])=>[a+34,b-34]).filter(([a,b])=>b-a>=75)
   .sort(([a,b],[c,d])=>Math.abs(clamp(along,a,b)-along)-Math.abs(clamp(along,c,d)-along));
  if(!viable.length)continue;
  let [from,to]=viable[0];if(to-from>240){const center=clamp(along,from+120,to-120);from=center-120;to=center+120;}
  const radius=Math.min(15.5,(s.width-30)/2),phase=clamp(along-from,15,to-from-15);
  return {...ovalRoute({axis:s.axis,at:s.at,from,to,radius,speed:4.6,phase}),street:s.name,width:s.width};
 }
 return null;
}
