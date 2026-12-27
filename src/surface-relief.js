// Deterministic, tileable relief from the existing source texture. Preserve
// source color; separate structural joints, grain and small surface pores.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
export function architecturalRelief(pixels,w,h,kind){
 const n=w*h,L=new Float32Array(n),C=new Float32Array(n),height=new Float32Array(n),rough=new Float32Array(n);
 for(let i=0;i<n;i++){const r=pixels[i*4]/255,g=pixels[i*4+1]/255,b=pixels[i*4+2]/255;L[i]=r*.2126+g*.7152+b*.0722;C[i]=Math.max(r,g,b)-Math.min(r,g,b);}
 const at=(x,y)=>L[((y+h)%h)*w+(x+w)%w];
 const hash=(x,y)=>{let k=Math.imul(x+103,374761393)^Math.imul(y+37,668265263);k=Math.imul(k^(k>>>13),1274126177);return ((k^(k>>>16))>>>0)/4294967295;};
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,l=L[i],ch=C[i],mean=(at(x-2,y)+at(x+2,y)+at(x,y-2)+at(x,y+2)+l*2)/6;
  const detail=clamp((l-mean)*3,-.23,.23),grain=(hash(x,y)-.5)*.06;
  if(kind==="brick"){
   // Saturated fired clay generally protrudes from the neutral mortar.
   // Soft transition avoids treating white mineral deposits as deep holes.
   const fired=smooth(.055,.24,ch),joint=smooth(.35,.67,l)*(1-fired);
   height[i]=.36+fired*.36-joint*.14+mean*.11+detail*.16+grain*.55;
   rough[i]=clamp(.91-joint*.035+(1-l)*.045+grain*.18,.78,.99);
  }else if(kind==="wood"){
   const band=(at(x-3,y)+at(x+3,y)+at(x-1,y)+at(x+1,y))/4;
   height[i]=.43+mean*.16+clamp((band-l)*2,-.2,.2)*.26+detail*.14+grain*.28;
   rough[i]=clamp(.73+(1-l)*.19+detail*.23,.59,.96);
  }else if(kind==="stone"){
   height[i]=.4+mean*.31+detail*.27+grain*.80;rough[i]=clamp(.84+(1-l)*.11+grain*.25,.73,.99);
  }else if(kind==="metal"){
   height[i]=.4+mean*.13+detail*.10+grain*.20;rough[i]=clamp(.56+(1-l)*.29,.48,.92);
  }else{
   height[i]=l*.68;rough[i]=.86+l*.13;
  }
 }
 return {height,rough};
}

// Generated material atlases can contain baked illumination. Remove only
// broad exposure variations (not mortar joints, veins, paint chips or grain)
// before lighting the material with the actual scene. Never use on archival photos.
export function neutralizeAlbedo(pixels,w,h,kind){
 if(!["brick","wood","stone","metal"].includes(kind)||w<16||h<16)return new Uint8ClampedArray(pixels);
 const gx=8,gy=8,sums=new Float64Array(gx*gy),count=new Uint32Array(gx*gy);
 let sum=0,n=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4,j=Math.min(gy-1,Math.floor(y*gy/h))*gx+Math.min(gx-1,Math.floor(x*gx/w));
  if(pixels[i+3]<10)continue;
  const l=pixels[i]*.2126+pixels[i+1]*.7152+pixels[i+2]*.0722;
  sums[j]+=l;count[j]++;sum+=l;n++;
 }
 const avg=sum/Math.max(1,n),grid=sums.map((v,i)=>count[i]?v/count[i]:avg),blur=new Float64Array(gx*gy);
 for(let y=0;y<gy;y++)for(let x=0;x<gx;x++){
  let a=0,k=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   const weight=dx===0&&dy===0?4:dx===0||dy===0?2:1;
   a+=grid[clamp(y+dy,0,gy-1)*gx+clamp(x+dx,0,gx-1)]*weight;k+=weight;
  }
  blur[y*gx+x]=a/k;
 }
 const out=new Uint8ClampedArray(pixels);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=clamp(x*gx/w-.5,0,gx-1),v=clamp(y*gy/h-.5,0,gy-1),a=Math.floor(u),b=Math.floor(v),a1=Math.min(gx-1,a+1),b1=Math.min(gy-1,b+1);
  const t=u-a,f=v-b,local=(blur[b*gx+a]*(1-t)+blur[b*gx+a1]*t)*(1-f)+(blur[b1*gx+a]*(1-t)+blur[b1*gx+a1]*t)*f;
  const gain=clamp(1+(avg-local)/Math.max(36,local)*.65,.88,1.12),i=(y*w+x)*4;
  for(let c=0;c<3;c++)out[i+c]=pixels[i+c]*gain;
 }
 return out;
}
