const clamp=x=>Math.max(0,Math.min(1,x))
export function smooth(a,b,x){
  const t=clamp((x-a)/(b-a))
  return t*t*(3-2*t)
}

// Time advances only while the page is visible. The selected pose is
// independent of this reaction, so getting up can lead into any preset.
export class BellyRoll {
  charge=0
  gap=0
  age=0
  rest=0
  lead=0
  side=1
  rising=false
  stir=0
  trail=0
  get phase(){return Math.max(0,this.age-this.lead)}
  get gather(){return smooth(0,this.lead||1,this.age)}
  get active(){return this.age>0}
  get moving(){return this.active&&(this.rising||this.age<this.lead+1.8)}
  get unfold(){return smooth(.03,.55,this.phase)}
  get correction(){return this.side*smooth(.96,1.55,this.phase)}
  get bellyUp(){return this.phase>=1.18}

  wake(){
    this.charge=0
    if(this.active)this.rising=true
  }
  step(dt,touch,base,yaw){
    if(!this.active){
      // Count contact, not the lingering blink or heartbeat after a tap.
      this.gap=touch?0:this.gap+dt
      if(touch)this.charge+=dt
      else if(this.gap>.3)this.charge=Math.max(0,this.charge-2*dt)
      if(this.charge<2.3)return
      this.charge=0
      this.side=Math.sin(yaw)<0?-1:1
      this.lead=.76-.65*base[1]
      this.rest=this.stir=0
    }
    if(this.rising){
      this.stir=Math.min(1,this.stir+dt*3.5)
      this.age=Math.max(0,this.age-dt*(1+.32*smooth(0,.28,this.phase)))
      if(!this.active)this.rising=false
    }else{
      this.age=Math.min(this.lead+1.8,this.age+dt)
      this.rest=touch||this.moving?0:this.rest+dt
      if(this.rest>=4.5)this.wake()
    }
    this.trail=this.active?base[2]+base[3]:0
  }
  weights(base){
    const a=this.gather
    return a?base.map((x,i)=>x+(Number(i===1)-x)*a):base
  }
}
