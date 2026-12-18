import assert from 'node:assert/strict'
import {BellyRoll} from '../public/roll.js'

for(const fps of [15,30,60,120]){
  const tick=1/fps
  const run=(r,seconds,touch,loaf=0,yaw=1)=>{
    for(let k=0;k<Math.round(seconds*fps);k++)r.step(tick,touch,[1-loaf,loaf,0,0],yaw)
  }
  const r=new BellyRoll()
  run(r,1.8,true)
  assert.ok(!r.active)
  run(r,2,false)
  assert.equal(r.charge,0)
  run(r,1.5,true)
  run(r,.2,false)
  run(r,.9,true,0,-1)
  assert.ok(r.active)
  assert.equal(r.side,-1)
  run(r,9,true)
  assert.equal(r.side,-1)
  assert.ok(r.bellyUp&&!r.moving)
  run(r,3.9,false)
  run(r,.15,true)
  run(r,4.2,false)
  assert.ok(r.bellyUp&&!r.rising)
  run(r,.5,false)
  assert.ok(r.rising)
  run(r,2.5,false)
  assert.ok(!r.active)
  assert.equal(Math.abs(r.correction),0)
  for(const at of [1.3,2.5,3.5,5]){
    const fresh=new BellyRoll()
    run(fresh,at,true)
    fresh.wake()
    run(fresh,2.5,false)
    assert.ok(!fresh.active)
    assert.equal(fresh.charge,0)
  }
}
console.log('Contact timing, brief gaps, sustained hold, rest and interruption passed at 15/30/60/120 Hz')
