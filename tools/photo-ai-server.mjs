import http from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_API_BASE = 'https://openapi.tripo3d.ai/v3';
const ALLOWED_ORIGINS = new Set([
  'https://rasulkakerashi-ai.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:4174',
  'http://127.0.0.1:4174'
]);

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

async function hasValidImageSignature(file) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (file.type === 'image/png') {
    return bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
  }
  if (file.type === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.type === 'image/webp') {
    return bytes.length >= 12 &&
      String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
      String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  }
  return false;
}

function isValidGlb(bytes) {
  return bytes.length >= 12 &&
    bytes.toString('ascii', 0, 4) === 'glTF' &&
    bytes.readUInt32LE(4) === 2 &&
    bytes.readUInt32LE(8) <= bytes.length;
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function json(res, status, value, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(value));
}

export function createPhotoAiServer({
  apiKey = process.env.TRIPO_API_KEY || '',
  apiBase = process.env.TRIPO_API_BASE || DEFAULT_API_BASE,
  fetchImpl = fetch,
  pollIntervalMs = 2000,
  maxPollAttempts = 300,
  sleepImpl = sleep
} = {}) {
  let active = false;

  async function apiJson(path, { method = 'GET', body, headers = {} } = {}) {
    const response = await fetchImpl(new URL((path.startsWith('/') ? path.slice(1) : path), apiBase.endsWith('/') ? apiBase : apiBase + '/'), {
      method,
      headers: { Authorization: 'Bearer ' + apiKey, ...headers },
      ...(body ? { body } : {})
    });
    let payload;
    try { payload = await response.json(); } catch { throw new Error('The 3D provider returned an unreadable response.'); }
    if (!response.ok || (payload.code !== undefined && payload.code !== 0)) {
      throw new Error(payload.message || payload.error || '3D provider request failed (' + response.status + ').');
    }
    return payload.data ?? payload;
  }

  async function pollTask(taskId, onProgress) {
    for (let attempt = 0; attempt < maxPollAttempts; attempt += 1) {
      const task = await apiJson('/tasks/' + encodeURIComponent(taskId));
      onProgress?.(task);
      if (task.status === 'success') return task;
      if (['failed', 'cancelled', 'banned', 'expired'].includes(task.status)) {
        throw new Error('3D task ' + task.status + (task.message ? ': ' + task.message : '.'));
      }
      await sleepImpl(pollIntervalMs);
    }
    throw new Error('3D generation timed out while waiting for the provider.');
  }

  async function generate(imageFile, kind) {
    const upload = new FormData();
    upload.append('file', new Blob([await imageFile.arrayBuffer()], { type: imageFile.type }), imageFile.name);
    const uploaded = await apiJson('/files', { method: 'POST', body: upload });
    if (!uploaded.file_token) throw new Error('The provider did not return an image upload token.');

    const generation = await apiJson('/generation/image-to-model', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: uploaded.file_token,
        model: 'v3.5-20261108',
        texture: true,
        pbr: true,
        texture_quality: 'standard',
        geometry_quality: 'standard',
        face_limit: 50000
      })
    });
    if (!generation.task_id) throw new Error('The provider did not create an image-to-3D task.');
    const modelTask = await pollTask(generation.task_id);
    const originalModelUrl = modelTask.output?.model_url;
    if (!originalModelUrl) throw new Error('The provider finished, but did not return a 3D model file.');

    let finalModelUrl = originalModelUrl;
    let rigged = false;
    let rigType = '';
    let credits = Number(modelTask.credits_consumed) || 0;

    try {
      const check = await apiJson('/animations/rig-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: generation.task_id })
      });
      if (check.task_id) {
        const checkTask = await pollTask(check.task_id);
        const detectedType = checkTask.output?.rig_type || (kind === 'human' ? 'biped' : '');
        const canRig = checkTask.output?.riggable === true;
        if (canRig) {
          rigType = kind === 'human' ? 'biped' : detectedType || 'biped';
          const rigModel = rigType === 'biped' ? 'v3.0-20260909' : 'v2.5-20260210';
          const rigRequest = {
            input: generation.task_id,
            model: rigModel,
            rig_type: rigType,
            out_format: 'glb'
          };
          if (rigType === 'biped') rigRequest.spec = 'mixamo';
          const rigTaskReceipt = await apiJson('/animations/rig', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(rigRequest)
          });
          if (rigTaskReceipt.task_id) {
            const rigTask = await pollTask(rigTaskReceipt.task_id);
            if (rigTask.output?.model_url) {
              finalModelUrl = rigTask.output.model_url;
              rigged = true;
              credits += Number(rigTask.credits_consumed) || 0;
            }
          }
        }
      }
    } catch (error) {
      // Preserve the generated mesh if automatic rigging is unavailable.
      console.warn('Automatic rigging was not completed:', error.message);
    }

    const modelResponse = await fetchImpl(finalModelUrl);
    if (!modelResponse.ok) throw new Error('Could not download the generated GLB model.');
    const modelBytes = Buffer.from(await modelResponse.arrayBuffer());
    if (!isValidGlb(modelBytes)) throw new Error('The 3D provider returned an invalid or unsupported GLB file.');
    return { modelBytes, rigged, rigType, credits };
  }

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin || '';
    if (origin && ALLOWED_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Expose-Headers', 'X-Character-Rigged, X-Character-Rig-Type, X-Character-Credits');
    } else if (origin) {
      json(res, 403, { error: 'This browser origin is not allowed to use the local 3D bridge.' });
      return;
    }
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (req.method === 'GET' && url.pathname === '/api/health') {
      json(res, 200, { ok: true, configured: Boolean(apiKey), provider: 'Tripo', mode: 'local-secure-bridge' });
      return;
    }
    if (req.method !== 'POST' || url.pathname !== '/api/generate-character') {
      json(res, 404, { error: 'Route not found.' });
      return;
    }
    if (!apiKey) { json(res, 503, { error: 'Set TRIPO_API_KEY before starting the local AI bridge.' }); return; }
    if (active) { json(res, 429, { error: 'A 3D generation task is already running. Please wait for it to finish.' }); return; }

    active = true;
    try {
      const webRequest = new Request('http://127.0.0.1' + url.pathname, {
        method: 'POST',
        headers: req.headers,
        body: req,
        duplex: 'half'
      });
      const form = await webRequest.formData();
      const imageFile = form.get('image');
      const kind = form.get('kind');
      if (!(imageFile instanceof Blob) || !imageFile.size) {
        json(res, 400, { error: 'Attach one PNG, JPG or WebP image.' });
        return;
      }
      if (imageFile.size > MAX_IMAGE_BYTES) {
        json(res, 413, { error: 'The image must be 20 MB or smaller.' });
        return;
      }
      if (!ALLOWED_IMAGE_TYPES.has(imageFile.type)) {
        json(res, 415, { error: 'Only PNG, JPG and WebP images are supported.' });
        return;
      }
      if (!['human', 'animal'].includes(kind)) {
        json(res, 400, { error: 'Character kind must be human or animal.' });
        return;
      }
      if (!await hasValidImageSignature(imageFile)) {
        json(res, 415, { error: 'The file contents do not match the selected image format.' });
        return;
      }
      const result = await generate(imageFile, kind);
      res.writeHead(200, {
        'Content-Type': 'model/gltf-binary',
        'Content-Length': result.modelBytes.length,
        'Content-Disposition': 'attachment; filename="photo-ai-character.glb"',
        'X-Character-Rigged': String(result.rigged),
        'X-Character-Rig-Type': result.rigType || 'none',
        'X-Character-Credits': String(result.credits || 0),
        'Cache-Control': 'no-store'
      });
      res.end(result.modelBytes);
    } catch (error) {
      console.error('Photo AI generation failed:', error);
      if (!res.headersSent) json(res, 502, { error: error.message || 'Photo-to-3D generation failed.' });
      else res.destroy(error);
    } finally {
      active = false;
    }
  });

  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const apiKey = process.env.TRIPO_API_KEY || '';
  const port = Number(process.env.PHOTO_AI_PORT || 4174);
  const server = createPhotoAiServer({ apiKey });
  server.listen(port, '127.0.0.1', () => {
    console.log('Photo AI bridge listening at http://127.0.0.1:' + port);
    console.log(apiKey ? 'Tripo API key detected · key remains local.' : 'TRIPO_API_KEY is missing.');
  });
}
