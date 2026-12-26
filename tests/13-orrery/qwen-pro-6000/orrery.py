# -*- coding: utf-8 -*-
# Orrery — self-contained Blender 5.x build script.
# Run:  Blender -b --factory-startup -P orrery.py
# Produces: orrery.blend + still.png (1920x1080, frame 60, EEVEE) beside this file.
import os, sys, math, json
import bpy
import numpy as np
from mathutils import Vector, Euler, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
BLEND_PATH = os.path.join(HERE, "orrery.blend")
STILL_PATH = os.path.join(HERE, "still.png")

# Blender 5.x moved f-curves into action.layers[].strips[].channelbags[].fcurves.
# These helpers work on both the layered and the legacy action layouts.
def _all_fcurves(act):
    out = []
    if act is None:
        return out
    if hasattr(act, 'layers'):
        for layer in act.layers:
            for strip in layer.strips:
                try:
                    bags = list(strip.channelbags)
                except Exception:
                    bags = []
                for bag in bags:
                    out.extend(list(bag.fcurves))
    if not out and hasattr(act, 'fcurves'):
        out.extend(list(act.fcurves))
    return out

def set_key_interp(ob, interp='LINEAR', path=None):
    act = ob.animation_data.action if ob.animation_data else None
    for fc in _all_fcurves(act):
        if path is not None and fc.data_path != path:
            continue
        for kp in fc.keyframe_points:
            kp.interpolation = interp

# ----------------------------------------------------------------------------
# 0. clean scene
# ----------------------------------------------------------------------------
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
for block_list in (bpy.data.meshes, bpy.data.curves, bpy.data.materials,
                   bpy.data.lights, bpy.data.cameras, bpy.data.images):
    for b in list(block_list):
        if b.users == 0:
            block_list.remove(b)

scene = bpy.context.scene
scene.frame_start = 1
scene.frame_end = 480
scene.render.fps = 24
scene.render.resolution_x = 1920
scene.render.resolution_y = 1080
scene.render.resolution_percentage = 100
try:
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Punchy'
except Exception:
    pass
try:
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
except TypeError:
    scene.render.engine = 'BLENDER_EEVEE'
try:
    scene.eevee.taa_render_samples = 64
except Exception:
    pass

# ----------------------------------------------------------------------------
# 1. gear geometry (verified involute generator)
# ----------------------------------------------------------------------------
M = 0.005            # module
ADD_C = 0.9          # addendum  (x module)
DED_C = 1.3          # dedendum  (x module)
BF = 0.12            # tooth thinning at pitch circle (backlash)
PHI = 20.0           # pressure angle deg
N_FLANK, N_TIP, N_ROOT = 10, 5, 5
GEAR_T = 0.028       # gear face thickness

def involute_outline(t, m=M, add_c=ADD_C, ded_c=DED_C, phi_deg=PHI, bf=BF,
                     n_flank=N_FLANK, n_tip=N_TIP, n_root=N_ROOT):
    """CCW closed outline (Nx2 array); tooth #0 centred on local angle 0."""
    rp = m * t / 2.0
    phi = math.radians(phi_deg)
    rb = rp * math.cos(phi)
    ra = rp + add_c * m
    rf = rp - ded_c * m
    p = 2 * math.pi / t
    half_th = p / 4.0 * (1.0 - bf)
    inv_phi = math.tan(phi) - phi
    def alpha_at(r):
        c = max(-1.0, min(1.0, rb / r))
        return math.acos(c)
    def inv(a): return math.tan(a) - a
    def angR(r): return inv(alpha_at(r)) - half_th - inv_phi
    r_start = max(rf, rb)
    a_tipR = angR(ra)
    a_rootR = angR(rb) if rf < rb else angR(r_start)
    cyc = []
    if rf < rb:
        cyc.append((rf * math.cos(a_rootR), rf * math.sin(a_rootR)))
    for j in range(n_flank):
        r = r_start + (ra - r_start) * (j / (n_flank - 1))
        a = angR(r)
        cyc.append((r * math.cos(a), r * math.sin(a)))
    a_tipL = -a_tipR
    for j in range(1, n_tip):
        a = a_tipR + (a_tipL - a_tipR) * (j / n_tip)
        cyc.append((ra * math.cos(a), ra * math.sin(a)))
    cyc.append((ra * math.cos(a_tipL), ra * math.sin(a_tipL)))
    for j in range(n_flank - 1, -1, -1):
        r = r_start + (ra - r_start) * (j / (n_flank - 1))
        a = -angR(r)
        cyc.append((r * math.cos(a), r * math.sin(a)))
    if rf < rb:
        a_rootL = -a_rootR
        cyc.append((rf * math.cos(a_rootL), rf * math.sin(a_rootL)))
        a0 = a_rootL
        a1 = p + a_rootR
    else:
        a0 = -angR(r_start)
        a1 = p + angR(r_start)
    for j in range(1, n_root):
        a = a0 + (a1 - a0) * (j / n_root)
        cyc.append((rf * math.cos(a), rf * math.sin(a)))
    pts = []
    for k in range(t):
        c = k * p
        ca, sa = math.cos(c), math.sin(c)
        for (x, y) in cyc:
            pts.append((x * ca - y * sa, x * sa + y * ca))
    return np.array(pts)

def circle_pts(r, n=48, cw=True):
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    if cw:
        a = -a
    return np.column_stack([r * np.cos(a), r * np.sin(a)])

# ----------------------------------------------------------------------------
# 2. materials
# ----------------------------------------------------------------------------
def _new_mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); out.location = (400, 0)
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled'); bsdf.location = (0, 0)
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return m, nt, bsdf

def mat_metal(name, color, rough=0.3, metallic=1.0, noise_scale=0.0,
              rough_var=0.0):
    m, nt, b = _new_mat(name)
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metallic
    b.inputs['Roughness'].default_value = rough
    if noise_scale > 0:
        tex = nt.nodes.new('ShaderNodeTexNoise'); tex.location = (-500, 0)
        tex.inputs['Scale'].default_value = noise_scale
        tex.inputs['Detail'].default_value = 6.0
        ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.location = (-300, 0)
        ramp.color_ramp.elements[0].position = 0.35
        ramp.color_ramp.elements[1].position = 0.75
        nt.links.new(tex.outputs['Fac'], ramp.inputs['Fac'])
        # darken/lighten base colour for an aged look
        mix = nt.nodes.new('ShaderNodeMix'); mix.location = (-120, 120)
        mix.data_type = 'RGBA'
        mix.inputs['Factor'].default_value = 0.35
        mix.inputs[6].default_value = (*color, 1)
        dark = tuple(c * 0.55 for c in color)
        mix.inputs[7].default_value = (*dark, 1)
        nt.links.new(ramp.outputs['Color'], mix.inputs['Factor'])
        nt.links.new(mix.outputs[2], b.inputs['Base Color'])
        if rough_var > 0:
            mr = nt.nodes.new('ShaderNodeMapRange'); mr.location = (-120, -160)
            mr.inputs['To Min'].default_value = max(0.0, rough - rough_var)
            mr.inputs['To Max'].default_value = min(1.0, rough + rough_var)
            nt.links.new(tex.outputs['Fac'], mr.inputs['Value'])
            nt.links.new(mr.outputs['Result'], b.inputs['Roughness'])
    return m

def mat_emit(name, color, strength):
    m, nt, b = _new_mat(name)
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Emission Color'].default_value = (*color, 1)
    b.inputs['Emission Strength'].default_value = strength
    b.inputs['Roughness'].default_value = 0.4
    return m

def mat_planet(name, c_low, c_high, scale=6.0, bands=False, c_polar=None):
    m, nt, b = _new_mat(name)
    coord = nt.nodes.new('ShaderNodeTexCoord'); coord.location = (-900, 0)
    mapn = nt.nodes.new('ShaderNodeMapping'); mapn.location = (-720, 0)
    if bands:
        mapn.inputs['Scale'].default_value = (1.0, 1.0, 3.5)
    nt.links.new(coord.outputs['Object'], mapn.inputs['Vector'])
    if bands:
        tex = nt.nodes.new('ShaderNodeTexWave'); tex.location = (-540, 0)
        tex.inputs['Scale'].default_value = scale
        tex.inputs['Distortion'].default_value = 3.0
        tex.inputs['Detail'].default_value = 4.0
        nt.links.new(mapn.outputs['Vector'], tex.inputs['Vector'])
    else:
        tex = nt.nodes.new('ShaderNodeTexNoise'); tex.location = (-540, 0)
        tex.inputs['Scale'].default_value = scale
        tex.inputs['Detail'].default_value = 8.0
        tex.inputs['Roughness'].default_value = 0.6
        nt.links.new(mapn.outputs['Vector'], tex.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.location = (-320, 0)
    ramp.color_ramp.elements[0].position = 0.30
    ramp.color_ramp.elements[0].color = (*c_low, 1)
    ramp.color_ramp.elements[1].position = 0.72
    ramp.color_ramp.elements[1].color = (*c_high, 1)
    if c_polar is not None:
        e = ramp.color_ramp.elements.new(0.92)
        e.color = (*c_polar, 1)
    nt.links.new(tex.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.7
    return m

MAT = {}
MAT['brass'] = mat_metal('Brass', (0.72, 0.52, 0.20), rough=0.28,
                         noise_scale=18.0, rough_var=0.12)
MAT['brass_dark'] = mat_metal('BrassDark', (0.45, 0.32, 0.13), rough=0.4,
                              noise_scale=25.0, rough_var=0.1)
MAT['steel'] = mat_metal('Steel', (0.62, 0.63, 0.66), rough=0.22,
                         noise_scale=30.0, rough_var=0.06)
MAT['iron'] = mat_metal('Iron', (0.28, 0.28, 0.30), rough=0.45)

# dark wood with grain
def mat_wood():
    m, nt, b = _new_mat('DarkWood')
    coord = nt.nodes.new('ShaderNodeTexCoord'); coord.location = (-900, 0)
    mapn = nt.nodes.new('ShaderNodeMapping'); mapn.location = (-720, 0)
    mapn.inputs['Scale'].default_value = (1.0, 6.0, 1.0)
    nt.links.new(coord.outputs['Object'], mapn.inputs['Vector'])
    wave = nt.nodes.new('ShaderNodeTexWave'); wave.location = (-540, 0)
    wave.inputs['Scale'].default_value = 4.0
    wave.inputs['Distortion'].default_value = 6.0
    wave.inputs['Detail'].default_value = 3.0
    nt.links.new(mapn.outputs['Vector'], wave.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.location = (-320, 0)
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (0.16, 0.085, 0.045, 1)
    ramp.color_ramp.elements[1].position = 0.8
    ramp.color_ramp.elements[1].color = (0.30, 0.17, 0.09, 1)
    nt.links.new(wave.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.38
    b.inputs['Specular IOR Level'].default_value = 0.6
    return m
MAT['wood'] = mat_wood()

MAT['sun'] = mat_emit('SunGlow', (1.0, 0.85, 0.55), 14.0)
MAT['planet_mercury'] = mat_planet('Merc', (0.32, 0.30, 0.28), (0.55, 0.52, 0.48), 9.0)
MAT['planet_venus'] = mat_planet('Venus', (0.72, 0.58, 0.36), (0.92, 0.82, 0.60), 6.0)
MAT['planet_earth'] = mat_planet('Earth', (0.05, 0.18, 0.45), (0.12, 0.45, 0.20), 5.0,
                                 c_polar=(0.9, 0.93, 0.95))
MAT['planet_mars'] = mat_planet('Mars', (0.45, 0.16, 0.07), (0.75, 0.38, 0.18), 7.0,
                                c_polar=(0.9, 0.88, 0.85))
MAT['planet_jupiter'] = mat_planet('Jupiter', (0.55, 0.38, 0.24), (0.85, 0.72, 0.55),
                                   5.0, bands=True)
MAT['planet_saturn'] = mat_planet('Saturn', (0.72, 0.62, 0.42), (0.90, 0.82, 0.62),
                                  4.0, bands=True)
MAT['moon'] = mat_planet('Moon', (0.35, 0.34, 0.33), (0.62, 0.61, 0.59), 12.0)

# Saturn ring (semi-transparent, banded)
def mat_ring():
    m, nt, b = _new_mat('Ring')
    coord = nt.nodes.new('ShaderNodeTexCoord'); coord.location = (-900, 0)
    grad = nt.nodes.new('ShaderNodeTexWave'); grad.location = (-540, 0)
    grad.inputs['Scale'].default_value = 40.0
    grad.inputs['Distortion'].default_value = 1.0
    nt.links.new(coord.outputs['Object'], grad.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.location = (-320, 0)
    ramp.color_ramp.elements[0].color = (0.55, 0.45, 0.32, 1)
    ramp.color_ramp.elements[1].color = (0.85, 0.78, 0.62, 1)
    nt.links.new(grad.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.8
    b.inputs['Alpha'].default_value = 0.75
    try:
        m.blend_method = 'HASHED'
    except Exception:
        pass
    try:
        m.show_transparent_back = False
    except Exception:
        pass
    return m
MAT['ring'] = mat_ring()

# ----------------------------------------------------------------------------
# 3. primitive helpers
# ----------------------------------------------------------------------------
def link(ob):
    bpy.context.collection.objects.link(ob)
    return ob

def add_cyl(name, r, z0, z1, x=0.0, y=0.0, mat=None, verts=32, rot=(0, 0, 0)):
    d = z1 - z0
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d,
                                        location=(x, y, (z0 + z1) / 2), rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    if mat:
        ob.data.materials.append(mat)
    return ob

def add_sphere(name, r, loc, mat, seg=32, ring=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=ring, radius=r,
                                         location=loc)
    ob = bpy.context.active_object
    ob.name = name
    if mat:
        ob.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return ob

def add_box(name, loc, scale, mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = scale
    if mat:
        ob.data.materials.append(mat)
    return ob

def add_torus(name, R, r, loc, mat, rot=(0, 0, 0), mseg=48, nseg=16):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r,
                                     major_segments=mseg, minor_segments=nseg,
                                     location=loc, rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    if mat:
        ob.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return ob

def parent(child, piv):
    # child.location / rotation are interpreted in the parent's local space
    child.parent = piv
    child.matrix_parent_inverse = Matrix.Identity(4)

# ----------------------------------------------------------------------------
# 4. gear builder  (curve -> mesh, with bore, cut-outs, hub, bevel)
# ----------------------------------------------------------------------------
def cutout_layout(t, bore):
    rp = M * t / 2.0
    root = rp - DED_C * M
    if rp < 0.10 or (root - bore) < 0.030:
        return 0, 0.0, 0.0
    if rp > 0.30:
        n = 6
    elif rp > 0.16:
        n = 5
    else:
        n = 4
    ring = (bore + root) / 2.0
    cut_r = min((root - bore) * 0.24, 0.055)
    # keep clear of bore and rim
    cut_r = min(cut_r, (ring - bore) - 0.004, (root - 0.004) - ring)
    if cut_r < 0.006:
        return 0, 0.0, 0.0
    return n, cut_r, ring

def bore_for(t):
    # bore must fit on its shaft/tube; keep modest
    rp = M * t / 2.0
    return max(0.008, min(0.02, rp * 0.30))

def _curve_to_mesh(name, splines, thick, mat):
    """splines: list of (pts_array, cyclic). Build a filled 2D curve -> mesh."""
    cu = bpy.data.curves.new(name + '_cu', 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.extrude = thick / 2.0
    cu.resolution_u = 1
    for pts, cyc in splines:
        sp = cu.splines.new('POLY')
        sp.points.add(len(pts) - 1)
        for i, (px, py) in enumerate(pts):
            sp.points[i].co = (px, py, 0, 1)
        sp.use_cyclic_u = cyc
    ob = bpy.data.objects.new(name, cu)
    link(ob)
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.convert(target='MESH')
    ob = bpy.context.active_object
    ob.data.materials.append(mat)
    return ob

def make_ring_mesh(name, r_in, r_out, thick, mat, n=48):
    """Annular ring (hub boss / Saturn rings) as a mesh object."""
    out = circle_pts(r_out, n, cw=False)
    inn = circle_pts(r_in, n, cw=True)
    return _curve_to_mesh(name, [(out, True), (inn, True)], thick, mat)

def make_gear(name, t, thick, mat, x, y, z, phase, omega, bore=None,
              shaft_r=None, bevel=True):
    if bore is None:
        bore = bore_for(t)
    if shaft_r is None:
        shaft_r = bore - 0.001
    outline = involute_outline(t)
    cu = bpy.data.curves.new(name + '_cu', 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.extrude = thick / 2.0
    cu.resolution_u = 1
    sp = cu.splines.new('POLY')
    sp.points.add(len(outline) - 1)
    for i, (px, py) in enumerate(outline):
        sp.points[i].co = (px, py, 0, 1)
    sp.use_cyclic_u = True
    # bore (CW = hole)
    b = cu.splines.new('POLY')
    bp = circle_pts(bore, 40, cw=True)
    b.points.add(len(bp) - 1)
    for i, (px, py) in enumerate(bp):
        b.points[i].co = (px, py, 0, 1)
    b.use_cyclic_u = True
    # lightening cut-outs (CW = holes)
    n, cut_r, ring = cutout_layout(t, bore)
    for k in range(n):
        ang = 2 * math.pi * k / n + math.pi / t
        cx, cy = ring * math.cos(ang), ring * math.sin(ang)
        cs = cu.splines.new('POLY')
        cp = circle_pts(cut_r, 28, cw=True) + np.array([cx, cy])
        cs.points.add(len(cp) - 1)
        for i, (px, py) in enumerate(cp):
            cs.points[i].co = (px, py, 0, 1)
        cs.use_cyclic_u = True
    ob = bpy.data.objects.new(name, cu)
    link(ob)
    ob.location = (x, y, z)
    # convert curve -> mesh
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.convert(target='MESH')
    ob = bpy.context.active_object
    ob.data.materials.append(mat)
    # hub: raised ANNULAR boss (shaft/tube passes through the bore, no overlap)
    hub_in = shaft_r + 0.001
    hub_out = max(hub_in + 0.004, bore + 0.007)
    hub = make_ring_mesh(name + '_hub', hub_in, hub_out, thick + 0.012, mat, n=32)
    hub.location = (x, y, z)
    bpy.ops.object.select_all(action='DESELECT')
    hub.select_set(True)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.join()
    ob = bpy.context.active_object
    if bevel:
        bv = ob.modifiers.new('Bevel', 'BEVEL')
        bv.width = 0.0007
        bv.segments = 1
        bv.limit_method = 'ANGLE'
        bv.angle_limit = math.radians(40)
    ob['teeth'] = int(t)
    ob['module'] = float(M)
    ob['omega'] = float(omega)
    ob['phase'] = float(phase)
    # keyframe rotation about local z (linear)
    ob.rotation_mode = 'XYZ'
    ob.rotation_euler = (0, 0, phase)
    ob.keyframe_insert('rotation_euler', index=2, frame=1)
    ob.rotation_euler = (0, 0, phase + omega * 480)
    ob.keyframe_insert('rotation_euler', index=2, frame=481)
    set_key_interp(ob, 'LINEAR')
    return ob

# ----------------------------------------------------------------------------
# 5. layout constants
# ----------------------------------------------------------------------------
PLAN = ["Mercury", "Venus", "Earth", "Mars", "Jupiter", "Saturn"]
TUBE_T = {"Mercury": 31, "Venus": 64, "Earth": 87, "Mars": 119,
          "Jupiter": 184, "Saturn": 196}
LAY_T = {"Mercury": 174, "Venus": 141, "Earth": 118, "Mars": 86,
         "Jupiter": 21, "Saturn": 9}
CRANK_T = 24
GEAR_Z = {"Mercury": 0.10, "Venus": 0.16, "Earth": 0.22, "Mars": 0.28,
          "Jupiter": 0.34, "Saturn": 0.40}
ARM_Z = {"Mercury": 1.20, "Venus": 1.08, "Earth": 0.96, "Mars": 0.84,
         "Jupiter": 0.72, "Saturn": 0.60}
ORBIT = {"Mercury": 0.30, "Venus": 0.46, "Earth": 0.64, "Mars": 0.84,
         "Jupiter": 1.02, "Saturn": 1.20}
TUBE_R = {"Mercury": 0.026, "Venus": 0.034, "Earth": 0.042, "Mars": 0.050,
          "Jupiter": 0.058, "Saturn": 0.066}
WALL = 0.0035
LAY_X = 0.5125
CRANK_X = 1.0075
COL_R = 0.016

omega_E = 2 * math.pi / 240.0
omega_lay = -omega_E * 87.0 / 118.0
omega_crank = omega_E * (87.0 / 118.0) * (LAY_T["Mercury"] / CRANK_T)
omega_tube = {p: omega_E * (87.0 / 118.0) * (LAY_T[p] / TUBE_T[p]) for p in PLAN}
omega_moon = 2 * math.pi * 13.37 / 240.0

phase_lay = 0.0
phase_crank = (CRANK_T - 1) * math.pi / CRANK_T
phase_tube = {p: (LAY_T[p] - 1) * math.pi / TUBE_T[p] for p in PLAN}

# ----------------------------------------------------------------------------
# 6. build base / frame / column / sun
# ----------------------------------------------------------------------------
base = add_cyl('Base', 1.45, 0.0, 0.06, mat=MAT['wood'], verts=96)
# turned edge
add_torus('Base_TurnedEdge', 1.45, 0.022, (0, 0, 0.03), MAT['wood'], mseg=96)
# engraved rings on base top
for i, rr in enumerate((0.45, 0.75, 1.05, 1.32)):
    add_torus('Base_Ring_%d' % i, rr, 0.004, (0, 0, 0.061), MAT['brass_dark'],
              mseg=96, nseg=8)
# screws around base
for k in range(8):
    a = 2 * math.pi * k / 8 + 0.2
    sx, sy = 1.30 * math.cos(a), 1.30 * math.sin(a)
    add_cyl('Screw_%d' % k, 0.014, 0.06, 0.072, x=sx, y=sy, mat=MAT['steel'], verts=16)
    add_box('ScrewSlot_%d' % k, (sx, sy, 0.072), (0.020, 0.004, 0.004), MAT['iron'])

# central column (fixed) + sun
column = add_cyl('CentralColumn', COL_R, 0.06, 1.34, mat=MAT['brass'], verts=32)
# column collars
for cz in (0.30, 0.70, 1.10):
    add_torus('Column_Collar_%.2f' % cz, COL_R + 0.004, 0.006, (0, 0, cz),
              MAT['brass_dark'], mseg=32, nseg=8)
sun = add_sphere('Sun', 0.09, (0, 0, 1.40), MAT['sun'], seg=48, ring=24)
# finial above sun
add_cyl('Sun_Finial', 0.006, 1.49, 1.55, mat=MAT['brass'], verts=12)
add_sphere('Sun_FinialBall', 0.012, (0, 0, 1.55), MAT['brass'], seg=16, ring=8)

# lay-shaft bottom boss + crank bottom boss
add_cyl('LayShaft_Boss', 0.020, 0.06, 0.095, x=LAY_X, mat=MAT['brass_dark'], verts=24)
add_cyl('Crank_Boss', 0.020, 0.06, 0.095, x=CRANK_X, mat=MAT['brass_dark'], verts=24)

# lay-shaft top bridge: pillar offset in +y (clear of the lay gears) + arm to axis
add_cyl('LayBridge_Pillar', 0.013, 0.06, 0.56, x=LAY_X, y=0.50, mat=MAT['brass'], verts=20)
add_box('LayBridge_Arm', (LAY_X, 0.25, 0.56), (0.016, 0.50, 0.014), MAT['brass'])
add_cyl('LayBridge_Bearing', 0.014, 0.545, 0.575, x=LAY_X, mat=MAT['brass_dark'], verts=20)
# crank top bridge: pillar offset in +y (clear of crank gear/handle) + arm to axle
add_cyl('CrankBridge_Pillar', 0.012, 0.06, 0.585, x=CRANK_X, y=0.16,
        mat=MAT['brass'], verts=20)
add_box('CrankBridge_Arm', (CRANK_X, 0.08, 0.585), (0.016, 0.16, 0.012), MAT['brass'])
add_cyl('CrankBridge_Bearing', 0.013, 0.57, 0.60, x=CRANK_X, mat=MAT['brass_dark'], verts=20)

# ----------------------------------------------------------------------------
# 7. lay shaft + lay gears
# ----------------------------------------------------------------------------
lay_shaft = add_cyl('LayShaft', 0.008, 0.06, 0.56, x=LAY_X, mat=MAT['steel'], verts=20)
lay_shaft.keyframe_insert('rotation_euler', index=2, frame=1)
lay_shaft.rotation_euler = (0, 0, omega_lay * 480)
lay_shaft.keyframe_insert('rotation_euler', index=2, frame=481)
set_key_interp(lay_shaft, 'LINEAR')

lay_gears = {}
for p in PLAN:
    g = make_gear('Gear_%s_Lay' % p, LAY_T[p], GEAR_T, MAT['brass'],
                  LAY_X, 0, GEAR_Z[p], phase_lay, omega_lay,
                  bore=0.0085, bevel=(LAY_T[p] >= 21))
    lay_gears[p] = g

# crank gear + handle
crank_gear = make_gear('Gear_Crank', CRANK_T, GEAR_T, MAT['brass'],
                       CRANK_X, 0, GEAR_Z['Mercury'], phase_crank, omega_crank,
                       bore=0.0085, bevel=True)
crank_axle = add_cyl('Crank_Axle', 0.008, 0.06, 0.585, x=CRANK_X, mat=MAT['steel'], verts=20)
# crank handle (lever + grip), own keyframes
crank = bpy.data.objects.new('Crank', None)
link(crank)
crank.empty_display_size = 0.02
crank.location = (CRANK_X, 0, 0.48)
crank.rotation_mode = 'XYZ'
crank.rotation_euler = (0, 0, phase_crank)
crank.keyframe_insert('rotation_euler', index=2, frame=1)
crank.rotation_euler = (0, 0, phase_crank + omega_crank * 480)
crank.keyframe_insert('rotation_euler', index=2, frame=481)
set_key_interp(crank, 'LINEAR')
lever = add_box('Crank_Lever', (0.035, 0, 0), (0.09, 0.014, 0.012), MAT['brass'])
parent(lever, crank)
grip = add_cyl('Crank_Grip', 0.011, -0.045, 0.045, x=0.07, mat=MAT['wood'], verts=16)
parent(grip, crank)

# ----------------------------------------------------------------------------
# 8. planet tubes, gears, arms, planets, moon
# ----------------------------------------------------------------------------
tube_gears = {}
planets = {}
for p in PLAN:
    gz = GEAR_Z[p]
    az = ARM_Z[p]
    tr = TUBE_R[p]
    # rotating tube gear (carries the rotation keyframes); bore clears the tube
    g = make_gear('Gear_%s_Tube' % p, TUBE_T[p], GEAR_T, MAT['brass'],
                  0, 0, gz, phase_tube[p], omega_tube[p],
                  bore=tr + 0.0015, shaft_r=tr, bevel=True)
    tube_gears[p] = g
    # concentric tube (child of gear; local z measured from the gear centre)
    tube = add_cyl('Tube_%s' % p, tr, -0.018, (az - gz) + 0.004,
                   mat=MAT['brass'], verts=32)
    parent(tube, g)
    # arm (radial beam) child of gear, local coords. Inner end starts at the
    # planet's own tube radius so it clears all inner tubes and the column.
    arm_in = tr - 0.002
    arm = add_box('Arm_%s' % p, ((arm_in + ORBIT[p]) / 2, 0, az - gz),
                  (ORBIT[p] - arm_in, 0.014, 0.012), MAT['brass'])
    parent(arm, g)
    # planet sphere at arm end (local z = az - gz)
    pr = {"Mercury": 0.020, "Venus": 0.030, "Earth": 0.032, "Mars": 0.026,
          "Jupiter": 0.055, "Saturn": 0.048}[p]
    pl = add_sphere('Planet_%s' % p, pr, (ORBIT[p], 0, az - gz),
                    MAT['planet_' + p.lower()], seg=40, ring=20)
    parent(pl, g)
    planets[p] = pl
    # planet spin (local z) for life
    pl.rotation_mode = 'XYZ'
    pl.keyframe_insert('rotation_euler', index=2, frame=1)
    pl.rotation_euler = (0, 0, 2 * math.pi * (480 / 240.0) * (6.0 / TUBE_T[p]))
    pl.keyframe_insert('rotation_euler', index=2, frame=481)
    set_key_interp(pl, 'LINEAR')

# Earth's moon: orbit pivot parented to Earth tube gear
moon_pivot = bpy.data.objects.new('MoonOrbit', None)
link(moon_pivot)
moon_pivot.empty_display_size = 0.01
moon_pivot.location = (ORBIT['Earth'], 0, ARM_Z['Earth'] - GEAR_Z['Earth'])
parent(moon_pivot, tube_gears['Earth'])
moon_pivot.rotation_mode = 'XYZ'
moon_pivot.keyframe_insert('rotation_euler', index=2, frame=1)
moon_pivot.rotation_euler = (0, 0, omega_moon * 480)
moon_pivot.keyframe_insert('rotation_euler', index=2, frame=481)
set_key_interp(moon_pivot, 'LINEAR')
# moon orbits slightly above Earth's arm plane so it never crosses the arm
moon = add_sphere('Moon', 0.009, (0.055, 0, 0.035), MAT['moon'], seg=20, ring=10)
parent(moon, moon_pivot)

# Saturn rings: flat annulus centred on the planet, tilted like a real ring plane
sat = planets['Saturn']
ring = make_ring_mesh('Saturn_Rings', 0.056, 0.098, 0.004, MAT['ring'], n=72)
ring.location = (0, 0, 0)                 # local to the planet -> concentric
ring.rotation_euler = (math.radians(24), 0, math.radians(10))
parent(ring, sat)

# ----------------------------------------------------------------------------
# 9. custom props
# ----------------------------------------------------------------------------
scene['gear_pairs'] = json.dumps([
    ['Gear_Crank', 'Gear_Mercury_Lay'],
    ['Gear_Mercury_Lay', 'Gear_Mercury_Tube'],
    ['Gear_Venus_Lay', 'Gear_Venus_Tube'],
    ['Gear_Earth_Lay', 'Gear_Earth_Tube'],
    ['Gear_Mars_Lay', 'Gear_Mars_Tube'],
    ['Gear_Jupiter_Lay', 'Gear_Jupiter_Tube'],
    ['Gear_Saturn_Lay', 'Gear_Saturn_Tube'],
])
scene['shafts'] = json.dumps([
    ['Gear_Crank', 'Crank'],
    ['Gear_Mercury_Lay', 'Gear_Venus_Lay', 'Gear_Earth_Lay', 'Gear_Mars_Lay',
     'Gear_Jupiter_Lay', 'Gear_Saturn_Lay'],
    ['Gear_Mercury_Tube', 'Planet_Mercury'],
    ['Gear_Venus_Tube', 'Planet_Venus'],
    ['Gear_Earth_Tube', 'Planet_Earth'],
    ['Gear_Mars_Tube', 'Planet_Mars'],
    ['Gear_Jupiter_Tube', 'Planet_Jupiter'],
    ['Gear_Saturn_Tube', 'Planet_Saturn'],
])

# ----------------------------------------------------------------------------
# 10. lights, world, camera
# ----------------------------------------------------------------------------
world = bpy.data.worlds.new('World') if not scene.world else scene.world
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get('Background')
if bg:
    bg.inputs[0].default_value = (0.020, 0.023, 0.030, 1)
    bg.inputs[1].default_value = 1.0

# --- lights (area lights aimed at a common target so they always hit the orrery) ---
aim = bpy.data.objects.new('LightAim', None)
link(aim)
aim.location = (0, 0, 0.7)
aim.empty_display_size = 0.1

def aim_light(obj):
    c = obj.constraints.new('TRACK_TO')
    c.target = aim
    c.track_axis = 'TRACK_NEGATIVE_Z'
    c.up_axis = 'UP_Y'

# the glowing sun is the warm key from above
ld = bpy.data.lights.new('SunLight', 'POINT')
ld.energy = 1100
ld.color = (1.0, 0.9, 0.72)
ld.shadow_soft_size = 0.12
lo = bpy.data.objects.new('SunLight', ld)
link(lo)
lo.location = (0, 0, 1.40)
# warm key from the camera side, at gear height
ld1 = bpy.data.lights.new('Key', 'AREA')
ld1.energy = 550
ld1.color = (1.0, 0.87, 0.7)
ld1.size = 2.6
lo1 = bpy.data.objects.new('Key', ld1)
link(lo1)
lo1.location = (2.3, -2.7, 1.4)
aim_light(lo1)
# cool fill from the left
ld2 = bpy.data.lights.new('Fill', 'AREA')
ld2.energy = 280
ld2.color = (0.7, 0.8, 1.0)
ld2.size = 3.2
lo2 = bpy.data.objects.new('Fill', ld2)
link(lo2)
lo2.location = (-2.8, -1.4, 1.1)
aim_light(lo2)
# rim from behind to separate the sun and upper gears
ld3 = bpy.data.lights.new('Rim', 'AREA')
ld3.energy = 420
ld3.color = (1.0, 0.8, 0.58)
ld3.size = 2.0
lo3 = bpy.data.objects.new('Rim', ld3)
link(lo3)
lo3.location = (-0.6, 2.7, 2.1)
aim_light(lo3)

# camera + target
cam_data = bpy.data.cameras.new('Camera')
cam_data.lens = 38
cam = bpy.data.objects.new('Camera', cam_data)
link(cam)
scene.camera = cam
target = bpy.data.objects.new('CamTarget', None)
link(target)
target.empty_display_size = 0.05
tt = cam.constraints.new('TRACK_TO')
tt.target = target
tt.track_axis = 'TRACK_NEGATIVE_Z'
tt.up_axis = 'UP_Y'

def key_traj(ob, path, entries):
    for (f, val) in entries:
        setattr(ob, path, val)
        ob.keyframe_insert(path, frame=f)
    for fc in _all_fcurves(ob.animation_data.action):
        if fc.data_path == path:
            for kp in fc.keyframe_points:
                kp.interpolation = 'BEZIER'
                kp.easing = 'EASE_IN_OUT'

key_traj(cam, 'location', [
    (1,   (1.55, -3.30, 1.70)),
    (120, (2.75, -2.75, 1.85)),
    (240, (3.85, -1.45, 2.00)),
    (360, (4.20,  0.12, 2.10)),
    (480, (4.00,  1.50, 2.20)),
])
key_traj(target, 'location', [
    (1,   (0.0, 0.0, 0.58)),
    (240, (0.0, 0.0, 0.70)),
    (480, (0.0, 0.0, 0.80)),
])

# ----------------------------------------------------------------------------
# 11. save + render still
# ----------------------------------------------------------------------------
scene.frame_set(60)
bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
print("Saved", BLEND_PATH)

scene.render.filepath = STILL_PATH
scene.render.image_settings.file_format = 'PNG'
bpy.ops.render.render(write_still=True)
print("Rendered", STILL_PATH)
