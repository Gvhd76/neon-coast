"""Minimal glTF 2.0 binary writer: skinned meshes with several primitives, PBR materials and
embedded images."""
import json
import struct
import numpy as np

FLOAT, SHORT, USHORT, UINT, UBYTE = 5126, 5122, 5123, 5125, 5121
TYPES = {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4'}


class GLB:
    def __init__(self):
        self.bin = bytearray()
        self.j = {'asset': {'version': '2.0', 'generator': 'neon-coast hero builder'}, 'scene': 0,
                  'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': [],
                  'buffers': [], 'materials': [], 'textures': [], 'images': [], 'samplers': [], 'skins': []}

    def _view(self, data, target=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        off = len(self.bin)
        self.bin += data
        v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(data)}
        if target:
            v['target'] = target
        self.j['bufferViews'].append(v)
        return len(self.j['bufferViews']) - 1

    def accessor(self, arr, ctype, ncomp, target=None, normalized=False, minmax=False):
        arr = np.ascontiguousarray(arr)
        dt = {FLOAT: np.float32, SHORT: np.int16, USHORT: np.uint16, UINT: np.uint32, UBYTE: np.uint8}[ctype]
        arr = arr.astype(dt)
        bv = self._view(arr.tobytes(), target)
        a = {'bufferView': bv, 'componentType': ctype, 'count': int(arr.shape[0]), 'type': TYPES[ncomp]}
        if normalized:
            a['normalized'] = True
        if minmax:
            flat = arr.reshape(arr.shape[0], -1)
            a['min'] = [float(x) for x in flat.min(axis=0)]
            a['max'] = [float(x) for x in flat.max(axis=0)]
        self.j['accessors'].append(a)
        return len(self.j['accessors']) - 1

    def image(self, data, mime, name=None):
        bv = self._view(data)
        im = {'bufferView': bv, 'mimeType': mime}
        if name:
            im['name'] = name
        self.j['images'].append(im)
        if not self.j['samplers']:
            self.j['samplers'].append({'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497})
        src = {'source': len(self.j['images']) - 1}
        if mime == 'image/webp':
            src = {'extensions': {'EXT_texture_webp': src}}
            for k in ('extensionsUsed', 'extensionsRequired'):
                self.j[k] = ['EXT_texture_webp']
        self.j['textures'].append({'sampler': 0, **src})
        return len(self.j['textures']) - 1

    def material(self, m):
        self.j['materials'].append(m)
        return len(self.j['materials']) - 1

    def node(self, n):
        self.j['nodes'].append(n)
        return len(self.j['nodes']) - 1

    def primitive(self, pos, nor, uv, idx, joints=None, weights=None, material=None, color=None, extra=None):
        attrs = {'POSITION': self.accessor(pos, FLOAT, 3, 34962, minmax=True),
                 'NORMAL': self.accessor(nor, FLOAT, 3, 34962)}
        if uv is not None:
            attrs['TEXCOORD_0'] = self.accessor(uv, FLOAT, 2, 34962)
        if joints is not None:
            attrs['JOINTS_0'] = self.accessor(joints, USHORT if joints.max() > 255 else UBYTE, 4, 34962)
            attrs['WEIGHTS_0'] = self.accessor(weights, FLOAT, 4, 34962)
        if color is not None:
            attrs['COLOR_0'] = self.accessor(color, UBYTE, color.shape[1], 34962, normalized=True)
        for k, (arr, ctype, n, norm) in (extra or {}).items():
            attrs[k] = self.accessor(arr, ctype, n, 34962, normalized=norm)
        ct = USHORT if pos.shape[0] < 65536 else UINT
        p = {'attributes': attrs, 'indices': self.accessor(np.asarray(idx).reshape(-1), ct, 1, 34963), 'mode': 4}
        if material is not None:
            p['material'] = material
        return p

    def save(self, path):
        self.j['buffers'] = [{'byteLength': len(self.bin)}]
        for k in [k for k, v in self.j.items() if isinstance(v, list) and not v]:
            del self.j[k]
        js = json.dumps(self.j, separators=(',', ':')).encode()
        js += b' ' * ((4 - len(js) % 4) % 4)
        while len(self.bin) % 4:
            self.bin.append(0)
        total = 12 + 8 + len(js) + 8 + len(self.bin)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, total))
            f.write(struct.pack('<II', len(js), 0x4E4F534A))
            f.write(js)
            f.write(struct.pack('<II', len(self.bin), 0x004E4942))
            f.write(self.bin)
        return total
