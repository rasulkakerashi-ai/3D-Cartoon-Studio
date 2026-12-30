# 3D Cartoon Studio

A lightweight, browser-based 3D cartoon animation workspace.

## Current prototype

- Three.js real-time 3D viewport
- Procedural stylized character for the first scene
- Orbit, zoom and pan camera controls
- Idle / walk preview controls
- GLB / glTF character import
- Quality presets intended for modest GPUs
- Responsive editor layout

## Requirements

- Node.js 20+
- A modern browser with WebGL 2 support

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite.

## Design principles

1. Keep the editor responsive on 8 GB RAM / entry-level GPU systems.
2. Keep the viewport visible while editing controls.
3. Prefer open formats such as GLB / glTF for character interchange.
4. Build scenario-to-animation, character acting, timeline and export as separate systems.
5. Never modify the separate OpenBone project.

## Roadmap

- [x] Three.js viewport foundation
- [x] First procedural 3D character
- [x] GLB / glTF import foundation
- [ ] Character rig inspection and animation clip browser
- [ ] Timeline and keyframe editing
- [ ] Scenario-to-scene planning
- [ ] Dialogue, facial acting and lip-sync
- [ ] 720p video export
- [ ] Windows and Linux launch packages

This is an early foundation, not a finished production animation suite.
