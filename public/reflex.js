import {smooth} from './roll.js'

// Same four signed-distance tiles used to keep the fur off the pads. Bind
// coordinates stay stable as the cat turns over or pulls a foot away.
const soles=[[44,122],[-44,130],[57,-149],[-57,-114]]
const pulse=(t,a,b,c)=>smooth(a,b,t)*(1-smooth(b,c,t))

export class PawReflex {
  active=-1
  feet=Array.from({length:4},()=>({age:Infinity,hold:0,lead:0}))
  constructor(map){this.map=map}

  touch(rest){
    const x=rest[0]*1000,y=rest[1]*1000,z=rest[2]*1000
    const j=(x<0?2:0)+(z<0?1:0)
    const [cz,cx]=soles[j]
    const u=Math.floor((z-cz)*2+64),v=Math.floor((x-cx)*2+64)
    // Include the short fringe up to 2 mm outside the pad. Ignore the top
    // of the foot, silhouette grazes and the far side of a folded paw.
    if(y>13||rest[3]<.1||u<0||u>=128||v<0||v>=128||
       this.map[v*512+j*128+u]>160){
      this.release()
      return
    }
    if(this.active===j)return
    this.active=j
    const foot=this.feet[j]
    if(foot.age<.68)return
    foot.age=0
    foot.lead=Math.max(0,Math.min(3,1.5+(z-cz)/10))
  }
  release(){this.active=-1}

  step(dt,wasm,reduced){
    for(let j=0;j<4;j++){
      const foot=this.feet[j]
      if(foot.age===Infinity)continue
      const held=this.active===j
      const t=foot.age+=dt
      foot.hold+=(Number(held)-foot.hold)*(1-Math.exp(-dt*(held?8:12)))
      if(!held&&t>.86&&foot.hold<.001){foot.age=Infinity;continue}
      const scale=reduced?.35:1
      const rest=foot.hold*smooth(.19,.49,t)
      const pull=pulse(t,.026,.205,.69)+.13*rest
      const fan=pulse(t,0,.128,.345)
      // The nearest digit leads. The web stretches briefly before the
      // knuckles close, then the toes uncurl later than the wrist.
      const digit=i=>{
        const d=Math.abs(foot.lead-i),u=t-.024*d
        return scale*(1-.11*d)*(.21*rest+pulse(u,.09,.28,.774)-.23*pulse(u,0,.108,.218))
      }
      wasm.flex(j,scale*pull,scale*fan,digit(0),digit(1),digit(2),digit(3))
    }
  }
}
