const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export async function onRequestGet({ params, env }) {
  const token = typeof params.id === 'string' ? params.id : '';
  if (!TOKEN_PATTERN.test(token)) {
    return new Response('Enlace no válido o caducado.', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    });
  }
  if (!env.SIMULATION_SHARES) {
    return new Response('El servicio de enlaces temporales no está configurado.', {
      status: 503,
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  }

  let data;
  try {
    data = await env.SIMULATION_SHARES.get(`share:${token}`);
  } catch {
    return new Response('No se pudo consultar el enlace temporal.', {
      status: 503,
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  }
  if (!data) {
    return new Response('Este enlace ha caducado o ya no está disponible.', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    });
  }

  return new Response(data, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="fotovolt-cuba-simulacion.json"',
      'Cache-Control': 'private, no-store, max-age=0',
      'Pragma': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
    },
  });
}
