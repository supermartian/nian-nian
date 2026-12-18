"""Bake soft-tissue corrections for seated, tucked and belly-up poses.

Run after the rig has been built. The values are displacements (mm / 4)
and differences of unit normals (1 / 64), both in post-skin space.
"""
import struct
import subprocess
from pathlib import Path
import numpy as np
from body import ramp

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public'


def length(v):
    return np.sqrt(np.sum(v*v, axis=-1, keepdims=True))


def unit(v):
    return v / np.maximum(1e-9, length(v))


def bell(x, center, width):
    return np.exp(-((x-center)/width)**2)


def fade(x, lo, hi):
    return ramp((x-lo)/(hi-lo))


def load():
    source = (OUT/'calico.skin').read_bytes()
    n,m = struct.unpack_from('<II',source)
    data = np.frombuffer(source,'u1',20*n,8).reshape(n,20)
    p = data[:,:6].copy().view('<i2') / 60.
    norm = data[:,6:9].copy().view('i1') / 127.
    w = data[:,9:12] / 255.
    w = np.column_stack((w,1-w.sum(1)))
    joints = data[:,12:16]
    idx = np.frombuffer(source,'<u2',m,8+n*20).reshape(-1,3)
    # Solve on the welded mesh. A split UV edge must never open when bent.
    u, first, weld = np.unique(p, axis=0, return_index=True, return_inverse=True)
    weld = weld.flatten()
    return u,norm[first],joints[first],w[first],weld[idx],weld


def matrices():
    code="""import {pose} from './pose.js';
    const send = b=>process.stdout.write(Buffer.from(b.slice().buffer))
    const loaf=[0,1,0,0]
    send(pose(0,[1,0,0,0]))
    send(pose(0,loaf))
    for (const side of [1,-1]) {
      send(pose(0,loaf,.5,0,0,{phase:1.8,side,stir:0}))
    }"""
    raw = subprocess.check_output(['node','--input-type=module','-e',code],cwd=OUT)
    return np.frombuffer(raw,'<f4').reshape(4,30,4,4).transpose(0,1,3,2)


class Surface:
    def __init__(self,p,tri):
        self.p = p
        self.tri = tri
        edges = np.stack((tri,np.roll(tri,1,axis=1)),axis=-1).reshape(-1,2)
        a,b = np.unique(np.vstack((edges,edges[:,::-1])),axis=0).T
        self.a, self.b = a,b
        w = 1/np.maximum(1.,length(p[a]-p[b]).ravel())
        self.weight = w / np.bincount(a,w)[a]

    def mean(self,q):
        return np.column_stack([np.bincount(self.a, self.weight * k[self.b], minlength=len(q)) for k in q.T])

    def normals(self,q):
        i,j,k = self.tri.T
        v = np.cross(q[j]-q[i],q[k]-q[i])
        return unit(np.column_stack([np.bincount(self.tri.ravel(),np.repeat(k,3),minlength=len(q)) for k in v.T]))


def skin(p,norm,joints,w,bones):
    m = np.einsum('nj,njrc->nrc', w,bones[joints])
    q = np.einsum('nrc,nc->nr',m[:,:3,:3],p) + m[:,:3,3]*1000
    n = unit(np.einsum('nrc,nc->nr',m[:,:3,:3],norm))
    return q,n


def solve(mesh,norm,joints,w,bones,loaf):
    p = mesh.p
    x,y,z = p.T
    q,n = skin(p,norm,joints,w,bones)
    tx,ty,tz = q.T
    tail = ((joints>=7)&(joints<=13))*w
    trunk = 1-tail.sum(axis=1)
    rump = fade(x,25,-90)*fade(y,15,88)*fade(y,310,185)*trunk
    belly = bell(x,0,75)*fade(y,90,130)*fade(y,235,158)
    knee = bell(y,133,55)*bell(x,-86,59)
    wrist = fade(x,18,80)*fade(y,174,83)*fade(y,5,46)
    d = np.zeros_like(q)
    if loaf:
        # The abdomen and thighs settle between the tucked feet. Extra
        # volume spills laterally toward the flanks and fills the haunches.
        d[:,0] += 11*knee + 3*wrist
        d[:,1] -= 13*knee + 12*rump + 5*belly + 25*bell(x,158,55)*bell(y,175,43)
        d[:,2] += (14*rump + 8*knee + 16*belly)*np.tanh(tz/35)
        # Fold each transverse ring of the wrist onto a compact arc.
        # The last few rings of toes lie flat on the supporting plane.
        a = np.clip((62-y)/51,0,1)*np.pi
        radial = x+4.5*np.sign(z)-114.-8*fade(y,36,9)
        sole = 20+np.cos(a)*(10+.7*radial)
        contact = .35+2*np.logaddexp(0,(sole-.35)*.5)
        arc = np.column_stack((118+np.sin(a)*(19+.77*radial)-np.maximum(11-y,0)-np.maximum(y-62,0),
                               contact,z*1.21+np.sign(z)*(-20-6*fade(y,44,8))))
        mask = fade(x,26,61)*fade(y,100,59)
        d += (arc-q-d)*mask[:,None]
    else:
        d[:,0] += 17*knee - 14*belly
        d[:,1] -= 8*knee + 18*rump
        d[:,1] += 9*belly
        d[:,2] += (8*rump + 10*knee + 4*belly)*np.tanh(tz/35)
        # The knee presses into the flank. Lift the fold toward the
        # rear and spread the soft tissue along the outside of the thigh.
        fold = bell(x,-63,47)*bell(y,157,47)*fade(abs(z),30,57)
        d[:,0] += fold*9
        d[:,1] += fold*10
        d[:,2] += fold*np.sign(z)*11
        bib = fade(x,54,142)*fade(y,122,205)*fade(y,322,244)
        d[:,0] -= 9*bib*fade(tx,82,148)
        d[:,1] -= 5*bib
        d[:,2] -= 4*bib*np.tanh(tz/39)
    d[:,1] -= 4*tail.sum(axis=1)*fade(ty,60,27)
    d[:,1] = np.maximum(d[:,1], np.minimum(0,1-ty))
    d[:,1] += 7*fade(ty,15,-3)*fade(y,96,132)
    target = q+d
    # Fair the compressed folds while retaining scan detail at the paws,
    # in the face, on the upright arms and along the tail.
    relax = fade(y,8,75)*fade(y,301,192)*trunk
    if not loaf:
        relax *= fade(x,130,43)
        relax = np.maximum(relax,bib*.87)
    hold = .015 + .20*(1-relax)
    if loaf:
        relax += (1-relax)*mask*.22
        hold += .26*mask
    else:
        hold *= 1-.72*fold
    r = target.copy()
    for _ in range(55):
        r += .76*relax[:,None]*(mesh.mean(r)-r+hold[:,None]*(target-r))
        r[:,1] = np.maximum(r[:,1],0)
    delta = r-q
    # Redistribute normal change across the rings surrounding a joint.
    g = mesh.normals(r)
    if np.mean((g*n).sum(axis=1)) < 0:
        g = -g
    for _ in range(3):
        g = unit(g+2*mesh.mean(g))
    blend = fade(y,10,68)*fade(y,296,203)*trunk
    if not loaf:
        blend *= fade(x,130,48)
        blend = np.maximum(blend,bib*.87)
    else:
        blend = np.maximum(blend,mask)
    dn = unit(n+blend[:,None]*(g-n))-n
    print('loaf' if loaf else 'sit','extreme corrections',delta.min(0),delta.max(0))
    return delta,dn


def shoulders(mesh,norm,joints,w,bones):
    # The scapula turns further than the head. Relax the fold along their
    # shared boundary without touching the face, paws or ear silhouettes.
    x,y,z = mesh.p.T
    mask = fade(x,12,74)*fade(y,38,104)*fade(y,331,298)
    skull = (((joints>=4)&(joints<=6))*w).sum(axis=1)
    mask *= fade(skull,.92,.33)
    q,n = skin(mesh.p,norm,joints,w,bones)
    q[:,1] = np.maximum(q[:,1],0)
    v = q.copy()
    for _ in range(65):
        v += .78*mask[:,None]*(mesh.mean(v)-v+.013*(q-v))
    g = mesh.normals(v)
    if np.mean((g*n).sum(axis=1)) < 0:
        g = -g
    for _ in range(3):
        g = unit(g+2*mesh.mean(g))
    return v-q, mask[:,None]*(g-n)


def bake():
    p,n,j,w,tri,weld = load()
    mesh = Surface(p,tri)
    poses = matrices()
    rows = [solve(mesh,n,j,w,m,i) for i,m in enumerate(poses[:2])]
    for data,name,scale in zip(zip(*rows),['fold','norm'],[4,64]):
        v = np.stack(data,axis=1)[weld]
        np.clip(np.rint(v*scale),-128,127).astype('i1').tofile(OUT/(name+'.bin'))
    sides = [shoulders(mesh,n,j,w,m) for m in poses[2:]]
    delta = np.column_stack([a*4 for a,b in sides]+[b*64 for a,b in sides])[weld]
    packed = np.clip(np.rint(delta),-128,127).astype('i1')
    indices = np.flatnonzero(packed.any(axis=1)).astype('<u2')
    np.column_stack((indices.view('u1').reshape(-1,2),packed[indices].view('u1'))).tofile(OUT/'belly.bin')


if __name__=='__main__':
    bake()
