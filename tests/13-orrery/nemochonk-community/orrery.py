"""A self-contained, working clockwork orrery for Blender 5.3.

Run with:
    Blender -b --factory-startup -P orrery.py

All dimensions are generated here.  The gear train is a compound chain: each
planet carrier has a gear on the central axis, and each adjacent pair is joined
by a two-gear countershaft.  Two meshes per connection preserve the direction
of the planet carriers.  The tooth numbers below were chosen as a single integer
solution, rather than by independently animating the planets.
"""

import bpy
import math
import json
import os
from mathutils import Vector

# ---------------------------------------------------------------------------
# Design constants (the unscaled dimensions are multiplied by SCALE)
# ---------------------------------------------------------------------------
SCALE = 0.65
M = 0.16 * SCALE                 # pitch diameter / tooth count for every gear
T = 0.16 * SCALE                 # gear face width
Z0 = 2.0 * SCALE
DZ = 2.0 * SCALE
ARM_OFF = 0.95 * SCALE
BRACKET_DROP = 0.22 * SCALE
FRAME_R = 34.0 * SCALE
BASE_R = 36.0 * SCALE

PLANET_NAMES = ["Mercury", "Venus", "Earth", "Mars", "Jupiter", "Saturn"]
PLANET_TEETH = [37, 67, 92, 111, 151, 165]
# K is the sum of the two tooth counts at either end of a countershaft.
K = [140, 228, 145, 162, 176]
A_TEETH = [K[i] - PLANET_TEETH[i] for i in range(5)]
B_TEETH = [K[i] - PLANET_TEETH[i + 1] for i in range(5)]
TARGET_PERIODS = [0.2408, 0.6152, 1.0, 1.8808, 11.862, 29.457]
ORBIT_R = [r * SCALE for r in [3.0, 4.5, 6.0, 7.5, 9.0, 10.0]]
PLANET_R = [r * SCALE for r in [0.30, 0.40, 0.42, 0.32, 0.65, 0.55]]

EARTH_OMEGA = 2.0 * math.pi / 240.0
# Positive Z rotation is anticlockwise when viewed from above.
planet_omega = [0.0] * 6
planet_omega[2] = EARTH_OMEGA
connection_ratio = [
    PLANET_TEETH[i] * B_TEETH[i] / (A_TEETH[i] * PLANET_TEETH[i + 1])
    for i in range(5)
]
for i in range(1, -1, -1):
    planet_omega[i] = planet_omega[i + 1] / connection_ratio[i]
for i in range(2, 5):
    planet_omega[i + 1] = connection_ratio[i] * planet_omega[i]
link_omega = [-PLANET_TEETH[i] * planet_omega[i] / A_TEETH[i] for i in range(5)]

# A small, fixed set of initial arm angles makes the poster composition deliberate.
POSTER_ANGLES = [0.20, 1.25, 2.30, 3.35, 4.40, 5.45]
arm_phase = []
for i in range(6):
    arm_phase.append(POSTER_ANGLES[i] - planet_omega[i] * 59.0)

# ---------------------------------------------------------------------------
# Scene and general mesh helpers
# ---------------------------------------------------------------------------
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
scene.name = "Clockwork Orrery"
collection = bpy.data.collections.new("Orrery")
scene.collection.children.link(collection)


def put_in_collection(obj):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    collection.objects.link(obj)
    return obj


def new_mesh_object(name, verts, faces, material=None):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.validate()
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    if material is not None:
        mesh.materials.append(material)
    return obj


def add_bevel(obj, width, segments=2):
    if width <= 0:
        return
    mod = obj.modifiers.new("Soft machined edges", 'BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = math.radians(28.0)
    try:
        mod.harden_normals = True
    except Exception:
        pass
    try:
        normal = obj.modifiers.new("Weighted corner normals", 'WEIGHTED_NORMAL')
        normal.keep_sharp = True
        normal.weight = 30
    except Exception:
        pass


def smooth_object(obj):
    for poly in obj.data.polygons:
        poly.use_smooth = True


def cylinder(name, radius, depth, location, material, vertices=48,
             bevel_width=0.0, rotation=None):
    verts = []
    for z in (-depth / 2.0, depth / 2.0):
        for i in range(vertices):
            a = 2.0 * math.pi * i / vertices
            verts.append((radius * math.cos(a), radius * math.sin(a), z))
    faces = []
    for i in range(vertices):
        j = (i + 1) % vertices
        faces.append((i, j, vertices + j, vertices + i))
    faces.append(tuple(reversed(range(vertices))))
    faces.append(tuple(range(vertices, 2 * vertices)))
    obj = new_mesh_object(name, verts, faces, material)
    obj.location = location
    if rotation is not None:
        obj.rotation_euler = rotation
    smooth_object(obj)
    add_bevel(obj, bevel_width)
    return obj


def annulus(name, inner, outer, depth, location, material, vertices=64,
            bevel_width=0.0):
    verts = []
    # bottom outer, bottom inner, top outer, top inner
    for z, r in [(-depth / 2.0, outer), (-depth / 2.0, inner),
                 (depth / 2.0, outer), (depth / 2.0, inner)]:
        for i in range(vertices):
            a = 2.0 * math.pi * i / vertices
            verts.append((r * math.cos(a), r * math.sin(a), z))
    faces = []
    for i in range(vertices):
        j = (i + 1) % vertices
        ob_i, ob_j = i, j
        ib_i, ib_j = vertices + i, vertices + j
        ot_i, ot_j = 2 * vertices + i, 2 * vertices + j
        it_i, it_j = 3 * vertices + i, 3 * vertices + j
        faces.append((ob_i, ob_j, ot_j, ot_i))
        faces.append((ib_j, ib_i, it_i, it_j))
        faces.append((ot_i, ot_j, it_j, it_i))
        faces.append((ob_j, ob_i, ib_i, ib_j))
    obj = new_mesh_object(name, verts, faces, material)
    obj.location = location
    smooth_object(obj)
    add_bevel(obj, bevel_width)
    return obj


def box(name, dimensions, location, material, rotation=None, bevel_width=0.0):
    x, y, z = [d / 2.0 for d in dimensions]
    verts = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z),
             (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
             (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    obj = new_mesh_object(name, verts, faces, material)
    obj.location = location
    if rotation is not None:
        obj.rotation_euler = rotation
    add_bevel(obj, bevel_width)
    return obj


def beam(name, p1, p2, width, height, material, bevel_width=0.0):
    p1, p2 = Vector(p1), Vector(p2)
    direction = p2 - p1
    length = direction.length
    obj = box(name, (width, height, length), (p1 + p2) / 2.0, material,
              bevel_width=bevel_width)
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = direction.to_track_quat('Z', 'Y')
    return obj


def torus(name, major, minor, location, material, major_segments=96,
          minor_segments=12, rotation=None):
    verts = []
    for i in range(major_segments):
        a = 2.0 * math.pi * i / major_segments
        for j in range(minor_segments):
            b = 2.0 * math.pi * j / minor_segments
            r = major + minor * math.cos(b)
            verts.append((r * math.cos(a), r * math.sin(a), minor * math.sin(b)))
    faces = []
    for i in range(major_segments):
        ni = (i + 1) % major_segments
        for j in range(minor_segments):
            nj = (j + 1) % minor_segments
            faces.append((i * minor_segments + j, ni * minor_segments + j,
                          ni * minor_segments + nj, i * minor_segments + nj))
    obj = new_mesh_object(name, verts, faces, material)
    obj.location = location
    if rotation is not None:
        obj.rotation_euler = rotation
    smooth_object(obj)
    return obj


def sphere(name, radius, location, material, segments=48, rings=24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings,
                                        radius=radius, location=location)
    obj = bpy.context.object
    obj.name = name
    put_in_collection(obj)
    obj.data.materials.append(material)
    smooth_object(obj)
    return obj


def text_object(name, body, size, location, material, rotation=(0, 0, 0)):
    curve = bpy.data.curves.new(name + "_Font", 'FONT')
    curve.body = body
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    curve.size = size
    curve.extrude = 0.004 * SCALE
    curve.bevel_depth = 0.002 * SCALE
    obj = bpy.data.objects.new(name, curve)
    collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = rotation
    curve.materials.append(material)
    return obj


class Builder:
    """Small mesh accumulator, used to keep each moving part one object."""
    def __init__(self):
        self.verts = []
        self.faces = []
        self.face_materials = []

    def add(self, verts, faces, material_index=0):
        offset = len(self.verts)
        self.verts.extend(verts)
        self.faces.extend(tuple(offset + i for i in f) for f in faces)
        self.face_materials.extend([material_index] * len(faces))

    def cylinder(self, radius, depth, z=0.0, vertices=40, material_index=0, x=0.0, y=0.0):
        verts = []
        for zz in (z - depth / 2.0, z + depth / 2.0):
            for i in range(vertices):
                a = 2.0 * math.pi * i / vertices
                verts.append((x + radius * math.cos(a), y + radius * math.sin(a), zz))
        faces = []
        for i in range(vertices):
            j = (i + 1) % vertices
            faces.append((i, j, vertices + j, vertices + i))
        faces.append(tuple(reversed(range(vertices))))
        faces.append(tuple(range(vertices, 2 * vertices)))
        self.add(verts, faces, material_index)

    def annulus(self, inner, outer, depth, z=0.0, vertices=48, material_index=0):
        verts = []
        for zz, r in [(z - depth / 2.0, outer), (z - depth / 2.0, inner),
                      (z + depth / 2.0, outer), (z + depth / 2.0, inner)]:
            for i in range(vertices):
                a = 2.0 * math.pi * i / vertices
                verts.append((r * math.cos(a), r * math.sin(a), zz))
        faces = []
        for i in range(vertices):
            j = (i + 1) % vertices
            ob_i, ob_j = i, j
            ib_i, ib_j = vertices + i, vertices + j
            ot_i, ot_j = 2 * vertices + i, 2 * vertices + j
            it_i, it_j = 3 * vertices + i, 3 * vertices + j
            faces.extend([(ob_i, ob_j, ot_j, ot_i), (ib_j, ib_i, it_i, it_j),
                          (ot_i, ot_j, it_j, it_i), (ob_j, ob_i, ib_i, ib_j)])
        self.add(verts, faces, material_index)

    def box(self, center, dimensions, angle=0.0, material_index=0):
        x, y, z = [d / 2.0 for d in dimensions]
        local = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z),
                 (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
        ca, sa = math.cos(angle), math.sin(angle)
        verts = [(center[0] + ca * p[0] - sa * p[1],
                  center[1] + sa * p[0] + ca * p[1], center[2] + p[2])
                 for p in local]
        faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
                 (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        self.add(verts, faces, material_index)

    def build(self, name, location, materials, bevel_width=0.0):
        obj = new_mesh_object(name, self.verts, self.faces)
        for mat in materials:
            obj.data.materials.append(mat)
        for poly, mi in zip(obj.data.polygons, self.face_materials):
            poly.material_index = mi
        obj.location = location
        add_bevel(obj, bevel_width)
        return obj


# ---------------------------------------------------------------------------
# Materials
# ---------------------------------------------------------------------------
def simple_material(name, color, metallic=0.0, roughness=0.4):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    return mat


def aged_brass(name, dark=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new('ShaderNodeOutputMaterial')
    bsdf = nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Metallic'].default_value = 0.88
    bsdf.inputs['Roughness'].default_value = 0.25
    tex = nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value = 7.0 if not dark else 11.0
    tex.inputs['Detail'].default_value = 3.0
    tex.inputs['Roughness'].default_value = 0.72
    coord = nodes.new('ShaderNodeTexCoord')
    links.new(coord.outputs['Generated'], tex.inputs['Vector'])
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.18
    ramp.color_ramp.elements[0].color = (0.07, 0.025, 0.008, 1) if dark else (0.16, 0.065, 0.018, 1)
    ramp.color_ramp.elements[1].position = 0.82
    ramp.color_ramp.elements[1].color = (0.38, 0.19, 0.055, 1) if dark else (0.82, 0.55, 0.22, 1)
    links.new(tex.outputs['Fac'], ramp.inputs['Fac'])
    links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    rough = nodes.new('ShaderNodeMapRange')
    rough.inputs['From Min'].default_value = 0.0
    rough.inputs['From Max'].default_value = 1.0
    rough.inputs['To Min'].default_value = 0.20
    rough.inputs['To Max'].default_value = 0.34
    links.new(tex.outputs['Fac'], rough.inputs['Value'])
    links.new(rough.outputs['Result'], bsdf.inputs['Roughness'])
    links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


def wood_material():
    mat = bpy.data.materials.new("Dark walnut with turned grain")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new('ShaderNodeOutputMaterial')
    bsdf = nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.62
    bsdf.inputs['Coat Weight'].default_value = 0.03
    coord = nodes.new('ShaderNodeTexCoord')
    grain = nodes.new('ShaderNodeTexNoise')
    grain.inputs['Scale'].default_value = 5.0
    grain.inputs['Detail'].default_value = 3.0
    grain.inputs['Roughness'].default_value = 0.70
    links.new(coord.outputs['Generated'], grain.inputs['Vector'])
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.003, 0.001, 0.0005, 1)
    ramp.color_ramp.elements[1].color = (0.025, 0.008, 0.003, 1)
    links.new(grain.outputs['Fac'], ramp.inputs['Fac'])
    links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


def planet_material(name, colors, bands=False, earth=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new('ShaderNodeOutputMaterial')
    bsdf = nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.68
    try:
        bsdf.inputs['Specular IOR Level'].default_value = 0.03
    except Exception:
        pass
    coord = nodes.new('ShaderNodeTexCoord')
    if bands:
        tex = nodes.new('ShaderNodeTexWave')
        tex.wave_type = 'BANDS'
        tex.bands_direction = 'Z'
        tex.inputs['Scale'].default_value = 5.0
        tex.inputs['Distortion'].default_value = 2.2
        tex.inputs['Detail'].default_value = 3.0
        links.new(coord.outputs['Generated'], tex.inputs['Vector'])
        fac = tex.outputs['Color']
    else:
        tex = nodes.new('ShaderNodeTexNoise')
        tex.inputs['Scale'].default_value = 5.0 if not earth else 3.8
        tex.inputs['Detail'].default_value = 4.0
        tex.inputs['Roughness'].default_value = 0.7
        links.new(coord.outputs['Generated'], tex.inputs['Vector'])
        fac = tex.outputs['Fac']
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements.remove(ramp.color_ramp.elements[1])
    for i, color in enumerate(colors):
        if i == 0:
            el = ramp.color_ramp.elements[0]
            el.position = 0.12
        else:
            el = ramp.color_ramp.elements.new(0.12 + 0.76 * i / (len(colors) - 1))
        el.color = (*color, 1)
    links.new(fac, ramp.inputs['Fac'])
    links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    try:
        links.new(ramp.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = 0.10
    except Exception:
        pass
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.16
    bump.inputs['Distance'].default_value = 0.055 * SCALE
    links.new(fac, bump.inputs['Height'])
    links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


brass = aged_brass("Polished aged brass")
brass_dark = aged_brass("Oxidised brass in the engraving", dark=True)
steel = simple_material("Brushed steel shafts", (0.24, 0.29, 0.34), 1.0, 0.20)
wood = wood_material()
floor_mat = simple_material("Charcoal studio floor", (0.004, 0.006, 0.010), 0.0, 0.62)
ring_mat = simple_material("Saturn ring ice and dust", (0.45, 0.32, 0.16), 0.25, 0.48)
ring_dark = simple_material("Saturn ring divisions", (0.12, 0.08, 0.04), 0.15, 0.52)
moon_mat = planet_material("Moon grey regolith", [(0.04, 0.05, 0.06), (0.18, 0.19, 0.20), (0.38, 0.37, 0.34)])
planet_mats = [
    planet_material("Mercury cratered stone", [(0.06, 0.05, 0.04), (0.18, 0.16, 0.14), (0.38, 0.34, 0.28)]),
    planet_material("Venus cloudy gold", [(0.12, 0.05, 0.012), (0.38, 0.18, 0.035), (0.65, 0.40, 0.12)]),
    planet_material("Earth oceans and land", [(0.005, 0.025, 0.12), (0.01, 0.12, 0.28), (0.04, 0.28, 0.08), (0.35, 0.48, 0.38)], earth=True),
    planet_material("Mars rust and basalt", [(0.08, 0.02, 0.01), (0.30, 0.07, 0.02), (0.55, 0.18, 0.06)]),
    planet_material("Jupiter cream and umber bands", [(0.06, 0.025, 0.01), (0.20, 0.08, 0.025), (0.48, 0.25, 0.08), (0.70, 0.48, 0.20)], bands=True),
    planet_material("Saturn gold bands", [(0.08, 0.04, 0.01), (0.28, 0.14, 0.035), (0.55, 0.32, 0.10)], bands=True),
]

sun_mat = bpy.data.materials.new("Luminous solar plasma")
sun_mat.use_nodes = True
sn, sl = sun_mat.node_tree.nodes, sun_mat.node_tree.links
sn.clear()
so = sn.new('ShaderNodeOutputMaterial')
em = sn.new('ShaderNodeEmission')
em.inputs['Color'].default_value = (1.0, 0.12, 0.005, 1)
em.inputs['Strength'].default_value = 14.0
sl.new(em.outputs['Emission'], so.inputs['Surface'])

# ---------------------------------------------------------------------------
# Involute spur gear meshes.  Each tooth is a real involute flank, not a texture.
# ---------------------------------------------------------------------------
def gear_profile(n, module):
    rp = module * n / 2.0
    rb = rp * math.cos(math.radians(20.0))
    ra = rp + 0.80 * module
    rf = rp - 1.00 * module
    ri = rf - 0.45 * module
    pitch = 2.0 * math.pi / n
    # A little backlash is visible as a narrow, dark gap between meshing teeth.
    half_pitch = 0.92 * math.pi / (2.0 * n)
    alpha = math.radians(20.0)
    inv_pitch = math.tan(alpha) - alpha

    def half_angle(r):
        if r <= rb:
            return half_pitch + inv_pitch
        ar = math.acos(max(-1.0, min(1.0, rb / r)))
        return half_pitch + inv_pitch - (math.tan(ar) - ar)

    start = max(rf, rb)
    profile = []
    samples = 5
    for tooth_index in range(n):
        center = 2.0 * math.pi * tooth_index / n
        tooth = [(center - pitch / 2.0, rf)]
        if rf < rb:
            tooth.append((center - half_angle(rb), rf))
        for j in range(samples):
            r = start + (ra - start) * j / (samples - 1)
            tooth.append((center - half_angle(r), r))
        tooth.append((center + half_angle(ra), ra))
        for j in range(samples - 2, -1, -1):
            r = start + (ra - start) * j / (samples - 1)
            tooth.append((center + half_angle(r), r))
        if rf < rb:
            tooth.append((center + half_angle(rb), rf))
        profile.extend(tooth)
    return profile, ri, rp, ra, rf


def make_gear(name, n, module, location, phase, omega, bore, material):
    profile, ri, rp, ra, rf = gear_profile(n, module)
    count = len(profile)
    verts = []
    # Four rings: outer bottom/top and inner bottom/top.
    for z, inner in [(-T / 2.0, False), (T / 2.0, False),
                     (-T / 2.0, True), (T / 2.0, True)]:
        for angle, radius in profile:
            r = ri if inner else radius
            verts.append((r * math.cos(angle), r * math.sin(angle), z))
    faces = []
    for i in range(count):
        j = (i + 1) % count
        ob_i, ob_j = i, j
        ot_i, ot_j = count + i, count + j
        ib_i, ib_j = 2 * count + i, 2 * count + j
        it_i, it_j = 3 * count + i, 3 * count + j
        faces.extend([(ob_i, ob_j, ot_j, ot_i), (ib_j, ib_i, it_i, it_j),
                      (ot_i, ot_j, it_j, it_i), (ob_j, ob_i, ib_i, ib_j)])
    b = Builder()
    b.add(verts, faces)
    # Spokes and a bored hub are part of the same Gear_ mesh.
    hub_outer = max(bore * 1.8, ri * 0.18)
    hub_outer = min(hub_outer, ri * 0.55)
    b.annulus(bore, hub_outer, T * 1.45, vertices=40)
    spoke_count = 8 if n >= 60 else (6 if n >= 24 else 5)
    spoke_width = max(0.065 * SCALE, rp * 0.045)
    for k in range(spoke_count):
        a = 2.0 * math.pi * k / spoke_count + math.pi / spoke_count
        r0 = hub_outer * 0.78
        r1 = ri + 0.035 * module
        length = max(0.01, r1 - r0)
        center = ((r0 + r1) * 0.5 * math.cos(a),
                  (r0 + r1) * 0.5 * math.sin(a), 0.0)
        b.box(center, (length, spoke_width, T * 0.88), angle=a)
    obj = b.build(name, location, [material], bevel_width=0.014 * SCALE)
    obj.rotation_mode = 'XYZ'
    obj["teeth"] = int(n)
    obj["module"] = float(module)
    obj["pitch_diameter"] = float(module * n)
    obj["pitch_radius"] = float(rp)
    obj["root_radius"] = float(rf)
    obj["tip_radius"] = float(ra)
    obj["gear_bore"] = float(bore)
    add_driver(obj, 'rotation_euler', 2, phase, omega)
    return obj


def add_driver(obj, data_path, index, phase, omega):
    fcurve = obj.driver_add(data_path, index)
    driver = fcurve.driver
    driver.type = 'SCRIPTED'
    driver.expression = f"{phase:.14f} + ({omega:.14f}) * (frame - 1)"
    return fcurve


def add_expression_driver(obj, data_path, index, expression):
    fcurve = obj.driver_add(data_path, index)
    fcurve.driver.type = 'SCRIPTED'
    fcurve.driver.expression = expression
    return fcurve


# ---------------------------------------------------------------------------
# Kinematics and initial tooth phase
# ---------------------------------------------------------------------------
def normalize_angle(a):
    return (a + math.pi) % (2.0 * math.pi) - math.pi


planet_phase = [0.0] * 6
link_a_phase = [0.0] * 5
link_b_phase = [0.0] * 5
link_sign = [1 if i % 2 == 0 else -1 for i in range(5)]
link_distance = [M * K[i] / 2.0 for i in range(5)]
link_center = [(link_sign[i] * link_distance[i], 0.0) for i in range(5)]


def mating_phase(source_phase, source_teeth, target_teeth, source_center, target_center):
    # At the pitch point the source tooth enters the target gap.  With the
    # opposite angular velocities this phase relation is maintained forever.
    phi = math.atan2(target_center[1] - source_center[1],
                     target_center[0] - source_center[0])
    value = phi + math.pi + (math.pi - source_teeth * (source_phase - phi)) / target_teeth
    return normalize_angle(value)


for i in range(5):
    link_a_phase[i] = mating_phase(planet_phase[i], PLANET_TEETH[i], A_TEETH[i],
                                   (0.0, 0.0), link_center[i])
    link_b_phase[i] = mating_phase(planet_phase[i + 1], PLANET_TEETH[i + 1], B_TEETH[i],
                                   (0.0, 0.0), link_center[i])

# ---------------------------------------------------------------------------
# Base, turned edge, engraved dial and floor
# ---------------------------------------------------------------------------
floor = box("Studio floor", (500 * SCALE, 500 * SCALE, 0.08 * SCALE),
            (0, 0, -0.86 * SCALE), floor_mat)
base = cylinder("Dark wood turned base", BASE_R, 0.80 * SCALE,
                (0, 0, -0.40 * SCALE), wood, vertices=128, bevel_width=0.10 * SCALE)
cylinder("Inset walnut dial bed", BASE_R - 0.42 * SCALE, 0.08 * SCALE,
         (0, 0, 0.025 * SCALE), wood, vertices=128, bevel_width=0.025 * SCALE)
for radius, z, minor in [(BASE_R - 0.12 * SCALE, -0.06 * SCALE, 0.085 * SCALE),
                         (BASE_R - 0.12 * SCALE, -0.70 * SCALE, 0.065 * SCALE),
                         (BASE_R - 0.65 * SCALE, 0.075 * SCALE, 0.025 * SCALE)]:
    torus("Turned brass edge", radius, minor, (0, 0, z), brass_dark,
          major_segments=128, minor_segments=12)
for radius in [5.0, 9.0, 13.0, 17.0, 21.0]:
    torus("Engraved concentric dial ring", radius * SCALE, 0.018 * SCALE,
          (0, 0, 0.075 * SCALE), brass_dark, major_segments=128, minor_segments=8)
# Dial ticks and numerals are real geometry on the wooden bed.
for i in range(72):
    a = 2.0 * math.pi * i / 72.0
    length = 0.42 * SCALE if i % 6 == 0 else 0.22 * SCALE
    r = 21.7 * SCALE
    obj = box("Dial tick %02d" % i, (length, 0.035 * SCALE, 0.018 * SCALE),
              (r * math.cos(a), r * math.sin(a), 0.09 * SCALE), brass_dark,
              rotation=(0, 0, a), bevel_width=0.004 * SCALE)
for i, label in enumerate(["0", "30", "60", "90", "120", "150", "180", "210", "240", "270", "300", "330"]):
    a = 2.0 * math.pi * i / 12.0
    text_object("Dial numeral " + label, label, 0.43 * SCALE,
                (19.5 * SCALE * math.cos(a), 19.5 * SCALE * math.sin(a), 0.10 * SCALE),
                brass, rotation=(0, 0, a + math.pi / 2))
text_object("Base maker plaque", "SIDEREAL ORRERY  1780", 0.48 * SCALE,
            (0, -BASE_R - 0.015 * SCALE, -0.27 * SCALE), brass,
            rotation=(math.pi / 2, 0, 0))

# ---------------------------------------------------------------------------
# Four-pillar frame and fixed bearings.  Brackets occupy the clear gaps between
# gear planes and planet arms; the pillars stand outside every gear envelope.
# ---------------------------------------------------------------------------
pillar_top = (Z0 + 5 * DZ + 1.10 * SCALE)
pillar_positions = [(FRAME_R, 0), (-FRAME_R, 0), (0, FRAME_R), (0, -FRAME_R)]
for idx, (x, y) in enumerate(pillar_positions):
    cylinder("Frame pillar %d" % idx, 0.20 * SCALE, pillar_top,
             (x, y, pillar_top / 2.0), brass, vertices=32, bevel_width=0.025 * SCALE)
    cylinder("Steel pillar core %d" % idx, 0.105 * SCALE, pillar_top,
             (x, y, pillar_top / 2.0), steel, vertices=24)
    cylinder("Pillar foot %d" % idx, 0.36 * SCALE, 0.16 * SCALE,
             (x, y, 0.08 * SCALE), brass_dark, vertices=32, bevel_width=0.025 * SCALE)
    cylinder("Pillar capital %d" % idx, 0.32 * SCALE, 0.16 * SCALE,
             (x, y, pillar_top - 0.08 * SCALE), brass, vertices=32, bevel_width=0.025 * SCALE)
    sphere("Pillar finial %d" % idx, 0.19 * SCALE,
           (x, y, pillar_top + 0.10 * SCALE), brass, segments=24, rings=12)

z_gear = [Z0 + i * DZ for i in range(6)]
z_arm = [z + ARM_OFF for z in z_gear]
# Central bearings and their radial brackets.
for i in range(6):
    z = z_gear[i] - BRACKET_DROP
    side = 1 if i % 2 == 0 else -1
    beam("Central bearing bracket %d" % i, (0, side * FRAME_R, z), (0, 0, z),
         0.12 * SCALE, 0.08 * SCALE, brass, bevel_width=0.012 * SCALE)
    annulus("Central fixed bearing %d" % i, 0.22 * SCALE, 0.42 * SCALE,
            0.14 * SCALE, (0, 0, z), brass_dark, vertices=48, bevel_width=0.012 * SCALE)
    cylinder("Central bearing screw %d" % i, 0.055 * SCALE, 0.18 * SCALE,
             (0.31 * SCALE, 0, z), steel, vertices=16)
# Countershaft bearings and brackets, on the x-axis frame pillars.
for i in range(5):
    z = z_gear[i] - BRACKET_DROP
    side = link_sign[i]
    x = side * link_distance[i]
    beam("Countershaft bracket %d" % i, (side * FRAME_R, 0, z), (x, 0, z),
         0.12 * SCALE, 0.08 * SCALE, brass, bevel_width=0.012 * SCALE)
    annulus("Countershaft fixed bearing %d" % i, 0.12 * SCALE, 0.34 * SCALE,
            0.14 * SCALE, (x, 0, z), brass_dark, vertices=40, bevel_width=0.010 * SCALE)
    cylinder("Countershaft bearing screw %d" % i, 0.045 * SCALE, 0.17 * SCALE,
             (x + side * 0.25 * SCALE, 0, z), steel, vertices=16)

# ---------------------------------------------------------------------------
# Six planet carriers, their arms and sleeves, and the sixteen gears.
# ---------------------------------------------------------------------------
gear_objects = {}
for i, name in enumerate(PLANET_NAMES):
    # One mesh contains the steel pin, hollow brass sleeve, collar and arm.
    b = Builder()
    raised_arm = 1.20 * SCALE if name == "Saturn" else 0.0
    b.cylinder(0.10 * SCALE, (ARM_OFF + BRACKET_DROP + raised_arm),
               z=(-ARM_OFF - BRACKET_DROP + raised_arm) / 2.0,
               vertices=32, material_index=1)
    b.annulus(0.11 * SCALE, 0.20 * SCALE, ARM_OFF + raised_arm,
              z=(-ARM_OFF + raised_arm) / 2.0,
              vertices=48, material_index=0)
    b.annulus(0.11 * SCALE, 0.28 * SCALE, 0.12 * SCALE,
              z=raised_arm + 0.14 * SCALE,
              vertices=48, material_index=0)
    arm_end = ORBIT_R[i] if name == "Saturn" else ORBIT_R[i] - PLANET_R[i] * 0.85
    b.box((arm_end / 2.0, 0, raised_arm),
          (arm_end, 0.12 * SCALE, 0.10 * SCALE), material_index=0)
    if name == "Saturn":
        # The pin passes through the open ring hole, never through the ring annulus.
        pin_bottom = PLANET_R[i] - 0.05 * SCALE
        b.cylinder(0.08 * SCALE, raised_arm - pin_bottom,
                   z=(raised_arm + pin_bottom) / 2.0, vertices=24,
                   material_index=1, x=ORBIT_R[i])
    shaft = b.build("Shaft_" + name, (0, 0, z_arm[i]), [brass, steel],
                    bevel_width=0.010 * SCALE)
    shaft.rotation_mode = 'XYZ'
    add_driver(shaft, 'rotation_euler', 2, arm_phase[i], planet_omega[i])
    shaft["shaft_role"] = "planet carrier and arm"

    planet = sphere("Planet_" + name, PLANET_R[i], (ORBIT_R[i], 0, z_arm[i]),
                    planet_mats[i], segments=48, rings=24)
    theta = f"({arm_phase[i]:.14f}) + ({planet_omega[i]:.14f}) * (frame - 1)"
    add_expression_driver(planet, 'location', 0, f"{ORBIT_R[i]:.14f} * cos({theta})")
    add_expression_driver(planet, 'location', 1, f"{ORBIT_R[i]:.14f} * sin({theta})")
    add_expression_driver(planet, 'location', 2, f"{z_arm[i]:.14f}")
    add_driver(planet, 'rotation_euler', 2, arm_phase[i], planet_omega[i])
    planet["orbit_radius"] = ORBIT_R[i]
    planet["target_period_years"] = TARGET_PERIODS[i]
    planet["actual_period_years"] = planet_omega[2] / planet_omega[i]
    gear_objects["Gear_" + name] = make_gear(
        "Gear_" + name, PLANET_TEETH[i], M, (0, 0, z_gear[i]),
        planet_phase[i], planet_omega[i], 0.24 * SCALE, brass)
    gear_objects["Gear_" + name]["shaft"] = "Shaft_" + name

    if name == "Saturn":
        # Three separate annuli leave real dark divisions between the rings.
        for j, (inner, outer, mat) in enumerate([
                (1.05, 1.15, ring_dark), (1.17, 1.27, ring_mat),
                (1.29, 1.38, ring_mat)]):
            ring = annulus("Saturn_Ring_%d" % j, inner * PLANET_R[i], outer * PLANET_R[i],
                           0.025 * SCALE, (0, 0, 0), mat, vertices=96,
                           bevel_width=0.004 * SCALE)
            ring.parent = planet
            ring.location = (0, 0, 0)
            ring.rotation_euler = (math.radians(18), math.radians(-12), 0)
        ring_support = torus("Saturn ring support", 1.025 * PLANET_R[i],
                             0.025 * PLANET_R[i], (0, 0, 0), ring_mat,
                             major_segments=96, minor_segments=8,
                             rotation=(math.radians(18), math.radians(-12), 0))
        ring_support.parent = planet
        ring_support.location = (0, 0, 0)

for i in range(5):
    side = link_sign[i]
    x, y = link_center[i]
    # The countershaft is a single steel tube with a key between its two gears.
    b = Builder()
    lower = z_gear[i] - BRACKET_DROP
    upper = z_gear[i + 1]
    b.cylinder(0.10 * SCALE, upper - lower, z=(lower + upper) / 2.0,
               vertices=32, material_index=0)
    key_length = max(0.05 * SCALE, upper - lower - 0.40 * SCALE)
    b.box((0.115 * SCALE, 0, (lower + upper) / 2.0),
          (0.045 * SCALE, 0.065 * SCALE, key_length), material_index=1)
    shaft = b.build("Shaft_Link_%d" % i, (x, y, 0), [steel, brass],
                    bevel_width=0.008 * SCALE)
    shaft.rotation_mode = 'XYZ'
    add_driver(shaft, 'rotation_euler', 2, 0.0, link_omega[i])
    shaft["shaft_role"] = "compound countershaft"
    gear_objects["Gear_Link_%d_A" % i] = make_gear(
        "Gear_Link_%d_A" % i, A_TEETH[i], M, (x, y, z_gear[i]),
        link_a_phase[i], link_omega[i], 0.12 * SCALE, brass)
    gear_objects["Gear_Link_%d_B" % i] = make_gear(
        "Gear_Link_%d_B" % i, B_TEETH[i], M, (x, y, z_gear[i + 1]),
        link_b_phase[i], link_omega[i], 0.12 * SCALE, brass)
    gear_objects["Gear_Link_%d_A" % i]["shaft"] = "Shaft_Link_%d" % i
    gear_objects["Gear_Link_%d_B" % i]["shaft"] = "Shaft_Link_%d" % i

# ---------------------------------------------------------------------------
# The hand crank is on the Earth carrier, clocked at right angles to its arm.
# ---------------------------------------------------------------------------
b = Builder()
b.cylinder(0.22 * SCALE, 0.16 * SCALE, vertices=40, material_index=0)
b.box((0.55 * SCALE, 0, 0), (1.10 * SCALE, 0.12 * SCALE, 0.08 * SCALE), material_index=0)
# The steel handle meets the underside of the arm; the wooden grip meets its end.
b.cylinder(0.065 * SCALE, 0.32 * SCALE, z=-0.20 * SCALE, vertices=24,
           material_index=1, x=1.10 * SCALE)
b.cylinder(0.11 * SCALE, 0.14 * SCALE, z=-0.43 * SCALE, vertices=32,
           material_index=2, x=1.10 * SCALE)
crank = b.build("Crank", (0, 0, z_arm[2] + 0.12 * SCALE), [brass, steel, wood],
                bevel_width=0.010 * SCALE)
crank.rotation_mode = 'XYZ'
add_driver(crank, 'rotation_euler', 2, arm_phase[2] + math.pi / 2.0, EARTH_OMEGA)
crank["shaft_role"] = "hand crank on Earth shaft"

# ---------------------------------------------------------------------------
# Moon: a carrier following Earth, with a relative rate of exactly 13.37.
# ---------------------------------------------------------------------------
moon_carrier = bpy.data.objects.new("Moon_Carrier", None)
collection.objects.link(moon_carrier)
earth_theta = f"({arm_phase[2]:.14f}) + ({EARTH_OMEGA:.14f}) * (frame - 1)"
add_expression_driver(moon_carrier, 'location', 0, f"{ORBIT_R[2]:.14f} * cos({earth_theta})")
add_expression_driver(moon_carrier, 'location', 1, f"{ORBIT_R[2]:.14f} * sin({earth_theta})")
add_expression_driver(moon_carrier, 'location', 2, f"{z_arm[2]:.14f}")
moon_phase = 0.70
moon_relative_phase = moon_phase
moon_relative_omega = 13.37 * EARTH_OMEGA
add_driver(moon_carrier, 'rotation_euler', 2, moon_relative_phase, moon_relative_omega)
moon_orbit = 0.65 * SCALE
moon_height = 0.62 * SCALE
moon_radius = 0.10 * SCALE
moon_arm = beam("Moon_Arm", (0, 0, 0.20 * SCALE), (moon_orbit, 0, moon_height),
                0.035 * SCALE, 0.035 * SCALE, brass, bevel_width=0.006 * SCALE)
moon_arm.parent = moon_carrier
moon = sphere("Moon", moon_radius, (moon_orbit, 0, moon_height), moon_mat,
              segments=32, rings=16)
moon.parent = moon_carrier
moon.location = (moon_orbit, 0, moon_height)
moon["relative_orbits_per_earth_year"] = 13.37

# ---------------------------------------------------------------------------
# Sun and its pedestal
# ---------------------------------------------------------------------------
sun_z = 0.90 * SCALE
cylinder("Sun pedestal", 0.30 * SCALE, 0.25 * SCALE,
         (0, 0, 0.125 * SCALE), brass_dark, vertices=48, bevel_width=0.025 * SCALE)
torus("Sun pedestal collar", 0.34 * SCALE, 0.035 * SCALE,
      (0, 0, 0.25 * SCALE), brass, major_segments=64, minor_segments=10)
sun = sphere("Sun", 0.80 * SCALE, (0, 0, sun_z), sun_mat, segments=64, rings=32)
sun["role"] = "glowing central Sun and light source"
torus("Solar equatorial corona", 0.82 * SCALE, 0.025 * SCALE,
      (0, 0, sun_z), sun_mat, major_segments=96, minor_segments=8)
light_data = bpy.data.lights.new("Sun light", 'POINT')
light_data.energy = 2500.0
light_data.color = (1.0, 0.22, 0.04)
light_data.shadow_soft_size = 0.35 * SCALE
sun_light = bpy.data.objects.new("Sun_Light", light_data)
collection.objects.link(sun_light)
sun_light.location = (0, 0, sun_z + 0.05 * SCALE)

# ---------------------------------------------------------------------------
# Scene metadata: the two JSON properties are intentionally plain text lists.
# ---------------------------------------------------------------------------
gear_pairs = []
for i in range(5):
    gear_pairs.append(["Gear_" + PLANET_NAMES[i], "Gear_Link_%d_A" % i])
    gear_pairs.append(["Gear_" + PLANET_NAMES[i + 1], "Gear_Link_%d_B" % i])
shafts = []
for i, name in enumerate(PLANET_NAMES):
    entry = ["Shaft_" + name, "Gear_" + name, "Planet_" + name]
    if name == "Earth":
        entry.append("Crank")
    shafts.append(entry)
for i in range(5):
    shafts.append(["Shaft_Link_%d" % i, "Gear_Link_%d_A" % i, "Gear_Link_%d_B" % i])
scene["gear_pairs"] = json.dumps(gear_pairs)
scene["shafts"] = json.dumps(shafts)
scene["earth_period_frames"] = 240
scene["design"] = "Six carrier gears, five compound countershafts, one hand crank; involute spur gears with backlash."
scene["actual_periods_years"] = json.dumps([planet_omega[2] / w for w in planet_omega])

# ---------------------------------------------------------------------------
# Lighting, camera move and render settings
# ---------------------------------------------------------------------------
world = bpy.data.worlds.new("Midnight museum world") if not bpy.data.worlds else bpy.data.worlds[0]
scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.055, 0.075, 0.12, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.45


def area_light(name, location, target, energy, color, size):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy = energy
    data.color = color
    data.shape = 'DISK'
    data.size = size
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()
    return obj


area_light("Warm key softbox", (18 * SCALE, -24 * SCALE, 38 * SCALE),
           (0, 0, 5 * SCALE), 3500, (1.0, 0.88, 0.72), 20 * SCALE)
area_light("Cool fill softbox", (-24 * SCALE, -8 * SCALE, 28 * SCALE),
           (0, 0, 4 * SCALE), 3000, (0.55, 0.72, 1.0), 18 * SCALE)
area_light("Brass rim softbox", (4 * SCALE, 26 * SCALE, 32 * SCALE),
           (0, 0, 6 * SCALE), 3500, (1.0, 0.70, 0.45), 18 * SCALE)
area_light("Neutral overhead softbox", (0, 0, 42 * SCALE),
           (0, 0, 5 * SCALE), 3000, (1.0, 0.90, 0.75), 24 * SCALE)
area_light("Low solar bounce", (0, -4 * SCALE, 3 * SCALE),
           (0, 0, 7 * SCALE), 1000, (1.0, 0.25, 0.055), 8 * SCALE)

camera_target = bpy.data.objects.new("Camera focus", None)
collection.objects.link(camera_target)
camera_data = bpy.data.cameras.new("Orrery camera")
camera = bpy.data.objects.new("Orrery camera", camera_data)
collection.objects.link(camera)
scene.camera = camera
camera_data.sensor_width = 36
camera_data.clip_end = 1000
camera_data.dof.use_dof = True
camera_data.dof.focus_object = camera_target
camera_data.dof.aperture_fstop = 16.0
track = camera.constraints.new('TRACK_TO')
track.target = camera_target
track.track_axis = 'TRACK_NEGATIVE_Z'
track.up_axis = 'UP_Y'

camera_keys = [
    (1, (28, -38, 32), (0, 0, 4.0), 52),
    (60, (45, -65, 48), (0, 0, 6.0), 55),
    (240, (60, -80, 72), (0, 0, 6.0), 52),
    (480, (82, -102, 92), (0, 0, 6.0), 55),
]
for frame, cam_pos, target_pos, lens in camera_keys:
    camera.location = tuple(v * SCALE for v in cam_pos)
    camera.keyframe_insert(data_path='location', frame=frame)
    camera_target.location = tuple(v * SCALE for v in target_pos)
    camera_target.keyframe_insert(data_path='location', frame=frame)
    camera_data.lens = lens
    camera_data.keyframe_insert(data_path='lens', frame=frame)

# Blender 5 uses layered actions; this also works with the older fcurves API.
def set_camera_interpolation(id_block):
    if not id_block.animation_data or not id_block.animation_data.action:
        return
    action = id_block.animation_data.action
    curves = []
    if hasattr(action, 'fcurves'):
        curves = list(action.fcurves)
    else:
        for layer in action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    curves.extend(list(bag.fcurves))
    for fc in curves:
        for key in fc.keyframe_points:
            key.interpolation = 'BEZIER'
            key.handle_left_type = 'AUTO_CLAMPED'
            key.handle_right_type = 'AUTO_CLAMPED'


set_camera_interpolation(camera)
set_camera_interpolation(camera_target)
set_camera_interpolation(camera_data)

scene.frame_start = 1
scene.frame_end = 480
scene.render.fps = 24
scene.render.engine = 'BLENDER_EEVEE'
try:
    scene.eevee.taa_render_samples = 48
except Exception:
    pass
try:
    scene.eevee.use_gtao = True
except Exception:
    pass
scene.render.resolution_x = 1920
scene.render.resolution_y = 1080
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGB'
scene.render.image_settings.color_depth = '8'
scene.render.film_transparent = False
scene.render.use_file_extension = True
scene.view_settings.view_transform = 'AgX'
try:
    scene.view_settings.look = 'AgX - Medium High Contrast'
except Exception:
    pass
scene.view_settings.exposure = 0.50

# A restrained fog glow makes the Sun read as a light source, not a yellow ball.
try:
    scene.use_nodes = True
    tree = bpy.data.node_groups.new("Orrery compositor", 'CompositorNodeTree')
    scene.compositing_node_group = tree
    tree.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    tree.nodes.clear()
    rl = tree.nodes.new('CompositorNodeRLayers')
    glare = tree.nodes.new('CompositorNodeGlare')
    glare.inputs['Type'].default_value = 'Fog Glow'
    glare.inputs['Quality'].default_value = 'High'
    glare.inputs['Threshold'].default_value = 0.5
    glare.inputs['Strength'].default_value = 0.80
    glare.inputs['Size'].default_value = 0.60
    comp = tree.nodes.new('NodeGroupOutput')
    tree.links.new(rl.outputs['Image'], glare.inputs['Image'])
    tree.links.new(glare.outputs['Image'], comp.inputs['Image'])
except Exception as exc:
    print("Compositor glow unavailable:", exc)

# ---------------------------------------------------------------------------
# Save and render exactly the requested deliverables.
# ---------------------------------------------------------------------------
script_dir = os.path.dirname(os.path.abspath(__file__))
blend_path = os.path.join(script_dir, "orrery.blend")
still_path = os.path.join(script_dir, "still.png")
scene.frame_set(60)
bpy.context.view_layer.update()
bpy.context.preferences.filepaths.save_version = 0
scene.render.filepath = still_path
print("Gear teeth:", {name: gear_objects[name]["teeth"] for name in sorted(gear_objects)})
print("Actual periods in Earth years:", [planet_omega[2] / w for w in planet_omega])
print("Saving", blend_path)
bpy.ops.wm.save_as_mainfile(filepath=blend_path, check_existing=False)
print("Rendering frame 60 to", still_path)
bpy.ops.render.render(write_still=True)
print("Orrery complete")
