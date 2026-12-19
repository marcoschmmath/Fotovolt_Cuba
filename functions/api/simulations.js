const MAX_BODY_BYTES = 64 * 1024;
const SHARE_TTL_SECONDS = 24 * 60 * 60;

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'Pragma': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

function createToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function readLimitedBody(request) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new Error('too_large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(body);
}

export async function onRequestPost({ request, env }) {
  if (!env.SIMULATION_SHARES) {
    return jsonResponse({ error: 'Temporary sharing is not configured.' }, 503);
  }

  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return jsonResponse({ error: 'Cross-origin requests are not allowed.' }, 403);
  }

  const contentType = (request.headers.get('content-type') ?? '').split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    return jsonResponse({ error: 'Expected application/json.' }, 415);
  }

  const declaredLength = Number(request.headers.get('content-length') ?? 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'Payload too large.' }, 413);
  }

  let raw;
  try {
    raw = await readLimitedBody(request);
  } catch (error) {
    if (error instanceof Error && error.message === 'too_large') {
      return jsonResponse({ error: 'Payload too large.' }, 413);
    }
    return jsonResponse({ error: 'Could not read request body.' }, 400);
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return jsonResponse({ error: 'Invalid JSON.' }, 400);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)
    || data.formato !== 'fotovolt-cuba-simulacion-v1'
    || !data.vivienda || typeof data.vivienda !== 'object'
    || !data.kit || typeof data.kit !== 'object') {
    return jsonResponse({ error: 'Invalid simulation payload.' }, 400);
  }

  const token = createToken();
  try {
    await env.SIMULATION_SHARES.put(`share:${token}`, JSON.stringify(data), {
      expirationTtl: SHARE_TTL_SECONDS,
      metadata: { schema: 'fotovolt-cuba-simulacion-v1' },
    });
  } catch {
    return jsonResponse({ error: 'Could not store temporary share.' }, 503);
  }

  const url = new URL(`/api/simulations/${token}`, request.url).toString();
  return jsonResponse({
    url,
    expiresAt: new Date(Date.now() + SHARE_TTL_SECONDS * 1000).toISOString(),
  }, 201);
}
