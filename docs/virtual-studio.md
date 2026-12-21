# Virtual Studio

Open Video → Virtual Studio in a project with planned shots. The viewer follows the active block order or the entire shot list before blocks exist. Compare each approved still against a neutral stage with one-metre grid spacing. No model job, external request for generation, or write to the shot plan is triggered. A still is a reference only. The stage does not infer a floor plan or actor movement.

Motion words, framing and angle suggest starting values. Unrecognised directions default to a fixed camera. Use the controls to check the suggestions, set the lens and distance, change the travel or duration, and play across cuts. Travel is measured in metres along the camera path, across the target plane for a pan, or as the equivalent dolly range for a zoom. The sensor measures 36 mm on the longer edge. The camera looks at a mark 1.2 m above the ground. Changes stay in local browser storage per project, shot and source settings when storage is available. Reset affects the current shot only. Source edits can invalidate overrides.

## Blender 4.3

Download the camera plan, then run in a new background process with a new output path:

```sh
blender -b --factory-startup --python-exit-code 1 --python scripts/previs-blender.py -- directors-os-camera.json preview.blend
```

The importer starts with an empty file. It creates a camera, a target guide and timeline markers. It does not import images, stage meshes or production data. Each shot starts at its marker and runs for the nearest whole number of frames at 24 fps. One unit is one metre. In Three.js the axes are X right, Y up, Z toward the viewer. Blender receives (X, −Z, Y). Hard cuts occur between adjacent frames. Use the camera in a measured scene to check room geometry before commissioning footage.

## Formats

New projects offer 16:9, 9:16 or 1:1. Existing project settings determine camera framing, shot and video model compatibility, handover format and final film dimensions. The final film fits mixed source sizes with padding. Gallery variants use their own settings. Changing the local camera plan never triggers production or changes approved assets.

## Direction and estimates

The local assistant uses German, English and Spanish keywords in shot cues, action, description and purpose. Review the recommendation per shot. Applying it keeps your edited duration. Scripted camera moves take precedence. Lighting affects only the schematic stage. Transitions are editorial notes, including an audio lead when the next shot contains dialogue. Playback uses straight cuts. The JSON rig carries light and cut identifiers when set. The Blender importer uses camera frames only.

The estimate covers one clip attempt per configured block using project catalogue prices. Original timings retain the planned generation duration. Editing duration recalculates the model minimum, rounding or discrete length. A missing rate or an oversized block prevents a combined total. The estimate excludes retries, audio and stills. It never submits a job.
