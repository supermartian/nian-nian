// Separate low-poly pass. Only the skeleton, contact point, camera and room
// coordinates are shared with the strand renderer.
import {pre,view,samples,quad,depth} from './light.js'
import {bareGLSL,mouthGLSL} from './face.js'
import {interior} from './room.js'

const raster=pre+view+`
uniform vec4 grid; // native pixel dimensions, then their reciprocals
vec4 snap(vec3 world){
  vec4 p=project(world);
  // Quantize *after* projection. Shared vertices cross integer boundaries
  // together, including across UV seams. No time-dependent screen noise.
  if(p.w>.03){
    vec2 pixel=floor((p.xy/p.w+1.)*.5*grid.xy+.5);
    p.xy=(pixel*2.*grid.zw-1.)*p.w;
  }
  return p;
}
`

// Recover the volume of the coat without drawing strands. Feet and
// eyelids stay on the original surface, as do the points of both ears.
const silhouette=samples+`
vec3 surface(int i){
  vec3 p=pos(i),n=normalAt(i);
  float len=flow(i).w;
  p+=n*(.42*len*smoothstep(.004,.012,len));
  p-=n*.003*influence(p);
  p.y=max(p.y,.0001);
  return p;
}
`
const bodyVS=raster+silhouette+`
layout(location=0) in vec3 ids;
layout(location=1) in vec3 bindPoint;
layout(location=2) in vec2 st;
uniform sampler2DShadow catShadow;
out vec3 rest,shade,world;
out vec2 uv;
void main(){
  ivec3 j=ivec3(ids);
  vec3 p=surface(j.x), n=normalize(normalAt(j.x));
  vec3 facet=cross(surface(j.y)-p,surface(j.z)-p);
  facet=dot(facet,n)<0.?-facet:facet;
  vec3 normal=normalize(mix(n,normalize(facet+1e-10*n),.62));
  float press=influence(p);

  vec4 clip=snap(p);
  float sun=texture(catShadow,lightSpace(p+.002*n)-vec3(0,0,.004));
  float side=dot(normal,light),sky=.5+.5*normal.y;
  float bounce=.67+.33*smoothstep(.0,.065,p.y);
  vec3 ambient=mix(vec3(.50,.417,.441),vec3(.84,.83,.85),sky);
  vec3 direct=vec3(.55,.48,.368)*sun*max(0.,side+.12);
  vec3 highlight=vec3(.088,.075,.067)*(1.-abs(dot(normal,normalize(eye-p))));
  vec3 gain=(ambient+direct+highlight)*bounce*(1.-.14*press);
  gain-=.67*max(gain-.99,vec3(0.));
  // Multiply varyings by clip W and recover with gl_FragCoord.w in
  // the fragment stage to cancel WebGL's perspective correction.
  shade=floor(gain*128.+.5)*clip.w;
  rest=bindPoint*(clip.w/60000.);
  world=p*clip.w;
  uv=st*clip.w;
  gl_Position=clip;
}`

const bodyFS=pre+bareGLSL+mouthGLSL+`
uniform sampler2D furMap;
uniform float shut;
uniform vec4 expression;
in vec3 rest,shade,world;
in vec2 uv;
out vec4 pixel;

// A tiny face painted in bind space. Step the eyelids through a handful
// of cel poses so the eye and glint vanish together at full closure.
vec3 features(vec3 r,vec3 coat){
  vec3 p=catFacePoint(r);
  if(p.z< -14.||abs(p.x)>46.||abs(p.y)>46.)return coat;
  vec2 q=catSocket(p);
  vec2 e=floor(q*.62+.5)/vec2(7.,5.5);
  vec3 ink=vec3(.135,.083,.079);
  if(abs(e.x)<1.16&&abs(e.y)<1.25){
    float blink=floor(5.*shut+.5)/5.;
    e.y*=1.-.12*expression.x;
    float arch=sqrt(max(0.,1.-e.x*e.x));
    float seam=mix(-.21+.21*e.x*e.x,.12-.22*e.x*e.x+.12*e.x,smile.z);
    float upper=mix(arch*.89,seam,blink),lower=mix(-arch,seam,blink);
    float margin=min(upper-e.y,e.y-lower);
    if(abs(e.x)<=1.&&margin>-.13){
      if(margin<.12||blink>=1.||abs(e.x)>.92)return ink;
      vec2 iris=vec2(e.x*sign(p.x),e.y);
      if(length(iris-vec2(-.24,.24))<.205&&blink<.75)return vec3(1.,.997,.858);
      if(length((iris-expression.zw)*vec2(1.22,1.))<.86*expression.y*expression.x)
        return vec3(.062,.041,.048);
      if(abs(iris.x)+.23*iris.y*iris.y<.255)return vec3(.054,.036,.046);
      return mix(vec3(.77,.69,.34),vec3(.28,.31,.18),floor((iris.y+1.)*2.)*.25);
    }
  }
  if(p.z>8.&&p.y< -23.){
    float x=abs(p.x-.35);
    float nose=max(-p.y-36.+1.18*x,p.y+24.8);
    if(nose<.75)return nose>-.95?ink:vec3(.71,.35,.31);
    if((abs(p.y+38.+.32*x)<.9&&x<15.)||(x<1.1&&p.y> -38.))return ink;
  }
  return coat;
}
void main(){
  vec2 st=uv*gl_FragCoord.w;
  vec3 r=rest*gl_FragCoord.w;
  vec3 c=texture(furMap,st).rgb;
  if(r.x>.11&&r.y>.28)c=features(r,c);
  if(smile.x>0.&&r.y<.325&&r.y>.292&&r.z>.052)c=mouth(world*gl_FragCoord.w,c,true);
  vec3 texel=floor(c*31.+.5);
  vec3 light8=clamp(floor(shade*gl_FragCoord.w+.5),0.,255.);
  pixel=vec4(floor(texel*light8/16.)/255.,1.);
}`

const shadowVS=pre+view+silhouette+`
layout(location=0) in vec3 ids;
void main(){
  gl_Position=vec4(lightSpace(surface(int(ids.x)))*2.-1.,1.);
}`

const padVS=raster+samples+`
layout(location=0) in vec3 ids;
layout(location=1) in vec2 bary;
layout(location=2) in float height;
layout(location=3) in vec4 relief;
layout(location=4) in vec4 pattern;
out vec3 shade;
void main(){
  ivec3 j=ivec3(ids);
  vec3 w=vec3(bary,1.-bary.x-bary.y);
  vec3 a=pos(j.x),b=pos(j.y);
  vec3 p=a*w.x+b*w.y+pos(j.z)*w.z;
  vec3 n=normalize(normalAt(j.x)*w.x+normalAt(j.y)*w.y+normalAt(j.z)*w.z);
  vec3 side=normalize(cross(n,b-a)+vec3(1e-9));
  vec3 dome=mat3(cross(side,n),side,n)*relief.xyz;
  p+=n*(height*.000001-.003*influence(p));
  p.y=max(.0002,p.y);
  vec4 clip=snap(p);
  vec3 leather=mix(vec3(.91,.65,.57),vec3(.63,.399,.373),pattern.z);
  shade=leather*(.75+.29*dot(normalize(dome),light))*clip.w;
  gl_Position=clip;
}`
const shadedFS=pre+`
in vec3 shade;
out vec4 pixel;
void main(){pixel=vec4(shade*gl_FragCoord.w,1.);}`

const whiskerVS=raster+`
layout(location=0) in vec3 base;
layout(location=1) in vec3 middle;
layout(location=2) in vec3 tip;
uniform mat4 head;
uniform vec3 smile;
out vec3 shade;
void main(){
  float t=float(gl_VertexID)*.27;
  vec3 curve=mix(mix(base,middle,t),mix(middle,tip,t),t);
  if(base.y<.35)curve.y+=smile.y*(.005+.009*t);
  vec3 p=(head*vec4(curve,1.)).xyz;
  p.y=max(p.y,.001);
  vec4 clip=snap(p);
  clip.xy+=grid.zw*clip.w;
  gl_Position=clip;
  shade=vec3(.92,.845,.76)*clip.w;
}`

const roomVS=raster+`
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 paint;
layout(location=3) in vec3 detail;
uniform mat3 roomBasis;
uniform sampler2DShadow windowLight;
flat out int finish;
out vec3 p,shade;
out vec2 uv;
void main(){
  p=point;
  vec3 world=roomBasis*p;
  vec4 clip=snap(world);
  finish=int(detail.z);
  vec3 n=roomBasis*normal;
  if(dot(eye-world,n)<0.)n=-n;
  vec3 sun=transpose(roomBasis)*light;
  vec2 spot=p.xz-p.y*sun.xz/sun.y;
  float key=texture(windowLight,vec3(.5+spot/4.6,.981-.40*p.y));
  float side=clamp(.5-.27*p.x,0.,1.);
  vec3 ambient=mix(vec3(.59,.51,.52),vec3(.86,.845,.82),.38+.24*n.y+.38*side);
  vec3 c=paint*(ambient+vec3(.38,.323,.237)*max(dot(n,light),0.)*key);
  vec2 t=detail.xy;
  if(finish==7){
    t=(p.xz+vec2(.46,.26))*vec2(.593,.778);
    float edge=smoothstep(0.,.31,min(1.8-abs(p.x),1.73-abs(p.z-.13)));
    float beam=.44+.56*smoothstep(-.56,.47,-p.x+.33*p.z);
    c=(vec3(.83,.805,.85)+vec3(.34,.32,.245)*key*beam)*(.73+.27*edge);
  }else if(finish>=1&&finish<=3){
    t=(finish==1?vec2(p.x,p.z+p.y):finish==2?vec2(p.y,p.x+p.z):vec2(p.z,p.x+p.y))*vec2(1.15,1.74);
  }else if(finish==12){
    t=vec2(t.x*4.+.126,1.-t.y);
  }else if(finish==10)c=paint;
  else c*=.77+.23*smoothstep(.0,.25,p.y);
  uv=t*clip.w;
  shade=c*clip.w;
  gl_Position=clip;
}`

const roomFS=pre+view+`
uniform mat3 roomBasis;
uniform sampler2D garden,oak;
uniform sampler2DShadow catShadow;
flat in int finish;
in vec3 p,shade;
in vec2 uv;
out vec4 pixel;
vec3 page(sampler2D image,vec2 st){
  // Point sample a single texture page, including mirrored repeats.
  ivec2 size=textureSize(image,3);
  vec2 q=1.-abs(mod(st,2.)-1.);
  return texelFetch(image,min(ivec2(q*vec2(size)),size-1),3).rgb;
}
void main(){
  if(finish!=7&&dot((transpose(roomBasis)*front).xz,p.xz)>.55)discard;
  if(finish==13&&eye.y>2.2)discard;
  vec2 t=uv*gl_FragCoord.w;
  vec3 c=shade*gl_FragCoord.w;
  if(finish==10){
    vec2 d=t*2.-1.;
    pixel=vec4(.13,.075,.12,c.r*max(0.,1.-dot(d,d)));
    return;
  }
  if(finish==7){
    vec3 q=lightSpace(roomBasis*p);
    float lit=1.;
    if(all(lessThan(abs(q.xy-.5),vec2(.499))))lit=texture(catShadow,vec3(q.xy,min(.999,q.z-.002)));
    c*=page(oak,t)*mix(vec3(.60,.58,.72),vec3(1.),lit);
  }else if(finish>=1&&finish<=3)c*=.40+.86*page(oak,t).ggg;
  else if(finish==12)c=mix(page(garden,t),vec3(.99,.95,.77),.27)*1.1;
  pixel=vec4(c,1.);
}`

// One dither value per native pixel, addressed from the top left. Quantize
// before nearest-neighbour enlargement, so every copy of a pixel is identical.
const presentFS=pre+`
uniform sampler2D frame;
in vec2 uv;
out vec4 pixel;
const int table[16]=int[16](-4,0,-3,1, 2,-2,3,-1, -3,1,-4,0, 3,-1,2,-2);
void main(){
  ivec2 size=textureSize(frame,0);
  ivec2 p=min(ivec2(uv*vec2(size)),size-1);
  int index=(p.x&3)+4*((size.y-1-p.y)&3);
  vec3 c=round(texelFetch(frame,p,0).rgb*255.)+float(table[index]);
  pixel=vec4(floor(clamp(c,0.,255.)/8.)/31.,1.);
}`

// Each corner carries its two neighbours so lighting can mix the moving
// facet normal with the original vertex normal, even across texture islands.
function facets(mesh){
  if(!mesh.byteLength||mesh.byteLength%36)throw Error('Invalid low-poly skin')
  const src=new Uint16Array(mesh), out=new Uint16Array(src.length/6*8)
  for(let i=0,j=0;i<src.length;i+=6,j+=8){
    const start=i-i%18
    out[j]=src[i]
    out[j+1]=src[start+(i+6)%18]
    out[j+2]=src[start+(i+12)%18]
    out.set(src.subarray(i+1,i+6),j+3)
  }
  return out
}

// Sample only two rings from each sculpted dome. Keep the same moving
// barycentric anchors for all four toe pads, the palm and the carpal pads.
function padFaces(data){
  const centers=[],indices=[]
  for(let i=0;i<data.length;i+=20)if(!data[i+18])centers.push(i/20)
  centers.push(data.length/20)
  for(let k=0;k<centers.length-1;k++){
    const base=centers[k],large=centers[k+1]-base>300
    const n=large?15:8, stride=large?90:24, rings=large?16:9
    const point=(i,row)=>base+1+stride*(row-1)+(i%n)*(stride/n)
    for(let i=0;i<n;i++){
      const a=point(i,rings>>1),b=point(i+1,rings>>1)
      const c=point(i,rings),d=point(i+1,rings)
      indices.push(base,a,b, a,c,b, b,c,d)
    }
  }
  return new Uint16Array(indices)
}

export function makeRetro(g,{program,vao,target,texture,u,pawsVAO,padData,lines},mesh,atlas){
  const cat=program(g,bodyVS,bodyFS), shadow=program(g,shadowVS,depth)
  const room=program(g,roomVS,roomFS),present=program(g,quad,presentFS)
  const pads=program(g,padVS,shadedFS), whisker=program(g,whiskerVS,shadedFS)
  const model=facets(mesh), body=vao(model,16,[
    [3,g.UNSIGNED_SHORT,0],[3,g.SHORT,6],[2,g.UNSIGNED_SHORT,12,true]])
  const {vertices,indices,count}=interior(true)
  const scene=vao(vertices,48,[[3,g.FLOAT,0],[3,g.FLOAT,12],[3,g.FLOAT,24],[3,g.FLOAT,36]])
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer())
  g.bufferData(g.ELEMENT_ARRAY_BUFFER,indices,g.STATIC_DRAW)
  const padsLow=padFaces(padData)
  const feet=pawsVAO()
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer())
  g.bufferData(g.ELEMENT_ARRAY_BUFFER,padsLow,g.STATIC_DRAW)
  const whiskers=new Float32Array(60)
  for(const [i,k] of [2,6,10,19,23,27].entries())whiskers.set(lines.subarray(10*k,10*k+10),10*i)
  const hairs=vao(whiskers,40,[[3,g.FLOAT,0],[3,g.FLOAT,12],[3,g.FLOAT,24]],1)
  g.bindVertexArray(null)
  const tex=g.TEXTURE_2D
  u.frame=12
  u.furMap=13
  u.catShadow=14
  texture(u.furMap,[atlas.width,atlas.height],g.RGBA8,g.NEAREST)
  g.texSubImage2D(tex,0,0,0,g.RGBA,g.UNSIGNED_BYTE,atlas)
  atlas.close()
  const sun=target(u.catShadow,256,true)
  const fbo=g.createFramebuffer(),z=g.createRenderbuffer(),color=g.createTexture()
  g.bindFramebuffer(g.FRAMEBUFFER,fbo)
  g.activeTexture(g.TEXTURE0+u.frame)
  g.bindTexture(tex,color)
  g.texParameteri(tex,g.TEXTURE_MAG_FILTER,g.NEAREST)
  g.texParameteri(tex,g.TEXTURE_MIN_FILTER,g.NEAREST)
  g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,tex,color,0)
  g.bindRenderbuffer(g.RENDERBUFFER,z)
  g.framebufferRenderbuffer(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.RENDERBUFFER,z)
  g.bindFramebuffer(g.FRAMEBUFFER,null)
  let width=0,height=0
  return (w,h,shine)=>{
    // 320x240 at 4:3. Extend the grid on the long axis on wide and
    // portrait displays rather than changing the proportions of the cat.
    const rows=Math.min(480,Math.max(240,Math.round(192*h/w)))
    const cols=Math.min(1024,Math.max(1,Math.round(rows*w/h)))
    if(cols!==width||rows!==height){
      width=cols;height=rows
      u.grid=[cols,rows,1/cols,1/rows]
      g.activeTexture(g.TEXTURE0+u.frame)
      g.texImage2D(tex,0,g.RGBA8,cols,rows,0,g.RGBA,g.UNSIGNED_BYTE,null)
      g.bindRenderbuffer(g.RENDERBUFFER,z)
      g.renderbufferStorage(g.RENDERBUFFER,g.DEPTH_COMPONENT16,cols,rows)
    }
    g.disable(g.DITHER)
    g.enable(g.DEPTH_TEST)
    g.depthMask(true)
    g.bindFramebuffer(g.FRAMEBUFFER,sun.framebuffer)
    g.viewport(0,0,sun.size,sun.size)
    g.clear(g.DEPTH_BUFFER_BIT)
    g.bindVertexArray(body)
    shadow(u)
    g.drawArrays(g.TRIANGLES,0,model.length/8)
    g.bindFramebuffer(g.FRAMEBUFFER,fbo)
    g.viewport(0,0,cols,rows)
    g.clearBufferfv(g.COLOR,0,sky)
    g.clear(g.DEPTH_BUFFER_BIT)
    g.bindVertexArray(scene)
    room(u)
    g.drawElements(g.TRIANGLES,count,g.UNSIGNED_INT,0)
    g.enable(g.BLEND)
    g.blendFunc(g.SRC_ALPHA,g.ONE_MINUS_SRC_ALPHA)
    g.depthMask(false)
    g.drawElements(g.TRIANGLES,indices.length-count,g.UNSIGNED_INT,count*4)
    g.disable(g.BLEND)
    g.depthMask(true)
    g.bindVertexArray(body)
    cat(u)
    g.drawArrays(g.TRIANGLES,0,model.length/8)
    g.bindVertexArray(feet)
    pads(u)
    g.drawElements(g.TRIANGLES,padsLow.length,g.UNSIGNED_SHORT,0)
    g.bindVertexArray(hairs)
    whisker(u)
    g.drawArraysInstanced(g.LINE_STRIP,0,4,6)
    if(shine)shine()
    g.bindVertexArray(null)
    g.bindFramebuffer(g.FRAMEBUFFER,null)
    g.viewport(0,0,w,h)
    g.disable(g.DEPTH_TEST)
    present(u)
    g.drawArrays(g.TRIANGLES,0,3)
    g.enable(g.DITHER)
    g.enable(g.DEPTH_TEST)
  }
}
const sky=new Float32Array([.71,.81,.85,1])
