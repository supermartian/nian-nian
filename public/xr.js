// Mixed reality for WebXR headsets such as Quest 3. Niannian sits on the real
// floor in passthrough. The renderer still simulates once per frame. It calls
// aim() before picking, then views() to paint the cat once for each eye.
// This module owns the session, the frame loop handoff, the per-eye cameras
// and the controller ray.
import {pre,view} from './light.js'

const {hypot,atan2,sin,cos,min,max,round}=Math
const levels=[60000,120000,240000,360000]
const distance=.9
const sub=(a,b)=>a.map((v,i)=>v-b[i])
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const scale=(a,s)=>a.map(v=>v*s)
const unit=a=>scale(a,1/(hypot(...a)||1))

let gl,renderer,scene,loop,button,ray
let windowHandle=0,starting=false
let session=null,layer=null,floor=null,space=null,frame=null,pose=null
let saved=0,level=1
let pointer=null,source=null,last=null,stroke=[0,1]
const selecting=new Set()
const pads=new WeakMap()
const stats={frames:0,interval:0,cpu:0,prev:0}

// The app schedules every frame through here, on the window or the session.
export function nextFrame(callback){
  loop=callback
  if(session)session.requestAnimationFrame(tick)
  else windowHandle=requestAnimationFrame(callback)
}

export function attachXR(canvas,r,s){
  renderer=r;scene=s
  gl=canvas.getContext('webgl2')
  if(!navigator.xr||!window.XRWebGLLayer)return
  navigator.xr.isSessionSupported('immersive-ar').then(ok=>{if(ok)addButton()},
    error=>console.warn('[xr] immersive-ar check failed',error))
}

function addButton(){
  const style=document.createElement('style')
  style.textContent=`#xr{display:flex;justify-content:center;gap:7px;width:84px;border-radius:var(--button);font-size:14px;font-weight:650}
#xr svg{width:20px;height:20px}
#xr[aria-busy=true]{cursor:progress}
@media(max-width:700px){#xr{width:74px;gap:5px;font-size:13px}#xr svg{width:18px;height:18px}}
@media(max-width:422px){#xr{width:var(--button)}#xr svg{display:none}}`
  document.head.append(style)
  button=document.createElement('button')
  button.id='xr'
  button.setAttribute('aria-pressed','false')
  button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 8q0-2 2-2h14q2 0 2 2v7q0 2-2 2h-4l-3-3-3 3H5q-2 0-2-2Z"/></svg><span>MR</span>'
  const label=()=>{
    const text=document.documentElement.lang==='en'?'Mixed reality':'混合现实'
    button.setAttribute('aria-label',text);button.title=text
  }
  label()
  new MutationObserver(label).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
  button.onclick=enter
  document.querySelector('.actions').prepend(button)
}

async function enter(){
  if(session||starting)return
  starting=true
  button.setAttribute('aria-busy','true')
  try{await start()}
  catch(error){console.error('[xr] could not start mixed reality',error)}
  finally{starting=false;button.removeAttribute('aria-busy')}
}

async function start(){
  const s=await navigator.xr.requestSession('immersive-ar',
    {requiredFeatures:['local-floor'],optionalFeatures:['hand-tracking']})
  let ended=false
  s.addEventListener('end',()=>{ended=true;selecting.clear();leave(s)})
  s.addEventListener('selectstart',e=>selecting.add(e.inputSource))
  s.addEventListener('selectend',e=>selecting.delete(e.inputSource))
  s.addEventListener('inputsourceschange',e=>{for(const r of e.removed)selecting.delete(r)})
  try{
    await gl.makeXRCompatible()
    const factor=+new URLSearchParams(location.search).get('xrscale')||1
    const xrLayer=new XRWebGLLayer(s,gl,{antialias:true,alpha:true,ignoreDepthValues:true,framebufferScaleFactor:factor})
    s.updateRenderState({baseLayer:xrLayer})
    const base=await s.requestReferenceSpace('local-floor')
    if(ended)return
    session=s;layer=xrLayer;floor=base;space=null
    // Recentring moves the floor origin; place her in front of the viewer again.
    floor.addEventListener('reset',()=>{space=null})
    saved=scene.strands
    release()
    scene.strands=strands()
    scene.xr={aim,views}
    Object.assign(stats,{frames:0,interval:0,cpu:0,prev:0})
    cancelAnimationFrame(windowHandle)
    s.requestAnimationFrame(tick)
    button.setAttribute('aria-pressed','true')
    console.info('[xr] started',xrLayer.framebufferWidth+'×'+xrLayer.framebufferHeight,'strands',scene.strands)
  }catch(error){
    if(!ended)await s.end()
    throw error
  }
}

function leave(s){
  if(s!==session)return // Ended before it took over; the window loop still runs.
  session=layer=floor=space=frame=pose=pointer=source=null
  scene.xr=null
  selecting.clear()
  release()
  scene.strands=saved
  gl.bindFramebuffer(gl.FRAMEBUFFER,null)
  cancelAnimationFrame(windowHandle)
  windowHandle=requestAnimationFrame(loop)
  button.setAttribute('aria-pressed','false')
  console.info('[xr] ended')
}

function tick(t,f){
  if(f.session!==session)return
  frame=f
  buttons()
  const start=performance.now()
  loop(t)
  const cpu=performance.now()-start
  frame=null
  if(stats.prev){stats.interval+=t-stats.prev;stats.cpu+=cpu;stats.frames++}
  stats.prev=t
  if(stats.frames===90){
    const ms=stats.interval/90
    console.info(`[xr] ${ms.toFixed(1)} ms/frame (${(1000/ms).toFixed(0)} fps), JS ${(stats.cpu/90).toFixed(1)} ms, ${scene.strands} strands, ${layer.framebufferWidth}×${layer.framebufferHeight}`)
    stats.frames=stats.interval=stats.cpu=0
  }
}

function strands(){
  const step=renderer.strandStep
  return max(step,step*round(levels[level]/step))
}

// A/X dances, B/Y steps through the poses, the thumbstick sets the fur density.
function buttons(){
  for(const s of session.inputSources){
    const pad=s.gamepad
    if(!pad)continue
    const was=pads.get(s)||{}
    const a=!!pad.buttons[4]?.pressed, b=!!pad.buttons[5]?.pressed
    const y=pad.axes[3]||0, stick=y<-.7?1:y>.7?-1:0
    if(a&&!was.a)document.getElementById('dance').click()
    if(b&&!was.b){
      const poses=[...document.querySelectorAll('[data-pose]')]
      const i=poses.findIndex(p=>p.getAttribute('aria-pressed')==='true')
      poses[(i+1)%poses.length].click()
    }
    if(stick&&stick!==was.stick){
      level=min(levels.length-1,max(0,level+stick))
      scene.strands=strands()
      stats.frames=stats.interval=stats.cpu=0
      console.info('[xr] strands',scene.strands)
    }
    pads.set(s,{a,b,stick})
  }
}

function release(){
  if(scene.touch||last){scene.touch=null;last=null;renderer.release()}
}

// Put her on the floor in front of the first tracked head pose, facing it.
// The cat looks along +X in model space.
function place(m){
  let fx=-m[8],fz=-m[10]
  const len=hypot(fx,fz)
  if(len<1e-3){fx=0;fz=-1}else{fx/=len;fz/=len}
  const a=atan2(fz,-fx)
  return floor.getOffsetReferenceSpace(new XRRigidTransform(
    {x:m[12]+fx*distance,y:0,z:m[14]+fz*distance},{x:0,y:sin(a/2),z:0,w:cos(a/2)}))
}

// Runs inside draw(), before its pick and stroke. Aim a virtual camera along
// the controller ray: with zero lens slopes, pick(x,y) casts exactly -front.
function aim(u){
  if(scene.dance)scene.dance.flash=0 // Screen-space sparks would be head-locked.
  pose=null
  if(!frame)return release()
  if(!space){
    const head=frame.getViewerPose(floor)
    if(head)space=place(head.transform.matrix)
  }
  pose=space&&frame.getViewerPose(space)
  // Prefer the hand that is selecting, then the right one, then any tracked ray.
  const sources=pose?[...session.inputSources].filter(s=>s.targetRayMode==='tracked-pointer'):[]
  sources.sort((a,b)=>selecting.has(b)-selecting.has(a)||(b.handedness==='right')-(a.handedness==='right'))
  let s=null,target=null
  for(const c of sources)if(target=frame.getPose(c.targetRaySpace,space)){s=c;break}
  if(s!==source)release()
  source=s
  if(!target){pointer=null;return release()}
  const m=target.transform.matrix, h=pose.transform.matrix
  const origin=[m[12],m[13],m[14]], right=[h[0],h[1],h[2]], up=[h[4],h[5],h[6]]
  u.eye=origin
  u.front=[m[8],m[9],m[10]]
  u.right=right
  u.up=up
  u.lens=[0,0,0,u.lens[3]]
  const press=selecting.has(s)
  const hit=renderer.pick(.5,.5,press)
  pointer={origin,dir:scale(u.front,-1),hit,press}
  if(!press||!hit)return release()
  if(last){
    const d=sub(hit,last), dx=dot(d,right), dy=-dot(d,up), len=hypot(dx,dy)
    if(len>2e-4)stroke=[dx/len,dy/len]
  }else stroke=[0,1]
  last=hit
  scene.touch={...screen(hit),dx:stroke[0],dy:stroke[1]}
}

// Where the contact falls in the first eye, for the head turn in app.js.
function screen(p){
  const v=pose.views[0], P=v.projectionMatrix, V=v.transform.inverse.matrix
  const c=[0,0,0,0]
  for(let i=0;i<4;i++)c[i]=V[i]*p[0]+V[4+i]*p[1]+V[8+i]*p[2]+V[12+i]
  const x=P[0]*c[0]+P[4]*c[1]+P[8]*c[2]+P[12]*c[3]
  const y=P[1]*c[0]+P[5]*c[1]+P[9]*c[2]+P[13]*c[3]
  const w=P[3]*c[0]+P[7]*c[1]+P[11]*c[2]+P[15]*c[3]
  if(!(w>1e-3)||!Number.isFinite(x/w)||!Number.isFinite(y/w))return {x:.53,y:.35}
  return {x:min(1,max(0,(x/w+1)/2)),y:min(1,max(0,(1-y/w)/2))}
}

// project() in light.js has no matrix. With R, U, F the eye's axes, choosing
// right=R+(P8/P0)F and lens=[1/P0,1/P5,-P9,…] reproduces the asymmetric XR
// projection exactly in x, y and w. Depth keeps the shader's own near and far.
export function camera(u,v,height){
  const m=v.transform.matrix, P=v.projectionMatrix, k=P[8]/P[0]
  u.eye=[m[12],m[13],m[14]]
  u.front=[m[8],m[9],m[10]]
  u.up=[m[4],m[5],m[6]]
  u.right=[m[0]+k*m[8],m[1]+k*m[9],m[2]+k*m[10]]
  u.lens=[1/P[0],1/P[5],-P[9],2/(P[5]*height)]
  return [m[0],m[1],m[2]]
}

function views(u,cat,hit){
  if(!pose)return
  gl.bindFramebuffer(gl.FRAMEBUFFER,layer.framebuffer)
  gl.clearColor(0,0,0,0)
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  for(const v of pose.views){
    const port=layer.getViewport(v)
    if(!port)continue
    gl.viewport(port.x,port.y,port.width,port.height)
    const side=camera(u,v,port.height)
    cat()
    if(pointer)beam(u,side,pointer.press&&hit||pointer.hit)
  }
}

const beamVS=pre+view+`
in vec3 position;
in vec2 coord;
out vec2 st;
void main(){st=coord;gl_Position=project(position);}`
const beamFS=pre+`
in vec2 st;
uniform vec4 tint;
uniform float disc;
out vec4 pixel;
void main(){
  float r=disc>.5?length(st):abs(st.y);
  if(r>1.)discard;
  pixel=vec4(tint.rgb,tint.a*(1.-smoothstep(.55,1.,r)));
}`

function beamPass(){
  const p=gl.createProgram()
  for(const [type,source] of [[gl.VERTEX_SHADER,beamVS],[gl.FRAGMENT_SHADER,beamFS]]){
    const s=gl.createShader(type)
    gl.shaderSource(s,source)
    gl.compileShader(s)
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
    gl.attachShader(p,s)
    gl.deleteShader(s)
  }
  gl.bindAttribLocation(p,0,'position')
  gl.bindAttribLocation(p,1,'coord')
  gl.linkProgram(p)
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
  const at=name=>gl.getUniformLocation(p,name)
  const loc={eye:at('eye'),right:at('right'),up:at('up'),front:at('front'),lens:at('lens'),tint:at('tint'),disc:at('disc')}
  const vao=gl.createVertexArray(), buffer=gl.createBuffer()
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0,3,gl.FLOAT,false,20,0)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1,2,gl.FLOAT,false,20,12)
  gl.bindVertexArray(null)
  return {p,loc,vao,buffer}
}

// A thin camera-facing ribbon to the contact, plus a small disc where it lands.
function beam(u,side,hit){
  ray??=beamPass()
  const {p,loc,vao,buffer}=ray
  const a=pointer.origin, b=hit||a.map((v,i)=>v+2*pointer.dir[i])
  const w=scale(unit(cross(sub(b,a),sub(u.eye,a))),.0012)
  const verts=[]
  const put=(q,s,t)=>verts.push(q[0],q[1],q[2],s,t)
  put(sub(a,w),0,-1);put(a.map((v,i)=>v+w[i]),0,1)
  put(sub(b,w),1,-1);put(b.map((v,i)=>v+w[i]),1,1)
  if(hit){
    const c=b.map((v,i)=>v+.004*unit(sub(u.eye,b))[i]), r=.007
    for(const [s,t] of [[-1,-1],[1,-1],[-1,1],[1,1]])
      put(c.map((v,i)=>v+r*(s*side[i]+t*u.up[i])),s,t)
  }
  gl.useProgram(p)
  gl.uniform3fv(loc.eye,u.eye);gl.uniform3fv(loc.right,u.right)
  gl.uniform3fv(loc.up,u.up);gl.uniform3fv(loc.front,u.front)
  gl.uniform4fv(loc.lens,u.lens)
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(verts),gl.STREAM_DRAW)
  gl.enable(gl.BLEND)
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
  gl.depthMask(false)
  gl.uniform4fv(loc.tint,!hit?[1,1,1,.35]:pointer.press?[1,.62,.34,.95]:[1,.83,.55,.75])
  gl.uniform1f(loc.disc,0)
  gl.drawArrays(gl.TRIANGLE_STRIP,0,4)
  if(hit){
    gl.uniform1f(loc.disc,1)
    gl.drawArrays(gl.TRIANGLE_STRIP,4,4)
  }
  gl.depthMask(true)
  gl.disable(gl.BLEND)
  gl.bindVertexArray(null)
}
