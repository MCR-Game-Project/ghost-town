// Straight-track demonstration in feet and seconds. The whole consist shares one displacement.
export function departureMotion(distance,acceleration=2.1,maxSpeed=23){
 const ramp=Math.min(maxSpeed/acceleration,Math.sqrt(Math.max(0,distance)/acceleration));
 const speed=acceleration*ramp,cruise=Math.max(0,(distance-speed*ramp)/Math.max(speed,.001)),duration=2*ramp+cruise;
 return {duration,at(t){
  t=Math.max(0,Math.min(duration,t));
  if(t<ramp)return {distance:.5*acceleration*t*t,speed:acceleration*t};
  if(t<ramp+cruise)return {distance:.5*speed*ramp+speed*(t-ramp),speed};
  const remain=duration-t;return {distance:distance-.5*acceleration*remain*remain,speed:acceleration*remain};
 }};
}
export function createDeparture(distance){
 const profile=departureMotion(distance);let now=0,start=null,state="parked";
 return {get state(){return state},available:distance>=100,
  distanceAt(t){return start===null?0:profile.at(t-start).distance;},
  depart(){if(state==="parked"&&this.available){start=now;state="departing";}},
  reset(){state="parked";start=null;},
  update(t){now=t;if(start===null)return {distance:0,speed:0};const elapsed=Math.max(0,t-start);if(elapsed>=profile.duration)state="arrived";return profile.at(elapsed);}
 };
}
