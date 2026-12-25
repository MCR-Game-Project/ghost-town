// Reusable foot/second vehicle routes. No specific town coordinates.
import {ovalRoute,ovalPose} from "./equine-motion.js";
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function automobileRoutes(data,year,horseRoutes=[],limit=year<1920?1:2,{modernPaved=false}={}){
  if(year<1905)return [];
  const roads=(data.streets||[]).filter(s=>s.axis&&!s.points&&s.width>=58&&!horseRoutes.some(r=>r.street===s.name));
  const crossings=data.streets||[],buildings=data.buildings||[];
  const candidates=[];
  for(const road of roads){
    // The narrow reconstructed modern East Main paving is not suitable for a U-turn.
    if(modernPaved&&road.width===70&&/East Main Street/.test(road.name))continue;
    const cuts=crossings.filter(o=>o.axis&&o.axis!==road.axis&&o.from<=road.at&&o.to>=road.at&&o.at>road.from&&o.at<road.to).map(o=>[o.at-o.width/2,o.at+o.width/2]).sort((a,b)=>a[0]-b[0]);
    let cursor=road.from;const spans=[];
    for(const [a,b] of cuts){if(a>cursor)spans.push([cursor,a]);cursor=Math.max(cursor,b);}
    if(cursor<road.to)spans.push([cursor,road.to]);
    for(const [a,b] of spans){
      const radius=13.4,margin=radius+13,lo=a+margin,hi=b-margin;
      if(hi-lo<75)continue;
      const nearby=buildings.filter(v=>{const along=road.axis==="x"?v.x:v.z,across=road.axis==="x"?v.z:v.x;return along>=a&&along<=b&&Math.abs(across-road.at)<115;});
      if(!nearby.length)continue;
      const commercial=nearby.filter(v=>v.kind==="commercial"||/shop|store|bank|hotel|business|retail/i.test(v.use||"")).length;
      const center=nearby.reduce((sum,v)=>sum+(road.axis==="x"?v.x:v.z),0)/nearby.length;
      const from=clamp(center-82,lo,Math.max(lo,hi-164)),to=Math.min(hi,from+164);
      const route={...ovalRoute({axis:road.axis,at:road.at,from,to,radius,speed:1,phase:26}),street:road.name,width:road.width,cruise:year<1918?11:year<1935?16:20};
      candidates.push({route,score:commercial*4+nearby.length+road.width*.1});
    }
  }
  candidates.sort((a,b)=>b.score-a.score||a.route.street.localeCompare(b.route.street)||a.route.from-b.route.from);
  const used=new Set(),out=[];
  for(const {route} of candidates){if(used.has(route.street))continue;used.add(route.street);out.push(route);if(out.length>=limit)break;}
  return out;
}
// Route-based car state. Brakes for the U-turn, accelerates out of the bend;
// integrate actual travel (not wall-clock phase) so tyres don't slide.
export function createAutomobileMotion(route){
  let distance=0,speed=0,last=null;
  return {update(t){
    const dt=last===null?0:clamp(t-last,0,.1);last=t;
    const along=((distance+route.phase)%route.total+route.total)%route.total;
    const L=route.length,A=Math.PI*route.radius;
    const straight=along<L?L-along:along>=L+A&&along<2*L+A?2*L+A-along:0;
    const target=straight>0?Math.min(route.cruise,Math.sqrt(6.5**2+2*5*straight)):6.5;
    const previous=speed,next=speed+clamp(target-speed,-5*dt,3.2*dt);
    distance+=(speed+next)*dt/2;speed=next;
    return {...ovalPose(route,distance),distance,speed,acceleration:dt?(next-previous)/dt:0};
  }};
}
export function automobileWheelState(distance,radius,x,wheelbase,curvature,turnRadians,front){
  const axleDistance=distance-x*turnRadians;
  const steer=front?clamp(Math.atan2(wheelbase*curvature,1-x*curvature),-.70,.70):0;
  return {angle:axleDistance/Math.max(.01,radius),steer};
}
// Capsule centerline clearance for parked vehicles, including both turn ends.
export function carRouteClear(route,x,z,margin=8){
  const along=route.axis==="x"?x:z,across=(route.axis==="x"?z:x)-route.at;
  const nearest=clamp(along,route.from,route.to);
  return Math.abs(Math.hypot(along-nearest,across)-route.radius)>=margin;
}
