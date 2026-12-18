import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const read=name=>readFileSync(new URL('../public/'+name,import.meta.url))
const body=read('calico.skin'), pads=read('paws.bin')
const n=pads.readUInt32LE(0),m=pads.readUInt32LE(4)
const triangles=8+20*n, mask=triangles+2*m
assert.equal(pads.length,mask+512*128)
assert.equal(m%3,0)

// Every anchor must reference an actual skin triangle, even across UV seams.
const faces=new Set()
const triple=(file,i)=>[0,2,4].map(k=>file.readUInt16LE(i+k))
for(let i=8+20*body.readUInt32LE(0);i<body.length;i+=6)faces.add(triple(body,i).join())
const parent=Array.from({length:n},(_,i)=>i)
function root(i){
  while(parent[i]!==i)i=parent[i]
  return i
}
for(let i=triangles;i<mask;i+=6){
  const ids=triple(pads,i)
  assert.ok(ids.every(v=>v<n))
  assert.equal(new Set(ids).size,3)
  const [a,b,c]=ids.map(root)
  parent[b]=parent[c]=a
}

const surfaces=new Map()
for(let i=0;i<n;i++){
  const o=8+20*i,ids=triple(pads,o)
  assert.ok(faces.has(ids.join()))
  const [a,b]=[6,8].map(k=>pads.readUInt16LE(o+k)/65535)
  assert.ok(a+b<=1.000016)
  const w=[a,b,1-a-b]
  const [x,y,z]=[0,2,4].map(k=>ids.reduce((s,v,j)=>s+w[j]*body.readInt16LE(8+20*v+k)/60,0))
  const normal=[12,13,14].map(k=>pads.readInt8(o+k)/127)
  assert.ok(Math.abs(Math.hypot(...normal)-1)<.008)
  const foot=2*Number(x<0)+Number(z<0)
  const id=root(i),height=pads.readInt16LE(o+10)
  const pad=surfaces.get(id)||{foot,low:Infinity,high:-Infinity,rim:0}
  assert.equal(foot,pad.foot)
  // The fringe uses the outside ring and needs a nonzero tangent there.
  if(pads[o+18]===255){
    assert.ok(height<0&&Math.hypot(normal[0],normal[1])>.8)
    pad.rim++
  }
  pad.low=Math.min(pad.low,height)
  if(height>pad.high)Object.assign(pad,{x,y,z,high:height})
  surfaces.set(id,pad)
}

for(let j=0;j<4;j++){
  const parts=Array.from(surfaces.values()).filter(p=>p.foot===j)
  assert.equal(parts.length,j<2?7:5)
  assert.ok(parts.every(p=>p.low<0&&p.high>1800&&p.high<4000))
  assert.ok(parts.every(p=>p.rim===(p.high>3000?90:24)))
  const sole=parts.filter(p=>p.y<15)
  assert.equal(sole.length,5)
  const main=sole.filter(p=>p.high>3000)
  assert.equal(main.length,1)
  assert.ok(sole.every(p=>p===main[0]||p.x>main[0].x))
  if(j<2){
    assert.equal(parts.filter(p=>p.y>35).length,1)
    assert.equal(parts.filter(p=>p.y>17&&Math.abs(p.z)<26).length,1)
  }
  // Each sole tile has both bare skin and fur between the toes.
  const tile=Array.from({length:128},(_,row)=>pads.subarray(mask+row*512+j*128,mask+row*512+j*128+128))
  assert.ok(tile.some(row=>row.some(d=>d<80)))
  assert.ok(tile.every(row=>row[0]>170&&row[127]>170))
}
console.log(surfaces.size,'pads,',n,'skin anchors,',m/3,'triangles, four sole masks passed')
