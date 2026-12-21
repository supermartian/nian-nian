// The edge running through the tucked lip fold in the fitted Tabby mesh.
// Both ends stay welded. Each interior point gets a stationary upper copy
// and the original follows the lower jaw. The PS1 mesh has one central fold.
export const lip=[42884,42862,42861,42860,42849,42834,42826,42837,42836,42858,42870,42869,42881]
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

// Join the two lips with rolled edges and a recessed, closed lining.
// Columns are the fraction down the gap, inset per metre of separation,
// and diffuse vertex colour. No image or screen-space shape is involved.
const lining=[
  [0,0,.30,.181,.168],[.09,.09,.205,.111,.105],
  [.28,.91,.139,.063,.074],[.52,1.30,.102,.047,.053],
  [.78,.90,.24,.101,.107],[.95,.24,.395,.186,.175],[1,0,.38,.218,.196]
]
export function mouthMesh(rim,first){
  const vertices=[],indices=[]
  const retro=rim===lowLip
  const rows=retro?[lining[0],lining[3],lining[6]]:lining
  for(let i=0;i<rim.length;i++){
    const upper=i===0||i===rim.length-1?rim[i]:first+i-1
    for(const [j,row] of rows.entries()){
      const a=vertices.length/10,b=a-rows.length
      vertices.push(upper,rim[i],...row,0,0,0)
      if(i&&j)indices.push(b-1,b,a,a,a-1,b-1)
    }
  }
  // The tongue is a closed, flattened volume on the floor of the mouth.
  // Roll the tip upwards and dip the top surface along its centreline.
  const start=vertices.length/10, sides=retro?8:24, rings=retro?4:12
  const center=retro?1:rim.indexOf(42834)
  for(let i=0;i<=rings;i++){
    const angle=(i/rings-.5)*Math.PI, h=Math.sin(angle),r=Math.cos(angle)
    const count=i===0||i===rings?1:sides
    for(let j=0;j<count;j++){
      const phi=j*2*Math.PI/sides,x=r*Math.cos(phi),z=r*Math.sin(phi)
      const groove=Math.exp(-36*x*x)*Math.max(0,h)
      const y=1.86*h+.31*z-.27*groove
      const light=.29+.61*Math.max(z,0)**2+.21*h-.11*groove
      vertices.push(first+center-1,rim[center],-1,0,.74*light,.351*light,.368*light,
        6.05*x,y,5.4*z)
    }
  }
  const point=(i,j)=>i===0?start:i===rings?start+1+(rings-1)*sides:start+1+(i-1)*sides+j%sides
  for(let i=0;i<rings;i++)for(let j=0;j<sides;j++){
    const a=point(i,j),b=point(i,j+1),c=point(i+1,j),d=point(i+1,j+1)
    if(i>0)indices.push(a,c,b)
    if(i<rings-1)indices.push(b,c,d)
  }
  return {vertices:new Float32Array(vertices),indices:new Uint16Array(indices),start}
}

export function mouthPass(g,{program,vao,u},first,source,retro=false){
  const {vertices,indices}=mouthMesh(retro?lowLip:lip,first)
  const mesh=vao(vertices,40,[[2,g.FLOAT,0],[2,g.FLOAT,8],[3,g.FLOAT,16],[3,g.FLOAT,28]])
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer())
  g.bufferData(g.ELEMENT_ARRAY_BUFFER,indices,g.STATIC_DRAW)
  const draw=program(g,source+`
    layout(location=0) in vec2 anchors;
    layout(location=1) in vec2 profile;
    layout(location=2) in vec3 colour;
    layout(location=3) in vec3 tongue;
    uniform mat4 head;
    out vec3 tone;
    vec3 edge(int i){
      ${retro?'return surface(i);':`
        vec3 p=pos(i);
        return p-normalAt(i)*.003*influence(p);`}
    }
    void main(){
      vec3 upper=edge(int(anchors.x)),lower=edge(int(anchors.y));
      vec3 forward=mat3(head)*vec3(.5547,0.,.83205);
      float gap=length(lower-upper);
      tone=colour*(.73+.21*max(0.,dot(forward,light)));
      vec3 p;
      if(profile.x<0.){
        vec3 side=mat3(head)*vec3(.83205,0.,-.5547);
        mat3 basis=mat3(side,head[1].xyz,forward);
        float release=smoothstep(.003,.0084,gap);
        vec3 offset=tongue+vec3(0.,-.62+.98*release,-8.3+2.39*release);
        p=lower+.001*basis*offset;
        vec3 n=normalize(basis*vec3(tongue.x/36.,(tongue.y-.057*tongue.z)/3.46,tongue.z/29.));
        float gloss=pow(max(0.,dot(n,normalize(light+normalize(eye-p)))),19.);
        tone=(tone+vec3(.102,.079,.076)*gloss)*(.38+.62*release);
      }else p=mix(upper,lower,profile.x)-forward*gap*profile.y;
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
