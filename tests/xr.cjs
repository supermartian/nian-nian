// Mixed reality on an emulated Quest 3. Needs the WebXR emulation runtime:
//   npm install --no-save --package-lock=false playwright iwer
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const site=process.argv[2]||'http://127.0.0.1:8797/'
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

;(async()=>{
fs.mkdirSync('build',{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
try{
  const {page,errors,logs,delay,xr,perFrame,halves,started,end,pose,press}=await headset(browser)
  await page.goto(site+'?lang=zh')
  await page.waitForSelector('.ready')
  await xr.waitFor()
  assert.deepEqual(await page.locator('.actions button').evaluateAll(b=>b.map(x=>x.id)),['xr','retro','language','camera','expand'])
  assert.equal(await xr.getAttribute('aria-label'),'混合现实')
  await perFrame(1)
  const desktop=await halves('xr-desktop')

  await pose()
  await xr.click()
  await started(1)
  await perFrame(2)
  const stereo=await halves('xr-stereo')
  const [left,right]=stereo.lit
  // Passthrough is black here; the cat covers part of each eye and the room is gone.
  assert.ok(left>.01&&right>.01,'cat missing from an eye '+[left,right])
  assert.ok(Math.max(left,right)/Math.min(left,right)<1.5,'eyes differ '+[left,right])
  assert.ok(left<desktop.lit[0]*.8,'room still drawn '+[left,desktop.lit[0]])
  // The left eye sits further left, so a near object lands further right in it.
  const parallax=stereo.cx[0]-stereo.cx[1]
  assert.ok(parallax>.005&&parallax<.08,'eye parallax '+stereo.cx)

  const hearts=await page.locator('.heart').count()
  await press('trigger',1)
  await delay(900)
  assert.ok(await page.locator('.heart').count()>hearts,'ray did not reach the fur')
  await page.waitForFunction(()=>document.getElementById('pet-tip').textContent==='摸摸肚皮和肉垫',null,{timeout:8000})
  await halves('xr-belly')
  await press('trigger',0)

  const before=logs.length
  await page.evaluate(()=>__device.controllers.right.updateAxes('thumbstick',0,-1))
  await delay(300)
  await page.evaluate(()=>__device.controllers.right.updateAxes('thumbstick',0,0))
  assert.ok(logs.slice(before).some(l=>/^\[xr\] strands 2\d{5}$/.test(l)),'thumbstick did not raise the fur '+logs.slice(before))

  await press('a-button',1);await delay(200);await press('a-button',0)
  assert.equal(await page.locator('#dance').getAttribute('aria-pressed'),'true')
  await delay(1600)
  await perFrame(2)
  await halves('xr-dance')
  await press('b-button',1);await delay(200);await press('b-button',0)
  await delay(200)
  assert.equal(await page.locator('#dance').getAttribute('aria-pressed'),'false')
  assert.equal(await page.locator('[data-pose="0"]').getAttribute('aria-pressed'),'true')
  await press('b-button',1);await delay(200);await press('b-button',0)
  await delay(200)
  assert.equal(await page.locator('[data-pose="1"]').getAttribute('aria-pressed'),'true')

  await end(1)
  await perFrame(1)
  const back=await halves('xr-exit')
  assert.ok(back.lit[0]>desktop.lit[0]*.8,'room not restored '+[back.lit[0],desktop.lit[0]])

  for(let i=2;i<=4;i++){
    await xr.click()
    await started(i)
    await perFrame(2)
    await end(i)
    await perFrame(1)
  }

  // Ask for PS1 and enter at once: the eyes still get the full renderer and
  // the desktop keeps the PS1 choice afterwards.
  await page.locator('#stage').focus()
  await page.keyboard.press('p')
  await xr.click()
  await started(5)
  await page.waitForFunction(()=>document.body.classList.contains('retro'))
  await perFrame(2)
  const over=await halves('xr-over-ps1')
  assert.ok(over.lit[0]>.01&&over.lit[1]>.01,'PS1 took over the eyes '+over.lit)
  await end(5)
  assert.ok(await page.evaluate(()=>document.body.classList.contains('retro')))
  assert.deepEqual(errors,[])
  console.log(logs.filter(l=>/ms\/frame/.test(l)).slice(-2).join('\n'))
  await page.close()

  // A shared PS1 link with slow assets: MR stays unavailable until the
  // desktop loop runs, then enters and leaves with a single loop.
  const slow=await headset(browser)
  let release,arrived
  const held=new Promise(r=>release=r), requested=new Promise(r=>arrived=r)
  await slow.page.route('**/retro.bin',async route=>{arrived();await held;await route.continue()})
  await slow.page.goto(site+'?style=ps1&lang=zh')
  // The renderer is up and the PS1 mesh is on its way. Leave time for the
  // headset check to resolve while the mesh is held back.
  await requested
  await slow.delay(800)
  assert.equal(await slow.page.locator('body.ready').count(),0)
  assert.equal(await slow.xr.count(),0,'MR offered before the first frame')
  release()
  await slow.page.waitForSelector('.ready')
  assert.ok(await slow.page.evaluate(()=>document.body.classList.contains('retro')))
  await slow.xr.waitFor()
  await slow.perTick(1)
  await slow.pose()
  await slow.xr.click()
  await slow.started(1)
  await slow.perFrame(2)
  const shared=await slow.halves('xr-ps1-link')
  assert.ok(shared.lit[0]>.01&&shared.lit[1]>.01,'cat missing after PS1 link '+shared.lit)
  await slow.end(1)
  await slow.perTick(1)
  assert.deepEqual(slow.errors,[])

  console.log('Mixed reality button, stereo eyes and parallax, ray petting, belly roll, controller buttons, fur levels, five sessions, PS1 isolation and a slow PS1 link passed')
}finally{await browser.close()}
})()
