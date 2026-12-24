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
  'sessoes',
  'cancelar',
  'documento',
  'telefone',
  'suporte',
  'recibo',
  'profissional-troca',
  'excluir',
  'download',
  'dashboard',
  'calendario',
  'whatsapp',
  'email',
  'bussula',
  'correto',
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
  'vazio-agenda',
  'vazio-clientes',
  'vazio-sacola',
  'vazio-relatorio',
  'vazio-termos',
  'vazio-produtos',
  'vazio-categorias',
  'favorito',
  'sem-profissional',
  'profissional',
  'vazio-fichas-cliente',
  'horario-trabalho',
  'horario-almoco',
  'lista-espera',
] as const;

export type NomeIconeSistema = (typeof ICONES_SISTEMA_USADOS)[number];

export const TAMANHO_ICONE_SISTEMA = 'h-7 w-7 -my-1';

/**
 * Única exceção ao tamanho único, a pedido do usuário: o desenho do `copiar`
 * enche mais o quadro e parecia maior que os outros, então fica em 24px.
 */
export const TAMANHO_ICONE_MENOR = 'h-6 w-6 -my-0.5';
const ICONES_MENORES: ReadonlySet<NomeIconeSistema> = new Set(['copiar']);

/**
 * Segunda exceção, a pedido do usuário: nos menus suspensos (os "3 pontos") o
 * ícone fica em 20px, mais perto do tamanho do texto da linha.
 */
export const TAMANHO_ICONE_MENU = 'h-5 w-5 -my-0.5';

/**
 * Terceira exceção, a pedido do usuário (24/12): na linha de informação do
 * cartão de agendamento do cliente (clínica e profissional) o ícone fica do
 * tamanho do de traço que estava lá, 16px.
 */
export const TAMANHO_ICONE_LINHA = 'h-4 w-4';

/** O `?v=` muda quando o arquivo muda: o navegador não fica com o desenho antigo guardado. */
export const caminhoIconeSistema = (nome: NomeIconeSistema) =>
  `/icons/icones-sistema/${nome}.avif?v=${VERSAO_ICONE_SISTEMA[nome] ?? ''}`;

/** Componente no mesmo formato dos ícones do lucide (`className` só), para os menus. */
export function iconeSistema(nome: NomeIconeSistema, opcoes?: { tamanho?: 'menu' | 'linha' }): ComponentType<{ className?: string }> {
  const tamanho =
    opcoes?.tamanho === 'menu'
      ? TAMANHO_ICONE_MENU
      : opcoes?.tamanho === 'linha'
        ? TAMANHO_ICONE_LINHA
        : ICONES_MENORES.has(nome)
          ? TAMANHO_ICONE_MENOR
          : TAMANHO_ICONE_SISTEMA;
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
        className={cn('icone-sistema object-contain', className, tamanho)}
      />
    );
  }
  IconeSistema.displayName = `IconeSistema(${nome})`;
  return IconeSistema;
}
