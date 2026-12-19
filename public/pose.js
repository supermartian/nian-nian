// Skeleton in bind-space millimetres. +X is forward; +Y is up.
// Each transform maps from the original mesh directly to the current pose.
import {smooth} from './roll.js'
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

function tail(t,rest,loaf,walk,pet,base,bodyRoll,trail,dance) {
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
    let dir=unit(add(mix(unit(lift),d,rest),mul([-.19,.095,.36],around)))
    if(bodyRoll||trail){
      // Unwind from the root, letting the tip trail the pelvis. Interpolate
      // headings, not endpoints, so the tail never contracts to a stub.
      const f=smooth(.052*i,.76+.072*i,bodyRoll?.phase||0)
      const start=Math.atan2(dir[2],dir[0])
      const end=3.23-.097*i-.37*sin(phase*.74)*i/6
      const angle=start+(end-start)*f
      const slope=min(.28,max(-.80,(24-p[1])/(length*max(1,3.5-i))))
      const y=dir[1]+(slope-dir[1])*f
      const h=sqrt(max(0,1-y*y))
      dir=[h*cos(angle),y,h*sin(angle)]
      if(trail){
        // A high tail settles directly behind the rump. Follow an arc in
        // elevation so the hooked tip can pass overhead without reversing.
        const up=unit(lift)
        const startPitch=Math.atan2(up[1],-up[0])
        const landing=sqrt(1-slope*slope)
        const endPitch=Math.atan2(slope,-cos(end)*landing)
        const elevation=startPitch+(endPitch-startPitch)*rest
        const z=up[2]*(1-rest)+sin(end)*landing*rest
        const flat=sqrt(max(0,1-z*z))
        dir=unit(mix(dir,[-cos(elevation)*flat,sin(elevation)*flat,z],trail))
      }
    }
    if(dance){
      // A low S behind the haunch, opening into a hook as the hips turn.
      const {sweep,tailArc}=dance
      const [coil,angle,bend,height]=tailArc
      const tuck=[-1,-.4,.93,1.18,1.62,1.8,2.12][i]
      const open=[1.19,1.42,1.83,2,2.26,2.48,2.63][i]
      const out=tuck+(open-tuck)*max(0,sweep)
      const yaw=out*(1-coil)+(angle+bend*i)*coil
      const fall=[-.6,-.9,-.77,-.25,.05,.04,.06][i]
      const rise=(fall+.49*max(0,sweep))*(1-coil)+(height+.13*i)*coil
      // Uncurl toward the back, keeping every link at its own length
      // even when its two endpoint directions are almost opposite.
      const f=smooth(.24+.025*i,1,dance.progress)
      if(f===1)dir=unit([-cos(yaw),rise,-sin(yaw)])
      else if(f>0){
        const start=Math.atan2(dir[2],dir[0])
        const angle=start+(PI+yaw-start)*f
        const y=dir[1]+(rise/sqrt(1+rise*rise)-dir[1])*f
        const h=sqrt(max(0,1-y*y))
        dir=[h*cos(angle),y,h*sin(angle)]
      }
    }
    const stretchTail=max(dance?.blend||0,bodyRoll?.haunch||0,trail*rest)
    const q=add(p,mul(dir,length*(1+.20*rest+.07*loaf+.1*walk-.18*stretchTail)))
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

function leg(t,j,sit,loaf,walk,body,recline,dance) {
  const front=j<2,s=j%2?-1:1
  const paw0=front?[132-5*s,0,45*s]:[-126-18*s,0,58*s]
  const heel0=front?[116-5*s,38,43*s]:[-161-6*s,59,49*s]
  const elbow0=front?[89-6*s,128,52*s]:[-94,127,52*s]
  const root0=front?[124,229,45*s]:[-124,228,44*s]
  const [slide,lift,angle] = stride(t,j), dist=walk*slide*85
  const root = body(root0)
  root[0] += dist*(front ? .28 : .13)
  root[1] += walk*lift*5
  // Blend each contact in model space before solving the bend.
  const settle=(base,seat,tuck)=>add(add(mul(base,1-sit-loaf),mul(seat,sit)),mul(tuck,loaf))
  const paw=settle([front?130-4*s:-119-4*s,0,paw0[2]],
                   front?[112+s*2,0,30*s]:[-1,0,66*s],
                   front?[110,8,30*s]:[-40,0,57*s])
  paw[0] += dist
  paw[1] += walk*(lift*(front?31:26)+Math.abs(angle)*11)-[1.72,3.20,0,3.065][j]
  paw[2] += walk*(s*((front?24:30)+9*lift)-paw0[2])
  if(front) paw[1]+=10*loaf*(1-loaf)
  let foot=pitch(angle*walk)
  // Stagger the paws so one still bears weight while the other moves.
  const reach=!dance?0:j===0?smooth(.64,.88,dance.progress):smooth(.76,1,dance.progress)
  if(reach){
    if(front){
      const [x,lift,z]=dance.paws[j]
      paw[0]+=reach*(x-paw[0])
      paw[1]+=reach*lift+8*sin(PI*reach)
      paw[2]+=reach*(z-paw[2])
      foot=compose(yaw((z-30*s)*.004*reach),pitch(-.011*lift*reach))
    }else{
      paw[0]+=dance.turning*(22+24*s*sin(4*dance.spin))
      paw[1]+=dance.turning*max(0,18*s*cos(4*dance.spin))
    }
  }
  let heel=settle(add(paw,turn(foot,sub(heel0,paw0))),
                    front?[99,38,30*s]:[-69,33,64*s],
                    front?[143,21,35*s]:[-106,31,61*s])
  if(reach){
    if(front){
      heel=mix(heel,add(paw,turn(foot,sub(heel0,paw0))),reach)
    }else{
      heel[0]+=dance.turning*22
      heel[1]+=reach*paw[1]+dance.turning*16
    }
  }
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
  if(reach){
    if(front){
      elbow[0]+=reach*(.44*(heel[0]-99)-.25*(heel[1]-38))
      elbow[1]+=reach*(.42*(heel[1]-38)+.52*dance.lift)
      elbow[2]+=reach*(.49*(heel[2]-30*s)-.4*dance.shift)
    }else{
      elbow[0]+=dance.turning*14
      elbow[1]+=dance.turning*18+.7*paw[1]*reach
    }
  }
  const k=14+4*j
  if(recline){
    relaxedLeg(t,j,s,k,front,[root0,elbow0,heel0,paw0],[root,elbow,heel,paw],recline)
    return
  }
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

// Joint targets are in the moving frame of a shoulder or hip. Solve the
// joint in that frame first, then rotate the whole chain with its parent.
// Otherwise aligning each limb in world space makes wrists invert mid-roll.
function relaxedLeg(t,j,s,k,front,origins,loaf,r){
  const {phase:p,side,back,stir}=r
  const near=side*s>0
  const pivot=front?r.rib:r.hip
  const M=front?r.chestRoll:r.hipRoll
  const f=smooth(front?.03:.21,front?.65:.99,p)
  const shift=front?back:smooth(.85,1.68,p)
  const reach=bell(p,near?.71:.89,.29)*(near?1:.58)
  const knead=back*(sin(2.43*t+2.85*j)+.39*sin(4.13*t+.63*j))*(.72+.28*sin(.93*t))
  const kick=shift*(sin(1.37*t+j*2.4)+.46*sin(2.05*t-.38*j))
  const extend=stir*bell(p,.81,.36)
  let joint,wrist,toe
  if(front){
    const stretch=reach+extend*.63
    joint=[-32+39*stretch+10*shift,-82+25*reach+8*shift,s*(59-5*shift)]
    wrist=[51+48*stretch+8*knead+(near?18:-9)*shift,-121+20*stretch+(near?3:-13)*shift+10*knead,s*(43+12*reach-6*shift)]
    // One paw curls into the chest while the upper one softly extends.
    // Move the digits with the carpus to preserve the length of the paw.
    toe=[wrist[0]+36-(near?66:3)*shift+6*knead,wrist[1]-16+(near?9:-7)*shift+5*knead,s*(34+12*reach-8*shift)]
  }else{
    joint=[65+(near?16:-48)*shift+7*kick,-66-5*shift,s*(62+13*shift)]
    wrist=[-22+(near?29:-70)*shift+9*kick,-112+9*shift+6*kick,s*(62+4*shift)]
    toe=[wrist[0]+34+(near?11:-54)*shift,wrist[1]-50+6*shift+8*kick,s*(66+3*shift)]
  }
  // Release the lower paw only as it clears the floor.
  const points=[loaf[0],...[joint,wrist,toe].map((target,i)=>{
    const v=mix(sub(loaf[i+1],pivot),target,f)
    const height=pivot[1]+turn(M,v)[1]
    const pad=front?[28,21,18][i]:[32,22,19][i]
    // The outer hind leg drapes on the floor while the other curls in.
    const drape=!front&&!near?[0,.79,1][i]*shift:0
    const raise=smooth(.04,.31,p)*(max(0,pad-height)+drape*min(0,pad-height))
    v[1]+=raise*M[1][1]
    v[2]+=raise*M[2][1]
    return add(pivot,v)
  })]
  const world=at(pivot,pivot,M)
  for(let i=0;i<4;i++){
    let axis
    if(i<2||(!front&&i===2)){
      axis=align(sub(origins[i+1],origins[i]),sub(points[i+1],points[i]))
    }else if(front){
      const bend=-1.46+(1.85+(near?-2.15:.21)*shift+.23*knead)*f
      axis=i===2?pitch(.17+.43*f-(near?1.02:.04)*shift):compose(yaw(s*(.13+(near?.35:.04)*shift)),pitch(bend))
      if(i===3)points[i][1]-=5*(1-f)
    }else axis=pitch(f*(-.56-(near?.12:1.07)*shift+.09*kick))
    write(k+i,origins[i],world(points[i]),compose(M,axis))
  }
}

function recline(t,rollState,hip,rib){
  const {phase:p,side,stir}=rollState
  const shoulder=smooth(.025,.81,p), haunch=smooth(.22,1.03,p)
  const back=smooth(.74,1.51,p), pelvis=smooth(.92,1.74,p)
  const settle=bell(p,1.46,.145)*back
  const rocking=.047*sin(1.91*t)+.024*sin(.89*t+.4)
  // Neck leads, shoulder touches down, then weight passes along the spine.
  // Keep a twist between rib cage and pelvis even at full extension.
  const ribs=1.47*shoulder+1.19*back+.104*settle+back*rocking
  const hips=1.35*haunch+pelvis*(.74+rocking+.052*sin(1.53*t))
  rib[0]+=12*shoulder+7*back
  rib[1]+=-6*shoulder+10*back+2*settle
  rib[2]-=side*(53*shoulder+66*back)
  hip[0]-=11*haunch+10*pelvis
  hip[1]+=-5*haunch+4*pelvis
  hip[2]-=side*(45*haunch+45*pelvis)
  return {phase:p,side,stir,rib,hip,back,shoulder,haunch,
          chestRoll:roll(-side*ribs),hipRoll:roll(-side*hips),twist:-side*(ribs+hips)*.5}
}

// Weights in the order sit, loaf, walk, stand. The 30 column-major
// matrices in metres are reused by the next call.
export function pose(time,weights,pet=0,lookX=0,lookY=0,rollState=null,dance=null) {
  const [sit,loaf,walk] = weights, t=time, rest=sit+loaf
  const blend=dance?.blend||0, idle=1-blend
  const breathe=x=>sin(2.27*x)+.19*sin(4.54*x-.75)
  const breath = dance?idle*breathe(t)+blend*breathe(dance.f/30):breathe(t)
  const phase=t*TAU*1.16
  const sway=walk*sin(phase)*6
  const hip=[-115+41*sit+23*loaf,231-135*sit-138*loaf+walk*4*cos(2*phase)+breath,sway]
  const rib=[112-39*sit-16*loaf,223-6*sit-132*loaf+walk*(3*cos(2*phase-.9)-5)+2*breath,-.83*sway]
  if(dance){
    hip[0]+=dance.turning*51
    hip[1]+=dance.turning*31
    hip[2]-=.25*dance.shift*blend
    rib[0]-=dance.turning*8
    rib[1]+=dance.lift*blend-19*dance.turning
    rib[2]-=dance.shift*blend
  }
  const r=rollState?.phase>0?recline(t,rollState,hip,rib):null
  const haunch=r?.haunch||0,shoulder=r?.shoulder||0
  const hips=scaled(compose(roll(.004*sway),pitch(.50*sit+.06*loaf)),1.03-.06*loaf,1.05-.04*loaf,1.07+.14*rest+.28*loaf-.37*haunch)
  const chest=scaled(compose(roll(-.005*sway),pitch(.41*sit+.068*loaf)),1.0-.075*sit,1.02-.045*sit,1.0-.036*sit+.25*loaf-.23*shoulder)
  const pelvis=r?compose(r.hipRoll,hips):hips
  write(0,hip0,hip,pelvis)
  let waist=align(sub(rib0,hip0),sub(rib,hip),1.06+.02*loaf)
  waist[1][0] += .26*sit
  waist[2][2] += .14*sit+.40*loaf*(1-haunch)
  if(r)waist=compose(waist,roll(r.twist))
  write(1,hip0,hip,waist)
  write(2,rib0,rib,r?compose(r.chestRoll,chest):chest)

  let head = add(rib,[62-25*sit-21*loaf+16*walk,
    107+16*sit-19*loaf-34*walk+1.75*sin(1.9*t)+pet*4,-1-.15*sway+3*pet*sin(3*t)])
  const pan=.24+lookX+.049*sin(t*.94)+.024*sin(1.56*t)-.15*walk+.09*pet*sin(3.1*t)
  const nod=.024+.04*sit+lookY+.033*sin(t*1.63)+.014*sin(t*.65)+walk*(.018*cos(2*phase-.5)-.105)-.03*loaf+pet*(.17+.04*sin(t*4))
  const tilt=.037*sin(t*.84)+.057*pet*sin(t*3.15)
  let orient=compose(yaw(-pan),compose(pitch(nod),compose(roll(tilt),yaw(.966))))
  let neck=compose(pitch(.27*sit+.25*nod),yaw(.36-.39*pan))
  if(dance){
    const {x,y,chin,cant,turning}=dance
    // Interpolate the joint angles around their pivots. Blending matrices
    // directly shrinks the skull as the chin lifts toward the camera.
    const lean=compose(yaw(-pan*idle),compose(pitch(nod*idle+.99*blend),roll(tilt*idle-cant*blend)))
    orient=compose(lean,compose(yaw(dance.pan*blend),compose(pitch((chin-.99)*blend),yaw(.966))))
    const eyes=turn(orient,[46.3,27.55,51.2])
    // Tuck the chin toward the pivot and counterbalance the rotating hips.
    head=mix(head,[rib[0]+31-30*turning,rib[1]+105+y-12*turning,
      -x-.55*eyes[2]+22*sin(dance.spin)],blend)
    const bend=(.27*sit+.25*nod)*idle+(.47+.15*chin)*blend
    neck=compose(yaw(-.31*dance.pan*blend),compose(pitch(bend),
      compose(roll(.36*cant*blend),yaw(.36-.39*pan*idle))))
  }
  if(r){
    const {phase:p,side,back,stir}=r
    const tip=smooth(0,.68,p),turnBack=smooth(.63,1.39,p)
    const lift=stir*bell(p,.84,.37)
    const aim=pan+(side*(.54+.24*back+.062*sin(1.57*t)+.13*lift)+lookX-pan)*tip
    const chin=nod+(.05+.18*back+.03*sin(2.23*t)+.09*pet+.5*lookY-nod)*tip
    const cant=tilt-side*(1.38*tip+.69*turnBack-.34*lift)
    head=mix(head,add(rib,[76+5*back,0,-side*(6+12*back)]),tip)
    orient=compose(yaw(-aim),compose(pitch(chin),compose(roll(cant),yaw(.966))))
    // The cheeks are asymmetric in the scan. Follow the lower side of
    // the skull rather than letting head nods lift it off the floor.
    const support=side>0?[[201,290,-43],[240,394,3],[222,385,-11]]:[[117,314,64],[133,392,72],[110,322,51]]
    const floor=max(...support.map(v=>-turn(orient,sub(v,head0))[1]))
    head[1]+=(floor+2+28*lift-head[1])*tip
    neck=compose(roll(.58*r.twist+.42*cant),compose(pitch(.25*nod-.76*tip),yaw(.36-.39*pan+.18*tip)))
  }
  write(3,mix(rib0,head0,.49),mix(rib,head,.437+.085*shoulder),scaled(neck,1.0-.07*sit,1.04,.97-.08*sit))
  write(4,head0,head,orient)
  for(let i=0;i<2;i++){
    const root=i?[221,390,8]:[145,391,66], sign=i?-1:1
    const tick=(t+2.45*i)%7.1
    const flick=idle*(.28*bell(tick,2.4,.09)+.16*bell(tick,2.66,.13))+
      (dance?blend*(.21*dance.blink+.09*sign*sin(.3*dance.f)*dance.turning):0)
    const twitch=idle*sin(2*t+2*i)+(dance?blend*sin(dance.f/15+2*i):0)
    const contact=r&&sign!==r.side?smooth(.71,1.25,r.phase)*(1-.8*r.stir*bell(r.phase,.89,.33)):0
    const spread=(.05+.022*twitch+flick+.26*pet)*(1-contact)-.56*contact
    const local=compose(yaw(-.966),compose(roll(sign*spread),compose(pitch(-.6*flick-.21*pet-.61*contact),yaw(.966))))
    write(5+i,root,at(head0,head,orient)(root),compose(orient,local))
  }
  tail(t,rest,loaf,walk,pet,at(hip0,hip,pelvis),r,rollState?.trail||0,dance)
  for(let j=0;j<4;j++)leg(t,j,sit,loaf,walk,j<2?at(rib0,rib,chest):at(hip0,hip,hips),r,dance)
  return bone
}
