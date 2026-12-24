// Small overlays for mixed reality: the pointer ribbon, contact discs, floor
// rings and the textured menu panel. They share project() with the cat, so
// depth tests against her fur agree.
import {pre,view} from './light.js'

const vs=pre+view+`
in vec3 position;
in vec2 coord;
out vec2 st;
void main(){st=coord;gl_Position=project(position);}`
const fs=pre+`
in vec2 st;
uniform vec4 tint;
uniform int shape;
uniform sampler2D panel;
out vec4 pixel;
void main(){
  if(shape==3){
    vec4 c=texture(panel,st);
    pixel=vec4(c.rgb,c.a*tint.a);
    return;
  }
  float r=shape==0?abs(st.y):shape==1?length(st):abs(length(st)-.72)/.28;
  if(r>1.)discard;
  pixel=vec4(tint.rgb,tint.a*(1.-smoothstep(.55,1.,r)));
}`
export const RIBBON=0, DISC=1, RING=2, PANEL=3
const unit=15

export function createDraw(gl){
  const p=gl.createProgram()
  for(const [type,source] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
    const s=gl.createShader(type)
    gl.shaderSource(s,source)
    gl.compileShader(s)
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
    gl.attachShader(p,s)
    gl.deleteShader(s)
  }
  gl.bindAttribLocation(p,0,'position')
  gl.bindAttribLocation(p,1,'coord')
  gl.linkProgram(p)
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
  const loc={}
  for(const name of ['eye','right','up','front','lens','tint','shape','panel'])loc[name]=gl.getUniformLocation(p,name)
  const vao=gl.createVertexArray(), buffer=gl.createBuffer()
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0,3,gl.FLOAT,false,20,0)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1,2,gl.FLOAT,false,20,12)
  gl.bindVertexArray(null)
  let texture=null

  // Upload a canvas for the panel shape. Uses its own texture unit and
  // restores the active one, since the renderer relies on its bindings.
  function image(canvas){
    const active=gl.getParameter(gl.ACTIVE_TEXTURE)
    gl.activeTexture(gl.TEXTURE0+unit)
    if(!texture){
      texture=gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D,texture)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
    }else gl.bindTexture(gl.TEXTURE_2D,texture)
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,canvas)
    gl.activeTexture(active)
  }

  // Each quad is four corners in triangle-strip order with its coordinates.
  function quads(u,list){
    if(!list.length)return
    const data=new Float32Array(list.length*20)
    list.forEach(({corners},i)=>corners.forEach(([q,s,t],k)=>data.set([q[0],q[1],q[2],s,t],i*20+k*5)))
    const active=gl.getParameter(gl.ACTIVE_TEXTURE)
    gl.useProgram(p)
    gl.uniform3fv(loc.eye,u.eye);gl.uniform3fv(loc.right,u.right)
    gl.uniform3fv(loc.up,u.up);gl.uniform3fv(loc.front,u.front)
    gl.uniform4fv(loc.lens,u.lens)
    gl.uniform1i(loc.panel,unit)
    gl.activeTexture(gl.TEXTURE0+unit)
    gl.bindTexture(gl.TEXTURE_2D,texture)
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STREAM_DRAW)
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
    gl.depthMask(false)
    list.forEach(({shape,tint,depth=true},i)=>{
      if(depth)gl.enable(gl.DEPTH_TEST);else gl.disable(gl.DEPTH_TEST)
      gl.uniform1i(loc.shape,shape)
      gl.uniform4fv(loc.tint,tint)
      gl.drawArrays(gl.TRIANGLE_STRIP,i*4,4)
    })
    gl.enable(gl.DEPTH_TEST)
    gl.depthMask(true)
    gl.disable(gl.BLEND)
    gl.bindVertexArray(null)
    gl.activeTexture(active)
  }
  return {image,quads}
}

// Corner helpers. Coordinates follow each shape: ribbons use t across the
// width, discs and rings run -1..1, panels map the canvas with v down.
const add=(a,b,s=1)=>a.map((v,i)=>v+s*b[i])
export function ribbon(a,b,side){
  return [[add(a,side,-1),0,-1],[add(a,side),0,1],[add(b,side,-1),1,-1],[add(b,side),1,1]]
}
export function square(c,x,y,r){
  return [[-1,-1],[1,-1],[-1,1],[1,1]].map(([s,t])=>[add(add(c,x,s*r),y,t*r),s,t])
}
export function panel(c,x,y,w,h){
  return [[-1,1,0,0],[1,1,1,0],[-1,-1,0,1],[1,-1,1,1]].map(([s,t,a,b])=>[add(add(c,x,s*w/2),y,t*h/2),a,b])
}
