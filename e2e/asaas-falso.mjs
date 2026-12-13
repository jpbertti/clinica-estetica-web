// Asaas falso para o E2E. As Edge Functions locais chamam este servidor no
// lugar do sandbox (ASAAS_SANDBOX_URL_TESTE). Só responde ao que o app usa
// numa cobrança Pix: cliente, cobrança, QR, consulta e cancelamento.
//
// O teste controla o pagamento por rotas próprias:
//   GET  /_e2e/cobrancas          → cobranças criadas (a última no fim)
//   POST /_e2e/pagar/:id          → a cobrança passa a RECEIVED
//
// Uso: node e2e/asaas-falso.mjs (porta 4010, ou PORTA).
import http from 'node:http';

const PORTA = Number(process.env.PORTA ?? 4010);
const CHAVE = 'chave-asaas-e2e';
// PNG 1x1 transparente: o app só mostra a imagem do QR.
const QR_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
export const PIX_COPIA_E_COLA = 'PIX-E2E-COPIA-E-COLA';

const clientes = [];
const cobrancas = new Map();
let seq = 0;

const json = (res, status, corpo) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(corpo));
};

const lerCorpo = (req) =>
  new Promise((ok) => {
    let s = '';
    req.on('data', (c) => (s += c));
    req.on('end', () => {
      try {
        ok(s ? JSON.parse(s) : {});
      } catch {
        ok({});
      }
    });
  });

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  // A API do Asaas fica em /v3 ou /api/v3; aceita os dois e a raiz.
  const p = url.pathname.replace(/^\/(api\/)?v3/, '');
  const corpo = req.method === 'POST' || req.method === 'PUT' ? await lerCorpo(req) : {};
  console.log(`[asaas-falso] ${req.method} ${p}`);

  if (p === '/_e2e/cobrancas') return json(res, 200, [...cobrancas.values()]);
  const pagar = p.match(/^\/_e2e\/pagar\/([\w-]+)$/);
  if (pagar && req.method === 'POST') {
    const c = cobrancas.get(pagar[1]);
    if (!c) return json(res, 404, { errors: [{ description: 'cobrança não existe' }] });
    c.status = 'RECEIVED';
    return json(res, 200, c);
  }

  if (req.headers['access_token'] !== CHAVE) {
    return json(res, 401, { errors: [{ description: 'chave inválida' }] });
  }

  if (p === '/customers' && req.method === 'GET') {
    const ref = url.searchParams.get('externalReference');
    return json(res, 200, { data: clientes.filter((c) => ref && c.externalReference === ref) });
  }
  if (p === '/customers' && req.method === 'POST') {
    const c = { id: `cus_e2e${clientes.length + 1}`, ...corpo };
    clientes.push(c);
    return json(res, 200, c);
  }
  if (p === '/payments' && req.method === 'POST') {
    const id = `pay_e2e${++seq}`;
    const c = {
      id,
      status: 'PENDING',
      value: corpo.value ?? corpo.totalValue,
      billingType: corpo.billingType,
      externalReference: corpo.externalReference,
      dueDate: corpo.dueDate,
      customer: corpo.customer,
      invoiceUrl: `https://sandbox.asaas.com/i/${id}`,
    };
    cobrancas.set(id, c);
    return json(res, 200, c);
  }
  const qr = p.match(/^\/payments\/([\w-]+)\/pixQrCode$/);
  if (qr && cobrancas.has(qr[1])) return json(res, 200, { payload: PIX_COPIA_E_COLA, encodedImage: QR_PNG });
  const cobranca = p.match(/^\/payments\/([\w-]+)$/);
  if (cobranca && cobrancas.has(cobranca[1])) {
    const c = cobrancas.get(cobranca[1]);
    if (req.method === 'DELETE') {
      c.deleted = true;
      return json(res, 200, { deleted: true, id: c.id });
    }
    return json(res, 200, c);
  }
  return json(res, 404, { errors: [{ description: `rota do Asaas falso não existe: ${req.method} ${p}` }] });
});

servidor.listen(PORTA, '0.0.0.0', () => console.log(`[asaas-falso] ouvindo na porta ${PORTA}`));
