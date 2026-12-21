"""Optional, self-contained lighting and camera test set for Blender 4.3."""
from math import pi, sin, cos
import bpy
from mathutils import Vector


def build(scene, plan, scale):
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 4 if scale < 50 else 12
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = False
    scene.render.resolution_percentage = scale
    scene.render.use_persistent_data = True
    scene.world = bpy.data.worlds.new('Studio')
    scene.world.color = (.09, .12, .14)

    def finish(name, rgb, metal, rough):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        node = mat.node_tree.nodes.get('Principled BSDF')
        node.inputs['Base Color'].default_value = (*rgb, 1)
        node.inputs['Metallic'].default_value = metal
        node.inputs['Roughness'].default_value = rough
        return mat

    gold = finish('Brass', (.82, .46, .14), .87, .24)
    teal = finish('Petrol', (.017, .085, .087), .32, .34)
    ink = finish('Ink', (.013, .023, .027), .42, .24)
    pearl = finish('Porcelain', (.83, .78, .62), .1, .2)

    def surface(mat, bevel=0):
        obj = bpy.context.object
        obj.data.materials.append(mat)
        if bevel:
            edge = obj.modifiers.new('Edge', 'BEVEL')
            edge.width, edge.segments = bevel, 3
            obj.modifiers.new('Normals', 'WEIGHTED_NORMAL')
        else:
            for poly in obj.data.polygons:
                poly.use_smooth = True
        return obj

    def cylinder(x, y, z, radius, depth, mat):
        bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=radius, depth=depth, location=(x,y,z))
        surface(mat, min(.018, depth/4))

    def ring(y, z, radius, width, angle, mat):
        bpy.ops.mesh.primitive_torus_add(major_segments=128, minor_segments=16,
            location=(0,y,z), major_radius=radius, minor_radius=width, rotation=(pi/2,0,angle))
        return surface(mat)

    cylinder(0,0,-.06,22,.12,ink)
    for z, r, h, mat in [(.04,.64,.08,gold),(.35,.57,.54,teal),(.63,.59,.04,gold),(.67,.54,.04,ink)]:
        cylinder(0,0,z,r,h,mat)
    for i in range(72):
        a = i*pi/36
        cylinder(.569*cos(a),.569*sin(a),.35,.012,.51,gold)
    for i, angle in enumerate([0, .85, -.85, 1.45]):
        ring(0,1.22,.526-.045*i,.018,angle,gold)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=.225, location=(0,0,1.22))
    surface(pearl)
    for i in range(5):
        y = 1.75+i*1.6
        ring(y,1.35,1.73,.26,0,teal)
        ring(y-.18,1.35,1.53,.022,0,gold)
        for side in (-1,1):
            cylinder(side*2.15,y,3,.32,6,teal)
            cylinder(side*2.15,y-.32,3,.028,6,gold)
    cylinder(0,12,4,2,12,teal)

    def lamp(location, size, power, color):
        bpy.ops.object.light_add(type='AREA', location=location)
        obj = bpy.context.object
        obj.rotation_euler = (Vector((0,0,1.2))-obj.location).to_track_quat('-Z','Y').to_euler()
        obj.data.size, obj.data.energy, obj.data.color = size, power, color
        return obj.data

    key = lamp((-3,-3,4), 3, 520, (1,1,1))
    lamp((3,-1,2), 1.5, 180, (.52,.83,1))
    rim = lamp((0,3,2), 2, 650, (1,.64,.3))
    lamp((0,9,3), 2, 900, (1,.62,.27))
    frame = 1
    for shot in plan['shots']:
        look = shot.get('rig', {}).get('light', 'day')
        key.color, key.energy, rim.color = {
            'gold': ((1,.68,.38),580,(1,.4,.15)),
            'day': ((1,.94,.84),520,(.83,.96,1)),
            'night': ((.26,.45,1),250,(.2,.65,1))
        }[look]
        for light, field in [(key,'color'),(key,'energy'),(rim,'color')]:
            for f in (frame,frame+len(shot['frames'])-1):
                light.keyframe_insert(data_path=field, frame=f)
        frame += len(shot['frames'])
