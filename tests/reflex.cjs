// Freeze the breathing and camera so only the touched foot can move.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const base=process.argv[2]||'http://127.0.0.1:8797/'
;(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
  try{
    const page=await browser.newPage()
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.route('**/reflex-check.html',route=>route.fulfill({contentType:'text/html',
      body:'<link rel="icon" href="data:,"><canvas width="960" height="600"></canvas>'}))
    await page.goto(base+'reflex-check.html')
    const result=await page.evaluate(async()=>{
      const {createRenderer}=await import('./renderer.js')
      const {BellyRoll}=await import('./roll.js')
      const canvas=document.querySelector('canvas'),r=await createRenderer(canvas)
      const gl=canvas.getContext('webgl2')
      const roll=new BellyRoll()
      roll.age=1.8
      const s={roll,yaw:.695,tilt:.135,zoom:3.35,weights:[0,1,0,0],t:7.8,blink:0,pet:0,
        lookX:0,lookY:0,strands:240000,fit:.66,shift:.12,reframe:true,dt:1/60}
      function frame(n=1){
        while(n--)r.draw(s)
        const pixels=new Uint8Array(960*600*4)
        gl.readPixels(0,0,960,600,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
        return pixels
      }
      const rest=frame()
      s.reframe=false
      const diff=img=>{
        let paw=0,otherPaw=0
        for(let i=0;i<img.length;i+=4){
          if(Math.abs(img[i+1]-rest[i+1])<12)continue
          const x=i/4%960,y=599-Math.floor(i/3840)
          if(x>75&&x<540&&y>75&&y<530)paw++
          // Below the paws the moving leg casts a shadow onto the chest.
          if(x>540&&y<300)otherPaw++
        }
        return {paw,otherPaw}
      }
      const hit=(x,y,press=true)=>{
        if(!r.pick(x/960,y/600,press))throw Error('Expected contact at '+[x,y])
      }
      hit(400,210,false)
      const hover=diff(frame(12))
      hit(120,250)
      r.release()
      const body=diff(frame(12))
      hit(400,210)
      r.release() // even a tap shorter than one frame must be visible
      const tap=diff(frame(12))
      const png=canvas.toDataURL().split(',')[1]
      const recovered=diff(frame(50))
      hit(450,280)
      const toe=diff(frame(17))
      r.release()
      return {hover,body,tap,toe,recovered,png,gl:gl.getError()}
    })
    const {png,...stats}=result
    fs.mkdirSync('build',{recursive:true})
    fs.writeFileSync('build/reflex.png',Buffer.from(png,'base64'))
    console.log(stats)
    for(const k of ['hover','body','recovered'])assert.ok(result[k].paw<30,k)
    for(const k of ['tap','toe']){
      assert.ok(result[k].paw>5000,k)
      assert.ok(result[k].otherPaw<30,k)
    }
    assert.equal(result.gl,0)
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
})()
