// node tests/groom.mjs [baseline.wasm]
import {readFileSync} from 'node:fs'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
const asset=name=>new URL('../public/'+name,import.meta.url)
const mesh=readFileSync(asset('calico.skin')), count=450000
const median=arr=>arr.sort((a,b)=>a-b)[arr.length>>1]
async function sample(file){
  const {instance:{exports:e}}=await WebAssembly.instantiate(readFileSync(file))
  const mem=e.memory.buffer, init=[], ready=[]
  new Uint8Array(mem,e.mesh(),mesh.length).set(mesh)
  const roots=Buffer.from(mem,e.fibres(),count*16)
  let batch=0,original
  for(let i=0;i<11;i++){
    const t=performance.now()
    assert.ok(e.init(count)>0)
    const built=performance.now()
    e.initPaws?.()
    batch=e.cluster?.(count)
    const end=performance.now()
    if(i>=2){init.push(built-t);ready.push(end-t)}
  }
  const sorted=Buffer.from(roots)
  e.init(count)
  original=Buffer.from(roots)
  console.log({initMs:median(init),withPawsAndClusteringMs:median(ready),wasmBytes:mem.byteLength})
  return {original,sorted,batch}
}

const {original,sorted,batch}=await sample(asset('groom.wasm'))
if(process.argv[2]){
  const baseline=await sample(process.argv[2])
  assert.ok(baseline.original.equals(original),'Hair anchors or seeds changed')
}
for(const n of [82000,240000,380000,450000])assert.equal(n%batch,0)
// Exact per-batch permutation including the seed, barycentric weights and UV.
const indices=Array.from({length:batch},(_,i)=>i)
for(let i=0;i<count;i+=batch){
  const start=i*16
  const row=k=>original[start+k*16+1]
  const order=indices.slice().sort((a,b)=>row(a)-row(b))
  for(let k=0;k<batch;k++){
    const src=start+16*order[k],dst=start+16*k
    assert.equal(original.compare(sorted,dst,dst+16,src,src+16),0)
  }
}
console.log(count,'roots preserved across',count/batch,'detail increments')
