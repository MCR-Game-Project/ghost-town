// Depth-only, screen-space ambient occlusion: one scene render, one fullscreen
// pass; no extra geometry submission. Optional on capable GPUs. The scale is
// in feet, so window recesses and columns receive similar shading in any town.
import * as THREE from "three";
const fragment=`
 uniform sampler2D sceneColor, sceneDepth;
 uniform mat4 invProjection;
 uniform vec2 pixel;
 uniform float projectionScale, radius, strength, sampleCount;
 varying vec2 vUv;
 vec3 positionAt(vec2 uv,float depth){vec4 p=invProjection*vec4(uv*2.-1.,depth*2.-1.,1.);return p.xyz/p.w;}
 float depthAt(vec2 uv){return texture2D(sceneDepth,uv).r;}
 vec3 posAt(vec2 uv){return positionAt(uv,depthAt(uv));}
 void main(){
  vec3 color=texture2D(sceneColor,vUv).rgb;
  float d=depthAt(vUv);
  if(d<.99995){
   vec3 p=positionAt(vUv,d);
   float radPx=clamp(radius*projectionScale/max(1.,-p.z),1.,55.);
   if(radPx>1.4){
    vec3 dx1=posAt(vUv+vec2(pixel.x,0.))-p,dx2=p-posAt(vUv-vec2(pixel.x,0.));
    vec3 dy1=posAt(vUv+vec2(0.,pixel.y))-p,dy2=p-posAt(vUv-vec2(0.,pixel.y));
    vec3 dx=abs(dx1.z)<abs(dx2.z)?dx1:dx2;
    vec3 dy=abs(dy1.z)<abs(dy2.z)?dy1:dy2;
    vec3 nn=cross(dx,dy);float normLen=length(nn);
    if(normLen>1e-8){
     vec3 normal=nn/normLen;if(dot(normal,-p)<0.)normal=-normal;
     float occ=0.;
     for(int i=0;i<12;i++){
      if(float(i)>=sampleCount)break;
      float k=float(i),a=k*2.39996323,frac=sqrt((k+.65)/sampleCount);
      vec2 su=vUv+vec2(cos(a),sin(a))*radPx*frac*pixel;
      if(su.x<.0||su.x>1.||su.y<.0||su.y>1.)continue;
      float sd=depthAt(su);if(sd>=.99995)continue;
      vec3 delta=positionAt(su,sd)-p;float len=length(delta);
      float angular=max(0.,dot(normal,delta/max(len,.002))-.12);
      float falloff=1.-smoothstep(radius*.18,radius,len);
      occ+=angular*falloff*smoothstep(.025,.12,len);
     }
     float ao=clamp(occ/sampleCount*3.3,0.,1.);
     // Subtle contact shade, not black outlines or global darkening.
     color*=1.-ao*strength*smoothstep(1.4,3.,radPx);
    }
   }
  }
  gl_FragColor=vec4(color,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`;
export function contactSettings(quality,altitude=5.55){
 return quality==="fast"||altitude>60?{enabled:false,samples:0,strength:0,radius:0}:quality==="cinema"?{enabled:true,samples:12,strength:.42,radius:2.15}:{enabled:true,samples:8,strength:.30,radius:1.80};
}
export function createContactLighting(renderer){
 const supported=renderer.capabilities.isWebGL2&&renderer.extensions.has("EXT_color_buffer_float");
 let target=null,failed=false,validated=false;
 const size=new THREE.Vector2();
 const camera2D=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
 const scene2D=new THREE.Scene();
 const uniforms={sceneColor:{value:null},sceneDepth:{value:null},invProjection:{value:new THREE.Matrix4()},pixel:{value:new THREE.Vector2()},projectionScale:{value:1},radius:{value:1.8},strength:{value:.3},sampleCount:{value:8}};
 const material=new THREE.ShaderMaterial({uniforms,vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,fragmentShader:fragment,depthWrite:false,depthTest:false,toneMapped:true});
 const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);quad.frustumCulled=false;scene2D.add(quad);
 function release(){if(target){target.depthTexture?.dispose();target.dispose();target=null;validated=false;}}
 function render(scene,camera,{quality="balanced",altitude=5.55,enabled=true}={}){
  const settings=contactSettings(quality,altitude);
  if(!supported||failed||!enabled||!settings.enabled){if(target)release();renderer.render(scene,camera);return;}
  renderer.getDrawingBufferSize(size);
  if(size.x<1||size.y<1)return;
  try{
   if(!target){const depth=new THREE.DepthTexture(size.x,size.y,THREE.UnsignedIntType);depth.minFilter=depth.magFilter=THREE.NearestFilter;
    target=new THREE.WebGLRenderTarget(size.x,size.y,{type:THREE.HalfFloatType,depthTexture:depth,depthBuffer:true,stencilBuffer:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,samples:Math.min(2,renderer.capabilities.maxSamples||0)});}
   if(target.width!==size.x||target.height!==size.y){target.setSize(size.x,size.y);validated=false;}
   uniforms.sceneColor.value=target.texture;uniforms.sceneDepth.value=target.depthTexture;
   uniforms.invProjection.value.copy(camera.projectionMatrixInverse);
   uniforms.pixel.value.set(1/size.x,1/size.y);uniforms.projectionScale.value=camera.projectionMatrix.elements[5]*size.y*.5;
   uniforms.strength.value=settings.strength;uniforms.radius.value=settings.radius;uniforms.sampleCount.value=settings.samples;
   renderer.setRenderTarget(target);
   if(!validated){const gl=renderer.getContext();if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw new Error("Contact framebuffer incomplete");}
   renderer.render(scene,camera);renderer.setRenderTarget(null);
   if(!validated){
    const gl=renderer.getContext();
    if(gl.getError()!==gl.NO_ERROR)throw new Error("Contact framebuffer unsupported");
    // Catch shader compile/link failures on the first composite and restore
    // the renderer's original handler. Keep normal 3D rendering available.
    const old=renderer.debug.onShaderError;let shaderFailed=false;
    renderer.debug.onShaderError=(...args)=>{shaderFailed=true;if(old)old(...args);};
    try{renderer.render(scene2D,camera2D);}finally{renderer.debug.onShaderError=old;}
    if(shaderFailed||gl.getError()!==gl.NO_ERROR)throw new Error("Contact composite unsupported");
    validated=true;
   }else renderer.render(scene2D,camera2D);
  }catch(error){renderer.setRenderTarget(null);failed=true;release();console.warn("Contact lighting unavailable; using normal shadow rendering.",error);renderer.render(scene,camera);}
 }
 return {render,dispose(){release();quad.geometry.dispose();material.dispose();},get supported(){return supported&&!failed;}};
}
