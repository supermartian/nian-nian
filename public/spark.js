import {pre,quad} from './light.js'

// Four narrow blue-white rays shoot apart, then break into fading pinpoints.
// Add light after drawing the fur, before PS1 quantisation and PNG readback.
const flashFS=pre+`
in vec2 uv;
uniform vec4 spark;
uniform vec3 flare;
out vec4 pixel;
void main(){
  float t=spark.z;
  vec2 p=(uv-spark.xy)*270.*flare.xy*flare.z;
  if(dot(p,p)>1400.)discard;
  float a=spark.w+.019*t;
  vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*p;
  vec2 r=vec2(max(abs(q.x),abs(q.y)),min(abs(q.x),abs(q.y)));
  float spread=smoothstep(.6,7.5,t);
  float start=2.+18.*spread;
  float tip=start+mix(5.+8.*smoothstep(0.,2.7,t),1.6,smoothstep(2.6,6.4,t));
  float axial=max(start-r.x,r.x-tip);
  float w=(.62+.65*smoothstep(start,tip,r.x))*mix(1.04,.41,smoothstep(2.8,7.,t));
  float d=length(vec2(max(0.,axial),r.y))/w;
  float strength=1.-smoothstep(3.2,9.,t);
  vec3 light=vec3(.025,.19,.84)*exp(-.0047*dot(p,p))*exp(-.41*t);
  light+=vec3(.035,.35,1.)*exp(-.12*d*d)+vec3(.50,1.,1.)*(1.-smoothstep(.25,1.38,d));
  pixel=vec4(light*strength,1.);
}`

export function sparkPass(g,program,u){
  const glints=program(g,quad,flashFS)
  return ()=>{
    g.disable(g.DEPTH_TEST)
    g.enable(g.BLEND)
    g.blendFunc(g.ONE,g.ONE)
    g.bindVertexArray(null)
    glints(u)
    g.drawArrays(g.TRIANGLES,0,3)
    g.disable(g.BLEND)
    g.enable(g.DEPTH_TEST)
  }
}
