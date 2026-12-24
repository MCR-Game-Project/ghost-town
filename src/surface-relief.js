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
