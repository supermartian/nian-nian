// Mixed reality with tracked hands on an emulated Quest 3: the palm menu,
// fingertip presses, touching the coat, and walking her across the floor.
//   npm install --no-save --package-lock=false playwright iwer
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {headset,hands,helpers}=require('./xr-headset.cjs')
const site=process.argv[2]||'http://127.0.0.1:8797/'
const HEAD=[0,1.3,0]

;(async()=>{
fs.mkdirSync('build',{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
try{
  const {page,errors,logs,delay,xr,started,end}=await headset(browser)
  const data=key=>xr.getAttribute('data-'+key)
  const waitData=(key,value,timeout=8000)=>page.waitForFunction(([k,v])=>document.querySelector('#xr')?.dataset[k]===v,[key,value],{timeout})
  const {pin,lower,palmUp,press}=hands(page,xr,delay,HEAD)
  const pressed=sel=>page.locator(sel).getAttribute('aria-pressed')
  const cat=async()=>(await data('cat')).split(',').map(Number)

  await page.addInitScript(helpers)
  await page.goto(site+'?lang=zh')
  await page.waitForSelector('.ready')
  // A page entry for the menu, like the other cat's link on the cats site.
  await page.evaluate(()=>{
    const b=document.createElement('button')
    b.hidden=true;b.dataset.xrMenu='测试项'
    b.onclick=()=>{window.__extra=(window.__extra||0)+1}
    document.body.append(b)
  })
  await page.evaluate(([x,y,z])=>{
    const d=__device
    d.primaryInputMode='hand'
    d.position.set(x,y,z)
    const q=IWER.eulerToQuat({pitch:-25})
    d.quaternion.set(q.x,q.y,q.z,q.w)
  },HEAD)
  await lower()
  await xr.click()
  await started(1)
  assert.equal(await data('menu'),'closed')

  // Palm toward the face opens the menu above it.
  await palmUp()
  await waitData('menu','open')
  const g=JSON.parse(await data('panel'))
  assert.deepEqual(g.labels,['坐下','揣手','站立','走路','跳舞','过来','毛量 12万','测试项'])
  await page.screenshot({path:'build/xr-menu.png'})

  await press('跳舞')
  assert.equal(await pressed('#dance'),'true')
  await press('站立')
  assert.equal(await pressed('#dance'),'false')
  assert.equal(await pressed('[data-pose="3"]'),'true')
  const before=logs.length
  await press('毛量 12万')
  assert.ok(logs.slice(before).includes('[xr] strands 240000'),'fur level '+logs.slice(before))
  await press('测试项')
  assert.equal(await page.evaluate(()=>window.__extra),1)

  // One gesture acts once: pinching while the fingertip presses Dance.
  await page.evaluate(()=>__hands.pinch('right',1))
  await press('跳舞')
  await page.evaluate(()=>__hands.pinch('right',0))
  await delay(200)
  assert.equal(await pressed('#dance'),'true','Dance toggled more than once')
  await press('站立')
  assert.equal(await pressed('[data-pose="3"]'),'true')

  // A ray press on a button acts on release, but not after the menu has
  // closed and opened again in between.
  const centre=async label=>{
    const g=JSON.parse(await data('panel')), i=g.labels.indexOf(label)
    const [cw,ch,gap]=g.cell, c=i%g.cols, r=Math.floor(i/g.cols)
    const lx=-g.w/2+gap+c*(cw+gap)+cw/2, ly=g.h/2-gap-r*(ch+gap)-ch/2
    return g.center.map((v,k)=>v+lx*g.x[k]+ly*g.y[k])
  }
  const aimAt=async to=>{await page.evaluate(([f,t])=>__hands.ray('right',f,t),[[.3,1.0,-.05],to]);await delay(150)}
  await aimAt(await centre('测试项'))
  await page.evaluate(()=>__hands.pinch('right',1));await delay(150)
  await page.evaluate(()=>__hands.pinch('right',0));await delay(150)
  assert.equal(await page.evaluate(()=>window.__extra),2,'ray press on a button')
  await aimAt(await centre('测试项'))
  await page.evaluate(()=>__hands.pinch('right',1));await delay(150)
  await lower();await waitData('menu','closed')
  await palmUp();await waitData('menu','open')
  await aimAt(await centre('测试项'))
  await page.evaluate(()=>__hands.pinch('right',0));await delay(200)
  assert.equal(await page.evaluate(()=>window.__extra),2,'stale press went through')
  // Releasing on the same frame the ray moves to another button, or the menu
  // closes, presses nothing.
  await aimAt(await centre('测试项'))
  await page.evaluate(()=>__hands.pinch('right',1));await delay(150)
  const dance=await centre('跳舞')
  await page.evaluate(([f,t])=>{__hands.ray('right',f,t);__hands.pinch('right',0)},[[.3,1.0,-.05],dance])
  await delay(200)
  assert.equal(await page.evaluate(()=>window.__extra),2,'released onto another button')
  assert.equal(await pressed('[data-pose="3"]'),'true','Dance pressed on release')
  await aimAt(await centre('测试项'))
  await page.evaluate(()=>__hands.pinch('right',1));await delay(150)
  await page.evaluate(()=>{
    __hands.pin('left','middle-finger-metacarpal',[-.25,.85,-.15],[0,0,-1],[0,-1,0])
    __hands.pinch('right',0)
  })
  await delay(200)
  assert.equal(await page.evaluate(()=>window.__extra),2,'released as the menu closed')
  await palmUp();await waitData('menu','open')
  // A ray press that the fingertip then also presses acts once.
  await aimAt(await centre('测试项'))
  await page.evaluate(()=>__hands.pinch('right',1));await delay(150)
  await press('测试项')
  await aimAt(await centre('测试项'))
  await page.evaluate(()=>__hands.pinch('right',0));await delay(200)
  assert.equal(await page.evaluate(()=>window.__extra),3,'ray and fingertip both pressed')

  // Recentring moves every coordinate at once. A fingertip resting just
  // behind a button must not turn that into a press.
  {
    const g=JSON.parse(await data('panel')), i=g.labels.indexOf('测试项')
    const [cw,ch,gap]=g.cell, c=i%g.cols, r=Math.floor(i/g.cols)
    const lx=-g.w/2+gap+c*(cw+gap)+cw/2, ly=g.h/2-gap-r*(ch+gap)-ch/2
    const behind=g.center.map((v,k)=>v+lx*g.x[k]+ly*g.y[k]-.004*g.n[k])
    const fingers=g.n.map(v=>-v), palm=g.y.map(v=>-v)
    await pin('right','index-finger-tip',behind,fingers,palm,'point');await delay(250)
    const extra=await page.evaluate(()=>window.__extra)
    await page.evaluate(([b,f,p,head])=>{
      const dz=.06, pc=[-.05,1.02,-.33]
      __floor.dispatchEvent(new Event('reset'))
      __device.position.set(head[0],head[1],head[2]+dz)
      __hands.pin('left','middle-finger-metacarpal',[pc[0],pc[1],pc[2]+dz],[0,1,0],head.map((v,i)=>v-pc[i]))
      __hands.pin('right','index-finger-tip',[b[0],b[1],b[2]+dz],f,p,'point')
    },[behind,fingers,palm,HEAD])
    await delay(500)
    assert.equal(await page.evaluate(()=>window.__extra),extra,'recentring pressed a button')
    await waitData('menu','open')
    await page.evaluate(h=>__device.position.set(...h),HEAD)
  }

  // Palm down closes it.
  await lower()
  await waitData('menu','closed')

  // Lower a fingertip onto her head until it meets the coat, then keep it
  // there until she rolls over.
  const [cx,cz,yaw]=await cat()
  const above=(px,py,pz)=>[Math.cos(yaw)*px+Math.sin(yaw)*pz+cx,py,-Math.sin(yaw)*px+Math.cos(yaw)*pz+cz]
  const hearts=await page.locator('.heart').count()
  let y=.62
  for(;y>.12&&await data('touch')!=='hand';y-=.01){
    await pin('right','index-finger-tip',above(.06,y,0),[0,-1,0],[1,0,0],'point')
    await delay(60)
  }
  assert.equal(await data('touch'),'hand','fingertip never reached the coat, last y '+y.toFixed(2))
  // Rest the finger a centimetre into the fur.
  await pin('right','index-finger-tip',above(.06,y-.01,0),[0,-1,0],[1,0,0],'point')
  await page.screenshot({path:'build/xr-hand-touch.png'})
  await delay(700)
  assert.ok(await page.locator('.heart').count()>hearts,'touching did not pet')
  await page.waitForFunction(()=>document.getElementById('pet-tip').textContent==='摸摸肚皮和肉垫',null,{timeout:8000})
  await lower()
  await delay(300)
  assert.equal(await data('touch'),'none')

  // A floor press is dropped when the hand goes to her in between.
  {
    const [kx,kz,kyaw]=await cat()
    await page.evaluate(([f,t])=>__hands.ray('right',f,t),[[.25,1.05,-.15],[-.6,0,-.6]])
    await delay(200)
    await page.evaluate(()=>__hands.pinch('right',1));await delay(150)
    await pin('right','index-finger-tip',[kx,.5,kz],[0,-1,0],[1,0,0],'point');await delay(200)
    await page.evaluate(([f,t])=>__hands.ray('right',f,t),[[.25,1.05,-.15],[-.6,0,-.6]]);await delay(150)
    await page.evaluate(()=>__hands.pinch('right',0));await delay(200)
    assert.equal(await data('nav'),'idle','walked after the press was broken')
  }

  // Point at the floor and pinch while she is still on her back: she gets up
  // before taking a step, walks there and stands again.
  const target=[.7,0,-.5]
  await page.evaluate(([f,t])=>__hands.ray('right',f,t),[[.25,1.05,-.15],target])
  await pin('left','middle-finger-metacarpal',[-.25,.85,-.15],[0,0,-1],[0,-1,0])
  await delay(200)
  await page.evaluate(()=>__hands.pinch('right',1));await delay(200)
  await page.evaluate(()=>__hands.pinch('right',0))
  await waitData('nav','move')
  const start=await cat()
  await delay(350)
  const early=await cat()
  assert.ok(Math.hypot(early[0]-start[0],early[1]-start[1])<.002,'slid while getting up '+[start,early])
  await waitData('nav','idle',20000)
  const [ax,az]=await cat()
  assert.ok(Math.hypot(ax-target[0],az-target[2])<.06,'stopped at '+[ax,az])
  assert.equal(await pressed('[data-pose="3"]'),'true')
  await page.screenshot({path:'build/xr-walked.png'})

  // "Come here" from the menu stops her about half a metre away.
  await palmUp()
  await waitData('menu','open')
  await press('过来')
  await waitData('nav','move')
  await lower()
  await waitData('nav','idle',20000)
  const [bx,bz]=await cat()
  const near=Math.hypot(bx-HEAD[0],bz-HEAD[2])
  assert.ok(Math.abs(near-.55)<.07,'came to '+near.toFixed(3))

  // Leaving mid-trip gives her standing pose back on the desktop.
  await page.evaluate(([f,t])=>__hands.ray('right',f,t),[[.25,1.05,-.15],[-.8,0,-1.4]])
  await delay(200)
  await page.evaluate(()=>__hands.pinch('right',1));await delay(150)
  await page.evaluate(()=>__hands.pinch('right',0))
  await waitData('nav','move')
  assert.equal(await pressed('[data-pose="2"]'),'true')
  await delay(600)
  await end(1)
  assert.equal(await pressed('[data-pose="3"]'),'true','pose after leaving mid-trip')
  assert.deepEqual(errors,[])
  console.log(logs.filter(l=>/ms\/frame/.test(l)).slice(-1).join(''))
  console.log('Palm menu, fingertip and ray presses, one action per gesture, stale presses dropped, page entries, touching the coat, belly roll, walking, coming over and leaving mid-trip passed')
}finally{await browser.close()}
})()
