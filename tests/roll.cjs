const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const site=process.argv[2]||'http://127.0.0.1:8797/'
;(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
  try{
    for(const mobile of [false,true]){
      const page=await browser.newPage({
        viewport:mobile?{width:390,height:844}:{width:1280,height:800},
        isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1
      })
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
      const wait=ms=>page.waitForTimeout(ms)
      const up=page.getByText('摸摸肚皮和肉垫',{exact:true})
      const normal=page.getByText('摸一会儿，等她翻身',{exact:true})
      const shot=name=>page.screenshot({path:'build/'+name+'.png'})
      const mouse=page.mouse
      await page.goto(site)
      await page.waitForSelector('.ready')
      await normal.waitFor()
      if(mobile){
        const client=await page.context().newCDPSession(page)
        const touch=(type,points)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:points})
        await touch('touchStart',[{x:202,y:394,id:0}])
        await touch('touchMove',[{x:190,y:410,id:0}])
        await up.waitFor({timeout:10000})
        await wait(880)
        await shot('belly-mobile')
        await touch('touchEnd',[])
        await page.locator('[data-pose="3"]').tap()
        await normal.waitFor({timeout:4000})
        await wait(1850)
        assert.equal(await page.locator('[data-pose="3"]').getAttribute('aria-pressed'),'true')
        await shot('rise-mobile')
      }else{
        await mouse.move(731,212)
        await mouse.down()
        await mouse.move(665,309,{steps:10})
        await wait(1100)
        assert.equal(await up.count(),0)
        await up.waitFor({timeout:10000})
        await wait(850)
        await shot('belly')
        await mouse.wheel(0,-880)
        await wait(750)
        await shot('paw-detail')
        await page.keyboard.press('r')
        await mouse.up()
        await wait(1500)
        assert.ok(await up.isVisible())
        await shot('belly-rest')
        await normal.waitFor({timeout:8000})
        await wait(1850)
        await shot('rise')
        await page.keyboard.down('Space')
        await up.waitFor({timeout:10000})
        await page.keyboard.up('Space')
        await page.keyboard.press('1')
        await normal.waitFor({timeout:4000})
      }
      assert.deepEqual(errors,[])
      console.log(mobile?'Touch and pose change passed':'Mouse, automatic return, keyboard and early wake passed')
      await page.close()
    }
  } finally {await browser.close()}
})()
