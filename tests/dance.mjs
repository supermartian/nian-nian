import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {danceAt,DanceTransition,flashes,duration} from '../public/dance.js'
import {pose} from '../public/pose.js'
import {lip,lowLip,maxJawAngle,installJaw,splitLip,mouthMesh} from '../public/jaw.js'

const read=file=>readFileSync(new URL('../public/'+file,import.meta.url))
const {instance:{exports:e}}=await WebAssembly.instantiate(read('groom.wasm'))
const heap=e.memory.buffer,n=read('calico.skin').readUInt32LE()
const binary=file=>Uint8Array.from(read(file)).buffer
const {slots,faces,lowFirst}=installJaw(e,binary('calico.skin'),binary('fold.bin'),binary('norm.bin'))
const low=new Uint16Array(binary('retro.bin'))
splitLip(low,lowLip,lowFirst,6)
assert.ok(e.init(450000)>0)
const rootCount=e.lidCount(),roots=new Int16Array(heap,e.lidRoots(),rootCount*8)
let left=0
for(let i=0;i<roots.length;i+=8){
  const x=roots[i+4]/512,y=roots[i+5]/512
  if(x<0)left++
  assert.ok(Math.hypot((Math.abs(x)-25.5)/15,y/13)<1.001)
}
assert.ok(left>500&&rootCount-left>500)
const rig=new Float32Array(heap,e.rig(),480)
const skin=new Float32Array(heap,e.samples(),12*slots)
assert.equal(duration,212/30)
assert.deepEqual(flashes.map(k=>k[0]),[0,58,69,87,98,112,158,174,186,196])
assert.deepEqual(danceAt(0),danceAt(duration))
for(const frame of [58,117,175]){
  const d=danceAt(frame/30)
  assert.equal(d.blink,1)
  assert.ok(d.jaw>.65&&d.tongue>.53)
  assert.equal(danceAt(frame/30,0).jaw,0)
  assert.equal(danceAt(frame/30,0).tongue,0)
}
// The tip is still rising as the chin starts to close.
const beat=f=>danceAt(f/30)
assert.ok(beat(9).jaw>beat(11).jaw&&beat(9).tongue<beat(11).tongue)
assert.ok(beat(55).blink===1&&beat(64).blink>.96)
assert.ok(beat(67).blink>beat(70).blink&&beat(70).blink>beat(73).blink)
for(const f of [0,34,141,211])assert.equal(danceAt(f/30).jaw,0)
for(const f of [9,85])assert.ok(danceAt(f/30).jaw>.6&&danceAt(f/30).blink===0)
assert.ok(danceAt(71/30).cant>.3&&danceAt(114/30).cant<-.3)

// Both skins meet at rest. The lip rolls locally under the nose while
// the lower lip follows the chin. Neither side may pull out into a smile.
const d=danceAt(115/30)
rig.set(pose(0,[1,0,0,0],0,0,0,null,d))
e.skin(d.blink,1,0)
const neutral=skin.slice()
const open=angle=>e.jaw(Math.cos(angle),Math.sin(angle))
open(maxJawAngle)
const xyz=(arr,i)=>arr.slice(i*12,i*12+3)
const rise=(a,i,b,j)=>xyz(a,i).reduce((sum,v,k)=>sum+(v-b[j*12+k])*rig[68+k],0)
for(const [rim,first,tri] of [[lip,n,faces],[lowLip,lowFirst,low.filter((_,i)=>i%6===0)]]){
  for(let i=1;i<rim.length-1;i++){
    const upper=first+i-1,lower=rim[i]
    assert.ok(tri.includes(upper)&&tri.includes(lower))
    assert.deepEqual(xyz(neutral,upper),xyz(neutral,lower))
    const dy=rise(skin,upper,neutral,upper)
    assert.ok(Math.abs(dy)<.00225)
    const dist=Math.hypot(...xyz(skin,upper).map((v,k)=>v-neutral[upper*12+k]))
    assert.ok(Math.abs(dist-Math.abs(dy))<.00001)
  }
  const {vertices,indices,start,stride,top,bottom}=mouthMesh(rim,first)
  const gap=rise(skin,top,skin,bottom)
  assert.ok(gap>.007&&gap<.011)
  if(rim===lip){
    // At the outer thirds the opening still has ample height. An
    // inverted V falls off almost linearly, making sharp corners.
    for(const i of [1,rim.length-2]){
      const h=rise(skin,first+i-1,skin,rim[i])
      assert.ok(h>.45*gap&&h<.8*gap)
    }
  }
  assert.ok(vertices.every(Number.isFinite))
  // A tongue with volume, closed even at its two poles.
  const edges=new Map(),height=[]
  for(let j=start;j<vertices.length/stride;j++)height.push(vertices[stride*j+10])
  assert.ok(Math.max(...height)-Math.min(...height)>2)
  for(let i=0;i<indices.length;i+=3)if(indices[i]>=start){
    for(let j=0;j<3;j++){
      const a=indices[i+j],b=indices[i+(j+1)%3]
      assert.ok(a!==b&&a>=start&&a<vertices.length/stride)
      const k=Math.min(a,b)*65536+Math.max(a,b)
      edges.set(k,(edges.get(k)||0)+1)
    }
  }
  assert.ok(edges.size>0&&[...edges.values()].every(count=>count===2))
}
const drop=rise(neutral,42834,skin,42834)
assert.ok(drop>.008&&drop<.011,'Lip drop '+drop)
e.skin(d.blink,1,0)
assert.deepEqual(skin,neutral)
console.log('Rounded lip, lower lip drop (mm)',(drop*1000).toFixed(2),'lid roots',rootCount)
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
  assert.ok(d.jaw>=0&&d.jaw<=1)
  assert.ok(d.tongue>=0&&d.tongue<=1&&d.blink>=0&&d.blink<=1)
  if(d.jaw<.12)assert.equal(d.tongue,0)
  if(d.jaw)open(d.jaw*maxJawAngle)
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
      if(d.jaw)open(d.jaw*maxJawAngle)
      for(let j=0;j<skin.length;j+=12*13){
        if(i)maxStep=Math.max(maxStep,Math.hypot(skin[j]-prev[j],skin[j+1]-prev[j+1],skin[j+2]-prev[j+2]))
        for(let k=j;k<j+3;k++)prev[k]=skin[k]
      }
    }
  }
}
assert.ok(maxStep<.065,'Vertex jumped '+maxStep+' m')
console.log('Four pose transitions, reversal, spin exit and reduced motion passed. Peak sampled step (mm)',(maxStep*1000).toFixed(1))
