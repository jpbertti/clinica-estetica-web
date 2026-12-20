/**
 * Posição aproximada de quem chama, pela cidade do IP que a Vercel já calcula
 * (cabeçalhos x-vercel-ip-*). É o plano B da busca "Mais próximas" quando o
 * navegador não dá a localização (ex.: Windows com a localização desligada).
 * Não chama serviço de terceiros e não guarda nada.
 */
export function GET(request: Request): Response {
  const h = request.headers;
  const lat = Number(h.get('x-vercel-ip-latitude'));
  const lng = Number(h.get('x-vercel-ip-longitude'));
  const cabecalhos = { 'Cache-Control': 'private, no-store' };
  if (!h.get('x-vercel-ip-latitude') || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return new Response(null, { status: 204, headers: cabecalhos });
  }
  return Response.json({ lat, lng }, { headers: cabecalhos });
}
