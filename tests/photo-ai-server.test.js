import test from 'node:test';
import assert from 'node:assert/strict';
import { createPhotoAiServer } from '../tools/photo-ai-server.mjs';

const imageBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function fakeProvider({ riggable = true, rigType = 'quadruped' } = {}) {
  const calls = [];
  const fakeFetch = async (input, init = {}) => {
    const url = new URL(input);
    const method = init.method || 'GET';
    calls.push({ path: url.pathname, method, body: init.body });
    if (url.pathname.endsWith('/files') && method === 'POST') {
      return Response.json({ code: 0, data: { file_token: 'file_photo_123' } });
    }
    if (url.pathname.endsWith('/generation/image-to-model') && method === 'POST') {
      const body = JSON.parse(init.body);
      assert.equal(body.input, 'file_photo_123');
      assert.equal(body.model, 'v3.5-20261108');
      assert.equal(body.face_limit, 50000);
      return Response.json({ code: 0, data: { task_id: 'generation_task' } });
    }
    if (url.pathname.endsWith('/animations/rig-check') && method === 'POST') {
      return Response.json({ code: 0, data: { task_id: 'check_task' } });
    }
    if (url.pathname.endsWith('/animations/rig') && method === 'POST') {
      const body = JSON.parse(init.body);
      assert.equal(body.input, 'generation_task');
      assert.equal(body.rig_type, rigType);
      assert.equal(body.model, rigType === 'biped' ? 'v3.0-20260909' : 'v2.5-20260210');
      return Response.json({ code: 0, data: { task_id: 'rig_task' } });
    }
    if (url.pathname.endsWith('/tasks/generation_task')) {
      return Response.json({ code: 0, data: { status: 'success', output: { model_url: 'https://cdn.test/generated.glb' }, credits_consumed: 40 } });
    }
    if (url.pathname.endsWith('/tasks/check_task')) {
      return Response.json({ code: 0, data: { status: 'success', output: { riggable, rig_type: rigType } } });
    }
    if (url.pathname.endsWith('/tasks/rig_task')) {
      return Response.json({ code: 0, data: { status: 'success', output: { model_url: 'https://cdn.test/rigged.glb' }, credits_consumed: 25 } });
    }
    if (url.hostname === 'cdn.test') {
      return new Response(new Uint8Array([0x67, 0x6c, 0x54, 0x46, 0x02, 0x00, 0x00, 0x00, 0x0c, 0x00, 0x00, 0x00]), { status: 200 });
    }
    throw new Error('Unexpected mocked provider request: ' + method + ' ' + url.href);
  };
  return { fakeFetch, calls };
}

async function withServer(options, run) {
  const server = createPhotoAiServer({
    apiKey: 'test-secret',
    apiBase: 'https://provider.test/v3',
    pollIntervalMs: 0,
    maxPollAttempts: 3,
    sleepImpl: async () => {},
    ...options
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  try { await run('http://127.0.0.1:' + address.port); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

test('health endpoint never exposes the API key', async () => {
  await withServer({}, async base => {
    const response = await fetch(base + '/api/health');
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.configured, true);
    assert.equal(JSON.stringify(data).includes('test-secret'), false);
  });
});

test('photo pipeline generates a textured GLB and auto-rigs detected quadrupeds', async () => {
  const provider = fakeProvider({ riggable: true, rigType: 'quadruped' });
  await withServer({ fetchImpl: provider.fakeFetch }, async base => {
    const form = new FormData();
    form.append('image', new Blob([imageBytes], { type: 'image/png' }), 'animal.png');
    form.append('kind', 'animal');
    const response = await fetch(base + '/api/generate-character', { method: 'POST', body: form });
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-character-rigged'), 'true');
    assert.equal(response.headers.get('x-character-rig-type'), 'quadruped');
    assert.equal(response.headers.get('x-character-credits'), '65');
    assert.deepEqual([...bytes], [0x67, 0x6c, 0x54, 0x46, 0x02, 0x00, 0x00, 0x00, 0x0c, 0x00, 0x00, 0x00]);
  });
  assert.equal(provider.calls.some(call => call.path.endsWith('/animations/rig')), true);
});

test('photo pipeline returns the generated mesh when the provider says it cannot be rigged', async () => {
  const provider = fakeProvider({ riggable: false, rigType: 'quadruped' });
  await withServer({ fetchImpl: provider.fakeFetch }, async base => {
    const form = new FormData();
    form.append('image', new Blob([imageBytes], { type: 'image/png' }), 'creature.png');
    form.append('kind', 'animal');
    const response = await fetch(base + '/api/generate-character', { method: 'POST', body: form });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-character-rigged'), 'false');
    assert.equal(response.headers.get('x-character-rig-type'), 'none');
    assert.equal(response.headers.get('content-type'), 'model/gltf-binary');
  });
  assert.equal(provider.calls.some(call => call.path.endsWith('/animations/rig')), false);
});

test('generation is blocked without a configured API key', async () => {
  const server = createPhotoAiServer({ apiKey: '' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  try {
    const response = await fetch('http://127.0.0.1:' + address.port + '/api/generate-character', { method: 'POST' });
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /TRIPO_API_KEY/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});


test('photo bridge rejects image MIME spoofing before contacting the provider', async () => {
  const provider = fakeProvider();
  await withServer({ fetchImpl: provider.fakeFetch }, async base => {
    const form = new FormData();
    form.append('image', new Blob(['not a png'], { type: 'image/png' }), 'fake.png');
    form.append('kind', 'human');
    const response = await fetch(base + '/api/generate-character', { method: 'POST', body: form });
    assert.equal(response.status, 415);
    assert.match((await response.json()).error, /contents do not match/i);
  });
  assert.equal(provider.calls.length, 0);
});

test('photo bridge rejects unsupported character kinds before provider use', async () => {
  const provider = fakeProvider();
  await withServer({ fetchImpl: provider.fakeFetch }, async base => {
    const form = new FormData();
    form.append('image', new Blob([imageBytes], { type: 'image/png' }), 'photo.png');
    form.append('kind', 'vehicle');
    const response = await fetch(base + '/api/generate-character', { method: 'POST', body: form });
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /human or animal/i);
  });
  assert.equal(provider.calls.length, 0);
});
