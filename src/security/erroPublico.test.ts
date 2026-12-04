// Fase 2, item 2.14 (Avaliação geral, H12), parte do erro: o navegador recebe
// mensagem genérica; o texto do Asaas (com etapa e status) fica só no log.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  ErroParaUsuario,
  MENSAGEM_ERRO_GATEWAY,
  mensagemPublica,
} from '../../supabase/functions/_shared/seguranca.ts';

const ler = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

describe('mensagemPublica', () => {
  it('erro do Asaas vira mensagem genérica e o detalhe vai para o log', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const msg = mensagemPublica(new Error('Cartão recusado [POST /payments → 400]'), 'process-payment');
    expect(msg).toBe(MENSAGEM_ERRO_GATEWAY);
    expect(log).toHaveBeenCalledWith('[process-payment]', 'Cartão recusado [POST /payments → 400]');
    log.mockRestore();
  });

  it('mensagem pensada para o usuário passa como está', () => {
    expect(mensagemPublica(new ErroParaUsuario('PIX indisponível.'), 'x')).toBe('PIX indisponível.');
  });

  it('as funções de pagamento não devolvem o texto cru do erro', () => {
    for (const f of [
      'supabase/functions/process-payment/handler.ts',
      'supabase/functions/payment-method/index.ts',
      'supabase/functions/subscription-create/index.ts',
      'supabase/functions/subscription-manage/index.ts',
    ]) {
      const fonte = ler(f);
      expect(fonte, f).not.toContain('(e as Error)?.message');
      expect(fonte, f).toContain('mensagemPublica(e,');
    }
  });
});
