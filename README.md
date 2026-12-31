# 3D Cartoon Studio

A lightweight, browser-based 3D cartoon animation editor built with Three.js.

> **Current status:** early interactive prototype. The core editor, rig controls, keyframes, project settings, snapshots and browser video recording are implemented. It is not yet a production-ready character animation package.

## Features implemented

- Real-time Three.js viewport with orbit, zoom and pan.
- Perspective, front, side and back camera views.
- Procedural demo character (Milo) with editable pivot hierarchy.
- GLB / glTF character import, including companion texture and buffer files.
- Photo-assisted local character builder for human and animal styles, with editable pivots and reusable character packages.
- Optional Tripo cloud image-to-3D generation with automatic humanoid / creature rigging and GLB download.
- Imported skeleton inspection and joint rotation editing.
- Imported animation clip selection and playback.
- Idle / walk / run / jump preview and facial-expression presets.
- Offline screenplay-to-animation conversion with scene, character, action, expression and duration directives.
- Sequential scenario playback that drives the active character rig, displays role-labelled dialogue captions and can use browser speech voices.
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

The local builder runs in the browser and uses a square crop of the photo as a face/reference texture. It generates a stylized body and editable pivot hierarchy. It does **not** infer a full 3D identity or hidden anatomy. Generated local characters can be saved as a compact `.3dcs-character.json` package and reopened with the pivot rig rebuilt locally. The package is Studio-specific, not a rigged GLB interchange file.

## Important project-file note

The JSON project file stores editor settings, camera state, action/expression choices and keyframe pose data. It does **not** embed imported GLB/glTF model files or external textures. Re-import the same character before opening a project that was made with that character.

## Requirements

- Node.js 20 or newer.
- A modern browser with WebGL support.
- For video export: browser support for `MediaRecorder` and canvas `captureStream()`.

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

## Roadmap

- [x] Three.js viewport foundation and camera presets
- [x] Procedural character and editable pivot rig
- [x] GLB / glTF import foundation
- [x] Imported skeleton inspection and joint editing
- [x] Timeline keyframes and pose interpolation
- [x] JSON editor project save / reopen
- [x] PNG snapshot and WebM timeline recording
- [ ] Export photo-generated characters as reusable GLB assets
- [ ] Robust character asset packaging inside project files
- [x] First offline screenplay parser and sequential scenario director
- [ ] Multi-character scene staging and role-to-rig assignment
- [ ] More reliable animation retargeting and imported-rig controls
- [ ] Character motion refinement and reusable animation library
- [ ] Facial controls and lip-sync
- [ ] Render-quality and export pipeline improvements
- [ ] Desktop launch packages for Windows and Linux

### Scenario-to-animation status

The first offline scenario director is now implemented. It converts screenplay character cues and explicit English/Persian directives into timed animation beats, then drives idle, walk, run, jump and facial-expression states in sequence. Dialogue stays attached to its named character and can be spoken with the browser's built-in speech synthesis. Current limits: only one character rig is active at a time; multi-actor staging, camera shot planning, phoneme-based lip-sync, and mixing dialogue audio into exported video are not implemented yet.

## Project boundary

This repository is independent. The separate OpenBone repository is not modified by this project.
