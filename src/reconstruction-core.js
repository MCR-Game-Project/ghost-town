// Town-independent photo-to-facade analysis. All coordinates normalized; no
// hidden historical facts or inferred dates. This is image processing, not
// survey-grade photogrammetry or a trained architectural recognition model.
export const VERSION = 1;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const median=a=>{const s=[...a].sort((a,b)=>a-b);return s[Math.floor(s.length/2)]||0;};
const luminance=(data,i)=>.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
function integral(a,w,h){const stride=w+1,b=new Float64Array((w+1)*(h+1));for(let y=0;y<h;y++){let s=0;for(let x=0;x<w;x++){s+=a[y*w+x];b[(y+1)*stride+x+1]=b[y*stride+x+1]+s;}}return b;}
function sum(b,w,x0,y0,x1,y1){const s=w+1;return b[y1*s+x1]-b[y1*s+x0]-b[y0*s+x1]+b[y0*s+x0];}
function gray(img){const a=new Float32Array(img.width*img.height);for(let k=0;k<a.length;k++)a[k]=luminance(img.data,k*4);return a;}
function fitLine(points,fallback){if(points.length<4)return fallback;const slopes=[];for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++)if(points[j][0]-points[i][0]>.15)slopes.push((points[j][1]-points[i][1])/(points[j][0]-points[i][0]));const m=clamp(median(slopes),-.75,.75),b=median(points.map(([x,y])=>y-m*x));return x=>clamp(m*x+b,.015,.985);}
export function validQuad(q){if(!Array.isArray(q)||q.length!==4||q.some(p=>!Array.isArray(p)||p.length!==2||p.some(v=>!Number.isFinite(v)||v<0||v>1)))return false;let a=0;for(let i=0;i<4;i++){const [x,y]=q[i],[xx,yy]=q[(i+1)%4],[xxx,yyy]=q[(i+2)%4];if((xx-x)*(yyy-yy)-(yy-y)*(xxx-xx)<.0005)return false;a+=x*yy-xx*y;}return a>.025;}
export function proposeQuad(img){
 const {width:w,height:h,data}=img;const g=gray(img),points=[],base=[],edge=[],sky=(x,y)=>{const k=(y*w+x)*4,r=data[k],gg=data[k+1],b=data[k+2];return b>r+8&&b>=gg-5&&g[y*w+x]>108||g[y*w+x]>216&&Math.abs(r-b)<18;};
 // Robust sky-to-building transition estimate at sampled columns. If a clear
 // skyline is absent, the crop is intentionally broad and flagged for review.
 for(let x=Math.floor(w*.10);x<w*.91;x+=Math.max(3,Math.floor(w/28))){
  let y=3,run=0,found=false;for(;y<h*.68;y++){if(sky(x,y))run++;else if(run>h*.035&&!sky(x,y)&&!sky(x,Math.min(h-1,y+5))&&!sky(x,Math.min(h-1,y+11))){found=true;break;}else run=Math.max(0,run-2);}
  if(found&&y>h*.025)points.push([x/w,y/h]);
  let best=0,by=h*.91;for(let yy=Math.floor(h*.72);yy<h*.98;yy++){let v=0;for(let d=-3;d<=3;d++){let xx=clamp(x+d,1,w-2);v+=Math.abs(g[(yy+1)*w+xx]-g[(yy-1)*w+xx]);}if(v>best){best=v;by=yy;}}
  if(best>85)base.push([x/w,by/h]);
 }
 const roofLine=fitLine(points,()=>.10),baseLine=fitLine(base,()=>.94);
 const left=.025,right=.975;let q=[[left,roofLine(left)],[right,roofLine(right)],[right,baseLine(right)],[left,baseLine(left)]];
 if(!validQuad(q))q=[[.025,.10],[.975,.10],[.975,.94],[.025,.94]];
 return {quad:q,confidence:points.length>=12?'candidate':'low',warnings:['Confirm the four facade corners before accepting. Automatic bounds may include sky, neighboring structures, or foreground objects.']};
}
// Projective map from unit rectangle to photo quadrilateral. Perspective
// correction is based on the four observed points, not a guessed 3D camera.
export function quadProject(q,u,v){
 const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=q;
 const dx1=x1-x2,dx2=x3-x2,dx3=x0-x1+x2-x3,dy1=y1-y2,dy2=y3-y2,dy3=y0-y1+y2-y3;
 const den=dx1*dy2-dx2*dy1,g=Math.abs(den)<1e-9?0:(dx3*dy2-dx2*dy3)/den,h=Math.abs(den)<1e-9?0:(dx1*dy3-dx3*dy1)/den;
 const a=x1-x0+g*x1,b=x3-x0+h*x3,d=y1-y0+g*y1,e=y3-y0+h*y3,k=g*u+h*v+1;
 return [(a*u+b*v+x0)/k,(d*u+e*v+y0)/k];
}
export function rectify(img,q,max=520){
 if(!validQuad(q))throw Error('Select a non-crossing quadrilateral around the facade.');
 const length=(a,b)=>Math.hypot((a[0]-b[0])*img.width,(a[1]-b[1])*img.height);
 const aw=(length(q[0],q[1])+length(q[2],q[3]))/2,ah=(length(q[0],q[3])+length(q[1],q[2]))/2;
 const aspect=clamp(aw/ah,.35,5),width=Math.max(120,Math.round(max*Math.min(1,aspect))),height=Math.max(100,Math.round(width/aspect)),data=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  let [u,v]=quadProject(q,(x+.5)/width,(y+.5)/height);u=clamp(u)* (img.width-1);v=clamp(v)*(img.height-1);
  const xx=Math.floor(u),yy=Math.floor(v),dx=u-xx,dy=v-yy,x2=Math.min(xx+1,img.width-1),y2=Math.min(yy+1,img.height-1),p=(y*width+x)*4;
  for(let c=0;c<3;c++){let a=img.data[(yy*img.width+xx)*4+c],b=img.data[(yy*img.width+x2)*4+c],d=img.data[(y2*img.width+xx)*4+c],e=img.data[(y2*img.width+x2)*4+c];data[p+c]=(a*(1-dx)+b*dx)*(1-dy)+(d*(1-dx)+e*dx)*dy;}data[p+3]=255;
 }return {width,height,data};
}
const overlap=(a,b)=>{const w=Math.max(0,Math.min(a.left+a.width,b.left+b.width)-Math.max(a.left,b.left)),h=Math.max(0,Math.min(a.top+a.height,b.top+b.height)-Math.max(a.top,b.top));return w*h;};
export function detectOpenings(img){
 const w=img.width,h=img.height,l=gray(img),s=integral(l,w,h),sx=integral(l.map(v=>v*v),w,h);
 const guesses=[];
 // Sliding, multi-scale rectangular hypotheses: compare the opening's
 // intensity with its adjacent wall and evaluate edge consistency on all sides.
 // It can detect brighter boarded windows as well as dark glazing.
 const scales=[.045,.06,.075,.095,.12,.16,.21,.28],heights=[.15,.21,.27,.34,.43,.53];
 for(const fw of scales)for(const fh of heights){
  const rw=Math.round(w*fw),rh=Math.round(h*fh);if(rw<8||rh<13||rh/rw<.5||rh/rw>4.8)continue;
  const gap=Math.max(3,Math.round(rw*.16)),step=Math.max(3,Math.round(Math.min(rw,rh)*.19));
  for(let y=Math.max(gap+3,Math.round(h*.10));y+rh+gap<h-2;y+=step)for(let x=Math.max(gap+2,Math.round(w*.035));x+rw+gap<w*.975;x+=step){
   const rect=(a,b,c,d)=>sum(s,w,a,b,c,d)/Math.max(1,(c-a)*(d-b));
   const m=rect(x,y,x+rw,y+rh),variance=Math.max(0,sum(sx,w,x,y,x+rw,y+rh)/(rw*rh)-m*m);
   const a=rect(x-gap,y,x,y+rh),b=rect(x+rw,y,x+rw+gap,y+rh),c=rect(x,y-gap,x+rw,y),d=rect(x,y+rh,x+rw,y+rh+gap);
   const con=((a+b+c+d)/4)-m,sign=con>0?1:-1,contrast=Math.abs(con);
   if(contrast<12||Math.min((a-m)*sign,(b-m)*sign)<7)continue;
   let edges=0,consistent=0;for(let i=1;i<6;i++){
    const yy=y+Math.floor(i*rh/6),xx=x+Math.floor(i*rw/6);
    const left=(rect(x-gap,yy-1,x,yy+2)-rect(x,yy-1,x+gap,yy+2))*sign;
    const right=(rect(x+rw,yy-1,x+rw+gap,yy+2)-rect(x+rw-gap,yy-1,x+rw,yy+2))*sign;
    const top=(rect(xx-1,y-gap,xx+2,y)-rect(xx-1,y,xx+2,y+gap))*sign;
    const bottom=(rect(xx-1,y+rh,xx+2,y+rh+gap)-rect(xx-1,y+rh-gap,xx+2,y+rh))*sign;
    for(const v of [left,right,top,bottom]){edges+=clamp(v,0,45);if(v>9)consistent++;}
   }
   if(consistent<13)continue;
   const score=contrast*.62+edges/20*.9+consistent*.95-Math.sqrt(variance)*.35;
   if(score<48)continue;
   guesses.push({left:x/w,top:y/h,width:rw/w,height:rh/h,score,contrast,polarity:sign>0?'dark':'light'});
  }
 }
 guesses.sort((a,b)=>b.score-a.score);const kept=[];
 for(const o of guesses){
  if(kept.length>=18)break;const area=o.width*o.height;
  if(kept.some(p=>overlap(p,o)>Math.min(area,p.width*p.height)*.08))continue;
  const sameRow=kept.some(p=>Math.abs(p.top+p.height/2-o.top-o.height/2)<.045&&Math.abs(p.height-o.height)<.12);
  if(o.score<55&&!sameRow)continue;
  const type=(o.top+o.height>.93&&o.height>.29)?'door':'window';
  kept.push({...o,type,confidence:o.score>=60?'candidate':'uncertain'});
 }
 return kept.sort((a,b)=>a.top-b.top||a.left-b.left).map((o,i)=>({...o,id:'opening-'+(i+1),enabled:true}));
}
export function finishEstimate(img){const colors=[[],[],[]];let dark=0,mono=0,ct=0;for(let i=0;i<img.data.length;i+=28){const [r,g,b]=img.data.subarray(i,i+3);if(r+g+b<90||r+g+b>690)continue;colors[0].push(r);colors[1].push(g);colors[2].push(b);mono+=Math.max(r,g,b)-Math.min(r,g,b)<10?1:0;ct++;}const rgb=colors.map(median),monochrome=ct>0&&mono/ct>.85;const [r,g,b]=rgb;return {color:monochrome?'#a6a09a':'#'+rgb.map(v=>Math.round(v).toString(16).padStart(2,'0')).join(''),monochrome,material:monochrome?'unknown':r>g*1.19&&r>b*1.15?'possible brick':'unknown'};}
export function analyzeFacade(img,quad=null,meta={}){
 const proposed=quad?{quad,confidence:'user-selected',warnings:[]}:proposeQuad(img);
 const rectified=rectify(img,proposed.quad);const openings=detectOpenings(rectified);const finish=finishEstimate(rectified);
 const ratio=rectified.height/rectified.width;
 const width=(Number.isFinite(meta.width)&&meta.width>=8&&meta.width<=500)?meta.width:60;
 const height=(Number.isFinite(meta.height)&&meta.height>=5&&meta.height<=300)?meta.height:clamp(width*ratio,8,140),depth=(Number.isFinite(meta.depth)&&meta.depth>=5&&meta.depth<=500)?meta.depth:clamp(width*.65,15,110);
 return {rectified,record:{version:VERSION,status:'draft',source:{name:String(meta.name||'Uploaded photograph').slice(0,160),town:String(meta.town||'').slice(0,100),date:String(meta.date||'').slice(0,60),photoId:meta.photoId||null},quad:proposed.quad,cropConfidence:proposed.confidence,width,height,depth,dimensionBasis:meta.width?'user estimate or measurement':'illustrative scale',roof:'unknown',finish,openings,warnings:[...proposed.warnings,'Only the selected elevation is reconstructed. Side, rear, depth and roof are estimated; no hidden historical details reconstructed.',...(finish.monochrome?['Black-and-white source: original color is unknown.']:[]),...(!openings.length?['No reliable rectangular openings detected; review the facade manually.']:[])]}};
}
export function approvedRecord(r){if(r.version!==VERSION||!validQuad(r.quad)||r.status!=='draft'||!Array.isArray(r.openings)||!Number.isFinite(r.width)||!Number.isFinite(r.height)||!Number.isFinite(r.depth)||r.width<8||r.width>500||r.height<5||r.height>300||r.depth<5||r.depth>500)throw Error('Invalid draft.');const openings=r.openings.filter(o=>o.enabled).map(o=>{if(![o.left,o.top,o.width,o.height].every(Number.isFinite)||o.left<0||o.top<0||o.width<=0||o.height<=0||o.left+o.width>1||o.top+o.height>1||!['door','window'].includes(o.type))throw Error('Invalid opening.');return {...o};});for(let i=0;i<openings.length;i++)for(let j=i+1;j<openings.length;j++)if(overlap(openings[i],openings[j])>0.001)throw Error('Overlapping openings need review.');return {...r,status:'reviewed-draft',openings,reviewedAt:new Date().toISOString()};}
