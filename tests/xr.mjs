import assert from 'node:assert/strict'
import {camera} from '../public/xr.js'

// project() from public/light.js, without the fixed depth row.
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
function project(u,p){
  const v=p.map((x,i)=>x-u.eye[i]), z=-dot(v,u.front)
  return [dot(v,u.right)/u.lens[0],dot(v,u.up)/u.lens[1]+u.lens[2]*z,z]
}

let seed=7
const random=()=>(seed=(seed*16807)%2147483647)/2147483647
const range=(a,b)=>a+(b-a)*random()

function rotation(){
  const q=[range(-1,1),range(-1,1),range(-1,1),range(-1,1)]
  const n=Math.hypot(...q), [x,y,z,w]=q.map(v=>v/n)
  return [1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w),0,
    2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w),0,
    2*(x*z+y*w),2*(y*z-x*w),1-2*(x*x+y*y),0]
}

let worst=0,count=0
for(let k=0;k<400;k++){
  // An off-centre frustum like one eye of a headset.
  const n=.1,f=1000,l=-n*range(.6,1.4),r=n*range(.6,1.4),b=-n*range(.6,1.4),t=n*range(.6,1.4)
  const P=new Float32Array(16)
  P[0]=2*n/(r-l);P[5]=2*n/(t-b);P[8]=(r+l)/(r-l);P[9]=(t+b)/(t-b)
  P[10]=-(f+n)/(f-n);P[11]=-1;P[14]=-2*f*n/(f-n)
  const m=new Float32Array([...rotation(),range(-2,2),range(0,2),range(-2,2),1])
  const u={}, height=1760
  const side=camera(u,{transform:{matrix:m},projectionMatrix:P},height)
  assert.deepEqual(side,[m[0],m[1],m[2]])
  assert.ok(Math.abs(u.lens[3]-2/(P[5]*height))<1e-12)
  for(let j=0;j<8;j++){
    // A point in front of the eye, given in camera space then moved to world.
    const c=[range(-1,1),range(-1,1),-range(.2,5)]
    const p=[0,1,2].map(i=>m[i]*c[0]+m[4+i]*c[1]+m[8+i]*c[2]+m[12+i])
    const clip=[P[0]*c[0]+P[8]*c[2],P[5]*c[1]+P[9]*c[2],-c[2]]
    const got=project(u,p)
    for(let i=0;i<3;i++)worst=Math.max(worst,Math.abs(got[i]-clip[i])/Math.max(1,Math.abs(clip[i])))
    count++
  }
}
assert.ok(worst<2e-5,'projection error '+worst)
console.log(`Asymmetric eye projection matched ${count} points, worst relative error ${worst.toExponential(1)}`)

// Walking: planted paws stay still when the body moves at SPEED.
import {pose} from '../public/pose.js'
import {SPEED,createWalk} from '../public/xr-walk.js'
function slip(speed){
  let worst=0
  for(let j=0;j<4;j++){
    const s=j%2?-1:1, paw0=(j<2?[132-5*s,0,45*s]:[-126-18*s,0,58*s]).map(v=>v*.001)
    let run=null
    for(let k=0;k<=1200;k++){
      const t=k/240, u=(t*1.16+(j%2)*.5+(j>=2?.17:0))%1
      const b=pose(t,[0,0,1,0]).subarray(16*(17+4*j),16*(18+4*j))
      const x=b[0]*paw0[0]+b[4]*paw0[1]+b[8]*paw0[2]+b[12]+speed*t
      // Middle of the stance, away from touch-down and lift-off.
      if(u>.03&&u<.585)run=run?[Math.min(run[0],x),Math.max(run[1],x)]:[x,x]
      else if(run){worst=Math.max(worst,run[1]-run[0]);run=null}
    }
  }
  return worst
}
const planted=slip(SPEED), still=slip(0)
assert.ok(planted<.005,'planted paws slide '+planted)
assert.ok(still>.1,'reference slide '+still)
console.log(`Walking at ${SPEED.toFixed(4)} m/s keeps stance paws within ${(planted*1000).toFixed(1)} mm (standing still: ${(still*1000).toFixed(0)} mm)`)

// Trips: turn first, then walk, and always arrive; nothing moves until the
// gait shows; choosing another pose ends the trip.
function trip(target,{hold=0,interrupt=Infinity,retarget=null}={}){
  let selected=0,from=[1,0,0,0],to=[1,0,0,0],since=-1,time=0
  const weights=()=>{
    const f=Math.min(1,(time-since)/.85), e=f*f*(3-2*f)
    return from.map((v,i)=>v+(to[i]-v)*e)
  }
  // data-pose numbers index the weights: sit, loaf, walk, stand.
  const setPose=i=>{from=weights();to=[0,0,0,0];to[i]=1;selected=i;since=time}
  const walk=createWalk({pose:()=>selected,setPose,gait:()=>time<hold?0:weights()[2]})
  Object.assign(walk.cat,{x:0,z:0,yaw:0})
  walk.go(...target)
  const viewer=[0,1.5], dt=1/90
  let moved=null
  for(;time<20;time+=dt){
    if(time>=interrupt&&selected===2)setPose(1)
    if(retarget&&Math.abs(time-retarget.at)<dt/2)walk.go(...retarget.to)
    const before=[walk.cat.x,walk.cat.z,walk.cat.yaw]
    walk.step(dt,viewer)
    if(time<hold&&before.some((v,i)=>v!==[walk.cat.x,walk.cat.z,walk.cat.yaw][i]))moved=time
    if(walk.state==='idle')break
  }
  return {walk,time,selected,moved}
}
for(const target of [[-.2,-.2],[.3,0],[0,.5],[-1,0],[2,1.5],[.06,-.3]]){
  const {walk,time,selected}=trip(target)
  const miss=Math.hypot(walk.cat.x-target[0],walk.cat.z-target[1])
  assert.equal(walk.state,'idle','still walking to '+target)
  assert.ok(miss<.05,'missed '+target+' by '+miss)
  assert.equal(selected,0,'pose after arriving')
  const face=Math.atan2(-(1.5-walk.cat.z),0-walk.cat.x)
  assert.ok(Math.abs(Math.atan2(Math.sin(face-walk.cat.yaw),Math.cos(face-walk.cat.yaw)))<.06,'not facing the viewer')
  assert.ok(time<12,'slow trip to '+target+' '+time)
}
const lying=trip([1,0],{hold:2.5})
assert.equal(lying.moved,null,'moved while still lying at '+lying.moved)
assert.equal(lying.walk.state,'idle')
const stopped=trip([2,0],{interrupt:2})
assert.equal(stopped.walk.state,'idle')
assert.ok(stopped.walk.cat.x>.05&&stopped.walk.cat.x<1.5,'interrupted at '+stopped.walk.cat.x)
const again=trip([1.5,0],{retarget:{at:1.5,to:[0,1]}})
assert.ok(Math.hypot(again.walk.cat.x,again.walk.cat.z-1)<.05&&again.selected===0,'retarget')
console.log('Trips reach six targets including a close one behind her, wait for the gait, stop on a pose change and follow a new target')

// Fingertip presses fire once, from the front, over a button.
import {createPoke} from '../public/xr-hands.js'
function presses(path){
  const p=createPoke()
  // A fingertip moving straight along the normal.
  return path.filter(([depth,over,inside])=>p.step(depth,over,inside,[0,0,depth],[0,0,1])).length
}
assert.equal(presses([[.04,1,1],[.02,1,1],[.01,1,1],[-.004,1,1],[-.01,1,1]]),1,'front press')
assert.equal(presses([[.04,1,1],[-.004,1,1],[.01,1,1],[-.004,1,1]]),1,'no second press without pulling back')
assert.equal(presses([[.04,1,1],[-.004,1,1],[.03,1,1],[-.004,1,1]]),2,'press again after pulling back')
// Across the plane beside the panel, then sideways behind a button.
assert.equal(presses([[.04,0,0],[.02,0,0],[-.03,0,0],[-.03,1,1],[-.004,1,1]]),0,'reached round the back')
// Armed in front, crossing between buttons, then behind onto one.
assert.equal(presses([[.04,1,0],[-.01,1,0],[-.004,1,1],[-.002,1,1]]),0,'slid behind onto a button')
console.log('Fingertip presses fire once from the front, not from behind or after crossing beside a button')

// A trip that starts on the walk pose wakes her and gives walk back; leaving
// mixed reality mid-trip gives back the pose she had.
{
  let selected=2,calls=[]
  const walk=createWalk({pose:()=>selected,setPose:i=>{calls.push(i);selected=i},gait:()=>1})
  Object.assign(walk.cat,{x:0,z:0,yaw:0})
  walk.go(.5,0)
  assert.deepEqual(calls,[2],'walk is selected again to wake her')
  for(let t=0;t<10&&walk.state!=='idle';t+=1/90)walk.step(1/90,[0,1.5])
  assert.equal(walk.state,'idle');assert.equal(selected,2,'walk given back')
  selected=3;calls=[]
  walk.go(1.2,0)
  for(let t=0;t<.5;t+=1/90)walk.step(1/90,[0,1.5])
  walk.stop()
  assert.deepEqual(calls,[2,3],'stop gives back the standing pose');assert.equal(walk.state,'idle')
  // A new trip while she turns back to the viewer keeps the first pose.
  selected=1
  walk.go(.4,.4)
  let again=false
  for(let t=0;t<20&&walk.state!=='idle';t+=1/90){
    walk.step(1/90,[0,1.5])
    if(walk.state==='settle'&&!again){again=true;walk.go(-.3,.2)}
  }
  assert.ok(again);assert.equal(selected,1,'pose after a trip restarted while settling')
}
console.log('Trips wake a walking cat, give walk or the earlier pose back, and survive a restart while settling')

// The palm menu with fingertip presses: only moving the fingertip toward the
// left hand presses. Turning the head, moving the whole body, or coming back
// sideways after leaving the panel does not.
import {createMenu} from '../public/xr-menu.js'
{
  const unit=v=>{const l=Math.hypot(...v);return v.map(x=>x/l)}
  const hits=[]
  const menu=createMenu({image(){},items:()=>Array.from({length:8},(_,i)=>({label:'b'+i,active:false,action:()=>hits.push(i)}))})
  const poke=createPoke()
  const palm=[-.05,1.02,-.33], head0=[0,1.3,0]
  const normal=unit(head0.map((v,i)=>v-palm[i]))
  const fingers=unit([0,1,0].map((v,i)=>v-normal[1]*normal[i]))
  const shift=(p,d)=>p.map((v,i)=>v+d[i])
  const hand=d=>({palm:shift(palm,d),normal,fingers,index:null})
  menu.update(head0,hand([0,0,0]))
  const g=menu.geometry, [cw,ch,gap]=g.cell
  // The last button, where the other cat's link sits on the cats site.
  const lx=-g.w/2+gap+3*(cw+gap)+cw/2, ly=g.h/2-gap-(ch+gap)-ch/2
  const button=(s,d=[0,0,0])=>shift(g.center.map((v,k)=>v+lx*g.x[k]+ly*g.y[k]+s*g.n[k]),d)
  const frame=(head,d,tip,left=hand(d))=>{
    menu.update(head,left)
    const t=menu.touch(tip)
    if(poke.step(t.depth,t.over,t.index>=0,tip,t.n||[0,0,1],head))menu.press(t.index)
  }
  // Fingertip 4 mm behind the button; the head moves 9 cm right and back.
  for(let k=0;k<60;k++)frame(shift(head0,[.09*Math.sin(Math.PI*k/60),0,0]),[0,0,0],button(-.004))
  // Head and both hands move 10 cm together.
  for(let k=0;k<=18;k++){const d=[.1*k/18,0,.05*k/18];frame(shift(head0,d),d,button(-.004,d))}
  for(let k=0;k<30;k++){const d=[.1,0,.05];frame(shift(head0,d),d,button(-.004,d))}
  assert.deepEqual(hits,[],'pressed without a push: '+hits)
  // Armed in front, out past the right edge, back in sideways at 1 cm.
  poke.reset()
  const out=g.x.map(v=>.2*v)
  frame(head0,[0,0,0],button(.04))
  for(let k=0;k<=10;k++)frame(head0,[0,0,0],shift(button(.04),out.map(v=>v*k/10)))
  for(let k=0;k<90;k++)frame(head0,[0,0,0],shift(button(.0108),out))
  for(let k=10;k>=0;k--)frame(head0,[0,0,0],shift(button(.0108-.003*(10-k)/10),out.map(v=>v*k/10)))
  assert.deepEqual(hits,[],'pressed on the way back in: '+hits)
  // The right hand holds still 2 cm in front while the left palm moves the
  // panel onto it, by tilting 8 degrees about the fingers or sliding 18 mm.
  poke.reset()
  const still=button(.02)
  const tilt=a=>{
    const c=Math.cos(a),s=Math.sin(a), f=fingers, k=v=>v.map((x,i)=>x*c+(f[(i+1)%3]*v[(i+2)%3]-f[(i+2)%3]*v[(i+1)%3])*s+f[i]*(f[0]*v[0]+f[1]*v[1]+f[2]*v[2])*(1-c))
    return {palm,normal:k(normal),fingers,index:null}
  }
  for(let k=0;k<=20;k++)frame(head0,[0,0,0],still,tilt(-8*Math.PI/180*k/20))
  for(let k=0;k<=20;k++)frame(head0,[0,0,0],still,tilt(8*Math.PI/180*k/20))
  for(let k=0;k<=20;k++)frame(head0,[0,0,0],still,hand(normal.map(v=>.018*v*k/20)))
  assert.deepEqual(hits,[],'the panel pressed a still fingertip: '+hits)
  // Through the gap between two buttons, across onto one, then a 2 mm wobble.
  poke.reset()
  const gapX=-g.w/2+gap+3*(cw+gap)-gap/2-lx
  const inGap=s=>button(s,g.x.map(v=>v*gapX))
  for(const s of [.025,.02,.012,.009,.006])frame(head0,[0,0,0],inGap(s))
  for(let k=0;k<=10;k++)frame(head0,[0,0,0],button(.006,g.x.map(v=>v*gapX*(1-k/10))))
  for(const s of [.007,.008,.009,.008,.007,.007])frame(head0,[0,0,0],button(s))
  assert.deepEqual(hits,[],'a wobble after crossing in a gap pressed: '+hits)
  // Palm closes in 8 mm, both hands and the head move 10 mm together and
  // wait, then the palm closes in 5 mm more: the fingertip never pushed.
  poke.reset()
  const toward=k=>normal.map(v=>v*k)
  for(let k=0;k<=8;k++)frame(head0,toward(.001*k),button(.02))
  for(let k=0;k<=10;k++){const d=toward(.008),m=g.n.map(v=>-.001*k*v);frame(shift(head0,m),shift(d,m),button(.02,m))}
  const m=g.n.map(v=>-.01*v)
  for(let k=0;k<90;k++)frame(shift(head0,m),shift(toward(.008),m),button(.02,m))
  for(let k=0;k<=5;k++)frame(shift(head0,m),shift(toward(.008+.001*k),m),button(.02,m))
  assert.deepEqual(hits,[],'a body move counted as a push: '+hits)
  // The body leans 9 mm in while the palm closes 15 mm relative to the head:
  // the right hand never moves relative to the head.
  poke.reset()
  for(let k=0;k<=30;k++){
    const lean=g.n.map(v=>-.009*v*k/30)
    frame(shift(head0,lean),shift(toward(.015*k/30),lean),button(.02,lean))
  }
  assert.deepEqual(hits,[],'leaning in with the palm pressed: '+hits)
  // Two tries in and back out, across onto the last button, then the palm.
  poke.reset()
  const fur=s=>button(s,g.x.map(v=>-(cw+gap)*v))
  for(let k=0;k<=6;k++)frame(head0,toward(.001*k),fur(.02))
  for(let r=0;r<2;r++){
    for(let k=1;k<=5;k++)frame(head0,toward(.006),fur(.02-.001*k))
    for(let k=4;k>=0;k--)frame(head0,toward(.006),fur(.02-.001*k))
  }
  for(let k=0;k<=10;k++)frame(head0,toward(.006),button(.02,g.x.map(v=>-(cw+gap)*v*(1-k/10))))
  for(let k=0;k<90;k++)frame(head0,toward(.006),button(.02))
  for(let k=1;k<=7;k++)frame(head0,toward(.006+.001*k),button(.02))
  assert.deepEqual(hits,[],'earlier tries added up: '+hits)
  // Both hands meeting halfway is still a press.
  poke.reset()
  for(let k=0;k<=22;k++)frame(head0,toward(.001*k),button(.04-.001*k))
  assert.deepEqual(hits,[7],'hands meeting halfway')
  hits.length=0
  // A real push from the front presses once.
  for(const s of [.04,.03,.02,.012,.006,-.004])frame(head0,[0,0,0],button(s))
  assert.deepEqual(hits,[7])
}
console.log('Palm menu presses need the fingertip to push in over a button: not head, body or palm movement, a sideways return or a wobble after a gap')
