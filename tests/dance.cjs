// Reuse one WebGL context for each pair of frames. The only difference
// between a marked and unmarked take should be the additive paw flash.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const base=process.argv[2]||'http://127.0.0.1:8797/'

async function raster(page){
  await page.route('**/choreography.html',route=>route.fulfill({contentType:'text/html',
    body:'<link rel="icon" href="data:,"><canvas width="828" height="540"></canvas>'}))
  await page.goto(base+'choreography.html')
  const result=await page.evaluate(async()=>{
    const {danceAt,danceView,duration,flashes}=await import('./dance.js')
    const {createRenderer}=await import('./renderer.js')
    const {BellyRoll}=await import('./roll.js')
    const canvas=document.querySelector('canvas'),renderer=await createRenderer(canvas)
    const gl=canvas.getContext('webgl2')
    const frame=(dance,retro)=>{
      renderer.draw({...danceView,t:0,pet:0,blink:0,roll:new BellyRoll(),weights:[1,0,0,0],
        strands:140000,dt:1/60,lookX:0,lookY:0,fit:.8,shift:.112,reframe:true,dance,retro})
      const bytes=new Uint8Array(828*540*4)
      gl.readPixels(0,0,828,540,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
      return bytes
    }
    await renderer.prepareRetro()
    let checks=0,maxError=0
    const mouths=[]
    for(const retro of [false,true]){
      for(const [start,x,y] of flashes){
        const pose=danceAt((start+(start?2:0))/30)
        const marked=frame(pose,retro),plain=frame({...pose,flash:null},retro)
        let sum=0,sx=0,sy=0
        for(let i=0;i<plain.length;i+=4){
          const gain=marked[i+2]-plain[i+2]
          if(gain<18)continue
          sum+=gain
          sx+=gain*(i/4%828+.5)
          sy+=gain*(539.5-Math.floor(i/(828*4)))
        }
        if(!sum)throw Error('Missing spark on frame '+start)
        maxError=Math.max(maxError,Math.hypot(sx/sum/2-x,sy/sum/2-y))
        checks++
      }
      const first=frame(danceAt(0),retro),repeat=frame(danceAt(duration),retro)
      if(!first.every((v,i)=>v===repeat[i]))throw Error('Dance did not loop')
      // Compare the same pose with the jaw enabled and disabled. Only the
      // small opening under the nose should expose lining and tongue.
      const pose=danceAt(116/30)
      const open=frame(pose,retro),closed=frame({...pose,jaw:0},retro)
      const flat=frame({...pose,tongue:0},retro)
      let cavity=0,tongue=0,curl=0
      for(let y=230;y<265;y++)for(let x=381;x<438;x++){
        const i=4*((539-y)*828+x)
        if(Math.abs(open[i]-flat[i])>12)curl++
        if(closed[i+1]-open[i+1]<25)continue
        if(open[i]<70&&open[i+1]<44)cavity++
        if(open[i]>=70&&open[i]<165&&open[i]-open[i+1]>28&&open[i+1]<86)tongue++
      }
      mouths.push({retro,cavity,tongue,curl})
      const back=frame(danceAt(141/30),retro)
      if(back.filter((v,i)=>Math.abs(v-first[i])>20).length<30000)throw Error('Missing turn')
    }
    return {checks,maxError,mouths,gl:gl.getError()}
  })
  console.log(result)
  assert.equal(result.checks,20)
  for(const {cavity,tongue,curl} of result.mouths){
    assert.ok(cavity>12&&cavity<260)
    assert.ok(tongue>2&&tongue<115)
    assert.ok(curl>0&&curl<115)
  }
  assert.ok(result.maxError<5)
  assert.equal(result.gl,0)
}

async function controls(page){
  let musicRequests=0
  page.on('request',r=>{if(r.url().endsWith('dance.m4a'))musicRequests++})
  // Record Web Audio scheduling without sending sound to the test machine.
  await page.addInitScript(()=>{
    const gl=WebGL2RenderingContext.prototype,locationOf=gl.getUniformLocation
    const names=new WeakMap()
    window.shot={}
    window.tilts=[]
    gl.getUniformLocation=function(program,name){
      const loc=locationOf.call(this,program,name)
      if(loc)names.set(loc,name)
      return loc
    }
    for(const method of ['uniform3fv','uniform4fv']){
      const upload=gl[method]
      gl[method]=function(loc,value,...args){
        const name=names.get(loc)
        if(['eye','front','lens'].includes(name))window.shot[name]=Array.from(value)
        if(name==='front'&&window.tilts.at(-1)!==value[1])window.tilts.push(value[1])
        return upload.call(this,loc,value,...args)
      }
    }
    window.fades=[]
    const ramp=AudioParam.prototype.linearRampToValueAtTime
    const set=AudioParam.prototype.setValueAtTime
    AudioParam.prototype.setValueAtTime=function(value,at){
      this.begin=at
      return set.call(this,value,at)
    }
    AudioParam.prototype.linearRampToValueAtTime=function(value,at){
      window.fades.push([value,Math.round((at-this.begin)*1000)])
      return ramp.call(this,value,at)
    }
    const start=AudioBufferSourceNode.prototype.start
    window.clips=[]
    AudioBufferSourceNode.prototype.start=function(...args){
      this.disconnect()
      const samples=this.buffer.getChannelData(0)
      const peak=samples.reduce((a,x)=>Math.max(a,Math.abs(x)),0)
      window.clips.push({duration:this.buffer.duration,offset:args[1],loop:this.loop,period:this.loopEnd,peak})
      return start.apply(this,args)
    }
  })
  await page.goto(base+'?lang=zh#cat')
  await page.waitForSelector('.ready')
  await page.keyboard.press('2')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('=')
  await page.waitForTimeout(700)
  const shot=()=>page.evaluate(()=>window.shot)
  const before=await shot()
  await page.keyboard.press('5')
  await page.waitForFunction(()=>window.clips.length===1)
  const locked=await shot()
  assert.ok(locked.front[1]>.91)
  assert.ok(await page.evaluate(()=>window.tilts.filter(y=>y>.16&&y<.90).length)>=4)
  assert.equal(await page.locator('#plus:visible,#minus:visible,#reset:visible,[data-text=rotate]:visible').count(),0)
  await page.mouse.move(22,247)
  await page.mouse.down()
  await page.mouse.move(250,316,{steps:3})
  await page.mouse.up()
  await page.mouse.wheel(0,-350)
  const client=await page.context().newCDPSession(page)
  const pinch=(type,xs)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:xs.map((x,id)=>({x,y:308,id}))})
  await pinch('touchStart',[35,350])
  await pinch('touchMove',[120,270])
  await pinch('touchEnd',[])
  for(const key of ['r','ArrowRight','ArrowDown','-'])await page.keyboard.press(key)
  await page.waitForTimeout(240)
  assert.deepEqual(await shot(),locked)
  const track=await page.evaluate(()=>window.clips[0])
  assert.ok(track.loop&&Math.abs(track.period-212/30)<1e-6&&Math.abs(track.duration-track.period)<.04)
  assert.ok(track.peak>.5&&track.peak<.93)
  const pressed=selector=>page.locator(selector).getAttribute('aria-pressed')
  assert.equal(await pressed('#music'),'true')
  await page.locator('#language').click()
  await page.locator('#retro').click()
  await page.waitForSelector('body.retro')
  assert.equal(await pressed('#dance'),'true')
  assert.equal(await page.locator('#dance').innerText(),'Dance')
  assert.match(await page.locator('#stage').getAttribute('aria-label'),/locked/)
  assert.equal(await page.evaluate(()=>window.clips.length),1)
  await page.locator('#music').click()
  assert.equal(await pressed('#music'),'false')
  await page.locator('#music').click()
  await page.waitForFunction(()=>window.clips.length===2)
  assert.equal(musicRequests,1)
  await page.locator('#dance').click()
  assert.equal(await pressed('[data-pose="1"]'),'true')
  assert.equal(await page.locator('#music').isVisible(),false)
  assert.equal(new URL(page.url()).searchParams.has('dance'),false)
  assert.deepEqual(await page.evaluate(()=>window.fades),[[1,240],[0,320],[1,240],[0,320]])
  await page.waitForSelector('#reset:visible')
  const after=await shot()
  for(const key of ['front','lens'])for(let i=0;i<before[key].length;i++)
    assert.ok(Math.abs(before[key][i]-after[key][i])<.001)
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(z=>window.shot.front[2]>z+.03,after.front[2])
  // Reverse the entrance before audio starts. No delayed clip should escape.
  await page.keyboard.press('5')
  await page.waitForFunction(()=>window.shot.front[1]>.36)
  await page.keyboard.press('4')
  await page.waitForSelector('#plus:visible')
  assert.equal(await pressed('[data-pose="2"]'),'true')
  assert.equal(await page.evaluate(()=>window.clips.length),2)
  await page.locator('#stage').focus()
  await page.keyboard.down('Space')
  await page.waitForSelector('[data-text=belly]')
  await page.keyboard.up('Space')
  await page.keyboard.press('5')
  await page.waitForFunction(()=>window.clips.length===3)
  assert.deepEqual(await shot(),locked)
  await page.keyboard.press('3')
  await page.waitForSelector('#reset:visible')
  assert.equal(await pressed('[data-pose="3"]'),'true')
  await page.goto(base+'?dance=1&style=ps1&lang=en')
  await page.waitForSelector('body.ready.retro')
  assert.equal(await pressed('#dance'),'true')
  assert.equal(await pressed('#music'),'false')
  assert.equal(musicRequests,1)
  await page.getByRole('button',{name:'Music'}).tap()
  await page.waitForFunction(()=>window.clips.length===1)
  await page.getByRole('button',{name:'Sit',exact:true}).tap()
  assert.equal(await pressed('#dance'),'false')
  console.log('Camera lock, restore, reversal, fades, mute, PS1, language, shared link and touch passed')
}

;(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
  try{
    for(const test of [raster,controls]){
      const page=await browser.newPage({hasTouch:true,viewport:{width:390,height:844},isMobile:true})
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
