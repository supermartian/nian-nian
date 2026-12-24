// A small panel that floats above the left palm when it faces the viewer.
// Buttons are drawn on a canvas and pressed by a fingertip or a ray.
//
// The panel is fixed to the left hand: out of the palm and along the
// fingers, like a watch face. Turning the head or moving the whole body
// leaves the fingertip where it was relative to it, so neither can press.
// It is drawn exactly where presses land.
const COLS=4, CELL_W=.062, CELL_H=.048, GAP=.006, PX=240/CELL_W
const sub=(a,b)=>a.map((v,i)=>v-b[i])
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const unit=a=>{const n=Math.hypot(...a);return a.map(v=>v/(n||1))}

// items() returns [{label,active,action}] each frame; image(canvas) uploads.
export function createMenu({items,image}){
  let canvas,g,shown=0,open=false,list=[],w=0,h=0,hover=-1,flash=-1,flashUntil=0,drawn=''
  let frame=null // {c,x,y,n}

  function layout(){
    const rows=Math.max(1,Math.ceil(list.length/COLS))
    w=COLS*CELL_W+(COLS+1)*GAP;h=rows*CELL_H+(rows+1)*GAP
  }
  function cell(x,y){
    const c=Math.floor((x+w/2-GAP/2)/(CELL_W+GAP)), r=Math.floor((h/2-y-GAP/2)/(CELL_H+GAP))
    if(c<0||c>=COLS||r<0)return -1
    const cx=-w/2+GAP+c*(CELL_W+GAP), top=h/2-GAP-r*(CELL_H+GAP)
    if(x<cx||x>cx+CELL_W||y>top||y<top-CELL_H)return -1
    const i=r*COLS+c
    return i<list.length?i:-1
  }
  function paint(){
    const now=performance.now()
    const key=JSON.stringify([list.map(b=>[b.label,b.active]),hover,now<flashUntil?flash:-1])
    if(key===drawn)return
    drawn=key
    canvas??=document.createElement('canvas');g??=canvas.getContext('2d')
    canvas.width=Math.round(w*PX);canvas.height=Math.round(h*PX)
    g.clearRect(0,0,canvas.width,canvas.height)
    g.fillStyle='rgba(52,36,24,.62)'
    g.beginPath();g.roundRect(0,0,canvas.width,canvas.height,36);g.fill()
    list.forEach((b,i)=>{
      const c=i%COLS,r=Math.floor(i/COLS)
      const x=(GAP+c*(CELL_W+GAP))*PX,y=(GAP+r*(CELL_H+GAP))*PX,cw=CELL_W*PX,ch=CELL_H*PX
      g.fillStyle=i===flash&&now<flashUntil?'#ffb44f':b.active?'#ffcc76':i===hover?'#fff0cc':'rgba(255,252,244,.94)'
      g.beginPath();g.roundRect(x,y,cw,ch,28);g.fill()
      g.fillStyle='#483325'
      let size=58
      g.font=`700 ${size}px ui-rounded,"PingFang SC","Noto Sans CJK SC",system-ui,sans-serif`
      while(g.measureText(b.label).width>cw-28&&size>26){size-=4;g.font=g.font.replace(/\d+px/,size+'px')}
      g.textAlign='center';g.textBaseline='middle'
      g.fillText(b.label,x+cw/2,y+ch/2+2)
    })
    image(canvas)
  }
  function local(p){const {c,x,y,n}=frame, v=sub(p,c);return [dot(v,x),dot(v,y),dot(v,n)]}

  return {
    get open(){return open},
    get hover(){return hover},
    // Panel frame and labels, for tests and debugging.
    get geometry(){return open?{center:frame.c,x:frame.x,y:frame.y,n:frame.n,w,h,cols:COLS,cell:[CELL_W,CELL_H,GAP],labels:list.map(b=>b.label)}:null},
    // hand is the left hand from readHand (floor space) or null; head is the
    // viewer position. Opens with the palm toward the face, closes with slack.
    update(head,hand){
      let facing=-1,dist=0
      if(hand){
        const to=sub(head,hand.palm)
        dist=Math.hypot(...to)
        facing=dot(hand.normal,unit(to))
      }
      const was=open
      open=open?facing>.45&&dist>.1&&dist<.8:facing>.6&&dist>.15&&dist<.7
      if(!open){hover=-1;return}
      if(!was)shown++
      list=items()
      layout()
      // Beyond the fingertips, facing out of the palm, upright along the fingers.
      const nn=hand.normal, f=hand.fingers, along=dot(f,nn)
      const y=unit(f.map((v,i)=>v-along*nn[i])), x=cross(y,nn)
      frame={c:hand.palm.map((v,i)=>v+.15*y[i]+.01*nn[i]),x,y,n:nn}
    },
    // Fingertip position: depth in front of the panel, whether it is over the
    // panel, and the button under it.
    touch(p){
      if(!open)return {depth:1,over:false,index:-1,n:null}
      const [x,y,z]=local(p), over=Math.abs(x)<w/2&&Math.abs(y)<h/2&&Math.abs(z)<.06
      return {depth:z,over,index:over?cell(x,y):-1,n:frame.n}
    },
    // Counts each time the panel opens, so a press from before can be told apart.
    get shown(){return shown},
    // Ray from the front: the button it lands on and the point, or null.
    ray(o,d){
      if(!open)return null
      const {c,n}=frame, denom=dot(d,n)
      if(denom>-1e-4)return null
      const t=dot(sub(c,o),n)/denom
      if(t<0)return null
      const p=o.map((v,i)=>v+t*d[i]), [x,y]=local(p)
      if(Math.abs(x)>w/2||Math.abs(y)>h/2)return null
      return {index:cell(x,y),point:p}
    },
    setHover(i){hover=i},
    press(i){
      if(i<0||i>=list.length)return
      flash=i;flashUntil=performance.now()+250
      list[i].action()
    },
    // The textured quad, painted on demand.
    quad(){
      if(!open)return null
      paint()
      const {c,x,y}=frame
      return {c,x,y,w,h}
    }
  }
}
