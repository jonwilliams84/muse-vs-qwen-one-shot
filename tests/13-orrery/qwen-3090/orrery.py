# orrery.py — Brass clockwork orrery (Blender 5.3, headless)
# One Crank drives a lay shaft; six lay gears mesh six concentric tube gears on
# the central axis; each tube gear carries one planet arm. Renders still.png at
# frame 60 and saves orrery.blend with the full 480-frame animation.
import bpy, bmesh, math, json, time, os
from mathutils import Vector, Matrix

T0 = time.time()
WORKDIR = os.path.dirname(os.path.abspath(__file__))
def log(msg):
    print(f"[{time.time()-T0:7.2f}s] {msg}", flush=True)

# ---------------------------------------------------------------- scene reset
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.lights,
             bpy.data.cameras, bpy.data.curves, bpy.data.actions):
    for b in list(coll):
        if b.users == 0:
            coll.remove(b)

scene = bpy.context.scene
scene.frame_start = 1
scene.frame_end = 480
scene.render.fps = 24
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = 1920
scene.render.resolution_y = 1080
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGB'
scene.render.image_settings.compression = 15

# ---------------------------------------------------------------- constants
F0, F1 = 1, 480
W_E = 2.0 * math.pi / 240.0          # Earth: exactly 240 frames/rev, CCW (+)
W_LAY = -W_E * (62.0 / 106.0)        # lay shaft (CW from above)
W_CRANK = -W_LAY * (40.0 / 20.0)     # crank (CCW from above)
D_LAY = 3.2                          # centre distance centre<->lay shaft
CRANK_POS = (3.2, -1.35)             # crank axis; 1.35 = m*(20+40)/2
N_CRANK, N_LAYDRIVE = 20, 40
M_CRANK = 0.045
CRANK_Z = 2.50                       # crank/lay-drive plane: top of lay shaft,
# clear of every lay gear (top 2.31) and of the Saturn arm (3.04+), so the
# hand crank reads as a winding stub above the lay tower
GEAR_TH = 0.22

# name, orbit_r, planet_r, arm_z, N_tube, N_lay, tube_r, phase_f1, rod_r
PLANETS = [
    ("Mercury", 2.00, 0.20, 6.35,  20, 142, 0.20, 0.0,     0.038),
    ("Venus",   2.95, 0.34, 5.70,  41, 114, 0.26, 2.4,     0.043),
    ("Earth",   3.90, 0.36, 5.05,  62, 106, 0.32, 4.4,     0.048),
    ("Mars",    5.00, 0.26, 4.40,  77,  70, 0.38, 1.0,     0.053),
    ("Jupiter", 6.20, 0.90, 3.75, 111,  16, 0.44, math.pi, 0.058),
    ("Saturn",  8.00, 0.72, 3.10, 155,   9, 0.50, 0.0,     0.063),
]
# gear heights ordered by tube radius (smallest tube lowest gear) so no tube
# ever crosses another gear's material band
GEAR_Z = {"Mercury": 0.45, "Venus": 0.80, "Earth": 1.15,
          "Mars": 1.50, "Jupiter": 1.85, "Saturn": 2.20}
# (n_holes, hole_radius, hole_circle_radius)
TUBE_HOLES = {"Mercury": (3, 0.045, 0.275), "Venus": (4, 0.13, 0.53),
              "Earth": (5, 0.21, 0.73), "Mars": (6, 0.30, 1.00),
              "Jupiter": (6, 0.50, 1.59), "Saturn": (8, 0.55, 1.74)}
LAY_HOLES = {"Mercury": (6, 0.60, 1.42), "Venus": (6, 0.55, 1.20),
             "Earth": (5, 0.48, 1.03), "Mars": (5, 0.38, 0.78),
             "Jupiter": (4, 0.07, 0.2175), "Saturn": (0, 0.0, 0.0)}
LAYDRIVE_HOLES = (4, 0.19, 0.47)
CRANK_HOLES = (4, 0.09, 0.23)

OMEGA = {p[0]: -W_LAY * (p[5] / p[4]) for p in PLANETS}   # tube speed, all >0

# tube pipe radii: inner = next-smaller tube outer + 0.005 (nested bearings)
TUBE_IN = {"Mercury": 0.115, "Venus": 0.205, "Earth": 0.265,
           "Mars": 0.325, "Jupiter": 0.385, "Saturn": 0.445}

# ---------------------------------------------------------------- materials
def make_mat(name, color, metallic=0.0, rough=0.5,
             emis=None, emis_str=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    node = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'),
                None)
    i = node.inputs
    def setv(nm, val):
        if nm in i:
            i[nm].default_value = val
    setv("Base Color", (*color, 1.0))
    setv("Metallic", metallic)
    setv("Roughness", rough)
    if emis is not None:
        setv("Emission Color", (*emis, 1.0))
        setv("Emission Strength", emis_str)
    if alpha < 1.0:
        setv("Alpha", alpha)
        try:
            mat.surface_render_method = 'BLENDED'
        except Exception:
            try:
                mat.blend_method = 'BLEND'
            except Exception:
                pass
    return mat

MAT_BRASS      = make_mat("Brass",      (0.83, 0.62, 0.24), 1.0, 0.28)
MAT_BRASS_DARK = make_mat("BrassDark", (0.55, 0.40, 0.15), 1.0, 0.42)
MAT_STEEL      = make_mat("Steel",      (0.62, 0.64, 0.68), 1.0, 0.32)
MAT_WOOD       = make_mat("WoodBase",   (0.16, 0.10, 0.062), 0.0, 0.42)
MAT_SUN        = make_mat("SunGlow",    (1.0, 0.80, 0.45),
                          emis=(1.0, 0.78, 0.45), emis_str=5.0)
MAT_RING       = make_mat("SaturnRing", (0.78, 0.70, 0.52), 0.1, 0.60)
PLANET_MATS = {}
for _c, _n in zip([(0.55, 0.52, 0.50), (0.85, 0.72, 0.45), (0.20, 0.42, 0.75),
                   (0.75, 0.32, 0.18), (0.82, 0.70, 0.55), (0.90, 0.80, 0.55)],
                  [p[0] for p in PLANETS]):
    PLANET_MATS[_n] = make_mat(f"PlanetMat_{_n}", _c, 0.0, 0.45)
PLANET_MATS["Moon"] = make_mat("MoonGray", (0.62, 0.62, 0.60), 0.0, 0.8)

def assign(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)

# ---------------------------------------------------------------- helpers
def new_obj(name, mesh, loc=(0, 0, 0)):
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(ob)
    ob.location = loc
    return ob

def cyl_mesh(name, r, z0, z1, segs=48):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs,
                          radius1=r, radius2=r, depth=(z1 - z0))
    bmesh.ops.translate(bm, verts=bm.verts[:], vec=(0.0, 0.0, (z0 + z1) / 2.0))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return me

def add_cyl(name, r, z0, z1, mat, loc=(0, 0, 0), segs=48):
    ob = new_obj(name, cyl_mesh(name, r, z0, z1, segs), loc)
    assign(ob, mat)
    for p in ob.data.polygons:
        p.use_smooth = abs(p.normal.z) < 0.5
    return ob

def add_pipe(name, r_in, r_out, z0, z1, mat, segs=64):
    bm = bmesh.new()
    cs, sn = math.cos, math.sin
    def ring(r, z):
        return [bm.verts.new((r * cs(2 * math.pi * k / segs),
                              r * sn(2 * math.pi * k / segs), z))
                for k in range(segs)]
    bot_o, bot_i = ring(r_out, z0), ring(r_in, z0)
    top_o, top_i = ring(r_out, z1), ring(r_in, z1)
    for k in range(segs):
        k2 = (k + 1) % segs
        bm.faces.new((bot_o[k], bot_o[k2], top_o[k2], top_o[k]))   # outer wall
        bm.faces.new((bot_i[k2], bot_i[k], top_i[k], top_i[k2]))   # inner wall
        bm.faces.new((bot_o[k], bot_i[k], bot_i[k2], bot_o[k2]))   # bottom
        bm.faces.new((top_o[k], top_o[k2], top_i[k2], top_i[k]))   # top
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = new_obj(name, me)
    assign(ob, mat)
    for p in ob.data.polygons:
        p.use_smooth = abs(p.normal.z) < 0.5
    return ob

def add_sphere(name, r, mat, loc, segs=32, rings=16):
    bm = bmesh.new()
    try:
        bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings,
                                  radius=r)
    except TypeError:
        bmesh.ops.create_uvsphere(bm, radius=r)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = new_obj(name, me, loc)
    assign(ob, mat)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob

def parent_keep(child, parent):
    child.parent = parent
    child.matrix_parent_inverse = Matrix.Identity(4)

def iter_fcurves(ob):
    """fcurves of an object's action (Blender 5.x slotted actions)."""
    ad = ob.animation_data
    if ad is None or ad.action is None:
        return []
    act = ad.action
    try:
        return list(act.fcurves)
    except Exception:
        pass
    out = []
    for layer in act.layers:
        for strip in layer.strips:
            for cb in strip.channelbags:
                out.extend(cb.fcurves)
    return out

# ---------------------------------------------------------------- gear gen
def gear_profile(N, m):
    rp = N * m / 2.0
    ra = rp + m            # addendum
    rd = rp - 1.25 * m     # dedendum
    P = 2.0 * math.pi / N
    a_tip = 0.14 * P       # tooth half-width at tip (backlash built in)
    a_root = 0.25 * P      # tooth half-width at root
    pts = []
    for k in range(N):
        th = k * P
        for (r, a) in ((rd, th - a_root), (ra, th - a_tip), (ra, th + a_tip),
                       (rd, th + a_root), (rd, th + P / 2.0)):
            pts.append((r * math.cos(a), r * math.sin(a)))
    return pts, rp, ra, rd

def build_gear(name, N, m, thick, bore_r, holes, loc, mat):
    """Flat spur gear; vertical axis through its own origin; tooth centred at
    local angle 0. holes=(n, hole_r, hole_circle_r)."""
    pts, rp, ra, rd = gear_profile(N, m)
    bm = bmesh.new()
    bv = [bm.verts.new((x, y, -thick / 2.0)) for (x, y) in pts]
    f = bm.faces.new(bv)
    res = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in res['geom']:
        if isinstance(v, bmesh.types.BMVert):
            v.co.z += thick
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = new_obj(name, me, loc)
    assign(ob, mat)

    # cutter: bore + lightening holes in one mesh
    cb = bmesh.new()
    def cut_cyl(r, cx, cy):
        ret = bmesh.ops.create_cone(cb, cap_ends=True, segments=24,
                                    radius1=r, radius2=r, depth=thick * 3.0)
        bmesh.ops.translate(cb, verts=ret['verts'], vec=(cx, cy, 0.0))
    cut_cyl(bore_r, 0.0, 0.0)
    n, hr, hcr = holes
    for k in range(n):
        a = 2.0 * math.pi * k / n + 0.3
        cut_cyl(hr, hcr * math.cos(a), hcr * math.sin(a))
    cme = bpy.data.meshes.new(name + "_cut")
    cb.to_mesh(cme)
    cb.free()
    cob = bpy.data.objects.new(name + "_cut", cme)
    bpy.context.collection.objects.link(cob)
    cob.location = loc
    mod = ob.modifiers.new("cut", 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.object = cob
    try:
        mod.solver = 'EXACT'
    except Exception:
        pass
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cob, do_unlink=True)

    # rounded edges
    bev = ob.modifiers.new("bev", 'BEVEL')
    bev.width = 0.004
    bev.segments = 2
    bev.limit_method = 'ANGLE'
    bev.angle_limit = math.radians(30)

    ob["teeth"] = int(N)
    ob["module"] = float(m)
    ob["pitch_radius"] = float(rp)
    return ob

# bores: tube gears clear their tube; lay gears clear the lay shaft
GEAR_BORES = {}
for p in PLANETS:
    GEAR_BORES["Gear_" + p[0]] = p[6] + 0.005
    GEAR_BORES["Gear_Lay" + p[0]] = 0.095
GEAR_BORES["Gear_LayDrive"] = 0.095
GEAR_BORES["Gear_Crank"] = 0.065

# ---------------------------------------------------------------- base
log("base")
add_cyl("Base", 9.3, -0.55, 0.0, MAT_WOOD, segs=128)
add_cyl("BaseRim", 9.34, -0.07, 0.005, MAT_BRASS_DARK, segs=128)
add_pipe("BaseHub", 0.115, 0.5, 0.0, 0.18, MAT_BRASS)
for p in PLANETS:
    add_pipe(f"OrbitLine_{p[0]}", p[1] - 0.03, p[1] + 0.03, 0.0, 0.025,
             MAT_BRASS, segs=160)
add_cyl("CentralArbor", 0.11, -0.2, 6.75, MAT_STEEL, segs=32)
log("base done")

# ---------------------------------------------------------------- gears
log("gears")
gear_objs = {}
for p in PLANETS:
    nm, orbit, pr, arm_z, nt, nl, tr, ph, rr = p
    m = 2.0 * D_LAY / (nt + nl)          # makes centre distance exactly D_LAY
    zg = GEAR_Z[nm]
    tg = build_gear(f"Gear_{nm}", nt, m, GEAR_TH,
                    GEAR_BORES[f"Gear_{nm}"], TUBE_HOLES[nm], (0.0, 0.0, zg),
                    MAT_BRASS)
    lg = build_gear(f"Gear_Lay{nm}", nl, m, GEAR_TH,
                    GEAR_BORES[f"Gear_Lay{nm}"], LAY_HOLES[nm],
                    (D_LAY, 0.0, zg), MAT_BRASS)
    gear_objs[f"Gear_{nm}"] = tg
    gear_objs[f"Gear_Lay{nm}"] = lg
    log(f"  {nm}: m={m:.5f} rp_t={nt*m/2:.3f} rp_l={nl*m/2:.3f} "
        f"T={2*math.pi/OMEGA[nm]:.1f}fr")

ld = build_gear("Gear_LayDrive", N_LAYDRIVE, M_CRANK, GEAR_TH,
                GEAR_BORES["Gear_LayDrive"], LAYDRIVE_HOLES,
                (D_LAY, 0.0, CRANK_Z), MAT_BRASS)
cg = build_gear("Gear_Crank", N_CRANK, M_CRANK, GEAR_TH,
                GEAR_BORES["Gear_Crank"], CRANK_HOLES,
                (CRANK_POS[0], CRANK_POS[1], CRANK_Z), MAT_BRASS)
gear_objs["Gear_LayDrive"] = ld
gear_objs["Gear_Crank"] = cg
log("gears done")

# ---------------------------------------------------------------- lay shaft
layshaft = add_cyl("LayShaft", 0.09, -0.05, 2.61, MAT_STEEL, segs=24)
layshaft.location = (D_LAY, 0.0, 0.0)
finial = add_cyl("LayFinial", 0.13, 2.61, 2.69, MAT_BRASS_DARK, segs=24)
finial.location = (D_LAY, 0.0, 0.0)
parent_keep(finial, layshaft)
finial.location = (0.0, 0.0, 0.0)

# lay gears + lay drive + finial become children of the lay shaft; constant
# local phases put a SPACE toward each tube gear (correct mesh phase)
for p in PLANETS:
    nm = p[0]
    lg = gear_objs[f"Gear_Lay{nm}"]
    parent_keep(lg, layshaft)
    lg.location = (0.0, 0.0, GEAR_Z[nm])
    lg.rotation_euler = (0.0, 0.0, math.pi - math.pi / p[5])
parent_keep(ld, layshaft)
ld.location = (0.0, 0.0, CRANK_Z)
ld.rotation_euler = (0.0, 0.0, -math.pi / 2.0)   # tooth toward crank (-y)

# ---------------------------------------------------------------- crank
crank = add_cyl("Crank", 0.06, 2.34, 2.82, MAT_STEEL, segs=20)
crank.location = (CRANK_POS[0], CRANK_POS[1], 0.0)
parent_keep(cg, crank)
cg.location = (0.0, 0.0, CRANK_Z)
cg.rotation_euler = (0.0, 0.0, math.pi / 2.0 - math.pi / N_CRANK)  # space

bar = add_cyl("CrankBar", 0.06, -0.475, 0.475, MAT_BRASS, segs=16)
bar.rotation_euler = (0.0, math.pi / 2.0, 0.0)   # axis along x
parent_keep(bar, crank)
bar.location = (0.45, 0.0, 2.70)

grip = add_cyl("CrankGrip", 0.07, 2.62, 2.78, MAT_WOOD, segs=16)
parent_keep(grip, crank)
grip.location = (0.80, 0.0, 0.0)
log("crank done")

# ---------------------------------------------------------------- arms etc.
log("tubes/arms/planets")
pivot_objs, tube_objs, planet_objs = {}, {}, {}
for p in PLANETS:
    nm, orbit, pr, arm_z, nt, nl, tr, phase, rod_r = p
    piv = bpy.data.objects.new(f"Pivot_{nm}", None)
    bpy.context.collection.objects.link(piv)
    piv.location = (0.0, 0.0, arm_z)
    piv.empty_display_size = 0.2
    pivot_objs[nm] = piv

    # tube: pipe from just below its gear up to the arm (pivot-local coords)
    z_bottom = GEAR_Z[nm] - 0.15
    tube = add_pipe(f"Tube_{nm}", TUBE_IN[nm], tr, z_bottom - arm_z, 0.0,
                    MAT_BRASS, segs=48)
    parent_keep(tube, piv)
    tube_objs[nm] = tube

    # collar: short ring around tube at the arm junction
    collar = add_pipe(f"Collar_{nm}", tr - 0.01, tr + 0.05, -0.08, 0.08,
                      MAT_BRASS, segs=40)
    parent_keep(collar, piv)

    # arm rod: from just inside the tube surface out to the planet
    L = orbit - (tr - 0.02)
    rod = add_cyl(f"Arm_{nm}", rod_r, -L / 2.0, L / 2.0, MAT_BRASS, segs=16)
    rod.rotation_euler = (0.0, math.pi / 2.0, 0.0)
    rod.location = (tr - 0.02 + L / 2.0, 0.0, 0.0)
    parent_keep(rod, piv)

    planet = add_sphere(f"Planet_{nm}", pr, PLANET_MATS[nm], (orbit, 0.0, 0.0))
    parent_keep(planet, piv)
    planet_objs[nm] = planet

# Saturn rings: two annuli with a Cassini gap, tilted about the local Y
# (tangential) axis so the arm passes between the ring crossings.
for _ri, _ro, _rn in ((0.95, 1.08, "SaturnRingInner"),
                      (1.10, 1.22, "SaturnRingOuter")):
    bm = bmesh.new()
    segs = 96
    vi = [bm.verts.new((_ri * math.cos(2 * math.pi * k / segs),
                        _ri * math.sin(2 * math.pi * k / segs), 0.0))
          for k in range(segs)]
    vo = [bm.verts.new((_ro * math.cos(2 * math.pi * k / segs),
                        _ro * math.sin(2 * math.pi * k / segs), 0.0))
          for k in range(segs)]
    for k in range(segs):
        k2 = (k + 1) % segs
        bm.faces.new((vi[k], vo[k], vo[k2], vi[k2]))
    me = bpy.data.meshes.new(_rn)
    bm.to_mesh(me)
    bm.free()
    ring = new_obj(_rn, me, (0, 0, 0))
    assign(ring, MAT_RING)
    ring.rotation_euler = (0.0, math.radians(26), 0.0)
    parent_keep(ring, planet_objs["Saturn"])
log("planets done")

# ---------------------------------------------------------------- sun
sun = add_sphere("Sun", 0.55, MAT_SUN, (0.0, 0.0, 7.35))
try:
    sun.visible_shadow = False
except Exception:
    pass
add_cyl("SunCap", 0.16, 6.75, 6.95, MAT_BRASS_DARK, segs=24)

# ---------------------------------------------------------------- moon
# Keyframed in WORLD space: Earth_pos(t) + r*(cos,sin) — exact 13.37 rev/yr.
moon = add_sphere("Moon", 0.09, PLANET_MATS["Moon"], (4.65, 0.0, 5.32))
W_MOON = 13.37 * W_E
PH_MOON, R_MOON, Z_MOON = 1.0, 0.60, 5.32
PH_EARTH = 4.4
for f in range(F0, F1 + 1):
    t = f - F0
    thE = PH_EARTH + W_E * t
    thm = PH_MOON + W_MOON * t
    moon.location = (3.9 * math.cos(thE) + R_MOON * math.cos(thm),
                     3.9 * math.sin(thE) + R_MOON * math.sin(thm), Z_MOON)
    moon.keyframe_insert("location", frame=f)
for fc in iter_fcurves(moon):
    for kp in fc.keyframe_points:
        kp.interpolation = 'LINEAR'
log("moon done")

# ---------------------------------------------------------------- animation
def spin_keys(ob, phase, omega):
    ob.rotation_mode = 'XYZ'
    ob.rotation_euler.z = phase
    ob.keyframe_insert("rotation_euler", index=2, frame=F0)
    ob.rotation_euler.z = phase + omega * (F1 - F0)
    ob.keyframe_insert("rotation_euler", index=2, frame=F1)
    for fc in iter_fcurves(ob):
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR'

for p in PLANETS:
    nm = p[0]
    spin_keys(pivot_objs[nm], p[7], OMEGA[nm])          # planet arm
    spin_keys(gear_objs[f"Gear_{nm}"], 0.0, OMEGA[nm]) # tube gear (tooth +x)
spin_keys(layshaft, 0.0, W_LAY)      # carries all lay gears + lay drive
spin_keys(crank, 0.0, W_CRANK)       # carries crank gear + bar + grip
log("animation done")

# ---------------------------------------------------------------- metadata
gear_pairs = [
    ["Gear_Crank", "Gear_LayDrive"],
    ["Gear_Mercury", "Gear_LayMercury"],
    ["Gear_Venus", "Gear_LayVenus"],
    ["Gear_Earth", "Gear_LayEarth"],
    ["Gear_Mars", "Gear_LayMars"],
    ["Gear_Jupiter", "Gear_LayJupiter"],
    ["Gear_Saturn", "Gear_LaySaturn"],
]
shafts = [
    ["Crank", "Gear_Crank", "CrankBar", "CrankGrip"],
    ["LayShaft", "LayFinial", "Gear_LayDrive",
     "Gear_LayMercury", "Gear_LayVenus", "Gear_LayEarth",
     "Gear_LayMars", "Gear_LayJupiter", "Gear_LaySaturn"],
]
for p in PLANETS:
    nm = p[0]
    shafts.append([f"Gear_{nm}", f"Tube_{nm}", f"Collar_{nm}",
                   f"Arm_{nm}", f"Planet_{nm}"])
scene["gear_pairs"] = json.dumps(gear_pairs)
scene["shafts"] = json.dumps(shafts)
crank["gear_pairs"] = json.dumps(gear_pairs)
crank["shafts"] = json.dumps(shafts)
scene["description"] = ("Brass clockwork orrery. Crank -> lay shaft -> six tube "
                        "gears -> six planet arms. Earth = 240 frames/rev.")
log("metadata done")

# ---------------------------------------------------------------- world
if scene.world is None:
    scene.world = bpy.data.worlds.new("World")
scene.world.use_nodes = True
for n in scene.world.node_tree.nodes:
    if n.type == 'BACKGROUND':
        n.inputs['Color'].default_value = (0.020, 0.026, 0.045, 1.0)
        n.inputs['Strength'].default_value = 1.0

# ---------------------------------------------------------------- lights
key_d = bpy.data.lights.new("KeySun", 'SUN')
key_d.energy = 3.0
key_d.angle = math.radians(3.0)
key_d.color = (1.0, 0.96, 0.88)
key = bpy.data.objects.new("KeySun", key_d)
bpy.context.collection.objects.link(key)
key.rotation_euler = (math.radians(43.1), 0.0, math.radians(51.1))

fill_d = bpy.data.lights.new("FillSun", 'SUN')
fill_d.energy = 2.0
fill_d.angle = math.radians(25.0)
fill_d.color = (0.75, 0.82, 1.0)
fill = bpy.data.objects.new("FillSun", fill_d)
bpy.context.collection.objects.link(fill)
fill.rotation_euler = (math.radians(65.2), 0.0, math.radians(-38.7))

rim_d = bpy.data.lights.new("RimLight", 'AREA')
rim_d.energy = 650.0
rim_d.size = 6.0
rim_d.color = (1.0, 0.88, 0.70)
rim_l = bpy.data.objects.new("RimLight", rim_d)
bpy.context.collection.objects.link(rim_l)
rim_l.location = (-7.0, 11.0, 7.5)
rim_t = bpy.data.objects.new("RimTarget", None)
bpy.context.collection.objects.link(rim_t)
rim_t.location = (0.0, 0.0, 2.2)
con = rim_l.constraints.new('TRACK_TO')
con.target = rim_t
con.track_axis = 'TRACK_NEGATIVE_Z'
con.up_axis = 'UP_Y'

# low warm bounce from the camera side lifts the shadow under the big
# Saturn tube gear so the lower gear cone stays readable
bounce_d = bpy.data.lights.new("Bounce", 'AREA')
bounce_d.energy = 600.0
bounce_d.size = 5.0
bounce_d.color = (1.0, 0.85, 0.62)
bounce_l = bpy.data.objects.new("Bounce", bounce_d)
bpy.context.collection.objects.link(bounce_l)
bounce_l.location = (9.0, -7.5, 2.6)
bounce_t = bpy.data.objects.new("BounceTarget", None)
bpy.context.collection.objects.link(bounce_t)
bounce_t.location = (0.5, 0.0, 1.2)
con = bounce_l.constraints.new('TRACK_TO')
con.target = bounce_t
con.track_axis = 'TRACK_NEGATIVE_Z'
con.up_axis = 'UP_Y'

pt_d = bpy.data.lights.new("SunPoint", 'POINT')
pt_d.energy = 420.0
pt_d.color = (1.0, 0.80, 0.5)
pt_d.shadow_soft_size = 0.5
pt_l = bpy.data.objects.new("SunPoint", pt_d)
bpy.context.collection.objects.link(pt_l)
pt_l.location = (0.0, 0.0, 7.35)
log("lights done")

# ---------------------------------------------------------------- camera
cam_d = bpy.data.cameras.new("Camera")
cam_d.lens = 40.0
cam_d.sensor_width = 36.0
cam_d.clip_end = 300.0
cam = bpy.data.objects.new("Camera", cam_d)
bpy.context.collection.objects.link(cam)
scene.camera = cam
cam_t = bpy.data.objects.new("CamTarget", None)
bpy.context.collection.objects.link(cam_t)
cam_t.empty_display_size = 0.3
con = cam.constraints.new('TRACK_TO')
con.target = cam_t
con.track_axis = 'TRACK_NEGATIVE_Z'
con.up_axis = 'UP_Y'

def loc_keys(ob, keys):
    for f, pos in keys:
        ob.location = pos
        ob.keyframe_insert("location", frame=f)
    for fc in iter_fcurves(ob):
        for kp in fc.keyframe_points:
            kp.interpolation = 'BEZIER'
            kp.handle_left_type = 'AUTO_CLAMPED'
            kp.handle_right_type = 'AUTO_CLAMPED'

loc_keys(cam, [(1, (5.6, -4.4, 2.7)),
               (30, (20.5, -19.0, 7.6)),
               (480, (19.5, -20.0, 8.0))])
loc_keys(cam_t, [(1, (2.2, -0.4, 1.8)),
                 (30, (0.0, 0.0, 3.3)),
                 (480, (0.0, 0.0, 3.4))])
log("camera done")

# ---------------------------------------------------------------- EEVEE opts
ee = getattr(scene, "eevee", None)
if ee is not None:
    try:
        ee.taa_render_samples = 64
    except Exception:
        pass
    for attr, val in (("use_raytracing", True), ("use_shadows", True),
                      ("use_volumes", False)):
        try:
            setattr(ee, attr, val)
        except Exception:
            pass
for look in ('AgX - Punchy', 'Punchy', 'AgX - Medium High Contrast', 'None'):
    try:
        scene.view_settings.look = look
        break
    except Exception:
        continue
try:
    scene.view_settings.exposure = 0.25
except Exception:
    pass

# compositor glare (best effort; harmless if unsupported)
try:
    scene.use_nodes = True
    nt = getattr(scene, "node_tree", None)
    if nt is None:
        if scene.compositing_node_group is None:
            scene.compositing_node_group = bpy.data.node_groups.new(
                "Comp", 'CompositorNodeTree')
        nt = scene.compositing_node_group
    nt.nodes.clear()
    rl = nt.nodes.new('CompositorNodeRLayers')
    out = None
    try:
        out = nt.nodes.new('NodeGroupOutput')
    except Exception:
        out = nt.nodes.new('CompositorNodeComposite')
    g = nt.nodes.new('CompositorNodeGlare')
    if hasattr(nt, "interface"):
        if not any(s.name == 'Image' for s in nt.interface.items_tree):
            nt.interface.new_socket(name="Image", in_out='OUTPUT',
                                    socket_type='NodeSocketColor')
    def sock(nm, val):
        s = g.inputs.get(nm)
        if s is not None:
            try:
                s.default_value = val
            except Exception:
                pass
    sock('Type', 'FOG_GLOW')
    sock('Threshold', 1.5)
    sock('Strength', 0.25)
    sock('Size', 7.0)
    sock('Quality', 'High')
    nt.links.new(rl.outputs['Image'], g.inputs['Image'])
    gout = g.outputs.get('Image') if g.outputs.get('Image') else g.outputs[0]
    sin = out.inputs.get('Image') if out.inputs.get('Image') else out.inputs[0]
    nt.links.new(gout, sin)
except Exception as e:
    log(f"compositor skipped: {e}")

# ---------------------------------------------------------------- render+save
scene.render.filepath = os.path.join(WORKDIR, "still.png")
scene.frame_set(60)
log("rendering frame 60 ...")
bpy.ops.render.render(write_still=True)
log("render done")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORKDIR, "orrery.blend"))
log("saved orrery.blend")
log(f"TOTAL {time.time()-T0:.2f}s  objects={len(bpy.data.objects)}")
