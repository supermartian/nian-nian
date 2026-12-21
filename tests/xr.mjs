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
