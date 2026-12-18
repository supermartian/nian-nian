// node tests/pick.mjs [candidate.wasm [baseline.wasm]]
// With a baseline, compare both pickers against the very same skinned vertices.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {performance} from 'node:perf_hooks'
import {pose} from '../public/pose.js'
import {BellyRoll} from '../public/roll.js'

const asset=name=>new URL('../public/'+name,import.meta.url)
const mesh=readFileSync(asset('calico.skin')), pads=readFileSync(asset('paws.bin'))
const nv=mesh.readUInt32LE(0), nt=mesh.readUInt32LE(4)/3
const faces=new Uint16Array(mesh.buffer,mesh.byteOffset+8+20*nv,nt*3)
const bind=Array.from({length:nv},(_,i)=>[0,2,4].map(k=>mesh.readInt16LE(8+i*20+k)/60000))
const offsets=readFileSync(asset('belly.bin'))
async function engine(path){
  const {instance:{exports:e}}=await WebAssembly.instantiate(readFileSync(path))
  const heap=e.memory.buffer
  for(const [p,data] of [[e.mesh(),mesh],[e.fold(),readFileSync(asset('fold.bin'))],
    [e.normal(),readFileSync(asset('norm.bin'))],[e.shoulder(),offsets]])new Uint8Array(heap,p,data.length).set(data)
  assert.ok(e.init(0)>0)
  e.initPaws?.()
  return {e,points:new Float32Array(heap,e.samples(),12*nv),bones:new Float32Array(heap,e.rig(),480),
    hit:new Float32Array(heap,e.contact(),3),rest:e.restHit&&new Float32Array(heap,e.restHit(),4)}
}
const test=await engine(process.argv[2]||asset('groom.wasm'))
const base=process.argv[3]&&await engine(process.argv[3])
assert.ok(test.rest,'Expected restHit() in candidate')
const add=(a,b,t)=>a.map((v,i)=>v+t*b[i])
const diff=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
const unit=a=>a.map(x=>x/Math.hypot(...a))
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0)
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const point=(i,d=0)=>Array.from(test.points.subarray(i*12+d,i*12+d+3))
const mix=(ids,w,fn)=>[0,1,2].map(k=>ids.reduce((s,id,i)=>s+w[i]*fn(id)[k],0))
const ray=(o,d)=>[...o,...d].map(Math.fround)

// Independent double-precision full scan, including the last partial SIMD batch.
function scan([x,y,z,dx,dy,dz]){
  const p=test.points
  let near=12, answer=null
  for(let i=0;i<faces.length;i+=3){
    const a=12*faces[i],b=12*faces[i+1],c=12*faces[i+2]
    const ex=p[b]-p[a],ey=p[b+1]-p[a+1],ez=p[b+2]-p[a+2]
    const fx=p[c]-p[a],fy=p[c+1]-p[a+1],fz=p[c+2]-p[a+2]
    const px=dy*fz-dz*fy,py=dz*fx-dx*fz,pz=dx*fy-dy*fx
    const det=px*ex+py*ey+pz*ez
    if(Math.abs(det)<1e-11)continue
    const sx=x-p[a],sy=y-p[a+1],sz=z-p[a+2]
    const u=(sx*px+sy*py+sz*pz)/det
    if(u<0||u>1)continue
    const qx=sy*ez-sz*ey,qy=sz*ex-sx*ez,qz=sx*ey-sy*ex
    const v=(dx*qx+dy*qy+dz*qz)/det
    if(v<0||u+v>1)continue
    const d=(fx*qx+fy*qy+fz*qz)/det
    if(d>0&&d<near){
      near=d
      answer={ids:[faces[i],faces[i+1],faces[i+2]],w:[1-u-v,u,v]}
    }
  }
  return answer
}
const directions={front:[1,0,0],back:[-1,0,0],above:[0,1,0],below:[0,-1,0],
  left:[0,0,1],right:[0,0,-1],diagonal:[.78,.39,.81],low:[-.95,.00001,.22]}
const stats={}
let rays=0,hits=0,checked=0,scalarHits=0,pawHits=0,maxRestError=0
function check(r,verify=false){
  const id=test.e.pick(...r)
  rays++
  if(base){
    const previous=base.e.pick(...r)
    assert.equal(id,previous,'Triangle mismatch on ray '+r)
    assert.ok(diff(test.hit,base.hit)<2e-6,'Contact mismatch on ray '+r)
  }
  if(verify){
    const ref=scan(r)
    checked++
    assert.equal(id,ref?.ids[0]??-1,'Scalar mismatch on ray '+r)
    if(ref){
      scalarHits++
      const {ids,w}=ref
      const world=mix(ids,w,i=>point(i)),rest=mix(ids,w,i=>bind[i])
      const normal=unit(mix(ids,w,i=>point(i,4)))
      assert.ok(diff(test.hit,world)<3e-5)
      maxRestError=Math.max(maxRestError,diff(test.rest,rest))
      assert.ok(Math.abs(test.rest[3]+dot(normal,unit(r.slice(3))))<.004)
    }
  }
  if(id<0)assert.ok(test.rest.every(x=>x===0))
  else{
    assert.ok(test.rest.every(Number.isFinite)&&Math.abs(test.rest[3])<1.00001)
    hits++
  }
  return id
}

for(let state=0;state<7;state++){
  const roll=new BellyRoll()
  const preset=state===4?[.13,.29,.41,.17]:[0,1,2,3].map(i=>Number(i===state%4))
  if(state>=5)for(let j=0;j<180;j++)roll.step(1/30,true,preset,state===5?-.7:.7)
  const w=roll.weights(preset)
  test.bones.set(pose(.373+state,w,.37,.065,-.017,roll))
  test.e.skin(.3,w[0],w[1]*(1-roll.unfold))
  if(roll.correction)test.e.relax(offsets.length/14,roll.correction)
  if(state===4)for(let j=0;j<4;j++)test.e.flex?.(j,.74,.23,.87,.66,.46,.21)
  if(base)base.points.set(test.points)
  const center=roll.active?[.002,.119,-.09*roll.side]:[.012,.21-.07*w[1],.002]
  for(const [name,axis] of Object.entries(directions)){
    const line=unit(axis),side=unit(cross(line,Math.abs(line[1])>.9?[1,0,0]:[0,1,0]))
    const up=cross(side,line)
    const stat=stats[name]??={hits:0,total:0}
    for(let j=0;j<24;j++){
      const aim=j===0?center:add(add(center,side,.28*Math.sin(j*2.3)),up,.23*Math.cos(j*.9))
      // Exact axis-aligned and non-unit directions, followed by perspective
      // rays through vertices. The latter also stress silhouette tolerances.
      const o=add(j<16?aim:center,line,1.2)
      const d=j<16?line.map(x=>-x*(j%2?1:.5)):unit(add(point((j*4921+state*817)%nv),o,-1))
      stat.hits+=Number(check(ray(o,d),j<3||j===7)>=0)
      stat.total++
    }
  }

  // The centre of each of the 24 pads has independent skin anchors in paws.bin.
  // Cast along its local normal, then compare against the bind-space anchor.
  for(let i=0;i<pads.readUInt32LE(0);i++){
    const k=8+i*20
    if(pads[k+18]!==0)continue
    const ids=[0,2,4].map(d=>pads.readUInt16LE(k+d))
    const a=pads.readUInt16LE(k+6)/65535,b=pads.readUInt16LE(k+8)/65535
    const weights=[a,b,1-a-b]
    const world=mix(ids,weights,i=>point(i)),normal=unit(mix(ids,weights,i=>point(i,4)))
    const target=mix(ids,weights,i=>bind[i])
    assert.ok(check(ray(add(world,normal,.00025),normal.map(v=>-v)))>=0)
    maxRestError=Math.max(maxRestError,diff(test.rest,target))
    pawHits++
  }
}
assert.equal(pawHits,24*7)
assert.ok(maxRestError<3e-5,'Bind error in metres '+maxRestError)
for(const r of [[0,1,0,0,0,0],[15,.12,0,-1,0,0],[0,.88,0,1,0,0]])assert.equal(check(r,true),-1)
console.table(stats)
assert.ok(scalarHits>=40)
console.log({rays,hits,checked,scalarHits,pawHits,maxRestError})

if(base){
  const view=Array.from({length:128},(_,i)=>{
    const a=.31*i,x=Math.cos(a),z=Math.sin(a),h=.31*Math.sin(3.5*i)
    return ray([x,.34,z],unit([-x+h*z,-.2-.12*Math.cos(2.3*i),-z-h*x]))
  })
  function time({e}){
    const start=performance.now()
    for(const r of view)e.pick(...r)
    return (performance.now()-start)*1000/view.length
  }
  const median=e=>[time(e),time(e),time(e)].sort((a,b)=>a-b)[1]
  const before=median(base),after=median(test)
  console.log({baselineUs:before,candidateUs:after,speedup:before/after})
}
