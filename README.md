# 3D Cartoon Studio

A lightweight, browser-based 3D cartoon animation editor built with Three.js.

> **Current status:** early interactive prototype. The core editor, rig controls, keyframes, project settings, snapshots and browser video recording are implemented. It is not yet a production-ready character animation package.

## Features implemented

- Real-time Three.js viewport with orbit, zoom and pan.
- Perspective, front, side and back camera views.
- Procedural demo character (Milo) with editable pivot hierarchy.
- GLB / glTF character import, including companion texture and buffer files.
- Photo-assisted local character builder for human and animal styles: applies the uploaded photo as a face texture and creates a stylized articulated procedural body with editable pivots.
- Imported skeleton inspection and joint rotation editing.
- Imported animation clip selection and playback.
- Idle / walk preview and facial-expression presets for the demo character.
- 10-second timeline with pose keyframes and interpolated joint rotations.
- Save and reopen editor projects as JSON.
- PNG viewport snapshot.
- WebM recording of the animation timeline (browser support required).
- Low / Balanced / High quality presets.
- Browser-based end-to-end checks and an automatically captured preview GIF.

## Photo character builder scope

The photo builder runs locally in the browser. It uses a square crop of the uploaded image as a face/reference texture and generates a stylized body plus editable pivot hierarchy. It does **not** infer a photorealistic full 3D identity, clothing, or unseen back/side anatomy from one image. For accurate reconstruction, multi-view input and a dedicated image-to-3D inference provider would be required. Generated characters can be saved as a compact `.3dcs-character.json` package containing the cropped photo texture and build settings, then reopened with the editable pivot rig rebuilt locally. The package is Studio-specific, not a rigged GLB interchange file.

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
- [ ] More reliable animation retargeting and imported-rig controls
- [ ] Character motion refinement and reusable animation library
- [ ] Facial controls and lip-sync
- [ ] Render-quality and export pipeline improvements
- [ ] Desktop launch packages for Windows and Linux

Scenario-to-animation is intentionally out of scope for the current development phase.

## Project boundary

This repository is independent. The separate OpenBone repository is not modified by this project.
