// Compare the two renderers on one WebGL context, then exercise the public UI.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const base=process.argv[2]||'http://127.0.0.1:8797/'

async function pixels(page){
  await page.route('**/raster-check.html',route=>route.fulfill({contentType:'text/html',
    body:'<link rel="icon" href="data:,"><canvas width="640" height="480"></canvas>'}))
  await page.goto(base+'raster-check.html')
  const stats=await page.evaluate(async()=>{
    const {createRenderer}=await import('./renderer.js'),{BellyRoll}=await import('./roll.js')
    const canvas=document.querySelector('canvas'),renderer=await createRenderer(canvas)
    const gl=canvas.getContext('webgl2')
    const s={roll:new BellyRoll(),yaw:.695,tilt:.135,zoom:1,weights:[1,0,0,0],t:7.8,blink:0,
      pet:0,lookX:0,lookY:0,strands:240000,fit:.66,shift:.12,reframe:true,dt:1/60}
    function frame(n=1){
      while(n--)renderer.draw(s)
      const {width:w,height:h}=canvas,bytes=new Uint8Array(w*h*4)
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
      return new Uint32Array(bytes.buffer)
    }
    const diff=(a,b)=>a.reduce((n,c,i)=>n+Number(c!==b[i]),0)
    const normal=frame()
    await renderer.prepareRetro()
    s.retro=true
    const ps1=frame()
    const levels=new Set(Array.from({length:32},(_,i)=>Math.round(i*255/31)))
    let offGrid=0,offPalette=0
    for(let i=0;i<ps1.length;i++){
      const c=ps1[i]
      if(c!==ps1[i-(i&1)-(Math.floor(i/640)&1)*640])offGrid++
      for(const shift of [0,8,16])if(!levels.has(c>>shift&255))offPalette++
    }
    const still=diff(ps1,frame())
    s.yaw+=.01
    const turn=diff(ps1,frame())
    s.yaw=.695
    s.retro=false
    const restore=diff(normal,frame())
    // The low mesh must follow the same paw and toe deformation as the coat.
    canvas.width=960
    canvas.height=600
    Object.assign(s,{retro:true,weights:[0,1,0,0],zoom:3.35})
    s.roll.age=1.8
    const rest=frame()
    s.reframe=false
    if(!renderer.pick(400/960,210/600,true))throw Error('Missed paw')
    renderer.release()
    const tap=diff(rest,frame(12)),recovery=diff(rest,frame(55))
    return {offGrid,offPalette,colors:new Set(ps1).size,still,turn,restore,tap,recovery,error:gl.getError()}
  })
  console.log(stats)
  for(const field of ['error','offGrid','offPalette','still','restore','recovery'])assert.equal(stats[field],0,field)
  assert.ok(stats.colors>128&&stats.turn>1000&&stats.tap>5000)
}

async function controls(page){
  const loaded=[]
  page.on('request',r=>{if(r.url().includes('/retro.'))loaded.push(new URL(r.url()).pathname)})
  await page.goto(base+'?lang=zh#cat')
  await page.waitForSelector('body.ready')
  assert.deepEqual(loaded,[])
  const retro=page.locator('#retro')
  // Cancel a pending load, then enable it again on the same page.
  await retro.evaluate(b=>{b.click();b.click()})
  assert.equal(await retro.getAttribute('aria-pressed'),'false')
  await retro.click()
  await page.waitForSelector('body.retro')
  assert.deepEqual(loaded.sort(),['/retro.bin','/retro.js','/retro.webp'])
  assert.equal(await retro.getAttribute('aria-pressed'),'true')
  await page.mouse.move(731,212)
  await page.mouse.down()
  await page.mouse.move(665,309,{steps:10})
  await page.waitForSelector('#pet-tip[data-text="belly"]',{timeout:10000})
  await page.keyboard.press('p')
  await page.waitForSelector('body:not(.retro)')
  await page.mouse.up()
  assert.equal(await page.locator('#pet-tip').getAttribute('data-text'),'belly')
  await page.locator('#language').click()
  await page.keyboard.press('4')
  await page.keyboard.press('p')
  await page.waitForSelector('body.retro')
  const url=new URL(page.url())
  assert.equal(url.searchParams.get('style'),'ps1')
  assert.equal(url.searchParams.get('lang'),'en')
  assert.equal(url.hash,'#cat')
  assert.equal(await page.locator('[data-pose="2"]').getAttribute('aria-pressed'),'true')
  const download=page.waitForEvent('download')
  await page.locator('#camera').click()
  await (await download).saveAs('build/ps1-photo.png')
  assert.equal(loaded.length,3)
  console.log('Lazy assets, cancellation, petting, pose, keyboard, language and photo passed')
}

async function mobile(page){
  await page.goto(base+'?style=ps1&lang=en')
  await page.waitForSelector('body.ready.retro')
  const retro=page.getByRole('button',{name:'PS1 graphics (P)'})
  assert.equal(await retro.getAttribute('aria-pressed'),'true')
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('#stage')).opacity==='1')
  await page.screenshot({path:'build/ps1-mobile.png'})
  await retro.tap()
  assert.equal(new URL(page.url()).search,'?lang=en')
  await page.locator('#language').tap()
  await page.locator('#retro').tap()
  await page.waitForSelector('body.retro')
  assert.equal(new URL(page.url()).searchParams.get('lang'),'zh')
  console.log('Mobile link and touch controls passed')
}

;(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
  try{
    for(const test of [pixels,controls,mobile]){
      const page=await browser.newPage(test===mobile?
        {viewport:{width:360,height:780},isMobile:true,hasTouch:true,deviceScaleFactor:2}:
        {viewport:{width:1280,height:800}})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
      page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
      await test(page)
      assert.deepEqual(errors,[])
      await page.close()
    }
  }finally{await browser.close()}
})()
