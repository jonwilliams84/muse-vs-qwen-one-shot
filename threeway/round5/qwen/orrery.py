#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ORRERY  --  a clockwork brass orrery in Blender 5.3 (EEVEE).

Run:  ~/showdown/tools/Blender.app/Contents/MacOS/Blender -b --factory-startup -P orrery.py

Builds a working gear train that carries six planets round the Sun at their true
relative speeds, saves  orrery.blend  and renders  still.png  (1920x1080, frame 60)
next to this script.  No downloads, no external files.
"""

import bpy, bmesh, math, json, os, sys
from math import sin, cos, pi, tan, acos, radians, sqrt
from mathutils import Vector, Matrix

# ----------------------------------------------------------------------------
# 0.  globals / paths
# ----------------------------------------------------------------------------
HERE      = os.path.dirname(os.path.abspath(__file__))
BLEND_OUT = os.path.join(HERE, "orrery.blend")
STILL_OUT = os.path.join(HERE, "still.png")

FRAMES    = 480
FPS       = 24
EARTH_FR  = 240                 # Earth one revolution == 240 frames (1 "year")
CRANK_FR  = 240                 # crank one revolution == 240 frames
TAU       = 2.0 * pi

# --- the gear train ---------------------------------------------------------
#  crank shaft  --(Gear_Crank : Gear_DriveMain)-->  drive shaft
#  drive shaft carries six gear wheels; each meshes with a planet "tube" gear
#  that is keyed to that planet's concentric tube (the arm's axle).
#
#  ratio  planet/earth  =  (N_drive / N_tube)  *  (N_crank / N_driveMain)
#  with N_crank/N_driveMain = 1/4  we need N_drive/N_tube = 4 / period_years
D_TRAIN   = 3.2                 # origin -> drive-shaft axis distance
A_TRAIN   = 0.25                # crank -> drive-shaft reduction
CRANK_SHAFT = (6.45, 0.0)       # crank axis position (x,y)
N_CRANK   = 26                  # teeth on Gear_Crank
N_DRIVEM  = 104                 # teeth on Gear_DriveMain  (26/104 = 1/4)
M_CC      = 0.05                # module of the crank pair
Z_CRANK   = 0.60                # height of the crank pair

# name : (drive teeth, tube teeth)      drive/tube = 4 / period_years
GEAR_SPEC = {
    "Mercury": (166, 10),
    "Venus":   ( 78, 12),
    "Earth":   ( 72, 18),
    "Mars":    ( 68, 32),
    "Jupiter": ( 24, 71),
    "Saturn":  ( 11, 81),
}
PERIOD = {   # orbital period in Earth years
    "Mercury": 0.2408, "Venus": 0.6152, "Earth": 1.0,
    "Mars": 1.8808, "Jupiter": 11.862, "Saturn": 29.457,
}
ORDER = ["Mercury", "Venus", "Earth", "Mars", "Jupiter", "Saturn"]

# orbit radius / planet radius / arm height
ORBIT = {"Mercury":1.55,"Venus":2.15,"Earth":2.85,"Mars":3.55,"Jupiter":4.55,"Saturn":5.45}
PRAD  = {"Mercury":0.115,"Venus":0.165,"Earth":0.175,"Mars":0.135,"Jupiter":0.40,"Saturn":0.33}
# arm heights: inner planets ride HIGHER so no arm sweeps through a taller tube
ARMZ  = {"Mercury":2.62,"Venus":2.44,"Earth":2.26,"Mars":2.08,"Jupiter":1.90,"Saturn":1.72}

# concentric tube radii (inner,outer) -- innermost = Mercury
TUBE = {
    "Mercury": (0.085, 0.125),
    "Venus":   (0.145, 0.185),
    "Earth":   (0.205, 0.245),
    "Mars":    (0.265, 0.305),
    "Jupiter": (0.325, 0.365),
    "Saturn":  (0.385, 0.425),
}
COL_R = 0.07                     # central column radius

GEAR_T   = 0.08                 # gear thickness
GEAR_GAP = 0.062                # vertical gap between gear slabs
Z0       = 0.72                 # height of first (Mercury) gear slab
TUBE_Z0  = 1.55                 # concentric tubes rise from the gearbox top

# derived per-planet gear geometry ------------------------------------------------
def planet_gear_geom(name):
    nd, nt = GEAR_SPEC[name]
    m  = 2.0 * D_TRAIN / (nd + nt)          # module of this mesh
    rt = D_TRAIN * nt / (nd + nt)           # tube-gear pitch radius
    rd = D_TRAIN - rt                       # drive-gear pitch radius
    return nd, nt, m, rt, rd

def slab_z(i):
    return Z0 + i * (GEAR_T + GEAR_GAP)

# ----------------------------------------------------------------------------
# 1.  scene bootstrap
# ----------------------------------------------------------------------------
def wipe_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.frame_start = 1
    sc.frame_end   = FRAMES
    sc.render.fps  = FPS
    sc.unit_settings.system = 'METRIC'
    return sc

SC = None

def link(ob):
    SC.collection.objects.link(ob)
    return ob

def new_obj(name, mesh):
    ob = bpy.data.objects.new(name, mesh)
    return link(ob)

# ----------------------------------------------------------------------------
# 2.  materials
# ----------------------------------------------------------------------------
def mat_principled(name, base, metallic, rough, **kw):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*base, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = rough
    for k, v in kw.items():
        key = k.replace("_", " ").title()
        if key in bsdf.inputs:
            bsdf.inputs[key].default_value = v
    return m

def mat_brass(name="Brass", base=(0.78, 0.58, 0.22), rough=0.22, patina=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree; nd = nt.nodes; lk = nt.links
    bsdf = nd["Principled BSDF"]
    bsdf.inputs["Metallic"].default_value = 1.0
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Base Color"].default_value = (*base, 1.0)
    if patina > 0.0:
        # subtle aged mottling on the roughness + a greener tint in the crevices
        noise = nd.new("ShaderNodeTexNoise"); noise.location = (-700, 200)
        noise.inputs["Scale"].default_value = 9.0
        noise.inputs["Detail"].default_value = 6.0
        noise.inputs["Roughness"].default_value = 0.55
        ramp = nd.new("ShaderNodeValToRGB"); ramp.location = (-460, 200)
        ramp.color_ramp.elements[0].position = 0.35
        ramp.color_ramp.elements[0].color = (base[0], base[1], base[2], 1)
        e = ramp.color_ramp.elements.new(0.75)
        e.color = (base[0]*0.55, base[1]*0.62, base[2]*0.5, 1)   # darker greenish age
        lk.new(noise.outputs["Fac"], ramp.inputs["Fac"])
        lk.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
        rr = nd.new("ShaderNodeMapRange"); rr.location = (-460, -60)
        rr.inputs["From Min"].default_value = 0.0
        rr.inputs["From Max"].default_value = 1.0
        rr.inputs["To Min"].default_value = rough
        rr.inputs["To Max"].default_value = min(1.0, rough + 0.30*patina)
        lk.new(noise.outputs["Fac"], rr.inputs["Value"])
        lk.new(rr.outputs["Result"], bsdf.inputs["Roughness"])
    return m

def mat_steel(name="Steel", base=(0.62, 0.63, 0.66), rough=0.30):
    return mat_principled(name, base, 1.0, rough)

def mat_wood(name="DarkWood"):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree; nd = nt.nodes; lk = nt.links
    bsdf = nd["Principled BSDF"]
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.30
    tc = nd.new("ShaderNodeTexCoord"); tc.location = (-900, 0)
    mp = nd.new("ShaderNodeMapping"); mp.location = (-720, 0)
    mp.inputs["Scale"].default_value = (1.0, 1.0, 1.0)
    lk.new(tc.outputs["Object"], mp.inputs["Vector"])
    wave = nd.new("ShaderNodeTexWave"); wave.location = (-520, 0)
    wave.inputs["Scale"].default_value = 1.1
    wave.inputs["Distortion"].default_value = 6.0
    wave.inputs["Detail"].default_value = 3.0
    lk.new(mp.outputs["Vector"], wave.inputs["Vector"])
    noise = nd.new("ShaderNodeTexNoise"); noise.location = (-520, -220)
    noise.inputs["Scale"].default_value = 9.0
    noise.inputs["Detail"].default_value = 6.0
    mixf = nd.new("ShaderNodeMix"); mixf.data_type = 'RGBA'; mixf.location = (-420, -100)
    mixf.inputs["Factor"].default_value = 0.35
    lk.new(wave.outputs["Fac"], mixf.inputs["A"])
    lk.new(noise.outputs["Fac"], mixf.inputs["B"])
    ramp = nd.new("ShaderNodeValToRGB"); ramp.location = (-300, 0)
    ramp.color_ramp.elements[0].position = 0.15
    ramp.color_ramp.elements[0].color = (0.038, 0.022, 0.013, 1)
    ramp.color_ramp.elements[1].position = 0.95
    ramp.color_ramp.elements[1].color = (0.085, 0.050, 0.028, 1)
    lk.new(mixf.outputs["Result"], ramp.inputs["Fac"])
    lk.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Coat Weight"].default_value = 0.15 if "Coat Weight" in bsdf.inputs else 0
    return m

def mat_emit(name, color, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree; nd = nt.nodes; lk = nt.links
    for n in list(nd):
        if n.type != 'OUTPUT_MATERIAL':
            nd.remove(n)
    em = nd.new("ShaderNodeEmission"); em.location = (-200, 0)
    em.inputs["Color"].default_value = (*color, 1.0)
    em.inputs["Strength"].default_value = strength
    out = nd["Material Output"]
    lk.new(em.outputs["Emission"], out.inputs["Surface"])
    return m

# planet materials -----------------------------------------------------------
def _planet_base(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree; nd = nt.nodes; lk = nt.links
    bsdf = nd["Principled BSDF"]
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.55
    tc = nd.new("ShaderNodeTexCoord"); tc.location = (-1100, 0)
    return m, nt, nd, lk, bsdf, tc

def mat_rocky(name, c1, c2, scale=7.0, rough=0.7):
    m, nt, nd, lk, bsdf, tc = _planet_base(name)
    n = nd.new("ShaderNodeTexNoise"); n.location = (-800, 0)
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = 8.0
    n.inputs["Roughness"].default_value = 0.6
    lk.new(tc.outputs["Object"], n.inputs["Vector"])
    ramp = nd.new("ShaderNodeValToRGB"); ramp.location = (-560, 0)
    ramp.color_ramp.elements[0].position = 0.3; ramp.color_ramp.elements[0].color = (*c1, 1)
    ramp.color_ramp.elements[1].position = 0.7; ramp.color_ramp.elements[1].color = (*c2, 1)
    lk.new(n.outputs["Fac"], ramp.inputs["Fac"])
    lk.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    return m

def mat_banded(name, bands, warp=1.6, scale=2.2, rough=0.5):
    """Gas-giant look: horizontal bands warped by noise."""
    m, nt, nd, lk, bsdf, tc = _planet_base(name)
    sep = nd.new("ShaderNodeSeparateXYZ"); sep.location = (-900, -150)
    lk.new(tc.outputs["Object"], sep.inputs["Vector"])
    n = nd.new("ShaderNodeTexNoise"); n.location = (-900, 120)
    n.inputs["Scale"].default_value = scale*2.0
    n.inputs["Detail"].default_value = 5.0
    lk.new(tc.outputs["Object"], n.inputs["Vector"])
    madd = nd.new("ShaderNodeMath"); madd.location = (-700, 0)
    madd.operation = 'MULTIPLY_ADD'
    lk.new(n.outputs["Fac"], madd.inputs[0])
    madd.inputs[1].default_value = warp
    lk.new(sep.outputs["Z"], madd.inputs[2])
    wave = nd.new("ShaderNodeTexWave"); wave.location = (-520, 0)
    wave.wave_type = 'BANDS'
    wave.bands_direction = 'Z'
    wave.inputs["Scale"].default_value = scale
    wave.inputs["Distortion"].default_value = 1.2
    lk.new(madd.outputs["Value"], wave.inputs["Vector"])
    ramp = nd.new("ShaderNodeValToRGB"); ramp.location = (-300, 0)
    els = ramp.color_ramp.elements
    while len(els) > 1:
        els.remove(els[0])
    for i, (pos, col) in enumerate(bands):
        e = els[0] if i == 0 else els.new(pos)
        e.position = pos; e.color = (*col, 1)
    lk.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    lk.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    return m

def mat_earth(name):
    m, nt, nd, lk, bsdf, tc = _planet_base(name)
    n = nd.new("ShaderNodeTexNoise"); n.location = (-800, 0)
    n.inputs["Scale"].default_value = 2.4
    n.inputs["Detail"].default_value = 9.0
    n.inputs["Roughness"].default_value = 0.55
    lk.new(tc.outputs["Object"], n.inputs["Vector"])
    ramp = nd.new("ShaderNodeValToRGB"); ramp.location = (-560, 0)
    cr = ramp.color_ramp
    cr.elements[0].position = 0.42; cr.elements[0].color = (0.02, 0.10, 0.32, 1)   # ocean
    cr.elements[1].position = 0.52; cr.elements[1].color = (0.05, 0.30, 0.10, 1)   # land
    e = cr.elements.new(0.62); e.color = (0.35, 0.28, 0.12, 1)                     # desert
    e = cr.elements.new(0.78); e.color = (0.9, 0.92, 0.95, 1)                      # ice/cloud
    lk.new(n.outputs["Fac"], ramp.inputs["Fac"])
    lk.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.45
    return m

def mat_sun(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree; nd = nt.nodes; lk = nt.links
    for n in list(nd):
        if n.type != 'OUTPUT_MATERIAL':
            nd.remove(n)
    tc = nd.new("ShaderNodeTexCoord"); tc.location = (-700, 0)
    n = nd.new("ShaderNodeTexNoise"); n.location = (-500, 0)
    n.inputs["Scale"].default_value = 6.0
    n.inputs["Detail"].default_value = 6.0
    lk.new(tc.outputs["Object"], n.inputs["Vector"])
    ramp = nd.new("ShaderNodeValToRGB"); ramp.location = (-300, 0)
    ramp.color_ramp.elements[0].position = 0.3; ramp.color_ramp.elements[0].color = (1.0, 0.55, 0.12, 1)
    ramp.color_ramp.elements[1].position = 0.8; ramp.color_ramp.elements[1].color = (1.0, 0.92, 0.65, 1)
    lk.new(n.outputs["Fac"], ramp.inputs["Fac"])
    em = nd.new("ShaderNodeEmission"); em.location = (-60, 0)
    em.inputs["Strength"].default_value = 8.0
    lk.new(ramp.outputs["Color"], em.inputs["Color"])
    out = nd["Material Output"]
    lk.new(em.outputs["Emission"], out.inputs["Surface"])
    return m

# ----------------------------------------------------------------------------
# 3.  gear profile (involute), returns CCW list of (x,y); one tooth centred on 0
# ----------------------------------------------------------------------------
def _inv(a):
    return tan(a) - a

def gear_profile(N, m, alpha=radians(20.0), add=0.9, ded=1.15,
                 backlash=0.055, n_flank=7, n_tip=4):
    rp = m * N / 2.0
    rb = rp * cos(alpha)
    ra = rp + add * m
    rf = rp - ded * m
    psi_p  = pi / (2.0 * N)
    psi_ef = psi_p - (backlash * m / 2.0) / rp
    inv_a  = _inv(alpha)

    def half(r):
        ar = acos(max(-1.0, min(1.0, rb / r)))
        return psi_ef + inv_a - _inv(ar)

    th_b   = half(rb)
    th_tip = half(ra)
    pitch  = TAU / N
    pts = []
    for k in range(N):
        c = k * pitch
        seq = [(rf, c - th_b)]
        if rf < rb - 1e-9:
            seq.append((rb, c - th_b))
        for i in range(1, n_flank + 1):
            r = rb + (ra - rb) * i / n_flank
            seq.append((r, c - half(r)))
        for i in range(1, n_tip):
            a = -th_tip + 2.0 * th_tip * i / n_tip
            seq.append((ra, c + a))
        for i in range(n_flank, -1, -1):
            r = rb + (ra - rb) * i / n_flank
            seq.append((r, c + half(r)))
        if rf < rb - 1e-9:
            seq.append((rb, c + th_b))
        seq.append((rf, c + th_b))
        pts.extend(seq)
    # drop duplicates
    out = []
    for (r, th) in pts:
        x = r * cos(th); y = r * sin(th)
        if not out or (abs(x - out[-1][0]) > 1e-9 or abs(y - out[-1][1]) > 1e-9):
            out.append((x, y))
    if len(out) > 2 and abs(out[0][0]-out[-1][0]) < 1e-9 and abs(out[0][1]-out[-1][1]) < 1e-9:
        out.pop()
    return out

# ----------------------------------------------------------------------------
# 4.  bmesh helpers
# ----------------------------------------------------------------------------
def bm_ring(bm, outer_pts, inner_r, z0, z1, inner_segs=None):
    """Annular prism: outer boundary = outer_pts (x,y) list, inner = circle inner_r."""
    M = len(outer_pts)
    if inner_segs is None:
        inner_segs = M
    ob = [bm.verts.new((x, y, z0)) for (x, y) in outer_pts]
    ot = [bm.verts.new((x, y, z1)) for (x, y) in outer_pts]
    ib = [bm.verts.new((inner_r*cos(TAU*i/inner_segs), inner_r*sin(TAU*i/inner_segs), z0))
          for i in range(inner_segs)]
    it = [bm.verts.new((inner_r*cos(TAU*i/inner_segs), inner_r*sin(TAU*i/inner_segs), z1))
          for i in range(inner_segs)]
    for i in range(M):
        j = (i + 1) % M
        bm.faces.new((ob[i], ob[j], ot[j], ot[i]))          # outer wall
    for i in range(inner_segs):
        j = (i + 1) % inner_segs
        bm.faces.new((ib[j], ib[i], it[i], it[j]))          # inner wall
    for i in range(M):
        j = (i + 1) % M
        # top / bottom annulus bridge between outer(i..j) and inner (resampled)
        ii = int(round(i * inner_segs / M)) % inner_segs
        jj = int(round(j * inner_segs / M)) % inner_segs
        if ii != jj:
            bm.faces.new((ot[i], ot[j], it[jj], it[ii]))
            bm.faces.new((ob[i], ib[ii], ib[jj], ob[j]))
    return ob, ot, ib, it

def bm_cyl(bm, r, z0, z1, segs=48, r_in=None):
    """Solid or tube cylinder about Z."""
    ob = [bm.verts.new((r*cos(TAU*i/segs), r*sin(TAU*i/segs), z0)) for i in range(segs)]
    ot = [bm.verts.new((r*cos(TAU*i/segs), r*sin(TAU*i/segs), z1)) for i in range(segs)]
    for i in range(segs):
        j = (i+1) % segs
        bm.faces.new((ob[i], ob[j], ot[j], ot[i]))          # outer wall
    if r_in is None:
        bm.faces.new(tuple(reversed(ob)))
        bm.faces.new(tuple(ot))
    else:
        ib = [bm.verts.new((r_in*cos(TAU*i/segs), r_in*sin(TAU*i/segs), z0)) for i in range(segs)]
        it = [bm.verts.new((r_in*cos(TAU*i/segs), r_in*sin(TAU*i/segs), z1)) for i in range(segs)]
        for i in range(segs):
            j = (i+1) % segs
            bm.faces.new((ib[j], ib[i], it[i], it[j]))      # inner wall
            bm.faces.new((ot[i], ot[j], it[j], it[i]))      # top annulus
            bm.faces.new((ob[i], ib[i], ib[j], ob[j]))      # bottom annulus
    return ob, ot

def bm_cyl_at(bm, r, z0, z1, cx, cy, segs=20):
    ob = [bm.verts.new((cx + r*cos(TAU*i/segs), cy + r*sin(TAU*i/segs), z0)) for i in range(segs)]
    ot = [bm.verts.new((cx + r*cos(TAU*i/segs), cy + r*sin(TAU*i/segs), z1)) for i in range(segs)]
    for i in range(segs):
        j = (i+1) % segs
        bm.faces.new((ob[i], ob[j], ot[j], ot[i]))
    bm.faces.new(tuple(reversed(ob)))
    bm.faces.new(tuple(ot))
    return ob, ot

def bm_box(bm, cx, cy, cz, sx, sy, sz, rot=0.0):
    hx, hy, hz = sx/2, sy/2, sz/2
    c, s = cos(rot), sin(rot)
    vs = []
    for dz in (-hz, hz):
        for (dx, dy) in ((-hx,-hy),(hx,-hy),(hx,hy),(-hx,hy)):
            vs.append(bm.verts.new((cx + dx*c - dy*s, cy + dx*s + dy*c, cz + dz)))
    f = ((0,1,2,3),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7))
    for a,b,cc,d in f:
        try:
            bm.faces.new((vs[a],vs[b],vs[cc],vs[d]))
        except ValueError:
            pass
    return vs

def recalc(bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

def mesh_from_bm(bm, name):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.validate()
    return me

# ----------------------------------------------------------------------------
# 5.  gear object builder
# ----------------------------------------------------------------------------
def build_gear(name, N, m, thick, bore_r, loc, mat, spokes=True, phase=0.0):
    rp = m*N/2.0
    rf = rp - 1.15*m
    bm = bmesh.new()
    prof = gear_profile(N, m)
    hr = bore_r + max(0.03, min(0.075, rp*0.28))     # hub outer radius
    use_spokes = spokes and rp > 0.34 and (rf*0.72) > hr + 0.05
    ri = (rf*0.72) if use_spokes else max(hr + 0.004, rf*0.55)
    ri = min(ri, rf*0.9)

    # toothed rim
    bm_ring(bm, prof, ri, -thick/2, thick/2)
    # hub (a boss taller than the rim)
    he = 0.022
    bm_cyl(bm, hr, -thick/2 - he, thick/2 + he, segs=40, r_in=bore_r)
    # spokes
    if use_spokes:
        ns = 5 if rp < 1.4 else 6
        span = ri - hr + 0.02
        mid  = (hr + ri) / 2.0
        for k in range(ns):
            a = TAU*k/ns + pi/ns
            bx = mid*cos(a); by = mid*sin(a)
            bm_box(bm, bx, by, 0.0, span, 0.055 + rp*0.05, thick*0.62, rot=a)
    recalc(bm)
    me = mesh_from_bm(bm, name + "_mesh")
    ob = new_obj(name, me)
    ob.location = loc
    ob.rotation_mode = 'XYZ'
    ob.rotation_euler[2] = phase
    ob.data.materials.append(mat)
    ob["teeth"] = int(N)
    ob["module"] = float(m)
    ob["pitch_diameter"] = float(2.0*rp)
    # rounded edges
    bv = ob.modifiers.new("Bevel", 'BEVEL')
    bv.width = min(0.012, m*0.30)
    bv.segments = 2
    bv.limit_method = 'ANGLE'
    bv.angle_limit = radians(38)
    bv.miter_outer = 'MITER_ARC'
    try:
        ob.data.shade_smooth()
        if hasattr(ob.data, "use_auto_smooth"):
            ob.data.use_auto_smooth = True
            ob.data.auto_smooth_angle = radians(34)
    except Exception:
        pass
    return ob

# ----------------------------------------------------------------------------
# 6.  drivers
# ----------------------------------------------------------------------------
def _set_linear(action):
    """Blender 5.x slotted actions: walk layers/strips/channelbags."""
    fcurves = []
    try:
        fcurves.extend(action.fcurves)
    except AttributeError:
        pass
    if not fcurves:
        for layer in action.layers:
            for strip in layer.strips:
                for cbag in strip.channelbags:
                    fcurves.extend(cbag.fcurves)
    for fc in fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR'

def drive_rot(ob, ratio, phase, prop="theta"):
    ob.rotation_mode = 'XYZ'
    d = ob.driver_add("rotation_euler", 2).driver
    d.type = 'SCRIPTED'
    v = d.variables.new(); v.name = "t"; v.type = 'SINGLE_PROP'
    t = v.targets[0]; t.id_type = 'SCENE'; t.id = SC; t.data_path = '["%s"]' % prop
    d.expression = "%.10f + %.10f * t" % (phase, ratio)
    return d

# ----------------------------------------------------------------------------
# 7.  build the gear train
# ----------------------------------------------------------------------------
def build_train(mats):
    gear_pairs = []
    shafts = []
    rot = {}     # name -> (ratio, phase) for the graph/inspection

    # --- theta driver property on the scene (linear => steady speed)
    # theta(frame) = 2*pi*(frame-1)/CRANK_FR  ->  crank 1 rev / 240 frames,
    # Earth (ratio 1) exactly 1 rev / 240 frames.
    SC["theta"] = 0.0
    SC.keyframe_insert('["theta"]', frame=1)
    SC["theta"] = TAU * FRAMES / CRANK_FR
    SC.keyframe_insert('["theta"]', frame=FRAMES + 1)
    _set_linear(SC.animation_data.action)

    # --- crank shaft + crank gear + drive-main gear
    crank_ratio = 1.0
    # Gear_Crank meshes Gear_DriveMain.  line of centers crank->drive is -X.
    u = pi                                   # angle from crank axis to drive axis
    ph_crank = u
    ph_drivem = u + pi * (N_DRIVEM - 1) / N_DRIVEM
    ratio_drivem = -(N_CRANK / N_DRIVEM)     # drive shaft turns opposite & slower

    g_crank = build_gear("Gear_Crank", N_CRANK, M_CC, GEAR_T, 0.055,
                         (CRANK_SHAFT[0], CRANK_SHAFT[1], Z_CRANK), mats["brass"],
                         spokes=False, phase=ph_crank)
    drive_rot(g_crank, crank_ratio, ph_crank)

    g_drivem = build_gear("Gear_DriveMain", N_DRIVEM, M_CC, GEAR_T, 0.06,
                          (D_TRAIN, 0.0, Z_CRANK), mats["brass"],
                          spokes=True, phase=ph_drivem)
    drive_rot(g_drivem, ratio_drivem, ph_drivem)

    gear_pairs.append(["Gear_Crank", "Gear_DriveMain"])
    shafts.append(["Crank", "Gear_Crank"])
    shafts.append(["Gear_DriveMain", "Gear_Drive_Mercury", "Gear_Drive_Venus",
                   "Gear_Drive_Earth", "Gear_Drive_Mars", "Gear_Drive_Jupiter",
                   "Gear_Drive_Saturn"])

    # --- the six planet meshes
    for i, name in enumerate(ORDER):
        nd, nt, m, rt, rd = planet_gear_geom(name)
        z = slab_z(i)
        # tube gear (on the planet's tube / axle at the origin)
        bore = TUBE[name][1] + 0.004
        ph_tube = 0.0                        # tooth points +X toward the drive shaft
        ratio_tube = A_TRAIN * nd / nt       # planet angular rate / crank rate
        g_tube = build_gear("Gear_Tube_" + name, nt, m, GEAR_T, bore,
                            (0.0, 0.0, z), mats["brass_dark"], spokes=False,
                            phase=ph_tube)
        drive_rot(g_tube, ratio_tube, ph_tube)
        # drive gear (on the drive shaft at D_TRAIN)
        ph_drive = 0.0 + pi * (nd - 1) / nd
        g_drive = build_gear("Gear_Drive_" + name, nd, m, GEAR_T, 0.06,
                             (D_TRAIN, 0.0, z), mats["brass"], spokes=True,
                             phase=ph_drive)
        drive_rot(g_drive, ratio_drivem, ph_drive)

        gear_pairs.append(["Gear_Drive_" + name, "Gear_Tube_" + name])
        shafts.append(["Gear_Tube_" + name, "Tube_" + name, "Arm_" + name,
                       "Planet_" + name])
        rot[name] = (ratio_tube, ph_tube)

    SC["gear_pairs"] = json.dumps(gear_pairs)
    SC["shafts"] = json.dumps(shafts)
    return rot

# ----------------------------------------------------------------------------
# 8.  extra bmesh helpers
# ----------------------------------------------------------------------------
def bm_circle_pts(r, n):
    return [(r*cos(TAU*i/n), r*sin(TAU*i/n)) for i in range(n)]

def bm_sphere(bm, r, seg_u=28, seg_v=18, loc=(0, 0, 0)):
    mat = Matrix.Translation(Vector(loc))
    bmesh.ops.create_uvsphere(bm, u_segments=seg_u, v_segments=seg_v,
                              radius=r, matrix=mat)

def bm_torus(bm, R, r, seg_maj=64, seg_min=16, loc=(0, 0, 0)):
    # revolve a small circle around Z at radius R
    rings = []
    for i in range(seg_maj):
        a = TAU*i/seg_maj
        cx, cy = R*cos(a), R*sin(a)
        ring = []
        for j in range(seg_min):
            b = TAU*j/seg_min
            rr = R + r*cos(b)
            ring.append(bm.verts.new((rr*cos(a), rr*sin(a), r*sin(b))))
        rings.append(ring)
    for i in range(seg_maj):
        i2 = (i+1) % seg_maj
        for j in range(seg_min):
            j2 = (j+1) % seg_min
            bm.faces.new((rings[i][j], rings[i][j2], rings[i2][j2], rings[i2][j]))

def add_cyl(name, r, z0, z1, loc=(0, 0, 0), mat=None, segs=48, r_in=None):
    bm = bmesh.new()
    bm_cyl(bm, r, z0, z1, segs=segs, r_in=r_in)
    recalc(bm)
    ob = new_obj(name, mesh_from_bm(bm, name + "_m"))
    ob.location = loc
    if mat: ob.data.materials.append(mat)
    return ob

# ----------------------------------------------------------------------------
# 9.  body parts
# ----------------------------------------------------------------------------
Z_BASE_TOP = 0.40

def build_base(mats):
    # turned wooden base: body + molded bead + bevelled top edge
    bm = bmesh.new()
    R = 7.3
    bm_cyl(bm, R, 0.0, Z_BASE_TOP, segs=160)
    recalc(bm)
    base = new_obj("Base", mesh_from_bm(bm, "Base_m"))
    base.data.materials.append(mats["wood"])
    bv = base.modifiers.new("Bevel", 'BEVEL')
    bv.width = 0.06; bv.segments = 3; bv.limit_method = 'ANGLE'; bv.angle_limit = radians(40)
    # molding bead around the side
    bm = bmesh.new(); bm_torus(bm, R, 0.055, seg_maj=160, seg_min=12, loc=(0, 0, 0.17))
    recalc(bm)
    bead = new_obj("BaseBead", mesh_from_bm(bm, "Bead_m"))
    bead.data.materials.append(mats["wood"])
    # engraved dial rings + ticks on the top
    for i, rr in enumerate((1.25, 2.45, 3.65, 4.85, 6.35)):
        bm = bmesh.new()
        bm_ring(bm, bm_circle_pts(rr + 0.014, 192), rr - 0.014, Z_BASE_TOP - 0.004, Z_BASE_TOP + 0.006)
        recalc(bm)
        ob = new_obj("Dial_%d" % i, mesh_from_bm(bm, "Dial_m"))
        ob.data.materials.append(mats["brass_dark"])
    bm = bmesh.new()
    for k in range(36):
        a = TAU*k/36
        long = (k % 3 == 0)
        r0 = 6.12; r1 = 6.34 if long else 6.26
        bm_box(bm, (r0+r1)/2*cos(a), (r0+r1)/2*sin(a), Z_BASE_TOP + 0.002,
               (r1-r0), 0.022, 0.012, rot=a)
    recalc(bm)
    ticks = new_obj("DialTicks", mesh_from_bm(bm, "Ticks_m"))
    ticks.data.materials.append(mats["brass_dark"])
    # screws around the rim
    for k in range(8):
        a = TAU*k/8 + 0.2
        sx, sy = 6.95*cos(a), 6.95*sin(a)
        ob = add_cyl("Screw_%d" % k, 0.05, Z_BASE_TOP - 0.005, Z_BASE_TOP + 0.03, loc=(sx, sy, 0),
                     mat=mats["steel"], segs=6)
    return base

def build_column_sun(mats):
    col = add_cyl("Column", COL_R, Z_BASE_TOP, 3.30, loc=(0, 0, 0), mat=mats["steel"], segs=32)
    # decorative collars on the column (kept inside the innermost tube bore)
    for z in (0.62, 1.60, 2.70):
        bm = bmesh.new(); bm_cyl(bm, 0.082, z, z + 0.05, segs=32, r_in=0.068)
        recalc(bm)
        ob = new_obj("ColCollar_%.1f" % z, mesh_from_bm(bm, "cc_m"))
        ob.data.materials.append(mats["brass"])
    # the Sun
    bm = bmesh.new(); bm_sphere(bm, 0.52, 40, 26, loc=(0, 0, 3.30)); recalc(bm)
    sun = new_obj("Sun", mesh_from_bm(bm, "Sun_m"))
    sun.data.materials.append(mats["sun"])
    return sun

def build_planets(mats):
    pmat = {
        "Mercury": mat_rocky("MercuryMat", (0.32, 0.27, 0.24), (0.62, 0.56, 0.50), 9, 0.75),
        "Venus":   mat_rocky("VenusMat", (0.72, 0.55, 0.30), (0.93, 0.83, 0.60), 5, 0.5),
        "Earth":   mat_earth("EarthMat"),
        "Mars":    mat_rocky("MarsMat", (0.42, 0.16, 0.07), (0.78, 0.38, 0.16), 7, 0.8),
        "Jupiter": mat_banded("JupiterMat", [(0.0,(0.60,0.42,0.26)),(0.35,(0.40,0.26,0.15)),
                                              (0.55,(0.74,0.56,0.36)),(0.8,(0.46,0.30,0.18))], 2.2, 2.0),
        "Saturn":  mat_banded("SaturnMat", [(0.0,(0.66,0.52,0.30)),(0.5,(0.80,0.66,0.42)),
                                             (0.9,(0.56,0.42,0.24))], 1.4, 1.6),
    }
    for i, name in enumerate(ORDER):
        ri, ro = TUBE[name]
        z = slab_z(i)
        nd, nt, m, rt, rd = planet_gear_geom(name)
        ratio = A_TRAIN * nd / nt
        # --- concentric tube (axle), rises from the gearbox top up past its arm
        top = ARMZ[name] + 0.07
        tube = add_cyl("Tube_" + name, ro, TUBE_Z0, top, loc=(0, 0, 0),
                       mat=mats["brass_dark"], segs=40, r_in=ri)
        drive_rot(tube, ratio, 0.0)
        # --- arm: radial bar from tube to planet, parented to the tube
        bm = bmesh.new()
        r0 = ro - 0.02; r1 = ORBIT[name]
        L = r1 - r0
        bm_box(bm, (r0+r1)/2, 0, 0, L, 0.12, 0.07)          # main bar
        bm_cyl(bm, ro + 0.03, -0.05, 0.05, segs=24)          # collar at tube
        bm_sphere(bm, 0.055, 16, 10, loc=(r1, 0, 0))         # planet socket
        recalc(bm)
        arm = new_obj("Arm_" + name, mesh_from_bm(bm, "Arm_m"))
        arm.data.materials.append(mats["brass"])
        arm.parent = tube
        arm.location = (0, 0, ARMZ[name])
        # --- planet
        bm = bmesh.new(); bm_sphere(bm, PRAD[name], 32, 20, loc=(0, 0, 0)); recalc(bm)
        pl = new_obj("Planet_" + name, mesh_from_bm(bm, "Planet_m"))
        pl.data.materials.append(pmat[name])
        pl.parent = arm
        pl.location = (ORBIT[name], 0, 0)
        pl.rotation_mode = 'XYZ'
        # --- Saturn rings
        if name == "Saturn":
            bm = bmesh.new()
            bm_ring(bm, bm_circle_pts(0.68, 96), 0.44, -0.006, 0.006)
            recalc(bm)
            ring = new_obj("SaturnRings", mesh_from_bm(bm, "Ring_m"))
            ring.data.materials.append(mats["ring"])
            ring.parent = pl
            ring.rotation_euler = (radians(26), 0, 0)
        # --- Moon around Earth
        if name == "Earth":
            bm = bmesh.new(); bm_sphere(bm, 0.05, 20, 12, loc=(0, 0, 0)); recalc(bm)
            moon = new_obj("Moon", mesh_from_bm(bm, "Moon_m"))
            moon.data.materials.append(mats["moon"])
            moon.parent = pl
            moon.location = (0.34, 0, 0)
            drive_rot(moon, 12.37, 0.0)
    return

def build_shafts_crank(mats):
    # drive shaft
    ds = add_cyl("Shaft_Drive", 0.06, Z_BASE_TOP + 0.10, 1.52, loc=(D_TRAIN, 0, 0),
                 mat=mats["steel"], segs=24)
    drive_rot(ds, -(N_CRANK / N_DRIVEM), 0.0)
    # crank shaft
    cs = add_cyl("Shaft_Crank", 0.055, Z_BASE_TOP + 0.10, 1.02, loc=(CRANK_SHAFT[0], CRANK_SHAFT[1], 0),
                 mat=mats["steel"], segs=24)
    drive_rot(cs, 1.0, 0.0)
    # the hand crank: radial arm + vertical grip, on the crank shaft
    bm = bmesh.new()
    bm_box(bm, 0.24, 0, 0, 0.52, 0.07, 0.05)          # radial arm
    bm_cyl(bm, 0.085, -0.045, 0.045, segs=24)         # boss on shaft
    bm_cyl_at(bm, 0.045, 0.0, 0.30, 0.50, 0.0, segs=20)  # grip (vertical, arm end)
    bm_sphere(bm, 0.05, 14, 10, loc=(0.50, 0, 0.30))     # grip knob
    recalc(bm)
    crank = new_obj("Crank", mesh_from_bm(bm, "Crank_m"))
    crank.data.materials.append(mats["brass"])
    crank.parent = cs
    crank.location = (0, 0, 0.86)
    return

def build_frame(mats):
    # gearbox top plate: the concentric tubes rise from this collar
    bm = bmesh.new()
    bm_cyl(bm, 0.52, 1.50, 1.55, segs=48, r_in=0.075)
    recalc(bm)
    plate = new_obj("GearboxPlate", mesh_from_bm(bm, "gbp_m"))
    plate.data.materials.append(mats["brass"])
    # bearing collars on the base for the three shafts
    for nm, (x, y), ro_, ri_ in (
            ("Collar_Col", (0, 0), 0.16, 0.072),
            ("Collar_Drive", (D_TRAIN, 0), 0.14, 0.058),
            ("Collar_Crank", (CRANK_SHAFT[0], CRANK_SHAFT[1]), 0.13, 0.053)):
        bm = bmesh.new(); bm_cyl(bm, ro_, Z_BASE_TOP, Z_BASE_TOP + 0.10, segs=32, r_in=ri_)
        recalc(bm)
        ob = new_obj(nm, mesh_from_bm(bm, nm + "_m"))
        ob.location = (x, y, 0)
        ob.data.materials.append(mats["brass"])
    # three outer pillars + top ring (gantry frame)
    for k in range(3):
        a = TAU*k/3 + 0.5
        px, py = 6.4*cos(a), 6.4*sin(a)
        ob = add_cyl("Pillar_%d" % k, 0.085, Z_BASE_TOP, 3.0, loc=(px, py, 0),
                     mat=mats["brass"], segs=20)
        bm = bmesh.new(); bm_sphere(bm, 0.09, 16, 10, loc=(px, py, 3.0)); recalc(bm)
        cap = new_obj("PillarCap_%d" % k, mesh_from_bm(bm, "pc_m"))
        cap.data.materials.append(mats["brass"])
    bm = bmesh.new(); bm_torus(bm, 6.4, 0.05, seg_maj=96, seg_min=12, loc=(0, 0, 3.0))
    recalc(bm)
    ring = new_obj("FrameRing", mesh_from_bm(bm, "fr_m"))
    ring.data.materials.append(mats["brass"])

# ----------------------------------------------------------------------------
# 10.  lights / world / camera / render
# ----------------------------------------------------------------------------
def build_lights():
    lt = bpy.data.lights.new("SunLight", 'POINT')
    lt.energy = 5500; lt.color = (1.0, 0.70, 0.40); lt.shadow_soft_size = 0.5
    lo = bpy.data.objects.new("SunLight", lt); link(lo); lo.location = (0, 0, 3.3)

    lt = bpy.data.lights.new("Key", 'AREA')
    lt.energy = 3200; lt.color = (1.0, 0.88, 0.70); lt.size = 7.0
    lo = bpy.data.objects.new("Key", lt); link(lo)
    lo.location = (-6, -7, 7); lo.rotation_euler = (radians(48), 0, radians(-38))

    lt = bpy.data.lights.new("Rim", 'AREA')
    lt.energy = 1600; lt.color = (0.50, 0.64, 1.0); lt.size = 6.0
    lo = bpy.data.objects.new("Rim", lt); link(lo)
    lo.location = (7, 6, 5); lo.rotation_euler = (radians(-52), 0, radians(130))

    w = bpy.data.worlds.new("World")
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.030, 0.034, 0.048, 1)
    bg.inputs[1].default_value = 1.0
    SC.world = w

def build_camera():
    tgt = bpy.data.objects.new("CamTarget", None)
    link(tgt)
    cd = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cd)
    link(cam)
    SC.camera = cam
    con = cam.constraints.new('TRACK_TO')
    con.target = tgt; con.track_axis = 'TRACK_NEGATIVE_Z'; con.up_axis = 'UP_Y'
    cd.lens = 40; cd.sensor_width = 36
    cd.dof.use_dof = True
    cd.dof.focus_object = tgt
    cd.dof.aperture_fstop = 3.2
    keys = [
        (1,   (5.6, -3.6, 1.5),  (2.6, 0.0, 0.8)),
        (60,  (11.5, -11.5, 5.6),(0.9, 0.0, 1.3)),
        (200, (11.0, -11.0, 5.5),(0.0, 0.0, 1.6)),
        (340, (13.5, -14.5, 7.5),(0.0, 0.0, 1.7)),
        (480, (16.0, -18.0, 10.0),(0.0, 0.0, 1.7)),
    ]
    for f, cl, tl in keys:
        cam.location = cl
        cam.keyframe_insert("location", frame=f)
        tgt.location = tl
        tgt.keyframe_insert("location", frame=f)
    for act in (cam.animation_data.action, tgt.animation_data.action):
        _set_smooth(act)
    return cam, tgt

def _set_smooth(action):
    fcurves = []
    try:
        fcurves.extend(action.fcurves)
    except AttributeError:
        pass
    if not fcurves:
        for layer in action.layers:
            for strip in layer.strips:
                for cbag in strip.channelbags:
                    fcurves.extend(cbag.fcurves)
    for fc in fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = 'BEZIER'
            kp.handle_left_type = 'AUTO_CLAMPED'
            kp.handle_right_type = 'AUTO_CLAMPED'

def configure_render(still_samples=96):
    sc = SC
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x = 1920
    sc.render.resolution_y = 1080
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'AgX'
    try:
        sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    sc.eevee.taa_render_samples = still_samples
    sc.eevee.use_raytracing = True
    try:
        sc.eevee.ray_tracing_options.use_denoise = True
    except Exception:
        pass
    try:
        sc.eevee.use_shadows = True
    except Exception:
        pass
    # compositor glare (bloom) for the Sun — Blender 5.x socket-based glare node
    try:
        sc.use_nodes = True
        ng = bpy.data.node_groups.new("OrreryComp", 'CompositorNodeTree')
        try:
            ng.interface.new_socket(name="Image", in_out='OUTPUT',
                                    socket_type='NodeSocketColor')
        except Exception:
            pass
        sc.compositing_node_group = ng
        nt = ng
        rl = nt.nodes.new("CompositorNodeRLayers")
        glare = nt.nodes.new("CompositorNodeGlare")
        try:
            glare.inputs["Type"].default_value = 'FOG_GLOW'
        except Exception:
            pass
        try:
            glare.inputs["Quality"].default_value = 'MEDIUM'
        except Exception:
            pass
        glare.inputs["Threshold"].default_value = 1.0
        glare.inputs["Size"].default_value = 8.0
        try:
            glare.inputs["Strength"].default_value = 0.6
        except Exception:
            pass
        comp = nt.nodes.new("NodeGroupOutput")
        nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
        nt.links.new(glare.outputs["Image"], comp.inputs["Image"])
    except Exception as e:
        print("compositor skipped:", e)

# ----------------------------------------------------------------------------
# main
# ----------------------------------------------------------------------------
def main():
    global SC
    SC = wipe_scene()
    mats = {
        "brass":      mat_brass("Brass", (0.80, 0.60, 0.24), rough=0.20),
        "brass_dark": mat_brass("BrassDark", (0.60, 0.44, 0.17), rough=0.36, patina=1.0),
        "steel":      mat_steel("Steel"),
        "wood":       mat_wood("DarkWood"),
        "sun":        mat_sun("SunMat"),
        "ring":       mat_principled("RingMat", (0.55, 0.44, 0.28), 0.0, 0.45),
        "moon":       mat_rocky("MoonMat", (0.35, 0.34, 0.33), (0.7, 0.69, 0.66), 12, 0.8),
    }
    _rm = mats["ring"].node_tree.nodes["Principled BSDF"]
    _rm.inputs["Alpha"].default_value = 0.85
    try:
        mats["ring"].blend_method = 'BLEND'
    except Exception:
        pass
    build_train(mats)
    build_base(mats)
    build_column_sun(mats)
    build_planets(mats)
    build_shafts_crank(mats)
    build_frame(mats)
    build_lights()
    build_camera()
    configure_render(still_samples=96)
    # render the poster frame
    SC.frame_set(60)
    SC.render.filepath = STILL_OUT
    bpy.ops.render.render(write_still=True)
    # save with a film-friendly sample count
    SC.eevee.taa_render_samples = 48
    SC.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print("ORRERY: saved", BLEND_OUT, "and", STILL_OUT)

if __name__ == "__main__":
    main()
