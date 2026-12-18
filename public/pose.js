// Skeleton in bind-space millimetres. +X is forward; +Y is up.
// Each transform maps from the original mesh directly to the current pose.
const { sin, cos, sqrt, max, min, PI } = Math
const add = (a,b) => [a[0]+b[0],a[1]+b[1],a[2]+b[2]]
const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const mul = (v,k) => [v[0]*k,v[1]*k,v[2]*k]
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const len = a => sqrt(dot(a,a))
const unit = a => mul(a,1/max(.0001,len(a)))
const mix = (a,b,t) => add(a,mul(sub(b,a),t))
const turn = (M,v) => add(mul(M[0],v[0]),add(mul(M[1],v[1]),mul(M[2],v[2])))
const compose = (a,b) => b.map(v=>turn(a,v))
const yaw = a => [[cos(a),0,-sin(a)],[0,1,0],[sin(a),0,cos(a)]]
const pitch = a => [[cos(a),sin(a),0],[-sin(a),cos(a),0],[0,0,1]]
const roll = a => [[1,0,0],[0,cos(a),sin(a)],[0,-sin(a),cos(a)]]
const scaled = (m,x,y,z) => [mul(m[0],x),mul(m[1],y),mul(m[2],z)]
const at = (p0,p,M) => v => add(p,turn(M,sub(v,p0)))
const bell = (t,p,w) => Math.exp(-(((t-p)/w)**2))
const TAU = PI*2
const hip0 = [-115,231,0], rib0 = [112,223,0], head0 = [170,326,33]
const tail0 = [[-161,271,13],[-186,306,21],[-206,343,32],[-221,379,42],
               [-228,416,47],[-222,451,43],[-205,474,31],[-178,481,15]]
// Tail link heading in XZ and fraction of the vertical drop.
const curl = [[-.74,.58,.28],[-.12,.83,.38],[.75,.67,.25],[1,.10,.07],
              [1,.03,.01],[1,-.13,.01],[.98,-.19,0]]
const bone = new Float32Array(16*30)

function write(i,origin,dest,M) {
  const u = 16*i, t = sub(dest,turn(M,origin))
  for(let k=0;k<3;k++){
    bone[u+k] = M[0][k]
    bone[u+4+k] = M[1][k]
    bone[u+8+k] = M[2][k]
    bone[u+12+k] = t[k]*.001
  }
  bone[u+15] = 1
}

// Rotate the reference axis onto the joint line by minimal rotation,
// applying longitudinal compliance without thinning the transverse section.
function align(a,b,radius=1) {
  const u=unit(a), v=unit(b), axis=cross(u,v), inv=1/max(.0001,1+dot(u,v))
  const stretch=len(b)/len(a)-radius
  return [[1,0,0],[0,1,0],[0,0,1]].map(e=>{
    const c = cross(axis,e)
    return add(mul(add(add(e,c),mul(cross(axis,c),inv)),radius),mul(v,stretch*dot(u,e)))
  })
}
function link(i,a,b,p,q,r=1) {
  write(i,a,p,align(sub(b,a),sub(q,p),r))
}

function tail(t,rest,loaf,walk,pet,base) {
  let p=base(tail0[0])
  let frame=[[1,0,0],[0,1,0],[0,0,1]]
  // Aim the links around the outer hip during transitions. Deriving the
  // drop from the standing pelvis directly can flip the root through it.
  const drop = 84 + 29*loaf/max(rest,.001)
  const around = 4*rest*(1-rest)
  for(let i=0;i<7;i++){
    const a=tail0[i], b=tail0[i+1], length=len(sub(b,a))
    const phase=t*2.3-.47*i
    const sweep=(.23+.18*pet)*sin(phase)+.12*walk*sin(4*t-.4*i)
    const lift=mix([-.54+.14*i+.41*max(0,i-4)+.13*sin(phase),.82-.033*i,sweep],
                   [-.86+.10*cos(phase),.69-.096*i+.12*sin(phase)-.19*max(0,i-5),
                    sweep+.16*cos(.6*i)],walk)
    const [x,z,fall]=curl[i]
    const swish=(.035+.08*pet)*sin(phase)*max(0,i-3)/3
    const dy=max(-.87,-drop*fall/(length*(1.19+.07*loaf)))
    const d=mul(unit([x,0,z+swish]),sqrt(1-dy*dy))
    d[1]=dy
    const dir=unit(add(mix(unit(lift),d,rest),mul([-.19,.095,.36],around)))
    const q=add(p,mul(dir,length*(1+.20*rest+.07*loaf+.1*walk)))
    if(i>=3)q[1]=max(25,q[1])
    // Transport rotation along the chain. The original tip hooks back
    // on itself, so turning every rest segment independently to point
    // backward flips the final ring as it swings past 180 degrees.
    const axis=unit(sub(b,a))
    const tangent=unit(sub(q,p))
    frame=compose(align(turn(frame,axis),tangent),frame)
    const stretch=len(sub(q,p))/length
    const basis=frame.map((c,j)=>add(mul(c,.94),mul(tangent,(stretch-.94)*axis[j])))
    write(7+i,a,p,basis)
    p=q
  }
}

// The hind feet initiate each step a fraction before the ipsilateral front
// foot leaves its support. Stance has constant velocity in root coordinates.
function stride(t,j) {
  let u=(t*1.16+(j%2)*.5+(j>=2 ? .17 : 0))%1
  const stance=.615
  if (u<stance) return [1-2*u/stance,0,0]
  u=(u-stance)/(1-stance)
  return [u*2-1-.50*sin(TAU*u),sin(PI*u)**2,-.49*sin(PI*u)-.22*sin(TAU*u)]
}

function leg(t,j,sit,loaf,walk,body) {
  const front=j<2,s=j%2?-1:1
  const paw0=front?[132-5*s,0,45*s]:[-126-18*s,0,58*s]
  const heel0=front?[116-5*s,38,43*s]:[-161-6*s,59,49*s]
  const elbow0=front?[89-6*s,128,52*s]:[-94,127,52*s]
  const root0=front?[124,229,45*s]:[-124,228,44*s]
  const [slide,lift,angle] = stride(t,j), dist=walk*slide*70
  const root = body(root0)
  root[0] += dist*(front ? .28 : .13)
  root[1] += walk*lift*5
  // Blend each contact in model space before solving the bend.
  const settle=(base,seat,tuck)=>add(add(mul(base,1-sit-loaf),mul(seat,sit)),mul(tuck,loaf))
  const paw=settle([front?130-4*s:-119-4*s,0,paw0[2]],
                   front?[112+s*2,0,30*s]:[-1,0,66*s],
                   front?[110,8,30*s]:[-40,0,57*s])
  paw[0] += dist
  paw[1] += walk*(lift*38+Math.abs(angle)*5)-[1.72,3.20,0,3.065][j]
  paw[2] -= paw0[2]*walk*.17
  if(front) paw[1]+=10*loaf*(1-loaf)
  const foot=pitch(angle*walk)
  const heel=settle(add(paw,turn(foot,sub(heel0,paw0))),
                    front?[99,38,30*s]:[-69,33,64*s],
                    front?[143,21,35*s]:[-106,31,61*s])
  // Opposing hinge directions at the elbow and stifle.
  const delta=sub(heel,root), axis=unit(delta), d=len(delta)
  const a=len(sub(elbow0,root0)), b=len(sub(heel0,elbow0))
  const h=min(d*.94,max(.06*d,(d*d+a*a-b*b)/(2*d)))
  const pole = front?[-1,0,s*.12]:[1,0,s*.14]
  const bend=unit(sub(pole,mul(axis,dot(axis,pole))))
  // A compliant extension limit avoids a sudden knee snap at full reach.
  const gap=a*a-h*h
  const height=sqrt(8+.5*(gap+sqrt(gap*gap+420*420)))
  const elbow=settle(add(add(root,mul(axis,h)),mul(bend,height)),
                     front?[79,128,40*s]:[12,93,69*s],
                     front?[69,20,50*s]:[-15,74,74*s])
  const k=14+4*j
  link(k,root0,elbow0,root,elbow)
  link(k+1,elbow0,heel0,elbow,heel)
  // The carpus folds back under the chest, rolling the toes backward.
  // An intermediate frame keeps the wrist from collapsing between the
  // opposite forearm and paw rotations.
  if(front && loaf>0) {
    const lower=align(sub(paw0,heel0),sub(paw,heel))
    const bent=pitch(.17)
    write(k+2,heel0,heel,lower.map((v,i)=>mix(v,bent[i],loaf)))
    const toe=compose(yaw(loaf*s*.13),pitch(angle*walk-1.46*loaf))
    write(k+3,paw0,add(paw,[0,-5*loaf,0]),toe)
  } else {
    link(k+2,heel0,paw0,heel,paw)
    write(k+3,paw0,paw,foot)
  }
}

// Weights in the order sit, loaf, walk, stand. The 30 column-major
// matrices in metres are reused by the next call.
export function pose(time,weights,pet=0,lookX=0,lookY=0) {
  const [sit,loaf,walk] = weights, t=time, rest=sit+loaf
  const breath = sin(2.27*t)+.19*sin(4.54*t-.75)
  const phase=t*TAU*1.16
  const sway=walk*sin(phase)*7
  const hip=[-115+41*sit+23*loaf,231-135*sit-138*loaf+walk*4*cos(2*phase)+breath,sway]
  const rib=[112-39*sit-16*loaf,223-6*sit-132*loaf+walk*(3*cos(2*phase-.9)-5)+2*breath,-.83*sway]
  const hips=scaled(compose(roll(.004*sway),pitch(.50*sit+.06*loaf)),1.03-.06*loaf,1.05-.04*loaf,1.07+.14*rest+.28*loaf)
  const chest=scaled(compose(roll(-.005*sway),pitch(.41*sit+.068*loaf)),1.0-.075*sit,1.02-.045*sit,1.0-.036*sit+.25*loaf)
  write(0,hip0,hip,hips)
  const waist=align(sub(rib0,hip0),sub(rib,hip),1.06+.02*loaf)
  waist[1][0] += .26*sit
  waist[2][2] += .14*sit+.40*loaf
  write(1,hip0,hip,waist)
  write(2,rib0,rib,chest)

  const head = add(rib,[62-25*sit-21*loaf+16*walk,
    107+16*sit-19*loaf-22*walk+1.75*sin(1.9*t)+pet*4,-1-.42*sway+3*pet*sin(3*t)])
  const pan=.24+lookX+.049*sin(t*.94)+.024*sin(1.56*t)-.15*walk+.09*pet*sin(3.1*t)
  const nod=.024+.04*sit+lookY+.033*sin(t*1.63)+.014*sin(t*.65)+.055*walk*cos(2*phase-.5)-.03*loaf+pet*(.17+.04*sin(t*4))
  const tilt=.037*sin(t*.84)+.057*pet*sin(t*3.15)
  const orient=compose(yaw(-pan),compose(pitch(nod),compose(roll(tilt),yaw(.966))))
  const neck=compose(pitch(.27*sit+.25*nod),yaw(.36-.39*pan))
  write(3,mix(rib0,head0,.49),mix(rib,head,.437),scaled(neck,1.0-.07*sit,1.04,.97-.08*sit))
  write(4,head0,head,orient)
  for(let i=0;i<2;i++){
    const root=i?[221,390,8]:[145,391,66], sign=i?-1:1
    const tick=(t+2.45*i)%7.1
    const flick=.28*bell(tick,2.4,.09)+.16*bell(tick,2.66,.13)
    const spread=.05+.022*sin(2*t+2*i)+flick+.26*pet
    const local=compose(yaw(-.966),compose(roll(sign*spread),compose(pitch(-.6*flick-.21*pet),yaw(.966))))
    write(5+i,root,at(head0,head,orient)(root),compose(orient,local))
  }
  tail(t,rest,loaf,walk,pet,at(hip0,hip,hips))
  for(let j=0;j<4;j++)leg(t,j,sit,loaf,walk,j<2?at(rib0,rib,chest):at(hip0,hip,hips))
  return bone
}
