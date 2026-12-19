const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const site=process.argv[2]||'http://127.0.0.1:8797/'

async function checkLayout(page,width,height){
  await page.setViewportSize({width,height})
  await page.waitForTimeout(320)
  const issues=await page.evaluate(()=>{
    const controls=[...document.querySelectorAll('h1,button,.tips')].filter(el=>el.offsetWidth)
    const issues=[]
    for(const [i,el] of controls.entries()){
      const a=el.getBoundingClientRect()
      if(a.left<0||a.top<0||a.right>innerWidth||a.bottom>innerHeight)issues.push('clipped '+el.outerHTML.slice(0,60))
      for(const other of controls.slice(0,i)){
        const b=other.getBoundingClientRect()
        if(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)issues.push('overlap '+el.id+' '+other.id)
      }
    }
    return issues
  })
  await page.screenshot({path:'build/english-'+width+'.png'})
  assert.deepEqual(issues,[],width+'px '+issues.join(', '))
}

;(async()=>{
  fs.mkdirSync('build',{recursive:true})
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
  try{
    const page=await browser.newPage({viewport:{width:1024,height:768},acceptDownloads:true})
    const errors=[]
    let models=0
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(['error','warning'].includes(m.type()))errors.push(m.text())})
    page.on('response',r=>{
      if(r.url().endsWith('/calico.skin'))models++
      if(r.status()>=400)errors.push(r.url())
    })
    const language=page.locator('#language')
    const byName=name=>page.getByRole('button',{name,exact:true})
    const verify=async en=>{
      assert.equal(await page.locator('html').getAttribute('lang'),en?'en':'zh-CN')
      assert.equal(await page.locator('h1').innerText(),en?'Niannian':'黏黏')
      assert.equal(await page.title(),en?'Niannian · Pet the Calico Cat':'黏黏 · 摸摸三花猫')
      assert.deepEqual(await page.locator('nav button').allInnerTexts(),en?['Sit','Loaf','Stand','Walk','Dance']:['坐下','揣手','站立','走路','跳舞'])
      assert.equal(await language.innerText(),en?'中文':'EN')
      assert.equal(await page.locator('#camera').getAttribute('title'),en?'Save photo':'拍照保存')
      assert.ok((await page.locator('#stage').getAttribute('aria-label')).includes(en?'paw pad':'肉垫'))
      assert.ok(await page.getByRole('group',{name:en?'View controls':'视角'}).count())
    }
    await page.goto(site+'?source=check#cat')
    await page.waitForSelector('.ready')
    await verify(false)
    await byName('揣手').click()
    await byName('放大').click()
    await language.focus()
    await page.keyboard.press('Enter')
    await verify(true)
    assert.match(page.url(),/source=check&lang=en#cat$/)
    assert.equal(await byName('Loaf').getAttribute('aria-pressed'),'true')
    await byName('Reset view').click()
    await byName('Sit').click()
    const photo=page.waitForEvent('download')
    await byName('Save photo').click()
    assert.match((await photo).suggestedFilename(),/^Niannian-\d+\.png$/)
    assert.equal(await page.locator('#status').innerText(),'Photo ready')
    await language.click()
    assert.equal(await page.locator('#status').innerText(),'照片已生成')
    await byName('全屏').click()
    await byName('退出全屏').waitFor()
    await language.click()
    await byName('Exit fullscreen').click()
    await byName('Enter fullscreen').waitFor()
    await page.locator('#stage').focus()
    await page.keyboard.down('Space')
    await page.getByText('Rub her belly or tap a paw').waitFor({timeout:10000})
    await language.click()
    assert.equal(await page.locator('#pet-tip').innerText(),'摸摸肚皮和肉垫')
    await page.keyboard.up('Space')
    await language.click()
    await byName('Stand').click()
    await page.getByText('Pet her to see her roll over').waitFor({timeout:5000})
    assert.equal(models,1,'Language change reloaded the model')
    for(const [w,h] of [[320,568],[360,740],[768,1024],[844,390],[1024,720],[1440,900]])await checkLayout(page,w,h)
    await page.goto(site)
    await page.waitForSelector('.ready')
    await verify(true)
    await page.goto(site+'?lang=zh')
    await page.waitForSelector('.ready')
    await verify(false)
    assert.deepEqual(errors,[])
    await page.close()
    const phone=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
    phone.on('pageerror',e=>errors.push(e.message))
    await phone.goto(site+'?lang=en')
    await phone.waitForSelector('.ready')
    await phone.getByRole('button',{name:'Walk'}).tap()
    await phone.locator('#language').tap()
    assert.equal(await phone.getByRole('button',{name:'走路'}).getAttribute('aria-pressed'),'true')
    await phone.reload()
    await phone.waitForSelector('.ready')
    assert.equal(await phone.locator('h1').innerText(),'黏黏')
    assert.deepEqual(errors,[])
    console.log('Chinese and English, links, persistence, six layouts, keyboard, touch, poses, belly rub, fullscreen and camera passed')
  }finally{await browser.close()}
})()
