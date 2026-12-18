// Static, metre-scale geometry. Build the whole interior in one indexed buffer.
// The second index range contains soft, horizontal contact decals.
const {cos,sin,PI,abs,min,max,hypot}=Math
const norm=([x,y,z])=>{
  const l=hypot(x,y,z)||1
  return [x/l,y/l,z/l]
}
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x]
const tau=2*PI
const distinct=(a,b)=>abs(a[0]-b[0])+abs(a[1]-b[1])+abs(a[2]-b[2])>1e-8

export function geometry(low=false){
  const vertices=[],triangles=[],decals=[]
  let frame=[0,0,0,1,0]
  function transform(x,y,z){
    const [a,b,c,u,v]=frame
    return [a+u*x+v*z,b+y,c-v*x+u*z]
  }
  function group(x,y,z,angle,draw){
    const prev=frame, c=cos(angle), s=sin(angle)
    frame=[...transform(x,y,z),c*prev[3]-s*prev[4],s*prev[3]+c*prev[4]]
    draw()
    frame=prev
  }

  function surface(n,m,fn,color,mat=0){
    // Keep the same profiles and group transforms, but sample only the
    // silhouettes for the small raster. Floor and garden use their own grid.
    if(low&&mat!==7&&mat!==12){
      if(mat===8){n=Math.ceil(n/6);m=min(3,m)}
      else if(mat===6){n=min(4,n);m=min(2,m)}
      else if(mat===5){n=min(n,n>=48?12:6);m=min(m,6)}
      else {n=min(n,n>40?14:7);m=min(m,6)}
    }
    const start=vertices.length/12, row=n+1, samples=[]
    const rgb=[color>>16&255,color>>8&255,color&255].map(k=>k/255)
    const indices=mat===10?decals:triangles
    for(let j=0;j<=m;j++)for(let i=0;i<=n;i++)samples.push(fn(i/n,j/m))
    for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
      const k=i+row*j
      const [x,y,z,shade=1,normal]=samples[k]
      const du=sub(samples[i<n?k+1:k],samples[i?k-1:k])
      const dv=sub(samples[j<m?k+row:k],samples[j?k-row:k])
      const [nx,ny,nz]=normal||norm(cross(du,dv))
      const [, , ,c,s]=frame
      vertices.push(...transform(x,y,z),c*nx+s*nz,ny,c*nz-s*nx,
        rgb[0]*shade,rgb[1]*shade,rgb[2]*shade,i/n,j/m,mat)
      if(i<n&&j<m){
        const a=k+start
        // A lathed cap, sphere pole or tapered stem may end in a point.
        if(distinct(samples[k],samples[k+1]))indices.push(a,a+1,a+row)
        if(distinct(samples[k+row],samples[k+row+1]))indices.push(a+row,a+1,a+row+1)
      }
    }
  }

  function box(x,y,z,w,h,d,color,mat=0,r=0){
    const size=[w/2,h/2,d/2]
    r=low?0:min(r,.98*min(...size))
    const steps=r?3:1
    const grid=(t,s)=>t===0?-s:t===1?s:(t<.5?-1:1)*(s-r)
    for(let i=0;i<3;i++)for(const sign of [-1,1]){
      const j=(i+1)%3,k=(i+2)%3
      surface(steps,steps,(u,v)=>{
        const p=[0,0,0]
        p[i]=sign*size[i];p[j]=grid(u,size[j]);p[k]=grid(v,size[k])
        let normal
        if(r){
          const q=p.map((a,t)=>Math.sign(a)*min(abs(a),size[t]-r))
          normal=norm(sub(p,q))
          for(let t=0;t<3;t++)p[t]=q[t]+r*normal[t]
        }
        return [p[0]+x,p[1]+y,p[2]+z,1,normal]
      },color,mat)
    }
  }
  function lathe(x,y,z,profile,color,mat=0,n=32){
    const m=profile.length-1
    surface(n,m,(u,v)=>{
      const j=Math.round(v*m),[r,h,shade=1]=profile[j]
      const [ar,ah]=profile[max(0,j-1)],[br,bh]=profile[min(m,j+1)]
      const a=cos(tau*u),b=sin(tau*u)
      return [x+r*a,y+h,z+r*b,shade,norm([a*(bh-ah),ar-br,b*(bh-ah)])]
    },color,mat)
  }
  function ball(x,y,z,rx,ry,rz,color,mat=0,n=16){
    surface(n,Math.ceil(n/2),(u,v)=>{
      const a=cos(tau*u)*sin(PI*v),b=-cos(PI*v),c=sin(tau*u)*sin(PI*v)
      return [x+rx*a,y+ry*b,z+rz*c,1,norm([a/rx,b/ry,c/rz])]
    },color,mat)
  }
  function rod(a,b,r0,r1,color,mat=0,n=10){
    if(low&&max(r0,r1)<.005)return
    if(low)n=min(n,5)
    const axis=norm(sub(b,a))
    const ax=norm(cross(axis,abs(axis[1])<.95?[0,1,0]:[1,0,0])),az=cross(axis,ax)
    surface(n,1,(u,v)=>{
      const radial=ax.map((x,k)=>x*cos(tau*u)+az[k]*sin(tau*u))
      const p=(v?b:a).map((x,k)=>x+radial[k]*(v?r1:r0))
      return [...p,1,radial]
    },color,mat)
  }
  function shadow(x,z,rx,rz,opacity,y=.001){
    surface(1,1,(u,v)=>[x+(2*u-1)*rx,y,z+(2*v-1)*rz,opacity],0xffffff,10)
  }
  function finish(){
    const indices=new Uint32Array(triangles.length+decals.length)
    indices.set(triangles);indices.set(decals,triangles.length)
    return {vertices:new Float32Array(vertices),indices,count:triangles.length}
  }
  return {surface,box,group,ball,lathe,rod,shadow,finish}
}
