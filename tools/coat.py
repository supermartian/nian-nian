"""Bake four fur swatches and the portrait onto the existing tabby UV atlas.
Requires a C++17 compiler, Python with NumPy and opencv-python.
"""
import ctypes
import os
import struct
import subprocess
import tempfile
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'assets'


def groom_patches(p, normal, weights, joints):
    """Transfer the runtime groom to overlapping tangent-plane swatches.

    A lattice corner owns the hair direction of its nearest surface sample.
    Looking colours up in space keeps the orientation continuous across UV splits.
    """
    def ramp(x, low, high):
        t = np.clip((x - low) / (high - low), 0., 1.)
        return t*t*(3 - 2*t)

    def unit(v):
        return v / np.maximum(1.e-7, np.linalg.norm(v, axis=1, keepdims=True))

    def blend(a, b, f):
        return a + f[:, None] * (b - a)

    # Match the unperturbed flow in groom.cpp, with a tangent projection.
    x, y, z = p.T
    head = np.sum(weights * ((joints >= 4) & (joints <= 6)), axis=1)
    ear = np.sum(weights * ((joints == 5) | (joints == 6)), axis=1)
    tail = np.sum(weights * ((joints >= 7) & (joints < 14)), axis=1)
    leg = np.sum(weights * (joints >= 14), axis=1)
    bib = ramp(x, 73, 170) * ramp(y, 360, 233)
    flow = np.column_stack((-np.ones_like(x), -.45-.43*ramp(y, 280, 180), .003*z))
    flow[:, :2] = blend(flow[:, :2], np.array([-.14, -1]), bib)
    flow = blend(flow, np.array([-.05, -1, 0]), leg)
    lateral = np.abs((x-216.3)*.83205 - (z-84.2)*.5547)
    face = unit(p - np.array([224, 322, 98]))
    face[:, 1] += .16 - .76*ramp(y, 357, 318)*ramp(lateral, 9, 41)
    flow = blend(flow, face, head)
    flow = blend(flow, np.array([-.13, 1, .02]), ear)
    tip = np.column_stack((-.49 + 1.64*ramp(y, 407, 494),
                           1 - .78*ramp(y, 441, 493), np.full_like(x, .15)))
    flow = blend(flow, tip, tail)
    across = unit(np.cross(flow, normal))
    along = unit(np.cross(normal, across))

    # Sixteen-millimetre lattice, covering the mesh plus interpolation support.
    grid = p / 16 + [16, 0, 8]
    shape = (33, 33, 16)
    if np.any(grid < 0) or np.any(grid >= np.array(shape)-1):
        raise ValueError("Model extends beyond the fur lattice")
    sites = (np.floor(grid).astype('i4')[:, None, :] +
             np.indices((2, 2, 2)).reshape(3, -1).T)
    dist = np.sum((sites - grid[:, None, :])**2, axis=2).ravel()
    flat = np.ravel_multi_index(sites.reshape(-1, 3).T, shape)
    nearest = np.zeros(np.prod(shape), 'i4')
    order = np.argsort(dist)
    seen, first = np.unique(flat[order], return_index=True)
    nearest[seen] = order[first] // 8
    return np.ascontiguousarray(np.column_stack((across, along))[nearest], 'f4')


def mesh(size):
    data = (SOURCE / 'Tabby.skin').read_bytes()
    n, m = struct.unpack_from('<II', data)
    vb = np.frombuffer(data, 'u1', n * 20, 8).reshape(n, 20)
    p = vb[:, :6].copy().view('<i2').astype('f4') / 60  # bind-space mm
    uv = vb[:, 16:].copy().view('<u2').astype('f4') * (size / 65535)
    weights = vb[:, 9:12].astype('f4') / 255
    weights = np.column_stack((weights, 1 - weights.sum(1)))
    joints = vb[:, 12:16]
    tail = np.sum(weights * ((joints >= 7) & (joints < 14)), axis=1)
    indices = np.frombuffer(data, '<u2', m, 8 + n * 20)
    if not m or m % 3 or indices.max() >= n:
        raise ValueError('Invalid triangles in Tabby.skin')
    normal = vb[:, 6:9].view('i1').astype('f4') / 127
    patches = groom_patches(p, normal, weights, joints)
    return np.ascontiguousarray(np.column_stack((uv, p, tail)), 'f4'), indices, patches


def texture(name):
    path = ROOT / 'art' / name
    image = cv2.imread(str(path))
    if image is None:
        raise FileNotFoundError(path)
    return cv2.cvtColor(image, cv2.COLOR_BGR2RGB)


def bake():
    rgb = cv2.cvtColor(cv2.imread(str(SOURCE / 'Tabby.jpg')), cv2.COLOR_BGR2RGB)
    h, w = rgb.shape[:2]
    if w != 4096 or h != 4096:
        raise ValueError('Expected a 4096 × 4096 source atlas')
    vertices, indices, patches = mesh(w)
    atlas = texture('fur.png')
    if min(atlas.shape[:2]) < 64:
        raise ValueError('Expected a 2 × 2 fur atlas')
    low = cv2.GaussianBlur(cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY), (0, 0), 2.7)
    out = np.zeros_like(rgb)
    outside = np.ones((h, w), 'u1')

    with tempfile.TemporaryDirectory() as build:
        lib = Path(build) / 'coat.so'
        subprocess.run([os.environ.get('CXX', 'c++'), '-std=c++17', '-O3', '-fPIC',
                        '-shared', Path(__file__).with_suffix('.cpp'), '-o', lib], check=True)
        engine = ctypes.CDLL(str(lib))
        pointer, integer = ctypes.c_void_p, ctypes.c_int
        engine.bake.argtypes = [integer, integer, pointer, integer] + [pointer] * 5
        engine.bake.restype = None

        def ptr(a):
            return a.ctypes.data

        engine.setFur.argtypes = [integer, integer, pointer, pointer]
        engine.setFur.restype = None
        engine.setFur(atlas.shape[1], atlas.shape[0], ptr(atlas), ptr(patches))
        if (ROOT / 'art' / 'face.png').exists() and hasattr(engine, 'setPortrait'):
            portrait = texture('face.png')
            engine.setPortrait.argtypes = [integer, integer, pointer]
            engine.setPortrait.restype = None
            engine.setPortrait(portrait.shape[1], portrait.shape[0], ptr(portrait))

        engine.bake(w, h, ptr(vertices), len(indices) // 3, ptr(indices),
                    ptr(rgb), ptr(low), ptr(out), ptr(outside))

    # Extend chart colours into gutters to prevent bleeding at coarser mips.
    _, labels = cv2.distanceTransformWithLabels(outside, cv2.DIST_L2, 5,
                                               labelType=cv2.DIST_LABEL_PIXEL)
    pixels = out[outside == 0]
    out[outside > 0] = pixels[labels[outside > 0] - 1]
    dest = ROOT / 'public' / 'coat.webp'
    dest.parent.mkdir(exist_ok=True)
    options = [cv2.IMWRITE_WEBP_QUALITY, 85]
    if not cv2.imwrite(str(dest), cv2.cvtColor(out, cv2.COLOR_RGB2BGR), options):
        raise OSError(f'Cannot write {dest}')
    print(f'{dest.name}  {w} × {h}  {dest.stat().st_size:,} bytes')


if __name__ == '__main__':
    bake()
