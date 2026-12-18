"""Bake an articulated, indexed-to-the-original-skin low-poly cat.

Each corner of retro.bin holds a uint16 sample ID, three int16 rest
coordinates and two normalized uint16 coordinates into retro.webp.
"""
from pathlib import Path
import struct
import subprocess

import cv2
import numpy as np

from paws import SOLES

OUT = Path(__file__).resolve().parents[1] / 'public'
TARGET = 2048


def poses():
    """Evaluate joint transforms AND corrective shapes with the runtime rig."""
    code = """
    import {readFileSync} from 'node:fs'
    import {pose} from './pose.js'
    import {BellyRoll} from './roll.js'
    const {instance:{exports:e}}=await WebAssembly.instantiate(readFileSync('groom.wasm'))
    const heap=e.memory.buffer, mesh=readFileSync('calico.skin'), shoulder=readFileSync('belly.bin')
    for(const [addr,data] of [[e.mesh(),mesh],[e.fold(),readFileSync('fold.bin')],
         [e.normal(),readFileSync('norm.bin')],[e.shoulder(),shoulder]])new Uint8Array(heap,addr,data.length).set(data)
    e.init(0)
    const rig=new Float32Array(heap,e.rig(),480)
    const samples=new Float32Array(heap,e.samples(),12*mesh.readUInt32LE(0))
    const points=new Float32Array(samples.length/4)
    for(const [index,t,side] of [[0,0],[1,0],[2,.18],[1,.8,1],[1,2,-1]]){
      const roll=new BellyRoll()
      if(side){roll.age=1.8;roll.side=side}
      const w=[0,0,0,0]
      w[index]=1
      rig.set(pose(t,w,0,0,0,roll))
      e.skin(0,w[0],w[1]*(1-roll.unfold))
      if(side)e.relax(shoulder.length/14,roll.correction)
      for(let i=0;i<points.length;i+=3)points.set(samples.subarray(i*4,i*4+3),i)
      process.stdout.write(Buffer.from(new Uint8Array(points.buffer)))
    }
    """
    data = subprocess.check_output(['node', '--input-type=module', '-e', code], cwd=OUT)
    return np.frombuffer(data, '<f4').reshape(5, -1, 3)*1000.


def edges(f):
    a, b = f.ravel(), np.roll(f, -1, axis=1).ravel()
    return np.unique((np.minimum(a,b)<<16) + np.maximum(a,b), return_counts=True)


def clean(f):
    # Quantisation of the source scan leaves a few submillimetre slivers.
    # Close those and any doubled facets after contractions, keeping the
    # same geometric vertex on either side of the old UV seams.
    while True:
        a,b,c = f.T
        f = f[(a!=b)&(b!=c)&(c!=a)]
        e, count = edges(f)
        if np.all(count==2):
            return f, e
        e = e[count!=2]
        group = np.arange(f.max()+1)
        a,b = e>>16, e&65535
        np.minimum.at(group,b,a)
        f = group[f]


def normals(p,f):
    a,b,c = f.T
    return np.cross(p[b]-p[a],p[c]-p[a])


def planes(p, f):
    n = normals(p,f)
    # Squared distance to the tangent plane, weighted by the triangle area.
    n /= np.sqrt(np.maximum(np.linalg.norm(n,axis=1),1e-12))[:,None]
    plane = np.column_stack([n,-(n*p[f[:,0]]).sum(1)])
    error = plane[:,:,None]*plane[:,None,:]
    q = np.zeros((len(p),4,4))
    for j in f.T:
        np.add.at(q,j,error)
    return q


def simplify(p, f, frames, reference):
    # A sample at each pad centre keeps individual toe movements intact.
    keep = np.zeros(len(p), bool)
    for sole in SOLES:
        for z,x in sole:
            keep[np.argmin(np.sum((p-[x,1,z])**2,axis=1))] = True

    f,e = clean(f)
    x,y,z = p.T
    # Hold a tighter tolerance on the face, toes and clipped ear.
    face = (x>127)&(y>288)&(z>7)
    importance = 1.+3.*face+9.*((y<37)|((y>389)&face))
    importance += 19.*(face & (x*.555+z*.832>178) & (y<376))
    importance += 2.*((x < -146)&(y>309))
    # Use twice the weight for the bind pose, which drives all UVs.
    modes = [p,p,*frames]
    Q = np.stack([planes(q, f) for q in modes],axis=1)
    points = np.stack([np.column_stack([q,np.ones(len(q))]) for q in modes],axis=1)
    while len(f)>TARGET:
        a,b = e>>16, e&65535
        def cost(src,dst):
            v = points[dst]
            return np.einsum('ijk,ijkl,ijl->i',v,Q[src],v)*importance[src]
        ab,ba = cost(a,b),cost(b,a)
        ab[keep[a]] = np.inf
        ba[keep[b]] = np.inf
        err = np.minimum(ab,ba)
        err += .015*((p[a]-p[b])**2).sum(1)**2*(importance[a]+importance[b])
        # Independent sets of low-cost half-edge collapses. Always contract
        # onto a real vertex, never an unskinned average between two joints.
        src,dst = np.where(ab<ba,a,b),np.where(ab<ba,b,a)
        choice = np.argsort(err,kind='stable')
        choice = choice[np.isfinite(err[choice])]
        blocked = bytearray(len(p))
        picks = []
        budget = min(len(f)//8+1, (len(f)-TARGET+1)//2)
        for i in choice:
            u,v = src[i],dst[i]
            if not blocked[u] and not blocked[v]:
                picks.append(i)
                blocked[u]=blocked[v]=1
                if len(picks)==budget:
                    break
        if not picks:
            raise ValueError('No remaining free edge to contract')
        u,v = src[picks],dst[picks]
        np.add.at(Q,v,Q[u])
        importance[v] = np.maximum(importance[v],importance[u])
        mapping = np.arange(len(p))
        mapping[u] = v
        f,e = clean(mapping[f])
    # Manifold repair can discard a locked centre inside a collapsed
    # sliver. Re-anchor the nearest free sole vertex before flipping edges.
    for anchor in np.setdiff1d(np.flatnonzero(keep),f):
        free = np.unique(f[~keep[f]])
        match = np.argmin(((p[free]-p[anchor])**2).sum(1))
        f[f==free[match]] = anchor
    return regularize(p,f,reference)


def regularize(p,f,reference):
    # A bent wrist and a thin ear expose poorly placed diagonals. Flip only
    # shared diagonals where the worst triangle becomes better aligned with
    # the original surface. Never introduce a duplicate or a degenerate edge.
    def merit(t):
        normal=normals(p,t)
        a,b,c=p[t].transpose(1,0,2)
        quality=(normal*reference[t].mean(1)).sum(1)
        return quality/np.maximum(1e-12,((a-b)**2+(b-c)**2+(c-a)**2).sum(1))
    for _ in range(5):
        al,bl,cl=(np.roll(f,-k,axis=1).ravel() for k in range(3))
        codes=(np.minimum(al,bl)<<16)+np.maximum(al,bl)
        ab,ba=np.argsort(codes).reshape(-1,2).T
        i,j=ab//3,ba//3
        u,v,a,b=al[ab],bl[ab],cl[ab],cl[ba]
        k1=np.column_stack([u,b,a])
        k2=np.column_stack([v,a,b])
        base=merit(f)
        old=np.minimum(base[i],base[j])
        new=np.minimum(merit(k1),merit(k2))
        valid=(old < .125)&(new>old+.026)&(new>.035)
        busy=set()
        linked=set(codes)
        flips=0
        for k in np.argsort(old-new):
            if not valid[k] or i[k] in busy or j[k] in busy:continue
            code=(min(a[k],b[k])<<16)+max(a[k],b[k])
            if code in linked:continue
            busy.update([i[k],j[k]])
            linked.add(code)
            f[i[k]]=k1[k]
            f[j[k]]=k2[k]
            flips+=1
        if not flips:break
    return f


def eyelids(p, color):
    # Erase the painted pupils under the animated eye shader. Keep the
    # same fitted seam and portrait projection as public/face.js.
    x, y, z = (p-[216.3,353.55,84.2]).T
    lateral = x*.8320503-z*.5547002
    depth = x*.5547002+z*.8320503
    u = np.abs(lateral)-25.5
    v = y-.2*np.sign(lateral)-.15*u
    coverage = np.clip((1.58-np.hypot(u/10.45,v/8.8))/.39,0,1)
    mask = (depth > -14)&(coverage>0)
    t = np.clip(u[mask]/10.45,-1.1,1.1)
    seam = np.where(lateral[mask]<0,
        -5.57+t*(-.855+t*(1.492+t*(1.428-.646*t))),
        -5.21+t*(-.598+t*(1.066+t*(1.565-.475*t))))
    d = v[mask]+1.9-1.8*t*t
    v_lid = seam+.15*u[mask]+d+np.where(d>0,2.4,-2.4)
    xy = np.column_stack((362+7.52*lateral[mask],172-7.53*v_lid))
    lids = cv2.imread(str(OUT/'lids.webp'))
    samples = cv2.remap(lids,xy[:,None,:].astype('f4'),None,cv2.INTER_LINEAR)[:,0]
    color[mask] += coverage[mask,None]*(samples-color[mask])


def atlas(p,n,uv,f):
    # Two separate triangular UV islands in each 16x16 tile with a
    # protected gutter. Project every texel in 3D, across atlas seams.
    size, tile = 512,16
    cv2.setRNGSeed(35)
    cloud = np.hstack((p,n*2)).astype('f4')
    index = cv2.flann_Index(cloud,dict(algorithm=1,trees=2))
    coat = cv2.imread(str(OUT/'coat.webp'))
    xy = (uv*coat.shape[0]-.5).astype('f4')
    tex = np.vstack([cv2.remap(coat,xy[i:i+16000,None,:],None,cv2.INTER_LINEAR,
                              borderMode=cv2.BORDER_REPLICATE)[:,0] for i in range(0,len(xy),16000)])
    tex = tex.astype(float)
    eyelids(p, tex)
    patch = np.zeros((size,size,3),'u1')
    k = np.arange(len(f))
    xy = np.stack([(k//2)%32,k//64],axis=1)*tile
    corners = np.array([[1.5,1.5],[12.5,1.5],[1.5,12.5]])
    corners = xy[:,None,:]+np.where((k%2)[:,None,None],tile-corners,corners)
    grid = np.indices((tile-2,tile-2)).reshape(2,-1).T+1
    for side in (0,1):
        ids = np.arange(side,len(f),2)
        # With nearest sampling and centres inset by 1.5 texels, the
        # outer rows and exact diagonal are never read. Leave them empty.
        cells = grid[grid.sum(1)<15] if not side else grid[grid.sum(1)>15]
        bc = ((cells+.5 if not side else tile-.5-cells)-1.5)/11
        bc = np.maximum(0,np.column_stack((1-bc.sum(1),bc)))
        bc /= bc.sum(1)[:,None]
        pts = (bc@cloud[f[ids]]).reshape(-1,6)
        nn,d = index.knnSearch(pts.astype('f4'),4,params=dict(checks=16))
        w = 1/(.14+d)
        color = (tex[nn]*w[:,:,None]).sum(1)/w.sum(1)[:,None]
        x,y = (xy[ids,None,:]+cells).reshape(-1,2).T
        patch[y,x] = np.rint(color)
    return patch, np.rint(corners/size*65535).astype('<u2')


def bake():
    data = (OUT/'calico.skin').read_bytes()
    count,nidx = struct.unpack_from('<II',data)
    v = np.frombuffer(data,'u1',20*count,8).reshape(count,20)
    raw = v[:,:6].copy().view('<i2')
    uv = v[:,16:].copy().view('<u2')/65535.
    normals = v[:,6:9].view('i1')/127.
    idx = np.frombuffer(data,'<u2',nidx,8+20*count).reshape(-1,3)
    unique,rep,weld = np.unique(raw, axis=0, return_index=True, return_inverse=True)
    f = simplify(unique/60.,weld.reshape(-1)[idx],poses()[:,rep],normals[rep])
    # Every directed edge must have exactly one opposite edge.
    a, b = f.ravel(), np.roll(f, -1, axis=1).ravel()
    assert len(f)<=TARGET and np.all(edges(f)[1]==2)
    assert np.array_equal(np.sort((a<<16)+b), np.sort((b<<16)+a))
    assert len(np.unique(np.sort(f,axis=1),axis=0)) == len(f)
    ids = rep[f]
    patch,coords = atlas(raw/60.,normals,uv,ids)
    out = np.empty((len(f),3,6),'<u2')
    out[:,:,0] = ids
    out[:,:,1:4] = raw[ids]
    out[:,:,4:] = coords
    quant = np.rint(np.rint(patch*(31/255))*(255/31)).astype('u1')
    # Lossless WebP stores the RGB555 palette without chroma bleed into
    # the tiny neighbouring UV islands.
    if not cv2.imwrite(str(OUT/'retro.webp'),quant,[cv2.IMWRITE_WEBP_QUALITY,101]):
        raise OSError('Unable to write retro.webp')
    (OUT/'retro.bin').write_bytes(out.tobytes())
    print(len(np.unique(f)),'vertices',len(f),'triangles')


if __name__ == '__main__':
    bake()
