import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pose} from '../public/pose.js'
import {PawReflex} from '../public/reflex.js'
import {BellyRoll} from '../public/roll.js'

const read=name=>readFileSync(new URL('../public/'+name,import.meta.url))
const mesh=read('calico.skin'), pads=read('paws.bin'), shoulder=read('belly.bin')
const count=mesh.readUInt32LE(0), anchors=pads.readUInt32LE(0)
const map=pads.subarray(8+20*anchors+2*pads.readUInt32LE(4))
const foot=(x,z)=>2*Number(x<0)+Number(z<0)
const bind=i=>[0,2,4].map(a=>mesh.readInt16LE(8+20*i+a)/60000)

// Recover contact points from actual pad centre anchors, independent of the
// coordinate tables in the JS hit test and in the WASM skinning pass.
const soles=Array.from({length:4},()=>({toes:[]}))
const misses=[], centers=new Map()
for(let i=0;i<anchors;i++){
  const k=8+20*i
  if(pads[k+18]!==0)continue
  const ids=[0,2,4].map(d=>pads.readUInt16LE(k+d))
  const a=pads.readUInt16LE(k+6)/65535,b=pads.readUInt16LE(k+8)/65535
  const center=points=>[0,1,2].map(j=>a*points[0][j]+b*points[1][j]+(1-a-b)*points[2][j])
  const [x,y,z]=center(ids.map(bind))
  const hit=[x,y,z,1], sole=soles[foot(x,z)]
  centers.set(hit,buf=>center(ids.map(id=>buf.subarray(id*12,id*12+3))))
  if(y>.015)misses.push(hit) // carpal pad and dewclaw
  else if(pads.readInt16LE(k+10)>3000)sole.palm=hit
  else sole.toes.push(hit)
}

// Record the JS-to-WASM control signals at 120 Hz to resolve the digit delay.
function trace(j,hit,reduced=false){
  const r=new PawReflex(map), rows=[]
  const record={flex:(index,...args)=>{assert.equal(index,j);rows.push(args)}}
  r.touch(hit)
  for(let i=0;i<60;i++)r.step(1/120,record,reduced)
  assert.equal(rows.length,60)
  return rows
}
for(const [j,{toes,palm}] of soles.entries()){
  assert.equal(toes.length,4)
  toes.sort((a,b)=>a[2]-b[2])
  const full=trace(j,palm), reduced=trace(j,palm,true)
  assert.ok(full[23][0]>.95 && full[14][1]>.95)
  assert.ok(full[23].every((x,k)=>reduced[23][k]>0 && reduced[23][k]<x*.5))
  for(const [digit,hit] of toes.entries()){
    const rows=trace(j,hit)
    const peaks=toes.map((_,i)=>{
      const curl=rows.map(row=>row[2+i])
      assert.ok(Math.min(...curl)<-.09 && Math.max(...curl)>.5)
      return curl.indexOf(Math.max(...curl))
    })
    assert.equal(peaks.indexOf(Math.min(...peaks)),digit)
    for(let i=0;i<4;i++)if(i!==digit)assert.ok(peaks[i]>peaks[i+Math.sign(digit-i)])
    assert.ok(Math.max(...peaks)-peaks[digit]>=4)
  }
  const [x,y,z]=palm
  misses.push([x,.028,z,1],[x-.022,y,z,1],[x,y,z,.06],[x,y,z,-1])
}
for(const miss of misses){
  const r=new PawReflex(map)
  r.touch(miss)
  r.step(.1,{flex:()=>assert.fail('False contact '+miss)},false)
}

const {instance:{exports:e}}=await WebAssembly.instantiate(read('groom.wasm'))
const heap=e.memory.buffer
for(const [addr,bytes] of [[e.mesh(),mesh],[e.fold(),read('fold.bin')],
  [e.normal(),read('norm.bin')],[e.shoulder(),shoulder]])
  new Uint8Array(heap,addr,bytes.length).set(bytes)
assert.ok(e.init(0)>0)
e.initPaws()
const rig=new Float32Array(heap,e.rig(),480), samples=new Float32Array(heap,e.samples(),12*count)
const owner=Int8Array.from({length:count},(_,i)=>{
  const [x,y,z]=bind(i)
  return y<.125?foot(x,z):-1
})
const distance=(a,b,i)=>Math.hypot(a[i]-b[i],a[i+1]-b[i+1],a[i+2]-b[i+2])
let furthest=0, jump=0

// Force the toe tips into the floor: a lifted paw alone never tests clipping.
rig.set(pose(0,[0,0,0,1]))
e.skin(0,0,0)
const standing=samples.slice(), grounded=new Set()
for(let j=0;j<4;j++)e.flex(j,0,0,1,1,1,1)
for(let i=0;i<count;i++){
  const k=i*12+1
  assert.ok(samples[k]>=0)
  if(samples[k]===0 && standing[k]>0)grounded.add(owner[i])
}
assert.deepEqual(grounded,new Set([0,1,2,3]))

// Freeze the skeleton to isolate the reaction. Each frame starts from the
// same skin and shoulder corrections, exactly as in the renderer.
for(const side of [-1,1]){
  const preset=[1,0,0,0], roll=new BellyRoll()
  for(let i=0;i<180;i++)roll.step(1/30,true,preset,side)
  assert.ok(roll.bellyUp && roll.side===side)
  const w=roll.weights(preset)
  rig.set(pose(4.23,w,.3,0,0,roll))
  function reset(){
    e.skin(0,w[0],w[1]*(1-roll.unfold))
    e.relax(shoulder.length/14,roll.correction)
  }
  reset()
  const base=samples.slice(), previous=base.slice()
  for(const [j,{palm,toes}] of soles.entries()){
    // Drive one digit at a time to catch swapped curl channels in the mesh.
    for(let digit=0;digit<4;digit++){
      reset()
      e.flex(j,0,0,...toes.map((_,k)=>Number(k===digit)))
      const delta=toes.map(t=>distance(centers.get(t)(samples),centers.get(t)(base),0))
      assert.equal(delta.indexOf(Math.max(...delta)),digit)
      assert.ok(delta[digit]>.001)
    }
    const reflex=new PawReflex(map), hold=side===1
    const hit=hold?palm:toes[j]
    const release=hold?66:1
    let peak=0
    reflex.touch(hit)
    for(let frame=0;frame<release+60;frame++){
      if(hold && frame===51)reflex.touch(toes[j]) // move within the held sole
      if(frame===release)reflex.release()
      reset()
      reflex.step(1/60,e,false)
      let extent=0
      for(let i=0;i<count;i++){
        const k=i*12
        if(owner[i]!==j){
          if(frame===13)for(let d=0;d<12;d++)assert.equal(samples[k+d],base[k+d])
          continue
        }
        assert.ok(samples[k+1]>=0)
        extent=Math.max(extent,distance(samples,base,k))
        jump=Math.max(jump,distance(samples,previous,k))
      }
      if(frame===release-1 && hold)assert.ok(extent>.0005 && extent<.006)
      peak=Math.max(peak,extent)
      previous.set(samples)
    }
    assert.ok(peak>.009 && peak<.033,'Paw displacement '+peak)
    assert.ok(samples.every((v,i)=>v===base[i]),'Paw did not return to rest')
    furthest=Math.max(furthest,peak)
  }
}
assert.ok(jump<.004,'Abrupt motion '+jump)
console.log({soles:soles.length,toes:16,misses:misses.length,peakMm:furthest*1000,maxStepMm:jump*1000})
