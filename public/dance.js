import {smooth} from './roll.js'

// The reference has 212 frames at 30 Hz. Interpolate in source-frame time,
// independently of the display's refresh rate and the scene's idle clock.
export const duration=212/30
const rad=Math.PI/180
const {sin,cos,min,max}=Math

// Shape-preserving cubic tangents give soft reversals but keep held keys
// fixed (a planted foot must never slide between two identical positions).
function sample(keys,f){
  let i=0
  while(i<keys.length-2&&keys[i+1][0]<f)i++
  const a=keys[max(i-1,0)],b=keys[i],c=keys[i+1],d=keys[min(i+2,keys.length-1)]
  const span=c[0]-b[0],u=max(0,min(1,(f-b[0])/span))
  function tangent(p,q,r,j){
    const x=(q[j]-p[j])/(q[0]-p[0]||1),y=(r[j]-q[j])/(r[0]-q[0]||1)
    return x*y>0?2*x*y/(x+y):0
  }
  return b.slice(1).map((x,k)=>{
    const j=k+1
    return x+(c[j]-x)*u*u*(3-2*u)+span*u*(1-u)*((1-u)*tangent(a,b,c,j)-u*tangent(b,c,d,j))
  })
}

// Frame, horizontal and vertical head displacement (mm), yaw, chin lift,
// ear-to-ear tilt (degrees in the camera plane), lid closure. The first
// phrase holds eye contact. The head spots the turn before the shoulders.
const portrait=[
  [0,0,0,0,47,-12,0],[6,2,3,1,50,-8,0],[14,0,-2,0,47,-7,0],
  [20,-1,-1,-2,47,-5,0],[25,-3,-4,-2,46,-5,0],[30,-2,5,1,52,-4,0],
  [39,-1,6,1,52,-3,0],[45,-1,3,0,50,-3,0],[48,-2,-2,0,44,0,.05],
  [51,0,-9,4,37,3,.49],[55,-4,-4,13,38,11,.61],[60,-10,-8,8,39,6,.60],
  [64,-14,-5,-2,42,8,.57],[67,-14,0,-6,45,15,.44],[71,-6,4,-10,49,20,.34],
  [75,-11,5,-12,51,16,.11],[78,-14,6,-22,52,2,0],[81,-14,4,-22,50,-7,0],
  [85,-11,0,-18,48,-6,0],[88,-14,7,-15,52,4,0],[91,-19,6,-8,53,16,.03],
  [95,-17,0,-7,49,16,.03],[100,-22,-5,-6,46,17,.07],
  [105,-17,-4,-4,41,5,.31],[108,-13,-8,-6,39,0,.18],
  [111,-7,-1,-15,45,-19,.06],[114,-6,3,-14,50,-23,.28],
  [117,-8,4,-14,51,-20,.67],[120,-7,3,-10,50,-13,.62],
  [122,-4,-3,0,47,-7,.44],[125,6,-10,11,42,-13,.25],[128,4,-9,8,42,-13,.21],
  [131,-4,-10,-2,37,-4,.35],[133,-7,-6,-17,41,2,.4],
  [135,-4,5,-27,42,5,.18],[138,0,7,-22,37,2,.05],[141,0,7,-19,35,0,.04],
  [144,0,8,-24,40,-3,.08],[147,1,3,-22,44,-5,.16],[150,5,-3,-5,45,-14,.14],
  [153,2,1,0,47,-8,.06],[156,0,0,-6,47,-9,0],[160,-1,-3,-10,46,-22,0],
  [164,-3,-2,-6,46,-11,0],[167,-4,2,2,48,0,0],[171,-3,-2,10,44,11,.07],
  [175,-5,0,5,47,9,.11],[179,-14,6,-3,50,12,0],[185,-5,3,-7,51,23,0],
  [189,-7,4,-12,53,18,0],[192,-12,4,-20,52,0,0],[196,-15,3,-23,50,-7,0],
  [200,-13,-1,-21,47,-6,0],[204,-13,-1,-15,48,3,.03],[208,-11,0,-9,48,7,.07],
  [212,0,0,0,47,-12,0]
]

// Frame, jaw opening, cheek lift, eye squeeze. Follow the paw contacts
// of this score. The eyes reopen before the smile fades on the head tilt.
const smiles=[
  [0,0,0,0],[3,.47,.12,0],[8,.67,.27,0],[13,.58,.26,0],[17,.07,.08,0],[20,0,0,0],
  [45,0,0,0],[48,.10,.18,.04],[51,.47,.71,.78],[53,.84,.94,1],
  [58,1,1,1],[63,.85,.97,1],[69,.97,1,1],[72,.90,.94,.96],[75,.84,.83,.42],
  [79,.79,.72,0],[84,.66,.60,0],[90,.78,.71,0],[98,.71,.59,0],
  [103,.26,.23,0],[106,.18,.12,0],[110,.56,.46,.02],
  [113,.90,.91,.72],[115,.97,1,1],[118,.72,.98,1],[121,.14,.59,.89],
  [125,.04,.08,.04],[129,0,0,0],[148,0,0,0],[154,.20,.08,0],
  [161,.16,.09,0],[166,.25,.18,.07],[170,.54,.74,.78],[173,.79,.98,1],
  [176,.87,1,1],[180,.48,.79,.88],[184,.20,.29,.20],[188,.38,.27,0],
  [194,.54,.41,0],[199,.32,.28,0],[206,0,0,0],[212,0,0,0]
]

// Lateral transfer of the rib cage, vertical bounce, tail sweep and
// unwrapped rotation. A single turn takes just over half a second.
const body=[
  [0,11,0,0,0],[46,11,0,0,0],[51,0,-6,.03,0],[56,-17,1,.38,0],
  [60,-15,-8,.56,0],[65,-12,0,1,0],[71,-14,-4,.78,0],[80,0,1,.12,0],
  [85,1,-3,.06,0],[90,-6,2,.17,0],[96,-13,0,.28,0],[101,-12,-5,.4,0],
  [108,-5,1,.67,0],[111,4,2,.86,0],[115,7,-4,.65,0],[119,4,1,.26,0],
  [126,2,-6,.05,0],[131,0,-8,.06,0],[133,1,-3,.1,-6],[135,1,6,.3,-40],
  [137,0,10,.35,-76],[140,0,14,.2,-154],[142,0,13,.08,-199],
  [145,0,9,0,-254],[148,0,7,0,-314],[151,2,0,-.8,-356],
  [153,8,1,0,-360],[157,11,-1,0,-360],[161,10,-5,.44,-360],
  [166,-1,1,.86,-360],[171,-14,-1,.66,-360],[175,-13,-6,.15,-360],
  [181,-15,2,.38,-360],[187,-12,-4,.15,-360],[194,-1,3,.02,-360],
  [198,1,-4,.03,-360],[204,-4,0,.06,-360],[212,11,0,0,-360]
]

// Unwind before the pivot. The tip lags the hips, traces the outside
// semicircle, then coils back out of sight. Frame, blend, base yaw,
// change of yaw per segment, initial slope.
const curl=[
  [124,0,1.9,-.47,-.72],[132,1,2.15,-.53,-.85],
  [135,1,1.55,-.55,-.82],[138,1,.72,-.61,-.76],
  [141,1,-.78,-.51,-.66],[144,1,-1.19,-.48,-.51],
  [147,1,-.84,-.46,-.53],[150,1,-.19,-.51,-.62],
  [153,1,.21,-.61,-.83],[158,1,1.64,-.65,-.8],
  [165,0,1.88,-.54,-.81]
]

// Toe targets in millimetres, forward/height/left in the cat's frame.
// The outside foot reaches while the other supports the chest.
const left=[
  [0,114,0,55],[45,114,0,55],[48,109,19,47],[51,111,0,36],
  [65,111,0,36],[67,146,37,55],[69,179,0,93],[72,179,0,93],
  [76,151,27,53],[80,130,0,32],[103,130,0,32],[107,116,26,39],
  [112,95,0,118],[115,95,0,118],[119,116,32,51],[121,119,0,26],
  [132,119,0,26],[136,104,0,21],[140,107,25,26],[144,115,0,23],
  [149,115,0,23],[154,128,27,52],[158,139,0,77],[161,139,0,77],
  [165,115,20,38],[168,113,0,34],[182,113,0,34],[184,151,39,58],
  [186,180,0,90],[190,180,0,90],[194,132,19,51],[197,131,0,42],
  [202,131,0,42],[205,112,18,44],[208,114,0,55],[212,114,0,55]
]
const right=[
  [0,111,0,-43],[48,111,0,-43],[53,128,39,-45],[58,159,0,-87],[61,159,0,-87],
  [64,131,31,-26],[67,119,0,-11],[74,119,0,-11],[79,150,27,0],
  [82,149,0,-3],[85,149,0,-3],[86,146,13,-1],[88,153,0,5],
  [91,153,0,5],[94,119,35,-38],[98,110,0,-78],[101,110,0,-78],
  [104,116,21,-26],[107,120,0,-18],[132,120,0,-18],[136,107,28,-24],
  [140,111,0,-23],[144,117,26,-26],[148,114,0,-25],[151,114,0,-25],
  [155,107,15,-44],[158,112,0,-49],[166,112,0,-49],[171,130,34,-58],
  [174,159,0,-87],[176,159,0,-87],[180,129,24,-32],[182,117,0,-13],
  [190,117,0,-13],[194,139,23,0],[197,142,0,12],[200,142,0,12],
  [204,104,25,-35],[207,111,0,-43],[212,111,0,-43]
]

// First visible source frame, screen-space centre (414 x 270), ray angle.
export const flashes=[
  [0,315,116,34],[58,248,205,31],[69,160,216,42],[87,204,205,23],
  [98,242,184,4],[112,152,176,11],[158,170,196,-19],[174,248,206,32],
  [186,164,216,40],[196,194,198,5]
]
export function danceAt(seconds,progress=1){
  const f=(seconds%duration)*30
  const [x,y,pan,chin,cant,lids]=sample(portrait,f)
  const [jaw,cheek,squeeze]=sample(smiles,f)
  const blink=lids+(1-lids)*squeeze
  const [shift,lift,sweep,angle]=sample(body,f)
  const spin=angle*rad
  const turning=sin(-spin/2)
  const paws=[sample(left,f),sample(right,f)]
  const flash=progress===1&&flashes.find(([start])=>f>=start&&f<start+9)
  // Plant the haunches before placing the forepaws for the first step.
  const seat=smooth(0,.64,progress)
  const blend=smooth(.24,1,progress),view=smooth(0,1,progress)
  return {progress,seat,blend,view,f,x,y,pan:pan*rad,chin:(chin+6+10*jaw)*rad,cant:cant*rad,blink,shift,lift,sweep,spin,
    smile:[jaw*blend,cheek*blend,squeeze*blend],
    turning,paws,tailArc:sample(curl,f),flash:flash&&[flash[1],flash[2],f-flash[0]+(flash[0]===0?2:0),flash[3]*rad],
    expression:[blend,1-.38*blink,-.40*pan*rad*blend,(.035+.12*blink)*blend]}
}

export const danceView={yaw:0,tilt:1.16,zoom:1}

// Reversing an entrance or exit keeps the same place in the movement.
export class DanceTransition {
  selected=false
  progress=0
  phase=0
  get locked(){return this.selected||this.progress>0}
  get playing(){return this.selected&&this.progress===1}
  step(dt,reduced){
    if(!this.selected&&this.phase>131/30&&this.phase<153/30){
      // Let the feet complete their pivot before moving the camera back.
      this.phase=min(153/30,this.phase+dt)
      return
    }
    const step=dt/(reduced?.22:1.05)
    this.progress=this.selected?min(1,this.progress+step):max(0,this.progress-step)
    if(!this.progress)this.phase=0
  }
}

// Orbit around a moving point of interest. Interpolating the two eye
// positions directly would send the camera through the cat on rear views.
export function danceCamera(u,d,w,h,fit,shift){
  const t=d.view,b=1-t
  const stageSlope=.445*max(.8/fit,.88*h/w)
  const target=[.096,.20,0]
  let yaw=danceView.yaw,tilt=danceView.tilt,range=.514,size=stageSlope
  shift-=.112
  if(b>0){
    yaw+=b*Math.atan2(u.front[2],u.front[0])
    tilt+=b*(Math.asin(u.front[1])-tilt)
    for(let i=0;i<3;i++)target[i]+=b*(u.eye[i]-u.front[i]*u.focusDepth-target[i])
    // Interpolate projected scale and distance in log space. A zoomed
    // close-up then pulls out evenly as the lens widens for the dance.
    range*=Math.pow(u.focusDepth/range,b)
    size*=Math.pow(u.lens[1]/size,b)
    shift+=b*(u.lens[2]-shift)
  }
  const c=cos(yaw),s=sin(yaw),v=sin(tilt),a=cos(tilt)
  u.front=[c*a,v,s*a]
  u.up=[-c*v,a,-s*v]
  u.right=[s,0,-c]
  u.eye=target.map((x,i)=>x+range*u.front[i])
  u.lens=[size*w/h,size,shift,2*size/h]
  u.focusDepth=range
  if(!d.flash){u.spark=null;return}
  // The shot is locked during playback. Convert the 414 x 270 reference
  // directly to the fitted viewport, preserving square pixels.
  const [px,py,age,angle]=d.flash
  const sx=size*w/h/.445,sy=size/.445
  u.spark=[.5+(px-207)/(270*sx),.5+.5*shift+(135-py)/(270*sy),age,angle]
  u.flare=[sx,sy,1]
}
