const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const site=process.argv[2]||'http://127.0.0.1:8797/'
;(async()=>{
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:1280,height:800},acceptDownloads:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errors.push(m.text())})
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
  const delay=n=>page.waitForTimeout(n)
  const snap=async name=>{
    await delay(280)
    await page.screenshot({path:'build/'+name+'.png'})
    console.log(name,errors)
  }
  const click=label=>page.getByRole('button',{name:label,exact:true}).click()
  await page.goto(site)
  await page.waitForSelector('.ready')
  assert.deepEqual(await page.locator('.actions button').evaluateAll(buttons=>buttons.map(b=>b.id)),['retro','language','camera','expand'])
  await snap('sit')
  const fps=await page.evaluate(()=>new Promise(resolve=>{
    let start=performance.now(),frames=0
    function run(t){
      if(t-start<1600){frames++;requestAnimationFrame(run)}
      else resolve((frames*1000/(t-start)).toFixed(1))
    }
    requestAnimationFrame(run)
  }))
  console.log('RAF Hz',fps)
  await page.mouse.move(731,212)
  await page.mouse.down()
  await page.mouse.move(665,309,{steps:10})
  assert.ok(await page.locator('.heart').count()>0)
  await snap('pet')
  await page.mouse.up()
  await click('揣手')
  await delay(1250)
  await snap('loaf')
  await page.mouse.move(154,80)
  await page.mouse.down()
  await page.mouse.move(461,288,{steps:13})
  await page.mouse.up()
  await delay(430)
  await snap('back')
  const download=page.waitForEvent('download')
  await click('拍照保存')
  await (await download).saveAs('build/capture.png')
  await click('重置视角')
  await click('站立')
  await delay(1100)
  await snap('stand')
  await click('走路')
  await delay(1100)
  await snap('walk')
  await click('坐下')
  await delay(1000)
  await click('放大')
  await page.mouse.wheel(0,-580)
  await delay(550)
  await snap('face')
  await click('重置视角')
  await click('全屏')
  await delay(260)
  await click('退出全屏')
  for (const [width,height] of [[320,568],[768,1024],[844,390],[1024,720]]){
    await page.setViewportSize({width,height})
    await delay(500)
    await snap('screen'+width)
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
})()
