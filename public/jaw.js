// The edge running through the tucked lip fold in the fitted Tabby mesh.
// End the split inside the whisker pads, keeping both corners welded.
// Interior points follow either the upper lip roll or the lower jaw.
export const lip=[42863,42852,42862,42861,42860,42849,42834,42826,42837,42836,42858,42870,42869]
export const lowLip=[42885,42827,42867]
export const maxJawAngle=.158

// Rotate around each seam vertex from the right edge to the left edge.
// This selects the fan on the muzzle side, including any hidden triangles
// on the underside of the upper lip. Position tests alone miss those folds.
export function splitLip(indices,rim,first,stride=1){
  const fans=new Map(rim.slice(1,-1).map(id=>[id,new Map()]))
  const step=3*stride
  for(let i=0;i<indices.length;i+=step){
    for(let j=0;j<3;j++){
      const k=i+j*stride
      const fan=fans.get(indices[k])
      if(fan)fan.set(indices[i+(j+1)%3*stride],[indices[i+(j+2)%3*stride],k])
    }
  }
  for(let i=1;i<rim.length-1;i++){
    const fan=fans.get(rim[i])
    let at=rim[i+1]
    while(at!==rim[i-1]){
      if(!fan.has(at))throw Error('Lip seam does not match mesh')
      const [next,k]=fan.get(at)
      indices[k]=first+i-1
      fan.delete(at)
      at=next
    }
  }
}

// Split before binding the hair so a whisker-pad root can never stretch
// across the opening. Carry both seated and loaf corrections onto the copies.
export function installJaw(wasm,mesh,folds,normals){
  const heap=wasm.memory.buffer,base=wasm.mesh()
  const [n,count]=new Uint32Array(mesh,0,2)
  const copies=[...lip.slice(1,-1),...lowLip.slice(1,-1)]
  const slots=n+copies.length
  const skin=new Uint8Array(heap,base+8,20*slots)
  const faces=new Uint16Array(heap,base+8+20*slots,count)
  new Uint32Array(heap,base,2).set([slots,count])
  skin.set(new Uint8Array(mesh,8,20*n))
  faces.set(new Uint16Array(mesh,8+20*n,count))
  splitLip(faces,lip,n)
  const fold=new Uint8Array(heap,wasm.fold(),6*slots)
  const normal=new Uint8Array(heap,wasm.normal(),6*slots)
  fold.set(new Uint8Array(folds))
  normal.set(new Uint8Array(normals))
  for(const [j,id] of copies.entries()){
    for(const field of [skin,fold,normal]){
      const size=field.length/slots
      field.copyWithin((n+j)*size,id*size,(id+1)*size)
    }
  }
  return {skin,faces,slots,lowFirst:n+lip.length-2}
}

// Cross section of the rolled lip, from the fur to the back of the mouth.
// Each row stores radial inset, depth relative to the opening and albedo.
const lining=[
  [0,0,.49,.325,.288],[.055,-.017,.36,.19,.17],[.104,.055,.245,.123,.119],
  [.22,.46,.167,.071,.077],[.57,1.02,.112,.05,.055],[1,1.3,.087,.04,.049]
]
const stride=12
export function mouthMesh(rim,first){
  const vertices=[],indices=[]
  const retro=rim===lowLip
  const rows=retro?[lining[0],lining[2],lining[5]]:lining
  // Walk all the way around the opening, including the welded corners.
  // Each quadratic segment spans two edge midpoints, so the tangent
  // continues through the corner from the upper lip into the lower lip.
  const loop=[rim[0],...rim.slice(1,-1).map((_,i)=>first+i),...rim.slice(1).reverse()]
  const count=loop.length,steps=retro?2:4
  const size=count*steps*rows.length
  for(let i=0;i<count;i++){
    const curve=[loop[(i+count-1)%count],loop[i],loop[(i+1)%count]]
    for(let k=0;k<steps;k++)for(const [j,row] of rows.entries()){
      const a=vertices.length/stride,b=(a+size-rows.length)%size
      vertices.push(...curve,k/steps,...row,0,0,0)
      if(j)indices.push(b-1,b,a,a,a-1,b-1)
    }
  }
  // The tongue is a closed, flattened volume on the floor of the mouth.
  // Roll the tip upwards and dip the top surface along its centreline.
  const start=vertices.length/stride, sides=retro?8:24, rings=retro?4:12
  const center=retro?1:rim.indexOf(42834)
  for(let i=0;i<=rings;i++){
    const angle=(i/rings-.5)*Math.PI, h=Math.sin(angle),r=Math.cos(angle)
    const count=i===0||i===rings?1:sides
    for(let j=0;j<count;j++){
      const phi=j*2*Math.PI/sides,x=r*Math.cos(phi),z=r*Math.sin(phi)
      const groove=Math.exp(-36*x*x)*Math.max(0,h)
      const y=1.86*h+.31*z-.27*groove
      const light=.29+.61*Math.max(z,0)**2+.21*h-.11*groove
      vertices.push(0,0,0,-1,0,0,.74*light,.351*light,.368*light,
        6.05*x,y,5.4*z)
    }
  }
  const point=(i,j)=>i===0?start:i===rings?start+1+(rings-1)*sides:start+1+(i-1)*sides+j%sides
  for(let i=0;i<rings;i++)for(let j=0;j<sides;j++){
    const a=point(i,j),b=point(i,j+1),c=point(i+1,j),d=point(i+1,j+1)
    if(i>0)indices.push(a,c,b)
    if(i<rings-1)indices.push(b,c,d)
  }
  return {vertices:new Float32Array(vertices),indices:new Uint16Array(indices),start,stride,
    top:first+center-1,bottom:rim[center]}
}

export function mouthPass(g,{program,vao,u},first,source,retro=false){
  const {vertices,indices,top,bottom}=mouthMesh(retro?lowLip:lip,first)
  const mesh=vao(vertices,4*stride,[[3,g.FLOAT,0],[3,g.FLOAT,12],[3,g.FLOAT,24],[3,g.FLOAT,36]])
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer())
  g.bufferData(g.ELEMENT_ARRAY_BUFFER,indices,g.STATIC_DRAW)
  const draw=program(g,source+`
    layout(location=0) in vec3 anchors;
    layout(location=1) in vec3 profile;
    layout(location=2) in vec3 colour;
    layout(location=3) in vec3 tongue;
    uniform mat4 head;
    uniform float tongueCurl;
    out vec3 tone;
    vec3 edge(int i){
      ${retro?'return surface(i);':`
        vec3 p=pos(i);
        return p-normalAt(i)*.003*influence(p);`}
    }
    void main(){
      vec3 upper=edge(${top}),lower=edge(${bottom});
      vec3 forward=mat3(head)*vec3(.5547,0.,.83205);
      float gap=length(lower-upper);
      tone=colour*(.73+.21*max(0.,dot(forward,light)));
      vec3 p;
      if(profile.x<0.){
        vec3 side=mat3(head)*vec3(.83205,0.,-.5547);
        mat3 basis=mat3(side,head[1].xyz,forward);
        float release=smoothstep(.003,.0084,gap);
        // The root stays on the jaw. The free end rolls up a moment
        // later, then flattens back against the floor as the lips meet.
        float tip=smoothstep(-2.8,5.4,tongue.z);
        float curl=release*tip*tongueCurl;
        vec3 offset=tongue+vec3(0.,-.85+.8*release,-8.3+2.15*release);
        offset+=vec3(0.,.86*tip,.72)*curl;
        p=lower+.001*basis*offset;
        float ny=(tongue.y-.057*tongue.z)/3.46;
        vec3 n=normalize(basis*vec3(tongue.x/36.,ny,tongue.z/29.-.21*curl*ny));
        float gloss=pow(max(0.,dot(n,normalize(light+normalize(eye-p)))),19.);
        tone=(tone+vec3(.102,.079,.076)*gloss)*(.38+.62*release);
      }else{
        vec3 a=edge(int(anchors.x)),b=edge(int(anchors.y)),c=edge(int(anchors.z));
        float t=profile.x;
        vec3 left=(a+b)*.5,right=(b+c)*.5;
        vec3 border=mix(b,t<.5?left:right,abs(t*2.-1.));
        vec3 roundEdge=mix(mix(left,b,t),mix(b,right,t),t);
        float open=smoothstep(.0005,.005,gap);
        vec3 rim=mix(border,roundEdge,open*smoothstep(0.,.085,profile.y));
        p=mix(rim,.5*(upper+lower),profile.y)-forward*gap*profile.z;
        tone*=.81+.26*smoothstep(-.002,.002,dot(upper+lower-rim*2.,head[1].xyz));
      }
      gl_Position=${retro?'snap':'project'}(p);
    }`,
    `#version 300 es
    precision highp float;
    in vec3 tone;
    out vec4 pixel;
    void main(){pixel=vec4(tone,1.);}`)
  return ()=>{
    if(!u.jaw)return
    g.bindVertexArray(mesh)
    draw(u)
    g.drawElements(g.TRIANGLES,indices.length,g.UNSIGNED_SHORT,0)
  }
}
