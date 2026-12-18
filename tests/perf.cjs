// node tests/perf.cjs                     current public/
// node tests/perf.cjs <baseline-dir>      baseline vs current public/
// node tests/perf.cjs --only <dir>        one archived renderer
//
// Measures renderer throughput, not display refresh rate. Each sample is
// elapsed wall time for a batch including synchronous GPU readback, divided
// by the number of frames. Neither loading nor shader warm-up is timed.
'use strict'
const {chromium}=require('playwright')
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')

const config={width:800,height:500,strands:240000,warmup:12,
  samples:Number(process.env.PERF_SAMPLES||31),batch:Number(process.env.PERF_BATCH||4)}
const scenarios=['sit','walk-orbit','belly-close','pet-paw']
const origin='https://calico-perf.invalid'

// Intercept all requests. Only flat, regular files from the chosen public
// directory are accessible. No HTTP listener or existing dev server needed.
async function harness(browser,dir){
  const root=fs.realpathSync(dir)
  const files=new Map(fs.readdirSync(root,{withFileTypes:true})
    .filter(f=>f.isFile()&&/^[\w.-]+\.(js|wasm|skin|bin|webp|png|jpg)$/.test(f.name))
    .map(f=>[origin+'/'+f.name,path.join(root,f.name)]))
  assert.ok(files.has(origin+'/renderer.js'),'Missing renderer.js in '+root)
  const {width,height}=config
  const page=await browser.newPage({viewport:{width,height},serviceWorkers:'block'})
  await page.route('**/*',route=>{
    const url=route.request().url()
    if(url===origin+'/')return route.fulfill({contentType:'text/html',
      body:`<!doctype html><link rel="icon" href="data:,"><canvas width="${width}" height="${height}"></canvas>`})
    return files.has(url)?route.fulfill({path:files.get(url)}):route.abort()
  })
  await page.goto(origin+'/')
  const gpu=await page.evaluate(async cfg=>{
    const [{createRenderer},{BellyRoll},{closure}]=await Promise.all([
      import('./renderer.js'),import('./roll.js'),import('./blink.js')])
    const canvas=document.querySelector('canvas'),renderer=await createRenderer(canvas)
    const gl=canvas.getContext('webgl2')
    const debug=gl.getExtension('WEBGL_debug_renderer_info')
    const info=gl.getParameter(debug?debug.UNMASKED_RENDERER_WEBGL:gl.RENDERER)
    const pixel=new Uint8Array(4)
    let state,frame
    window.measure=(scenario,start)=>{
      const moving=scenario==='walk-orbit',pet=scenario==='pet-paw',belly=scenario==='belly-close'||pet
      if(start){
        frame=0
        const roll=new BellyRoll()
        if(belly){roll.age=1.8;roll.side=1}
        state={roll,dt:1/60,tilt:.135,zoom:pet?3.35:belly?2.8:1,fit:.68,shift:0,moving,
          pet:Number(pet),lookX:0,lookY:0,touch:null,reduced:false,strands:cfg.strands,
          weights:moving?[0,0,1,0]:[1,0,0,0]}
      }
      const count=start?cfg.warmup:cfg.batch
      const then=performance.now()
      for(let i=0;i<count;i++,frame++){
        state.t=(pet?7.8:.5)+frame/60
        state.yaw=.695+(moving ? .042*frame : 0)
        state.reframe=frame===0
        state.blink=closure(state.t,0)
        if(pet&&frame%48===1){
          state.touch={x:5/12,y:.35,dx:0,dy:1}
          if(!renderer.pick(state.touch.x,state.touch.y,true))throw Error('Missed forepaw')
        }
        if(pet&&frame%48===42){
          state.touch=null
          renderer.release?.()
        }
        renderer.draw(state)
      }
      // Stay in this task until the default framebuffer has been resolved.
      // Waiting for RAF or measuring the command submission alone omits GPU work.
      gl.readPixels(cfg.width>>1,cfg.height>>1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
      const ms=(performance.now()-then)/count
      const error=gl.getError()
      if(error||gl.isContextLost()||!pixel[3]||!(pixel[0]+pixel[1]+pixel[2]))
        throw Error(scenario+' invalid framebuffer, GL '+error+', RGBA '+pixel)
      return ms
    }
    return {renderer:info,antialias:gl.getContextAttributes().antialias,
      width:gl.drawingBufferWidth,height:gl.drawingBufferHeight}
  },config)
  assert.equal(gpu.width,width)
  assert.equal(gpu.height,height)
  return {root,gpu,run:(scenario,start)=>page.evaluate(([s,w])=>window.measure(s,w),[scenario,start])}
}

const round=n=>+n.toFixed(2)
function stats(times){
  const sorted=[...times].sort((a,b)=>a-b)
  const mid=sorted.length>>1
  const median=sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2
  return {medianMs:round(median),p90Ms:round(sorted[Math.ceil(.9*sorted.length)-1]),
    samplesMs:times.map(round)}
}

async function main(){
  const args=process.argv.slice(2)
  const only=args[0]==='--only'
  if(only?args.length!==2:args.length>1)throw Error('Usage: node tests/perf.cjs [--only] [baseline-dir]')
  const dirs=only?[args[1]]:[...args,path.resolve(__dirname,'../public')]
  for(const n of [config.samples,config.batch])assert.ok(Number.isInteger(n)&&n>0,'Invalid PERF_SAMPLES or PERF_BATCH')
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
  try{
    const builds=[]
    for(const dir of dirs)builds.push(await harness(browser,dir))
    for(const build of builds)assert.deepEqual(build.gpu,builds[0].gpu,'GPU or framebuffer mismatch')
    const report={chrome:browser.version(),gpu:builds[0].gpu,config,dirs:builds.map(b=>b.root),scenes:{}}
    for(const scene of scenarios){
      const times=builds.map(()=>[])
      for(const build of builds)await build.run(scene,true)
      // Pair samples at identical simulation times and reverse the order
      // on alternate batches to reduce run-order bias.
      for(let i=0;i<config.samples;i++)for(let j=0;j<builds.length;j++){
        const k=(i+j)%builds.length
        times[k].push(await builds[k].run(scene,false))
      }
      const results=times.map(stats)
      const row=report.scenes[scene]={results}
      if(results.length===2){
        row.medianSpeedup=round(results[0].medianMs/results[1].medianMs)
        row.medianTimeSavedPct=round(100*(1-results[1].medianMs/results[0].medianMs))
      }
    }
    console.log(JSON.stringify(report,null,2))
  }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1})
