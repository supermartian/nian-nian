const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const base=process.argv[2]||'http://127.0.0.1:8797/'
;(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
  try{
    const page=await browser.newPage()
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.route('**/room-check.html',route=>route.fulfill({contentType:'text/html',
      body:'<link rel="icon" href="data:,"><canvas></canvas>'}))
    await page.goto(base+'room-check.html')
    const results=await page.evaluate(async()=>{
      const {createRenderer}=await import('./renderer.js')
      const {BellyRoll}=await import('./roll.js')
      const canvas=document.querySelector('canvas'),r=await createRenderer(canvas)
      const gl=canvas.getContext('webgl2')
      const probe=document.createElement('canvas')
      probe.width=80;probe.height=72
      const ctx=probe.getContext('2d',{willReadFrequently:true})
      function orbit(retro){
        let frames=0,changed=0,first
        for(const [w,h] of [[480,300],[192,416],[564,254]]){
          canvas.width=w;canvas.height=h
          for(let i=0;i<16;i++){
            const yaw=.695+i*Math.PI/8
            const roll=new BellyRoll()
            if(w>500){roll.side=Math.sin(yaw)>0?1:-1;roll.age=1.8}
            const tilt=w<250?[-.082,.135,.89,1.465][i%4]:.135
            const weights=w<250?[0,0,1,0]:[1,0,0,0]
            const s={retro,roll,yaw,tilt,zoom:w<250?.73:1,weights,t:1,blink:0,pet:0,lookX:0,lookY:0,
              strands:88000,fit:.65,shift:.08,reframe:true,dt:.016}
            r.draw(s)
            // Also exercise the cached room on a stationary frame.
            if(!i)r.draw(s)
            const err=gl.getError()
            if(err)throw Error('GL '+err+' on view '+w+'x'+h+' #'+i)
            ctx.drawImage(canvas,0,0,80,72)
            const pixels=ctx.getImageData(0,0,80,72).data
            let green=0,wood=0
            for(let y=0;y<72;y++)for(let x=0;x<80;x++){
              const k=(x+80*y)*4,r=pixels[k],g=pixels[k+1],b=pixels[k+2]
              if((x<3||x>=77||y<3||y>=69)&&r+g+b<10)
                throw Error('Uncovered edge '+[w,h,i,x,y])
              if(y>62&&r>g&&g>b)wood++
              if(y<26&&g>b+45&&g>r-22)green++
              if(w===480&&i===4&&y<30&&(x<21||x>=59)&&Math.abs(first[k+1]-g)>22)changed++
            }
            if(!frames)first=pixels
            if(w<250&&wood<480)throw Error('Floor obscured in portrait view '+i)
            if(w===480&&i===12&&green<230)throw Error('Garden hidden at the window')
            frames++
          }
        }
        return {frames,changed}
      }
      const original=orbit(false)
      await r.prepareRetro()
      return [original,orbit(true)]
    })
    for(const result of results)assert.ok(result.changed>160,'furniture did not move relative to the lens')
    assert.deepEqual(errors,[])
    console.log(results.map(r=>r.frames),'orbit views, window, floor, edge coverage and WebGL state passed')
  }finally{await browser.close()}
})()
