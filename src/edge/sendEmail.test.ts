// Fase 5, item 5.1: e-mail transacional (send-email e _shared/email).
// Os modelos validam os dados e escapam o que vem de fora; o envio pula os
// endereços importados, usa a chave de idempotência do Resend e não devolve o
// erro do provedor; a função só aceita chamada interna.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  MODELOS,
  MODELOS_CLIENTES,
  MODELOS_CLINICAS,
  montarEmail,
  publico,
  validarDados,
  dataHoraBR,
  type DadosModelo,
  type Modelo,
} from '../../supabase/functions/_shared/email/modelos.ts';
import { modelosAuth } from '../../supabase/functions/_shared/email/auth.ts';
import { enviarEmail, RESEND_URL, type ConfigEnvio } from '../../supabase/functions/_shared/email/enviar.ts';
import { processarEmail } from '../../supabase/functions/send-email/handler.ts';

const raiz = join(__dirname, '../..');
const ler = (p: string) => readFileSync(join(raiz, p), 'utf8').replace(/\r\n/g, '\n');

const EXEMPLOS: { [M in Modelo]: DadosModelo[M] } = {
  boas_vindas: { nome: 'Ana', clinica: 'Espaço Bella', trialAte: '2027-01-07', linkAcesso: 'https://lembre.app.br/login' },
  convite_equipe: { nome: 'Júlia', clinica: 'Espaço Bella', acesso: 'Profissional', linkCriarSenha: 'https://proj.supabase.co/auth/v1/verify?token=abc&type=recovery&redirect_to=https://lembre.app.br/redefinir-senha' },
  boas_vindas_conta: { nome: 'Carla', linkClinicas: 'https://lembre.app.br/clinicas' },
  boas_vindas_cliente: {
    nomeCliente: 'Carla',
    clinica: 'Espaço Bella',
    endereco: 'Rua das Flores, 10',
    linkAgendar: 'https://lembre.app.br/c/espaco-bella',
  },
  agendamento_confirmado: {
    nomeCliente: 'Carla',
    clinica: 'Espaço Bella',
    servico: 'Limpeza de pele',
    profissional: 'Júlia',
    inicio: '2026-12-15T17:30:00Z', // 14h30 em São Paulo
    endereco: 'Rua das Flores, 10',
    linkAgendamentos: 'https://lembre.app.br/meus-agendamentos',
  },
  agendamento_reagendado: {
    nomeCliente: 'Carla',
    clinica: 'Espaço Bella',
    servico: 'Limpeza de pele',
    profissional: 'Júlia',
    anterior: '2026-12-15T17:30:00Z', // terça 14h30 em São Paulo
    inicio: '2026-12-18T13:00:00Z', // sexta 10h00
    endereco: 'Rua das Flores, 10',
    linkAgendamentos: 'https://lembre.app.br/agenda',
  },
  recibo: {
    nomeCliente: 'Carla',
    clinica: 'Espaço Bella',
    descricao: 'Limpeza de pele',
    valor: 180,
    pagoEm: '2026-12-15T18:40:00Z',
    formaPagamento: 'Pix',
  },
  retorno_procedimento: {
    nomeCliente: 'Carla',
    clinica: 'Espaço Bella',
    servico: 'Toxina botulínica',
    feitoEm: '2026-08-18T17:00:00Z',
    retornoDias: 120,
    linkAgendar: 'https://lembre.app.br/c/espaco-bella/servico-detalhes?id=srv-1',
    linkParar: 'https://lembre.app.br/retorno/parar/tok-1',
  },
  sentimos_sua_falta: {
    nomeCliente: 'Carla',
    clinica: 'Espaço Bella',
    ultimaVisita: '2026-09-02T17:00:00Z',
    linkAgendar: 'https://lembre.app.br/c/espaco-bella',
    linkParar: 'https://lembre.app.br/retorno/parar/tok-1',
  },
  orcamento_enviado: {
    nomeCliente: 'Carla',
    clinica: 'Espaço Bella',
    profissional: 'Júlia Lima',
    total: 998.1,
    validade: '2026-12-31',
    sinalPercentual: 30,
    linkOrcamento: 'https://lembre.app.br/orcamento/tok-orc',
  },
  orcamento_vencendo: {
    nomeCliente: 'Carla',
    clinica: 'Espaço Bella',
    total: 998.1,
    validade: '2026-12-31',
    linkOrcamento: 'https://lembre.app.br/orcamento/tok-orc',
  },
  parabens_aniversario: {
    nomeCliente: 'Carla',
    clinica: 'Espaço Bella',
    codigo: 'ANIVERCARLA7KX',
    desconto: '10% de desconto',
    validade: '2027-01-19',
    linkAgendar: 'https://lembre.app.br/c/espaco-bella?cupom=ANIVERCARLA7KX',
    linkParar: 'https://lembre.app.br/retorno/parar/tok-1',
  },
  orientacoes_pos: {
    nomeCliente: 'Carla',
    clinica: 'Espaço Bella',
    titulo: 'Cuidados após a limpeza de pele',
    servico: 'Limpeza de pele',
    profissional: 'Júlia Lima',
    data: '2026-12-21',
    linkVer: 'https://lembre.app.br/minhas-orientacoes/abc',
  },
  avaliacao_lembrete: {
    nomeCliente: 'Carla',
    clinica: 'Espaço Bella',
    servico: 'Limpeza de pele',
    profissional: 'Júlia Lima',
    data: '2026-12-21',
    linkAvaliar: 'https://lembre.app.br/avaliar-atendimento?id=abc',
  },
  fatura_assinatura: {
    nome: 'Ana',
    clinica: 'Espaço Bella',
    plano: 'Essencial',
    valor: 99.9,
    vencimento: '2027-01-07',
    linkFatura: 'https://www.asaas.com/i/abc',
  },
  inadimplencia: {
    nome: 'Ana',
    clinica: 'Espaço Bella',
    valor: 99.9,
    vencimento: '2027-01-07',
    bloqueioEm: '2027-01-14',
    linkFatura: 'https://www.asaas.com/i/abc',
  },
  trial_acabando: {
    nome: 'Ana',
    clinica: 'Espaço Bella',
    trialAte: '2027-01-07',
    diasRestantes: 3,
    linkAssinatura: 'https://lembre.app.br/admin/assinatura',
  },
};

const config = (fetchFalso: typeof fetch): ConfigEnvio => ({
  apiKey: 're_teste',
  remetente: 'naoresponda@lembre.app.br',
  fetch: fetchFalso,
});

let fetchFalso: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchFalso = vi.fn(async () => new Response(JSON.stringify({ id: 'em_1' }), { status: 200 }));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const enviado = () => {
  const [url, init] = fetchFalso.mock.calls[0] as [string, RequestInit];
  return { url, headers: init.headers as Record<string, string>, corpo: JSON.parse(String(init.body)) };
};

describe('modelos de e-mail', () => {
  it.each(MODELOS)('%s: os dados de exemplo passam e o e-mail sai com assunto, HTML e texto', (modelo) => {
    const v = validarDados(modelo, EXEMPLOS[modelo]);
    expect(v.ok).toBe(true);
    const email = montarEmail(modelo, EXEMPLOS[modelo] as never);
    expect(email.assunto.length).toBeGreaterThan(5);
    expect(email.assunto).not.toMatch(/[\r\n]/);
    expect(email.html).toMatch(/^<!DOCTYPE html>/);
    expect(email.html).toContain('<img src="https://lembre.app.br/lembre-escrito.jpeg"');
    expect(email.html).toContain('alt="Lembrê"');
    expect(email.texto).toContain('Lembrê · lembre.app.br');
    expect(email.html + email.texto).not.toMatch(/undefined|null|NaN/);
  });

  it('data com hora sai no fuso de São Paulo', () => {
    expect(dataHoraBR('2026-12-15T17:30:00Z')).toBe('terça-feira, 15/12/2026 às 14:30');
    const email = montarEmail('agendamento_confirmado', EXEMPLOS.agendamento_confirmado);
    expect(email.assunto).toBe('Agendamento confirmado: Limpeza de pele em 15/12');
    // A clínica vai nas linhas, antes do profissional, e não no texto de cima.
    expect(email.texto).toContain(
      'Serviço: Limpeza de pele\nData e hora: terça-feira, 15/12/2026 às 14:30\nClínica: Espaço Bella\nProfissional: Júlia\nEndereço: Rua das Flores, 10',
    );
    // Vale para a confirmação da clínica e para a da própria cliente.
    expect(email.texto).toContain('Olá, Carla! O seu agendamento está confirmado.');
  });

  it('reagendamento: assunto com a nova data, a data anterior e a nova no corpo', () => {
    const email = montarEmail('agendamento_reagendado', EXEMPLOS.agendamento_reagendado);
    expect(email.assunto).toBe('Reagendamento realizado: Limpeza de pele em 18/12');
    expect(email.texto).toContain('Reagendamento realizado com sucesso');
    expect(email.texto).toContain('Olá, Carla! O seu agendamento foi reagendado.');
    expect(email.texto).toContain(
      'Serviço: Limpeza de pele\nData anterior: terça-feira, 15/12/2026 às 14:30\nNova data: sexta-feira, 18/12/2026 às 10:00\nClínica: Espaço Bella\nProfissional: Júlia\nEndereço: Rua das Flores, 10',
    );
    expect(email.texto).toContain('Ver meus agendamentos: https://lembre.app.br/agenda');
  });

  it('boas-vindas ao Lembrê: a conta que a cliente criou sozinha fala do sistema, não de uma clínica', () => {
    const email = montarEmail('boas_vindas_conta', EXEMPLOS.boas_vindas_conta);
    expect(email.assunto).toBe('Boas-vindas ao Lembrê');
    expect(email.texto).toContain('Olá, Carla! A sua conta no Lembrê está pronta.');
    expect(email.texto).toContain(
      '1º passo: Escolha uma clínica\n2º passo: Escolha o serviço e o horário\n3º passo: Receba a confirmação por e-mail',
    );
    expect(email.texto).toContain('Conhecer clínicas: https://lembre.app.br/clinicas');
    expect(email.texto).toContain('criou uma conta no Lembrê');
    expect(email.texto).not.toContain('Clínica:');
    expect(publico('boas_vindas_conta')).toBe('cliente');
  });

  it('boas-vindas da clínica: agendar; cadastrada pela equipe, criar a senha primeiro', () => {
    const peloPedido = montarEmail('boas_vindas_cliente', EXEMPLOS.boas_vindas_cliente);
    expect(peloPedido.assunto).toBe('Boas-vindas: Espaço Bella');
    expect(peloPedido.texto).toContain('Clínica: Espaço Bella\nEndereço: Rua das Flores, 10');
    expect(peloPedido.texto).toContain('Agendar horário: https://lembre.app.br/c/espaco-bella');
    expect(peloPedido.texto).not.toContain('senha');

    const pelaEquipe = montarEmail('boas_vindas_cliente', {
      ...EXEMPLOS.boas_vindas_cliente,
      linkCriarSenha: 'https://lembre.app.br/esqueci-senha',
    });
    expect(pelaEquipe.texto).toContain('A clínica criou o seu cadastro no Lembrê.');
    expect(pelaEquipe.texto).toContain('Criar minha senha: https://lembre.app.br/esqueci-senha');
    // O botão abre direto a tela de criar senha; se o link vencer, o "Esqueci a senha" resolve.
    expect(pelaEquipe.texto).toContain('use "Esqueci minha senha" na tela de entrar, com este e-mail');
  });

  it('boas-vindas do dono: o botão confirma o e-mail e entra', () => {
    const { texto } = montarEmail('boas_vindas', EXEMPLOS.boas_vindas);
    expect(texto).toContain('Confirmar e-mail e entrar: https://lembre.app.br/login');
    expect(texto).toContain('Para entrar, confirme o seu e-mail pelo botão abaixo.');
    expect(texto).toContain('use "Esqueci minha senha" na tela de entrar');
  });

  it('convite da equipe: a clínica, o acesso e o botão de criar a senha', () => {
    const email = montarEmail('convite_equipe', EXEMPLOS.convite_equipe);
    expect(email.assunto).toBe('Espaço Bella adicionou você à equipe no Lembrê');
    expect(email.texto).toContain('Olá, Júlia! Espaço Bella cadastrou você na equipe do Lembrê, o sistema de agenda da clínica.');
    expect(email.texto).toContain('Clínica: Espaço Bella\nAcesso: Profissional');
    expect(email.texto).toContain(`Criar minha senha: ${EXEMPLOS.convite_equipe.linkCriarSenha}`);
    expect(email.texto).toContain('use "Esqueci minha senha" na tela de entrar, com este e-mail');
    expect(email.texto).toContain('Se você não conhece esta clínica, ignore este e-mail.');
    expect(email.texto).toContain('adicionou você à equipe dela no Lembrê');
    expect(publico('convite_equipe')).toBe('clinica');
  });

  it('recibo: a clínica é a primeira linha, com data e hora', () => {
    const { texto } = montarEmail('recibo', EXEMPLOS.recibo);
    expect(texto).toContain('Olá, Carla! O seu pagamento foi registrado. Guarde este e-mail como recibo.');
    expect(texto).toContain(
      'Clínica: Espaço Bella\nDescrição: Limpeza de pele\nValor: R$ 180,00\nData e hora: terça-feira, 15/12/2026 às 15:40\nForma de pagamento: Pix',
    );
  });

  it('retorno: o serviço, quando foi feito, o prazo, o botão de agendar e o link de parar no rodapé', () => {
    const email = montarEmail('retorno_procedimento', EXEMPLOS.retorno_procedimento);
    expect(email.assunto).toBe('Hora do retorno: Toxina botulínica');
    expect(email.texto).toContain(
      'Olá, Carla! Você fez Toxina botulínica em 18/08/2026, e o retorno recomendado pela clínica é em 120 dias.',
    );
    expect(email.texto).toContain('Agendar o retorno: https://lembre.app.br/c/espaco-bella/servico-detalhes?id=srv-1');
    expect(email.texto).toContain('Parar de receber os avisos de retorno: https://lembre.app.br/retorno/parar/tok-1');
    expect(email.html).toContain('<a href="https://lembre.app.br/retorno/parar/tok-1"');
    expect(publico('retorno_procedimento')).toBe('cliente');
  });

  it('sentimos sua falta: a última visita, agendar e o link de parar', () => {
    const email = montarEmail('sentimos_sua_falta', EXEMPLOS.sentimos_sua_falta);
    expect(email.assunto).toBe('Sentimos sua falta: Espaço Bella');
    expect(email.texto).toContain('a sua última visita foi em 02/09/2026');
    expect(email.texto).toContain('Agendar horário: https://lembre.app.br/c/espaco-bella');
    expect(email.texto).toContain('Parar de receber estes avisos: https://lembre.app.br/retorno/parar/tok-1');
  });

  it('orçamento: total, validade, sinal e o botão que abre o link (sem login)', () => {
    const email = montarEmail('orcamento_enviado', EXEMPLOS.orcamento_enviado);
    expect(email.assunto).toBe('Orçamento de Espaço Bella');
    expect(email.texto).toContain('Olá, Carla! Espaço Bella preparou um orçamento para você.');
    expect(email.texto).toContain('Total: R$ 998,10');
    expect(email.texto).toContain('Válido até: 31/12/2026');
    expect(email.texto).toContain('Sinal: 30% do total, na aprovação');
    expect(email.texto).toContain('Profissional: Júlia Lima');
    expect(email.texto).toContain('Ver o orçamento: https://lembre.app.br/orcamento/tok-orc');
    expect(publico('orcamento_enviado')).toBe('cliente');
  });

  it('orçamento sem sinal nem profissional: essas linhas não aparecem', () => {
    const { sinalPercentual: _s, profissional: _p, ...resto } = EXEMPLOS.orcamento_enviado;
    expect(validarDados('orcamento_enviado', resto).ok).toBe(true);
    const { texto } = montarEmail('orcamento_enviado', resto);
    expect(texto).not.toContain('Sinal:');
    expect(texto).not.toContain('Profissional:');
    expect(validarDados('orcamento_enviado', { ...resto, linkOrcamento: 'http://x' })).toEqual({ ok: false, campo: 'linkOrcamento' });
  });

  it('orçamento perto de vencer: a validade e o botão; aguardando o pagamento, o quanto falta', () => {
    const email = montarEmail('orcamento_vencendo', EXEMPLOS.orcamento_vencendo);
    expect(email.assunto).toBe('Seu orçamento de Espaço Bella vale até 31/12/2026');
    expect(email.texto).toContain('Olá, Carla! O orçamento que Espaço Bella preparou para você vale até 31/12/2026.');
    expect(email.texto).toContain('Total: R$ 998,10');
    expect(email.texto).toContain('Ver o orçamento: https://lembre.app.br/orcamento/tok-orc');
    expect(email.texto).not.toContain('Pagar online');
    expect(publico('orcamento_vencendo')).toBe('cliente');

    const pagar = montarEmail('orcamento_vencendo', { ...EXEMPLOS.orcamento_vencendo, pagarOnline: 299.43 });
    expect(pagar.assunto).toBe('Falta o pagamento do orçamento de Espaço Bella');
    expect(pagar.texto).toContain('Você aprovou o orçamento de Espaço Bella. Para confirmar, pague online até 31/12/2026.');
    expect(pagar.texto).toContain('Pagar online: a partir de R$ 299,43');
    expect(pagar.texto).toContain('Pagar o orçamento: https://lembre.app.br/orcamento/tok-orc');
    expect(validarDados('orcamento_vencendo', { ...EXEMPLOS.orcamento_vencendo, linkOrcamento: 'http://x' })).toEqual({
      ok: false,
      campo: 'linkOrcamento',
    });
  });

  it('parabéns: o presente, o código, a validade, o botão com o cupom e o link de parar', () => {
    const email = montarEmail('parabens_aniversario', EXEMPLOS.parabens_aniversario);
    expect(email.assunto).toBe('Feliz aniversário, Carla!');
    expect(email.texto).toContain('Olá, Carla! Toda a equipe de Espaço Bella deseja um dia lindo para você.');
    expect(email.texto).toContain('Para comemorar, preparamos um presente: 10% de desconto em qualquer serviço.');
    expect(email.texto).toContain('Código: ANIVERCARLA7KX');
    expect(email.texto).toContain('Válido até: 19/01/2027');
    expect(email.texto).toContain('Agendar com o presente: https://lembre.app.br/c/espaco-bella?cupom=ANIVERCARLA7KX');
    expect(email.texto).toContain('Parar de receber estes avisos: https://lembre.app.br/retorno/parar/tok-1');
    expect(publico('parabens_aniversario')).toBe('cliente');
  });

  it('parabéns sem presente: sem código nem validade, e o botão de agendar', () => {
    const { codigo: _c, desconto: _d, validade: _v, ...resto } = EXEMPLOS.parabens_aniversario;
    expect(validarDados('parabens_aniversario', { ...resto, linkAgendar: 'https://lembre.app.br/c/espaco-bella' }).ok).toBe(true);
    const email = montarEmail('parabens_aniversario', { ...resto, linkAgendar: 'https://lembre.app.br/c/espaco-bella' });
    expect(email.texto).not.toContain('Código:');
    expect(email.texto).not.toContain('presente');
    expect(email.texto).toContain('Agendar horário: https://lembre.app.br/c/espaco-bella');
    expect(validarDados('parabens_aniversario', { ...EXEMPLOS.parabens_aniversario, validade: '19/01/2027' })).toEqual({
      ok: false,
      campo: 'validade',
    });
  });

  it('orientações: o título, o serviço, a data e o botão que abre no app, sem descadastro', () => {
    const email = montarEmail('orientacoes_pos', EXEMPLOS.orientacoes_pos);
    expect(email.assunto).toBe('Cuidados depois do seu atendimento: Espaço Bella');
    expect(email.texto).toContain(
      'Olá, Carla! Espaço Bella enviou as orientações para depois do seu atendimento de Limpeza de pele, com os produtos para usar em casa.',
    );
    expect(email.texto).toContain('Orientações: Cuidados após a limpeza de pele');
    expect(email.texto).toContain('Profissional: Júlia Lima');
    expect(email.texto).toContain('Data: 21/12/2026');
    expect(email.texto).toContain('Ver as orientações: https://lembre.app.br/minhas-orientacoes/abc');
    expect(email.html).not.toContain('Parar de receber');
    expect(publico('orientacoes_pos')).toBe('cliente');
  });

  it('orientações sem serviço, profissional e data: só o título e o botão', () => {
    const { servico: _s, profissional: _p, data: _d, ...resto } = EXEMPLOS.orientacoes_pos;
    expect(validarDados('orientacoes_pos', resto).ok).toBe(true);
    const email = montarEmail('orientacoes_pos', resto);
    expect(email.texto).toContain('depois do seu atendimento, com os produtos');
    expect(email.texto).not.toContain('Serviço:');
    expect(validarDados('orientacoes_pos', { ...resto, titulo: 'linha 1\nlinha 2' })).toEqual({ ok: false, campo: 'titulo' });
  });

  it('lembrete de avaliar: o serviço, a data e o botão que abre a avaliação, sem descadastro', () => {
    const email = montarEmail('avaliacao_lembrete', EXEMPLOS.avaliacao_lembrete);
    expect(email.assunto).toBe('Como foi seu atendimento em Espaço Bella?');
    expect(email.texto).toContain(
      'Olá, Carla! Seu atendimento de Limpeza de pele em Espaço Bella ainda está sem nota.',
    );
    expect(email.texto).toContain('Profissional: Júlia Lima');
    expect(email.texto).toContain('Data: 21/12/2026');
    expect(email.texto).toContain('Dar minha nota: https://lembre.app.br/avaliar-atendimento?id=abc');
    expect(email.texto).toContain('Este é o único lembrete sobre este atendimento.');
    expect(email.html).not.toContain('Parar de receber');
    expect(publico('avaliacao_lembrete')).toBe('cliente');
  });

  it('lembrete de avaliar sem serviço, profissional e data: só o pedido e o botão', () => {
    const { servico: _s, profissional: _p, data: _d, ...resto } = EXEMPLOS.avaliacao_lembrete;
    expect(validarDados('avaliacao_lembrete', resto).ok).toBe(true);
    const email = montarEmail('avaliacao_lembrete', resto);
    expect(email.texto).toContain('Olá, Carla! Seu atendimento em Espaço Bella ainda está sem nota.');
    expect(email.texto).not.toContain('Serviço:');
    expect(validarDados('avaliacao_lembrete', { ...resto, linkAvaliar: 'javascript:alert(1)' })).toEqual({
      ok: false,
      campo: 'linkAvaliar',
    });
  });

  it('sem descadastro, o rodapé não ganha link', () => {
    const { html } = montarEmail('recibo', EXEMPLOS.recibo);
    expect(html).not.toContain('Parar de receber');
  });

  it('e-mails separados: clientes (agendamento e recibo) e clínicas (conta e mensalidade do Lembrê)', () => {
    expect([...MODELOS_CLIENTES]).toEqual([
      'boas_vindas_conta',
      'boas_vindas_cliente',
      'agendamento_confirmado',
      'agendamento_reagendado',
      'recibo',
      'retorno_procedimento',
      'sentimos_sua_falta',
      'orcamento_enviado',
      'orcamento_vencendo',
      'parabens_aniversario',
      'orientacoes_pos',
      'avaliacao_lembrete',
    ]);
    expect([...MODELOS_CLINICAS]).toEqual(['boas_vindas', 'fatura_assinatura', 'inadimplencia', 'trial_acabando', 'convite_equipe']);
    expect(MODELOS.filter((m) => publico(m) === 'cliente')).toEqual([...MODELOS_CLIENTES]);
    // O convite vai para quem entra na equipe, não para quem administra.
    for (const m of MODELOS_CLINICAS.filter((x) => x !== 'convite_equipe')) {
      const { texto } = montarEmail(m, EXEMPLOS[m] as never);
      expect(texto).toContain('Clínica: Espaço Bella');
      expect(texto).toContain('administra uma clínica no Lembrê');
    }
    // A cobrança da clínica é a mensalidade do sistema, nunca "assinatura de <clínica>".
    for (const m of ['fatura_assinatura', 'inadimplencia'] as const) {
      const { assunto, texto } = montarEmail(m, EXEMPLOS[m] as never);
      expect(assunto + texto).toMatch(/mensalidade do Lembrê/i);
      expect(texto).not.toMatch(/assinatura de/);
    }
  });

  it('data sem hora não anda um dia por causa do fuso', () => {
    const email = montarEmail('fatura_assinatura', EXEMPLOS.fatura_assinatura);
    expect(email.assunto).toBe('Mensalidade do Lembrê: R$ 99,90, vence em 07/01/2027');
  });

  it('o que vem de fora é escapado no HTML', () => {
    const dados = { ...EXEMPLOS.boas_vindas, nome: '<script>alert(1)</script>', clinica: 'Bella & "Cia"' };
    const { html } = montarEmail('boas_vindas', dados);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('Bella &amp; &quot;Cia&quot;');
  });

  it('campos opcionais ausentes não deixam linha vazia', () => {
    const { profissional: _p, endereco: _e, ...sem } = EXEMPLOS.agendamento_confirmado;
    const { texto } = montarEmail('agendamento_confirmado', sem);
    expect(texto).not.toContain('Profissional');
    expect(texto).not.toContain('Endereço');
    const recibo = montarEmail('recibo', EXEMPLOS.recibo);
    expect(recibo.texto).not.toContain('Ver recibo');
    expect(recibo.texto).toContain('não substitui a nota fiscal');
  });

  it('trial: hoje, amanhã e N dias', () => {
    const assunto = (n: number) => montarEmail('trial_acabando', { ...EXEMPLOS.trial_acabando, diasRestantes: n }).assunto;
    expect(assunto(0)).toBe('Seu teste do Lembrê termina hoje');
    expect(assunto(1)).toBe('Seu teste do Lembrê termina amanhã');
    expect(assunto(5)).toBe('Seu teste do Lembrê termina em 5 dias');
  });

  it.each([
    ['campo obrigatório ausente', { ...EXEMPLOS.boas_vindas, nome: undefined }, 'nome'],
    ['link que não é https', { ...EXEMPLOS.boas_vindas, linkAcesso: 'javascript:alert(1)' }, 'linkAcesso'],
    ['link http', { ...EXEMPLOS.boas_vindas, linkAcesso: 'http://lembre.app.br' }, 'linkAcesso'],
    ['data inválida', { ...EXEMPLOS.boas_vindas, trialAte: '2027-13-45' }, 'trialAte'],
    ['texto com quebra de linha', { ...EXEMPLOS.boas_vindas, clinica: 'Bella\r\nBcc: x@y.z' }, 'clinica'],
    ['texto longo demais', { ...EXEMPLOS.boas_vindas, nome: 'a'.repeat(201) }, 'nome'],
  ])('recusa %s', (_caso, dados, campo) => {
    expect(validarDados('boas_vindas', dados)).toEqual({ ok: false, campo });
  });

  it('recusa valor negativo, texto no lugar de número e dias fracionados', () => {
    expect(validarDados('recibo', { ...EXEMPLOS.recibo, valor: -1 })).toEqual({ ok: false, campo: 'valor' });
    expect(validarDados('recibo', { ...EXEMPLOS.recibo, valor: '180' })).toEqual({ ok: false, campo: 'valor' });
    expect(validarDados('trial_acabando', { ...EXEMPLOS.trial_acabando, diasRestantes: 1.5 })).toEqual({
      ok: false,
      campo: 'diasRestantes',
    });
    expect(validarDados('recibo', null)).toEqual({ ok: false, campo: 'dados' });
  });
});

describe('enviarEmail', () => {
  it('chama o Resend com remetente, destino, assunto, HTML, texto e a tag do modelo', async () => {
    const r = await enviarEmail(config(fetchFalso as never), {
      para: 'ana@exemplo.com',
      modelo: 'boas_vindas',
      dados: EXEMPLOS.boas_vindas,
    });
    expect(r).toEqual({ ok: true, id: 'em_1' });
    const { url, headers, corpo } = enviado();
    expect(url).toBe(RESEND_URL);
    expect(headers.Authorization).toBe('Bearer re_teste');
    expect(headers['Idempotency-Key']).toBeUndefined();
    expect(corpo.from).toBe('"Lembrê" <naoresponda@lembre.app.br>');
    expect(corpo.to).toEqual(['ana@exemplo.com']);
    expect(corpo.subject).toBe('Boas-vindas ao Lembrê, Ana');
    expect(corpo.html).toContain('https://lembre.app.br/login');
    expect(corpo.text).toContain('Confirmar e-mail e entrar: https://lembre.app.br/login');
    expect(corpo.tags).toEqual([{ name: 'modelo', value: 'boas_vindas' }]);
    expect(corpo.reply_to).toBeUndefined();
  });

  it('e-mail para a cliente sai com o nome da clínica e responde para a clínica', async () => {
    await enviarEmail(config(fetchFalso as never), {
      para: 'carla@exemplo.com',
      modelo: 'recibo',
      dados: { ...EXEMPLOS.recibo, clinica: 'Bella "<Cia>"' },
      chave: 'recibo:pay_123',
      responderPara: 'contato@bella.com.br',
    });
    const { headers, corpo } = enviado();
    expect(corpo.from).toBe('"Bella Cia via Lembrê" <naoresponda@lembre.app.br>');
    expect(corpo.reply_to).toBe('contato@bella.com.br');
    expect(headers['Idempotency-Key']).toBe('recibo:pay_123');
  });

  it('pula o endereço interno das clientes importadas sem chamar o Resend', async () => {
    const r = await enviarEmail(config(fetchFalso as never), {
      para: 'c-123@IMPORTADO.invalid',
      modelo: 'agendamento_confirmado',
      dados: EXEMPLOS.agendamento_confirmado,
    });
    expect(r).toEqual({ ok: true, pulado: 'endereco_importado' });
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it.each([
    ['modelo desconhecido', { modelo: 'spam' }, { ok: false, code: 'modelo_invalido' }],
    ['destino inválido', { para: 'ana' }, { ok: false, code: 'email_invalido' }],
    ['destino com vírgula (dois endereços)', { para: 'a@x.com,b@y.com' }, { ok: false, code: 'email_invalido' }],
    ['resposta inválida', { responderPara: 'x' }, { ok: false, code: 'email_invalido' }],
    ['chave com espaço', { chave: 'a b' }, { ok: false, code: 'chave_invalida' }],
    ['dados incompletos', { dados: {} }, { ok: false, code: 'dados_invalidos', campo: 'nome' }],
  ])('recusa %s sem chamar o Resend', async (_caso, troca, esperado) => {
    const r = await enviarEmail(config(fetchFalso as never), {
      para: 'ana@exemplo.com',
      modelo: 'boas_vindas',
      dados: EXEMPLOS.boas_vindas,
      ...(troca as object),
    });
    expect(r).toEqual(esperado);
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it('erro do Resend volta só o código; o detalhe fica no log', async () => {
    fetchFalso.mockResolvedValueOnce(new Response('{"message":"domain not verified: re_teste"}', { status: 403 }));
    const r = await enviarEmail(config(fetchFalso as never), {
      para: 'ana@exemplo.com',
      modelo: 'boas_vindas',
      dados: EXEMPLOS.boas_vindas,
    });
    expect(r).toEqual({ ok: false, code: 'provedor', status: 403 });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('domain not verified'));
  });
});

describe('send-email (handler)', () => {
  const SERVICE = 'service-role-key';
  const deps = (envio: ConfigEnvio | null = config(fetchFalso as never)) => ({
    segredos: { cronSecret: 'segredo-cron', serviceKey: SERVICE },
    envio,
  });
  const pedido = (headers: Record<string, string>, corpo: unknown = {
    para: 'ana@exemplo.com',
    modelo: 'boas_vindas',
    dados: EXEMPLOS.boas_vindas,
  }) =>
    new Request('https://x.supabase.co/functions/v1/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
    });

  it('sem a service_role nem o CRON_SECRET: 401 e nada sai', async () => {
    const semChave: Record<string, string>[] = [{}, { Authorization: 'Bearer anon-key' }, { 'x-cron-secret': 'errado' }];
    for (const h of semChave) {
      const r = await processarEmail(pedido(h), deps());
      expect(r.status).toBe(401);
    }
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it('com a service_role ou o CRON_SECRET: envia', async () => {
    const r1 = await processarEmail(pedido({ Authorization: `Bearer ${SERVICE}` }), deps());
    expect(r1.status).toBe(200);
    expect(await r1.json()).toEqual({ ok: true, id: 'em_1' });
    const r2 = await processarEmail(pedido({ 'x-cron-secret': 'segredo-cron' }), deps());
    expect(r2.status).toBe(200);
  });

  it('só POST', async () => {
    const r = await processarEmail(new Request('https://x/send-email', { method: 'GET' }), deps());
    expect(r.status).toBe(405);
  });

  it('sem RESEND_API_KEY: 503', async () => {
    const r = await processarEmail(pedido({ Authorization: `Bearer ${SERVICE}` }), deps(null));
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ ok: false, code: 'email_nao_configurado' });
  });

  it('corpo inválido: 400; erro do provedor: 502', async () => {
    const auth = { Authorization: `Bearer ${SERVICE}` };
    expect((await processarEmail(pedido(auth, 'não é json'), deps())).status).toBe(400);
    expect((await processarEmail(pedido(auth, { para: 'ana@exemplo.com', modelo: 'x', dados: {} }), deps())).status).toBe(400);
    fetchFalso.mockResolvedValueOnce(new Response('falhou', { status: 500 }));
    expect((await processarEmail(pedido(auth), deps())).status).toBe(502);
  });
});

describe('e-mails do login (Supabase Auth)', () => {
  it('supabase/templates/ está igual ao que auth.ts gera (rode scripts/email/gerar-modelos-auth.mts)', () => {
    for (const m of modelosAuth()) {
      expect(ler(`supabase/templates/${m.arquivo}`), m.arquivo).toBe(m.html);
    }
  });

  it('cada modelo tem o link do Supabase no botão, o logo e o assunto no config.toml', () => {
    const cfg = ler('supabase/config.toml');
    for (const m of modelosAuth()) {
      expect(m.html).toContain('href="{{ .ConfirmationURL }}"');
      expect(m.html).toContain('<img src="https://lembre.app.br/lembre-escrito.jpeg"');
      expect(cfg).toContain(
        `[auth.email.template.${m.tipo}]\nsubject = "${m.assunto}"\ncontent_path = "./supabase/templates/${m.arquivo}"`,
      );
    }
    const troca = modelosAuth().find((m) => m.tipo === 'email_change')!;
    expect(troca.html).toContain('{{ .NewEmail }}');
  });
});
