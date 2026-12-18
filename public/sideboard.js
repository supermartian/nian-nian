// All dimensions in metres. Foliage grows from a single crown, with each
// petiole attached to its runner and each blade swept along its own midrib.
const {sin, cos, PI, abs} = Math
const rad = PI / 180
const add = (p, d, k=1) => p.map((x,i) => x+d[i]*k)
const scale = (p,k) => p.map(x => x*k)
const arc = (p,q,r,s,t) => {
  const u=1-t
  return p.map((x,i) => u*u*u*x + 3*t*u*u*q[i] + 3*u*t*t*r[i] + t*t*t*s[i])
}

function oak(g) {
  const oak=0xc79868, rail=0xb48354
  // Splayed, turned feet under a recessed apron.
  g.shadow(1.195,-1.368,.59,.239,.34)
  g.shadow(1.215,-1.386,.55,.21,.30)
  for (const x of [-1,1]) for (const z of [-1,1]) {
    const p=[1.195+.369*x,.009,-1.37+.115*z]
    g.lathe(p[0],0,p[2],[[.012,0],[.014,.002],[.014,.009],[.012,.013]],0x94613e,2,12)
    g.rod(p,[p[0]-.012*x,.079,p[2]-.006*z],.014,.021,0xa76e42,2,12)
    g.shadow(p[0],p[2],.048,.043,.52)
  }
  g.box(1.195,.072,-1.37,.777,.03,.248,0x956237,1,.002)
  g.box(1.195,.09,-1.37,.842,.018,.310,rail,1,.002)
  g.box(1.195,.324,-1.37,.85,.022,.32,0xd5ac7b,1,.004)
  g.box(1.195,.206,-1.49,.832,.214,.056,0x75492b,1)
  for (const x of [.785,1.605])
    g.box(x,.206,-1.37,.019,.216,.31,oak,2,.002)
  // Sliding fronts with softly rounded battens. The recessed tracks
  // face the camera at a shallow angle, so the gaps need real depth.
  g.box(1.195,.206,-1.253,.812,.214,.036,0x55351e,1)
  for (const sign of [-1,1]) {
    const x=1.195+sign*.201
    for (const y of [.111,.301]) g.box(x,y,-1.226,.398,.018,.02,rail,1)
    for (const dx of [-.19,.19]) g.box(x+dx,.206,-1.226,.018,.172,.02,oak,2)
    for (let k=0;k<21;k++) {
      const center=x+(k-10)*.0172
      const color=[0xc99867,0xc49161,0xc79665,0xce9e6d,0xc08e60][(k*7)%5]
      g.surface(6,1,(u,v) => {
        const angle=(u-.5)*PI
        return [center+.0064*sin(angle),.119+.174*v,-1.235+.019*cos(angle)**.36,
                (.78+.22*sin(PI*u))*(.94+.06*v)]
      },color,2)
    }
    // Recessed walnut finger pull, flush with the face of the battens.
    const pull=x-sign*.148
    g.box(pull,.212,-1.214,.021,.075,.006,0xb88958,2,.002)
    g.box(pull,.212,-1.2106,.012,.064,.001,0x553520,2)
    g.box(pull,.209,-1.2100,.008,.057,.0004,0x765133,2)
  }
}

function books(g) {
  // Cloth bindings. Turned edges, inset leaves and curved spines face front.
  let y=.335
  function volume(x,z,angle,w,d,h,cloth,paper) {
    g.group(x,y,z,angle,() => {
      g.box(0,h*.5,-.001,w-.006,h-.004,d-.008,paper)
      for(const yy of [.001,h-.001]) g.box(0,yy,0,w,.002,d,cloth,5)
      const spine=(u,v) => [(u-.5)*w,h*(.5-.499*cos(v*PI)),d*.5+.005*sin(v*PI),.88+.12*sin(v*PI)]
      g.surface(1,8,spine,cloth,5)
      for(const edge of [-.421,.398]) {
        g.surface(1,8,(u,v)=>{
          const p=spine(.5+edge+u*.009,v)
          p[2]+=.0002
          return p
        },0xccb48a)
      }
    })
    y+=h
  }
  g.shadow(1.145,-1.35,.183,.12,.29,.3356)
  volume(1.149,-1.36,.042,.264,.181,.027,0x8a5541,0xd4b987)
  volume(1.141,-1.352,-.056,.229,.166,.032,0xd8c5a6,0xeee0c8)
  volume(1.147,-1.357,.092,.209,.148,.018,0x55685e,0xc8ab7d)
}

function planter(g) {
  const x=.901, z=-1.338
  g.shadow(x+.025,z,.124,.104,.29,.3356)
  g.shadow(x,z,.09,.086,.48,.3358)
  // Biscuit foot, matte saucer and the returning lip of a thrown stoneware pot.
  g.lathe(x,.335,z,[[.055,0],[.071,.003],[.079,.011],[.0795,.014],[.076,.0145],
    [.07,.008],[.043,.005]],0xcab592,4,28)
  g.lathe(x,.34,z,[[.048,0],[.055,.003],[.056,.016]],0xb29978,4,28)
  const profile=[
    [.054,.014],[.058,.016],[.061,.02],[.065,.031],[.068,.046],[.071,.065],
    [.073,.082],[.074,.095],[.074,.108],[.073,.119],[.072,.124],[.073,.126],
    [.073,.129],[.071,.131],[.068,.131],[.065,.129],[.065,.125],[.066,.114]
  ]
  g.surface(36,profile.length-1,(u,v)=>{
    const i=Math.round(v*(profile.length-1))
    const [radius,y]=profile[i], a=u*2*PI
    const r=radius+.00073*cos(3*a+v)+.00048*sin(5*a-v)+.00038*cos(i*2)
    const light=(i>14?.68:i<2?.90:1)+.014*sin(a*4+i)+.017*cos(i*3)
    return [x+r*cos(a),.34+y+.00065*cos(2*a)*v,z-r*sin(a),light]
  },0xeee4d1,4)
  g.ball(x,.455,z,.066,.006,.066,0x453124,0,14)
}

function plant(g) {
  let seed=455434
  const rnd=() => (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
  const green=[0x546f31,0x667e3f,0x476932,0x7d9544,0x587b39,0x758b40,0x3f622c]
  const origin=[.901,.459,-1.338]
  // Control points and lengths in cm relative to the soil. Nodes specify
  // position on the vine, azimuth, pitch, roll and blade length.
  function runner(points,nodes) {
    const path=points.map(p=>add(origin,p,.01))
    const point=t=>arc(...path,t)
    let from=path[0]
    for(let i=1;i<=13;i++){
      const to=point(i/13)
      g.rod(from,to,.0025-.0014*(i-1)/13,.0025-.0014*i/13,0x75803e,6,6)
      from=to
    }
    for(const [t,azimuth,pitch,roll,cm] of nodes) {
      const a=azimuth*rad, b=pitch*rad, r=roll*rad, L=.01*cm
      const d=[sin(a)*cos(b),sin(b),cos(a)*cos(b)]
      const side=[cos(a),0,-sin(a)]
      const up=[-sin(a)*sin(b),cos(b),-cos(a)*sin(b)]
      const w=add(scale(side,cos(r)),up,sin(r))
      const n=add(scale(up,cos(r)),side,-sin(r))
      const stalk=point(t)
      const joint=add(stalk,[.19*sin(a),.23,.19*cos(a)],L)
      const root=add(joint,[.19*sin(a),.035,.19*cos(a)],L)
      g.rod(stalk,joint,.0015,.0013,0x819044,6,5)
      g.rod(joint,root,.00135,.00095,0x95a451,6,5)
      const width=.31+.12*rnd(), bend=.088+.065*rnd(), swirl=(rnd()-.5)*.16
      const speckle=rnd(), color=green[Math.floor(rnd()*green.length)]
      const blade=(u,v)=>{
        const f=.5-.5*cos(PI*u), q=v*2-1, edge=abs(q)
        const span=.009+sin(PI*f**.7)**.76
        const lobe=.235*span*edge**.8*(1-f)**4
        const curl=bend*sin(PI*f)-.07*f**6
        const arc=span*(.102*edge-.138*edge**3+.029*q*sin(f*5+speckle*5))
        const twist=.012*edge*edge*sin(f*15+speckle*5)*span
        const lateral=span*width*q*(1+.055*q)+swirl*sin(PI*f)
        const p=add(add(add(root,d,L*(f-lobe)),w,L*lateral),n,L*(curl+arc+twist))
        const variegation=Math.max(0,sin(9*f+3*q+speckle*26)*q*speckle)
        return [...p,.8+.23*f+.16*edge+.26*variegation]
      }
      g.surface(12,8,blade,color,6)
      // Narrow, tapering raised vein follows the curve, including the drip tip.
      g.surface(12,1,(u,v)=>{
        const p=blade(u,.5).slice(0,3)
        return add(add(p,n,.00025),w,(v-.5)*.0014*(1-.86*u))
      },0xa2ad5f,6)
    }
  }

  // A trailing left runner clears the end of the cabinet, another spills
  // over the front. The crown is offset towards the window.
  runner([[-2,0,0],[-13,19,0],[-18,-3,3],[-17,-20,7]],[
    [.17,-70,-29,-23,8.8],[.32,-151,-45,11,7.4],[.40,-39,-58,14,8.2],
    [.52,-103,-45,-8,7.1],[.60,36,-63,28,7.3],[.71,-63,-54,-19,6.8],
    [.79,46,-61,19,5.8],[.87,-74,-50,-7,5.3],[.97,-23,-70,-11,4.6]
  ])
  runner([[0,0,1],[0,15,15],[4,0,18],[1,-14,17]],[
    [.16,5,-53,10,8.4],[.28,74,-41,26,7.4],[.4,-60,-49,-17,7.1],
    [.52,31,-52,28,6.8],[.66,-25,-62,11,6.4],[.81,58,-67,33,5.2],
    [.96,-31,-63,8,4.3]
  ])
  runner([[2,0,-1],[5,12,-2],[13,13,-6],[16,3,-5]],[
    [.25,144,-31,-8,8],[.43,61,-16,16,8.2],[.64,131,-18,12,6.5],[.85,38,-45,-30,7.6]
  ])
  runner([[0,0,-2],[-6,10,-6],[-9,15,-6],[-5,16,-4]],[
    [.33,-124,-8,25,8.6],[.57,-59,-39,-14,8.1],[.78,-97,-22,3,7.7],[.98,10,-48,-22,7]
  ])
  runner([[1,0,0],[5,9,2],[4,12,3],[6,14,2]],[
    [.35,113,-7,-14,8.4],[.57,3,-60,4,9],[.73,53,-44,-19,8.2],[.96,89,-25,27,7.8]
  ])
  runner([[-2,0,0],[-2,8,3],[-4,9,7],[-5,11,8]],[
    [.39,-85,-37,19,7.7],[.7,32,-52,-14,8.3],[.95,-32,-44,-18,8.2]
  ])
  runner([[-1,0,1],[-8,10,7],[-13,5,10],[-11,-4,12]],[
    [.29,-46,-49,-9,7.4],[.52,12,-53,28,8.2],[.7,-59,-54,-23,6.4],
    [.91,24,-47,15,5.9]
  ])
  runner([[0,0,-1],[2,6,-6],[0,10,-9],[0,13,-9]],[
    [.48,-71,-16,5,9.8],[.73,123,-38,19,7.7],[.94,20,-37,26,8.8]
  ])
}

export function sideboard(g) {
  oak(g)
  books(g)
  planter(g)
  plant(g)
}
