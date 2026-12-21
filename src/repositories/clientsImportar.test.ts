// Fase 5, item 5.4: importação de clientes e o e-mail interno de quem veio
// sem e-mail.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { clientsRepo, emailDeVerdade } from './clients';

beforeEach(() => sb.limpar());

describe('importar', () => {
  it('manda as linhas e traduz o resultado', async () => {
    sb.responder({
      'rpc:importar_clientes': {
        data: [
          { linha: 2, resultado: 'criado', motivo: null, cliente_id: 'u1' },
          { linha: 3, resultado: 'erro', motivo: 'CPF inválido.', cliente_id: null },
        ],
      },
    });
    const linhas = [{ linha: 2, nome: 'Ana', email: null, telefone: '11999990000', cpf: null, nascimento: null, observacoes: null }];
    const r = await clientsRepo.importar('c1', linhas);
    expect(sb.de('rpc:importar_clientes')[0].chamadas[0].a[0]).toEqual({ p_clinica: 'c1', p_linhas: linhas });
    expect(r).toEqual([
      { linha: 2, resultado: 'criado', motivo: null, clienteId: 'u1' },
      { linha: 3, resultado: 'erro', motivo: 'CPF inválido.', clienteId: null },
    ]);
  });

  it('erro do banco sobe', async () => {
    sb.responder({ 'rpc:importar_clientes': { error: { message: 'Só o administrador', code: '42501' } } });
    await expect(clientsRepo.importar('c1', [])).rejects.toBeTruthy();
  });
});

describe('e-mail interno', () => {
  it('não aparece como e-mail', () => {
    expect(emailDeVerdade('sem-email.abc@importado.invalid')).toBe('');
    expect(emailDeVerdade('ana@x.com')).toBe('ana@x.com');
    expect(emailDeVerdade(null)).toBe('');
  });

  it('o cliente lido vem sem o e-mail interno', async () => {
    sb.responder({ perfis: { data: { id: 'u1', nome_completo: 'Bia', email: 'sem-email.abc@importado.invalid' } } });
    expect((await clientsRepo.getById('u1'))?.email).toBe('');
  });

  it('definirEmail chama o banco com a clínica', async () => {
    await clientsRepo.definirEmail('c1', 'u1', 'bia@x.com');
    expect(sb.de('rpc:definir_email_cliente')[0].chamadas[0].a[0]).toEqual({
      p_clinica: 'c1',
      p_cliente: 'u1',
      p_email: 'bia@x.com',
    });
  });
});
