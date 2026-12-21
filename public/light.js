// WebGL 2 passes. Positions and brush coordinates share the model's metre scale.
import {faceGLSL,bareGLSL,lidGLSL} from './face.js'

export const pre = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
`
export const view = `
uniform vec3 eye, right, up, front, light;
uniform vec4 lens; // half-angle slopes, optical centre in NDC, world size of a pixel at unit depth
uniform vec4 brush;
uniform vec3 stroke;
vec4 project(vec3 p){
  vec3 v=p-eye;
  float z=-dot(v,front);
  return vec4(dot(v,right)/lens.x, dot(v,up)/lens.y + lens.z*z, 1.006*z-.0602, z);
}
vec3 lightSpace(vec3 p){
  vec3 r=normalize(cross(vec3(0,1,0),light));
  p-=vec3(0,.205,0);
  return vec3(dot(p,r),dot(p,cross(light,r)),-dot(p,light))*.985+.5;
}
float influence(vec3 p){
  vec3 d=p-brush.xyz;
  return brush.w*exp2(-780.*dot(d,d));
}
`
export const samples = `
uniform sampler2D samples;
ivec2 offset3(int i){return ivec2(3*(i&255),i>>8);}
vec3 pos(int i){return texelFetch(samples,offset3(i),0).xyz;}
vec3 normalAt(int i){return texelFetch(samples,offset3(i)+ivec2(1,0),0).xyz;}
vec4 flow(int i){return texelFetch(samples,offset3(i)+ivec2(2,0),0);}
`

// Orthographic visibility from the window and contact from below.
export const visibilityVS = pre+view+samples+`
uniform int pass;
void main(){
  vec3 p=pos(gl_VertexID);
  vec3 q=lightSpace(p);
  if(pass==1) q=vec3(p.xz*.94+.5,p.y+.01);
  if(pass==2) q=vec3((p.xz-p.y*light.xz/light.y)*.62+.5,p.y+.01);
  gl_Position=vec4(q*2.-1.,1.);
}
`
export const depth = pre+`void main(){}`
export const mask = pre+`
layout(location=0) out vec4 value;
void main(){
  float h=max(0.,gl_FragCoord.z-.01);
  value=vec4(exp(-h*65.),exp(-h*14.),1.-h*.75,1.);
}`
export const quad = pre+`
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,1.,1.);
}`
export const room = pre+view+`
in vec2 uv;
uniform sampler2D interior, footprint, shade;
out vec4 pixel;
vec3 soft(sampler2D tex,vec2 st,float level){
  vec2 d=exp2(level)*vec2(.57,.23)/512.;
  vec2 e=vec2(d.y,-d.x);
  return (textureLod(tex,st+d,level).rgb+textureLod(tex,st-d,level).rgb+
          textureLod(tex,st+e,level).rgb+textureLod(tex,st-e,level).rgb)*.25;
}
void main(){
  // Focus on the cat. Composite the room before drawing the sharp coat.
  float radius=texture(interior,uv).a*.010;
  vec2 size=vec2(textureSize(interior,0));
  float lod=max(0.,log2(max(1.,radius*size.y*.92)));
  vec2 d=vec2(.47,.18)*radius, e=vec2(-d.y,d.x);
  d.x*=size.y/size.x;e.x*=size.y/size.x;
  vec3 color=(textureLod(interior,uv+d,lod).rgb+textureLod(interior,uv-d,lod).rgb+
              textureLod(interior,uv+e,lod).rgb+textureLod(interior,uv-e,lod).rgb)*.25;
  vec2 xy=uv*2.-1.;
  vec3 ray=-front+right*xy.x*lens.x+up*(xy.y-lens.z)*lens.y;
  if(ray.y<-.00001){
    vec2 p=(eye-ray*(eye.y/ray.y)).xz;
    if(dot(p,p)>.89){pixel=vec4(color,1.);return;}
    vec2 f=p*.94+.5;
    float contact=soft(footprint,f,1.7).r*.46+soft(footprint,f,3.7).g*.34+
                  soft(footprint,f,4.8).g*.40+soft(footprint,f,5.6).b*.38;
    vec2 s=p*.62+.5;
    float shadow=soft(shade,s,4.3).b*.25+soft(shade,s,3.2).b*.13;
    color*=exp(-vec3(.98,1.08,1.18)*contact-vec3(.72,.88,1.04)*shadow);
  }
  pixel=vec4(color,1.);
}`

const lightModel = `
uniform sampler2DShadow sun;
uniform sampler2D coat;
uniform sampler2D soles;
float padDistance(vec3 p){
  if(p.y>.053)return 8.;
  vec3 mm=p*1000.;
  bool fore=p.x>0.,left=p.z>0.;
  if(mm.y>15.){
    if(!fore)return 8.;
    vec2 wrist=vec2(abs(mm.z)-43.,mm.y-42.);
    vec2 dew=mm.xy-vec2(left?120.:128.,left?24.:25.);
    if(mm.x<(left?104.:113.))return length(wrist*vec2(1.,.87))-5.4;
    if(abs(mm.z)<26.)return length(dew*vec2(1.,.82))-3.1;
    return 8.;
  }
  vec2 center=fore?(left?vec2(44,122):vec2(-44,130)):(left?vec2(57,-149):vec2(-57,-114));
  vec2 tile=clamp((mm.zx-center)/64.+.5,.005,.995);
  tile.x=(tile.x+(fore?0.:2.)+(left?0.:1.))*.25;
  return (textureLod(soles,tile,0.).r*255.-128.)/16.;
}
vec3 pawFur(vec3 color,vec3 p,float dist){
  float sole=1.-smoothstep(.009,.026,p.y);
  vec3 white=mix(color,vec3(.98,.958,.933),.74*sole);
  return white*(1.-vec3(.22,.285,.30)*(1.-smoothstep(-1.2,3.8,dist)));
}
float visible(vec3 p){
  vec3 q=lightSpace(p);
  q.z-=.0028;
  vec2 a=vec2(.0029,.0012),b=vec2(-a.y,a.x);
  return .25*(texture(sun,q+vec3(a,0))+texture(sun,q-vec3(a,0))+
              texture(sun,q+vec3(b,0))+texture(sun,q-vec3(b,0)));
}
vec3 illuminate(vec3 albedo,vec3 p,vec3 n,vec3 v,float shadow,float fibre){
  float ndl=dot(n,light);
  float sky=n.y*.5+.5;
  float lambert=smoothstep(-.48,1.,ndl)*shadow;
  float rim=pow(1.-clamp(dot(n,v),0.,1.),3.);
  float edgeGlow=rim*(.22+.78*shadow)*(.35+.65*max(0.,ndl+.25));
  float ao=mix(.52,1.,smoothstep(-.004,.042,p.y));
  // Diffuse bounce from oak, skylight, sun and the fine scattering at glancing angles.
  vec3 ambient=mix(vec3(.64,.516,.46),vec3(.79,.82,.87),sky);
  vec3 direct=vec3(.38,.343,.27)*lambert;
  vec3 hair=vec3(1.,.87,.69)*edgeGlow*(.125+.15*fibre);
  vec3 c=albedo*(ambient+direct)+hair;
  c*=ao*(1.-.11*influence(p));
  return c-.45*max(vec3(0),c-.92);
}
`
export const baseVS=pre+view+samples+`
layout(location=0) in vec3 original;
layout(location=1) in vec2 st;
out vec3 world, nrm, rest;
out vec2 uv;
void main(){
  int i=gl_VertexID;
  nrm=normalAt(i);rest=original/60000.;
  world=pos(i);
  world-=nrm*.003*influence(world);
  gl_Position=project(world);
  uv=st;
}`
export const baseFS=pre+view+lightModel+bareGLSL+faceGLSL+`
in vec3 world, nrm, rest;
in vec2 uv;
uniform float shut;
out vec4 pixel;
void main(){
  vec3 n=normalize(nrm),v=normalize(eye-world);
  vec3 c=pawFur(texture(coat,uv,-.45).rgb,rest,padDistance(rest));
  if(rest.y>.325&&rest.x>.13)c=innerCorner(rest,c);
  float shadow=visible(world);
  vec3 lit=illuminate(c,world,n,v,shadow,0.);
  if(rest.y>.275 && rest.x>.092)
    lit=face(rest,n,v,lit,shut,world,shadow);
  pixel=vec4(lit,1.);
}`

// Dome offsets follow the skin normal. Their own shading normals are stored
// in a triangle-relative frame so they rotate with each digit and the wrist.
const padFrame=pre+view+samples+`
layout(location=0) in vec3 ids;
layout(location=1) in vec2 weights;
layout(location=2) in float height;
layout(location=3) in vec4 relief;
layout(location=4) in vec4 pattern;
void padAnchor(out vec3 p,out vec3 n,out vec3 dome){
  ivec3 j=ivec3(ids);
  vec3 w=vec3(weights,1.-weights.x-weights.y);
  vec3 a=pos(j.x), b=pos(j.y);
  p=a*w.x+b*w.y+pos(j.z)*w.z;
  n=normalize(normalAt(j.x)*w.x+normalAt(j.y)*w.y+normalAt(j.z)*w.z);
  vec3 side=normalize(cross(n,b-a)+vec3(1e-9));
  dome=mat3(cross(side,n),side,n)*relief.xyz;
}
`
export const padVS=padFrame+`
out vec3 world, nrm;
out vec4 skin;
out float crease;
void main(){
  vec3 p,n;
  padAnchor(p,n,nrm);
  float press=influence(p);
  world=p+n*(height*.000001*(1.-.22*press)-.003*press);
  world.y=max(world.y,.0001);
  gl_Position=project(world);
  skin=pattern;
  crease=relief.w;
}`
export const padFS=pre+view+lightModel+`
in vec3 world, nrm;
in vec4 skin;
in float crease;
out vec4 pixel;
float grain(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
  q+=dot(q,q.yzx+19.19);
  return fract((q.x+q.y)*q.z)-.5;
}
float mottling(vec2 p){
  vec2 f=fract(p), i=floor(p);
  f=f*f*(3.-2.*f);
  return mix(mix(grain(i),grain(i+vec2(1,0)),f.x),
             mix(grain(i+vec2(0,1)),grain(i+1.),f.x),f.y);
}
void main(){
  vec3 n=normalize(nrm), v=normalize(eye-world);
  // Pigmentation and pores stay attached to the pad as the wrist turns.
  vec2 mm=skin.xy*(255./9.)+skin.w*31.;
  float footprint=length(fwidth(mm));
  float pigment=mottling(mm*.54)*(1.-smoothstep(.94,2.2,footprint))
       +.48*mottling(mm*1.67)*(1.-smoothstep(.32,.8,footprint));
  float pores=grain(floor(mm*6.))*(1.-smoothstep(.08,.35,footprint));
  float rim=.78*skin.z*skin.z+.22*skin.w;
  vec3 c=mix(vec3(.91,.745,.683),vec3(.755,.55,.514),rim);
  c+=vec3(.052,.041,.03)*pigment+.042*pores;
  float shadow=visible(world);
  vec3 lit=illuminate(c,world,n,v,shadow,0.);
  float soft=pow(max(0.,dot(n,normalize(v+light))),13.);
  lit+=vec3(1.,.94,.87)*(.031+.03*pores)*soft*shadow;
  lit*=1.-vec3(.18,.209,.215)*crease;
  pixel=vec4(lit,1.);
}`

// Short tufts emerge just outside each pad. The dome normal projected into
// the plane of the foot points across its rim, even on the lobed main pad.
export const fringeVS=padFrame+lightModel+`
out vec4 tint;
out vec2 sideT;
void main(){
  vec3 p,n,dome;
  padAnchor(p,n,dome);
  vec3 v=normalize(eye-p);
  float facing=dot(v,n);
  if(facing<-.2){gl_Position=vec4(3.,3.,3.,1.);return;}
  vec3 across=normalize(dome-n*dot(n,dome));
  vec3 along=cross(n,across);
  // Seed by instance, never screen coordinates or elapsed time.
  uvec4 h=uint(gl_InstanceID)*uvec4(173u,613u,997u,3571u)+uvec4(19,23,79,181);
  h=(h^(h>>16))*0x7feb352du;
  h=(h^(h>>15))*0x846ca68bu;
  vec4 rnd=vec4(h^(h>>16))*(1./4294967296.);
  float tuft=sin(dot(pattern.xy,vec2(29.,23.))+15.*pattern.w);
  float touch=influence(p);
  float t=float(gl_VertexID>>1)/3.;
  float edge=float((gl_VertexID&1)*2-1);
  float px=lens.w*dot(eye-p,front);
  // Spread the roots into the toe clefts. Only the longest tips reach
  // over the pad, so there is no uniform line of fuzz around the oval.
  float spread=rnd.y*(2.65+.68*tuft);
  vec3 root=across*(.15+spread)+along*(rnd.x-.5)*1.84;
  vec3 sweep=along*(2.6*(rnd.z-.5)+1.57*tuft)-across*(.32+2.32*rnd.w+.21*spread);
  float lift=(1.45+1.37*rnd.x+.36*tuft)*(1.-.57*touch);
  vec3 dir=mix(sweep,stroke*2.6,.73*touch);
  vec3 q=p+n*(-.003*touch-.00029)+.001*(root+dir*t+n*(lift*t*(1.86-.86*t)-.046*spread*spread));
  vec3 lateral=normalize(cross(v,dir+n*lift*(1.86-1.72*t))+vec3(1e-7));
  q+=lateral*edge*(.000049+.000034*rnd.z+.25*px)*(1.-.94*t);
  q.y=max(.0001,q.y);
  gl_Position=project(q);
  sideT=vec2(edge,t);
  vec3 cream=mix(vec3(.73,.625,.56),vec3(1.,.972,.928),.32+.56*t+.12*rnd.w);
  float shade=texture(sun,lightSpace(p+n*.002)-vec3(0.,0.,.0031));
  vec3 lit=illuminate(cream,q,n,v,shade,1.)*(.89+.18*rnd.y);
  tint=vec4(lit,(.52+.32*rnd.z)*smoothstep(-.20,.19,facing));
}`

// Three indices and two barycentric weights attach each tapered ribbon to a
// deforming triangle. The tips bend independently under a moving fingertip.
export const primeVS = pre+view+lightModel+bareGLSL+`
layout(location=0) in vec3 ids;
layout(location=1) in vec2 weights;
layout(location=2) in vec2 st;
layout(location=3) in vec4 seed;
uniform sampler2D origins;
out vec4 rootColor,rootTuft;
vec3 originalAt(int i){return texelFetch(origins,ivec2(i&255,i>>8),0).xyz;}
void main(){
  ivec3 j=ivec3(ids);
  vec3 w=vec3(weights,1.-weights.x-weights.y);
  vec3 r=originalAt(j.x)*w.x+originalAt(j.y)*w.y+originalAt(j.z)*w.z;
  float bald=0.;
  if (r.x>.10 && r.y>.28) bald=bare(r);
  float len=(.50+.74*seed.x+.46*pow(seed.w,13.))*(1.-bald);
  float dist=padDistance(r);
  len*=smoothstep(-.85,.55,dist);
  float pinna=smoothstep(.393,.414,r.y)*smoothstep(.17,.204,r.x);
  vec3 tuft=sin(r.yzx*681.+sin(r.zxy*327.));
  vec3 fur=pawFur(textureLod(coat,st,.23).rgb,r,dist);
  if(r.y>.325&&r.x>.13)fur=innerCorner(r,fur);
  rootColor=vec4(fur,len);
  rootTuft=vec4(tuft,(r.y<.014?-1.:1.)*(1.-.62*pinna));
  gl_Position=vec4(0,0,0,1);
}`
export const hairVS = pre+view+samples+lightModel+`
layout(location=0) in vec3 ids;
layout(location=1) in vec2 weights;
layout(location=4) in vec4 rootColor;
layout(location=5) in vec4 rootTuft;
layout(location=3) in vec4 seed;
uniform float density;
out vec4 tint;
out vec2 sideT;
void main(){
  ivec3 j=ivec3(ids);
  vec3 w=vec3(weights,1.-weights.x-weights.y);
  vec3 p=pos(j.x)*w.x+pos(j.y)*w.y+pos(j.z)*w.z;
  vec3 n=normalize(normalAt(j.x)*w.x+normalAt(j.y)*w.y+normalAt(j.z)*w.z);
  vec3 v=normalize(eye-p);
  float facing=dot(v,n);
  if(facing<-.265){
    gl_Position=vec4(3.,3.,3.,1.);return;
  }
  vec4 g=flow(j.x)*w.x+flow(j.y)*w.y+flow(j.z)*w.z;
  float len=g.w*rootColor.w;
  if(len<.00065){
    gl_Position=vec4(3.,3.,3.,1.);return;
  }
  vec3 d=normalize(g.xyz);
  len*=abs(rootTuft.w);
  vec3 tuft=rootTuft.xyz;
  d=normalize(d-n*dot(d,n)+n*(.235+.255*seed.y)+(seed.wzx-.5)*.32+tuft*.085);
  if(rootTuft.w<0.){
    vec3 sweep=normalize(cross(n,d));
    d=normalize(d+sweep*(.84*(seed.z-.5)+.39*tuft.x)-.17*n);
  }
  float h=influence(p);
  p-=n*.00295*h;
  d=mix(d,stroke*.78+n*.042,.84*h);
  vec3 across=normalize(cross(v,d)+vec3(.00001));
  float side=float((gl_VertexID&1)*2-1);
  float t=.5*float(gl_VertexID>>1);
  float px=lens.w*dot(eye-p,front);
  float width=(.00012+.00014*seed.z+px*.28)*density;
  // Rise from the root and curve back into the surrounding coat. Tips
  // trail the fingertip and flex more easily than the follicles.
  vec3 bend=n*(.096+.054*tuft.x)+across*.048*(seed.y-.5);
  vec3 q=p+len*(d*t+4.*t*(1.-t)*(bend*(1.-h)-.11*h*stroke));
  q+=across*(width*side*(1.-.91*t));
  q.y=max(.0001,q.y);
  gl_Position=project(q);
  sideT=vec2(side,t);
  vec3 albedo=rootColor.xyz;
  float shade=texture(sun,lightSpace(p+n*.002)-vec3(0.,0.,.0031));
  vec3 N=normalize(n+.105*(seed.yzw-.5));
  vec3 lit=illuminate(albedo,q,N,v,shade,1.);
  float sheen=1.-abs(dot(d,normalize(light+v)));
  lit*=.836+.22*seed.z+.104*t+.021*tuft.x;
  lit+=vec3(1.,.87,.68)*(.045*sheen*sheen*shade+.018*t);
  tint=vec4(lit,(.72+.26*seed.x)*smoothstep(-.265,.035,facing));
}`
// Keep moving eyelid UVs out of the full coat pass. Only the small set of
// socket roots grows short outward-pointing hairs on the exposed lid.
export const lidVS=pre+view+samples+lightModel+bareGLSL+lidGLSL+`
layout(location=0) in vec3 ids;
layout(location=1) in vec2 weights;
layout(location=2) in vec2 local;
layout(location=3) in vec4 seed;
uniform float shut;
out vec4 tint;
out vec2 sideT;
void main(){
  vec3 face=vec3(local/512.,0.);
  vec2 q=catSocket(face);
  vec2 edge=margins(q.x/(10.45-.94*shut),shut);
  float gap=max(q.y-edge.x,edge.y-q.y);
  float growth=smoothstep(.05,1.45,gap)*(1.-smoothstep(1.05,1.36,length(q/vec2(10.45,9.))));
  if(growth<.05){gl_Position=vec4(3.,3.,3.,1.);return;}
  ivec3 j=ivec3(ids);
  vec3 w=vec3(weights,1.-weights.x-weights.y);
  vec3 p=pos(j.x)*w.x+pos(j.y)*w.y+pos(j.z)*w.z;
  vec3 n=lidNormal(face,q),v=normalize(eye-p);
  float spread=sign(face.x);
  float slope=(q.y>edge.x?.33:-.22)+.5*(seed.y-.5);
  vec3 d=normalize(uFaceFrame*vec3(.83205*spread,slope,-.5547*spread)+n*.08);
  vec3 across=normalize(cross(v,d)+vec3(.00001));
  float s=float((gl_VertexID&1)*2-1),t=.5*float(gl_VertexID>>1);
  float length=(.00085+.00155*seed.x)*growth;
  float width=.000052+.000063*seed.z+.14*lens.w*dot(eye-p,front);
  p-=n*.003*influence(p);
  vec3 tip=p+length*(d*t+n*t*(1.-t)*.72)+across*(s*width*(1.-.94*t));
  gl_Position=project(tip);
  vec3 fur=lidAlbedo(face,q,edge,shut);
  float shadow=texture(sun,lightSpace(p+n*.002)-vec3(0.,0.,.0031));
  vec3 c=illuminate(fur,p,n,v,shadow,1.);
  tint=vec4(c*(.82+.30*seed.w+.09*t),.78*growth*smoothstep(.0,.30,dot(n,v)));
  sideT=vec2(s,t);
}`
export const hairFS=pre+`
in vec4 tint;
in vec2 sideT;
out vec4 pixel;
void main(){
  float a=tint.a*(1.-.45*sideT.y)*(1.-.36*abs(sideT.x));
  pixel=vec4(tint.rgb,a);
}`

export const whiskerVS=pre+view+`
layout(location=0) in vec3 start;
layout(location=1) in vec3 mid;
layout(location=2) in vec3 endPoint;
layout(location=3) in float radius;
uniform mat4 head;
out float alpha;
void main(){
  float t=float(gl_VertexID>>1)/18., side=float((gl_VertexID&1)*2-1);
  vec3 a=mix(start,mid,t), b=mix(mid,endPoint,t);
  vec3 p=(head*vec4(mix(a,b,t),1.)).xyz;
  // Whisker tips flex against the floor as the cheek rolls onto it.
  p.y=.5*(p.y+sqrt(p.y*p.y+.000024))+.0002;
  vec3 u=normalize(cross(mat3(head)*(b-a),eye-p));
  float px=lens.w*dot(eye-p,front);
  float w=radius*(1.-t*.77);
  gl_Position=project(p+u*side*max(px*.56,w));
  alpha=min(.92,w/(px*.55)+.16)*(1.-t*t*.76);
}`
export const whiskerFS=pre+`
in float alpha;
out vec4 pixel;
void main(){pixel=vec4(1.,.958,.847,alpha);}`
