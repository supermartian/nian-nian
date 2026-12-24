// Where the cat stands on the real floor, and walking her somewhere else.
// Floor coordinates are the session's local-floor space. The model faces +X;
// a yaw of a turns it to (cos a, 0, -sin a).

// The walk cycle (pose.js stride) runs at 1.16 Hz and keeps a paw planted
// for 0.615 of it while the paw slides 170 mm back. Moving the body at this
// speed, scaled by the visible walk weight, keeps planted paws still.
export const SPEED=.17*1.16/.615
const TURN=1.6, AIM=.35, ARRIVE=.05, FACE=.05
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const clamp=(x,m)=>Math.max(-m,Math.min(m,x))

// pose(), setPose(i) and gait() come from the app: the selected pose (null
// while dancing), selecting one, and the walk weight actually drawn.
export function createWalk({pose,setPose,gait}){
  const cat={x:0,z:-.9,yaw:Math.PI/2}
  let nav=null

  function bearing(x,z){return Math.atan2(-(z-cat.z),x-cat.x)}
  function turn(target,dt,rate=TURN){
    const err=wrap(target-cat.yaw)
    cat.yaw=wrap(cat.yaw+clamp(err,rate*dt))
    return Math.abs(err)
  }
  return {
    cat,
    get state(){return nav?nav.phase:'idle'},
    get target(){return nav&&nav.phase!=='settle'?[nav.x,nav.z]:null},
    // Sit her `distance` in front of a viewer at (x,z) looking along (fx,fz).
    place(x,z,fx,fz,distance=.9){
      const len=Math.hypot(fx,fz)||1
      this.stop()
      cat.x=x+fx/len*distance;cat.z=z+fz/len*distance
      cat.yaw=bearing(x,z)
    },
    go(x,z){
      if(Math.hypot(x-cat.x,z-cat.z)<ARRIVE)return
      // Keep the pose she had before the first leg of a trip, unless another
      // was just chosen; after a dance there is none, so she sits. Selecting walk again also wakes her from
      // a belly roll when walk was already chosen.
      const prev=nav&&nav.phase!=='settle'&&pose()===2?nav.prev:pose()
      nav={x,z,prev:prev??0,phase:'move'}
      setPose(2)
    },
    // Advance by dt. viewer is [x,z] of the head, to face at the end.
    step(dt,viewer){
      if(!nav)return
      if(nav.phase==='settle'){
        if(turn(bearing(...viewer),dt)<FACE)nav=null
        return
      }
      // Choosing another pose or the dance ends the trip where she is.
      if(pose()!==2){nav=null;return}
      const dx=nav.x-cat.x, dz=nav.z-cat.z, dist=Math.hypot(dx,dz)
      if(dist<ARRIVE){
        nav.phase='settle'
        setPose(nav.prev)
        return
      }
      // Turn on the spot until roughly facing the target, then walk. The
      // last step stops on the target instead of circling it. Turning speeds
      // up with the gait and stepping follows it, so she neither spins nor
      // slides while still lying or sitting.
      const w=gait()
      if(turn(bearing(nav.x,nav.z),dt,TURN*Math.min(1,w/.3))>AIM)return
      const step=Math.min(SPEED*w*dt,dist)
      cat.x+=Math.cos(cat.yaw)*step
      cat.z-=Math.sin(cat.yaw)*step
    },
    // Leaving mixed reality or recentring ends a trip: give back her pose.
    stop(){
      if(nav&&nav.phase!=='settle'&&pose()===2&&nav.prev!==2)setPose(nav.prev)
      nav=null
    },
    // Floor point to model space and back, for picking and drawing.
    toCat(p){
      const c=Math.cos(cat.yaw),s=Math.sin(cat.yaw),x=p[0]-cat.x,z=p[2]-cat.z
      return [c*x-s*z,p[1],s*x+c*z]
    },
    dirToCat(d){
      const c=Math.cos(cat.yaw),s=Math.sin(cat.yaw)
      return [c*d[0]-s*d[2],d[1],s*d[0]+c*d[2]]
    },
    toFloor(p){
      const c=Math.cos(cat.yaw),s=Math.sin(cat.yaw)
      return [c*p[0]+s*p[2]+cat.x,p[1],-s*p[0]+c*p[2]+cat.z]
    }
  }
}
