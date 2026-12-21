import {danceCamera} from './dance.js'
import {installJaw,maxJawAngle,mouthPass} from './jaw.js'
import {sparkPass} from './spark.js'
import {PawReflex} from './reflex.js'
import {pose} from './pose.js'
import {smooth} from './roll.js'
import {whiskers} from './face.js'
import * as shader from './light.js'
import {interior} from './room.js'
import * as daylight from './daylight.js'

const {sin,cos,max,min}=Math
const add=(a,b,s=1)=>a.map((v,i)=>v+s*b[i])
const unit=a=>a.map(x=>x/Math.hypot(...a))
const sum=(a,b)=>a.reduce((r,v,i)=>r+v*b[i],0)
const nearest=val=>max(0,min(1,val))
const areaLimit=450000

async function load(path){
  const r=await fetch(path)
  if(!r.ok)throw Error(path+' '+r.status)
  return r
}
const binary=path=>load(path).then(r=>r.arrayBuffer())
const picture=path=>load(path).then(r=>r.blob()).then(blob=>createImageBitmap(blob,{colorSpaceConversion:'none'}))

function program(g,vs,fs,outputs){
  const p=g.createProgram()
  function attach(type,source){
    const s=g.createShader(type)
    g.shaderSource(s,source)
    g.compileShader(s)
    if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s))
    g.attachShader(p,s)
    g.deleteShader(s)
  }
  attach(g.VERTEX_SHADER,vs)
  attach(g.FRAGMENT_SHADER,fs)
  if(outputs)g.transformFeedbackVaryings(p,outputs,g.INTERLEAVED_ATTRIBS)
  g.linkProgram(p)
  if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p))
  const names=new Map()
  for(let i=0;i<g.getProgramParameter(p,g.ACTIVE_UNIFORMS);i++){
    const {name,type}=g.getActiveUniform(p,i)
    const func=({[g.FLOAT]:'uniform1f',[g.INT]:'uniform1i',[g.FLOAT_VEC3]:'uniform3fv',
        [g.FLOAT_VEC4]:'uniform4fv',[g.SAMPLER_2D]:'uniform1i',[g.SAMPLER_2D_SHADOW]:'uniform1i'})[type]
    const loc=g.getUniformLocation(p,name)
    names.set(name,func?g[func].bind(g,loc):g[type===g.FLOAT_MAT4?'uniformMatrix4fv':'uniformMatrix3fv'].bind(g,loc,false))
  }
  return uniforms=>{
    g.useProgram(p)
    for(const [name,send] of names)send(uniforms[name])
  }
}

export async function createRenderer(canvas){
  const g=canvas.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:false,powerPreference:'high-performance'})
  if(!g)throw Error('WebGL 2 不可用')
  const jobs=Promise.all([
    binary('groom.wasm').then(bytes=>WebAssembly.instantiate(bytes)),
    binary('calico.skin'),picture('coat.webp'),picture('oak.webp'),picture('garden.webp'),
    binary('fold.bin'),binary('norm.bin'),picture('lids.webp'),binary('belly.bin'),binary('paws.bin')
  ])
  const visibility=program(g,shader.visibilityVS,shader.depth)
  const mask=program(g,shader.visibilityVS,shader.mask)
  const furniture=program(g,daylight.roomVS,daylight.roomFS)
  const sun=program(g,daylight.sunVS,shader.depth)
  const background=program(g,shader.quad,shader.room)
  const base=program(g,shader.baseVS,shader.baseFS)
  const pads=program(g,shader.padVS,shader.padFS)
  const fringe=program(g,shader.fringeVS,shader.hairFS)
  const prime=program(g,shader.primeVS,shader.depth,['rootColor','rootTuft'])
  const fur=program(g,shader.hairVS,shader.hairFS)
  const lidFur=program(g,shader.lidVS,shader.hairFS)
  const vibrissa=program(g,shader.whiskerVS,shader.whiskerFS)
  const [{instance},mesh,coat,oak,garden,folds,normals,lids,shoulders,paws]=await jobs
  const wasm=instance.exports, heap=wasm.memory.buffer
  const [vertices,count]=new Uint32Array(mesh,0,2)
  const [padVertices,padCount]=new Uint32Array(paws,0,2)
  const soleMap=8+20*padVertices+2*padCount
  const corrections=shoulders.byteLength/14
  if(!Number.isInteger(corrections)||corrections>vertices||paws.byteLength!==soleMap+512*128||
    mesh.byteLength!==8+20*vertices+2*count||[folds,normals].some(b=>b.byteLength!==6*vertices))
    throw Error('模型版本不匹配')
  const {skin,faces,slots,lowFirst}=installJaw(wasm,mesh,folds,normals)
  new Uint8Array(heap,wasm.shoulder()).set(new Uint8Array(shoulders))
  const skeleton=new Float32Array(heap,wasm.rig(),30*16)
  const rows=Math.ceil(slots/256)
  const data=new Float32Array(heap,wasm.samples(),768*4*rows)
  const contact=new Float32Array(heap,wasm.contact(),3)
  if(wasm.init(areaLimit)<=0)throw Error('毛发采样失败')

  wasm.initPaws()
  const restHit=new Float32Array(heap,wasm.restHit(),4)
  const reflex=new PawReflex(new Uint8Array(paws,soleMap))

  // Textures have fixed units; the sole animated upload is the occupied rows of the SIMD stream.
  const tex=g.TEXTURE_2D
  function texture(unit,size,fmt,filter=g.LINEAR,mips=1){
    const id=g.createTexture()
    g.activeTexture(g.TEXTURE0+unit)
    g.bindTexture(tex,id)
    g.texStorage2D(tex,mips,fmt,...size)
    g.texParameteri(tex,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE)
    g.texParameteri(tex,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE)
    g.texParameteri(tex,g.TEXTURE_MAG_FILTER,filter)
    g.texParameteri(tex,g.TEXTURE_MIN_FILTER,mips>1?g.LINEAR_MIPMAP_LINEAR:filter)
    return id
  }
  function image(unit,b,wrap=false){
    texture(unit,[b.width,b.height],g.RGBA8,g.LINEAR,1+Math.floor(Math.log2(max(b.width,b.height))))
    if(wrap){
      g.texParameteri(tex,g.TEXTURE_WRAP_S,g.MIRRORED_REPEAT)
      g.texParameteri(tex,g.TEXTURE_WRAP_T,g.MIRRORED_REPEAT)
    }
    g.texSubImage2D(tex,0,0,0,g.RGBA,g.UNSIGNED_BYTE,b)
    g.generateMipmap(tex)
    b.close()
  }
  image(0,coat);image(1,oak,true);image(7,lids);image(9,garden,true)
  texture(8,[512,128],g.R8)
  g.texSubImage2D(tex,0,0,0,512,128,g.RED,g.UNSIGNED_BYTE,new Uint8Array(paws,soleMap))
  texture(2,[768,rows],g.RGBA32F,g.NEAREST)
  const origins=texture(3,[256,256],g.RGBA32F,g.NEAREST)
  const rest=new Float32Array(256*256*4), packed=new Int16Array(heap,skin.byteOffset,slots*10)
  for(let i=0;i<slots;i++)for(let j=0;j<3;j++)rest[4*i+j]=packed[10*i+j]/60000
  g.texSubImage2D(tex,0,0,0,256,256,g.RGBA,g.FLOAT,rest)

  function target(unit,size,shadow){
    const framebuffer=g.createFramebuffer()
    g.bindFramebuffer(g.FRAMEBUFFER,framebuffer)
    if(shadow){
      const z=texture(unit,[size,size],g.DEPTH_COMPONENT24)
      g.texParameteri(tex,g.TEXTURE_COMPARE_MODE,g.COMPARE_REF_TO_TEXTURE)
      g.texParameteri(tex,g.TEXTURE_COMPARE_FUNC,g.LEQUAL)
      g.framebufferTexture2D(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,tex,z,0)
      g.drawBuffers([g.NONE]);g.readBuffer(g.NONE)
    }else{
      const color=texture(unit,[size,size],g.RGBA8,g.LINEAR,7)
      g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,tex,color,0)
      g.bindRenderbuffer(g.RENDERBUFFER,g.createRenderbuffer())
      g.renderbufferStorage(g.RENDERBUFFER,g.DEPTH_COMPONENT16,size,size)
      g.framebufferRenderbuffer(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.RENDERBUFFER,g.getParameter(g.RENDERBUFFER_BINDING))
    }
    if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('无法建立投影缓冲')
    return {unit,size,framebuffer}
  }
  const targets=[target(4,1024,true),target(5,512),target(6,512)]

  function vao(array,stride,attributes,divisor=0){
    const buffer=g.createVertexArray()
    g.bindVertexArray(buffer)
    g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer())
    g.bufferData(g.ARRAY_BUFFER,array,g.STATIC_DRAW)
    attributes.forEach(([n,type,offset,norm=false],i)=>{
      g.enableVertexAttribArray(i)
      g.vertexAttribPointer(i,n,type,norm,stride,offset)
      g.vertexAttribDivisor(i,divisor)
    })
    return buffer
  }
  const main=vao(skin,20,[[3,g.SHORT,0],[2,g.UNSIGNED_SHORT,16,true]])
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer())
  g.bufferData(g.ELEMENT_ARRAY_BUFFER,faces,g.STATIC_DRAW)
  const padData=new Uint8Array(paws,8,20*padVertices)
  const layout=[
    [3,g.UNSIGNED_SHORT,0],[2,g.UNSIGNED_SHORT,6,true],[1,g.SHORT,10],
    [4,g.BYTE,12,true],[4,g.UNSIGNED_BYTE,16,true]]
  const pawsVAO=vao(padData,20,layout)
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer())
  g.bufferData(g.ELEMENT_ARRAY_BUFFER,new Uint16Array(paws,8+20*padVertices,padCount),g.STATIC_DRAW)
  // Radius 255 is the outer ring baked by tools/paws.py. Reuse its skin
  // anchors rather than spending the adaptive full-body budget on the feet.
  const rim=[],tuftSize=20
  for(let i=0;i<padData.length;i+=20){
    if(padData[i+18]===255)rim.push(...padData.subarray(i,i+20))
  }
  const down=vao(new Uint8Array(rim),20,layout,tuftSize)
  const downCount=tuftSize*rim.length/20
  // Alpha blending needs the original draw order. With multisample
  // coverage we can group each LOD increment by its skin texture row.
  const aa=g.getContextAttributes().antialias
  const strandStep=aa?wasm.cluster(areaLimit):1
  const fibres=vao(new Uint8Array(heap,wasm.fibres(),areaLimit*16),16,[
    [3,g.UNSIGNED_SHORT,0],[2,g.UNSIGNED_BYTE,6,true],[2,g.UNSIGNED_SHORT,8,true],[4,g.UNSIGNED_BYTE,12,true]],0)
  // Once per model, capture the static colour, length, ear trim and tuft
  // vector for each root. Every ribbon has six vertices that reuse them.
  prime({coat:0,origins:3,soles:8})
  g.bindFramebuffer(g.FRAMEBUFFER,null)
  const baked=g.createBuffer()
  g.bindBuffer(g.TRANSFORM_FEEDBACK_BUFFER,baked)
  g.bufferData(g.TRANSFORM_FEEDBACK_BUFFER,areaLimit*32,g.STATIC_COPY)
  g.bindBufferBase(g.TRANSFORM_FEEDBACK_BUFFER,0,baked)
  g.enable(g.RASTERIZER_DISCARD)
  g.beginTransformFeedback(g.POINTS)
  g.drawArrays(g.POINTS,0,areaLimit)
  g.endTransformFeedback()
  g.disable(g.RASTERIZER_DISCARD)
  g.bindBufferBase(g.TRANSFORM_FEEDBACK_BUFFER,0,null)
  g.deleteTexture(origins)
  g.bindBuffer(g.ARRAY_BUFFER,baked)
  for(let i=4;i<6;i++){
    g.enableVertexAttribArray(i)
    g.vertexAttribPointer(i,4,g.FLOAT,false,32,(i-4)*16)
  }
  g.disableVertexAttribArray(2) // UV is only used by the initial pass
  for(let i=0;i<6;i++)g.vertexAttribDivisor(i,1)
  const lidCount=wasm.lidCount()
  const shortHair=vao(new Uint8Array(heap,wasm.lidRoots(),lidCount*16),16,[
    [3,g.UNSIGNED_SHORT,0],[2,g.UNSIGNED_BYTE,6,true],[2,g.SHORT,8],[4,g.UNSIGNED_BYTE,12,true]],1)
  const lines=whiskers()
  const whisker=vao(lines,40,[[3,g.FLOAT,0],[3,g.FLOAT,12],[3,g.FLOAT,24],[1,g.FLOAT,36]],1)
  const indexed=()=>g.drawElements(g.TRIANGLES,count,g.UNSIGNED_SHORT,0)
  const u={coat:0,oak:1,samples:2,sun:4,footprint:5,shade:6,lids:7,soles:8,
    garden:9,windowLight:10,interior:11,
    brush:[0,0,0,0],stroke:[0,-.8,0],uFaceFrame:new Float32Array(9)}
  const drawRoom=makeRoom(g,{u,vao,target,furniture,sun})
  const mouth=mouthPass(g,{program,vao,u},vertices,shader.pre+shader.view+shader.samples)
  let retro,loading,shine
  function prepareRetro(){
    // Load the optional mesh, atlas and programs together on first use.
    return loading??=Promise.all([import('./retro.js'),binary('retro.bin'),picture('retro.webp')])
      .then(([{makeRetro},mesh,atlas])=>{
        retro=makeRetro(g,{program,vao,target,texture,u,padData,lines,lowFirst,
          pawsVAO:()=>vao(padData,20,layout)},mesh,atlas)
      }).catch(error=>{loading=null;throw error})
  }
  function pick(x,y,press=false){
    const [a,b,c]=u.lens
    const ray=unit(add(add(u.front.map(t=>-t),u.right,(2*x-1)*a),u.up,(1-2*y-c)*b))
    const hit=wasm.pick(...u.eye,...ray)>=0
    if(press){
      if(hit)reflex.touch(restHit)
      else reflex.release()
    }
    return hit?Array.from(contact):null
  }
  let framing=null
  function camera(s,w,h,weights,back,tilt,bones){
    const {yaw,zoom,roll}=s
    const dx=cos(yaw),dz=sin(yaw),aspect=w/h
    u.front=[dx*cos(tilt),sin(tilt),dz*cos(tilt)]
    u.up=[-dx*sin(tilt),cos(tilt),-dz*sin(tilt)]
    u.right=[dz,0,-dx]
    const span=arr=>sum(weights,arr)
    // Fit the animated silhouette to a safe rectangle above the controls.
    // Include depth in the bounds; a raised camera sees more of the back.
    const slope=.247
    const center=[span([-.008,0,-.071,0]),span([.223,.148,.215,.246]),span([.008,.012,0,0])]
    center[1]-=.035*back
    center[2]-=.092*back*roll.side
    const halfH=slope*s.fit, halfW=slope*aspect*(.84-.06*weights[0])
    let left=-10,right=-10,top=-10,bottom=-10
    const {front,up}=u
    for(let i=0;i<vertices*12;i+=12*7){
      const x=data[i]-center[0], y=data[i+1]-center[1], z=data[i+2]-center[2]
      const rx=x*dz-z*dx, ry=up[0]*x+up[1]*y+up[2]*z, depth=x*front[0]+y*front[1]+z*front[2]
      left=max(left,depth*halfW-rx); right=max(right,depth*halfW+rx)
      top=max(top,depth*halfH+ry); bottom=max(bottom,depth*halfH-ry)
    }
    const distance=max((right+left+.016)/(2*halfW),(top+bottom+.008)/(2*halfH),.86+back*.1)
    const target=[distance,(right-left)*.5,(top-bottom)*.5]
    if(!framing||s.reframe)framing=target
    else {
      const fraction=1-Math.exp(-s.dt*(s.moving?20:1.8))
      for(let i=0;i<3;i++) framing[i]+=(target[i]-framing[i])*fraction
    }
    for(let i=0;i<3;i++)center[i]+=framing[1]*u.right[i]+framing[2]*u.up[i]
    const focus=nearest((zoom-1)*.73)
    const eyes=[.2163,.35355,.0842,1]
    // Frame the face and the outstretched forepaw together when supine.
    const paw=roll.side>0?[.134,.006,-.044,1]:[.125,.005,.043,1]
    const foot=(roll.side>0?21:17)*16
    const detail=back*(.5+.37*smooth(2.2,3.35,zoom))
    for(let k=0;k<3;k++){
      const point=sum(eyes,eyes.map((_,i)=>u.head[k+i*4]))
      const pad=sum(paw,paw.map((_,i)=>bones[foot+k+i*4]))
      center[k]+=(point+(pad-point)*detail-center[k])*focus
    }
    const dolly=min(zoom,1.56), vf=slope*dolly/zoom
    u.focusDepth=framing[0]/dolly
    u.eye=add(center,u.front,u.focusDepth)
    // Even at the lowest angle on a tall screen, keep the lens above the oak.
    if(u.eye[1]<.045){
      const pitch=Math.asin((.045-center[1])/u.focusDepth)
      u.front=[dx*cos(pitch),sin(pitch),dz*cos(pitch)]
      u.up=[-dx*sin(pitch),cos(pitch),-dz*sin(pitch)]
      u.eye=add(center,u.front,u.focusDepth)
    }
    u.lens=[vf*aspect,vf,s.shift*(1-focus),2*vf/h]
  }
  const seated=[1,0,0,0]
  function draw(s){
    const {width:w,height:h}=canvas
    const {t,pet,lookX,lookY,strands,roll,dance}=s
    const baseWeights=roll.weights(s.weights)
    const weights=!dance?baseWeights:dance.seat===1?seated:baseWeights.map((v,i)=>v+(seated[i]-v)*dance.seat)
    const back=dance?0:smooth(.06,1.56,roll.phase)
    const tilt=s.tilt+(s.reduced?0:.32*back*(1-smooth(.14,.95,s.tilt)))
    const idle=1-(dance?.blend||0)
    const blink=dance?s.blink*idle+dance.blink*dance.blend:s.blink
    const bones=pose(t,weights,pet*idle,lookX,lookY,roll,dance)
    skeleton.set(bones)
    // Loaf corrections are in world coordinates. Release them as the
    // wrists unfold, before the animal turns onto its flank.
    wasm.skin(blink,weights[0],weights[1]*(1-roll.unfold))
    if(!dance&&roll.correction)wasm.relax(corrections,roll.correction)
    if(dance&&dance.turning>1e-6)wasm.pivot(cos(dance.spin),sin(dance.spin),.078)
    u.jaw=(dance?.jaw||0)*maxJawAngle
    u.tongueCurl=dance?.tongue||0
    if(u.jaw)wasm.jaw(cos(u.jaw),sin(u.jaw))
    u.head=skeleton.subarray(64,80)
    for(let j=0;j<3;j++)u.uFaceFrame.set(u.head.subarray(4*j,4*j+3),j*3)
    u.shut=blink
    u.expression=dance?dance.expression:[0,0,0,0]
    if(!dance||dance.view<1)camera(s,w,h,weights,back,tilt,bones)
    if(dance){
      if(dance.flash)shine??=sparkPass(g,program,u)
      danceCamera(u,dance,w,h,s.fit,s.shift)
    }
    if(s.xr)s.xr.aim(u)
    // Keep the lens still when the foremost paw retracts. Its motion
    // affects the rendered skin and picking, never the camera fit.
    reflex.step(s.dt,wasm,s.reduced)
    g.activeTexture(g.TEXTURE2)
    g.texSubImage2D(tex,0,0,0,768,rows,g.RGBA,g.FLOAT,data)
    const hit=s.touch&&pick(s.touch.x,s.touch.y)
    if(s.touch){
      if(hit)u.brush=[...hit,1]
      else u.brush[3]*=.65
      u.stroke=add(u.right.map(x=>x*s.touch.dx),u.up,-s.touch.dy)
    }else u.brush[3]=min(pet,u.brush[3])
    if(!s.xr&&s.retro&&retro){
      retro(w,h,dance?.flash&&shine)
      return !!hit
    }
    u.density=min(1.65,Math.sqrt(320000/strands))

    g.enable(g.DEPTH_TEST)
    g.depthMask(true)
    g.bindVertexArray(main)
    for(const [i,{framebuffer,unit,size}] of targets.entries()){
      g.bindFramebuffer(g.FRAMEBUFFER,framebuffer)
      g.viewport(0,0,size,size)
      g.clear(g.DEPTH_BUFFER_BIT|g.COLOR_BUFFER_BIT)
      u.pass=i
      ;(i===0?visibility:mask)(u)
      indexed()
      if(i){g.activeTexture(g.TEXTURE0+unit);g.generateMipmap(tex)}
    }
    if(s.xr){s.xr.views(u,cat,hit);return !!hit}
    drawRoom(w,h)
    g.bindFramebuffer(g.FRAMEBUFFER,null)
    g.viewport(0,0,w,h)
    g.clear(g.DEPTH_BUFFER_BIT)
    g.disable(g.DEPTH_TEST)
    g.bindVertexArray(null)
    background(u)
    g.drawArrays(g.TRIANGLES,0,3)
    cat()
    // The cat alone. WebXR paints it once per eye over passthrough.
    function cat(){
    g.enable(g.DEPTH_TEST)
    g.bindVertexArray(main)
    base(u)
    indexed()
    mouth()
    g.bindVertexArray(pawsVAO)
    pads(u)
    g.drawElements(g.TRIANGLES,padCount,g.UNSIGNED_SHORT,0)
    g.blendFunc(g.SRC_ALPHA,g.ONE_MINUS_SRC_ALPHA)
    if(aa)g.enable(g.SAMPLE_ALPHA_TO_COVERAGE)
    else g.enable(g.BLEND)
    g.bindVertexArray(fibres)
    fur(u)
    g.drawArraysInstanced(g.TRIANGLE_STRIP,0,6,strands)
    if(aa)g.disable(g.SAMPLE_ALPHA_TO_COVERAGE)
    g.enable(g.BLEND)
    g.bindVertexArray(down)
    fringe(u)
    g.depthMask(false)
    g.drawArraysInstanced(g.TRIANGLE_STRIP,0,8,downCount)
    g.bindVertexArray(shortHair)
    lidFur(u)
    g.drawArraysInstanced(g.TRIANGLE_STRIP,0,6,lidCount)
    g.depthMask(true)
    g.bindVertexArray(whisker)
    vibrissa(u)
    g.drawArraysInstanced(g.TRIANGLE_STRIP,0,38,lines.length/10)
    g.disable(g.BLEND)
    g.bindVertexArray(null)
    if(dance?.flash)shine()
    }
    return !!hit
  }
  return {draw,pick,prepareRetro,strandStep,release:()=>reflex.release()}
}

function makeRoom(g,{u,vao,target,furniture,sun}){
  const c=cos(.695),s=sin(.695)
  u.roomBasis=new Float32Array([s,0,-c,0,1,0,c,0,s])
  u.light=unit([-.99*s+.19*c,.90,.99*c+.19*s])
  const {vertices,indices,count}=interior()
  const scene=vao(vertices,48,[[3,g.FLOAT,0],[3,g.FLOAT,12],[3,g.FLOAT,24],[3,g.FLOAT,36]])
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer())
  g.bufferData(g.ELEMENT_ARRAY_BUFFER,indices,g.STATIC_DRAW)
  // Furniture and the window mullions are stationary. Bake the directional
  // shadow once, independently of the moving cat and the orbiting camera.
  const shadow=target(u.windowLight,1024,true)
  g.viewport(0,0,shadow.size,shadow.size)
  g.enable(g.DEPTH_TEST)
  g.clear(g.DEPTH_BUFFER_BIT)
  sun(u)
  g.drawElements(g.TRIANGLES,count,g.UNSIGNED_INT,0)

  const tex=g.TEXTURE_2D, color=g.createTexture()
  const framebuffer=g.createFramebuffer(), z=g.createRenderbuffer()
  g.activeTexture(g.TEXTURE0+u.interior)
  g.bindTexture(tex,color)
  g.texParameteri(tex,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE)
  g.texParameteri(tex,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE)
  g.texParameteri(tex,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR)
  g.texParameteri(tex,g.TEXTURE_MAX_LEVEL,6)
  g.bindFramebuffer(g.FRAMEBUFFER,framebuffer)
  g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,tex,color,0)
  g.bindRenderbuffer(g.RENDERBUFFER,z)
  g.framebufferRenderbuffer(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.RENDERBUFFER,z)
  let width=0,height=0,previous
  return (w,h)=>{
    const scale=min(1,Math.sqrt(1152000/(w*h)))
    const a=max(1,Math.round(w*scale)),b=max(1,Math.round(h*scale))
    // Reuse the room across tiny breathing motions. Cat shadows are applied
    // in a later pass, so they continue to update on every frame.
    const camera=[...u.front,...u.up,...u.eye,...u.lens,u.focusDepth]
    if(a===width&&b===height&&camera.every((v,i)=>Math.abs(v-previous[i])<u.lens[3]*.16))return
    previous=camera
    g.activeTexture(g.TEXTURE0+u.interior)
    g.bindFramebuffer(g.FRAMEBUFFER,framebuffer)
    if(a!==width||b!==height){
      g.texImage2D(tex,0,g.RGBA8,a,b,0,g.RGBA,g.UNSIGNED_BYTE,null)
      g.bindRenderbuffer(g.RENDERBUFFER,z)
      g.renderbufferStorage(g.RENDERBUFFER,g.DEPTH_COMPONENT24,a,b)
      if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('室内渲染缓冲不可用')
      width=a;height=b
    }
    g.viewport(0,0,a,b)
    g.clear(g.DEPTH_BUFFER_BIT|g.COLOR_BUFFER_BIT)
    g.bindVertexArray(scene)
    furniture(u)
    g.drawElements(g.TRIANGLES,count,g.UNSIGNED_INT,0)
    // Leave the focus channel intact when blending the small contact shadows.
    g.enable(g.BLEND)
    g.blendFuncSeparate(g.SRC_ALPHA,g.ONE_MINUS_SRC_ALPHA,g.ZERO,g.ONE)
    g.depthMask(false)
    g.drawElements(g.TRIANGLES,indices.length-count,g.UNSIGNED_INT,count*4)
    g.depthMask(true)
    g.disable(g.BLEND)
    g.generateMipmap(tex)
  }
}
