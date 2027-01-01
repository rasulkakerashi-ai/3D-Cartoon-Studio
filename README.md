# 3D Cartoon Studio

A lightweight, browser-based 3D cartoon animation editor built with Three.js.

> **Current status:** early interactive prototype. The core editor, rig controls, keyframes, project settings, snapshots and browser video recording are implemented. It is not yet a production-ready character animation package.

## Features implemented

- Real-time Three.js viewport with orbit, zoom and pan.
- Perspective, front, side and back camera views.
- Procedural demo character (Milo) with editable pivot hierarchy.
- GLB / glTF character import, including companion texture and buffer files.
- Photo-assisted local character builder for human and animal styles, with editable pivots, reusable character packages and GLB export.
- Photo-built human characters include editable wrist, finger, thumb and toe pivots, plus smooth Relax / Open / Fist / Point / Grip hand-pose presets.
- Click a visible part of a photo-built character in the 3D viewport to select its nearest editable rig pivot; the rig tree and joint rotation sliders stay synchronized. This direct picking currently targets photo-built characters, while imported skeleton bones remain selectable through the rig tree.
- Selected joints can be rotated with a three-axis viewport gizmo or the X/Y/Z sliders. Joint controls support 5-degree snapping, local/world axes, joint-specific slider ranges, mirrored left/right joint poses, reset, undo/redo, and Auto Key recording. Imported bones remain selectable from the rig tree; direct mesh picking currently targets photo-built characters.
- Released hand props remain as selectable scene objects. Click a released prop in the viewport or choose it in the inspector to select it. Use the viewport transform gizmo to move, rotate, or scale it directly, or enter exact position/yaw values in the inspector. W/E/R switch Move/Rotate/Scale; optional snapping uses 0.1-unit, 15-degree, and 0.1-scale increments, and the gizmo can use world or local axes. Timeline keyframes interpolate position, rotation, and scale, and JSON project files embed their GLB data and prop tracks.
- Optional Tripo cloud image-to-3D generation with automatic humanoid / creature rigging and GLB download.
- Imported skeleton inspection and joint rotation editing.
- Imported animation clip selection and playback.
- Idle / walk preview and facial-expression presets for the demo character.
- 10-second timeline with pose keyframes and interpolated joint rotations.
- Save and reopen editor projects as JSON.
- PNG viewport snapshot.
- WebM recording of the animation timeline (browser support required).
- Low / Balanced / High quality presets.
- Browser-based end-to-end checks and an automatically captured preview GIF.

## Full AI photo-to-3D mode (optional cloud provider)

For actual geometry reconstruction, the editor includes an optional Tripo API bridge. This is separate from the local stylized fallback:

1. Install Node.js 20 or newer on Windows.
2. Run `start-photo-ai.bat` from the repository folder.
3. Paste your Tripo API key into the local console. The key stays in that process environment and is never sent to the browser or committed to Git.
4. Keep the bridge running, open the studio, choose a photo, and select **Generate real 3D + auto-rig**.

The bridge uploads the image to Tripo, creates a textured GLB with a 50,000-face target for browser performance, checks riggability, and attempts automatic rigging. Human characters use the humanoid rig path; creatures use the detected creature rig type. If automatic rigging is rejected, the generated mesh is still imported without a skeleton. The generated GLB can be downloaded from the editor.

**Costs and limits:** This is not a free offline model. Tripo API generation consumes provider credits; its current H3.5 standard image-to-3D example lists 40 credits, and automatic rigging can incur additional charges. Check your Tripo account's current balance and pricing before starting. The API's signed outputs are temporary, so download the GLB promptly. See the [official image-to-3D API documentation](https://developers.tripo3d.ai/en/docs/generation-image-to-model/standard), [auto-rig documentation](https://developers.tripo3d.ai/en/docs/animations-rig), and [API pricing](https://developers.tripo3d.ai/en/pricing).

The local fallback uses the uploaded photo as a face texture and builds a stylized articulated body. It is useful without a key, but it does not infer a full mesh from the photograph.

## Photo character builder scope

The local builder runs in the browser and uses a square crop of the photo as a face/reference texture. It generates a stylized body and editable pivot hierarchy. It does **not** infer a full 3D identity or hidden anatomy. Generated local characters can be saved as a compact `.3dcs-character.json` package and reopened with the pivot rig rebuilt locally. The package is Studio-specific, not a rigged GLB interchange file. Human hand posing also exposes `calculatePhotoGripProfile(object, palmWidth)`, `applyPhotoHandGrip(root, object, side)`, and `transitionPhotoHandGrip(root, object, side, durationMs)`: these estimate finger curl and spread from a target object's world-space bounds, so small and large props receive different wraps. This is a geometric size estimate only; it does not yet solve hand placement, collision, or physical contact.

## Important project-file note

Photo-built GLB exports include the generated mesh parts, face texture, and rigid editable pivot hierarchy. They are reusable interchange assets, but are not yet skinned humanoid meshes; for automatic skeletal animation, use the optional Tripo auto-rig flow or import a separately rigged GLB. The JSON character package remains the lossless Studio-specific source for rebuilding the procedural rig. The JSON project file stores editor settings, camera state, action/expression choices, scenario source/beat data and keyframe pose data. It does **not** embed imported GLB/glTF model files or external textures. Re-import the same character before opening a project that was made with that character.

## Requirements

- Node.js 20 or newer.
- A modern browser with WebGL support.
- For video export: browser support for `MediaRecorder` and canvas `captureStream()`.

## Windows test package

The CI workflow creates a portable browser test ZIP named `3D-Cartoon-Studio-Windows-Test.zip`. Extract it and double-click `START-WINDOWS.bat`; it serves the prebuilt `dist` folder locally and opens the default browser. Python 3 is required, but Node.js and `npm install` are not needed for this prebuilt test package. Keep the terminal window open while testing. This is a browser preview package, not a native Windows installer, and it has not yet been validated on the user's Windows PC.

## Run locally

```bash
npm install
npm run dev
```

Open the local address printed by Vite.

## Build and test

```bash
npm run build
npm run test:server
npm run test:e2e
```

The browser tests use Playwright. The CI workflow also installs FFmpeg to assemble a real browser-captured preview GIF and uploads it as a workflow artifact.

## Online preview

The repository is configured to deploy the `dist/` build to GitHub Pages on pushes to `main`. Once the first deployment succeeds, the preview URL is:

https://rasulkakerashi-ai.github.io/3D-Cartoon-Studio/

## Performance guidance

- Start with **Low** or **Balanced** quality on integrated or older GPUs.
- Large imported characters and high-resolution textures can use substantial memory.
- Keep the viewport resolution modest when recording on lower-powered systems.

## Photo character hand interaction

Photo-built human characters expose wrist and finger pivots, five smooth hand poses, and a prop-grip workflow. Choose the left or right hand, create a test cube or ball, or import a lightweight binary `.glb` prop (up to 20 MB) and hold a clone of it. The prop is parented to that wrist so it follows arm movement; Release reparents it to the scene while preserving its world transform. The size-aware grip pose adjusts finger curl from the prop's measured bounds. This is a practical attachment workflow, not a physical grasp solver: there is no collision detection, contact simulation, finger wrapping around arbitrary meshes, or automatic object placement/constraint solving yet. Held props are embedded in JSON project saves as binary GLB data and restored to the same wrist when the matching photo-built human character is loaded. This keeps the project self-contained, including imported props, but increases project-file size. The reusable character package remains focused on the character and does not include held or released props. Scene props are embedded in editor project JSON and can increase file size.

## Roadmap

- [x] Three.js viewport foundation and camera presets
- [x] Procedural character and editable pivot rig
- [x] GLB / glTF import foundation
- [x] Imported skeleton inspection and joint editing
- [x] Timeline keyframes and pose interpolation
- [x] JSON editor project save / reopen
- [x] PNG snapshot and WebM timeline recording
- [x] Export photo-generated characters as reusable GLB assets (rigid-part hierarchy; not a skinned mesh)
- [ ] Robust character asset packaging inside project files
- [ ] More reliable animation retargeting and imported-rig controls
- [ ] Character motion refinement and reusable animation library
- [ ] Facial controls and lip-sync
- [ ] Render-quality and export pipeline improvements
- [ ] Desktop launch packages for Windows and Linux

Scenario-to-animation is an active Studio feature. It parses timed beats, generates per-actor pose tracks, stages independent copies of the currently loaded character, and synchronizes dialogue captions with playback.

## Project boundary

This repository is independent. The separate OpenBone repository is not modified by this project.


### Character role and interaction planning

Scenario scripts also accept an explicit actor field: `0-3 | Milo | walk | enters the room` and `3-6 | Nina | talk | Nina: Hello, Milo!`. Parsed beats retain actor, dialogue speaker, addressee, emotion, and a stage-direction cue. The live preview creates an independent clone for each named role, compiles a separate pose timeline per actor, places the actors opposite one another, rotates their root motion along their facing directions, and applies role-specific facial expressions and simple dialogue mouth movement. The Character Cast controls accept a separate portable `.glb` model for each role; roles without a custom assignment use the currently loaded character. Models are normalized to a shared stage size before placement. Characters addressed by another actor receive a sustained attention/reaction beat: the head turns toward the speaker, the torso follows subtly, and the shoulders open into an attentive pose, all on the same deterministic timeline. Emotion cues (happy, sad, angry, surprised, curious) shape the head, brows, eyes, mouth and supported upper-body joints; speech motion is driven by absolute scenario time so playback and scrubbing remain deterministic. Imported GLB clips retain ownership of any face/head nodes they animate, preventing procedural expressions from fighting the imported rig. The project saves the parsed scenario data and the filenames of custom role models; after reopening, the user must reselect those GLB files (the model binaries are not embedded in the project JSON) before the multi-actor scene can be regenerated. The scenario director also compiles deterministic camera beats from dialogue and interaction timing: it opens with a two-character wide shot, moves to the active speaker, then cuts to the addressed listener's reaction. Camera poses interpolate smoothly on the same timeline, so playback and timeline scrubbing produce the same shot at a given time. The Director Camera toggle enables or disables automatic camera movement, and the setting is saved with the project. When a role GLB contains named animation clips (for example `walk`, `run`, `jump`, `wave`, `talk`, `look`, `dance`, `sit`, or `idle`), the scenario timeline plays the matching clip at the corresponding beat time and crossfades between adjacent role actions over a short deterministic transition; `enter` and `exit` can reuse `walk`, `talk` can reuse `speak`, and addressed characters can use `look` or `idle`. Joints driven by an imported clip are protected from simultaneous procedural rotation writes, while unmatched actions continue to use the procedural track. Speaking beats also add restrained alternating shoulder and elbow emphasis gestures, so dialogue has visible upper-body acting even when no imported talking clip is available. Current limits: clip matching depends on meaningful clip names and compatible rig/node bindings; dialogue mouth movement is still a simple speech pulse rather than phoneme-accurate lip-sync.
