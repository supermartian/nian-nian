import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {danceAt,DanceTransition,flashes,duration} from '../public/dance.js'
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
for(const frame of [58,115,175]){
  const d=danceAt(frame/30)
  assert.equal(d.blink,1)
  assert.ok(d.smile[0]>.8&&d.smile[1]>.95)
  assert.deepEqual(danceAt(frame/30,0).smile,[0,0,0])
}
for(const frame of [8,84]){
  const d=danceAt(frame/30)
  assert.equal(d.blink,0)
  assert.ok(d.smile[0]>.55)
}
for(const frame of [0,34,141,211])assert.deepEqual(danceAt(frame/30).smile,[0,0,0])
assert.ok(danceAt(71/30).cant>.3&&danceAt(114/30).cant<-.3)
// Measure the moving chin and pads along the head's own up axis.
const laugh=danceAt(58/30)
rig.set(pose(0,[1,0,0,0],0,0,0,null,laugh))
e.skin(laugh.blink,1,0)
const neutral=skin.slice()
e.smile(...laugh.smile)
let raised=0,lowered=0,affected=0
for(let j=0;j<skin.length;j+=12){
  let rise=0
  for(let k=0;k<3;k++)rise+=(skin[j+k]-neutral[j+k])*rig[68+k]
  if(Math.abs(rise)>1e-6)affected++
  raised=Math.max(raised,rise)
  lowered=Math.max(lowered,-rise)
}
assert.ok(raised>.005&&lowered>.017&&affected>100&&affected<n*.06)
e.skin(laugh.blink,1,0)
assert.deepEqual(skin,neutral)
console.log('Smile rig', {affected,raised,lowered})
let previous=0,peak=0
for(let frame=0;frame<212;frame++){
  const t=frame/30,d=danceAt(t)
  assert.ok(d.spin<=previous+1e-8)
  peak=Math.max(peak,previous-d.spin)
  previous=d.spin
  rig.set(pose(t,[1,0,0,0],0,0,0,null,d))
  assert.ok(rig.every(Number.isFinite))
  e.skin(d.blink,1,0)
  e.smile(...d.smile)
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

const motion=new DanceTransition()
motion.selected=true
motion.step(.35)
const partial=motion.progress
motion.selected=false
motion.step(.1)
assert.ok(motion.locked&&motion.progress<partial)
motion.selected=true
motion.step(.1)
assert.ok(Math.abs(motion.progress-partial)<1e-6)
motion.step(.8)
assert.ok(motion.playing)
motion.phase=141/30
motion.selected=false
for(let i=0;i<26;i++){
  motion.step(1/60)
  if(motion.progress<1)assert.equal(motion.phase,153/30)
}
assert.ok(motion.progress<1&&motion.progress>.9)
motion.step(1.1)
assert.ok(!motion.locked&&motion.phase===0)
motion.selected=true
motion.step(.23,true)
assert.ok(motion.playing)

// The first blended sample must match the live rig, and the last must
// be independent of the idle clock. Measure the actual skinned surface.
let maxStep=0
for(let kind=0;kind<4;kind++){
  const base=[0,1,2,3].map(k=>Number(k===kind))
  const initial=pose(3,base,.3,.2,.1).slice()
  assert.ok(pose(3,base,.3,.2,.1,null,danceAt(0,0)).every((v,i)=>v===initial[i]))
  for(const f of [0,112,153]){
    const first=pose(f/30,[1,0,0,0],0,0,0,null,danceAt(f/30)).slice()
    const prev=new Float32Array(skin.length)
    for(let i=0;i<=63;i++){
      const d=danceAt(f/30,i/63)
      const weights=base.map((v,j)=>v+(Number(j===0)-v)*d.seat)
      const idle=1-d.blend
      rig.set(pose(3+i/60,weights,.3*idle,.2,.1,null,d))
      if(i===63)assert.ok(rig.every((v,k)=>v===first[k]))
      else assert.ok(!d.flash)
      e.skin(.4*idle+d.blink*d.blend,weights[0],weights[1])
      e.smile(...d.smile)
      for(let j=0;j<skin.length;j+=12*13){
        if(i)maxStep=Math.max(maxStep,Math.hypot(skin[j]-prev[j],skin[j+1]-prev[j+1],skin[j+2]-prev[j+2]))
        for(let k=j;k<j+3;k++)prev[k]=skin[k]
      }
    }
  }
}
assert.ok(maxStep<.065,'Vertex jumped '+maxStep+' m')
console.log('Four pose transitions, reversal, spin exit and reduced motion passed. Peak sampled step (mm)',(maxStep*1000).toFixed(1))
