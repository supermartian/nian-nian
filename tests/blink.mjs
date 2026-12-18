import assert from 'node:assert/strict'
import {closure} from '../public/blink.js'
const first=5.9-2.56
const close=t=>closure(first+t,0)
assert.equal(close(-.001),0)
assert.equal(close(.135),1)
assert.equal(close(.370),0)
for(let ms=0;ms<400;ms++){
  const a=close(ms/1000),b=close((ms+1)/1000)
  assert.ok(a>=0&&a<=1)
  if(ms<105)assert.ok(b>=a)
  else assert.ok(b<=a)
}
for(const fps of [20,30,60,120]){
  // Sample at several display phases, including frames straddling the peak.
  for(let phase=0;phase<1;phase+=.05){
    let contact=false
    for(let t=phase/fps;t<.5;t+=1/fps)contact ||= close(t)===1
    assert.ok(contact)
  }
  let pet=0
  for(let i=0;i<fps*12;i++){
    const t=i/fps
    pet+=(1-pet)*(1-Math.exp(-9/fps))
    if(t>.28)assert.equal(closure(t,pet),1)
  }
  let opened=1
  for(let i=0;i<fps;i++){
    pet*=Math.exp(-3.8/fps)
    const next=closure(i/fps,pet)
    assert.ok(next<=opened)
    opened=next
  }
  assert.equal(opened,0)
}
console.log('Natural blinks, sustained petting and release passed at 20/30/60/120 Hz')
