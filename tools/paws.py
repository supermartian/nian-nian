"""Bind 24 sculpted pads to the same deforming triangles as the paw fur."""
import struct
from pathlib import Path

import numpy as np
import cv2

OUT = Path(__file__).resolve().parents[1] / 'public'

# Each column follows one digit. Coordinates in mm in the sole plane (+Z, +X).
# The fore and hind toes have different arcs, and the feet aren't mirror images.
SOLES = [
    [(30,132), (41,138), (52,136), (61,126), (42,115)],
    [(-60,136), (-51,145), (-40,146), (-30,138), (-44,124)],
    [(43,-138), (55,-132), (66,-135), (75,-144), (56,-155)],
    [(-73,-108), (-64,-101), (-53,-98), (-43,-104), (-57,-119)]
]
# Soft paired peaks on the leading edge, three lobes at the heel.
PALM = np.array([
    [0,.84],[.27,.94],[.53,.68],[.87,.32],[1,-.29],[.92,-.78],
    [.71,-1],[.53,-.94],[.31,-.75],[0,-.82],[-.31,-.75],[-.54,-.94],
    [-.75,-.93],[-.95,-.61],[-.99,-.15],[-.86,.34],[-.5,.69],[-.25,.96]
])
ORIGINS = [(44,122),(-44,130),(57,-149),(-57,-114)]


def unit(a):
    return a/np.maximum(1e-9, np.linalg.norm(a,axis=1,keepdims=True))


def dome(palm, rx, ry, height, angle):
    sectors, rings = (90,16) if palm else (24,9)
    t = np.arange(sectors)/sectors
    if palm:
        # Periodic Catmull-Rom outline, sampled on concentric rings.
        i = (t*len(PALM)).astype(int)
        s = (t*len(PALM)-i)[:,None]
        a,b,c,d = [PALM[(i+k)%len(PALM)] for k in (-1,0,1,2)]
        edge = b+.5*s*(c-a+s*(2*a-5*b+4*c-d+s*(3*(b-c)+d-a)))
    else:
        x,y = np.sin(t*2*np.pi),np.cos(t*2*np.pi)
        edge = np.column_stack((x*(1-.10*y),y))
    # A reversal here would fold a radial strip over its neighbour.
    assert np.all(edge[:,0]*np.roll(edge[:,1],-1) < edge[:,1]*np.roll(edge[:,0],-1))
    r = np.sin(np.arange(1,rings+1)*np.pi/(2*rings))
    # Keep the crown smooth. The indented heel outline should affect only
    # the last few millimetres, not send a sharp ridge to the centre.
    radial = edge/np.linalg.norm(edge,axis=1,keepdims=True)
    q = r[:,None,None]
    surface = q*(radial+(edge-radial)*q**3)
    uv = np.vstack(([0,0],surface.reshape(-1,2)))
    r = np.r_[0,np.repeat(r,sectors)]
    x,y = uv.T
    cleft = np.zeros(len(r))
    if palm:
        # Two tapering channels separate the three rounded cushions.
        cleft = np.exp(-((np.abs(x)-.32+.045*y)/.125)**2)*np.clip(.46-y,0,1)
    h = height*np.sqrt(np.maximum(0,1-r*r))*(1-.36*cleft)-.58
    c,s = np.cos(angle),np.sin(angle)
    xy = uv @ np.array([[rx*c,-rx*s],[ry*s,ry*c]])
    idx = []
    for i in range(sectors):
        a,b = i+1,(i+1)%sectors+1
        idx.append((0,a,b))
        for _ in range(1,rings):
            idx.extend([(a,a+sectors,b),(b,a+sectors,b+sectors)])
            a,b = a+sectors,b+sectors
    return xy,h,r,cleft,np.array(idx),xy[-sectors:]


def project(points,tri,xy,axes):
    """Raycast from below, from behind the wrist or from the medial side."""
    u,v,w,sign = axes
    faces = points[tri][:,:,[u,v,w]]
    near = (faces[:,:,:2].min(1)<=xy.max(0)) & (faces[:,:,:2].max(1)>=xy.min(0))
    tri,faces = tri[near.all(1)],faces[near.all(1)]
    a,b,c = faces.transpose(1,0,2)
    p,q = b-a,c-a
    dx,dy = (xy[:,None,:]-a[:,:2]).transpose(2,0,1)
    det = p[:,0]*q[:,1]-p[:,1]*q[:,0]
    with np.errstate(divide='ignore',invalid='ignore'):
        wb = (dx*q[:,1]-dy*q[:,0])/det
        wc = (dy*p[:,0]-dx*p[:,1])/det
        depth = sign*(a[:,2]+wb*p[:,2]+wc*q[:,2])
    weights = np.stack([1-wb-wc,wb,wc],axis=2)
    depth = np.where((weights>=-1e-7).all(2),depth,np.inf)
    if not np.isfinite(depth.min(1)).all():
        raise ValueError(f'Pad extends outside foot near {xy[~np.isfinite(depth.min(1))][0]}')
    pick = depth.argmin(1)
    return tri[pick],weights[np.arange(len(xy)),pick]


def bake():
    skin = (OUT/'calico.skin').read_bytes()
    n,m = struct.unpack_from('<II',skin)
    data = np.frombuffer(skin,'u1',20*n,8).reshape(n,20)
    p = data[:,:6].copy().view('<i2')/60.
    norm = unit(data[:,6:9].copy().view('i1').astype(float))
    triangles = np.frombuffer(skin,'<u2',m,8+n*20).reshape(-1,3)
    vertices,indices = [],[]
    # Four 64 mm tiles. Signed distance drives fur exclusion and contact shade.
    tiles = []
    count = 0
    for j,sole in enumerate(SOLES):
        sign = 1 if j%2==0 else -1
        front = j<2
        below = (p[:,1]<66)&(p[:,2]*sign>0)&((p[:,0]>0)==front)
        tris = triangles[below[triangles].all(1)]
        mask = np.zeros((256,256),'u1')
        pads = []
        for i,center in enumerate(sole[:4]):
            outer = i in (0,3)
            pads.append((center,(2,0,1,1),3.82 if outer else 4.15,
                         5.15 if outer else 5.85,2.95,[.42,.18,-.17,-.47][i]-.10*sign))
        pads.append((sole[4],(2,0,1,1),12.8 if front else 12.1,9.65,4.3,.12*sign))
        if front:
            pads.append(((43*sign,42),(2,1,0,1),5.4,6.2,3.2,-.18*sign))
            pads.append((((120,24) if j==0 else (128,25)),(0,1,2,sign),3.1,3.8,2.6,-.35))
        for i,(center,axes,rx,ry,h,angle) in enumerate(pads):
            xy,height,r,cleft,idx,edge2d = dome(i==4,rx,ry,h,angle)
            if i<=4:
                contour = (edge2d+center-ORIGINS[j])*4+127.5
                cv2.fillPoly(mask,[np.rint(contour).astype('i4')],255)
            ids,w = project(p,tris,xy+center,axes)
            normal = unit((norm[ids]*w[:,:,None]).sum(1))
            pos = (p[ids]*w[:,:,None]).sum(1)+normal*height[:,None]
            a,b,c = pos[idx].transpose(1,0,2)
            area = np.cross(b-a,c-a)
            if np.sum(area*normal[idx[:,0]])<0:
                idx = idx[:,::-1]
                area = -area
            smooth = np.zeros_like(pos)
            for k in range(3):
                np.add.at(smooth,idx[:,k],area)
            # Encode smooth normals in the local frame of the skin triangle.
            # Reconstruct that frame after SIMD skinning, even on a bent wrist.
            edge = p[ids[:,1]]-p[ids[:,0]]
            bitangent = unit(np.cross(normal,edge))
            basis = np.stack([np.cross(bitangent,normal),bitangent,normal],axis=1)
            local = (unit(smooth)[:,None,:]*basis).sum(2)
            shade = np.minimum(1,.74*cleft+.78*r**6)
            # 20 bytes: indices, two barycentric weights, offset (microns),
            # normal & occlusion, material coordinates, radius and pigment.
            buf = np.empty((len(r),20),'u1')
            buf[:,:6].view('<u2')[:] = ids
            buf[:,6:10].view('<u2')[:] = np.rint(w[:,:2]*65535)
            buf[:,10:12].view('<i2')[:,0] = np.rint(height*1000)
            buf[:,12:16].view('i1')[:] = np.rint(np.column_stack((local,shade))*127)
            buf[:,16:18] = np.rint(xy*9+128)
            buf[:,18] = np.rint(r*255)
            buf[:,19] = (37*i+101*j)%256
            vertices.append(buf)
            indices.append(idx+count)
            count += len(r)
        distance = cv2.distanceTransform(255-mask,cv2.DIST_L2,5)-cv2.distanceTransform(mask,cv2.DIST_L2,5)
        tiles.append(cv2.resize(np.clip(128+distance*4,0,255).astype('u1'),(128,128),interpolation=cv2.INTER_AREA))
    idx = np.concatenate(indices)
    assert count<65536
    raw = struct.pack('<II',count,idx.size)+np.concatenate(vertices).tobytes()+idx.astype('<u2').tobytes()
    raw += np.hstack(tiles).tobytes()
    (OUT/'paws.bin').write_bytes(raw)
    print(f'Paws: {count} vertices, {len(idx)} faces, {len(raw)} bytes')


if __name__ == '__main__':
    bake()
