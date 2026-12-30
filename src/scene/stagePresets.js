/**
 * Shared stage looks. UI and project loading refer to these stable preset IDs.
 */
export const STAGE_PRESETS = Object.freeze({
  studio: Object.freeze({
    background: 0x1b2232, fog: 0x1b2232, floor: 0x343b50,
    key: 0xffe1c2, fill: 0xc9d8ff, keyPower: 3.1, fillPower: 2.0
  }),
  sunset: Object.freeze({
    background: 0x39263a, fog: 0x39263a, floor: 0x594052,
    key: 0xffa66f, fill: 0xffc7a1, keyPower: 3.6, fillPower: 1.35
  }),
  night: Object.freeze({
    background: 0x090f22, fog: 0x090f22, floor: 0x202a43,
    key: 0x9bb7ff, fill: 0x7188d8, keyPower: 1.8, fillPower: 0.8
  })
});
