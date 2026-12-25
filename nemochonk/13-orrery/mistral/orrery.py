import bpy
import bmesh
import math
import json
from pathlib import Path
from mathutils import Vector

# -----------------------------------------------------------------------------
# Clockwork orrery.  Everything in this file is procedural and self contained.
# The gear train, rather than a separate set of planet keyframes, determines the
# periods of the five outer planets.
# -----------------------------------------------------------------------------

OUT_DIR = Path(__file__).resolve().parent
TAU = 2.0 * math.pi
FPS = 24
FRAME_END = 480
EARTH_PERIOD = 240.0
EARTH_OMEGA = TAU / EARTH_PERIOD
BASE_TOP = 0.44
FRAME_RADIUS = 9.8

# Clear the factory scene without relying on a window or a selection context.
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)

scene = bpy.context.scene
scene.frame_start = 1
scene.frame_end = FRAME_END
scene.render.fps = FPS
scene.render.fps_base = 1.0
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = 1920
scene.render.resolution_y = 1080
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.compression = 20
scene.render.film_transparent = False
scene.render.filepath = str(OUT_DIR / 'still.png')
scene.render.use_file_extension = True
scene.render.use_compositing = True
scene.render.threads_mode = 'AUTO'
scene.eevee.taa_render_samples = 48
scene.eevee.use_shadows = True
scene.eevee.use_raytracing = False
scene.eevee.shadow_ray_count = 2
scene.eevee.shadow_step_count = 4
scene.view_settings.view_transform = 'Standard'
try:
    scene.view_settings.look = 'None'
except Exception:
    pass
scene.view_settings.exposure = -0.20
scene.eevee.shadow_resolution_scale = 0.50

# Blender 5 compositor: a restrained fog glow around the emissive Sun.
comp = bpy.data.node_groups.new('Orrery | subtle fog glow', 'CompositorNodeTree')
scene.compositing_node_group = comp
comp.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
rl = comp.nodes.new('CompositorNodeRLayers')
gl = comp.nodes.new('CompositorNodeGlare')
gl.inputs['Type'].default_value = 'Fog Glow'
gl.inputs['Quality'].default_value = 'High'
gl.inputs['Threshold'].default_value = 0.8
gl.inputs['Strength'].default_value = 0.45
gl.inputs['Size'].default_value = 0.40
comp_out = comp.nodes.new('NodeGroupOutput')
comp.links.new(rl.outputs['Image'], gl.inputs['Image'])
comp.links.new(gl.outputs['Image'], comp_out.inputs['Image'])

# Collections keep the outliner useful when the museum piece is opened.
def make_collection(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c

MACHINE = make_collection('01_Clockwork')
PLANETS = make_collection('02_Planets')
FRAME = make_collection('03_Frame_and_Base')
LIGHTS = make_collection('04_Lighting')
CAMERAS = make_collection('05_Camera')


def move_to_collection(obj, collection):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    collection.objects.link(obj)
    return obj


def mesh_object(name, verts, faces, material=None, collection=MACHINE, smooth=False):
    mesh = bpy.data.meshes.new(name + '_Mesh')
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    # Consistent outward normals are important for the close-up metalwork.
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    if material is not None:
        mesh.materials.append(material)
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    return obj


def empty_object(name, location=(0, 0, 0), collection=MACHINE):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = 'PLAIN_AXES'
    obj.empty_display_size = 0.25
    obj.location = location
    collection.objects.link(obj)
    return obj


def add_bevel(obj, width, segments=2):
    if width <= 0:
        return
    mod = obj.modifiers.new('Soft machined edges', 'BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = math.radians(24)
    if hasattr(mod, 'harden_normals'):
        mod.harden_normals = True


def cylinder(name, radius, depth, location, material, collection=MACHINE,
             vertices=64, rotation=(0, 0, 0), bevel=0.0):
    verts = []
    for z in (-depth / 2.0, depth / 2.0):
        for i in range(vertices):
            a = TAU * i / vertices
            verts.append((radius * math.cos(a), radius * math.sin(a), z))
    faces = []
    for i in range(vertices):
        j = (i + 1) % vertices
        faces.append((i, j, vertices + j, vertices + i))
    faces.append(tuple(reversed(range(vertices))))
    faces.append(tuple(range(vertices, 2 * vertices)))
    obj = mesh_object(name, verts, faces, material, collection)
    obj.location = location
    obj.rotation_euler = rotation
    if bevel:
        add_bevel(obj, bevel)
    return obj


def annulus(name, outer, inner, depth, location, material, collection=MACHINE,
            segments=64, rotation=(0, 0, 0), bevel=0.0):
    verts = []
    # bottom outer, bottom inner, top outer, top inner
    for z, r in ((-depth / 2.0, outer), (-depth / 2.0, inner),
                 (depth / 2.0, outer), (depth / 2.0, inner)):
        for i in range(segments):
            a = TAU * i / segments
            verts.append((r * math.cos(a), r * math.sin(a), z))
    faces = []
    for i in range(segments):
        j = (i + 1) % segments
        bo_i, bo_j = i, j
        bi_i, bi_j = segments + i, segments + j
        to_i, to_j = 2 * segments + i, 2 * segments + j
        ti_i, ti_j = 3 * segments + i, 3 * segments + j
        faces.extend([
            (to_i, to_j, ti_j, ti_i),
            (bo_j, bo_i, bi_i, bi_j),
            (bo_i, bo_j, to_j, to_i),
            (bi_j, bi_i, ti_i, ti_j),
        ])
    obj = mesh_object(name, verts, faces, material, collection)
    obj.location = location
    obj.rotation_euler = rotation
    if bevel:
        add_bevel(obj, bevel)
    return obj


def box(name, dimensions, location, material, collection=MACHINE,
        rotation=(0, 0, 0), bevel=0.0):
    x, y, z = [d / 2.0 for d in dimensions]
    verts = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z),
             (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
             (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    obj = mesh_object(name, verts, faces, material, collection)
    obj.location = location
    obj.rotation_euler = rotation
    if bevel:
        add_bevel(obj, bevel)
    return obj


def beam(name, p1, p2, width, depth, material, collection=MACHINE, bevel=0.0):
    a = Vector(p1)
    b = Vector(p2)
    d = b - a
    length = d.length
    if length < 1e-7:
        return None
    angle = math.atan2(d.y, d.x)
    obj = box(name, (length, width, depth), (a + b) / 2.0, material,
              collection, rotation=(0, 0, angle), bevel=bevel)
    return obj


def torus(name, major, minor, location, material, collection=MACHINE,
          major_segments=96, minor_segments=10, rotation=(0, 0, 0)):
    verts = []
    faces = []
    for i in range(major_segments):
        u = TAU * i / major_segments
        for j in range(minor_segments):
            v = TAU * j / minor_segments
            r = major + minor * math.cos(v)
            verts.append((r * math.cos(u), r * math.sin(u), minor * math.sin(v)))
    for i in range(major_segments):
        ni = (i + 1) % major_segments
        for j in range(minor_segments):
            nj = (j + 1) % minor_segments
            faces.append((i * minor_segments + j,
                          ni * minor_segments + j,
                          ni * minor_segments + nj,
                          i * minor_segments + nj))
    obj = mesh_object(name, verts, faces, material, collection, smooth=True)
    obj.location = location
    obj.rotation_euler = rotation
    return obj


def sphere(name, radius, location, material, collection=PLANETS, segments=48, rings=24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings,
                                       radius=radius, location=location)
    obj = bpy.context.object
    obj.name = name
    move_to_collection(obj, collection)
    obj.data.materials.append(material)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def text_object(name, body, location, size, material, collection=FRAME,
                rotation=(0, 0, 0)):
    curve = bpy.data.curves.new(name + '_Font', type='FONT')
    curve.body = body
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    curve.size = size
    curve.extrude = 0.002
    curve.bevel_depth = 0.001
    obj = bpy.data.objects.new(name, curve)
    collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = rotation
    curve.materials.append(material)
    return obj


# -----------------------------------------------------------------------------
# Materials: all surface variation is made with shader nodes, no image files.
# -----------------------------------------------------------------------------

def principled_material(name, color, metallic=0.0, roughness=0.4):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bs = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bs.inputs['Base Color'].default_value = (*color, 1)
    bs.inputs['Metallic'].default_value = metallic
    bs.inputs['Roughness'].default_value = roughness
    nt.links.new(bs.outputs['BSDF'], out.inputs['Surface'])
    return mat, nt, bs


def brass_material():
    mat, nt, bs = principled_material('Brass | polished and aged', (0.55, 0.30, 0.07), 0.82, 0.38)
    if 'Specular IOR Level' in bs.inputs:
        bs.inputs['Specular IOR Level'].default_value = 0.25
    coord = nt.nodes.new('ShaderNodeTexCoord')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 5.0
    noise.inputs['Detail'].default_value = 4.0
    noise.inputs['Roughness'].default_value = 0.72
    nt.links.new(coord.outputs['Generated'], noise.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.18
    ramp.color_ramp.elements[0].color = (0.12, 0.045, 0.012, 1)
    ramp.color_ramp.elements[1].position = 0.82
    ramp.color_ramp.elements[1].color = (0.72, 0.43, 0.11, 1)
    e = ramp.color_ramp.elements.new(0.52)
    e.color = (0.38, 0.19, 0.045, 1)
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bs.inputs['Base Color'])
    fine = nt.nodes.new('ShaderNodeTexNoise')
    fine.inputs['Scale'].default_value = 95.0
    fine.inputs['Detail'].default_value = 2.0
    nt.links.new(coord.outputs['Generated'], fine.inputs['Vector'])
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.13
    bump.inputs['Distance'].default_value = 0.018
    nt.links.new(fine.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bs.inputs['Normal'])
    return mat


def steel_material():
    mat, nt, bs = principled_material('Steel | blued shafts', (0.20, 0.25, 0.30), 0.92, 0.22)
    coord = nt.nodes.new('ShaderNodeTexCoord')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 120.0
    nt.links.new(coord.outputs['Generated'], noise.inputs['Vector'])
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.08
    bump.inputs['Distance'].default_value = 0.008
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bs.inputs['Normal'])
    return mat


def wood_material():
    mat, nt, bs = principled_material('Walnut | dark turned base', (0.055, 0.018, 0.009), 0.0, 0.42)
    coord = nt.nodes.new('ShaderNodeTexCoord')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 3.8
    noise.inputs['Detail'].default_value = 5.0
    noise.inputs['Roughness'].default_value = 0.7
    nt.links.new(coord.outputs['Generated'], noise.inputs['Vector'])
    wave = nt.nodes.new('ShaderNodeTexWave')
    wave.wave_type = 'BANDS'
    wave.bands_direction = 'X'
    wave.inputs['Scale'].default_value = 5.0
    wave.inputs['Distortion'].default_value = 7.0
    wave.inputs['Detail'].default_value = 3.0
    nt.links.new(coord.outputs['Generated'], wave.inputs['Vector'])
    mix = nt.nodes.new('ShaderNodeMixRGB')
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Fac'].default_value = 0.38
    nt.links.new(noise.outputs['Fac'], mix.inputs[1])
    nt.links.new(wave.outputs['Color'], mix.inputs[2])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.012, 0.004, 0.002, 1)
    ramp.color_ramp.elements[1].color = (0.16, 0.055, 0.018, 1)
    e = ramp.color_ramp.elements.new(0.55)
    e.color = (0.065, 0.020, 0.008, 1)
    nt.links.new(mix.outputs['Color'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bs.inputs['Base Color'])
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.16
    bump.inputs['Distance'].default_value = 0.025
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bs.inputs['Normal'])
    if 'Coat Weight' in bs.inputs:
        bs.inputs['Coat Weight'].default_value = 0.08
    return mat


def planet_material(name, palette, banded=False, earth=False):
    mat, nt, bs = principled_material(name, palette[1], 0.0, 0.78)
    if 'Specular IOR Level' in bs.inputs:
        bs.inputs['Specular IOR Level'].default_value = 0.05
    coord = nt.nodes.new('ShaderNodeTexCoord')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 6.0 if not banded else 4.0
    noise.inputs['Detail'].default_value = 5.0
    noise.inputs['Roughness'].default_value = 0.68
    nt.links.new(coord.outputs['Generated'], noise.inputs['Vector'])
    source = noise.outputs['Fac']
    if banded:
        wave = nt.nodes.new('ShaderNodeTexWave')
        wave.wave_type = 'BANDS'
        wave.bands_direction = 'Z'
        wave.inputs['Scale'].default_value = 7.0
        wave.inputs['Distortion'].default_value = 1.8
        wave.inputs['Detail'].default_value = 3.0
        nt.links.new(coord.outputs['Generated'], wave.inputs['Vector'])
        mix = nt.nodes.new('ShaderNodeMixRGB')
        mix.blend_type = 'MIX'
        mix.inputs['Fac'].default_value = 0.65
        nt.links.new(noise.outputs['Fac'], mix.inputs[1])
        nt.links.new(wave.outputs['Color'], mix.inputs[2])
        source = mix.outputs['Color']
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    for i, col in enumerate(palette):
        if i == 0:
            ramp.color_ramp.elements[0].position = 0.12
            ramp.color_ramp.elements[0].color = (*col, 1)
        elif i == len(palette) - 1:
            ramp.color_ramp.elements[1].position = 0.88
            ramp.color_ramp.elements[1].color = (*col, 1)
        else:
            e = ramp.color_ramp.elements.new(0.12 + 0.76 * i / (len(palette) - 1))
            e.color = (*col, 1)
    nt.links.new(source, ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bs.inputs['Base Color'])
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.20 if earth else 0.12
    bump.inputs['Distance'].default_value = 0.035
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bs.inputs['Normal'])
    if 'Coat Weight' in bs.inputs:
        bs.inputs['Coat Weight'].default_value = 0.0
    return mat


def sun_material():
    mat = bpy.data.materials.new('Sun | living gold plasma')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    coord = nt.nodes.new('ShaderNodeTexCoord')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 7.0
    noise.inputs['Detail'].default_value = 4.0
    nt.links.new(coord.outputs['Generated'], noise.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (1.0, 0.055, 0.001, 1)
    ramp.color_ramp.elements[1].color = (1.0, 0.32, 0.015, 1)
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], em.inputs['Color'])
    em.inputs['Strength'].default_value = 1.2
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    return mat


BRASS = brass_material()
STEEL = steel_material()
WOOD = wood_material()
DARK = principled_material('Engraving | dark umber', (0.018, 0.009, 0.004), 0.35, 0.42)[0]
FLOOR_MAT = principled_material('Floor | charcoal', (0.012, 0.018, 0.026), 0.15, 0.48)[0]
SUN_MAT = sun_material()
PLANET_MATS = {
    'Mercury': planet_material('Mercury | cratered stone', [(0.055, 0.045, 0.040), (0.20, 0.16, 0.13), (0.42, 0.34, 0.25)]),
    'Venus': planet_material('Venus | ochre clouds', [(0.12, 0.035, 0.008), (0.48, 0.18, 0.025), (0.82, 0.48, 0.10)]),
    'Earth': planet_material('Earth | oceans and continents', [(0.005, 0.025, 0.12), (0.01, 0.10, 0.28), (0.04, 0.22, 0.08), (0.32, 0.25, 0.10)], earth=True),
    'Mars': planet_material('Mars | rust and dust', [(0.08, 0.012, 0.006), (0.32, 0.055, 0.015), (0.62, 0.18, 0.055)]),
    'Jupiter': planet_material('Jupiter | banded gas', [(0.10, 0.035, 0.015), (0.38, 0.16, 0.065), (0.68, 0.45, 0.22), (0.86, 0.68, 0.38)], banded=True),
    'Saturn': planet_material('Saturn | pale golden bands', [(0.12, 0.065, 0.025), (0.42, 0.25, 0.08), (0.76, 0.55, 0.25)], banded=True),
}
MOON_MAT = planet_material('Moon | grey regolith', [(0.08, 0.085, 0.09), (0.28, 0.29, 0.30), (0.55, 0.54, 0.50)])
RING_MAT = planet_material('Saturn rings | fine icy bands', [(0.16, 0.11, 0.065), (0.52, 0.40, 0.24), (0.86, 0.73, 0.48)], banded=True)

# -----------------------------------------------------------------------------
# Animation helpers.  Blender 5 uses layered actions; support both APIs.
# -----------------------------------------------------------------------------

def action_fcurves(obj):
    if not obj.animation_data or not obj.animation_data.action:
        return []
    action = obj.animation_data.action
    if hasattr(action, 'fcurves'):
        return list(action.fcurves)
    curves = []
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                curves.extend(list(bag.fcurves))
    return curves


def set_interpolation(obj, mode='LINEAR'):
    for fc in action_fcurves(obj):
        for kp in fc.keyframe_points:
            kp.interpolation = mode
            if mode == 'BEZIER':
                kp.handle_left_type = 'AUTO_CLAMPED'
                kp.handle_right_type = 'AUTO_CLAMPED'


def animate_rotation(obj, phase, omega, end_frame=FRAME_END + 1):
    obj.rotation_mode = 'XYZ'
    obj.rotation_euler = (0, 0, phase)
    obj.keyframe_insert(data_path='rotation_euler', index=2, frame=1)
    obj.rotation_euler = (0, 0, phase + omega * (end_frame - 1))
    obj.keyframe_insert(data_path='rotation_euler', index=2, frame=end_frame)
    set_interpolation(obj, 'LINEAR')


def normalize_angle(a):
    return (a + math.pi) % TAU - math.pi


def driven_phase(driver, driver_teeth, driven_teeth, center_line):
    # Invariant for a tooth of the driver meeting a gap of the driven gear:
    # Na*(phi-theta_A) + Nb*(phi+pi-theta_B) = pi (mod 2pi).
    return normalize_angle(center_line + math.pi -
                           (math.pi - driver_teeth * (center_line - driver)) / driven_teeth)


def driver_phase(driven, driven_teeth, driver_teeth, center_line):
    # Solve the same invariant for the driver, given the driven orientation.
    return normalize_angle(center_line -
                           (math.pi - driven_teeth * (center_line + math.pi - driven)) / driver_teeth)


# -----------------------------------------------------------------------------
# Each branch has its own 16-tooth drive gear on the common Earth shaft.
# The input gears are staggered in height, so they can be large without
# colliding with one another.  Both pairs on a branch share a center distance.
# -----------------------------------------------------------------------------

DRIVE_TEETH = 16
COMMON_R = 4.5
branch_data = [
    dict(name='Mercury', NP=8, NI=92, NO=191, angle=20.0, z=3.65, z_in=1.25,
         orbit=0.80, size=0.16, initial=0.20),
    dict(name='Venus', NP=9, NI=199, NO=182, angle=92.0, z=4.50, z_in=1.55,
         orbit=1.20, size=0.24, initial=1.40),
    dict(name='Mars', NP=17, NI=200, NO=113, angle=164.0, z=5.35, z_in=1.85,
         orbit=2.00, size=0.20, initial=3.80),
    dict(name='Jupiter', NP=93, NI=200, NO=98, angle=236.0, z=6.20, z_in=2.15,
         orbit=2.50, size=0.34, initial=5.00, arm_offset=0.45),
    dict(name='Saturn', NP=172, NI=200, NO=73, angle=308.0, z=7.05, z_in=2.45,
         orbit=3.00, size=0.34, initial=0.80),
]
EARTH_Z = 2.33  # virtual sleeve datum; the Earth arm is at z + ARM_OFFSET
EARTH_ORBIT = 1.60
EARTH_SIZE = 0.28
EARTH_INITIAL = 2.60
ARM_OFFSET = 0.52
EARTH_TUBE_TOP = 3.47

# Fixed centers and modules.  Input and output gears on a branch are on one
# vertical shaft, so their common center distance is R.
for b in branch_data:
    b['phi'] = math.radians(b['angle'])
    b['R'] = COMMON_R
    b['x'] = b['R'] * math.cos(b['phi'])
    b['y'] = b['R'] * math.sin(b['phi'])
    b['ref_module'] = 2.0 * b['R'] / (DRIVE_TEETH + b['NI'])
    b['out_module'] = 2.0 * b['R'] / (b['NO'] + b['NP'])
    b['input_omega'] = -EARTH_OMEGA * DRIVE_TEETH / b['NI']
    b['planet_omega'] = -b['input_omega'] * b['NO'] / b['NP']
    b['actual_years'] = b['NI'] * b['NP'] / (DRIVE_TEETH * b['NO'])

# Gear records are filled before any mesh is made, which makes the phase
# calculation explicit and auditable.
gears = {}

def gear_record(name, teeth, module, x, y, z, omega, central=False, drive=False):
    gears[name] = dict(name=name, teeth=int(teeth), module=float(module),
                       x=float(x), y=float(y), z=float(z), omega=float(omega),
                       central=central, drive=drive, phase=0.0)

def drive_name(b):
    return 'Gear_Earth' if b['name'] == 'Mercury' else 'Gear_' + b['name'] + '_Drive'

for b in branch_data:
    gear_record(drive_name(b), DRIVE_TEETH, b['ref_module'], 0, 0, b['z_in'],
                EARTH_OMEGA, True, True)
for b in branch_data:
    n = b['name']
    gear_record('Gear_' + n + '_Input', b['NI'], b['ref_module'],
                b['x'], b['y'], b['z_in'], b['input_omega'])
    gear_record('Gear_' + n + '_Output', b['NO'], b['out_module'],
                b['x'], b['y'], b['z'], b['input_omega'])
    gear_record('Gear_' + n, b['NP'], b['out_module'],
                0, 0, b['z'], b['planet_omega'], True)

# Set the initial phases pair by pair.  Each central planet gear is the reference
# for its output gear; the branch's drive gear is the reference for its input.
for b in branch_data:
    n = b['name']
    drive = gears[drive_name(b)]
    inp = gears['Gear_' + n + '_Input']
    inp['phase'] = driven_phase(drive['phase'], DRIVE_TEETH, b['NI'], b['phi'])
    out = gears['Gear_' + n + '_Output']
    central = gears['Gear_' + n]
    center_line = normalize_angle(b['phi'] + math.pi)  # output center -> Sun
    out['phase'] = driver_phase(central['phase'], b['NP'], b['NO'], center_line)

# Verify the phase invariant and the exact pitch-center distances before making
# any geometry.  This catches a accidental change to the train at build time.
gear_pairs = []
for b in branch_data:
    n = b['name']
    gear_pairs.append([drive_name(b), 'Gear_' + n + '_Input'])
    gear_pairs.append(['Gear_' + n + '_Output', 'Gear_' + n])
for a_name, b_name in gear_pairs:
    a, b = gears[a_name], gears[b_name]
    phi = math.atan2(b['y'] - a['y'], b['x'] - a['x'])
    invariant = (a['teeth'] * (phi - a['phase']) +
                 b['teeth'] * (phi + math.pi - b['phase']))
    # The invariant is pi modulo 2pi, not necessarily pi itself.
    residual = (invariant - math.pi + math.pi) % TAU - math.pi
    assert abs(residual) < 1e-7, (a_name, b_name, residual)
    distance = math.hypot(b['x'] - a['x'], b['y'] - a['y'])
    required = a['module'] * (a['teeth'] + b['teeth']) / 2.0
    assert abs(distance - required) < 1e-7, (a_name, b_name, distance, required)
    assert abs(a['module'] - b['module']) < 1e-9
    assert abs(a['z'] - b['z']) < 1e-9
    assert abs(b['omega'] + a['omega'] * a['teeth'] / b['teeth']) < 1e-9

# -----------------------------------------------------------------------------
# Actual toothed gear meshes: toothed annulus, hub, and six spokes in one object.
# -----------------------------------------------------------------------------

def append_annulus_geometry(verts, faces, outer, inner, depth, segments=64,
                            outer_angles=None):
    start = len(verts)
    if outer_angles is None:
        outer_angles = [TAU * i / segments for i in range(segments)]
    count = len(outer_angles)
    for z, r in ((-depth / 2.0, outer), (-depth / 2.0, inner),
                 (depth / 2.0, outer), (depth / 2.0, inner)):
        for a in outer_angles:
            # The outer outline is supplied separately below for the rim.  This
            # branch is used for the circular hub only.
            verts.append((r * math.cos(a), r * math.sin(a), z))
    for i in range(count):
        j = (i + 1) % count
        bo_i, bo_j = start + i, start + j
        bi_i, bi_j = start + count + i, start + count + j
        to_i, to_j = start + 2 * count + i, start + 2 * count + j
        ti_i, ti_j = start + 3 * count + i, start + 3 * count + j
        faces.extend([(to_i, to_j, ti_j, ti_i), (bo_j, bo_i, bi_i, bi_j),
                      (bo_i, bo_j, to_j, to_i), (bi_j, bi_i, ti_i, ti_j)])


def append_toothed_rim(verts, faces, teeth, module, depth):
    rp = module * teeth / 2.0
    root = rp - 0.55 * module
    tip = rp + 0.32 * module
    inner = rp - 1.80 * module
    pitch = TAU / teeth
    angles = []
    radii = []
    for k in range(teeth):
        a = k * pitch
        # Seven stations per tooth.  The next tooth's first station is the
        # root midpoint, so there are no duplicate outline vertices.
        stations = [(-0.50, root), (-0.34, root), (-0.22, rp),
                    (-0.12, tip), (0.12, tip), (0.22, rp), (0.34, root)]
        for fraction, radius in stations:
            angles.append(a + fraction * pitch)
            radii.append(radius)
    count = len(angles)
    start = len(verts)
    # Bottom outer, bottom inner, top outer, top inner.
    for z, use_inner in ((-depth / 2.0, False), (-depth / 2.0, True),
                         (depth / 2.0, False), (depth / 2.0, True)):
        for a, r in zip(angles, radii):
            rr = inner if use_inner else r
            verts.append((rr * math.cos(a), rr * math.sin(a), z))
    for i in range(count):
        j = (i + 1) % count
        bo_i, bo_j = start + i, start + j
        bi_i, bi_j = start + count + i, start + count + j
        to_i, to_j = start + 2 * count + i, start + 2 * count + j
        ti_i, ti_j = start + 3 * count + i, start + 3 * count + j
        faces.extend([(to_i, to_j, ti_j, ti_i), (bo_j, bo_i, bi_i, bi_j),
                      (bo_i, bo_j, to_j, to_i), (bi_j, bi_i, ti_i, ti_j)])
    return rp, root, tip, inner


def append_box_geometry(verts, faces, center, angle, length, width, depth):
    start = len(verts)
    cx, cy, cz = center
    ca, sa = math.cos(angle), math.sin(angle)
    for z in (-depth / 2.0, depth / 2.0):
        for x, y in ((-length / 2, -width / 2), (length / 2, -width / 2),
                     (length / 2, width / 2), (-length / 2, width / 2)):
            verts.append((cx + ca * x - sa * y, cy + sa * x + ca * y, cz + z))
    faces.extend([tuple(start + i for i in f) for f in
                  [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
                   (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]])


def make_gear_object(rec):
    teeth = rec['teeth']
    module = rec['module']
    rp = module * teeth / 2.0
    thickness = max(0.040, min(0.140, module * 1.40))
    verts, faces = [], []
    rp, root, tip, rim_inner = append_toothed_rim(verts, faces, teeth, module, thickness)
    # Drive gears mount on the hollow Earth shaft; planet gears use short sleeves.
    if rec.get('drive'):
        hub = min(0.20, max(0.14, rp * 0.30))
        bore = 0.065
    elif rec['central']:
        hub = min(0.34, max(0.27, rp * 0.25))
        bore = 0.14
    else:
        hub = min(max(0.065, rp * 0.12), 0.42, rim_inner * 0.42)
        bore = max(0.022, min(0.040, hub * 0.45))
    hub = max(hub, bore + 0.025)
    if hub >= rim_inner * 0.75:
        hub = rim_inner * 0.65
        bore = min(bore, hub * 0.45)
    append_annulus_geometry(verts, faces, hub, bore, thickness, segments=64)
    spoke_count = 6 if rp > 0.42 else 5
    spoke_width = max(0.022, min(0.085, rp * 0.075))
    spoke_start = hub * 0.82
    # Keep the spoke inside the toothed rim; overshooting the pitch circle
    # would make a spoke collide with the mating gear.
    spoke_end = rim_inner + 0.20 * module
    for k in range(spoke_count):
        a = TAU * k / spoke_count
        length = max(0.01, spoke_end - spoke_start)
        mid = (spoke_start + spoke_end) / 2.0
        append_box_geometry(verts, faces, (mid * math.cos(a), mid * math.sin(a), 0),
                            a, length, spoke_width, thickness * 0.82)
    obj = mesh_object(rec['name'], verts, faces, BRASS, MACHINE)
    obj.location = (rec['x'], rec['y'], rec['z'])
    obj['teeth'] = int(teeth)
    obj['module'] = float(module)
    obj['pitch_diameter'] = float(2.0 * rp)
    obj['tooth_clearance'] = float(0.23 * module)
    obj['shaft_role'] = ('Earth drive shaft' if rec.get('drive') else
                         'central planet shaft' if rec['central'] else 'compound layshaft')
    add_bevel(obj, min(0.012, module * 0.12, thickness * 0.18), segments=2)
    animate_rotation(obj, rec['phase'], rec['omega'])
    return obj


gear_objects = {name: make_gear_object(rec) for name, rec in gears.items()}

# -----------------------------------------------------------------------------
# Base, turned edge, engraved dials, and the open frame.
# -----------------------------------------------------------------------------

# Floor and stacked wood profile.
box('Floor', (200, 200, 0.02), (0, 0, -0.13), FLOOR_MAT, FRAME)
cylinder('Base_Lower_Turned_Edge', 10.20, 0.18, (0, 0, -0.03), WOOD, FRAME, 128, bevel=0.035)
cylinder('Base_Main_Walnut', 9.95, 0.28, (0, 0, 0.20), WOOD, FRAME, 128, bevel=0.045)
cylinder('Base_Top_Walnut', 9.65, 0.10, (0, 0, 0.39), WOOD, FRAME, 128, bevel=0.025)
torus('Base_Brass_Inlay_Lower', 10.10, 0.025, (0, 0, 0.07), BRASS, FRAME, 128, 10)
torus('Base_Brass_Inlay_Upper', 9.80, 0.045, (0, 0, 0.34), BRASS, FRAME, 128, 10)
torus('Base_Turned_Roundover', 10.15, 0.10, (0, 0, -0.01), WOOD, FRAME, 128, 12)

# Engraved concentric rings and individual tick marks on the top of the base.
for ring_index, radius in enumerate((0.8, 1.9, 3.2, 4.8, 6.5, 8.3)):
    torus('Engraved_Ring_%02d' % ring_index, radius, 0.022,
          (0, 0, BASE_TOP + 0.012), BRASS if ring_index % 2 == 0 else DARK,
          FRAME, 128, 8)
    tick_count = 24 if ring_index < 4 else 36
    for k in range(tick_count):
        a = TAU * k / tick_count
        r = radius + 0.10
        tick = box('Dial_Tick_%02d_%02d' % (ring_index, k),
                   (0.14 if k % 6 == 0 else 0.075, 0.018, 0.012),
                   (r * math.cos(a), r * math.sin(a), BASE_TOP + 0.022),
                   DARK, FRAME, rotation=(0, 0, a), bevel=0.003)

# Planet names are engraved into the wooden dial, not floating labels.
label_data = [('MERCURY', 1.3, 20), ('VENUS', 2.0, 80), ('EARTH', 2.8, 140),
              ('MARS', 3.7, 200), ('JUPITER', 4.8, 260), ('SATURN', 6.0, 320)]
for body, radius, degrees in label_data:
    a = math.radians(degrees)
    text_object('Dial_Label_' + body, body,
                (radius * math.cos(a), radius * math.sin(a), BASE_TOP + 0.035),
                0.18, BRASS, FRAME, rotation=(0, 0, a - math.pi / 2))

# Six outer posts make an open, readable frame.
bracket_angles = [56.0, 128.0, 200.0, 272.0]
for i, degrees in enumerate(bracket_angles):
    a = math.radians(degrees)
    x, y = FRAME_RADIUS * math.cos(a), FRAME_RADIUS * math.sin(a)
    cylinder('Frame_Post_%02d' % i, 0.045, 7.85, (x, y, 4.38), DARK, FRAME,
             48, bevel=0.006)
    cylinder('Frame_Post_Foot_%02d' % i, 0.14, 0.10, (x, y, BASE_TOP + 0.05),
             BRASS, FRAME, 48, bevel=0.010)
    cylinder('Frame_Post_Cap_%02d' % i, 0.09, 0.08, (x, y, 8.43),
             BRASS, FRAME, 48, bevel=0.008)
    # A screw at each foot.
    cylinder('Frame_Screw_%02d' % i, 0.055, 0.025,
             (x, y, BASE_TOP + 0.115), STEEL, FRAME, 32)

# No lower ring: the turned wooden edge is the visual base and the camera has
# an unobstructed view of the input gears.
# The open top is intentionally left unobstructed; the six posts and
# radial bearing brackets are enough to read as a rigid museum frame.

# -----------------------------------------------------------------------------
# Central Sun, its column, and the six short coaxial sleeves/bearings.
# -----------------------------------------------------------------------------

column_top = 8.20
cylinder('Sun_Support_Column', 0.040, column_top - BASE_TOP,
         (0, 0, (column_top + BASE_TOP) / 2), STEEL, MACHINE, 48, bevel=0.004)
# The hollow Earth shaft turns around the static column.  All five drive gears,
# the Earth sleeve, the lower crank sleeve, and the crank share this omega.
earth_tube = annulus('Earth_Drive_Tube', 0.080, 0.050, EARTH_TUBE_TOP - BASE_TOP,
                     (0, 0, (EARTH_TUBE_TOP + BASE_TOP) / 2), STEEL, MACHINE, 64, bevel=0.004)
animate_rotation(earth_tube, 0.0, EARTH_OMEGA)
sphere('Sun', 0.50, (0, 0, 8.65), SUN_MAT, PLANETS, 64, 32)
torus('Sun_Corona_Ring', 0.57, 0.018, (0, 0, 8.65), SUN_MAT, PLANETS, 96, 8)

# Fixed bearings for the five Earth-shaft drive gears.  Their brackets are
# offset from every external layshaft and sit between staggered gear levels.
drive_bracket_angles = [56.0, 128.0, 200.0, 272.0, 56.0]
for i, b in enumerate(branch_data):
    name = b['name']
    bearing_z = b['z_in'] - 0.16
    annulus('Drive_Bearing_' + name, 0.14, 0.085, 0.06,
            (0, 0, bearing_z), STEEL, FRAME, 48, bevel=0.005)
    a = math.radians(drive_bracket_angles[i])
    beam('Drive_Bearing_Bracket_' + name,
         (0.14 * math.cos(a), 0.14 * math.sin(a), bearing_z),
         (FRAME_RADIUS * math.cos(a), FRAME_RADIUS * math.sin(a), bearing_z),
         0.035, 0.035, DARK, FRAME, 0.005)
    cylinder('Drive_Bearing_Screw_' + name, 0.050, 0.025,
             (FRAME_RADIUS * math.cos(a), FRAME_RADIUS * math.sin(a), bearing_z + 0.05),
             STEEL, FRAME, 32)

# Each planet sleeve is short and independent.  Earth has a taller sleeve above
# the staggered drive gears; its arm is at EARTH_Z + ARM_OFFSET = 2.85.
sleeve_specs = [('Earth', EARTH_Z, EARTH_OMEGA, EARTH_INITIAL)]
sleeve_specs += [(b['name'], b['z'], b['planet_omega'], b['initial']) for b in branch_data]
bracket_for_planet = {'Earth': 56.0, 'Mercury': 128.0, 'Venus': 200.0,
                      'Mars': 272.0, 'Jupiter': 56.0, 'Saturn': 128.0}
for name, z, omega, initial in sleeve_specs:
    orbit = empty_object('Orbit_' + name, (0, 0, 0), PLANETS)
    animate_rotation(orbit, 0.0, omega)
    if name == 'Earth':
        sleeve = annulus('Sleeve_Earth', 0.24, 0.075, 0.87,
                         (0, 0, 3.035), STEEL, MACHINE, 64, bevel=0.006)
        bearing_z = 2.58
    else:
        # Sleeve runs from z-.25 to z+.62; the arm is at z+.52.
        sleeve = annulus('Sleeve_' + name, 0.24, 0.13, 0.87,
                         (0, 0, z + 0.185), STEEL, MACHINE, 64, bevel=0.008)
        bearing_z = z - 0.18
    sleeve.parent = orbit
    annulus('Bearing_' + name, 0.32, 0.245, 0.08,
            (0, 0, bearing_z), STEEL, FRAME, 64, bevel=0.008)
    a = math.radians(bracket_for_planet[name])
    beam('Bearing_Bracket_' + name,
         (0.30 * math.cos(a), 0.30 * math.sin(a), bearing_z),
         (FRAME_RADIUS * math.cos(a), FRAME_RADIUS * math.sin(a), bearing_z),
         0.040, 0.040, DARK, FRAME, 0.006)
    cylinder('Bearing_Bracket_Screw_' + name, 0.055, 0.025,
             (FRAME_RADIUS * math.cos(a), FRAME_RADIUS * math.sin(a), bearing_z + 0.05),
             STEEL, FRAME, 32)

# -----------------------------------------------------------------------------
# Planet arms and planets.  Planet locations are keyed on every frame so both
# world-position and object-rotation measurements see the same steady angular
# velocity, without any dependence on driver auto-execution.
# -----------------------------------------------------------------------------

def keyed_planet_orbit(obj, radius, initial, z, omega):
    obj.rotation_mode = 'XYZ'
    for f in range(1, FRAME_END + 2):
        t = f - 1
        a = initial + omega * t
        obj.location = (radius * math.cos(a), radius * math.sin(a), z)
        obj.rotation_euler = (0, 0, a)
        obj.keyframe_insert(data_path='location', index=0, frame=f)
        obj.keyframe_insert(data_path='location', index=1, frame=f)
        obj.keyframe_insert(data_path='rotation_euler', index=2, frame=f)
    set_interpolation(obj, 'LINEAR')


def make_planet_arm(name, radius, size, initial, z, omega):
    orbit = bpy.data.objects['Orbit_' + name]
    a = initial
    # The arm ends inside the planet sphere, making a real mechanical attachment.
    p1 = (0.20 * math.cos(a), 0.20 * math.sin(a), z)
    p2 = ((radius - size * 0.25) * math.cos(a),
          (radius - size * 0.25) * math.sin(a), z)
    arm = beam('Arm_' + name, p1, p2, 0.070, 0.065, STEEL, PLANETS, 0.012)
    arm.parent = orbit
    # Opposite counterweight and its small brass bob.
    q1 = (0.20 * math.cos(a), 0.20 * math.sin(a), z)
    q2 = (-0.38 * math.cos(a), -0.38 * math.sin(a), z)
    counter = beam('Counterweight_Arm_' + name, q1, q2, 0.055, 0.055, BRASS, PLANETS, 0.008)
    counter.parent = orbit
    bob = sphere('Counterweight_Bob_' + name, 0.075,
                 (-0.43 * math.cos(a), -0.43 * math.sin(a), z), BRASS, PLANETS, 24, 12)
    bob.parent = orbit
    # A small collar at the planet end.
    collar = cylinder('Planet_Collar_' + name, size * 0.34, 0.075,
                      ((radius - size * 0.10) * math.cos(a),
                       (radius - size * 0.10) * math.sin(a), z),
                      BRASS, PLANETS, 32, bevel=0.008)
    collar.parent = orbit


planet_objects = {}
# Earth is on the crank shaft; the other five are on the gear-driven shafts.
planet_objects['Earth'] = sphere('Planet_Earth', EARTH_SIZE,
                                 (EARTH_ORBIT * math.cos(EARTH_INITIAL),
                                  EARTH_ORBIT * math.sin(EARTH_INITIAL), EARTH_Z + ARM_OFFSET),
                                 PLANET_MATS['Earth'])
keyed_planet_orbit(planet_objects['Earth'], EARTH_ORBIT, EARTH_INITIAL,
                   EARTH_Z + ARM_OFFSET, EARTH_OMEGA)
make_planet_arm('Earth', EARTH_ORBIT, EARTH_SIZE, EARTH_INITIAL,
                EARTH_Z + ARM_OFFSET, EARTH_OMEGA)
for b in branch_data:
    name = b['name']
    z = b['z'] + b.get('arm_offset', ARM_OFFSET)
    obj = sphere('Planet_' + name, b['size'],
                 (b['orbit'] * math.cos(b['initial']), b['orbit'] * math.sin(b['initial']), z),
                 PLANET_MATS[name])
    keyed_planet_orbit(obj, b['orbit'], b['initial'], z, b['planet_omega'])
    make_planet_arm(name, b['orbit'], b['size'], b['initial'], z, b['planet_omega'])
    obj['period_earth_years'] = float(b['actual_years'])
    obj['requested_period_earth_years'] = float({'Mercury': 0.2408, 'Venus': 0.6152,
                                                  'Mars': 1.8808, 'Jupiter': 11.862,
                                                  'Saturn': 29.457}[name])
    obj['orbit_radius'] = float(b['orbit'])
planet_objects['Earth']['period_earth_years'] = 1.0
planet_objects['Earth']['requested_period_earth_years'] = 1.0
planet_objects['Earth']['orbit_radius'] = EARTH_ORBIT

# Saturn's rings are real annular meshes with a slight tilt, parented to the
# planet's orbiting arm so they follow it without introducing another shaft.
saturn = branch_data[-1]
saturn_z = saturn['z'] + saturn.get('arm_offset', ARM_OFFSET)
ring_inner = saturn['size'] * 1.22
ring_outer = 0.62
ring = annulus('Saturn_Rings', ring_outer, ring_inner, 0.018,
               (saturn['orbit'] * math.cos(saturn['initial']),
                saturn['orbit'] * math.sin(saturn['initial']), saturn_z),
               RING_MAT, PLANETS, 128, rotation=(math.radians(24), math.radians(-12), saturn['initial']),
               bevel=0.004)
# The ring object is keyed with the planet's center and orientation.  Its local
# annulus is in XY, so keyframe its world transform on every frame.
for f in range(1, FRAME_END + 2):
    t = f - 1
    a = saturn['initial'] + saturn['planet_omega'] * t
    ring.location = (saturn['orbit'] * math.cos(a), saturn['orbit'] * math.sin(a), saturn_z)
    ring.rotation_euler = (math.radians(24), math.radians(-12), a)
    ring.keyframe_insert(data_path='location', frame=f)
    ring.keyframe_insert(data_path='rotation_euler', frame=f)
set_interpolation(ring, 'LINEAR')
# A second narrow ring gives the characteristic separated ring bands.
ring2 = annulus('Saturn_Rings_Outer_Band', 0.68, 0.64, 0.012,
                (0, 0, 0), RING_MAT, PLANETS, 128,
                rotation=(math.radians(24), math.radians(-12), 0), bevel=0.003)
# Parent the second band to the first ring; its local transform is relative to
# the already animated ring, avoiding a second set of location keys.
ring2.parent = ring
ring2.location = (0, 0, 0)
ring2.rotation_euler = (0, 0, 0)

# -----------------------------------------------------------------------------
# External compound shafts, base bearings, and the hand crank.
# -----------------------------------------------------------------------------

for b in branch_data:
    name = b['name']
    x, y = b['x'], b['y']
    top = b['z'] + 0.12
    rod = cylinder('Shaft_' + name + '_External', 0.040, top - BASE_TOP,
                   (x, y, (top + BASE_TOP) / 2), STEEL, MACHINE, 40, bevel=0.005)
    animate_rotation(rod, 0.0, b['input_omega'])
    cylinder('Base_Flange_' + name, 0.22, 0.06, (x, y, BASE_TOP + 0.03),
             BRASS, FRAME, 48, bevel=0.010)
    annulus('Base_Bearing_' + name, 0.13, 0.045, 0.16,
            (x, y, BASE_TOP + 0.12), STEEL, FRAME, 48, bevel=0.008)
    # A fixed collar below the input gear is held by a thin frame bracket.
    collar_z = b['z_in'] - 0.18
    annulus('Input_Collar_' + name, 0.11, 0.045, 0.07,
            (x, y, collar_z), STEEL, FRAME, 48, bevel=0.006)
    a = b['phi'] + math.pi / 2
    beam('Collar_Strut_' + name,
         (FRAME_RADIUS * math.cos(a), FRAME_RADIUS * math.sin(a), collar_z),
         (x, y, collar_z), 0.035, 0.035, BRASS, FRAME, 0.005)
    cylinder('Shaft_Top_Cap_' + name, 0.065, 0.055, (x, y, top),
             BRASS, MACHINE, 32, bevel=0.006)
    for k in range(3):
        a2 = TAU * k / 3
        cylinder('Flange_Screw_%s_%d' % (name, k), 0.025, 0.018,
                 (x + 0.17 * math.cos(a2), y + 0.17 * math.sin(a2), BASE_TOP + 0.075),
                 STEEL, FRAME, 24)

# Earth lower sleeve connects the crank to the Earth gear sleeve.
annulus('Crank_Lower_Sleeve', 0.24, 0.075, 0.56, (0, 0, 0.72), STEEL, MACHINE, 64, bevel=0.006)
# The lower sleeve and crank have the same Earth angular velocity.  Key the
# sleeve as well as the orbit empty so the shaft is visibly one piece.
animate_rotation(bpy.data.objects['Crank_Lower_Sleeve'], 0.0, EARTH_OMEGA)

# Crank mesh is built around its own origin on the vertical Earth axis.
crank_verts, crank_faces = [], []
append_annulus_geometry(crank_verts, crank_faces, 0.34, 0.065, 0.10, segments=64)
append_box_geometry(crank_verts, crank_faces, (0.72, 0, 0), 0, 0.90, 0.10, 0.09)
# Grip is a separate disconnected component in the same Crank mesh, oriented
# vertically at the end of the radial handle.
append_box_geometry(crank_verts, crank_faces, (1.17, 0, 0.12), 0, 0.10, 0.10, 0.36)
crank = mesh_object('Crank', crank_verts, crank_faces, BRASS, MACHINE)
crank.location = (0, 0, 0.68)
add_bevel(crank, 0.012, 2)
animate_rotation(crank, 0.0, EARTH_OMEGA)
crank['function'] = 'hand crank driving Gear_Earth and Planet_Earth'
# A dark grip sleeve makes the handhold readable in the film.
grip = cylinder('Crank_Grip', 0.065, 0.30, (1.17, 0, 0.80), STEEL, MACHINE, 32, bevel=0.008)
animate_rotation(grip, 0.0, EARTH_OMEGA)
# The grip is at radius 1.17; animate its location around the crank axis too.
for f in range(1, FRAME_END + 2):
    a = EARTH_OMEGA * (f - 1)
    grip.location = (1.17 * math.cos(a), 1.17 * math.sin(a), 0.80)
    grip.keyframe_insert(data_path='location', index=0, frame=f)
    grip.keyframe_insert(data_path='location', index=1, frame=f)
set_interpolation(grip, 'LINEAR')

# -----------------------------------------------------------------------------
# Moon: its position relative to Earth is exactly 13.37 Earth revolutions per
# Earth year.  A keyed slender arm keeps the Moon visibly attached to Earth.
# -----------------------------------------------------------------------------

moon = sphere('Moon', 0.085, (0, 0, 0), MOON_MAT, PLANETS, 32, 16)
moon['relative_revolutions_per_earth_year'] = 13.37
moon_omega = 13.37 * EARTH_OMEGA
moon_initial = 0.30
moon_radius = 0.48
moon_arm = box('Moon_Arm', (1.0, 0.025, 0.025), (0, 0, 0), STEEL, PLANETS, bevel=0.005)
for f in range(1, FRAME_END + 2):
    t = f - 1
    ea = EARTH_INITIAL + EARTH_OMEGA * t
    ex, ey = EARTH_ORBIT * math.cos(ea), EARTH_ORBIT * math.sin(ea)
    ma = moon_initial + moon_omega * t
    mx = ex + moon_radius * math.cos(ma)
    my = ey + moon_radius * math.sin(ma)
    mz = EARTH_Z + ARM_OFFSET
    moon.location = (mx, my, mz)
    moon.rotation_euler = (0, 0, ma)
    moon.keyframe_insert(data_path='location', index=0, frame=f)
    moon.keyframe_insert(data_path='location', index=1, frame=f)
    moon.keyframe_insert(data_path='rotation_euler', index=2, frame=f)
    moon_arm.location = ((ex + mx) / 2, (ey + my) / 2, mz)
    moon_arm.rotation_euler = (0, 0, ma)
    moon_arm.scale = (moon_radius, 1, 1)
    moon_arm.keyframe_insert(data_path='location', index=0, frame=f)
    moon_arm.keyframe_insert(data_path='location', index=1, frame=f)
    moon_arm.keyframe_insert(data_path='rotation_euler', index=2, frame=f)
    moon_arm.keyframe_insert(data_path='scale', index=0, frame=f)
set_interpolation(moon, 'LINEAR')
set_interpolation(moon_arm, 'LINEAR')

# -----------------------------------------------------------------------------
# Shaft metadata and the mechanical graph.
# -----------------------------------------------------------------------------

shafts = [
    ['Gear_Earth', 'Gear_Venus_Drive', 'Gear_Mars_Drive', 'Gear_Jupiter_Drive',
     'Gear_Saturn_Drive', 'Earth_Drive_Tube', 'Crank_Lower_Sleeve', 'Sleeve_Earth',
     'Planet_Earth', 'Crank'],
    ['Gear_Mercury_Input', 'Gear_Mercury_Output', 'Shaft_Mercury_External'],
    ['Gear_Mercury', 'Sleeve_Mercury', 'Planet_Mercury'],
    ['Gear_Venus_Input', 'Gear_Venus_Output', 'Shaft_Venus_External'],
    ['Gear_Venus', 'Sleeve_Venus', 'Planet_Venus'],
    ['Gear_Mars_Input', 'Gear_Mars_Output', 'Shaft_Mars_External'],
    ['Gear_Mars', 'Sleeve_Mars', 'Planet_Mars'],
    ['Gear_Jupiter_Input', 'Gear_Jupiter_Output', 'Shaft_Jupiter_External'],
    ['Gear_Jupiter', 'Sleeve_Jupiter', 'Planet_Jupiter'],
    ['Gear_Saturn_Input', 'Gear_Saturn_Output', 'Shaft_Saturn_External'],
    ['Gear_Saturn', 'Sleeve_Saturn', 'Planet_Saturn'],
]
scene['gear_pairs'] = json.dumps(gear_pairs)
scene['shafts'] = json.dumps(shafts)
scene['earth_period_frames'] = EARTH_PERIOD
scene['mechanism'] = 'Five coaxial 16T drive gears; five staggered two-mesh compound branches; 20 toothed gears'
scene['moon_relative_rate'] = 13.37

# Check graph connectivity from the crank through both kinds of edges.
adj = {}
def connect(a, b):
    adj.setdefault(a, set()).add(b)
    adj.setdefault(b, set()).add(a)
for a, b in gear_pairs:
    connect(a, b)
for group in shafts:
    for a in group:
        for b in group:
            if a != b:
                connect(a, b)
seen = {'Crank'}
stack = ['Crank']
while stack:
    a = stack.pop()
    for b in adj.get(a, ()):
        if b not in seen:
            seen.add(b)
            stack.append(b)
for name in ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn']:
    assert 'Planet_' + name in seen, name

# -----------------------------------------------------------------------------
# Lighting and a smooth camera move from gear detail to the complete machine.
# -----------------------------------------------------------------------------

world = bpy.data.worlds.new('Midnight museum world') if not bpy.data.worlds else bpy.data.worlds[0]
scene.world = world
world.use_nodes = True
wn = world.node_tree
wn.nodes.clear()
wout = wn.nodes.new('ShaderNodeOutputWorld')
bg = wn.nodes.new('ShaderNodeBackground')
bg.inputs['Color'].default_value = (0.012, 0.022, 0.045, 1)
bg.inputs['Strength'].default_value = 0.18
wn.links.new(bg.outputs['Background'], wout.inputs['Surface'])


def point_at(obj, target):
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()


def area_light(name, location, energy, color, size, target=(0, 0, 2.5)):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy = energy
    data.color = color
    data.shape = 'DISK'
    data.size = size
    data.use_shadow = not ('Fill' in name or 'Top' in name or 'Low' in name)
    obj = bpy.data.objects.new(name, data)
    LIGHTS.objects.link(obj)
    obj.location = location
    point_at(obj, target)
    return obj

area_light('Key | warm softbox', (7, 9, 13), 1560, (1.0, 0.82, 0.65), 7.0)
area_light('Fill | cool museum bounce', (-8, 3, 8), 845, (0.42, 0.62, 1.0), 8.0)
area_light('Rim | amber edge', (2, -9, 12), 1300, (1.0, 0.55, 0.28), 6.0)
area_light('Top | brass highlights', (0, 0, 16), 845, (1.0, 0.88, 0.68), 5.0)
area_light('Low | warm bounce', (0, -8, 4), 650, (1.0, 0.58, 0.28), 6.0, target=(0, 0, 2.0))

sun_data = bpy.data.lights.new('Sun | practical light', 'POINT')
sun_data.energy = 180
sun_data.color = (1.0, 0.30, 0.060)
sun_data.shadow_soft_size = 0.85
sun_light = bpy.data.objects.new('Sun | practical light', sun_data)
LIGHTS.objects.link(sun_light)
sun_light.location = (0, 0, 8.65)

# Camera target and camera have matching smooth keys.  Track To keeps the move
# pointed at the mechanism throughout the shot.
target = empty_object('Camera_Target', (0, 0, 2.0), CAMERAS)
for f, loc in [(1, (0, 0, 2.0)), (60, (0, 0, 3.8)),
               (240, (0, 0, 4.0)), (480, (0, 0, 4.2))]:
    target.location = loc
    target.keyframe_insert(data_path='location', frame=f)
set_interpolation(target, 'BEZIER')

cam_data = bpy.data.cameras.new('Orrery_Camera')
cam = bpy.data.objects.new('Orrery_Camera', cam_data)
CAMERAS.objects.link(cam)
scene.camera = cam
cam_data.lens = 45
cam_data.sensor_width = 36
cam_data.clip_start = 0.05
cam_data.clip_end = 250
cam_data.dof.use_dof = True
cam_data.dof.focus_object = target
cam_data.dof.aperture_fstop = 11.0
for f, loc in [(1, (9.40, 3.42, 6.0)), (60, (30.85, 11.23, 20.0)),
               (240, (31.96, 11.63, 21.0)), (480, (35.71, 12.99, 24.0))]:
    cam.location = loc
    cam.keyframe_insert(data_path='location', frame=f)
set_interpolation(cam, 'BEZIER')
track = cam.constraints.new('TRACK_TO')
track.target = target
track.track_axis = 'TRACK_NEGATIVE_Z'
track.up_axis = 'UP_Y'

# A little internal documentation is useful when the blend is opened later.
notes = bpy.data.texts.new('ORRERY_MECHANISM.txt')
notes.write('Clockwork orrery\n'
            'Earth: 240 frames per revolution, anticlockwise from above.\n'
            'Gear pairs and shafts are JSON custom properties on the scene.\n'
            'All gear meshes are generated with the stated tooth count; no external assets.\n'
            'The Moon is keyed relative to Earth at 13.37 revolutions per Earth year.\n')

# Finish on the poster frame, save the editable scene, then render the requested
# still next to this script.  No external files or downloads are used.
scene.frame_set(60)
bpy.context.view_layer.update()
print('ORRERY: gears=%d pairs=%d shafts=%d' % (len(gear_objects), len(gear_pairs), len(shafts)))
for b in branch_data:
    print('ORRERY: %s period=%.9f Earth years (requested %.9f)' %
          (b['name'], b['actual_years'], b['requested_period_earth_years'] if 'requested_period_earth_years' in b else
           {'Mercury': 0.2408, 'Venus': 0.6152, 'Mars': 1.8808, 'Jupiter': 11.862, 'Saturn': 29.457}[b['name']]))
bpy.ops.wm.save_as_mainfile(filepath=str(OUT_DIR / 'orrery.blend'))
bpy.ops.render.render(write_still=True)
print('ORRERY: saved', OUT_DIR / 'orrery.blend', 'and', OUT_DIR / 'still.png')
