// Shared by the mixed reality tests: a page with an emulated Quest 3 (IWER),
// fur pass and frame counting, and error collection. Needs
//   npm install --no-save --package-lock=false playwright iwer
const assert=require('node:assert/strict')
const fs=require('node:fs')
const iwer=fs.readFileSync(require.resolve('iwer/build/iwer.min.js'),'utf8')

// Runs in the page right after the emulation runtime, in the same script so
// the order is fixed.
function instrument(){
  // Group fur passes by animation frame: one per frame on the desktop and
  // one per eye in XR. A duplicated frame loop doubles the count.
  let stamp=0
  const passes=new Map(), ticks=new Map()
  const raf=window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame=cb=>raf(t=>{stamp=t;ticks.set(t,(ticks.get(t)||0)+1);cb(t)})
  const draw=WebGL2RenderingContext.prototype.drawArraysInstanced
  WebGL2RenderingContext.prototype.drawArraysInstanced=function(mode,first,count,instances){
    if(count===6&&instances>50000)passes.set(stamp,(passes.get(stamp)||0)+1)
    return draw.call(this,mode,first,count,instances)
  }
  const recent=map=>{
    const counts=[...map.values()].slice(-12)
    map.clear()
    return counts
  }
  window.__passes=()=>recent(passes)
  window.__ticks=()=>recent(ticks)
  const device=new IWER.XRDevice(IWER.metaQuest3)
  device.stereoEnabled=true
  device.installRuntime({forceInstall:true})
  window.__device=device
  // Keep the floor space so tests can send it a reset, as recentring does.
  const space=XRSession.prototype.requestReferenceSpace
  XRSession.prototype.requestReferenceSpace=async function(type){
    const s=await space.call(this,type)
    if(type==='local-floor')window.__floor=s
    return s
  }
}

// A page with an emulated headset, fur pass counting and error collection.
async function headset(browser){
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[],logs=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{
    const t=m.text()
    if(t.startsWith('[xr]'))logs.push(t)
    if(['error','warning'].includes(m.type()))errors.push(t)
  })
  await page.addInitScript({content:iwer+'\n;('+instrument+')()'})
  const delay=n=>page.waitForTimeout(n)
  const xr=page.locator('#xr')
  const perFrame=async expected=>{
    await page.evaluate(()=>__passes())
    await delay(900)
    const counts=await page.evaluate(()=>__passes())
    assert.ok(counts.length>=2,'too few frames '+counts)
    assert.ok(counts.every(n=>n===expected),'fur passes per frame '+counts+' expected '+expected)
  }
  // Window callbacks per frame. Only the app's loop uses them on the desktop.
  const perTick=async expected=>{
    await page.evaluate(()=>__ticks())
    await delay(900)
    const counts=await page.evaluate(()=>__ticks())
    assert.ok(counts.length>=2&&counts.every(n=>n===expected),'callbacks per frame '+counts)
  }
  const glError=()=>page.evaluate(()=>document.getElementById('stage').getContext('webgl2').getError())
  // Lit pixel fraction and horizontal centroid (0..1) in each half of the stage.
  const halves=async name=>{
    const png=await page.screenshot({path:'build/'+name+'.png'})
    return page.evaluate(async data=>{
      const image=new Image()
      image.src='data:image/png;base64,'+data
      await image.decode()
      const c=new OffscreenCanvas(image.width,image.height), g=c.getContext('2d')
      g.drawImage(image,0,0)
      const {width:w,height:h}=c, px=g.getImageData(0,0,w,h).data, half=w/2
      const lit=[0,0], sum=[0,0], rows=[Math.round(h*.16),Math.round(h*.78)]
      for(let y=rows[0];y<rows[1];y++)for(let x=0;x<w;x++){
        const i=4*(y*w+x), k=x<half?0:1
        if(px[i]+px[i+1]+px[i+2]>90){lit[k]++;sum[k]+=x-k*half}
      }
      return {lit:lit.map(n=>n/((rows[1]-rows[0])*half)),cx:sum.map((s,k)=>s/Math.max(1,lit[k])/half)}
    },png.toString('base64'))
  }
  const started=async count=>{
    await page.waitForFunction(()=>document.querySelector('#xr').getAttribute('aria-pressed')==='true')
    assert.equal(logs.filter(l=>l.startsWith('[xr] started')).length,count)
    await delay(700)
    assert.equal(await glError(),0)
  }
  const end=async count=>{
    await page.evaluate(()=>__device.activeSession.end())
    await page.waitForFunction(()=>document.querySelector('#xr').getAttribute('aria-pressed')==='false')
    assert.equal(logs.filter(l=>l==='[xr] ended').length,count)
    // The emulator re-appends the canvas after the session, above the
    // controls. A headset browser leaves the page alone; restore the order.
    await page.evaluate(()=>document.body.prepend(document.getElementById('stage')))
    await delay(500)
    assert.equal(await glError(),0)
  }
  const pose=()=>page.evaluate(()=>{
    const d=__device
    // Kneel and look down at the floor in front, controller held at the chest.
    d.position.set(0,1,0)
    const head=IWER.eulerToQuat({pitch:-40})
    d.quaternion.set(head.x,head.y,head.z,head.w)
    const hand=d.controllers.right, from={x:.12,y:.8,z:-.25}
    hand.position.set(from.x,from.y,from.z)
    const q=IWER.lookRotation(IWER.directionTo(from,{x:0,y:.27,z:-.86}))
    hand.quaternion.set(q.x,q.y,q.z,q.w)
  })
  const press=(id,value)=>page.evaluate(([id,value])=>__device.controllers.right.updateButtonValue(id,value),[id,value])
  return {page,errors,logs,delay,xr,perFrame,perTick,halves,started,end,pose,press}
}

// Page helpers: a wrist rotation from finger and palm directions (wrist -Z
// and -Y), pinning a hand by a joint, and aiming a hand's ray.
function helpers(){
  const unit=v=>{const l=Math.hypot(...v);return v.map(x=>x/l)}
  function quat(f,p){
    f=unit(f)
    const d=p[0]*f[0]+p[1]*f[1]+p[2]*f[2]
    p=unit(p.map((v,i)=>v-f[i]*d))
    const Z=f.map(v=>-v),Y=p.map(v=>-v)
    const X=[Y[1]*Z[2]-Y[2]*Z[1],Y[2]*Z[0]-Y[0]*Z[2],Y[0]*Z[1]-Y[1]*Z[0]]
    const [m00,m10,m20]=X,[m01,m11,m21]=Y,[m02,m12,m22]=Z, tr=m00+m11+m22
    let s
    if(tr>0){s=Math.sqrt(tr+1)*2;return [(m21-m12)/s,(m02-m20)/s,(m10-m01)/s,.25*s]}
    if(m00>m11&&m00>m22){s=Math.sqrt(1+m00-m11-m22)*2;return [.25*s,(m01+m10)/s,(m02+m20)/s,(m21-m12)/s]}
    if(m11>m22){s=Math.sqrt(1+m11-m00-m22)*2;return [(m01+m10)/s,.25*s,(m12+m21)/s,(m02-m20)/s]}
    s=Math.sqrt(1+m22-m00-m11)*2;return [(m02+m20)/s,(m12+m21)/s,.25*s,(m10-m01)/s]
  }
  window.__hands={
    pin(side,anchor,target,fingers,palm,pose='default'){
      const h=__device.hands[side]
      h.poseId=pose
      h.setPin({anchor,target,wristRotation:quat(fingers,palm)})
    },
    ray(side,from,to){
      const h=__device.hands[side]
      h.setPin(null)
      h.poseId='default'
      h.position.set(...from)
      const q=IWER.lookRotation(IWER.directionTo({x:from[0],y:from[1],z:from[2]},{x:to[0],y:to[1],z:to[2]}))
      h.quaternion.set(q.x,q.y,q.z,q.w)
    },
    pinch(side,v){__device.hands[side].updatePinchValue(v)}
  }
}

// Hand moves for a page set up with helpers(): both hands down, the left palm
// raised toward the head, and a fingertip press on a palm menu button.
function hands(page,xr,delay,head){
  const data=key=>xr.getAttribute('data-'+key)
  const pin=(...a)=>page.evaluate(a=>__hands.pin(...a),a)
  const lower=()=>Promise.all([
    pin('left','middle-finger-metacarpal',[-.25,.85,-.15],[0,0,-1],[0,-1,0]),
    pin('right','middle-finger-metacarpal',[.25,.85,-.15],[0,0,-1],[0,-1,0])])
  const palmUp=()=>{
    const p=[-.05,1.02,-.33], toHead=head.map((v,i)=>v-p[i])
    return pin('left','middle-finger-metacarpal',p,[0,1,0],toHead)
  }
  // Fingertip press: hover 4 cm in front of a button, push 4 mm through, back off.
  const press=async label=>{
    const g=JSON.parse(await data('panel'))
    const i=g.labels.indexOf(label)
    assert.ok(i>=0,'no button '+label+' in '+g.labels)
    const [cw,ch,gap]=g.cell, c=i%g.cols, r=Math.floor(i/g.cols)
    const lx=-g.w/2+gap+c*(cw+gap)+cw/2, ly=g.h/2-gap-r*(ch+gap)-ch/2
    const at=s=>g.center.map((v,k)=>v+lx*g.x[k]+ly*g.y[k]+s*g.n[k])
    const fingers=g.n.map(v=>-v), palm=g.y.map(v=>-v)
    await pin('right','index-finger-tip',at(.04),fingers,palm,'point');await delay(180)
    await pin('right','index-finger-tip',at(-.004),fingers,palm,'point');await delay(220)
    await pin('right','index-finger-tip',at(.04),fingers,palm,'point');await delay(180)
  }
  return {pin,lower,palmUp,press}
}

module.exports={headset,hands,helpers}
