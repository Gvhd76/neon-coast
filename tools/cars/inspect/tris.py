"""Where a car's triangles go: python inspect/tris.py paykan [lod]"""
import collections, importlib, os, sys, traceback
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import surface
n = collections.Counter()
add = surface.Mesh.add
mod, _, variant = sys.argv[1].partition('-')
src = None


def spy(self, P, N, T, color, surf):
    st = [f for f in traceback.extract_stack() if f.filename.endswith((mod + '_build.py', 'kit.py'))]
    here = [f for f in st if f.filename.endswith(mod + '_build.py')]
    inner = [f.name for f in traceback.extract_stack()][-2]
    n[(here[-1].lineno if here else 0, here[-1].line[:70] if here else '', inner)] += len(T)
    return add(self, P, N, T, color, surf)


surface.Mesh.add = spy
B = importlib.import_module(mod + '_build')
if variant:
    B.VARIANT = variant
B.build(int(sys.argv[2]) if len(sys.argv) > 2 else 0)
for k, v in n.most_common(28):
    print(v * 2, *k)
print('about', 2 * sum(n.values()))
