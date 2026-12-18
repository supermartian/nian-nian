import {readFileSync as file} from 'node:fs'
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {pose} from '../public/pose.js'
import {BellyRoll} from '../public/roll.js'
import {whiskers} from '../public/face.js'

const read=name=>file(new URL('../public/'+name, import.meta.url))
const {instance}=await WebAssembly.instantiate(read('groom.wasm'))
const engine=instance.exports, memory=engine.memory.buffer
const mesh=read('calico.skin'), n=mesh.readUInt32LE(0),m=mesh.readUInt32LE(4)
assert.equal(mesh.length,8+20*n+2*m)
assert.equal(m%3,0)
for(const [name,pointer] of [['calico.skin','mesh'],['fold.bin','fold'],['norm.bin','normal']]){
  const data=read(name)
  if(pointer!=='mesh')assert.equal(data.length,6*n)
  new Uint8Array(memory,engine[pointer](),data.length).set(data)
}
const area=engine.init(450000)
assert(area>.38&&area<.46)
const samples=new Float32Array(memory,engine.samples(),12*n)
const bones=new Float32Array(memory,engine.rig(),480)
const vibrissae=whiskers()
assert.equal(vibrissae.length,340)
assert(vibrissae.every(Number.isFinite))

// Cross-check transformed samples against a scalar implementation, including
// all four quantized joint weights and both corrective shapes.
const folds=new Int8Array(memory,engine.fold(),n*6)
let diff=0, floor=Infinity, sampleCount=0, elapsed=0, hit=false
const extrema=[0,0,0,0]
for(let i=0;i<4;i++)for(let j=i;j<4;j++){
  for(let k=0;k<120;k++){
    const t=k/35
    const weights=[0,0,0,0]
    weights[i]=1-k/119
    weights[j]+=k/119
    bones.set(pose(t,weights,Math.max(0,Math.sin(4*t)),Math.sin(t)*.12,-.03))
    assert.ok(bones.every(Number.isFinite))
    const start=performance.now()
    engine.skin(0,weights[0],weights[1])
    elapsed+=performance.now()-start
    sampleCount++
    let low=1,high=0
    for(let v=1;v<samples.length;v+=12){
      low=Math.min(low,samples[v]);high=Math.max(high,samples[v])
    }
    assert.ok(Number.isFinite(low)&&Number.isFinite(high))
    floor=Math.min(floor,low)
    if(i===j)extrema[i]=Math.max(high,extrema[i])
    if(!hit&&i===j&&i===0)hit=engine.pick(.9,.23,0,-1,0,0)>=0
    for(let vertex=k%43;vertex<n;vertex+=911){
      const off=8+vertex*20
      for(let a=0;a<3;a++){
        let result=0,left=255
        for(let q=0;q<4;q++){
          const b=16*mesh[off+12+q], w=q===3?left:mesh[off+9+q]
          left-=w
          let value=bones[b+12+a]
          for(let axis=0;axis<3;axis++)value+=mesh.readInt16LE(off+2*axis)*bones[b+axis*4+a]/60000
          result+=value*w/255
        }
        result+=.00025*(folds[vertex*6+a]*weights[0]+folds[vertex*6+3+a]*weights[1])
        if(a===1)result=Math.max(0,result)
        diff=Math.max(diff,Math.abs(result-samples[vertex*12+a]))
      }
    }
  }
}
console.log({vertices:n,triangles:m/3,area,sampleCount,msPerSkin:elapsed/sampleCount,
  maxErrorMetres:diff,lowestPointMetres:floor,maxHeightMetres:extrema})
assert.ok(hit)
assert.equal(engine.pick(.9,.9,0,-1,0,0),-1)
assert.ok(diff<.000001)
assert.ok(floor>=0)
assert.ok(extrema[1]<.32)

// Cover entry, side contact, supine rest and recovery from every preset.
// The sparse shoulder offsets must still leave a touchable, grounded surface.
const offsets=read('belly.bin')
assert.equal(offsets.length%14,0)
for(let i=0;i<offsets.length;i+=14)assert.ok(offsets.readUInt16LE(i)<n)
new Uint8Array(memory,engine.shoulder(),offsets.length).set(offsets)
let frames=0,peak=0
for(const yaw of [-.7,.7])for(let i=0;i<4;i++){
  const base=[0,0,0,0],roll=new BellyRoll()
  base[i]=1
  let previous=null,held=false
  for(let k=0;k<260;k++){
    const touch=k<172,t=k/30
    roll.step(1/30,touch,base,yaw)
    if(k===172)roll.wake()
    const weights=roll.weights(base)
    bones.set(pose(t,weights,Number(touch),0,0,roll))
    assert.ok(bones.every(Number.isFinite))
    if(!roll.active)continue
    engine.skin(Number(touch),weights[0],weights[1]*(1-roll.unfold))
    if(roll.correction)engine.relax(offsets.length/14,roll.correction)
    let low=Infinity,high=-Infinity
    for(let v=1;v<samples.length;v+=12){
      low=Math.min(low,samples[v])
      high=Math.max(high,samples[v])
    }
    assert.ok(low>=0&&low<.008&&high<.57)
    const first=!previous
    previous??=new Float32Array(Math.ceil(n/71)*3)
    for(let v=0,j=0;v<samples.length;v+=12*71){
      if(!first)peak=Math.max(peak,Math.hypot(samples[v]-previous[j],samples[v+1]-previous[j+1],samples[v+2]-previous[j+2]))
      previous[j++]=samples[v];previous[j++]=samples[v+1];previous[j++]=samples[v+2]
    }
    if(!roll.moving&&!held){
      assert.ok(roll.bellyUp&&bones[2*16+5]<-.65&&bones[5]<-.2)
      assert.ok(high<.36)
      assert.ok(engine.pick(0,.6,-.10*roll.side,0,-1,0)>=0)
      held=true
    }
    frames++
  }
  assert.ok(held&&!roll.active)
  assert.deepEqual(roll.weights(base),base)
}
console.log({rollFrames:frames,peakStepMetres:peak})
assert.ok(peak<.06)
