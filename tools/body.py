"""Rebind the curved tail by arc length, in the original Tabby.skin format."""
import struct
import numpy as np

# Measured in millimetres on transverse slices of the original mesh.
TAIL = np.array([[-161,271,13],[-186,306,21],[-206,343,32],[-221,379,42],
                 [-228,416,47],[-222,451,43],[-205,474,31],[-178,481,15]],float)


def ramp(x):
    t = np.clip(x,0,1)
    return t*t*(3-2*t)


def body(raw: bytes) -> bytes:
    count = struct.unpack_from('<I',raw)[0]
    vertices = np.frombuffer(raw,'u1',count*20,8).reshape(count,20).copy()
    p = vertices[:,:6].copy().view('<i2') / 60
    x,y,z = p.T
    w = vertices[:,9:12] / 255
    w = np.column_stack((w,1-w.sum(axis=1)))
    weights = np.zeros((count,30))
    np.add.at(weights,(np.arange(count)[:,None],vertices[:,12:16]),w)
    # Signed axial planes at each link let the inner and outer surfaces of
    # the hooked tip share an angle. The original Y projection crumpled it.
    segments = np.diff(TAIL,axis=0)
    tangents = segments / np.linalg.norm(segments,axis=1)[:,None]
    norms = np.vstack((tangents[0],tangents[:-1]+tangents[1:],tangents[-1]))
    norms /= np.linalg.norm(norms,axis=1)[:,None]
    d = (p[:,None,:]-TAIL[None,:,:])
    axial = (d*norms).sum(axis=2)
    gate = ramp((y-225)/76)*ramp((-x+.45*(y-289)-128)/61)
    gate = np.maximum(gate,ramp((y-303)/25)*ramp((-x-108)/39))
    gate *= ramp((axial[:,0]+19)/42)
    gate *= ramp((-x-113)/36)
    weights[:,0] += weights[:,7:14].sum(axis=1)
    weights[:,7:14] = 0
    weights *= (1-gate[:,None])
    prev = gate
    for j in range(6):
        a = np.clip(.5 + axial[:,j+1]/(80 if j<4 else 63),0,1)
        nxt = np.minimum(prev,gate*a*a*(3-2*a))
        weights[:,7+j] = prev-nxt
        prev = nxt
    weights[:,13] = prev
    joints = np.argsort(-weights,axis=1)[:,:4]
    w4 = np.take_along_axis(weights,joints,axis=1)
    w4 /= w4.sum(axis=1)[:,None]
    quantized = np.diff(np.rint(255*np.cumsum(w4,axis=1)),axis=1,prepend=0)
    assert np.all(quantized>=0) and np.all(quantized<=255)
    vertices[:,9:12] = quantized[:,:3]
    vertices[:,12:16] = joints
    return raw[:8] + vertices.tobytes() + raw[8+20*count:]
