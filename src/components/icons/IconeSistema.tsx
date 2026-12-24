import type { ComponentType } from 'react';
import { cn } from '@/lib/cn';
import { VERSAO_ICONE_SISTEMA } from './versoesIconesSistema';

/**
 * Ícones ilustrados da biblioteca do sistema (`public/icons/icones-sistema`).
 *
 * Regra de tamanho (DESIGN.md › Ícones ilustrados): todo ícone ilustrado tem
 * o MESMO tamanho, em qualquer lugar. Por isso:
 * - todo arquivo passa por `scripts/icones/padronizar-icone.sh` (borda vazia
 *   cortada, folga de 2% de cada lado, 256×256, AVIF com a transparência num quadro
 *   de alfa, o formato mais leve): o desenho ocupa o quadro igual;
 * - a peça trava o tamanho em 28px (`TAMANHO_ICONE_SISTEMA`) e ignora o tamanho
 *   que vier na classe; a margem negativa de cima e de baixo mantém a altura
 *   das linhas onde antes havia um ícone de 20px.
 * São imagens coloridas: não herdam a cor do texto, então o item marcado
 * continua sinalizado pelo fundo e pelo texto.
 * Nunca renomear um arquivo da pasta sem trocar o nome aqui.
 */
export const ICONES_SISTEMA_USADOS = [
  'dashboard',
  'calendario',
  'whatsapp',
  'vazio-lista-espera',
  'vazio-procedimentos',
  'retorno-cliente',
  'aniversario',
  'orcamentos',
  'vazio-profissionais',
  'produtos',
  'insumos',
  'caixa-registradora',
  'link-pagamento',
  'cupom',
  'financeiro',
  'relatorios',
  'planos-cobrancas',
  'configuracoes',
  'mais',
  'sair',
  'informacoes',
  'relogio',
  'ficha-anamnese',
  'vazio-fichas-admin',
  'antes-depois-fotos',
  'orientacao-pos-atendimento',
  'duas-etapas',
  'trocar-senha',
  'nfe',
  'procedimentos-2',
  'clinicas',
  'cartao',
  'relatorio-financeiro',
  'comissao-atendimentos',
  'comissao-produtos',
  'venda-produtos',
  'venda-servico',
  'promocao',
  'wifi',
  'carro',
  'acessibilidade',
  'atendimento-crianca',
  'pix',
  'dinheiro',
  'instagram',
  'facebook',
  'tiktok',
  'youtube',
  'linkedin',
  'localizacao',
  'calendario-cancelado',
  'brilho',
  'vazio-pacotes',
  'vazio-fidelidade',
  'vazio-movimentos',
  'calendario-confirmado',
  'termo-consentimento',
  'equipe',
  'copiar',
  'copiar-link',
  'lapis',
  'desempenho-operacional',
  'entrada',
  'saida',
  'sangria',
  'desconto',
  'valor-livre',
  'clientes2',
  'faturamento',
  'ticket-medio',
  'calendario-agendar',
  'presente',
  'linha-tempo',
  'minha-evolucao',
  'prontuario',
  'vazio-avaliacoes',
  'vazio-fotos',
  'acessos',
  'caixa-fechado',
  'adicionar-profissional',
  'caixa-aberto',
  'calendario-reagendamento',
  'calendario-horario',
  'configuracao2',
  'venda',
  'user',
  'vazio-notificacoes',
  'historico',
  'adicionar',
] as const;

export type NomeIconeSistema = (typeof ICONES_SISTEMA_USADOS)[number];

export const TAMANHO_ICONE_SISTEMA = 'h-7 w-7 -my-1';

/**
 * Única exceção ao tamanho único, a pedido do usuário: o desenho do `copiar`
 * enche mais o quadro e parecia maior que os outros, então fica em 24px.
 */
export const TAMANHO_ICONE_MENOR = 'h-6 w-6 -my-0.5';
const ICONES_MENORES: ReadonlySet<NomeIconeSistema> = new Set(['copiar']);

/** O `?v=` muda quando o arquivo muda: o navegador não fica com o desenho antigo guardado. */
export const caminhoIconeSistema = (nome: NomeIconeSistema) =>
  `/icons/icones-sistema/${nome}.avif?v=${VERSAO_ICONE_SISTEMA[nome] ?? ''}`;

/** Componente no mesmo formato dos ícones do lucide (`className` só), para os menus. */
export function iconeSistema(nome: NomeIconeSistema): ComponentType<{ className?: string }> {
  function IconeSistema({ className }: { className?: string }) {
    return (
      <img
        src={caminhoIconeSistema(nome)}
        alt=""
        aria-hidden="true"
        loading="eager"
        decoding="async"
        draggable={false}
        data-icone-sistema={nome}
        className={cn('icone-sistema object-contain', className, ICONES_MENORES.has(nome) ? TAMANHO_ICONE_MENOR : TAMANHO_ICONE_SISTEMA)}
      />
    );
  }
  IconeSistema.displayName = `IconeSistema(${nome})`;
  return IconeSistema;
}
