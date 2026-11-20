# Vellora: regras de design

Regras que valem para todas as telas (cliente, profissional, admin e super admin). Em caso de dúvida, siga o que já está aqui antes de criar algo novo.

## Espaçamento

Todo espaçamento segue uma **grade de 4px**. Os passos permitidos do Tailwind são:

| Classe | 1 | 2 | 3 | 4 | 5 | 6 | 8 | 10 | 12 | 16 |
|---|---|---|---|---|---|---|---|---|---|---|
| px | 4 | 8 | 12 | 16 | 20 | 24 | 32 | 40 | 48 | 64 |

`0.5` (2px) e `1.5` (6px) só em detalhes miúdos: ícone dentro de selo, rótulo para campo, etiquetas.
**Não use** `2.5`, `3.5`, `7`, `9`, `11`, `14` nem valores avulsos como `py-[14px]`. O teste `src/theme/spacing.test.ts` roda no CI e falha se aparecerem.

### Onde usar cada medida

| Situação | Medida | Classe |
|---|---|---|
| Margem lateral da tela | 16 no celular, 24 no tablet, 32 no desktop | `gutter` (`px-4 md:px-6 lg:px-8`) |
| Topo do conteúdo, abaixo do cabeçalho | 24 | `py-6` |
| Entre seções da tela | 32 | `stack-page` (`gap-8`) ou `space-y-8` |
| Título de seção até o conteúdo | 16 | `mb-4` |
| Entre cards de uma lista | 12 | `stack-list` (`gap-3`) ou `space-y-3` |
| Entre campos de formulário / blocos de uma seção | 16 | `stack-section` (`gap-4`) ou `space-y-4` |
| Respiro interno do card | 20 | `Card` / `.card` (`p-5`) |
| Respiro de item compacto de lista | 16 | `p-4` |
| Respiro de modal e folha inferior | 24 | `p-6` |
| Dentro do card: título até o conteúdo, entre linhas | 12 | `mb-3`, `space-y-3` |
| Rótulo até o campo | 6 | `.label` (`mb-1.5`) |
| Campo até a mensagem de ajuda/erro | 4 | `mt-1` |
| Último campo até o botão principal | 24 | `mt-6` |
| Ícone + texto | 8 (compacto: 4–6) | `gap-2` (`gap-1` / `gap-1.5`) |
| Grupo de botões lado a lado | 12 | `gap-3` |

### Como aplicar

- A margem lateral vem do shell (`UsuarioShell`, `ProfissionalShell`, `AdminShell`, `SuperAdminShell`). Uma página só define a própria margem quando ocupa a tela inteira; nesse caso, use `gutter`.
- Não some espaçamentos para chegar a uma medida (por exemplo, `mt-2` no filho mais `pt-2` no pai). Escolha a medida da tabela em um lugar só.
- Prefira `gap`/`space-y` no contêiner a `mt-*` em cada filho.

## Cores e tipografia

- **Verde** `#2F5E46` (`primary`): títulos, ações e preços.
- **Dourado de texto** `#8A6A3B` (`text-accent`): só em sobretítulos e datas curtas, no "itálico de assinatura". O dourado claro `#C7A36B` fica para fios, ícones, estrelas e fundos; sobre fundo escuro use `text-accent-bright`.
- **Playfair Display** só em títulos e no itálico de assinatura (`.eyebrow`, `.eyebrow-sm`). Números e preços em Inter (`.num`).
- **Rótulos de dado e de campo** em tinta escura, sem caixa alta (`.label`, `.meta-label`).
- **Ações em texto** ("Editar", "Ver todas") em verde com sublinhado dourado (`.link-action`).

## Cabeçalho de tela

Toda tela usa o mesmo cabeçalho, o `PageHeader` (`components/common/PageHeader.tsx`), em todas as áreas:

```
[←] Título da tela                  [ações]
    subtítulo (opcional)
──────────────────────────────────────────── fio
```

- **Seta de voltar** à esquerda, na linha do título, com área de toque de 40px: `<PageHeader back … />`. `back` aceita `true` (volta uma página), uma rota (`back="/admin/configuracoes"`) ou uma função. Nada de botão "← Voltar" em texto nas ações nem no rodapé.
- **Título alinhado à esquerda**, em Playfair (`text-2xl`, `md:text-3xl`). Não centralize o título.
- **Ações à direita**: botões de ícone (`.icon-btn`, 40px), um link (`.link-action`) ou `Button`s. Uma ação de perigo em texto usa `text-status-error`.
- O fio de baixo já vem no `PageHeader`; não desenhe outro divisor logo depois.
- Telas que ocupam a tela inteira (sem shell): `<div className="gutter pt-6"><PageHeader … className="mb-0" /></div>`. O conteúdo abaixo começa com `py-6`.
- Telas reaproveitadas do admin dentro da área do profissional: `back={useProfBack()}`.
- Tela de resultado (sucesso, cancelamento) sem volta: troque a seta por um X de fechar em `actions`.

## Botões

| Tipo | Altura | Uso | Como |
|---|---|---|---|
| Principal | 48px | ação principal da tela (agendar, pagar, salvar) | `<Button size="lg">` ou `.btn-primary` |
| Padrão | 44px | ações de formulário, pares lado a lado | `<Button>` |
| Compacto | 36px | ação dentro de card, barra de ferramentas | `<Button size="sm">` |
| Selo de ação | 32px | ação curta em faixa ou aviso (`rounded-full`) | `h-8 px-4 text-xs font-semibold` |
| Ícone | 40px | voltar, buscar, atualizar, fechar | `.icon-btn` |

- **Texto em caixa normal** ("Confirmar agendamento"), `font-semibold`, sem `uppercase`, sem `tracking-*` e sem `letterSpacing`.
- **Cantos de 12px** (`rounded-xl`) em todos os botões retangulares.
- **Altura fixa** (`h-12`/`h-11`/`h-9`), nunca `py-*` para dar altura a botão.
- Em par lado a lado, a ação principal fica à direita e a secundária à esquerda, em texto ou contorno.
- O teste `src/theme/components.test.ts` cobra o título centralizado, o "Voltar" em texto e o botão em caixa alta.

## Modais

Todo conteúdo que abre por cima da tela é um **modal centralizado**. O app não usa folhas que sobem de baixo.

- Use o componente `Modal` (`components/dialogs/Modal.tsx`). Quando precisar de layout próprio, use as classes `.modal-overlay` (fundo escurecido) e `.modal-panel` (painel branco, cantos de 24px, altura máxima de 90% da tela) e dê só a largura (`max-w-sm|md|lg|xl|2xl`) e o respiro (`p-6`).
- Sem alça de arrastar. Fechar pelo X, pelo botão de ação ou tocando fora.
- Um modal sobre outro: acrescente `z-[60]` ao segundo `.modal-overlay`.
- Exceções: menu lateral do painel no celular (gaveta), aviso de cookies e menus de contexto.

## Movimento

Personalidade **elegante e contida**: movimentos curtos e suaves, sem quique. O único "salto" permitido é o selo de sucesso.

### Constantes

| Token | Valor | Uso |
|---|---|---|
| Curva padrão `--ease-brand` / `ease-brand` | `cubic-bezier(0.2, 0, 0, 1)` | tudo que entra ou muda na tela (já é o padrão do `transition`) |
| Curva de saída `--ease-exit` / `ease-exit` | `cubic-bezier(0.3, 0, 1, 1)` | o que sai da tela |
| Rápido `--dur-fast` / `duration-fast` | 150ms | toque, hover, troca de cor, interruptor |
| Base `--dur-base` / `duration-base` | 250ms | item de lista, card, modal |
| Lento `--dur-slow` / `duration-slow` | 400ms | troca de tela, selo de sucesso |

Não use outras durações (`duration-300`, `duration-500`…) nem `linear` em movimento (só no giro do spinner e no brilho do esqueleto).

### Onde cada animação entra

| Situação | Animação | Como |
|---|---|---|
| Troca de tela | sobe 8px e aparece, 400ms | automático em toda rota (`.anim-page` no carregador de rotas) |
| Modal | fundo aparece; painel sobe 8px e cresce de 98% a 100%, 250ms | automático em `.modal-overlay` / `.modal-panel` |
| Lista de cards | itens entram em cascata de 40ms, no máximo 8 animados (< 400ms no total) | `anim-stagger` no contêiner da lista |
| Bloco que aparece depois (filtro, resultado) | sobe 8px e aparece, 250ms | `anim-rise` (ou `anim-fade` sem movimento) |
| Toque em botão ou card clicável | afunda para 98%, 150ms | já vem no `Button` e no `.btn-*`; em outros elementos use `press` |
| Sucesso (agendou, cancelou, avaliou) | selo cresce com leve passada do ponto, 400ms | `anim-pop` no círculo do ícone |
| Erro em campo obrigatório | tremida curta, 450ms | `animate-shake` |

### Carregando

| Situação | O que mostrar |
|---|---|
| Tela ou lista carregando | **esqueleto** com brilho: `<Loading />` (cards) ou `<Skeleton className="h-4 w-1/2" />` para formas próprias |
| Ação em botão (salvar, pagar) | `<Button loading>` (spinner pequeno dentro do botão; o botão fica desabilitado) |
| Ação pontual fora de botão | `<Spinner size="sm|md|lg" />` |

- O carregamento só aparece se demorar **mais de 300ms** (`loading-delay`), para não piscar.
- Nada de spinner feito à mão (`animate-spin rounded-full …`); o teste `src/theme/motion.test.ts` cobra isso, as folhas de baixo e as durações fora da paleta.

### Acessibilidade

Com "reduzir movimento" ligado no aparelho, todas as animações e atrasos caem para zero (regra em `index.css`). Nenhuma informação pode depender só da animação.
