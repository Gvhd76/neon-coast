"""Blender: puts a car together from arrays, lights it, looks at it through a photo's camera."""
import bpy, numpy as np, math
from mathutils import Matrix, Vector

# Game axes (x left, y up, z forward) to Blender's (x right, y forward ... z up).
TO = np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0]], float)


def reset(w, h, samples=24):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.cycles.device = 'CPU'; s.cycles.use_denoising = True
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    s.view_settings.view_transform = 'AgX'
    W = bpy.data.worlds.new('w'); s.world = W; W.use_nodes = True
    nt = W.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld'); bg = nt.nodes.new('ShaderNodeBackground'); sky = nt.nodes.new('ShaderNodeTexGradient'); mp = nt.nodes.new('ShaderNodeMapping'); tc = nt.nodes.new('ShaderNodeTexCoord'); rp = nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(tc.outputs['Generated'], mp.inputs[0]); mp.inputs['Rotation'].default_value = (0, math.pi / 2, 0); nt.links.new(mp.outputs[0], sky.inputs[0]); nt.links.new(sky.outputs[0], rp.inputs[0]); nt.links.new(rp.outputs[0], bg.inputs[0]); nt.links.new(bg.outputs[0], out.inputs[0])
    e = rp.color_ramp.elements; e[0].position, e[0].color = .44, (.12, .115, .11, 1); e[1].position, e[1].color = .5, (.75, .78, .82, 1); x = e.new(.72); x.color = (.32, .45, .68, 1); x = e.new(.47); x.color = (.25, .25, .25, 1)
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = 2.2; l.angle = .05; o = bpy.data.objects.new('sun', l); o.rotation_euler = (.7, .25, .5); s.collection.objects.link(o)
    me = bpy.data.meshes.new('floor'); me.from_pydata([(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], [], [(0, 1, 2, 3)]); o = bpy.data.objects.new('floor', me); s.collection.objects.link(o); me.materials.append(mat('floor', (.23, .23, .235), .9))
    return s


def mat(name, color, rough, metal=0, coat=0, vertex=False, alpha=1, emit=0):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .03
    b.inputs['Alpha'].default_value = alpha
    if vertex:
        a = m.node_tree.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; m.node_tree.links.new(a.outputs[0], b.inputs['Base Color'])
    if emit:
        m.node_tree.links.new(a.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = emit
    return m


def surfaces():
    v = dict(vertex=True)
    return {1: mat('paint', (1, 1, 1), .3, .35, 1, **v), 0: mat('plastic', (1, 1, 1), .5, **v), 2: mat('gloss', (1, 1, 1), .05, **v), 3: mat('chrome', (1, 1, 1), .12, 1, **v), 4: mat('rubber', (1, 1, 1), .8, **v), 6: mat('cloth', (1, 1, 1), .95, **v), 7: mat('soft', (1, 1, 1), .6, **v), 8: mat('glow', (1, 1, 1), .4, **v), 9: mat('trimmetal', (1, 1, 1), .25, .8, **v), 10: mat('lens', (1, 1, 1), .04, 0, 1, **v)}


def put(name, mesh, paint=(.5, .52, .55), glass=False, parent=None):
    P, N, C, S, T = mesh.arrays()
    if not len(T):
        return None
    T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]  # (Blender crashes on a triangle with a corner twice.)
    P, N = P @ TO.T, N @ TO.T
    if np.linalg.det(TO) < 0:
        T = T[:, [0, 2, 1]]
    C = np.where(C[:, :1] < 0, -C[:, :1] * np.array(paint), C)
    me = bpy.data.meshes.new(name); me.from_pydata(P.tolist(), [], T.tolist())
    a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([C, np.ones((len(C), 1))], 1).ravel())
    me.polygons.foreach_set('use_smooth', np.ones(len(T), bool))
    me.normals_split_custom_set_from_vertices(N.tolist())
    if glass:
        for a in ((.02, .03, .035, .45), (.9, .92, .95, .10), (.55, .01, .015, .62), (.8, .3, .03, .5)):
            me.materials.append(mat('glass%.2f' % a[3], a[:3], .02, alpha=a[3], coat=1))
        k = np.round(S[T[:, 0]]).astype(int); me.polygons.foreach_set('material_index', np.where(k >= 10, k - 9, 0).tolist())
    else:
        ms = surfaces(); keys = list(ms); [me.materials.append(ms[k]) for k in keys]
        k = np.round(S[T[:, 0]]).astype(int); me.polygons.foreach_set('material_index', [keys.index(x) if x in keys else 1 for x in k])
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if parent:
        o.parent = parent
    return o


def camera(eye, R=None, at=None, fov=None, f=None, pp=None, w=None):
    """Either looking from eye at a point with a field of view (degrees, across), or a fitted photo camera."""
    s = bpy.context.scene; c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); s.collection.objects.link(o); s.camera = o
    e = TO @ np.array(eye, float)
    if R is None:
        f3 = TO @ np.array(at, float) - e; q = Vector(f3).to_track_quat('-Z', 'Y'); o.matrix_world = Matrix.Translation(e) @ q.to_matrix().to_4x4(); c.angle = math.radians(fov)
    else:
        # rows of R: image right, image down, depth (game axes)
        B = np.stack([TO @ R[0], -(TO @ R[1]), -(TO @ R[2])], 1); M = np.eye(4); M[:3, :3] = B; M[:3, 3] = e; o.matrix_world = Matrix(M.tolist())
        W, H = s.render.resolution_x, s.render.resolution_y; k = W / w; c.sensor_fit = 'HORIZONTAL'; c.sensor_width = 36; c.lens = f * k / W * 36; c.shift_x = -(pp[0] * k - W / 2) / W; c.shift_y = (pp[1] * k - H / 2) / W
    c.clip_start = .05; c.clip_end = 200
    return o


def shoot(path):
    bpy.context.scene.render.filepath = path; bpy.context.scene.render.image_settings.file_format = 'PNG'; bpy.ops.render.render(write_still=True)
