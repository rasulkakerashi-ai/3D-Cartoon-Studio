import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

function syntheticHumanoidGltf() {
  const names = [
    'SceneRoot', 'Hips', 'Spine', 'Spine1', 'Neck', 'Head',
    'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase',
    'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase',
    'LeftArm', 'LeftForeArm', 'LeftHand',
    'RightArm', 'RightForeArm', 'RightHand', 'PreviewMesh'
  ];
  const translations = [
    [0,0,0],[0,0.8,0],[0,0.2,0],[0,0.2,0],[0,0.15,0],[0,0.12,0],
    [-0.12,-0.15,0],[0,-0.42,0],[0,-0.38,0.05],[0,0,0.08],
    [0.12,-0.15,0],[0,-0.42,0],[0,-0.38,0.05],[0,0,0.08],
    [-0.2,0.08,0],[-0.25,-0.25,0],[-0.22,-0.22,0],
    [0.2,0.08,0],[0.25,-0.25,0],[0.22,-0.22,0],[0,0,0]
  ];
  const children = {
    0:[1,20], 1:[2,6,10,14,17], 2:[3], 3:[4], 4:[5],
    6:[7], 7:[8], 8:[9], 10:[11], 11:[12], 12:[13],
    14:[15], 15:[16], 17:[18], 18:[19]
  };
  const nodes = names.map((name,index) => ({
    name, translation: translations[index],
    ...(children[index] ? { children: children[index] } : {}),
    ...(index === 20 ? { mesh: 0, skin: 0 } : {})
  }));

  const bytes = Buffer.alloc(102);
  const positions = [-0.3,0,0, 0,1.8,0, 0.3,0,0];
  positions.forEach((value,index) => bytes.writeFloatLE(value,index*4));
  for (let vertex=0; vertex<3; vertex++) {
    bytes.writeUInt8(0,36+vertex*4);
    bytes.writeUInt8(0,37+vertex*4);
    bytes.writeUInt8(0,38+vertex*4);
    bytes.writeUInt8(0,39+vertex*4);
  }
  for (let vertex=0; vertex<3; vertex++) {
    bytes.writeFloatLE(1,48+vertex*16);
    bytes.writeFloatLE(0,52+vertex*16);
    bytes.writeFloatLE(0,56+vertex*16);
    bytes.writeFloatLE(0,60+vertex*16);
  }
  [0,1,2].forEach((value,index) => bytes.writeUInt16LE(value,96+index*2));

  return {
    asset:{version:'2.0',generator:'3D Cartoon Studio synthetic humanoid test'},
    scene:0, scenes:[{nodes:[0]}], nodes,
    skins:[{name:'SyntheticHumanoidRig',skeleton:1,joints:Array.from({length:19},(_,i)=>i+1)}],
    meshes:[{primitives:[{attributes:{POSITION:0,JOINTS_0:1,WEIGHTS_0:2},indices:3}]}],
    buffers:[{byteLength:bytes.length,uri:'data:application/octet-stream;base64,'+bytes.toString('base64')}],
    bufferViews:[
      {buffer:0,byteOffset:0,byteLength:36,target:34962},
      {buffer:0,byteOffset:36,byteLength:12,target:34962},
      {buffer:0,byteOffset:48,byteLength:48,target:34962},
      {buffer:0,byteOffset:96,byteLength:6,target:34963}
    ],
    accessors:[
      {bufferView:0,componentType:5126,count:3,type:'VEC3',min:[-0.3,0,0],max:[0.3,1.8,0]},
      {bufferView:1,componentType:5121,count:3,type:'VEC4'},
      {bufferView:2,componentType:5126,count:3,type:'VEC4'},
      {bufferView:3,componentType:5123,count:3,type:'SCALAR'}
    ]
  };
}

test('imports a synthetic humanoid GLTF, enables mapped walk, and records the real browser preview', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({width:1100,height:720});
  await page.goto('/');
  await expect(page.locator('#viewport canvas')).toBeVisible();

  await page.locator('#model-file').setInputFiles({
    name:'synthetic-humanoid.gltf',
    mimeType:'model/gltf+json',
    buffer:Buffer.from(JSON.stringify(syntheticHumanoidGltf()))
  });

  await expect(page.locator('#model-source')).toContainText('synthetic');
  await expect(page.locator('#rig-info')).toContainText('walk overlay ready');
  await expect(page.locator('[data-joint]').filter({hasText:'LeftUpLeg'})).toBeVisible();
  await page.locator('[data-action="walk"]').click();
  await page.locator('[data-action="jump"]').click();
  await expect(page.locator('[data-action="jump"]')).toHaveClass(/active/);
  await page.waitForTimeout(300);
  await page.waitForTimeout(800);
  await page.locator('[data-action="walk"]').click();

  const outputDir=path.resolve('artifacts');
  fs.mkdirSync(outputDir,{recursive:true});
  for(let frame=0;frame<18;frame+=1){
    await page.waitForTimeout(100);
    fs.writeFileSync(path.join(outputDir,`imported-frame-${String(frame).padStart(2,'0')}.png`),await page.screenshot({type:'png'}));
  }
  const frames=path.join(outputDir,'imported-frame-%02d.png');
  const palette=path.join(outputDir,'imported-palette.png');
  const gif=path.join(outputDir,'imported-humanoid-preview.gif');
  execFileSync('ffmpeg',['-y','-framerate','10','-i',frames,'-vf','palettegen=stats_mode=diff',palette]);
  execFileSync('ffmpeg',['-y','-framerate','10','-i',frames,'-i',palette,'-lavfi','paletteuse=dither=bayer:bayer_scale=3','-loop','0',gif]);
  expect(fs.statSync(gif).size).toBeGreaterThan(10000);
});
