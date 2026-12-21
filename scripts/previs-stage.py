"""Optional, self-contained lighting and camera test set for Blender 4.3."""
from math import pi, sin, cos
import bpy


def build(scene, plan):
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 4
    scene.cycles.max_bounces = 1
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_animated_seed = False
    scene.cycles.filter_width = 1.25
    scene.cycles.use_denoising = False
    scene.render.image_settings.compression = 12
    scene.render.use_persistent_data = True
    scene.world = bpy.data.worlds.new('Studio')
    scene.world.color = (.09, .12, .14)

    # Analytic softbox reflections for a clean, low-sample motion preview.
    # The surface normals and reflected view vector are evaluated per ray.
    tints = []

    def finish(name, rgb, gloss):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        nodes.clear()

        def feed(socket, value):
            if isinstance(value, bpy.types.NodeSocket):
                links.new(value, socket)
            else:
                socket.default_value = value

        def calc(op, a, b):
            n = nodes.new('ShaderNodeMath')
            n.operation = op
            feed(n.inputs[0], a)
            feed(n.inputs[1], b)
            return n.outputs[0]

        def dot(vector, direction):
            n = nodes.new('ShaderNodeVectorMath')
            n.operation = 'DOT_PRODUCT'
            feed(n.inputs[0], vector)
            n.inputs[1].default_value = direction
            return n.outputs['Value']

        def lobe(vector, direction, power, strength):
            cosine = calc('MAXIMUM', dot(vector, direction), 0)
            return calc('MULTIPLY', calc('POWER', cosine, power), strength)

        geom = nodes.new('ShaderNodeNewGeometry')
        normal = geom.outputs['Normal']
        reflection = nodes.new('ShaderNodeTexCoord').outputs['Reflection']
        base = calc('ADD', .055, lobe(normal, (-.56,-.56,.61), 2.2, 1.1))
        if gloss:
            for axis, power, strength in [
                ((-.66,-.52,.54), 25, 7), ((.81,-.43,.4), 85, 10),
                ((.27,.85,.45), 14, 5), ((-.85,.48,.2), 48, 9),
                ((0,0,1), 8, 1.8)]:
                base = calc('ADD', base, lobe(reflection, axis, power, strength*gloss))
        layer = nodes.new('ShaderNodeLayerWeight')
        base = calc('ADD', base, calc('MULTIPLY',layer.outputs['Facing'], .35))
        if name == 'Brass':
            base = calc('POWER',base,1.45)
        if name == 'Petrol':
            depth = calc('MAXIMUM',dot(geom.outputs['Position'],(0,1,0)),0)
            base = calc('DIVIDE',base,calc('ADD',1,calc('MULTIPLY',depth,.19)))
        if name == 'Porcelain':
            edge = calc('POWER',layer.outputs['Facing'],3)
            base = calc('ADD',base,calc('MULTIPLY',edge,1.6))
        tint = nodes.new('ShaderNodeRGB').outputs[0]
        tints.append((tint,rgb))
        emission = nodes.new('ShaderNodeEmission')
        feed(emission.inputs['Color'], tint)
        feed(emission.inputs['Strength'], base)
        shader = emission.outputs[0]
        if name == 'Ink':
            mirror = nodes.new('ShaderNodeBsdfAnisotropic')
            mirror.inputs['Color'].default_value = (.085,.105,.115,1)
            mirror.inputs['Roughness'].default_value = 0
            add = nodes.new('ShaderNodeAddShader')
            feed(add.inputs[0], shader)
            feed(add.inputs[1], mirror.outputs[0])
            shader = add.outputs[0]
        feed(nodes.new('ShaderNodeOutputMaterial').inputs[0], shader)
        return mat

    gold = finish('Brass', (.75,.42,.13), 1.45)
    teal = finish('Petrol', (.013,.073,.08), .55)
    ink = finish('Ink', (.016,.042,.046), 0)
    pearl = finish('Porcelain', (1,.94,.85), .38)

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

    frame = 1
    for shot in plan['shots']:
        look = shot.get('rig', {}).get('light', 'day')
        tint = {'gold': (1.45,.96,.58), 'day': (1,1,1),
                'night': (.38,.66,1.4)}[look]
        for socket, rgb in tints:
            socket.default_value = (*[a*b for a,b in zip(rgb,tint)],1)
            for f in (frame,frame+len(shot['frames'])-1):
                socket.keyframe_insert(data_path='default_value', frame=f)
        frame += len(shot['frames'])
