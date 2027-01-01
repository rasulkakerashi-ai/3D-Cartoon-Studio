/**
 * Shared stage looks. UI and project loading refer to these stable preset IDs.
 */
export const STAGE_PRESETS = Object.freeze({
  studio: Object.freeze({
    background: 0x1b2232, fog: 0x1b2232, floor: 0x343b50,
    key: 0xffe1c2, fill: 0xc9d8ff, rim: 0x8e9dff, keyPower: 3.1, fillPower: 2.0, rimPower: 2.2,
    fogNear: 10, fogFar: 24
  }),
  sunset: Object.freeze({
    background: 0x39263a, fog: 0x39263a, floor: 0x594052,
    key: 0xffa66f, fill: 0xffc7a1, rim: 0xff8a63, keyPower: 3.6, fillPower: 1.35, rimPower: 1.8,
    keyPosition: [-5, 4, 3], fogNear: 8, fogFar: 22
  }),
  night: Object.freeze({
    background: 0x090f22, fog: 0x090f22, floor: 0x202a43,
    key: 0x9bb7ff, fill: 0x7188d8, rim: 0x536dff, keyPower: 1.8, fillPower: 0.8, rimPower: 1.15,
    keyPosition: [-3, 6, 4], fogNear: 7, fogFar: 20
  }),
  forest: Object.freeze({
    background: 0x8eafbb, fog: 0x9db8a2, floor: 0x526c48,
    key: 0xffe0b0, fill: 0xc5e2d0, rim: 0x8fd7ad, keyPower: 2.8, fillPower: 1.65, rimPower: 1.65,
    keyPosition: [-4, 8, 4], fogNear: 9, fogFar: 25
  })
});
