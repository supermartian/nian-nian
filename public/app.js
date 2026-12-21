import {setLabel,setText,text} from './language.js'
import {createRenderer} from './renderer.js'
import {closure} from './blink.js'
import {BellyRoll} from './roll.js'
import {danceAt,DanceTransition} from './dance.js'
import {soundtrack} from './music.js'
import {attachXR,nextFrame} from './xr.js'

const $=id=>document.getElementById(id)
const canvas=$('stage'), status=$('status')
const petTip=$('pet-tip')
const poses=Array.from(document.querySelectorAll('[data-pose]'))
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
const home={yaw:.695,tilt:.135,zoom:1}
const camera={...home}
const scene={...home,weights:[1,0,0,0],pet:0,blink:0,lookX:0,lookY:0,t:0,
  touch:null,fit:.6,shift:.14,strands:350000,reframe:true,roll:new BellyRoll(),reduced}
let spaceDown=false
let renderer,timeout,mode='',chosen=0,petUntil=0,lastHeart=-Infinity
const retro=$('retro')
const dance=$('dance'),music=$('music')
const dancing=new DanceTransition()
let sound=true
const track=soundtrack(()=>{
  sound=false
  music.setAttribute('aria-pressed','false')
  note('silent')
})
let wantsRetro=new URLSearchParams(location.search).get('style')==='ps1',styleRequest=0
let pinch=0,anim=null,previous=0,strokeTime=0,frameCount=0,spent=0
const pointers=new Map()
const maxDetail=matchMedia('(pointer:coarse)').matches?240000:380000
const now=()=>performance.now()*.001

function note(message){
  clearTimeout(timeout)
  setText(status,message)
  status.classList.add('show')
  timeout=setTimeout(()=>{
    status.classList.remove('show')
    setText(status,'')
  },1500)
}
async function setRetro(on){
  const request=++styleRequest
  wantsRetro=on
  if(on){
    retro.setAttribute('aria-busy','true')
    try{await renderer.prepareRetro()}
    catch(error){
      if(request!==styleRequest)return
      console.error(error)
      wantsRetro=false
      note('retroFailed')
    }
  }
  if(request!==styleRequest)return
  retro.removeAttribute('aria-busy')
  scene.retro=wantsRetro
  retro.setAttribute('aria-pressed',String(scene.retro))
  document.body.classList.toggle('retro',scene.retro)
  const url=new URL(location.href)
  if(scene.retro)url.searchParams.set('style','ps1')
  else url.searchParams.delete('style')
  history.replaceState(history.state,'',url)
}
retro.onclick=()=>setRetro(!wantsRetro)
function fit(){
  const w=canvas.clientWidth, h=canvas.clientHeight
  const ratio=Math.min(2,Math.max(1.35,devicePixelRatio),Math.sqrt(3.5e6/(w*h)))
  canvas.width=Math.round(w*ratio)
  canvas.height=Math.round(h*ratio)
  const wide=h<=580&&w>h
  const low=wide?.107*h:h-document.querySelector('.dock').getBoundingClientRect().top+Math.min(40,h*.045)
  const high=wide?.107*h:w<=700?Math.max(130,h*.145):Math.max(50,h*.086)
  scene.fit=clamp((h-high-low)/h,.41,.68)
  scene.shift=(low-high)/h
  scene.reframe=true
}
function syncView(){
  const locked=dancing.locked
  document.body.classList.toggle('locked',locked)
  setLabel(canvas,locked?'danceStage':'stage')
  setLabel(music.parentElement,locked?'music':'view')
  setText(petTip,dancing.selected?'dancing':scene.roll.bellyUp?'belly':'pet')
}
function setDance(on,autoplay=false){
  cancelInput()
  // Keep the exact view last shown, including a partially damped drag.
  if(!dancing.locked)for(const key in camera)camera[key]=scene[key]
  dancing.selected=on
  if(on){
    scene.roll.wake()
    // Rise from the flank into a sit instead of standing, taking a step,
    // then sitting straight back down to start the dance.
    if(scene.roll.active)targetPose(0)
    if(autoplay){sound=false;dancing.progress=1}
    if(dancing.playing)track.play(sound,dancing.phase)
    else if(sound)track.prepare()
  }else{
    track.stop()
    targetPose(chosen)
  }
  syncView()
  music.hidden=!on
  music.setAttribute('aria-pressed',String(sound&&on))
  dance.setAttribute('aria-pressed',String(on))
  for(const b of poses)b.setAttribute('aria-pressed',String(!on&&+b.dataset.pose===chosen))
  const url=new URL(location.href)
  if(on)url.searchParams.set('dance','1')
  else url.searchParams.delete('dance')
  history.replaceState(history.state,'',url)
}
dance.onclick=()=>setDance(!dancing.selected)
music.onclick=()=>{
  sound=!sound
  music.setAttribute('aria-pressed',String(sound))
  if(dancing.playing)track.play(sound,track.time())
  else if(sound)track.prepare()
}
function targetPose(index){
  if(anim?.index===index||(!anim&&scene.weights[index]===1))return
  if(scene.dance?.seat===1){
    // This part of the transition is fully seated. Set the new destination
    // before the feet start to unfold, skipping the previous idle pose.
    anim=null
    scene.weights=scene.weights.map((_,i)=>Number(i===index))
  }else anim={index,from:scene.weights.slice(),time:now()}
}
function change(index){
  if(!renderer)return
  chosen=index
  if(dancing.selected)setDance(false)
  else targetPose(index)
  scene.roll.wake()
  for(const b of poses)b.setAttribute('aria-pressed',String(+b.dataset.pose===index))
}
function zoom(x){if(!dancing.locked)camera.zoom=clamp(x,.73,3.35)}
function orbit(dx,dy){
  if(dancing.locked)return
  camera.yaw+=dx
  camera.tilt=clamp(camera.tilt+dy,-.082,1.465)
}
function reset(){
  if(dancing.locked)return
  camera.yaw=home.yaw+Math.round((camera.yaw-home.yaw)/(Math.PI*2))*Math.PI*2
  camera.tilt=home.tilt
  camera.zoom=1
}
function heart(x,y){
  if(now()-lastHeart<.285)return
  lastHeart=now()
  const h=document.createElement('div')
  h.className='heart'
  h.style.left=x*canvas.clientWidth+'px'
  h.style.top=y*canvas.clientHeight-20+'px'
  h.style.setProperty('--drift',Math.random()*72-48+'px')
  h.style.setProperty('--angle',Math.random()*44-22+'deg')
  h.innerHTML='<svg viewBox="0 0 26 24"><path d="M13 22C-11 7 6-5 13 5C21-5 37 7 13 22Z"/></svg>'
  $('hearts').append(h)
  h.onanimationend=()=>h.remove()
}
function touch(x,y,dx=0,dy=1){
  const len=Math.max(1,Math.hypot(dx,dy))
  scene.touch={x,y,dx:dx/len,dy:dy/len}
  petUntil=now()+.72
  strokeTime=now()
  heart(x,y)
}
function spacing(){
  const [a,b]=pointers.values()
  return Math.max(2,Math.hypot(a.x-b.x,a.y-b.y))
}
function point(e){return {x:e.clientX,y:e.clientY}}
canvas.addEventListener('pointerdown',e=>{
  if(!renderer||(dancing.locked&&pointers.size))return
  canvas.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId,point(e))
  if(pointers.size>1){
    mode='pinch';scene.touch=null;renderer.release()
    pinch=camera.zoom/spacing()
    return
  }
  const x=e.clientX/canvas.clientWidth, y=e.clientY/canvas.clientHeight
  mode=e.button===0&&!e.shiftKey&&renderer.pick(x,y,true)?'pet':dancing.locked?'':'turn'
  if(mode==='pet')touch(x,y)
  canvas.className=mode==='pet'?'petting':mode==='turn'?'dragging':''
})
canvas.addEventListener('pointermove',e=>{
  if(!renderer)return
  const prev=pointers.get(e.pointerId)
  const x=e.clientX/canvas.clientWidth, y=e.clientY/canvas.clientHeight
  if(!prev){
    if(!pointers.size&&e.pointerType==='mouse')canvas.classList.toggle('pettable',!!renderer.pick(x,y))
    return
  }
  const dx=e.clientX-prev.x,dy=e.clientY-prev.y
  pointers.set(e.pointerId,point(e))
  if(pointers.size>=2)zoom(pinch*spacing())
  else if(mode==='turn')orbit(dx*5/Math.min(innerWidth,innerHeight),dy*2.8/innerHeight)
  else if(mode==='pet'&&renderer.pick(x,y,true))touch(x,y,dx,dy)
  else scene.touch=null
})
function release(e){
  if(!pointers.delete(e.pointerId))return
  renderer.release()
  if(pointers.size===1) mode='turn'
  if(!pointers.size){mode='';scene.touch=null;canvas.className=''}
}
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,release)
canvas.oncontextmenu=e=>e.preventDefault()
window.addEventListener('wheel',e=>{
  e.preventDefault()
  zoom(camera.zoom*Math.exp(-e.deltaY*(e.deltaMode?.05:.0016)))
},{passive:false})
canvas.ondblclick=e=>{if(!renderer.pick(e.clientX/innerWidth,e.clientY/innerHeight))reset()}
for(const b of poses)b.onclick=()=>change(+b.dataset.pose)
$('plus').onclick=()=>zoom(camera.zoom*1.23)
$('minus').onclick=()=>zoom(camera.zoom/1.23)
$('reset').onclick=reset
$('camera').onclick=()=>{
  renderer.draw({...scene,dt:0,strands:450000})
  canvas.toBlob(blob=>{
    if(!blob)return note('photoFailed')
    const a=document.createElement('a')
    a.href=URL.createObjectURL(blob)
    a.download=text('name')+'-'+Date.now()+'.png'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    note('photoReady')
  })
}
const full=$('expand')
if(!document.fullscreenEnabled)full.hidden=true
full.onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()}
  catch{note('noFullscreen')}
}
document.addEventListener('fullscreenchange',()=>{
  document.body.classList.toggle('expanded',!!document.fullscreenElement)
  setLabel(full,document.fullscreenElement?'collapse':'expand')
})
window.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey||!renderer)return
  const key=e.key
  if('1234'.includes(key)&&key.length===1)change(+poses[+key-1].dataset.pose)
  else if(key==='5'){if(!e.repeat)dance.click()}
  else if(key==='ArrowLeft'||key==='ArrowRight')orbit(key==='ArrowLeft'?-.18:.18,0)
  else if(key==='ArrowUp'||key==='ArrowDown')orbit(0,key==='ArrowUp'?.116:-.116)
  else if(key==='+'||key==='=')zoom(camera.zoom*1.14)
  else if(key==='-')zoom(camera.zoom/1.14)
  else if(key==='0'||key.toLowerCase()==='r')reset()
  else if(key.toLowerCase()==='p'){if(!e.repeat)retro.click()}
  else if(key===' '&&e.target.tagName!=='BUTTON'){
    spaceDown=true
    if(!e.repeat){petUntil=now()+1.25;heart(.54,.3)}
  }
  else return
  e.preventDefault()
})
window.addEventListener('keyup',e=>{if(e.key===' ')spaceDown=false})
function cancelInput(){
  renderer?.release()
  scene.touch=null
  pointers.clear()
  mode=''
  spaceDown=false
  scene.roll.charge=0
  canvas.className=''
}
window.addEventListener('blur',cancelInput)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)cancelInput()
  if(dancing.playing){
    if(document.hidden){
      dancing.phase=track.time()
      track.stop()
    }else track.play(sound,dancing.phase)
  }
  previous=0
})
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();note('restoring')})
canvas.addEventListener('webglcontextrestored',()=>location.reload())

function frame(ms){
  const time=ms*.001
  const dt=previous?clamp(time-previous,0,.14):.016
  scene.dt=dt
  scene.t+=dt
  const smooth=(speed)=>1-Math.exp(-speed*dt)
  if(anim){
    let f=clamp((now()-anim.time)/(reduced?.15:.85),0,1)
    f=f*f*(3-2*f)
    scene.weights=anim.from.map((v,i)=>v*(1-f)+Number(i===anim.index)*f)
    if(f>=1)anim=null
  }
  const contact=!!scene.touch||spaceDown, wasUp=scene.roll.bellyUp
  const wasLocked=dancing.locked,wasPlaying=dancing.playing
  if(!wasLocked||scene.roll.active)scene.roll.step(dt,contact&&!wasLocked,scene.weights,scene.yaw)
  if(wasLocked&&!scene.roll.phase){
    dancing.step(dt,reduced)
    if(dancing.playing){
      if(!wasPlaying)track.play(sound,dancing.phase)
      dancing.phase=track.time()
    }
  }
  scene.dance=dancing.progress>0?danceAt(dancing.phase,dancing.progress):null
  if(wasLocked&&!dancing.locked)syncView()
  if(!dancing.selected&&scene.roll.bellyUp!==wasUp)setText(petTip,scene.roll.bellyUp?'belly':'pet')
  const petting=contact||time<petUntil
  scene.pet+=(Number(!!petting)-scene.pet)*smooth(petting?9:3.8)
  scene.blink=closure(scene.t,scene.pet)
  scene.lookX+=((scene.touch?(.53-scene.touch.x)*.72:0)-scene.lookX)*smooth(5)
  scene.lookY+=((scene.touch?(.35-scene.touch.y)*.19:0)-scene.lookY)*smooth(6)
  scene.moving=!!anim||scene.roll.moving||(dancing.locked&&!dancing.playing)
  for(const key in camera){
    const d=camera[key]-scene[key]
    if(Math.abs(d)>.002)scene.moving=true
    scene[key]+=d*smooth(17)
  }
  // Reduce fill on sustained slow frames; retain a stable prefix of the same roots.
  if(previous&&!scene.retro&&!scene.xr&&!document.hidden&&scene.t>1.2){
    spent+=dt
    if(++frameCount===36){
      const ms=spent/36*1000
      const step=renderer.strandStep
      if(ms>34)scene.strands=Math.max(82000,step*Math.round(scene.strands*.72/step))
      if(ms<20)scene.strands=Math.min(maxDetail,scene.strands+30000)
      frameCount=spent=0
    }
  }
  const onFur=renderer.draw(scene)
  if(onFur&&time-strokeTime>.6&&time-lastHeart>.8)heart(scene.touch.x,scene.touch.y)
  scene.reframe=false
  previous=time
  nextFrame(frame)
}

try{
  renderer=await createRenderer(canvas)
  if(wantsRetro)await setRetro(true)
  scene.strands=maxDetail
  window.addEventListener('resize',fit)
  document.body.classList.add('ready')
  if(!status.classList.contains('show'))setText(status,'')
  fit()
  if(new URLSearchParams(location.search).get('dance')==='1')setDance(true,true)
  frame(performance.now())
  attachXR(canvas,renderer,scene)
}catch(error){
  console.error(error)
  document.body.classList.remove('ready')
  setText(status,'failed')
}
