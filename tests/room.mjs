import assert from 'node:assert/strict'
import {interior} from '../public/room.js'

function check(low){
  const {vertices:v, indices, count}=interior(low)
  if(low)assert.ok(count/3<20000)
  const size=12,n=v.length/size
  assert.ok(v.every(Number.isFinite))
  assert.ok(indices.every(i=>i<n))
  assert.ok(count<indices.length&&count%3===0)
  const materials=new Set()
  for(let i=0;i<v.length;i+=size){
    const length=Math.hypot(v[i+3],v[i+4],v[i+5])
    assert.ok(Math.abs(length-1)<.00001,'non-unit surface normal')
    const material=v[i+11]
    materials.add(material)
    // Keep the play area clear on all sides, including during the roll.
    if(material!==7&&material!==10&&v[i+1]<.55)
      assert.ok(Math.hypot(v[i],v[i+2])>.65,'furnishing in play area')
  }
  assert.equal(materials.size,14)
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*size,b=indices[i+1]*size,c=indices[i+2]*size
    assert.equal(v[a+11],v[b+11])
    assert.equal(v[a+11],v[c+11])
    assert.equal(v[a+11]===10,i>=count)
    const cross=(j,k)=>(v[b+j]-v[a+j])*(v[c+k]-v[a+k])-(v[b+k]-v[a+k])*(v[c+j]-v[a+j])
    assert.ok(Math.hypot(cross(0,1),cross(1,2),cross(2,0))>1e-14,'collapsed triangle')
  }
  console.log({roomVertices:n,solidTriangles:count/3,shadowTriangles:(indices.length-count)/3})
}
check(false)
check(true)
