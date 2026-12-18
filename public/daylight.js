// The camera and the pet use model axes. Architecture and sun use a fixed
// room basis so a turn of the camera never moves the window or its shadows.
import {pre,view} from './light.js'

const local=`
uniform mat3 roomBasis;
vec3 indoors(vec3 p){return transpose(roomBasis)*p;}
vec3 sunspace(vec3 p){
  vec3 sun=indoors(light);
  return vec3(.5+(p.xz-p.y*sun.xz/sun.y)/4.6,.985-.40*p.y);
}
`
export const sunVS=pre+view+local+`
layout(location=0) in vec3 point;
layout(location=3) in vec3 detail;
void main(){
  gl_Position=detail.z>=12.?vec4(3.,3.,3.,1.):vec4(sunspace(point)*2.-1.,1.);
}`
export const roomVS=pre+view+local+`
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 color;
layout(location=3) in vec3 detail;
out vec3 p, nrm, paint;
out vec2 uv;
flat out int finish;
void main(){
  p=point;nrm=normal;paint=color;
  uv=detail.xy;finish=int(detail.z);
  gl_Position=project(roomBasis*p);
}`
export const roomFS=pre+view+local+`
in vec3 p,nrm,paint;
in vec2 uv;
flat in int finish;
uniform sampler2D oak,garden;
uniform sampler2DShadow windowLight;
uniform float focusDepth;
out vec4 pixel;
float sunlit(vec3 p){
  vec3 st=sunspace(p);
  st.z-=.0032;
  vec2 d=vec2(.002,.0034);
  vec2 q=vec2(-d.y,d.x);
  return .25*(texture(windowLight,st+vec3(d,0))+texture(windowLight,st-vec3(d,0))
             +texture(windowLight,st+vec3(q,0))+texture(windowLight,st-vec3(q,0)));
}
float leaves(vec2 q){
  vec2 a=mat2(.75,-.66,.66,.75)*q*1.08;
  vec2 b=q*vec2(.37,.66)+.382;
  float f=textureLod(garden,a,4.5).g-textureLod(garden,a,6.5).g;
  f+=.8*(textureLod(garden,b,4.1).g-textureLod(garden,b,6.9).g);
  return smoothstep(-.068,.19,f);
}
float noise(vec2 p){
  vec3 a=fract(p.xyx*.1031);
  a+=dot(a,a.yzx+19.19);
  return fract((a.x+a.y)*a.z)-.5;
}
void main(){
  // Cut away near-side walls and furnishings on long portrait-camera orbits.
  // The floor and distant garden stay continuous under every field of view.
  if(finish!=7&&dot(indoors(front).xz,p.xz)>.55)discard;
  if(finish==13&&eye.y>2.2)discard;
  if(finish==10){
    vec2 q=2.*uv-1.;
    float a=max(0.,1.-dot(q,q));
    pixel=vec4(.15,.072,.031,a*a*paint.r);
    return;
  }
  vec3 eyeLocal=indoors(eye);
  vec3 v=normalize(eyeLocal-p);
  vec3 sun=indoors(light);
  vec3 n=normalize(nrm+vec3(1e-7));
  if(dot(n,v)<0.)n=-n;
  // Store a lens circle of confusion in alpha, in units of screen height.
  float blur=clamp(.50*abs(1./focusDepth-gl_FragCoord.w)/lens.y,0.,1.);
  if(finish==12){
    vec2 st=vec2(uv.x*4.+.126,1.-uv.y);
    vec3 foliage=texture(garden,st,1.7).rgb;
    pixel=vec4(mix(foliage,vec3(1.,.995,.82),.19)*1.16,blur);
    return;
  }
  vec3 tint=paint;
  vec2 grain=p.xz+vec2(.46,.26);
  if(finish==7){
    tint*=texture(oak,grain*vec2(.593,.778),-.37).rgb;
    n=vec3(0,1,0);
  }else if(finish>=1&&finish<=3){
    vec2 board=finish==1?vec2(p.x,p.z+p.y):finish==2?vec2(p.y,p.x+p.z):vec2(p.z,p.x+p.y);
    tint*=.37+.83*texture(oak,board*vec2(1.14,1.73)).ggg;
  }
  float directional=max(dot(n,sun),0.);
  float glancing=1.-max(0.,dot(n,v));
  float atFloor=smoothstep(.0,.15,p.y);
  float side=clamp(.5-.27*p.x,0.,1.);
  vec2 aperture=p.xz-p.y*sun.xz/sun.y;
  float lit=sunlit(p);
  float exterior=leaves(aperture);
  float flecks=.23+.77*exterior;
  float key=lit*flecks;
  float sky=.84+.12*n.y+.13*side;
  vec3 indirect=mix(vec3(.73,.618,.54),vec3(.90,.86,.806),sky*.94);
  vec3 diffuse=indirect+vec3(1.,.89,.76)*(.53*key*directional);
  vec3 c=tint*diffuse;
  if(finish==7){
    // Floor grain, diffuse sunlight and the broad reflection of the glazing.
    float border=min(1.8-abs(p.x),1.73-abs(p.z-.13));
    float farSide=1.-smoothstep(-.17,.45,dot(indoors(front).xz,p.xz));
    float edge=1.-.34*farSide*(1.-smoothstep(0.,.12,abs(border)));
    float window=max(smoothstep(.06,.91,v.x),smoothstep(.08,.77,v.z)*(1.-smoothstep(-.83,.38,p.x)));
    float spec=glancing*glancing*window;
    float sunbeam=smoothstep(-.52,.81,-p.x+.36*p.z);
    float transmission=mix(.48,lit,1.-smoothstep(.65,1.1,dot(indoors(front).xz,p.xz)));
    float sunlight=transmission*mix(.23,.12+.88*flecks,sunbeam);
    c=tint*(vec3(.83,.784,.773)+vec3(.33,.315,.319)*sunlight+side*vec3(.045,.061,.072));
    c+=sunlight*vec3(.106,.13,.137)+spec*(.066+.145*sunlight)*vec3(1.,.977,.836);
    c*=edge*(.927+.073*side);
  }else if(finish==8){
    float fold=.82+.155*abs(dot(n,vec3(.15,0,1)))+.06*abs(dot(n,sun));
    c=tint*vec3(1.,.988,.965)*(fold+.15*exterior)*mix(.80,1.,atFloor);
  }else if(finish==9){
    float shade=.78+.136*side+.072*smoothstep(0.,.9,p.y);
    float spots=leaves(p.xy+vec2(p.z*.4,.1));
    float reflected=spots*(1.-smoothstep(.05,1.24,abs(p.x+.18)))*step(p.z,-1.43);
    c=tint*(vec3(1.,.94,.89)*shade+vec3(.194,.18,.17)*(reflected+key*directional));
    c*=.79+.21*smoothstep(.043,.21,p.y);
  }else if(finish==11){
    c=tint*(.95+.12*n.y+.085*cos(uv.y*151.));
  }else{
    c*=.78+.22*atFloor;
    if(finish==4)c+=vec3(.26,.23,.20)*(pow(max(dot(n,normalize(v+sun)),0.),32.)+.21*glancing);
    if(finish==5)c+=.047*glancing;
    if(finish==6)c+=tint*(.22+.47*abs(dot(n,sun)))*flecks;
  }
  c+=noise(gl_FragCoord.xy)*(finish==5?.041:.009);
  pixel=vec4(c-.48*max(vec3(0),c-.94),blur);
}`
