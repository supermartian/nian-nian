// Mixed reality on an emulated Quest 3 with controllers. Needs the WebXR
// emulation runtime:
//   npm install --no-save --package-lock=false playwright iwer
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {headset}=require('./xr-headset.cjs')
const site=process.argv[2]||'http://127.0.0.1:8797/'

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

  // Recentring and pressing the grip on the same frame neither walks her
  // nor leaves her stuck walking; after that the grip calls her over.
  await page.evaluate(()=>{__floor.dispatchEvent(new Event('reset'));__device.controllers.right.updateButtonValue('squeeze',1)})
  await delay(300);await press('squeeze',0);await delay(1200)
  assert.equal(await page.locator('[data-pose="1"]').getAttribute('aria-pressed'),'true','pose after reset and grip')
  assert.equal(await xr.getAttribute('data-nav'),'idle')
  await press('squeeze',1);await delay(200);await press('squeeze',0)
  await page.waitForFunction(()=>document.querySelector('#xr').dataset.nav==='move')
  await page.waitForFunction(()=>document.querySelector('#xr').dataset.nav==='idle',null,{timeout:20000})
  assert.equal(await page.locator('[data-pose="1"]').getAttribute('aria-pressed'),'true','pose after coming over')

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
