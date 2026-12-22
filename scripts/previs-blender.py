"""Run in a fresh Blender process. Import the camera track, without loading any media."""
import json
import sys
from pathlib import Path
import bpy
from mathutils import Vector

raw, target, *options = sys.argv[sys.argv.index("--") + 1:]
source, dest = Path(raw), Path(target)
if dest.exists() or dest.suffix != ".blend":
    raise ValueError("Choose a new .blend output file")
plan = json.loads(source.read_text(encoding="utf-8"))
if plan["version"] != 1 or plan["fps"] != 24 or not plan["shots"]:
    raise ValueError("Unsupported or empty plan")
x, y = map(int, plan["format"].split(":"))
if x <= 0 or y <= 0 or not .1 <= x / y <= 10:
    raise ValueError("Invalid aspect ratio")
factor = min(1080 / min(x, y), 1920 / max(x, y))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 24
scene.render.resolution_x = 2 * round(x * factor / 2)
scene.render.resolution_y = 2 * round(y * factor / 2)
scene.render.resolution_percentage = 100
bpy.ops.object.camera_add()
cam = scene.camera = bpy.context.object
cam.name = "Director's OS"
cam.data.sensor_width = cam.data.sensor_height = 36
cam.data.sensor_fit = 'AUTO'
cam.rotation_mode = 'QUATERNION'
# Guide at the origin. Blender looks down local -Z with local Y up.
bpy.ops.object.empty_add(type='SPHERE', location=(0, 0, 1.2))
bpy.context.object.empty_display_size = .25
frame = 1
for shot in plan["shots"]:
    scene.timeline_markers.new(f"Shot {shot['no']}", frame=frame)
    for p in shot["frames"]:
        cam.location = (p["x"], -p["z"], p["y"])
        aim = Vector((p["aimX"], 0, p["aimY"]))
        cam.rotation_quaternion = (aim - cam.location).to_track_quat('-Z', 'Y')
        cam.data.lens = p["lens"]
        cam.keyframe_insert(data_path="location", frame=frame)
        cam.keyframe_insert(data_path="rotation_quaternion", frame=frame)
        cam.data.keyframe_insert(data_path="lens", frame=frame)
        frame += 1
scene.frame_end = frame - 1
if frame == 1:
    raise ValueError("Empty frame list")
if options:
    import runpy
    stage = runpy.run_path(str(Path(__file__).with_name("previs-stage.py")))
    width, height = map(int, options)
    if not (0 < width <= 1920 and 0 < height <= 1920 and width*y == height*x):
        raise ValueError("Invalid preview size")
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    stage["build"](scene, plan)
scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(dest.resolve()))
