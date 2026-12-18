"""Refit the head in a frame through the eye sockets. Units here are mm."""
from pathlib import Path
import struct
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / 'assets' / 'Tabby.skin'
OUTPUT = ROOT / 'build' / 'face.skin'
ORIGIN = np.array([216.30, 353.55, 84.20])
BASIS = np.array([[3., 0., -2.], [0., 1., 0.], [2., 0., 3.]])
BASIS /= np.linalg.norm(BASIS, axis=1, keepdims=True)


def smooth(lo, hi, x):
    a = np.clip((x-lo)/(hi-lo), 0., 1.)
    return a*a*(3.-2.*a)


def bell(x):
    return np.exp(-x*x)


def sculpt(p):
    x, y, z = p.T
    side = np.where(x < 0, -1., 1.)
    lateral = np.abs(x)
    head = smooth(-110., -70., z) * smooth(-83., -53., y) * smooth(90., 71., lateral)
    # Taper the ear helices and distinguish the forward and rearward pinnae.
    ear = smooth(34., 62., y) * smooth(13., 37., lateral)
    tip = smooth(50., 83., y) * ear
    apex = np.where(x < 0, 63.5, 58.8)
    dx = tip * (.42 * (apex*side-x) + np.where(x < 0, -.8, 3.3))
    dy = tip * (3.7 * bell((lateral-apex)/8.) - 1.3)
    dz = tip * (.30 * (-33.-z) + np.where(x < 0, -4., -7.))
    dz -= .074 * (lateral-39.) * ear
    # The ginger side of the face is narrower towards the jaw. The whisker
    # pads project a little further than those on the previous tabby.
    cheek = smooth(33., 67., lateral) * bell((y+20.)/34.)
    dx -= side*cheek*np.where(x < 0, 3.5, 4.2)
    dy += 2.4 * smooth(27., 61., lateral)*bell((y+42.)/19.)
    dz += 2.4 * bell((lateral-41.)/17.) * bell((y+18.)/15.) * smooth(-36., -11., z)
    dz += 1.7 * bell((lateral-30.)/21.) * bell((y-26.)/16.) * smooth(-38., -6., z)
    # Leave the fur mapping attached to its triangles and move the pads, nose
    # and lower lip together so the philtrum follows the changed profile.
    muzzle = smooth(1., 14., z) * bell((y+29.)/21.)
    dx -= muzzle * (x * .14 * bell(x/15.) + .81)
    dz += muzzle * (2.45*bell((lateral-16.)/9.) - .34*bell(x/6.))
    chin = smooth(-16., 3., z) * bell((y+51.)/9.) * bell(x/25.)
    dy -= chin * 1.5
    dz += chin * 1.7
    # Correct a sub-mm offset between the original scan's eyes. Strengthen
    # curvature at the centre of each eye without moving the eyelid boundary.
    eye_x = x - side*25.5 - .75
    eye_y = y - .24*side
    socket = smooth(-21., -8., z)*bell(eye_x/15.)*bell(eye_y/15.)
    dx -= .75*socket
    dz += .83*socket*bell(eye_x/8.)*bell(eye_y/7.)
    dy -= .37*socket*smooth(3., 7., y)
    result = p + np.stack([dx, dy, dz], axis=1)*head[:, None]
    # Her left pinna (viewer right) has a healed diagonal cut. Compress the
    # old tip into a rounded cap. The finite slope keeps the inner and outer
    # surfaces separate, so the cut remains visible from the back as well.
    u, v, w = result.T
    over = v - (65.9 - .28*(u-56.) - .04*(w+38.))
    trim = np.maximum(over, 0.) + np.maximum(1.9-np.abs(over), 0.)**2 / 7.6
    v -= .868 * trim * smooth(34., 44., u) * head
    return result


def refit(source=INPUT, target=OUTPUT):
    data = bytearray(source.read_bytes())
    count, = struct.unpack_from('<I', data)
    v = np.frombuffer(data, 'u1', count*20, 8).reshape(count, 20)
    pos = v[:, :6].view('<i2')
    nrm = v[:, 6:9].view('i1')
    p = np.einsum('ij,kj->ik', pos/60.-ORIGIN, BASIS)
    head = (p[:, 2] > -110.) & (p[:, 1] > -83.) & (np.abs(p[:, 0]) < 90.)
    p = p[head]
    # Inverse transpose of the local deformation gradient preserves each
    # corner normal at hard edges as well as smooth normals on UV seams.
    n = np.einsum('ij,kj->ik', nrm[head]/127., BASIS)
    h = .03
    jt = np.stack([(sculpt(p+d)-sculpt(p-d))/(2*h) for d in h*np.eye(3)], axis=1)
    assert np.min(np.linalg.det(jt)) > .05
    n = np.linalg.solve(jt, n[..., None])[..., 0]
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    pos[head] = np.rint(60.*(np.einsum('ij,jk->ik', sculpt(p), BASIS) + ORIGIN))
    nrm[head] = np.rint(127.*np.einsum('ij,jk->ik', n, BASIS))
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)


if __name__ == '__main__':
    refit()
