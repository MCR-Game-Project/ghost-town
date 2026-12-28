// Grounded, repeatable street activities. Travel distance remains continuous,
// so the existing foot-contact solver drives locomotion even during braking.
// These are illustrative roles; no historical individual is identified.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=v=>{v=clamp(v);return v*v*(3-2*v);};
const lerp=(a,b,t)=>a+(b-a)*t;
const turn=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*smooth(t);

export function errandMotion(a,elapsed){
 const dx=a.bx-a.ax,dz=a.bz-a.az,L=Math.hypot(dx,dz);
 const facing=Math.atan2(dx,dz),target=a.stopYaw??facing;
 if(L<.1)return {x:a.ax,z:a.az,yaw:target,speed:0,distance:0,dwell:1,stage:"browse",gesture:0};
 const v=Math.max(.75,a.speed||2.3),ramp=Math.min(.85,L/v*.34);
 const travel=L/v+ramp,turnTime=1.15,hold=a.activity==="delivery"?5.8:7.4,rest=2.7;
 const cycle=2*travel+3*turnTime+hold+rest;
 const t=Math.max(0,elapsed)+(a.activityOffset||0),n=Math.floor(t/cycle);
 let k=t-n*cycle,dist=0,walk=0,yaw=facing,dwell=0,gesture=0,stage="approach";
 const rampDistance=q=>{
   if(q<ramp)return [.5*v*q*q/ramp,v*q/ramp];
   if(q<travel-ramp)return [v*(q-ramp*.5),v];
   const rem=travel-q;return [L-.5*v*rem*rem/ramp,v*rem/ramp];
 };
 if(k<travel){[dist,walk]=rampDistance(k);}
 else if((k-=travel)<turnTime){dist=L;yaw=turn(facing,target,k/turnTime);stage="turn";}
 else if((k-=turnTime)<hold){
   dist=L;yaw=target;dwell=smooth(k/.55)*smooth((hold-k)/.55);
   gesture=dwell*Math.sin(Math.PI*clamp((k-.7)/(hold-1.4)))**2;
   stage=a.activity==="delivery"?"inspect":"browse";
 }
 else if((k-=hold)<turnTime){dist=L;yaw=turn(target,facing+Math.PI,k/turnTime);stage="turn";}
 else if((k-=turnTime)<travel){const [d,s]=rampDistance(k);dist=L-d;walk=s;yaw=facing+Math.PI;stage="return";}
 else if((k-=travel)<rest){dist=0;yaw=facing+Math.PI;stage="rest";}
 else{dist=0;yaw=turn(facing+Math.PI,facing,(k-rest)/turnTime);stage="turn";}
 const returned=["return","rest"].includes(stage)||t-n*cycle>=travel+2*turnTime+hold;
 return {x:a.ax+dx*dist/L,z:a.az+dz*dist/L,yaw,speed:walk,distance:n*2*L+(returned?2*L-dist:dist),dwell,gesture,stage};
}

// Shared clock, separate turns. Speech and listening don't overlap between
// partners; pauses and small nods are synchronized without looping mouth flaps.
export function conversationTurn(elapsed,group,member,number=2){
 const slot=3.4,cycle=slot*number+1.1;
 const t=((Math.max(0,elapsed)+(group%13)*.51)%cycle+cycle)%cycle;
 const active=Math.min(number-1,Math.floor(t/slot)),u=t-active*slot;
 const speaking=active===member&&t<slot*number?smooth((u-.24)/.32)*smooth((slot-.34-u)/.43):0;
 const listening=active!==member&&t<slot*number?smooth((u-.2)/.35)*smooth((slot-u)/.35):0;
 const gesture=speaking*(.40+.60*Math.sin(Math.PI*clamp((u-.45)/2.25))**2);
 return {speaking,listening,gesture,active};
}

// Make a short path parallel to the shop front. The caller supplies the actual
// obstacle/boardwalk clearance function; no map-specific coordinates needed.
export function frontageErrand(spot,clear,surfaceY,kind="browse"){
 const fx=spot.fx,fz=spot.fz;
 if(!Number.isFinite(fx)||!Number.isFinite(fz))return null;
 const bz=spot.z,bx=spot.x;
 for(const side of [-1,1])for(const length of [14,10,7]){
   const ax=bx+fz*length*side,az=bz-fx*length*side;
   const n=Math.ceil(length/.6),base=surfaceY(bx,bz);
   let safe=true;
   for(let i=0;i<=n;i++){
     const x=lerp(ax,bx,i/n),z=lerp(az,bz,i/n);
     if(!clear(x,z)||Math.abs(surfaceY(x,z)-base)>.24){safe=false;break;}
   }
   if(safe)return {kind:"walk",activity:kind,ax,az,bx,bz,x:ax,z:az,y:surfaceY(ax,az),yaw:Math.atan2(bx-ax,bz-az),stopYaw:Math.atan2(-fx,-fz),speed:kind==="delivery"?1.95:2.5};
 }
 return null;
}
