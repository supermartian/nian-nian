// Tracked hands: joint positions, which way the palm faces, and short probes
// from the fingertips and the palm for touching the fur directly.
const NAMES=['wrist','middle-finger-metacarpal',
  'index-finger-phalanx-distal','index-finger-tip','middle-finger-phalanx-distal','middle-finger-tip']
const sub=(a,b)=>a.map((v,i)=>v-b[i])
const len=a=>Math.hypot(...a)
const unit=a=>{const n=len(a);return n>1e-6?a.map(v=>v/n):null}

// Positions in `space`, or null if any joint is untracked.
export function readHand(frame,source,space){
  if(!source.hand)return null
  const at={}
  let wrist
  for(const name of NAMES){
    const joint=source.hand.get(name), pose=joint&&frame.getJointPose(joint,space)
    if(!pose)return null
    const p=pose.transform.position
    at[name]=[p.x,p.y,p.z]
    if(name==='wrist')wrist=pose.transform.matrix
  }
  // WebXR hand joints point -Z along the bone and -Y out of the palm.
  const normal=unit([-wrist[4],-wrist[5],-wrist[6]]), fingers=unit([-wrist[8],-wrist[9],-wrist[10]])
  if(!normal||!fingers)return null
  return {
    palm:at['middle-finger-metacarpal'],normal,fingers,
    index:at['index-finger-tip'],
    tips:[['index',at['index-finger-phalanx-distal'],at['index-finger-tip']],
          ['middle',at['middle-finger-phalanx-distal'],at['middle-finger-tip']]]
  }
}

// Short rays that end at a fingertip or pass through the palm both ways.
// A hit within reach of the probe point counts as touching the coat.
export const BACK=.04, REACH=.025
export function probes(hand){
  const list=[]
  for(const [name,distal,tip] of hand.tips){
    const d=unit(sub(tip,distal))
    if(d)list.push({name,point:tip,dir:d})
  }
  list.push({name:'palm',point:hand.palm,dir:hand.normal})
  list.push({name:'back',point:hand.palm,dir:hand.normal.map(v=>-v)})
  return list.map(p=>({...p,origin:p.point.map((v,i)=>v-BACK*p.dir[i])}))
}

// Fingertip poking a flat panel. It arms in front of the panel and fires once
// when it crosses the surface from the front over a button. The crossing
// uses up the arming even between buttons, and it must come back to the
// front before it can fire again. Reaching behind the panel or leaving it
// disarms it.
//
// The fingertip itself has to do most of the pushing. Each frame that the
// gap closes, the part of that closing done by the fingertip moving in,
// both in the room and relative to the head, is counted; moving the panel
// onto a still fingertip, or carrying the hands along with the body, adds
// nothing. Backing off takes back what was counted, so earlier tries do
// not add up.
export function createPoke(){
  let armed=false,prev=null,tip0=null,head0=null,finger=0,total=0
  return {
    reset(){armed=false;prev=null;tip0=head0=null},
    // depth is the tip's distance in front of the panel; over says whether it
    // is within the panel and inside whether it is over a button; tip, head
    // and n are the fingertip, the head and the panel normal. True on the
    // frame of a press.
    step(depth,over,inside,tip,n,head=[0,0,0]){
      let fire=false
      if(prev!=null&&tip0){
        const closing=prev-depth
        const along=(a,b)=>(a[0]-b[0])*n[0]+(a[1]-b[1])*n[1]+(a[2]-b[2])*n[2]
        if(closing>0){
          const pushed=Math.min(along(tip0,tip),along(tip0,tip)-along(head0,head))
          finger+=Math.max(0,Math.min(pushed,closing));total+=closing
        }else{
          total=Math.max(0,total+closing);finger=Math.min(finger,total)
        }
      }
      if(over&&depth>.015){armed=true;finger=total=0}
      if(armed&&prev!=null&&prev>=.008&&depth<.008){
        armed=false
        fire=inside&&finger>=.45*total
      }
      if(depth<0||!over)armed=false
      prev=over?depth:null
      tip0=over?tip:null;head0=over?head:null
      return fire
    }
  }
}
