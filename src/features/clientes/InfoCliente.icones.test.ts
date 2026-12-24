// Ficha do cliente: ícones da aba Informações e o voltar para a mesma altura da lista.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = path.resolve(__dirname, '../../..');
const ler = (f: string) => readFileSync(path.join(RAIZ, f), 'utf8');

describe('Ficha do cliente', () => {
  it('Informações: telefone whatsapp, e-mail email, nascimento aniversario, cadastro calendario', () => {
    const info = ler('src/features/clientes/InfoCliente.tsx');
    for (const nome of ['whatsapp', 'email', 'calendario']) expect(info, nome).toContain(`iconeSistema('${nome}')`);
    expect(info).not.toMatch(/\b(Phone|Mail|CalendarDays)\b/);
    const nasc = ler('src/features/aniversarios/NascimentoCliente.tsx');
    expect(nasc).toContain("iconeSistema('aniversario')");
    expect(nasc).not.toMatch(/\bCake\b/);
  });

  it('voltar da ficha aberta pela lista volta no histórico (a lista reabre onde estava)', () => {
    const lista = ler('src/pages/admin/clientes/AdminClientesPage.tsx');
    expect(lista).toMatch(/navigate\(`\$\{base\}\/clientes\/\$\{c\.id\}`, \{ state: \{ daLista: true \} \}\)/);
    const ficha = ler('src/pages/admin/clientes/AdminDetalhesClientePage.tsx');
    expect(ficha).toMatch(/daLista \? navigate\(-1\)/);
  });
});
