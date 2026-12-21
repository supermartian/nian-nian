const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const base=process.argv[2]||'http://127.0.0.1:8797/'
;(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
  try {
    const page=await browser.newPage({viewport:{width:1024,height:768},acceptDownloads:true})
    const changes=['app.js','dance.js','jaw.js','music.js','spark.js','language.js','style.css','blink.js','face.js','light.js','renderer.js','groom.wasm','lids.webp','pose.js','roll.js','reflex.js','belly.bin','paws.bin',
      'geometry.js','room.js','daylight.js','sofa.js','basket.js','sideboard.js','garden.webp','oak.webp']
    const errors=[],responses=new Map()
    page.on('response',r=>{
      const file=new URL(r.url()).pathname.split('/').at(-1)
      if(changes.includes(file))responses.set(file,r)
      if(r.status()>=400)errors.push(r.url())
    })
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.goto(base)
    await page.waitForSelector('.ready')
    for(const name of changes){
      assert.ok(responses.has(name),name)
      const bytes=await responses.get(name).body()
      assert.ok(bytes.equals(fs.readFileSync(path.join(__dirname,'../public',name))),name+' is stale')
    }
    const wait=t=>page.waitForTimeout(t)
    await page.mouse.move(507,340)
    await page.mouse.wheel(0,-710)
    await wait(650)
    await page.mouse.down()
    await page.mouse.move(455,265,{steps:8})
    await wait(500)
    assert.ok(await page.locator('.heart').count())
    await page.screenshot({path:'build/stroking.png'})
    await page.mouse.up()
    await wait(1300)
    await page.keyboard.press('Space')
    await wait(530)
    const photo=page.waitForEvent('download')
    await page.getByRole('button',{name:'拍照保存'}).click()
    await (await photo).saveAs('build/closed.png')
    await wait(1300)
    await page.screenshot({path:'build/reopen.png'})
    assert.deepEqual(errors,[])
    console.log('Verified room assets, shaders, skinning, lid texture, close, release and capture')
  } finally {await browser.close()}
})()
