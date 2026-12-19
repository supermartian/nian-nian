import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {danceAt,flashes,duration} from '../public/dance.js'
import {pose} from '../public/pose.js'

const read=file=>readFileSync(new URL('../public/'+file,import.meta.url))
const {instance:{exports:e}}=await WebAssembly.instantiate(read('groom.wasm'))
const heap=e.memory.buffer,n=read('calico.skin').readUInt32LE()
for(const [addr,name] of [[e.mesh(),'calico.skin'],[e.fold(),'fold.bin'],[e.normal(),'norm.bin']])
  new Uint8Array(heap,addr,read(name).length).set(read(name))
e.init(0)
const rig=new Float32Array(heap,e.rig(),480)
const skin=new Float32Array(heap,e.samples(),12*n)
assert.equal(duration,212/30)
assert.deepEqual(flashes.map(k=>k[0]),[0,58,69,87,98,112,158,174,186,196])
assert.deepEqual(danceAt(0),danceAt(duration))
assert.ok(danceAt(60/30).blink>.5&&danceAt(118/30).blink>.5)
assert.ok(danceAt(71/30).cant>.3&&danceAt(114/30).cant<-.3)
let previous=0,peak=0
for(let frame=0;frame<212;frame++){
  const t=frame/30,d=danceAt(t)
  assert.ok(d.spin<=previous+1e-8)
  peak=Math.max(peak,previous-d.spin)
  previous=d.spin
  rig.set(pose(t,[1,0,0,0],0,0,0,null,d))
  assert.ok(rig.every(Number.isFinite))
  e.skin(d.blink,1,0)
  const before=skin.slice(0,12)
  const c=Math.cos(d.spin),s=Math.sin(d.spin),pivot=.078
  e.pivot(c,s,pivot)
  // Compare the SIMD pivot against the scalar transform for position,
  // surface normal and hair direction, including each unused fourth lane.
  for(const k of [0,4,8]){
    const center=k===0?pivot:0
    assert.ok(Math.abs(skin[k]-(center+(before[k]-center)*c+before[k+2]*s))<1e-6)
    assert.ok(Math.abs(skin[k+2]-(before[k+2]*c-(before[k]-center)*s))<1e-6)
    assert.equal(skin[k+1],before[k+1])
    assert.equal(skin[k+3],before[k+3])
  }
  for(let i=0;i<skin.length;i+=12){
    if(!Number.isFinite(skin[i]+skin[i+1]+skin[i+2])||skin[i+1]<0)
      throw Error('Invalid skin at frame '+frame)
  }
}
assert.ok(Math.abs(previous+2*Math.PI)<1e-6&&peak<.6)
console.log('212 frames, 10 flashes, eyelids, head tilts, full pivot, floor and SIMD checks passed')
