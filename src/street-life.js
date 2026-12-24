// Reusable time-based sidewalk behavior and distance-based articulated gait.
// Inputs and outputs use feet, seconds, radians, and an unrotated town plat.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=t=>t*t*(3-2*t);
export function estimatedStreetCount(data,year,bushnellPopulation){
 const p=Number(data?.meta?.population??data?.population??bushnellPopulation);
 if(Number.isFinite(p)&&p>=0)return Math.max(p>0?2:0,Math.min(72,Math.round(p/58)));
 // No invented population: proxy by occupied commercial frontage for new towns.
 const stores=(data?.buildings||[]).filter(b=>/store|hotel|commercial|shop|bank/.test(b.kind||"")).length;
 return Math.min(72,Math.round(stores*.75));
}
export function safePath(ax,az,bx,bz,clear,step=3){
 const length=Math.hypot(bx-ax,bz-az);
 const n=Math.max(1,Math.ceil(length/step));
 for(let i=0;i<=n;i++){const u=i/n;if(!clear(ax+(bx-ax)*u,az+(bz-az)*u))return false;}
 return true;
}
// Walk from A to B, brake naturally, pause and turn, then return. The same
// distance accumulator drives the stride, so walk speed and legs stay in sync.
export function routeMotion(a,elapsed){
 const dx=a.bx-a.ax,dz=a.bz-a.az,L=Math.hypot(dx,dz);
 if(L<.05)return {x:a.x,z:a.z,yaw:a.yaw||0,speed:0,distance:0};
 const v=Math.max(.6,a.speed||2.8),ramp=Math.min(.72,L/v*.3),travel=L/v+ramp,turn=1.05,leg=travel+turn;
 const initial=clamp(((a.x-a.ax)*dx+(a.z-a.az)*dz)/(L*L),0,1);
 const t=Math.max(0,elapsed)+ramp+initial*Math.max(0,travel-2*ramp);
 const n=Math.floor(t/leg),local=t-n*leg,going=n%2===0;
 let dist,speed,angle=0;
 if(local<ramp){speed=v*local/ramp;dist=.5*speed*local;}
 else if(local<travel-ramp){speed=v;dist=v*(local-ramp*.5);}
 else if(local<travel){const rem=travel-local;speed=v*rem/ramp;dist=L-.5*speed*rem;}
 else{speed=0;dist=L;angle=Math.PI*smooth(clamp((local-travel)/turn,0,1));}
 const u=going?dist/L:1-dist/L;
 return {x:a.ax+dx*u,z:a.az+dz*u,yaw:Math.atan2(dx,dz)+(going?0:Math.PI)+angle,speed,distance:n*L+dist};
}
export function legIK(z,lift,scale=1){
 // Ankle target relative to hip. Flexing knees absorbs vertical motion; a
 // planted shoe is level. The renderer's sole contact then anchors root Y.
 const L1=1.36,L2=1.34;
 let down=2.49-lift;
 const maxZ=Math.sqrt(Math.max(0,(L1+L2-.018)**2-down*down));
 z=clamp(z,-maxZ,maxZ);
 const r2=down*down+z*z;
 const knee=Math.acos(clamp((r2-L1*L1-L2*L2)/(2*L1*L2),-.99999,.99999));
 const hip=Math.atan2(-z,down)-Math.atan2(L2*Math.sin(knee),L1+L2*Math.cos(knee));
 return {hip,knee,ankle:-(hip+knee),z,lift};
}
// Stance covers 62% of the cycle. Feet travel backwards relative to the
// moving root during contact (no treadmill look), then an arcing swing.
export function gaitForDistance(distance, speed, height=1, skirt="none",phase=0){
 const stride=(skirt==="full"||skirt==="bustle"?2.25:skirt!=="none"?2.65:3.35)*height;
 const cycle=distance/stride+phase,stance=.62;
 const moving=clamp(speed/.9,0,1);
 const foot=(shift)=>{
  const q=((cycle+shift)%1+1)%1;
  let z,lift;
  if(q<stance){z=stride*(stance*.5-q);lift=0;}
  else{const t=(q-stance)/(1-stance);z=stride*stance*(smooth(t)-.5);lift=Math.sin(Math.PI*t)**1.6*.28*height;}
  const leg=legIK(z/height*moving,lift/height*moving);
  const blend=(v,idle)=>idle+(v-idle)*moving;
  return {hip:blend(leg.hip,.015),knee:blend(leg.knee,.045),ankle:blend(leg.ankle,-.06),contact:lift<.0001};
 };
 const swing=Math.sin((cycle-.05)*Math.PI*2)*moving;
 return {left:foot(0),right:foot(.5),swing,weight:Math.cos(cycle*Math.PI*2)*moving,move:moving,cycle};
}
