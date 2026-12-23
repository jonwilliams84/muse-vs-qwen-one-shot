#!/usr/bin/env python3
"""Clockwork orrery - a brass museum machine, Blender 5.3 (headless).

Run:  Blender -b --factory-startup -P orrery.py
Builds the scene from scratch, saves orrery.blend and renders still.png
(frame 60, 1920x1080) next to this script.

Design notes
------------
* Crank (60 teeth, module 0.02) drives the Sun gear (60 teeth, module 0.02)
  1:1, so the Earth arm makes exactly one revolution in 240 frames.
* Each other planet has a two-stage compound train from the Sun gear:
  Sun -> P (station gear), P coaxial with Q, Q -> R (on the planet arm
  shaft at the centre).  Station distance dP = 0.02*(60+P)/2, stage-2
  module = 2*dP/(Q+R), so every mesh sits at its exact pitch distance
  (plus a 0.004-unit backlash gap, which the tooth profile also allows).
* Tooth profiles are trapezoidal with a narrow tip (20% of pitch) and a
  60%-of-pitch root step, so meshing teeth interleave with room to spare.
  The phase of every mesh is found numerically at build time (trying two
  candidate offsets) and verified against polygon overlap over one tooth
  pitch of the driver, which is the whole meshing cycle.
* All motion is linear keyframes on rotation.z between frames 1 and 480;
  every keyframe is forced to LINEAR interpolation so speeds are exact.
"""
import bpy
import bmesh
import json
import math
import os
import sys

# ---------------------------------------------------------------- constants
TAU = 2.0 * math.pi
FRAMES = 480
EARTH_PERIOD_FRAMES = 240.0

SUN_TEETH = 60
SUN_MODULE = 0.02
CRANK_POS = (1.204, 0.0, 0.55)        # crank gear centre (pitch dist + clearance)
SUN_Z = 0.55                            # sun / crank gear centre height
ARM_Z = 2.4
PLANET_Z = 2.55
BASE_TOP = 0.35
CLEARANCE = 0.004                       # extra centre distance for backlash

# name, P teeth, Q teeth, R teeth, station angle (deg), z of P, z of Q/R,
# orbit radius, planet radius
PLANETS = [
    ("Mercury", 21, 125, 86, 200.0, 0.67, 1.45, 5.2, 0.22),
    ("Venus",   27,  79, 108, 120.0, 0.55, 1.63, 7.6, 0.38),
    ("Mars",    38,  33,  98, 260.0, 0.55, 1.81, 13.2, 0.30),
    ("Jupiter", 94,  14, 106, 230.0, 0.43, 1.99, 17.2, 0.72),
    ("Saturn",  82,   9, 194, 100.0, 0.43, 2.17, 22.0, 0.60),
]
EARTH_ORBIT = 10.4
EARTH_RADIUS = 0.40
MOON_ORBIT = 1.1
MOON_RADIUS = 0.13
MOON_REVS_PER_YEAR = 13.37

GEAR_FRAC = 0.20      # tip half-width as fraction of pitch (trapezoid)
GEAR_ROOT_STEP = 0.60 # root point advance as fraction of pitch
ADDENDUM = 1.0
DEDENDUM = 1.25

OUT_DIR = os.path.dirname(os.path.abspath(__file__))

# ---------------------------------------------------------------- helpers

def seg_int(p1, p2, p3, p4):
    d1x, d1y = p2[0] - p1[0], p2[1] - p1[1]
    d2x, d2y = p4[0] - p3[0], p4[1] - p3[1]
    den = d1x * d2y - d1y * d2x
    if abs(den) < 1e-12:
        return False
    t = ((p3[0] - p1[0]) * d2y - (p3[1] - p1[1]) * d2x) / den
    u = ((p3[0] - p1[0]) * d1y - (p3[1] - p1[1]) * d1x) / den
    return 0.0 < t < 1.0 and 0.0 < u < 1.0


def point_in_poly(pt, poly):
    x, y = pt
    inside = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if ((y1 > y) != (y2 > y)) and (x < (x2 - x1) * (y - y1) / (y2 - y1) + x1):
            inside = not inside
    return inside


def polys_overlap(p1, p2):
    for i in range(len(p1)):
        for j in range(len(p2)):
            if seg_int(p1[i], p1[(i + 1) % len(p1)], p2[j], p2[(j + 1) % len(p2)]):
                return True
    if point_in_poly(p1[0], p2) or point_in_poly(p2[0], p1):
        return True
    return False


def tooth_points(teeth, module):
    """One tooth as [root, tip1, tip2, root] points (local, unrotated)."""
    r_out = module * (teeth + 2 * ADDENDUM) / 2.0
    r_root = module * (teeth - 2 * DEDENDUM) / 2.0
    pitch = TAU / teeth
    pts = []
    for i in range(teeth):
        a0 = i * pitch
        pts.append([
            (r_root * math.cos(a0), r_root * math.sin(a0)),
            (r_out * math.cos(a0 + GEAR_FRAC * pitch), r_out * math.sin(a0 + GEAR_FRAC * pitch)),
            (r_out * math.cos(a0 + (GEAR_ROOT_STEP - GEAR_FRAC) * pitch),
             r_out * math.sin(a0 + (GEAR_ROOT_STEP - GEAR_FRAC) * pitch)),
            (r_root * math.cos(a0 + GEAR_ROOT_STEP * pitch), r_root * math.sin(a0 + GEAR_ROOT_STEP * pitch)),
        ])
    return pts


def rot_pts(pts, ang, cx, cy):
    ca, sa = math.cos(ang), math.sin(ang)
    return [((x * ca - y * sa) + cx, (x * sa + y * ca) + cy) for x, y in pts]


def gear_outline(teeth, module, ang):
    out = []
    for tooth in tooth_points(teeth, module):
        out.extend(rot_pts(tooth, ang, 0.0, 0.0))
    return out


def find_mesh_offset(n1, n2, module, centre_dist):
    """Return phi2 (angle of gear 2 when gear 1 is at 0) so teeth mesh.

    Gear 2 sits at (centre_dist, 0).  Gear 1 rotates by a, gear 2 by
    phi2 - a*n1/n2.  Tries two candidate phases; returns the one whose
    polygons never overlap over one full tooth pitch of gear 1 (the
    meshing cycle repeats every pitch).  Raises if neither works.
    """
    for off in (0.0, 0.4, 0.8, 0.85, 0.9, 0.95, 0.3, 0.6, 0.15, 0.55, 0.7, 0.25, 0.45, 0.65, 0.1, 0.2, 0.35, 0.5, 0.75, 0.05):
        phi2 = math.pi / n2 + off * TAU / n2
        ok = True
        for k in range(24):
            a1 = k * (TAU / n1) / 24.0
            a2 = phi2 - a1 * n1 / n2
            if polys_overlap(gear_outline(n1, module, a1),
                             rot_pts(gear_outline(n2, module, a2), 0.0, centre_dist, 0.0)):
                ok = False
                break
        if ok:
            return phi2
    raise RuntimeError("no meshing phase found for %d/%d" % (n1, n2))


def set_linear(obj, data_path):
    """Force every keyframe of obj's fcurves for data_path to LINEAR."""
    if not obj.animation_data or not obj.animation_data.action:
        return
    act = obj.animation_data.action
    for layer in act.layers:
        for strip in layer.strips:
            for slot in act.slots:
                try:
                    cb = strip.channelbag(slot)
                except TypeError:
                    continue
                for fcu in cb.fcurves:
                    if fcu.data_path == data_path:
                        for kp in fcu.keyframe_points:
                            kp.interpolation = 'LINEAR'
                        fcu.update()


def animate_rotation(obj, base_angle, omega_per_frame):
    """Key rotation.z at frames 1 and 480 with constant angular speed."""
    obj.rotation_mode = 'XYZ'
    obj.rotation_euler = (0.0, 0.0, base_angle)
    obj.keyframe_insert(data_path='rotation_euler', frame=1)
    obj.rotation_euler = (0.0, 0.0, base_angle + omega_per_frame * (FRAMES - 1))
    obj.keyframe_insert(data_path='rotation_euler', frame=FRAMES)
    set_linear(obj, 'rotation_euler')


def set_rotation(obj, angle):
    obj.rotation_mode = 'XYZ'
    obj.rotation_euler = (0.0, 0.0, angle)


# ---------------------------------------------------------------- materials

def new_material(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    return mat


def principled(mat, base_color, metallic=0.0, roughness=0.5, emission=None, emission_strength=0.0):
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Base Color'].default_value = base_color
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    if emission is not None:
        bsdf.inputs['Emission Color'].default_value = emission
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return bsdf


def make_brass():
    mat = new_material("Brass_Polished")
    bsdf = principled(mat, (0.62, 0.44, 0.18, 1.0), metallic=1.0, roughness=0.28)
    # aged patina: mix darker green-brown into the base colour by noise
    nt = mat.node_tree
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 9.0
    noise.inputs['Detail'].default_value = 5.0
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[0].color = (0.55, 0.38, 0.15, 1.0)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = (0.30, 0.32, 0.16, 1.0)
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


def make_brass_dark():
    mat = new_material("Brass_Aged")
    # dark, rough aged brass: a flat metallic disc reflects the lights
    # like a mirror at low roughness, so keep it rough and dark.
    principled(mat, (0.25, 0.17, 0.07, 1.0), metallic=1.0, roughness=0.65)
    return mat


def make_steel():
    mat = new_material("Steel")
    principled(mat, (0.62, 0.64, 0.66, 1.0), metallic=1.0, roughness=0.22)
    return mat


def make_wood():
    mat = new_material("Wood_Dark")
    bsdf = principled(mat, (0.12, 0.065, 0.03, 1.0), metallic=0.0, roughness=0.6)
    nt = mat.node_tree
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 3.0
    noise.inputs['Detail'].default_value = 6.0
    noise.inputs['Roughness'].default_value = 0.8
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.02, 0.012, 0.005, 1.0)
    ramp.color_ramp.elements[1].color = (0.055, 0.032, 0.013, 1.0)
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    # fine grain streaks
    wave = nt.nodes.new('ShaderNodeTexWave')
    wave.wave_type = 'RINGS'
    wave.inputs['Scale'].default_value = 22.0
    wave.inputs['Distortion'].default_value = 4.0
    mix = nt.nodes.new('ShaderNodeMixRGB')
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Fac'].default_value = 0.25
    nt.links.new(ramp.outputs['Color'], mix.inputs[1])
    nt.links.new(wave.outputs['Color'], mix.inputs[2])
    nt.links.new(mix.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


def make_sun_material():
    mat = new_material("Sun_Glow")
    # Dark base colour so the disc is lit almost purely by its own
    # (moderate, saturated) emission - strong emission desaturates in
    # AgX, so keep the strength in the saturated range.
    bsdf = principled(mat, (0.08, 0.04, 0.01, 1.0), metallic=0.0, roughness=0.4,
                      emission=(0.90, 0.35, 0.05, 1.0), emission_strength=1.2)
    nt = mat.node_tree
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 4.0
    noise.inputs['Detail'].default_value = 5.0
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.88, 0.30, 0.04, 1.0)
    ramp.color_ramp.elements[1].color = (0.95, 0.48, 0.12, 1.0)
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Emission Color'])
    return mat


def make_planet_material(name, base, bands, blotch_scale, roughness=0.75):
    """Banded / blotchy procedural planet surface from shader nodes."""
    mat = new_material(name)
    bsdf = principled(mat, base, metallic=0.0, roughness=roughness)
    nt = mat.node_tree
    tex = nt.nodes.new('ShaderNodeTexCoord')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = blotch_scale
    noise.inputs['Detail'].default_value = 5.0
    noise.inputs['Roughness'].default_value = 0.8
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    for el, col in zip(ramp.color_ramp.elements, bands):
        el.color = col
    nt.links.new(tex.outputs['Object'], noise.inputs['Vector'])
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


def make_ring_material():
    mat = new_material("Saturn_Rings")
    bsdf = principled(mat, (0.75, 0.68, 0.52, 1.0), metallic=0.0, roughness=0.65)
    nt = mat.node_tree
    tex = nt.nodes.new('ShaderNodeTexCoord')
    wave = nt.nodes.new('ShaderNodeTexWave')
    wave.wave_type = 'RINGS'
    wave.inputs['Scale'].default_value = 34.0
    wave.inputs['Distortion'].default_value = 1.5
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.55, 0.48, 0.36, 1.0)
    ramp.color_ramp.elements[1].color = (0.95, 0.88, 0.70, 1.0)
    nt.links.new(tex.outputs['Object'], wave.inputs['Vector'])
    nt.links.new(wave.outputs['Color'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


# ---------------------------------------------------------------- mesh builders

def link_obj(name, mesh, location=(0, 0, 0), material=None):
    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    bpy.context.collection.objects.link(obj)
    if material is not None:
        obj.data.materials.append(material)
    return obj


def cylinder_mesh(name, radius, depth, verts=24, fill='NGON'):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts,
                          radius1=radius, radius2=radius, depth=depth)
    bm.to_mesh(me)
    bm.free()
    return me


def box_mesh(name, dims):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= dims[0]
        v.co.y *= dims[1]
        v.co.z *= dims[2]
    bm.to_mesh(me)
    bm.free()
    return me


def torus_mesh(name, major, minor, major_seg=48, minor_seg=10):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=False, segments=major_seg, radius1=major, radius2=major, depth=0.001)
    bm.free()
    # build torus manually instead (create_cone cannot make a torus)
    me = bpy.data.meshes.new(name)
    verts = []
    faces = []
    for i in range(major_seg):
        a = TAU * i / major_seg
        for j in range(minor_seg):
            b = TAU * j / minor_seg
            verts.append(((major + minor * math.cos(b)) * math.cos(a),
                          (major + minor * math.cos(b)) * math.sin(a),
                          minor * math.sin(b)))
    for i in range(major_seg):
        for j in range(minor_seg):
            a0 = i * minor_seg + j
            a1 = ((i + 1) % major_seg) * minor_seg + j
            a2 = ((i + 1) % major_seg) * minor_seg + (j + 1) % minor_seg
            a3 = i * minor_seg + (j + 1) % minor_seg
            faces.append((a0, a1, a2, a3))
    me.from_pydata(verts, [], faces)
    me.update()
    return me


def gear_mesh(name, teeth, module, height, hub_radius, location=(0.0, 0.0, 0.0)):
    """Toothed ring (extruded trapezoid profile) + hub + spokes, one mesh."""
    r_out = module * (teeth + 2 * ADDENDUM) / 2.0
    r_root = module * (teeth - 2 * DEDENDUM) / 2.0
    outline = gear_outline(teeth, module, 0.0)
    n = len(outline)
    verts = []
    for z in (-height / 2.0, height / 2.0):
        for (x, y) in outline:
            verts.append((x, y, z))
    faces = []
    for i in range(n):
        faces.append((i, (i + 1) % n, n + (i + 1) % n, n + i))   # side wall
    faces.append(tuple(range(n - 1, -1, -1)))                    # bottom
    faces.append(tuple(range(n, 2 * n)))                         # top
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    # hub cylinder (joined into the same mesh object afterwards)
    hub = bpy.data.objects.new(name + "_hub", cylinder_mesh(name + "_hub",
                                                           hub_radius, height + 0.05, verts=24))
    bpy.context.collection.objects.link(hub)
    # spokes: thin bars from hub to root circle on the top face
    spokes = []
    if r_root > 0.15:
        n_spokes = 5
        spoke_w = max(0.035, min(0.09, r_root * 0.18))
        length = r_root * 0.95 - hub_radius * 0.4
        for k in range(n_spokes):
            ang = TAU * k / n_spokes
            cx = (hub_radius * 0.4 + length / 2.0) * math.cos(ang)
            cy = (hub_radius * 0.4 + length / 2.0) * math.sin(ang)
            sp = bpy.data.objects.new(name + "_spoke",
                                      box_mesh(name + "_spoke", (length, spoke_w, 0.035)))
            sp.location = (location[0] + cx, location[1] + cy,
                           location[2] + height / 2.0 + 0.015)
            sp.rotation_euler = (0.0, 0.0, ang)
            bpy.context.collection.objects.link(sp)
            spokes.append(sp)
    return me, hub, spokes


def join_into(keep, others):
    """Join other objects into keep (bpy context based)."""
    if not others:
        return
    bpy.ops.object.select_all(action='DESELECT')
    for o in others:
        o.select_set(True)
    keep.select_set(True)
    bpy.context.view_layer.objects.active = keep
    bpy.ops.object.join()


def bevel_mesh(obj, width, segments=2):
    mod = obj.modifiers.new("Edge_Round", 'BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'


def shade_smooth(obj):
    for poly in obj.data.polygons:
        poly.use_smooth = True


def sphere_obj(name, radius, location, material, segments=48, rings=32):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, segments=segments,
                                         ring_count=rings, location=location)
    obj = bpy.context.active_object
    obj.name = name
    if material is not None:
        obj.data.materials.append(material)
    return obj


def cyl_obj(name, radius, depth, location, material, verts=24):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth,
                                        vertices=verts, location=location)
    obj = bpy.context.active_object
    obj.name = name
    if material is not None:
        obj.data.materials.append(material)
    return obj


# ---------------------------------------------------------------- scene build

def build():
    # clean factory scene
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for coll in list(bpy.data.collections):
        if coll.name != 'Collection':
            bpy.data.collections.remove(coll)

    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = FRAMES
    scene.render.fps = 24
    scene.render.fps_base = 1.0
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.compression = 15
    scene.eevee.taa_render_samples = 64
    scene.eevee.use_shadows = True
    scene.eevee.shadow_resolution_scale = 1.0
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.exposure = 0.0

    # world: dark blue-black night with a faint warm horizon glow
    world = bpy.data.worlds.new("Orrery_World")
    scene.world = world
    world.use_nodes = True
    wnt = world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new('ShaderNodeOutputWorld')
    wbg = wnt.nodes.new('ShaderNodeBackground')
    wbg.inputs['Color'].default_value = (0.03, 0.045, 0.09, 1.0)
    wbg.inputs['Strength'].default_value = 0.6
    noise = wnt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 2.0
    ramp = wnt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.03, 0.045, 0.09, 1.0)
    ramp.color_ramp.elements[1].color = (0.14, 0.09, 0.04, 1.0)
    wnt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    wnt.links.new(ramp.outputs['Color'], wbg.inputs['Color'])
    wnt.links.new(wbg.outputs['Background'], wout.inputs['Surface'])

    # ---- materials ------------------------------------------------------
    brass = make_brass()
    brass_dark = make_brass_dark()
    steel = make_steel()
    wood = make_wood()
    sun_mat = make_sun_material()
    ring_mat = make_ring_material()
    planet_mats = {
        "Mercury": make_planet_material("Mercury_Surface", (0.30, 0.28, 0.26, 1.0),
                                        [(0.22, 0.21, 0.19, 1.0), (0.35, 0.33, 0.31, 1.0), (0.27, 0.25, 0.23, 1.0)], 3.0),
        "Venus": make_planet_material("Venus_Surface", (0.46, 0.36, 0.21, 1.0),
                                      [(0.40, 0.29, 0.15, 1.0), (0.52, 0.42, 0.27, 1.0), (0.46, 0.35, 0.21, 1.0)], 2.0),
        "Earth": make_planet_material("Earth_Surface", (0.10, 0.23, 0.41, 1.0),
                                      [(0.06, 0.15, 0.32, 1.0), (0.15, 0.30, 0.13, 1.0), (0.30, 0.28, 0.21, 1.0)], 2.5),
        "Mars": make_planet_material("Mars_Surface", (0.38, 0.19, 0.09, 1.0),
                                     [(0.29, 0.14, 0.06, 1.0), (0.45, 0.24, 0.11, 1.0), (0.38, 0.20, 0.10, 1.0)], 3.5),
        "Jupiter": make_planet_material("Jupiter_Surface", (0.42, 0.31, 0.20, 1.0),
                                        [(0.32, 0.22, 0.13, 1.0), (0.48, 0.38, 0.26, 1.0), (0.41, 0.29, 0.19, 1.0)], 1.6),
        "Saturn": make_planet_material("Saturn_Surface", (0.43, 0.36, 0.24, 1.0),
                                       [(0.36, 0.29, 0.18, 1.0), (0.50, 0.43, 0.31, 1.0), (0.42, 0.35, 0.24, 1.0)], 1.8),
        "Moon": make_planet_material("Moon_Surface", (0.32, 0.32, 0.34, 1.0),
                                     [(0.23, 0.23, 0.25, 1.0), (0.38, 0.38, 0.40, 1.0), (0.29, 0.29, 0.31, 1.0)], 4.0),
    }

    # ---- base -----------------------------------------------------------
    # turned wooden base: stacked cylinders with a moulded edge
    base_parts = []
    for (r, depth, z, mat) in [
        (25.6, 0.22, 0.11, wood),
        (25.0, 0.18, 0.31, wood),
        (24.4, 0.16, 0.42, wood),
        (24.0, 0.10, 0.50, wood),
    ]:
        o = cyl_obj("Base", r, depth, (0, 0, z), mat, verts=96)
        o.name = "Base_%s" % int(r * 10)
        base_parts.append(o)
    # brass inlay: a thin raised ring near the edge of the top face
    inlay = link_obj("Base_Inlay", torus_mesh("Base_Inlay", 22.6, 0.05, 128, 8),
                     (0, 0, 0.56), brass_dark)
    # keep one object named Base (the bottom slab) - rename first
    base_parts[0].name = "Base"
    # brass plinth under the mechanism
    plinth = cyl_obj("Plinth", 4.6, 0.14, (0, 0, 0.62), brass_dark, verts=72)
    # engraved dial ring on the base top (flat torus + tick marks)
    dial = link_obj("Dial_Ring", torus_mesh("Dial_Ring", 11.0, 0.07, 128, 8),
                    (0, 0, 0.52), brass)
    for k in range(24):
        ang = TAU * k / 24.0
        tick = cyl_obj("Dial_Tick_%02d" % k, 0.05, 0.05,
                       (11.0 * math.cos(ang), 11.0 * math.sin(ang), 0.52), brass, verts=8)
    # zodiac-like minute ring
    dial2 = link_obj("Dial_Ring_Inner", torus_mesh("Dial_Ring_Inner", 10.2, 0.045, 128, 8),
                     (0, 0, 0.52), brass_dark)

    # ---- frame: pillars holding the arm level --------------------------
    for k in range(4):
        ang = TAU * k / 4.0 + math.pi / 4.0
        x, y = 23.4 * math.cos(ang), 23.4 * math.sin(ang)
        pillar = cyl_obj("Pillar_%d" % k, 0.22, 2.0, (x, y, 1.35), brass_dark, verts=20)
        cap = cyl_obj("Pillar_Cap_%d" % k, 0.34, 0.12, (x, y, 2.42), brass, verts=20)
        foot = cyl_obj("Pillar_Foot_%d" % k, 0.42, 0.14, (x, y, 0.57), brass_dark, verts=20)
        # diagonal brace from pillar down to the base edge
        brace = cyl_obj("Brace_%d" % k, 0.09, 1.6, (x * 0.97, y * 0.97, 0.85), steel, verts=12)
        # radial rail arm from the pillar top toward the centre, tying
        # the pillars into one frame at arm level
        rail_arm_len = 6.0
        rail = link_obj("Rail_Arm_%d" % k, box_mesh("Rail_Arm_%d" % k, (rail_arm_len, 0.14, 0.10)),
                        ((23.4 - rail_arm_len / 2.0) * math.cos(ang),
                         (23.4 - rail_arm_len / 2.0) * math.sin(ang), 2.42), brass)
        rail.rotation_euler = (0.0, 0.0, ang)
    # continuous ring rail joining the four pillar tops
    ring_rail = link_obj("Rail_Ring", torus_mesh("Rail_Ring", 23.4, 0.10, 128, 10),
                         (0, 0, 2.42), brass)
    # central support column (static)
    column = cyl_obj("Central_Column", 0.34, 1.95, (0, 0, 1.32), brass_dark, verts=24)
    column_top = cyl_obj("Central_Column_Top", 0.5, 0.12, (0, 0, 2.34), brass, verts=24)

    # ---- lighting -------------------------------------------------------
    # key sun light from above-side (the glowing Sun lights the machine)
    bpy.ops.object.light_add(type='SUN', location=(0, 0, 10))
    sun_light = bpy.context.active_object
    sun_light.name = "Sun_Key_Light"
    sun_light.data.energy = 3.0
    sun_light.data.angle = 0.2
    sun_light.rotation_euler = (math.radians(38.0), 0.0, math.radians(25.0))
    # warm fill above the Sun: a point light hovering over the machine
    # (kept off the Sun's surface so the glowing sphere is not lit from
    # inside itself)
    bpy.ops.object.light_add(type='POINT', location=(0, 0, 6.0))
    fill = bpy.context.active_object
    fill.name = "Sun_Point_Light"
    fill.data.energy = 15.0
    fill.data.color = (1.0, 0.72, 0.42)
    fill.data.shadow_soft_size = 0.4
    # cool rim light from behind
    bpy.ops.object.light_add(type='SUN', location=(-10, -8, 6))
    rim = bpy.context.active_object
    rim.name = "Rim_Light"
    rim.data.energy = 1.2
    rim.data.color = (0.55, 0.68, 0.95)
    rim.rotation_euler = (math.radians(55.0), 0.0, math.radians(140.0))
    # soft area light over the gear train (kept modest: a hot area light
    # close to the base would wash the whole wooden top out to cream)
    bpy.ops.object.light_add(type='AREA', location=(0, -7, 8))
    area = bpy.context.active_object
    area.name = "Gear_Fill"
    area.data.energy = 40.0
    area.data.shape = 'RECTANGLE'
    area.data.size = 4.0
    area.data.size_y = 2.0
    area.rotation_euler = (math.radians(55.0), 0.0, 0.0)

    # ---- gear / shaft infrastructure -----------------------------------
    gears = {}          # name -> object
    gear_info = {}      # name -> (teeth, module, height, base_angle, omega)
    gear_pairs = []
    shaft_groups = []

    def make_gear(name, teeth, module, height, location, material, hub_radius):
        mesh, hub, spokes = gear_mesh(name, teeth, module, height, hub_radius,
                                      location)
        obj = link_obj(name, mesh, location, material)
        hub.location = location
        # hub and spokes must carry the same material BEFORE joining,
        # otherwise the join leaves them on a blank material slot.
        for extra in [hub] + spokes:
            extra.data.materials.append(material)
        join_into(obj, [hub] + spokes)
        bevel_mesh(obj, min(0.018, height * 0.12))
        shade_smooth(obj)
        obj["teeth"] = int(teeth)
        obj["module"] = float(module)
        return obj

    def hub_radius_for(teeth, module):
        root_r = module * (teeth - 2 * DEDENDUM) / 2.0
        return max(0.032, min(0.55 * root_r, root_r - 0.04))

    def register(name, obj, teeth, module, height, base_angle, omega):
        gears[name] = obj
        gear_info[name] = (teeth, module, height, base_angle, omega)
        animate_rotation(obj, base_angle, omega)

    # Speeds: Sun/Earth turn +TAU/240 (anticlockwise from above); engaged
    # gears always turn opposite ways, so the crank turns -TAU/240.
    sun_omega = TAU / EARTH_PERIOD_FRAMES
    crank_omega = -sun_omega

    # Sun gear: base angle 0.5 rad (arbitrary), driven 1:1 by the crank.
    sun_base = 0.5
    sun_obj = make_gear("Gear_Sun", SUN_TEETH, SUN_MODULE, 0.40,
                        (0, 0, SUN_Z), brass, hub_radius_for(SUN_TEETH, SUN_MODULE))
    register("Gear_Sun", sun_obj, SUN_TEETH, SUN_MODULE, 0.40, sun_base, sun_omega)
    gear_pairs.append(["Gear_Crank", "Gear_Sun"])

    # Crank gear: mesh phase from Gear_Crank (driver) to Gear_Sun.
    crank_dist = math.hypot(CRANK_POS[0], CRANK_POS[1])
    theta_cs = math.atan2(CRANK_POS[1], CRANK_POS[0])
    phi_sun = find_mesh_offset(SUN_TEETH, SUN_TEETH, SUN_MODULE, crank_dist)
    # sun_angle = phi - (crank_angle - theta)*(nC/nS) + theta -> solve crank_angle
    crank_base = phi_sun + theta_cs * (1.0 + SUN_TEETH / SUN_TEETH) \
        - sun_base * (SUN_TEETH / SUN_TEETH)
    crank_obj = make_gear("Gear_Crank", SUN_TEETH, SUN_MODULE, 0.40,
                          CRANK_POS, brass, hub_radius_for(SUN_TEETH, SUN_MODULE))
    register("Gear_Crank", crank_obj, SUN_TEETH, SUN_MODULE, 0.40, crank_base, crank_omega)

    # ---- planet trains --------------------------------------------------
    arms = {}
    for (name, P, Q, R, ang_deg, zP, zQ, orbit, pradius) in PLANETS:
        ang = math.radians(ang_deg)
        dP = SUN_MODULE * (SUN_TEETH + P) / 2.0 + CLEARANCE
        station = (dP * math.cos(ang), dP * math.sin(ang))
        m2 = 2.0 * (dP - CLEARANCE) / (Q + R)   # stage-2 pitch distance = dP
        # stage 1: Sun drives P (opposite direction to the Sun)
        theta_sp = math.atan2(station[1], station[0])
        phi_p = find_mesh_offset(SUN_TEETH, P, SUN_MODULE, dP)
        # p_angle = phi - (sun_angle - theta)*(nS/P) + theta  ->  solve for base
        p_base = phi_p + theta_sp * (1.0 + SUN_TEETH / P) - sun_base * (SUN_TEETH / P)
        p_omega = -sun_omega * (SUN_TEETH / P)
        # stage 2: Q (coaxial with P) drives R at the centre (opposite to Q)
        theta_qr = math.atan2(-station[1], -station[0])  # direction Q -> R
        phi_r = find_mesh_offset(Q, R, m2, dP)
        # r_angle = phi - (q_angle - theta)*(Q/R) + theta  ->  solve for base
        r_base = phi_r + theta_qr * (1.0 + Q / R) - p_base * (Q / R)
        r_omega = -p_omega * (Q / R)

        p_obj = make_gear("Gear_%s_P" % name, P, SUN_MODULE, 0.10,
                          (station[0], station[1], zP), brass,
                          hub_radius_for(P, SUN_MODULE))
        register("Gear_%s_P" % name, p_obj, P, SUN_MODULE, 0.10, p_base, p_omega)
        q_obj = make_gear("Gear_%s_Q" % name, Q, m2, 0.16,
                          (station[0], station[1], zQ), brass,
                          hub_radius_for(Q, m2))
        register("Gear_%s_Q" % name, q_obj, Q, m2, 0.16, p_base, p_omega)
        r_obj = make_gear("Gear_%s_R" % name, R, m2, 0.16,
                          (0, 0, zQ), brass, hub_radius_for(R, m2))
        register("Gear_%s_R" % name, r_obj, R, m2, 0.16, r_base, r_omega)
        gear_pairs.append(["Gear_Sun", "Gear_%s_P" % name])
        gear_pairs.append(["Gear_%s_Q" % name, "Gear_%s_R" % name])

        # station shaft tube (rotates with P and Q)
        tube = cyl_obj("Shaft_%s" % name, 0.055, (zQ + 0.08) - (BASE_TOP + 0.05),
                       (station[0], station[1], (zQ + 0.08 + BASE_TOP + 0.05) / 2.0),
                       steel, verts=14)
        animate_rotation(tube, p_base, p_omega)
        # collar + cap nut at the top of the station shaft
        cap = cyl_obj("Nut_%s" % name, 0.10, 0.08,
                      (station[0], station[1], zQ + 0.12), brass, verts=6)
        animate_rotation(cap, p_base, p_omega)
        # The station shaft is one physical shaft: P and Q are clamped to
        # it, so the shaft group lists P, Q, tube and nut (all same speed).
        # R + arm + pin are a separate shaft at the centre.
        shaft_groups.append(["Gear_%s_P" % name, "Gear_%s_Q" % name,
                             "Shaft_%s" % name, "Nut_%s" % name])
        shaft_groups.append(["Gear_%s_R" % name, "Planet_%s" % name,
                             "Arm_%s" % name, "Arm_Pin_%s" % name])

        # arm shaft (vertical pin from R gear up to the arm) + horizontal arm
        pin = cyl_obj("Arm_Pin_%s" % name, 0.05, ARM_Z - (zQ + 0.08),
                      (0, 0, (ARM_Z + zQ + 0.08) / 2.0), steel, verts=12)
        animate_rotation(pin, r_base, r_omega)
        arm_len = orbit + 0.35
        arm_mesh = box_mesh("Arm_%s" % name, (arm_len, 0.16, 0.09))
        arm = link_obj("Arm_%s" % name, arm_mesh, (arm_len / 2.0, 0, ARM_Z), brass)
        arm.location.x = arm_len / 2.0
        # arm is built from origin; move mesh so its start is at x=0
        for v in arm.data.vertices:
            v.co.x -= arm_len / 2.0
        arm.location = (0, 0, ARM_Z)
        animate_rotation(arm, r_base, r_omega)
        arms[name] = arm

    # Earth arm (directly on the Sun shaft)
    arm_mesh = box_mesh("Arm_Earth", (EARTH_ORBIT + 0.35, 0.16, 0.09))
    earth_arm = link_obj("Arm_Earth", arm_mesh, (0, 0, ARM_Z), brass)
    for v in earth_arm.data.vertices:
        v.co.x -= (EARTH_ORBIT + 0.35) / 2.0
    earth_arm.location = (0, 0, ARM_Z)
    animate_rotation(earth_arm, sun_base, sun_omega)
    arms["Earth"] = earth_arm
    earth_pin = cyl_obj("Arm_Pin_Earth", 0.05, ARM_Z - (SUN_Z + 0.20),
                        (0, 0, (ARM_Z + SUN_Z + 0.20) / 2.0), steel, verts=12)
    animate_rotation(earth_pin, sun_base, sun_omega)
    shaft_groups.append(["Gear_Sun", "Sun", "Planet_Earth", "Arm_Earth",
                         "Arm_Pin_Earth"])

    # ---- Sun body -------------------------------------------------------
    sun_body = sphere_obj("Sun", 1.30, (0, 0, PLANET_Z), sun_mat)
    animate_rotation(sun_body, sun_base, sun_omega)

    # ---- planets (parented to arms, fixed local offset) -----------------
    for (name, P, Q, R, ang_deg, zP, zQ, orbit, pradius) in PLANETS:
        planet = sphere_obj("Planet_%s" % name, pradius,
                            (orbit, 0, PLANET_Z - ARM_Z), planet_mats[name])
        planet.parent = arms[name]
        planet.parent_type = 'OBJECT'
        # Parenting with keep_transform=False preserves the object's
        # world transform; its local offset from the (rotating) arm is
        # what we set above, so re-assert it explicitly.
        planet.location = (orbit, 0, PLANET_Z - ARM_Z)
    # Earth
    earth = sphere_obj("Planet_Earth", EARTH_RADIUS,
                       (EARTH_ORBIT, 0, PLANET_Z - ARM_Z), planet_mats["Earth"])
    earth.parent = arms["Earth"]
    earth.parent_type = 'OBJECT'
    # Saturn rings (parented to Saturn)
    saturn = bpy.data.objects["Planet_Saturn"]
    ring_mesh = torus_mesh("Saturn_Ring", 1.35, 0.035, 96, 6)
    ring = link_obj("Saturn_Ring", ring_mesh, (0, 0, 0), ring_mat)
    ring.parent = saturn
    ring.parent_type = 'OBJECT'
    # ring is a torus lying in XY plane already; tilt slightly
    ring.rotation_euler = (math.radians(6.0), 0.0, 0.0)
    # second, fainter outer ring
    ring2_mesh = torus_mesh("Saturn_Ring2", 1.62, 0.025, 96, 6)
    ring2 = link_obj("Saturn_Ring2", ring2_mesh, (0, 0, 0), ring_mat)
    ring2.parent = saturn
    ring2.parent_type = 'OBJECT'
    ring2.rotation_euler = (math.radians(6.0), 0.0, 0.0)

    # Moon: pivot on the Earth arm, Moon offset from the pivot
    moon_pivot = bpy.data.objects.new("Moon_Pivot", None)
    moon_pivot.location = (EARTH_ORBIT, 0, PLANET_Z - ARM_Z)
    moon_pivot.parent = arms["Earth"]
    bpy.context.collection.objects.link(moon_pivot)
    # MoonPivot rides on the Earth arm, so its local speed is the desired
    # world speed minus the arm's own one revolution per year.
    moon_omega = sun_omega * (MOON_REVS_PER_YEAR - 1.0)
    animate_rotation(moon_pivot, 0.3, moon_omega)
    moon = sphere_obj("Moon", MOON_RADIUS, (MOON_ORBIT, 0, 0.0), planet_mats["Moon"])
    moon.parent = moon_pivot
    moon.parent_type = 'OBJECT'
    # Moon stays above the arm plane so it never hits the arm bar
    moon.location = (MOON_ORBIT, 0, 0.30)

    # ---- crank handle ----------------------------------------------------
    # vertical shaft from crank gear up to the handle
    crank_shaft = cyl_obj("Crank_Shaft", 0.06, 1.35 - (SUN_Z + 0.20),
                          (CRANK_POS[0], CRANK_POS[1], (1.35 + SUN_Z + 0.20) / 2.0),
                          steel, verts=14)
    animate_rotation(crank_shaft, crank_base, -sun_omega)
    # handle: spoke bar + grip, built as one mesh then joined
    handle_mesh = box_mesh("Crank_Handle", (1.05, 0.09, 0.07))
    handle = link_obj("Crank", handle_mesh, (CRANK_POS[0] + 0.525, CRANK_POS[1], 1.35), brass)
    for v in handle.data.vertices:
        v.co.x -= 0.525
    handle.location = (CRANK_POS[0], CRANK_POS[1], 1.35)
    grip = cyl_obj("Crank_Grip", 0.07, 0.42,
                   (CRANK_POS[0] + 1.05, CRANK_POS[1], 1.35), wood, verts=14)
    grip.rotation_euler = (math.pi / 2.0, 0.0, 0.0)
    # grip must share the handle's material slot before joining so it
    # does not end up on a blank slot.
    grip.data.materials.clear()
    grip.data.materials.append(brass)
    join_into(handle, [grip])
    animate_rotation(handle, crank_base, -sun_omega)
    shaft_groups.append(["Gear_Crank", "Crank", "Crank_Shaft"])

    # ---- engraved name plates / screws ----------------------------------
    for k in range(8):
        ang = TAU * k / 8.0 + 0.2
        screw = cyl_obj("Screw_%d" % k, 0.09, 0.06,
                        (24.2 * math.cos(ang), 24.2 * math.sin(ang), 0.53),
                        steel, verts=6)
    # small brass dial on the plinth
    dial_plate = cyl_obj("Dial_Plate", 1.1, 0.05, (3.4, -3.2, 0.72), brass, verts=48)
    dial_plate.rotation_euler = (math.radians(-20.0), 0.0, math.radians(30.0))

    # ---- scene properties ------------------------------------------------
    scene["gear_pairs"] = json.dumps(gear_pairs)
    scene["shafts"] = json.dumps(shaft_groups)

    # ---- camera ----------------------------------------------------------
    bpy.ops.object.camera_add()
    cam = bpy.context.active_object
    cam.name = "Camera"
    cam.data.type = 'PERSP'
    cam.data.lens = 55.0
    cam.data.clip_start = 0.1
    cam.data.clip_end = 300.0
    scene.camera = cam
    # slow smooth move: close on the gear train, then pull back to the whole machine
    # Slow smooth move: close on the gear train at frame 1, pulling back
    # to the whole machine by frame 480.  Aim via look-at at both ends.
    def aim(cam_obj, target):
        import mathutils
        direction = mathutils.Vector(target) - cam_obj.location
        cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

    cam.location = (-3.2, -5.6, 3.4)
    aim(cam, (0.4, 0.0, 1.0))
    cam.keyframe_insert(data_path='location', frame=1)
    cam.keyframe_insert(data_path='rotation_euler', frame=1)
    cam.location = (-14.0, -30.0, 10.0)
    aim(cam, (0.0, 0.0, 1.2))
    cam.keyframe_insert(data_path='location', frame=FRAMES)
    cam.keyframe_insert(data_path='rotation_euler', frame=FRAMES)
    set_linear(cam, 'location')
    set_linear(cam, 'rotation_euler')

    scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_DIR, "orrery.blend"))

    # ---- poster still at frame 60 --------------------------------------
    scene.frame_set(60)
    scene.render.filepath = os.path.join(OUT_DIR, "still.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    build()
