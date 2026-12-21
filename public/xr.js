// Mixed reality for WebXR headsets such as Quest 3. Niannian sits on the real
// floor in passthrough. The renderer still simulates once per frame. It calls
// aim() before picking, then views() to paint the cat once for each eye.
// This module owns the session, the frame loop handoff, the per-eye cameras
// and input: controller and hand rays, a palm menu, touching her with a hand
// and walking her to another spot.
//
// Everything here lives in local-floor coordinates. The cat's model space is
// that floor space moved and turned by xr-walk.js, applied to the cameras and
// rays before they reach the renderer.
import {createDraw,RIBBON,DISC,RING,PANEL,ribbon,square,panel} from './xr-draw.js'
import {createWalk} from './xr-walk.js'
import {readHand,probes,createPoke,REACH} from './xr-hands.js'
import {createMenu} from './xr-menu.js'

const {hypot,min,max,round}=Math
const levels=[60000,120000,240000,360000]
const sub=(a,b)=>a.map((v,i)=>v-b[i])
const add=(a,b,s=1)=>a.map((v,i)=>v+s*b[i])
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const scale=(a,s)=>a.map(v=>v*s)
const unit=a=>scale(a,1/(hypot(...a)||1))
const $=selector=>document.querySelector(selector)
const english=()=>document.documentElement.lang==='en'

let gl,renderer,scene,loop,button,draw
let windowHandle=0,starting=false
let session=null,layer=null,floor=null,frame=null,pose=null,placed=false
let saved=0,level=1
let rays=[],contact=null,last=null,stroke=[0,1],pending=[],pokeHand=null,menuHand=null,pokeShown=-1
const selecting=new Set(), owners=new Map(), hovers=new Map()
const pads=new WeakMap(), ids=new WeakMap()
const poke=createPoke()
let nextId=0
const id=s=>ids.get(s)??(ids.set(s,++nextId),nextId)
const stats={frames:0,interval:0,cpu:0,prev:0}

const walk=createWalk({
  pose(){
    const b=[...document.querySelectorAll('[data-pose]')].find(b=>b.getAttribute('aria-pressed')==='true')
    return b?+b.dataset.pose:null
  },
  setPose(i){$(`[data-pose="${i}"]`).click()},
  // The walk weight the renderer draws: the belly roll pulls toward the loaf,
  // leaving the dance toward the sit (renderer.js draw()).
  gait(){return scene.roll.weights(scene.weights)[2]*(1-(scene.dance?.seat||0))}
})
const menu=createMenu({image:canvas=>(draw??=createDraw(gl)).image(canvas),items(){
  const pressed=b=>b.getAttribute('aria-pressed')==='true'
  const list=[...document.querySelectorAll('[data-pose]')].map(b=>({label:b.textContent.trim(),active:pressed(b),action:()=>b.click()}))
  const dance=$('#dance')
  list.push({label:dance.textContent.trim(),active:pressed(dance),action:()=>dance.click()})
  list.push({label:english()?'Come here':'过来',active:walk.state!=='idle',action:come})
  const k=levels[level]/1000
  list.push({label:english()?`Fur ${k}k`:`毛量 ${k/10}万`,active:false,action:()=>setLevel((level+1)%levels.length)})
  // Pages can add their own entries, e.g. a link to another cat.
  for(const el of document.querySelectorAll('[data-xr-menu]'))
    list.push({label:el.dataset.xrMenu,active:false,action:()=>el.click()})
  return list
}})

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
    const text=english()?'Mixed reality':'混合现实'
    button.setAttribute('aria-label',text);button.title=text
  }
  label()
  new MutationObserver(label).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
  button.onclick=enter
  $('.actions').prepend(button)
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
  s.addEventListener('end',()=>{ended=true;selecting.clear();owners.clear();leave(s)})
  // A press belongs to what it started on: a menu button in this showing of
  // the menu, the cat, or the floor. Losing the ray, or leaving that target,
  // breaks it; only an unbroken press acts on select. selectend, which also
  // follows a cancelled press, forgets it.
  s.addEventListener('selectstart',e=>{
    const now=hovers.get(e.inputSource)
    selecting.add(e.inputSource)
    owners.set(e.inputSource,{kind:now?.kind||'none',index:now?.index,shown:menu.shown,broken:false})
  })
  // select arrives before the frame's own look at the rays, so it is acted
  // on in aim(), once this frame confirms the press is still on target.
  s.addEventListener('select',e=>{
    const owner=owners.get(e.inputSource)
    if(owner)pending.push({source:e.inputSource,owner})
  })
  s.addEventListener('selectend',e=>{selecting.delete(e.inputSource);owners.delete(e.inputSource)})
  s.addEventListener('inputsourceschange',e=>{
    for(const r of e.removed){selecting.delete(r);owners.delete(r);hovers.delete(r)}
    pending=pending.filter(p=>!e.removed.includes(p.source))
  })
  try{
    await gl.makeXRCompatible()
    const factor=+new URLSearchParams(location.search).get('xrscale')||1
    const xrLayer=new XRWebGLLayer(s,gl,{antialias:true,alpha:true,ignoreDepthValues:true,framebufferScaleFactor:factor})
    s.updateRenderState({baseLayer:xrLayer})
    const base=await s.requestReferenceSpace('local-floor')
    if(ended)return
    session=s;layer=xrLayer;floor=base;placed=false
    // Recentring moves the floor origin; place her in front of the viewer again.
    // Coordinates jump on a reset: drop the menu and everything aimed in the
    // old space, and place the menu afresh rather than easing it across.
    floor.addEventListener('reset',()=>{
      placed=false;pose=null;walk.stop();owners.clear();hovers.clear();pending=[];poke.reset()
      menu.update([0,0,0],null)
      release()
    })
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
  session=layer=floor=frame=pose=null
  scene.xr=null
  selecting.clear();owners.clear();hovers.clear()
  rays=[];pending=[];pokeHand=menuHand=null;pokeShown=-1
  walk.stop()
  poke.reset()
  release()
  scene.strands=saved
  gl.bindFramebuffer(gl.FRAMEBUFFER,null)
  cancelAnimationFrame(windowHandle)
  windowHandle=requestAnimationFrame(loop)
  button.setAttribute('aria-pressed','false')
  for(const key of ['menu','cat','nav','touch','panel'])delete button.dataset[key]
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
function setLevel(i){
  level=i
  scene.strands=strands()
  stats.frames=stats.interval=stats.cpu=0
  console.info('[xr] strands',scene.strands)
}

// Controllers: A/X dances, B/Y steps through the poses, the grip calls her
// over and the thumbstick sets the fur density. Hands report gestures on
// some of the same gamepad slots, so they are left out.
function buttons(){
  for(const s of session.inputSources){
    const pad=s.gamepad
    if(!pad||s.hand)continue
    const was=pads.get(s)||{}
    const a=!!pad.buttons[4]?.pressed, b=!!pad.buttons[5]?.pressed, grip=!!pad.buttons[1]?.pressed
    const y=pad.axes[3]||0, stick=y<-.7?1:y>.7?-1:0
    if(a&&!was.a)$('#dance').click()
    if(b&&!was.b){
      const poses=[...document.querySelectorAll('[data-pose]')]
      const i=poses.findIndex(p=>p.getAttribute('aria-pressed')==='true')
      poses[(i+1)%poses.length].click()
    }
    if(grip&&!was.grip)come()
    if(stick&&stick!==was.stick)setLevel(min(levels.length-1,max(0,level+stick)))
    pads.set(s,{a,b,grip,stick})
  }
}

function release(){
  if(scene.touch||last){scene.touch=null;last=null;contact=null;renderer.release()}
}

function head(){const p=pose.transform.position;return [p.x,p.y,p.z]}

// Stop about half a metre in front of the viewer, once she has been placed.
function come(){
  if(!pose||!placed)return
  const [hx,,hz]=head(), {x,z}=walk.cat, d=hypot(x-hx,z-hz)
  if(d<.6)return
  walk.go(hx+(x-hx)/d*.55,hz+(z-hz)/d*.55)
}

// A camera along a floor-space ray, in model space. With zero lens slopes,
// pick(x,y) casts exactly -front.
function aimCat(u,origin,dir,basis){
  u.eye=walk.toCat(origin)
  u.front=scale(walk.dirToCat(dir),-1)
  u.right=basis[0];u.up=basis[1]
  u.lens=[0,0,0,u.lens[3]]
}

// Where a floor-space ray meets the floor, if she could walk there.
function floorPoint(o,d){
  if(d[1]>-.05)return null
  const t=-o[1]/d[1], p=add(o,d,t), [hx,,hz]=head()
  const fromHead=hypot(p[0]-hx,p[2]-hz), fromCat=hypot(p[0]-walk.cat.x,p[2]-walk.cat.z)
  return {point:p,valid:fromHead>.4&&fromHead<3.5&&fromCat>.25}
}

// Runs inside draw(), before its pick and stroke.
function aim(u){
  if(scene.dance)scene.dance.flash=0 // Screen-space sparks would be head-locked.
  pose=frame&&floor?frame.getViewerPose(floor):null
  rays=[]
  if(!pose){
    hovers.clear();menu.update([0,0,0],null);poke.reset()
    for(const o of owners.values())o.broken=true
    pending=[]
    return release()
  }
  const h=pose.transform.matrix, eye=head()
  if(!placed){walk.place(eye[0],eye[2],-h[8],-h[10]);placed=true}
  walk.step(scene.dt,[eye[0],eye[2]])
  const basis=[walk.dirToCat([h[0],h[1],h[2]]),walk.dirToCat([h[4],h[5],h[6]])]
  const centre=walk.toFloor([0,.2,0])

  // Hands: the left palm holds the menu, a hand near her touches the coat.
  const hands={}
  for(const s of session.inputSources)if(s.hand){
    const hand=readHand(frame,s,floor)
    if(hand)hands[s.handedness]={source:s,hand,near:hypot(...sub(hand.index,centre))<.45}
  }
  // A different left hand is a new holder: close the menu so it reopens
  // as a new showing. A different right hand starts its press afresh.
  const holder=hands.left?.source||null
  if(holder!==menuHand){menu.update(eye,null);menuHand=holder}
  menu.update(eye,hands.left?.hand||null)
  // Each showing of the menu, and each right hand, starts a press afresh.
  if(hands.right?.source!==pokeHand||menu.shown!==pokeShown){
    poke.reset();pokeHand=hands.right?.source||null;pokeShown=menu.shown
  }
  // The right fingertip presses menu buttons. While it is at the panel, that
  // hand's ray and any press it holds are left out, so one gesture acts once.
  let tipHover=-1,poking=false
  if(menu.open&&hands.right){
    const tip=hands.right.hand.index, {depth,over,index,n}=menu.touch(tip)
    poking=over
    if(index>=0)tipHover=index
    if(poke.step(depth,over,index>=0,tip,n,eye))menu.press(index)
  }else poke.reset()

  // Rays: classify what each one points at. The left hand is skipped while it
  // holds the menu, and a hand is skipped while it is close enough to touch.
  let rayHover=-1
  for(const s of session.inputSources){
    if(s.targetRayMode!=='tracked-pointer')continue
    const hand=s.hand&&hands[s.handedness]
    if(hand&&(hand.near||s.handedness==='left'&&menu.open||s.handedness==='right'&&poking)){hovers.delete(s);continue}
    const p=frame.getPose(s.targetRaySpace,floor)
    if(!p){hovers.delete(s);continue}
    const m=p.transform.matrix, origin=[m[12],m[13],m[14]], dir=[-m[8],-m[9],-m[10]]
    let kind='none',end=add(origin,dir,2),info={}
    const onMenu=menu.ray(origin,dir)
    if(onMenu){
      kind='menu';end=onMenu.point;info={index:onMenu.index}
      if(onMenu.index>=0)rayHover=onMenu.index
    }else{
      aimCat(u,origin,dir,basis)
      const hit=renderer.pick(.5,.5,false)
      if(hit){kind='cat';end=walk.toFloor(hit);info={hit}}
      else{
        const f=floorPoint(origin,dir)
        if(f){kind='floor';end=f.point;info=f}
      }
    }
    const ray={source:s,origin,dir,kind,end,...info,selecting:selecting.has(s),owner:owners.get(s)}
    hovers.set(s,ray)
    rays.push(ray)
  }
  menu.setHover(tipHover>=0?tipHover:rayHover)
  // Menu and floor presses act on release, so they must stay on target.
  // Stroking with a ray may slip off the coat and back.
  const onTarget=(s,owner)=>{
    const now=hovers.get(s)
    return now?.kind===owner.kind&&(owner.kind!=='menu'||now.index===owner.index&&menu.shown===owner.shown)
  }
  for(const [s,owner] of owners)if((owner.kind==='menu'||owner.kind==='floor')&&!onTarget(s,owner))owner.broken=true
  for(const {source,owner} of pending){
    if(owner.broken||!onTarget(source,owner))continue
    const now=hovers.get(source)
    if(owner.kind==='menu')menu.press(now.index)
    if(owner.kind==='floor'&&now.valid)walk.go(now.point[0],now.point[2])
  }
  pending=[]

  // Contact: the closest fingertip or palm probe on the coat wins, else a ray
  // held down on her. Candidates pick without pressing; the winner picks last
  // with press, so the paw reflex and the draw's own pick follow it.
  let best=null
  for(const {source,hand,near} of Object.values(hands)){
    if(!near||source.handedness==='left'&&menu.open)continue
    for(const probe of probes(hand)){
      aimCat(u,probe.origin,probe.dir,basis)
      const hit=renderer.pick(.5,.5,false)
      if(!hit)continue
      // A probe already on the coat keeps it until it is clearly off, so a
      // resting hand does not flicker with her breathing.
      const key=id(source)+probe.name, gap=hypot(...sub(walk.toFloor(hit),probe.point))
      if(gap<(key===contact?REACH+.012:REACH)&&(!best||gap<best.gap))best={key,origin:probe.origin,dir:probe.dir,gap,kind:'hand'}
    }
  }
  if(!best){
    const held=rays.find(r=>r.kind==='cat'&&r.selecting&&r.owner?.kind==='cat'&&!r.owner.broken)
    if(held)best={key:'ray'+id(held.source),origin:held.origin,dir:held.dir,kind:'ray'}
  }
  if(best){
    aimCat(u,best.origin,best.dir,basis)
    const hit=renderer.pick(.5,.5,true)
    if(hit)touchAt(hit,best,basis)
    else release()
  }else release()
  status()
}

function touchAt(hit,best,basis){
  if(contact!==best.key){last=null;stroke=[0,1]}
  if(last){
    const d=sub(hit,last), dx=dot(d,basis[0]), dy=-dot(d,basis[1]), len=hypot(dx,dy)
    if(len>2e-4)stroke=[dx/len,dy/len]
  }
  contact=best.key;last=hit
  scene.touch={...screen(walk.toFloor(hit)),dx:stroke[0],dy:stroke[1],kind:best.kind}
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

// State for debugging and tests, on the MR button.
function status(){
  const {x,z,yaw}=walk.cat
  button.dataset.menu=menu.open?'open':'closed'
  button.dataset.cat=[x,z,yaw].map(v=>v.toFixed(3)).join(',')
  button.dataset.nav=walk.state
  button.dataset.touch=scene.touch?scene.touch.kind:'none'
  const g=menu.geometry
  button.dataset.panel=g?JSON.stringify(g,(k,v)=>typeof v==='number'?+v.toFixed(4):v):''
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
  draw??=createDraw(gl)
  const touchPoint=scene.touch&&hit&&walk.toFloor(hit)
  for(const v of pose.views){
    const port=layer.getViewport(v)
    if(!port)continue
    gl.viewport(port.x,port.y,port.width,port.height)
    const side=camera(u,v,port.height), {eye,right,up,front}=u
    // The cat in model space, then the overlays in floor space.
    u.eye=walk.toCat(eye);u.right=walk.dirToCat(right);u.up=walk.dirToCat(up);u.front=walk.dirToCat(front)
    cat()
    Object.assign(u,{eye,right,up,front})
    draw.quads(u,overlays(u,side,touchPoint))
  }
}

function overlays(u,side,touchPoint){
  const list=[], flat=[[1,0,0],[0,0,1]]
  for(const r of rays){
    const held=r.selecting
    const tint=r.kind==='menu'?[1,.95,.8,.9]:r.kind==='cat'?(held?[1,.62,.34,.95]:[1,.83,.55,.75])
      :r.kind==='floor'&&r.valid?[.62,.9,1,.7]:[1,1,1,.3]
    const w=scale(unit(cross(sub(r.end,r.origin),sub(u.eye,r.origin))),.0012)
    list.push({shape:RIBBON,tint,corners:ribbon(r.origin,r.end,w)})
    if(r.kind==='floor'&&held&&r.owner?.kind==='floor'&&!r.owner.broken)
      list.push({shape:RING,tint:r.valid?[.62,.9,1,.9]:[1,1,1,.4],corners:square(add(r.point,[0,.003,0]),...flat,.06)})
  }
  const target=walk.target
  if(target)list.push({shape:RING,tint:[1,.8,.45,.85],corners:square([target[0],.003,target[1]],...flat,.07)})
  if(touchPoint){
    const c=add(touchPoint,unit(sub(u.eye,touchPoint)),.004)
    list.push({shape:DISC,tint:[1,.7,.4,.8],corners:square(c,side,u.up,.007)})
  }
  const q=menu.quad()
  if(q)list.push({shape:PANEL,tint:[1,1,1,1],depth:false,corners:panel(q.c,q.x,q.y,q.w,q.h)})
  return list
}
