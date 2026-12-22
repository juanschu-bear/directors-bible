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

## Two silent preview movies

**Browser.** Choose Quick, HD (default) or Full HD in Virtual Studio. Keep the tab open, then review the finished file inline and use Save MP4. Before offering the file for download, the browser checks dimensions, frame count and duration. Changing resolution discards the in-memory file. This renders the same Three.js stage at 24 fps with the project's framing, including manual edits. No references or stills are embedded. The video stays in browser memory until a rig changes or the studio closes. Use a short selection on memory-constrained devices. Requires WebGL 2 and a WebCodecs AVC encoder. Cancel stops the render. JSON export remains available without those APIs.

**Local Blender.** With Python 3.10+, Blender 4.3, FFmpeg (libx264) and ffprobe on PATH, run from the project root:

```sh
python3 scripts/render-previs.py directors-os-camera.json preview.mp4
```

This optional Cycles test uses a brass sculpture in an architectural set. The subject differs from the Three.js mannequin. It uses the same camera track and light cues. Neither stage reconstructs a location. The command renders frames in a temporary directory beside the destination, uses analytical softbox highlights and a sharp mirror reflection to avoid stochastic sparkle, and checks H.264, BT.709 matrix, YUV 4:2:0, frame count, 24 fps and exact dimensions before publishing to a new file. The volume must support hard links. The MP4 selection is included in the exported camera plan and controls both browser and Blender preview size. Portrait sizes are 432×768, 720×1280 and 1080×1920. Landscape sizes reverse the dimensions. Square sizes are 432, 720 and 1080 pixels per side. Older plans without a selection use 30% of full resolution. Explicit --scale 30, --scale 50 or --scale 100 overrides the selection for local rendering. The light cues tint the studio materials. These stylized reflections do not simulate measured lighting at a location. No remote rendering, uploads, audio, or video generation services are involved.

Run the optional integration test with RUN_BLENDER_TEST=1 npm test on a machine with these tools.

## Photo to video

Open Video → Photo to video, even before planning shots. JPEG, PNG and WebP files are decoded locally and resized to at most 2048 pixels on their longest edge. Paired black bands on tall phone screenshots are cropped automatically. Check the framing before export. Reloading discards local work.

Each photo starts with a gentle push. Select the start or end point, tap the subject and adjust zoom. The preview slider scrubs through that shot. Set the duration, then use the arrows to reorder. For a layered shot, trace the visible foreground clockwise or counterclockwise and place the anchor inside. The selected layer scales by up to 13% relative to the background. Use a simple outline whose edges are visible from the anchor. An unsafe mask blocks export until corrected or reset. Inspect edges for seams. Avoid selecting faces, lettering or objects partly hidden behind a second foreground.

The browser encodes a silent H.264 sequence at 24 fps with straight cuts. It uses two projected image layers where marked. There is no inferred room geometry, generated fill or human motion. Larger batches need more memory. Use short selections on phones.

## Direction handoff

The existing idea workflow runs stages 1 through 8. Stage 8 receives the project frame, the selected template, approved stages 3 and 7, and available asset views. Its existing writing call now requests an optional structured `studio` field per shot. It encodes the camera path, focal length, distance, height, travel, lighting preset and outgoing edit note. Duration still comes from the shot. Opening and closing a bottle can additionally be declared as `productAction`. No new provider call or database migration is needed. The additional output can increase token usage.

The approval RPC writes the standard shot fields. The richer data stays in the approved stage run. Video joins only that project's approved stage 8 output and checks the shot number and source fields. A changed shot, a reopened plan or a legacy plan without a cue uses the earlier editable defaults. A manual browser override can be restored to the plan. Three.js and the camera JSON use the current rig. The export contains numerical frames and cue identifiers, excluding project prompts, dialogue and media URLs.

The Blender camera importer reads the track. The optional Blender test set also reads light presets. Its subject is abstract. The separate product adapter takes a trusted compiled product template with the `--studio` input mode:

```sh
python3 scripts/render-product.py directors-os-camera.json preview.mp4 --template /path/to/compiled-template
```

The current product template accepts 9:16, 24 fps and a maximum of 86,400 frames. It maps camera positions from metres to model units, applies the lens and light preset, and handles explicit cap actions. Use only a trusted local executable. The adapter passes numerical data, never script text, to the renderer. The shot list uses straight cuts. Audio leads, arbitrary action prose, dialogue, cast, locations, atmospheric effects and the template's default music and end card are not automatically rendered. Inspect framing against the actual product, especially when parts extend outside the original silhouette.

The production block pipeline, pricing and supervisor still operate on their existing inputs. Local previews never create generation jobs or production approvals. Their technical export checks do not run the creative supervisor. Photo editing remains independent.

## Local visual checks

Keep `visual_qc.py` next to both render scripts. After the technical checks, FFmpeg decodes every frame into a 64 × 64 grayscale sample. Comparisons restart at each planned cut. The renderer writes a sibling `preview.qc.json` with shot numbers, seconds from the start of the movie (exclusive end), and findings. Choose a fresh basename for each export.

- `clear` means no threshold fired.
- `review` keeps the MP4 and flags a very dark or bright central quarter for at least half a second, a one-frame brightness spike or dip, or low image change during a planned camera move. Motion uses the mean absolute luma change over six frames, with a threshold of 0.85 on a 0–255 scale for a full second or an entire shorter shot of at least 12 frames. Fixed shots are exempt from the motion check.
- `hold` retains the render as `preview.hold.mp4` and exits with an error before publishing the normal MP4. At least six consecutive frames within a shot were nearly black or white. Check intentional fades manually.

For an existing 24 fps preview with the matching camera plan, run `python3 scripts/visual_qc.py plan.json preview.mp4` to print the report without moving files. Run `python3 tests/test_visual_qc.py` with FFmpeg installed to exercise the checks.

These measurements cannot establish artistic quality, identify the subject, infer the camera direction from pixels or verify its framing. A moving subject can mask a stuck camera. The checks apply only to local Blender and StudioLink commands. No media leaves the machine.
