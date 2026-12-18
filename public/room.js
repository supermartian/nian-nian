import {geometry} from './geometry.js'
import {sideboard} from './sideboard.js'
import {sofa} from './sofa.js'
import {basket} from './basket.js'

const {sin,cos,PI}=Math
const oak=0xcb925c, trim=0xd8ac7a, plaster=0xf1e4d5

// A folded hem, uneven pleats and a slight flare close to the floor.
function linen(g,x,z,w,folds){
  const fabric=(u,v)=>{
    const t=u*folds*2*PI+.58*cos(5.5*u+v*2.6)+.14*sin(4.5*v)
    const push=(.034+.014*(1-v))*(sin(t)+.25*sin(t*2+.7))
    const y=.014+.007*cos(t+.35)+.005*cos(u*14)+2.23*v
    return [x+(u-.5)*w*(1-.27*v)+.033*sin(3*v+.5)*(1-v),y,
      z+push+.035*cos(3.1*u)*(1-v),.97+.065*sin(t+.49)+.028*sin(2*t)]
  }
  g.surface(18*folds,19,fabric,0xfff7e7,8)
  g.surface(18*folds,2,(u,v)=>{
    const p=fabric(u,v*.018)
    p[2]+=.0009
    return p
  },0xf7eddd,8)
  g.shadow(x,z,w*.79,.16,.28)
}

function windowFrame(g,width,panels){
  const w=width/panels
  for(let i=0;i<=panels;i++){
    const x=-width*.5+w*i
    g.box(x,1.1,0,i===0||i===panels?.077:.037,2.2,.089,oak,2,.003)
    g.box(x-.005,1.11,.043,.018,2.19,.009,trim,2,.001)
  }
  g.box(0,.019,0,width,.038,.126,oak,1,.003)
  g.box(0,.041,-.012,width,.01,.078,trim,1,.002)
  g.box(0,1.052,-.016,width,.028,.044,oak,1,.002)
  g.box(0,2.2,0,width,.09,.11,trim,1)
}

// Small reading corner opposite the windows, glimpsed around the basket.
function books(g){
  const colors=[0x8c9686,0xdcb378,0xe7ddc9,0x9a5f43,0x747e79,0xbb974e,0xebe0c7,0x626c57]
  g.box(0,.27,-.106,.824,.505,.025,0x895b38,1)
  for(const x of [-.4,0,.4])g.box(x,.276,0,.024,.52,.245,oak,2,.003)
  for(const y of [.055,.299,.539])g.box(0,y,0,.83,.022,.25,trim,1,.003)
  for(let row=0;row<2;row++){
    for(const side of [-1,1]){
      let x=side*.2-.174
      if(side===1&&row===1)continue
      for(let k=0;k<11;k++){
        const width=.025+.009*sin(k*17+row)
        const h=.167+.03*cos(k*2+side+row)
        const color=colors[(k*5+row+3*side+8)%8]
        g.box(x+width*.5,.066+row*.244+h*.5,.025+.009*cos(4*k),width-.001,h,.157,color,0,.002)
        if(k%3===2)g.box(x+width*.5,.095+row*.244,.106+.009*cos(4*k),width-.002,.004,.003,0xe3d5af)
        x+=width
      }
    }
  }
  g.lathe(.217,.31,.028,[[.05,0],[.076,.03],[.08,.064],[.065,.098],[.028,.12],[.028,.145],[.024,.145],[.024,.14]],0xb4c3b2,4)
  g.shadow(.217,.028,.143,.11,.6,.311)
  g.shadow(0,0,.655,.325,.63)
}

function lantern(g){
  g.lathe(0,0,0,[[.11,0],[.116,.01],[.116,.022],[.108,.029],[0,.03]],0x805335,1)
  g.rod([0,.025,0],[0,.72,0],.014,.012,0x97663b,2)
  g.surface(48,96,(u,v)=>{
    const rib=cos(v*PI*48)
    const r=.083+.085*sin(PI*v)**.66-.002*rib
    return [r*cos(2*PI*u),.39+.38*v,r*sin(2*PI*u),1-.075*rib]
  },0xffe4ad,11)
  g.shadow(0,0,.215,.215,.57)
}

export function interior(low=false){
  const g=geometry(low)
  // Continue the flooring behind the camera-side cutaway for low, wide shots.
  // Subdivide close to the cat to limit affine texture warp. The last
  // ring extends beneath the distant scenery at the cutaway.
  const floor=t=>low&&t>0&&t<1?(t-.5)*4.5:(t-.5)*24
  g.surface(low?32:1,low?32:1,(u,v)=>[floor(u),0,floor(v)],0xffffff,7)

  // Plaster and baseboards. Make actual openings rather than painting windows.
  g.box(.695,1.21,-1.65,2.31,2.44,.1,plaster,9)
  g.box(.695,.033,-1.583,2.3,.066,.033,trim,1,.003)
  g.box(0,1.21,1.911,3.72,2.44,.1,0xeadccd,9)
  g.box(0,.033,1.842,3.64,.066,.037,oak,1,.004)
  g.box(1.85,1.21,.13,.10,2.44,3.47,plaster,9)
  g.box(1.782,.033,.13,.036,.066,3.47,trim,3,.003)
  g.box(-1.85,1.21,1.59,.10,2.44,.55,plaster,9)
  g.box(0,2.34,.12,3.76,.19,3.66,plaster,13)
  g.box(-1.135,2.325,-1.6,1.36,.25,.085,trim,1)
  g.box(-1.80,2.325,-.14,.1,.25,3.0,trim,3)
  for(const x of [-1.767,1.767])g.box(x,1.12,1.823,.071,2.24,.072,trim,2,.005)
  g.group(-1.135,0,-1.595,0,()=>{
    windowFrame(g,1.37,3)
    linen(g,.567,.103,.295,5)
  })
  g.group(-1.792,0,-.14,PI/2,()=>{
    windowFrame(g,2.94,5)
    linen(g,-1.325,.109,.351,6)
    linen(g,1.245,.103,.441,7)
  })
  // Curved garden cyclorama beyond the veranda, open above the glazing.
  g.surface(low?24:56,low?4:1,(u,v)=>{
    const a=u*PI*2
    return [3.48*sin(a),-.61+3.62*v,3.48*cos(a)]
  },0xffffff,12)

  sideboard(g)
  g.group(1.393,0,.08,-PI/2,()=>sofa(g))
  g.group(-.118,0,1.19,PI+.26,()=>basket(g))
  g.group(-1.02,0,1.69,PI,()=>books(g))
  g.group(1.372,0,1.266,0,()=>lantern(g))
  return g.finish()
}
