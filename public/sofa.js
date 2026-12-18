// Two-seat oak frame. Local +Z is the front apron, dimensions in metres.
const {sin,cos,PI,exp} = Math
const tau = 2*PI
const fade = a => (a=Math.max(0,Math.min(1,a)), a*a*(3-2*a))
const bell = a => exp(-a*a)
const oak = 0xc29160, honey = 0xd4ab78, linen = 0xf2e6cf

// Follow the perimeter counterclockwise. Straight panels and quarter-circle
// corners receive separate samples, even on the thin front of a cushion.
function rim(u,w,h,r) {
  const side = Math.min(3,Math.floor(u*4))
  const q = (u*4-side)*1.6
  const a = Math.min(q,1)*2-1
  const b = Math.max(0,q-1)*PI/.6/2
  const x = a*((side%2?h:w)-r)+r*sin(b)
  const y = -((side%2?w:h)-r)-r*cos(b)
  return [[x,y],[-y,x],[-x,-y],[y,-x]][side]
}

// Each row is loft, inset in millimetres, plan scale and hem shading.
// The tight reversal just inside the upper edge rolls a cord into the seam.
const cushion = [
  [-1,0,.0001,.72],[-.96,0,.74,.76],[-.90,21,1,.76],[-.815,10,1,.76],
  [-.75,7,1,.65],[-.73,3,1,.93],[-.695,2,1,.98],[-.665,5,1,.74],
  [-.51,3,1,.88],[-.17,1,1,.97],[.20,0,1,1],[.52,2,1,.99],
  [.66,5,1,.75],[.695,3,1,.94],[.735,3.6,1,1],[.76,7,1,.78],
  [.84,13,1,.97],[.91,26,1,1],[.96,15,.77,1],[.995,8,.41,1],[1,0,.0001,1]
]

function upholstery(g,side,seat) {
  const w=.328, h=seat ? .314 : .186, depth=seat ? .073 : .087
  const lean=seat?PI/2:.169+.012*side
  const y0=seat ? .219 : .452, z0=seat ? .019 : -.209
  g.surface(64,cushion.length-1,(u,v)=>{
    const [lift,inset,scale,value]=cushion[Math.round(v*(cushion.length-1))]
    const [a,b]=rim(u,w-inset*.001,h-inset*.001,.042)
    const x=a*scale, y=b*scale
    const edge=fade((scale-.47)/.53)
    const phase=37*x+21*y+side*2
    const ripple=.0022*sin(phase)+.0015*sin(81*x-57*y+side)
    const tuck=bell((x+.24*side+.18*y)/.024)+.7*bell((x-.17*side-.41*y)/.018)
    const z=depth*lift+edge*(ripple-.005*tuck)
    const sag=seat?0:.006*sin(x*6-1.1*side)+.003*cos(15*x+side)
    const scallop=edge*(.0025*sin(phase*.61)-.004*tuck)
    const across=x+.002*edge*sin(29*y+side)+side*.328
    const height=y+scallop+sag
    // Seat-to-back contact and the narrow valley between the two pads.
    const joint=fade((-x*side-.262)/.065)
    const occlusion=seat?fade((y-.048)/.13):fade((-y-.102)/.09)
    const pillow=bell((across-.46*side)/.179)*bell((y-(seat ? .022 : -.072))/(seat ? .089 : .141))
    const throwShade=seat?fade((across-.145)/.092)*fade((.624-across)/.081):0
    const shade=value*(1-.19*joint-.23*occlusion-.035*tuck-.20*pillow-.085*throwShade)
    return [across,y0+height*cos(lean)+z*sin(lean),z0-height*sin(lean)+z*cos(lean),shade]
  },seat?linen:0xeee1ca,5)
}

// Pinched corners and a central crown, with slack near the lower seam.
function pillow(g,x,y,z,w,h,d,yaw,lean,roll,color,trim) {
  g.group(x,y,z,yaw,()=>{
    function point(a,b,face) {
      const crown=Math.pow(Math.max(0,(1-a*a)*(1-b*b)),.53)
      const tuck=bell((a-.79+.125*b)/.074)+bell((a+.72-.16*b)/.091)
      const fold=.009*sin(8*a+4*b)*b*b-.011*tuck*(.47+.53*b*b)
      const pinch=.037*(a*b)**10
      const px=w*a*(.89+.11*b*b-pinch)+.006*sin(5*b+.4)*a*a
      const py=h*b*(.90+.10*a*a-pinch)-.006*sin(5*a-1.4)*b*b
      const pz=d*face*crown+fold+.009*a*b
      const X=px*cos(roll)-py*sin(roll), Y=px*sin(roll)+py*cos(roll)
      const shade=(.88+.12*crown-.057*tuck)*(1-.18*fade((-b-.65)/.35))
      return [X,Y*cos(lean)+pz*sin(lean),pz*cos(lean)-Y*sin(lean),shade]
    }
    for(const face of [-1,1]){
      g.surface(26,20,(u,v)=>point((u*2-1)*face,v*2-1,face),color,5)
    }
    // A contrasting fabric welt follows all four seams through the folds.
    for(let side=0;side<4;side++){
      g.surface(side%2?20:26,5,(u,v)=>{
        const t=2*u-1
        const [a,b]=[ [t,-1],[1,t],[-t,1],[-1,-t] ][side]
        const [px,py,pz]=point(a,b,0)
        const r=.0027*cos(tau*v)
        return [px+(side%2?a*r:0),py+(side%2?0:b*r),pz+.0027*sin(tau*v)]
      },trim,5)
    }
  })
}

// A folded throw passes from beneath the smaller pillow over the seat lip.
// Its crosswise flutes rotate from vertical to horizontal around that edge.
function throwBlanket(g) {
  const cream=0xecdbc0, stripe=0xad8d68
  function drape(u,v) {
    const skew=.012*sin(7*u)+.007*sin(19*u-.9)
    const s=v*(.56+skew+.026*u)
    const x=.174+.374*u+.057*(1-v)+.013*sin(6*v+2*u)
    const fold=sin(tau*(3.4*u+.095*cos(v*4)))+.48*sin(tau*(6.6*u-.2*v))
    const ripple=.002*sin(59*u-7*v)+(.004+.008*v)*fold
    const edge=.008*bell((u-.048)/.043)+.006*bell((u-.942)/.04)
    const a=Math.max(0,Math.min(PI/2,(s-.324)/.065))
    // Limit the inward flute at the bend so the seat welt cannot poke
    // through. Below the bend the knit hangs free in deeper folds.
    const r=.067+.009*Math.tanh(ripple/.009)+edge
    const top=Math.max(0,.324-s), hanging=Math.max(0,s-.324-.065*PI/2)
    const y=.239+r*cos(a)-hanging+skew*.4*fade(hanging/.115)
    const z=.278+r*sin(a)-top+.012*v*v+ripple*.56*fade(hanging/.103)
    const shade=.96+.038*fold-.10*fade((.08-v)/.08)
    return [x,y,z,shade]
  }
  const bands=[[0,.77,24,cream],[.77,.786,1,stripe],[.786,.816,1,cream],
               [.816,.856,2,0xc5a27c],[.856,.875,1,cream],[.875,.889,1,stripe],
               [.889,1,4,cream]]
  for(const [start,end,count,color] of bands){
    g.surface(48,count,(u,v)=>drape(u,end-(end-start)*v),color,5)
  }
  for(const u of [0,1]){
    g.surface(4,32,(s,v)=>{
      const [x,y,z]=drape(u,v)
      return [x+.0034*cos(tau*s),y+.0034*sin(tau*s),z+.003*sin(tau*s)]
    },cream,5)
  }
  for(let i=0;i<31;i++){
    const [x,y,z]=drape((i+.5)/31,1)
    const swing=.007*cos(i*2.8), drop=.056+.008*sin(i*3.7)
    const knot=[x+swing*.4,y-.012,z+.002]
    g.rod([x,y+.002,z],knot,.0027,.0041,cream,5,5)
    for(const sign of [-1,1]){
      g.rod(knot,[x+swing+sign*.0037,y-drop,z+.005*sin(i*2+sign)],
        .00255,.0017,sign===1?cream:0xdfcba9,5,5)
    }
  }
}

function frame(g) {
  g.shadow(0,.012,.934,.512,.42)
  g.shadow(0,.012,.79,.404,.37)
  g.box(0,.126,0,1.41,.05,.602,oak,1,.008)
  g.box(0,.153,.006,1.323,.013,.594,0x987257,1)
  for(const side of [-1,1]){
    for(const end of [-1,1]){
      const x=side*.652,z=end*.26
      g.rod([x,.005,z],[x*.969,.116,.922*z],.016,.026,oak,2,12)
      g.shadow(x,z,.067,.058,.56)
      g.rod([x,0,z],[x,.006,z],.016,.016,0x896245,2,12)
    }
    const x=.693*side
    g.box(x,.241,.241,.041,.266,.049,oak,2,.006)
    g.box(x,.333,-.265,.042,.436,.049,oak,2,.006)
    g.box(x,.391,-.006,.074,.034,.609,honey,3,.011)
    // Raked spindles are set into a small rail under the arm. The turned
    // shoulders conceal the sockets, as on the splayed feet.
    g.box(x,.368,-.009,.024,.019,.469,oak,3,.003)
    for(const z of [-.119,.004,.127]){
      g.rod([x,.149,z],[x,.362,z-.027],.0092,.0074,0xcba06d,2,12)
      g.lathe(x,.15,z,[[.011,0],[.011,.003],[.009,.008]],0xb78955,2,12)
    }
    for(const y of [.134,.363]){
      for(const z of [.241,-.265]){
        g.rod([x+.019*side,y,z],[x+.0217*side,y,z],.0058,.0055,0x92653e,1,10)
        g.rod([x+.0217*side,y,z],[x+.0219*side,y,z],.0055,0,0xa77448,1,10)
      }
    }
  }
  for(const y of [.327,.517]){
    g.box(0,y,-.307,1.393,.064,.031,oak,1,.005)
  }
}

export function sofa(g) {
  frame(g)
  for(const side of [-1,1]){
    upholstery(g,side,true)
    upholstery(g,side,false)
  }
  throwBlanket(g)
  pillow(g,-.467,.428,-.043,.176,.175,.084,.21,.39,-.115,0x9db2ae,0xc7d2c6)
  pillow(g,.452,.396,-.037,.176,.124,.078,-.15,.38,.105,0xd6a36c,0xecc897)
}
