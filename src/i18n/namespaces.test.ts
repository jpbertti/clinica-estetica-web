import { describe, it, expect } from 'vitest';
import { ptBR } from './completo';
import enUS from './en-US';
import { chaveNotificacao } from '@/features/notificacoes/display';

// 7.11: as chaves são `area.item`, com a área por inteiro e em português.
// Área nova entra nesta lista. Abreviação (`cli.`, `lp.`, `cfm.`) não entra.
const NAMESPACES = [
  'acessos', 'admin', 'adminNovoAgendamento', 'adminRelatorioDetalhe', 'adminRelatorios',
  'agenda', 'agendaVisao', 'agendamentoDetalhe', 'almoco', 'avisosCelular', 'anamnese', 'aniversarios', 'appCliente', 'biblioteca',
  'assinar', 'assinatura', 'autenticacao', 'boasVindas', 'cadastroClinica', 'caixa',
  'caixaHistorico', 'cancelarAgendamento', 'centralAtividades', 'checkout',
  'clienteDetalhe', 'clienteNovo', 'clinica', 'comum', 'configuracoes', 'confirmacao',
  'confirmarDigitando', 'cookies', 'cpf', 'cupomClinica', 'data', 'detalhesClinica', 'dia', 'equipe', 'erro',
  'erroAgendamento', 'escolherClinica', 'etapas', 'evolucao', 'expediente', 'fidelidade', 'financeiro',
  'faltas', 'formaPagamento', 'formulario', 'foto', 'gatewayPagamento', 'gerenciadorPacotes',
  'guia', 'guiaCliente', 'horariosClinica', 'importarClientes', 'insumos', 'landing', 'legal',
  'landingNova', 'lembreteAcao', 'lembretes', 'link', 'linhaTempo', 'listaClinicas', 'listaEspera', 'lote', 'mensalidades',
  'metadados', 'modelos', 'naoEncontrado', 'navegacao', 'nfse', 'notificacoes',
  'notificacoesUsuario', 'novoAgendamento', 'opcoesPagamento', 'orientacoes', 'pacoteForm', 'pagar', 'painel',
  'papel', 'pedidosVinculo', 'presenca', 'periodo', 'periodoTeste', 'plano', 'primeirosPassos',
  'procedimentoForm', 'produtoForm', 'produtos', 'profissionaisAdmin', 'profissional',
  'orcamento', 'profissionalForm', 'prontuario', 'promocoes', 'reagendar', 'recursoBloqueado', 'retornos', 'registrarPagamento',
  'relatorioDetalhe', 'relatorios', 'reserva', 'sair', 'rascunho', 'satisfacao', 'seletorCliente', 'senha',
  'servicos', 'status', 'sucesso', 'superClientes', 'superClinicas', 'superCupons',
  'suaPagina', 'superMenu', 'superPainel', 'taxa', 'termo', 'tipoAtividade', 'trocarClinica',
  'trocarProfissional', 'vincular',
];

const areas = (dic: Record<string, string>) => [...new Set(Object.keys(dic).map((k) => k.split('.')[0]))];

describe('i18n: namespaces por inteiro', () => {
  it('toda área do português está na lista', () => {
    expect(areas(ptBR).filter((a) => !NAMESPACES.includes(a))).toEqual([]);
  });

  it('toda área do inglês está na lista', () => {
    expect(areas(enUS).filter((a) => !NAMESPACES.includes(a))).toEqual([]);
  });

  it('a lista não guarda área que saiu do dicionário', () => {
    expect(NAMESPACES.filter((a) => !areas(ptBR).includes(a))).toEqual([]);
  });

  it('notificação gravada com a chave antiga (notif.) ainda acha o texto', () => {
    expect(chaveNotificacao('notif.points.title')).toBe('notificacoes.points.title');
    expect(chaveNotificacao('notif.points.msg') in ptBR).toBe(true);
    expect(chaveNotificacao('notificacoes.booking.msg')).toBe('notificacoes.booking.msg');
  });
});
