// Local +Z is the opening. Pattern and cross-section measurements are in mm.
const {sin, cos, PI, exp, max, hypot} = Math
const tau = 2*PI
const mm = (x,y,z,light=1) => [x*.001,y*.001,z*.001,light]
const bell = t => exp(-t*t)

export function basket(g) {
  const stakes = 48
  const rim = t => 169 - 64*cos(t) - 49*max(cos(t),0)**4
  const pitch = t => 14 - 1.65*cos(t)
  function wall(t,y,d,light) {
    const v = (y-9)/(rim(t)-9)
    const flare = v + .24*sin(PI*v)
    return mm((288+23*flare+d)*sin(t),y,(192+24*flare+d)*cos(t),light)
  }

  g.shadow(0,.006,.372,.253,.23)
  g.shadow(0,.004,.318,.221,.46)
  g.surface(48,1,(u,v) => mm(288*(1-.999*v)*sin(u*tau),8,192*(1-.999*v)*cos(u*tau)),0x724421)
  // Recessed backing visible only in the interstices of the willow.
  g.surface(72,3,(u,v) => {
    const t = tau*u
    return wall(t,9+(rim(t)-9)*v,0,.72+.28*v)
  },0x80512d)

  for(let k=0;k<stakes;k++){
    const angle = k*tau/stakes
    g.surface(6,4,(u,v) => {
      const a = (u-1/3)*tau
      const t = angle+.029*sin(a)+.004*sin(angle*7+v*3)
      return wall(t,8+(rim(t)-8)*v,5.4*cos(a),.76+.17*sin(PI*v)+.05*sin(k*15))
    },0xbb8247)
  }

  // Above the entrance, terminate each course inside the rolled edge.
  // A half-wave per stake swaps over and under on alternating courses.
  const willow = [0xce9657,0xdbac70,0xd4a064,0xc99254,0xd8a86b,0xe1b478]
  for(let row=0;row<14;row++){
    let lo=0, hi=PI
    for(let i=0;i<12;i++){
      const t=(lo+hi)*.5
      if (9+(row+.35)*pitch(t)>rim(t)) lo=t
      else hi=t
    }
    const span=tau-2*lo
    g.surface(Math.ceil(stakes*2*span/tau),6,(u,v)=>{
      const t=(lo || PI)+span*u, a=tau*(v-1/3)
      const weave=cos(t*stakes*.5 + PI*row)
      const height=9+(row+.5+.535*sin(a))*pitch(t)+.78*sin(t*5+row*1.9)
      const dye=.95+.041*sin(t*8+row)-.14*sin(a)**2+.063*weave*cos(a)
      return wall(t,height,5*weave+4.3*cos(a),dye*(row===0 ? .82 : 1))
    },willow[row%willow.length])
  }

  // Twin twisted reeds on the lip and a tighter binding at the foot.
  for(const top of [false,true]){
    g.surface(top?192:96,top?8:6,(u,v)=>{
      const t=u*tau+PI, a=tau*(v-.25)
      const twist=cos(2*a-t*(top?48:24))
      const r=top?12.2+1.35*twist:8.1+.5*twist
      const [x,y,z]=wall(t,top?rim(t):8.7,r*cos(a),1)
      return [x,y+.001*r*sin(a),z,(top ? .94 : .80)+.09*twist+.05*sin(a)]
    },top?0xe1af72:0xbb8043)
  }

  // The loose filling sits high around a shallow, compressed centre.
  function pad(t,a,edge=0,lift=0){
    const r=cos(a)
    const fold=17*t+1.36*sin(7*t)+3.3*r
    const tuck=r*((1+cos(fold))*.5)**5 * bell((a-.53)/.58)
    const puff=sin(5*t+2*r)+.51*cos(9*t-1.2*r)+.36*sin(12*t)
    const slack=r*(1+.013*puff-.022*tuck)
    const y=93+49*sin(a)-57*bell(r/.52)+4.3*r*r*puff-10*tuck+lift
    const depth=199+10*max(cos(t),0)**4
    return mm((287*slack+edge)*sin(t),y,(depth*slack+edge)*cos(t),
      1-.16*tuck-.14*r**5+.017*r*puff-.29*max(-sin(a),0))
  }
  g.surface(88,12,(u,v)=>pad(tau*u,-1.02+v*(PI*.5+1.0199)),0xffedce,5)
  g.surface(88,4,(u,v)=>pad(tau*u,.18,2.2*cos(tau*v),2.2*sin(tau*v)),0xe5cba6,5)
  yarn(g)
}

function yarn(g) {
  g.shadow(-.392,.2,.069,.055,.25)
  g.shadow(-.39,.201,.038,.032,.49)
  g.surface(18,20,(u,v)=>{
    const a=-tau*u, b=(v-.5)*(PI-.0001)
    const ridge=sin(10*PI*v)**2
    const r=40.45+.85*ridge
    return mm(-390+r*sin(b),45+r*cos(b)*sin(a),200+r*cos(b)*cos(a),.76+.22*ridge)
  },0x356760,5)
  // Successive windings cross at different angles. Each band has five
  // raised strands resting slightly above the preceding layer.
  const skein=[[-1.39,-.32,0x3f7870],[.33,-.49,0x477f76],
               [1.08,.14,0x3c726b],[-.18,.31,0x51897d]]
  skein.forEach(([roll,tilt,color],i)=>{
    g.surface(20,10,(u,v)=>{
      const a=tau*u, b=(v-.5)*.61+.037*sin(a*3+i)
      const ridge=sin(5*PI*v)**2
      const r=41.45+i*1.12+.70*ridge
      const x=sin(a)*cos(b), y=sin(b), z=cos(a)*cos(b)
      const h=y*cos(tilt)-z*sin(tilt)
      return mm(-390+r*(x*cos(roll)-h*sin(roll)),45+r*(h*cos(roll)+x*sin(roll)),
        200+r*(z*cos(tilt)+y*sin(tilt)),.73+.29*ridge)
    },color,5)
  })

  // A short loose curl rests on the floor, emerging below the last winding.
  g.surface(48,5,(u,v)=>{
    const a=tau*(1.23*u-.28), b=tau*v
    const x=-392+146*u+28*sin(a), z=213+62*u-24*cos(a)
    const dx=146+28*tau*1.23*cos(a), dz=62+24*tau*1.23*sin(a)
    const d=2.1*cos(b)/hypot(dx,dz)
    return mm(x-d*dz,2.12+2.1*sin(b)+28*max(0,1-u*4)**2,z+d*dx,.92+.08*cos(tau*u*19))
  },0x477d77,5)
}
