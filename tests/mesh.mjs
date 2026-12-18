import {readFileSync as file} from 'node:fs'
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {pose} from '../public/pose.js'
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
