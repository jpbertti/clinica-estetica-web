# Lembrê: regras de design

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
- **Sem caixa alta e sem espaçamento de letras** em nenhum texto: selos, rótulos, abas e status ficam em texto normal ("Pago", "Não compareceu"). Siglas (CPF, PIX) continuam em maiúsculas porque são escritas assim. Nada de `uppercase`, `tracking-*` nem `.toUpperCase()` em texto de interface.
- **Escala de fonte**: só `text-xs` (12), `sm` (14), `base` (16), `lg` (18), `xl` (20), `2xl` (24), `3xl` (30), `4xl` (36) e `5xl`. Nada de `text-[13px]`. Selo e legenda usam `text-xs font-semibold`, nunca menos de 12px.
- **Ações em texto** ("Editar", "Ver todas") em verde com sublinhado dourado (`.link-action`).

### Texto: cor e estilo

Uma regra para tudo que se lê numa tela: **verde diz o que é; tinta diz quanto, quando e como falar; cinza explica.**

| Papel | Exemplo | Fonte | Cor |
|---|---|---|---|
| Título da tela | "Clientes", "Novo cliente" | Playfair bold (`PageHeader`) | verde |
| Título de seção | "Dados de contato", "Histórico" | Playfair `text-xl font-bold` | verde |
| Sobretítulo | "Contato", "4 atendimentos" | Playfair itálico (`.eyebrow`) | dourado |
| Título do item | nome da cliente, serviço, forma de pagamento, atividade, data do caixa | Inter `text-base font-semibold` | verde (`text-primary`) |
| Dado e valor | R$, horário, data, telefone, e-mail, número de indicador, texto digitado | Inter (`.num` para números) | tinta (`text-ink`) |
| Apoio | "com Ana Souza", "Último atendimento", descrição | Inter `text-sm` | cinza (`text-ink-muted`) |
| Rótulo de dado | "Telefone", "Saldo inicial" | `.meta-label` | tinta 70% |
| Rótulo de campo | "Nome completo" | `.label` | tinta |
| Cancelar | qualquer "Cancelar" que fecha sem salvar | `<Button variant="cancel">` | dourado |

- **Playfair nunca dentro de linha de lista ou cartão de item**: só no título da tela, no título de seção, no sobretítulo, no nome da lista de atalhos, nas abas da clínica e nos títulos dos blocos da revisão do cadastro da clínica ("Seus dados", "Sua clínica", "Plano").
- Exceções de cor: alerta (âmbar), erro e saída de dinheiro (vermelho), texto sobre fundo escuro (branco) e o cartão da grade da agenda, que usa a cor do status.
- **Sem travessão (—) em texto visível.** Troque por palavras ou pela pontuação certa: vírgula, ponto, dois-pontos ou parênteses. Valor que falta vira palavra ("Não informado", "Sem dados", "Sem descrição"), nunca um traço sozinho. Vale para telas, impressões, mensagens do WhatsApp, cobranças e textos gravados pelo banco. Comentários no código podem usar. Guarda: `src/theme/travessao.test.ts`.

- **Contraste**: texto de apoio (`ink-muted`) tem pelo menos 4,5:1 no creme, no branco e nos verdes suaves. Não o deixe mais claro nem use `ink-muted/60` em texto que se lê. Guarda: `src/theme/contraste.test.ts`.

### Paleta (fonte única: `tailwind.config.ts` e `src/theme/tokens.ts`; em OKLCH, ver Ajustes finos)

| Papel | Classe | Constante |
|---|---|---|
| Marca | `primary` (`-50`, `-600`, `-700`) | `COLOR_PRIMARY…` |
| Dourado | `accent` (fundo/ícone), `text-accent` (texto), `text-accent-bright` (texto no escuro), `accent-light` | `COLOR_ACCENT`, `COLOR_ACCENT_INK`, `COLOR_ACCENT_LIGHT` |
| Fundo | `bg`, `bg-card`, `white`, `soft-green` | `COLOR_BG`, `COLOR_BG_CARD`, `COLOR_WHITE`, `COLOR_SOFT_GREEN` |
| Texto | `ink`, `ink-muted`, `ink-light` | `COLOR_INK`, `COLOR_INK_MUTED`, `COLOR_INK_LIGHT` |
| Linha | `divider` (preto 12%, transparente) | `COLOR_DIVIDER` |
| Erro | `status-error`, `status-error-light` | `COLOR_ERROR…` |
| Aviso | `status-warning` (âmbar escuro), `status-warning-light` | `COLOR_WARNING…` |
| Informação | `status-info` (azul-ardósia), `status-info-light` | `COLOR_INFO…` |
| Sombra | `shadow-card`, `shadow-elev`, `shadow-nav` | `SHADOW_CARD`, `SHADOW_ELEV` |

- **Nenhuma cor escrita direto na tela.** Nada de `#hex`, `rgba(…)`, `text-[#…]`, `text-gray-500`, `text-red-500` nem `const COLOR_X = '#…'` local. Transparência é pelo modificador da classe (`bg-primary/10`, `text-ink/60`).
- Onde classe não serve (gráfico, canvas, estilo que muda com o estado), use as constantes de `@/theme/tokens`. Séries de gráfico: `CHART_PALETTE`. Gráficos: `GraficoBarras` e `GraficoRosca` de `@/components/charts/Graficos` (SVG leve, sem biblioteca); evolução no tempo também em barras. Cores por profissional na agenda: `PROF_PALETTE`.
- **Indicadores** (cartões de número do painel): número em tinta, como todo dado (ver Texto: cor e estilo). Só ficam em âmbar (`bg-status-warning-light` + `text-status-warning`) quando há algo a fazer, como agendamentos pendentes ou lembretes não enviados. Cancelados e faltas não são alerta.
- Exceções: bandeiras do seletor de idioma, prévia do WhatsApp nos lembretes, folhas de impressão e a landing (etapa 5).
- O teste `src/theme/cores.test.ts` cobra.

## Cartões e raios

- **Cartão é branco em todo o app** (cliente, profissional, admin e super), sobre o fundo creme da página (`bg-bg`). A cor vem de um lugar só: `bg-bg-card` no Tailwind e `COLOR_BG_CARD` no `tokens.ts`, os dois `#FFFFFF`.
- **`bg-white` não é usado em cartão**, pílula, menu nem painel: use `bg-bg-card`. `bg-white` sólido fica só para o branco que não é superfície do app: sobre foto (pontos e setas de carrossel, selo sobre imagem) e a bolinha do interruptor. Campo (`.input`) continua branco pelo próprio estilo.
- **Raio da escala:** `rounded-xl` (12px) em botão e campo, `rounded-2xl` (16px) em cartão, `rounded-full` em pílula, avatar e ícone redondo. Raio avulso (`rounded-[15px]`, `rounded-[30px]`) não entra em tela nova.
- O teste `src/theme/cartoes.test.ts` cobra as três regras. As telas antigas que ainda têm raio avulso estão numa lista que só encolhe: ao refazer a tela, tire os raios avulsos e apague a linha dela.

## Ajustes finos

Nove detalhes que valem em toda tela nova. O teste `src/theme/refinos.test.ts` cobra os que dá para checar no código.

### Raio concêntrico
Peça arredondada dentro de outra, com folga pequena (seletor segmentado, abas, lista de opções num quadro), usa raio do filho = raio do pai − folga, para as curvas ficarem paralelas. Use `.concentric` no contêiner: ele aplica `--r` (12px) e `--p` (4px) e os filhos diretos recebem `calc(var(--r) - var(--p))`. Para outra medida: `concentric [--p:8px]`. Não coloque `rounded-*` nos filhos. Quando a folga é igual ou maior que o raio (ícone dentro de card com `p-4`), a regra não se aplica.

### Bordas transparentes
Borda é preto com 12% de opacidade (`border-divider` = `rgb(0 0 0 / 0.12)`), nunca cinza sólido. No branco dá o mesmo tom de antes; no creme, no verde-claro ou sobre foto, ela acompanha o fundo em vez de virar uma linha cinza por cima.

### Paleta em OKLCH
As cores ficam em OKLCH: cada família tem matiz e croma (`--green-h`/`--green-c`, `--gold-…`, `--cream-…`, `--red-…`, `--blue-…`, `--amber-…` em `index.css`) e os tons variam só a luminosidade, por exemplo `oklch(44.1% var(--green-c) var(--green-h))`. Tom novo é a mesma família com outra luminosidade, nunca um hex avulso. Os valores batem com a paleta anterior (diferença de no máximo 2/255). `src/theme/tokens.ts` continua em hex porque o código monta transparência colando o sufixo (`${COLOR_PRIMARY}1A`).

### Degradês em OKLCH
Todo degradê mistura em OKLCH: `linear-gradient(135deg in oklch, …)`. Assim a passagem entre duas cores não fica acinzentada nem "suja" no meio. As classes `bg-gradient-to-*` já saem assim (configurado no `tailwind.config.ts`).

### Ícones no peso do texto
O traço do ícone acompanha o peso da fonte em volta: `font-normal` 1,5 · `font-medium` 1,75 · `font-semibold` 2 · `font-bold` 2,25 (fora disso, 1,75). Não passe `strokeWidth` no ícone; no caso raro de precisar (o "+" de 8px, o check do selo), use `[--icon-stroke:2.5]` na classe.

### Pontas com máscara
Conteúdo que rola some nas bordas com `mask-image: linear-gradient(…)` em vez de ser cortado seco: `.fade-x` em faixas que rolam para o lado (abas, filtros, profissionais), `.fade-y` em listas que rolam dentro do modal. A ponta só aparece do lado que ainda tem conteúdo, e faixa que não rola não esmaece. Onde o navegador não suporta timeline de rolagem, fica só a ponta final.

### Trocas com desfoque
O que entra na tela vem de um desfoque leve (`filter: blur(4px)`) junto com a opacidade: troca de tela, itens de lista, modal e aviso rápido. Texto que muda no lugar (mês da agenda, número do painel ao trocar o período) usa `.anim-swap` com `key={valor}`. O fundo escurecido do modal só esmaece, sem desfoque.

### Profundidade no escuro
Superfície verde escura não é cor chapada: use `.surface-dark` (degradê em OKLCH do verde 48% ao 36%, luz de 1px no topo, fio claro por dentro e sombra verde). Vale para o faturamento do painel, o total do Caixa, os cabeçalhos escuros (início guiado, lembrete, pacote) e o destaque da assinatura. Nada de `linear-gradient(${COLOR_PRIMARY}…)` feito à mão.

### Altura dinâmica
Altura de tela é `dvh`, nunca `vh`: `min-h-dvh`, `h-dvh`, `max-h-[90dvh]`, `min-h-[calc(100dvh-80px)]`. No celular a barra do navegador aparece e some; com `vh` o rodapé e o botão fixo ficam escondidos atrás dela.

## Cabeçalho de tela

Toda tela usa o mesmo cabeçalho, o `PageHeader` (`components/common/PageHeader.tsx`), em todas as áreas:

```
[←] Título da tela                  [ações]
    subtítulo (opcional)
──────────────────────────────────────────── fio
```

- **Seta de voltar** à esquerda, na linha do título, com área de toque de 40px: `<PageHeader back … />`. `back` aceita `true` (volta uma página), uma rota (`back="/admin/configuracoes"`) ou uma função. Nada de botão "← Voltar" em texto nas ações nem no rodapé.
- **Título alinhado à esquerda**, em Playfair (`text-2xl`, `md:text-3xl`). Não centralize o título.
- **O `h1` é o título que se vê.** Com `fit`, o próprio `h1` diminui na escala (`<FitText as="h1">`). Nada de `h1` com o texto num elemento de dentro, nem de `h1` usado como rótulo do passo: o passo é o `FlowSteps`, acima do cabeçalho. O teste `PageHeader.test.tsx` cobra.
- **Ações sempre à direita**: botões de ícone (`.icon-btn`, 40px), um link (`.link-action`) ou `Button`s. Uma ação de perigo em texto usa `text-status-error`.
  - No celular, título e ações ficam numa linha só. Todo `Button` do topo mostra só o ícone até o `sm`: o texto vai em `<span className="hidden sm:inline">` e o botão leva `aria-label`. Também vale o par de botões `sm:hidden` (só ícone) + `hidden sm:inline-flex` (com texto).
  - Se ainda assim faltar espaço, as ações descem para a linha de baixo, alinhadas à direita.
  - A ação principal de um formulário (Salvar, Criar) não fica no topo: vai no fim do formulário.
  - O teste `src/theme/acoes-topo.test.ts` cobra.
- O fio de baixo já vem no `PageHeader`; não desenhe outro divisor logo depois.
- Telas que ocupam a tela inteira (sem shell): `<div className="gutter pt-6"><PageHeader … className="mb-0" /></div>`. O conteúdo abaixo começa com `py-6`.
- Telas reaproveitadas do admin dentro da área do profissional: `back={useProfBack()}`.
- Tela de resultado (sucesso, cancelamento) não usa `PageHeader`: use `<ResultScreen>` (veja abaixo).
- **Topo da área da cliente:** sempre com folhas, nunca o cabeçalho liso. Vale para o início (lista de clínicas), a agenda, o perfil e as listas "Meus…" (pontos, termos, pacotes, produtos, fichas, fotos, avaliações e pedidos).
  - Use `<TopoFolhas titulo=… voltar=…>` (`components/common/TopoFolhas.tsx`): celular de ponta a ponta, tablet e computador numa faixa arredondada.
  - A tela fica sem recuo (`-mx-4 -mt-6 md:-mx-6 lg:-mx-8`) e o conteúdo de baixo usa `gutter`.
  - A arte (`<FundoFolhas />`) só existe no componente.
  - Fluxos (reserva, pagamento), detalhes e formulários (alterar senha, duas etapas) seguem com o `PageHeader` liso.
  - O teste `src/theme/cliente-topo.test.ts` cobra.
- **Largura das telas do cliente:** todas com a mesma largura da lista de clínicas, `mx-auto w-full max-w-6xl` (1152px, o mesmo limite do `AppShell`). Nada de coluna estreita (`max-w-3xl`, `max-w-[44rem]`) no contêiner da página nem na barra fixa de baixo dos fluxos. O teste `src/theme/cliente-largura.test.ts` cobra.
- **Largura das telas do painel (admin e super admin):** todas com uma largura só, `mx-auto w-full max-w-6xl` (1152px, como as telas do cliente), no contêiner da página: lista, painel, relatório, detalhe e formulário.
  - Carregando, erro e vazio usam a mesma largura da tela pronta.
  - Vale também para a área da profissional (fora a agenda, que usa a largura toda), o link do orçamento da cliente (`/orcamento/:token`) e a escolha de clínica.
  - Fogem da regra, com motivo: a agenda (largura toda), as boas-vindas (`ResultScreen`).
  - Escolha de plano (`/admin/assinatura/planos`): também `max-w-6xl`. Os planos ficam lado a lado no computador (`PlanoCard coluna`, 3 por linha, o do meio com o selo "Mais popular") e um embaixo do outro no celular; os passos de pagamento e revisão ficam em `max-w-2xl` dentro dela.
  - Tela nova entra no mapa do teste `src/theme/admin-largura.test.ts`, que cobra.

## Navegação

Uma moldura só para cliente, profissional, admin e super admin: `AppShell` (`components/layouts/nav/`). Cada shell só diz quais itens tem. Ninguém monta topo, menu ou barra de baixo à mão. O teste `src/theme/navegacao.test.ts` cobra.

### Celular: barra de baixo
- `TabBar`: pílula de vidro solta do rodapé (16px de folga nas laterais e embaixo), `rounded-3xl`, branca translúcida com desfoque (`bg-bg-card/75 backdrop-blur-xl`). Atrás dela, uma faixa de vidro leve (`bg-bg/40 backdrop-blur-md`, que some para cima) borra o conteúdo que passa por baixo.
- Até 5 posições iguais, ícone com rótulo curto (`text-xs`): ilustrado de 28px no admin (ver Ícones ilustrados), de traço de 20px nos outros perfis. A ativa ganha fundo verde (`bg-primary`, `rounded-2xl`) com ícone e rótulo brancos, em seminegrito. As outras ficam em `ink-muted`.
- Sobrou item? A 5ª posição é **Mais**, que abre um modal centralizado com o resto em blocos de duas colunas (nunca gaveta lateral nem folha que sobe de baixo). Se a tela atual está dentro do "Mais", ele fica ativo.
- Itens por perfil: **admin** Painel · Agenda · Clientes · Caixa · Mais; **profissional** Início · Agenda · Relatórios · Perfil; **cliente** Clínicas · Agendamentos · Perfil; **super admin** Painel · Clínicas · Clientes · Cupons.
- A barra **some** no login e no cadastro (que não têm shell) e nas telas de fluxo e de resultado (agendar, pagar, sucesso, avaliar, sair), passadas em `semBarraEm`. Nelas a saída é o botão da própria tela.
- A barra publica a altura em `--bottom-nav-h` (a pílula mais a folga de baixo). A `StickyActionBar` e o botão flutuante param logo acima dela.

### Tablet e computador: menu lateral
- `SideNav` a partir de `md`: fechado mostra só os ícones (80px) e abre ao passar o mouse. O ☰ fixa aberto (256px, lembrado no aparelho). O item ativo tem fundo `primary-50` e o mesmo ponto dourado. "Sair" fica no rodapé.
- **Topo numa linha:** ☰ + logo (40px) + nome e papel. Fechado, só o ☰.
- **Notebook de pouca altura (até 820px):** itens mais baixos (`py-2`). A lista rola com barra fina e pontas que somem (`fade-y`), e o item ativo rola para a vista ao trocar de tela.
- No computador não existe barra de baixo.

### Topo (igual em todos)
- **Celular:** à esquerda, o nome da clínica, sempre inteiro e em uma linha (`<FitText>`, que desce na escala `text-lg` → `text-xs` até caber; nada de `truncate`). No cliente, a marca Lembrê. **Computador:** a marca Lembrê.
- À direita, nesta ordem: idioma (só computador), **sino**, troca de clínica (só com mais de uma), **conta**. No celular os ícones ficam com `gap-1`, para sobrar espaço para o nome.
- **Sino único** (`NotificationCenter`): um ícone, um número (a soma do que não foi lido). No admin o modal tem duas abas: Notificações (avisos do usuário) e Atividades (o que aconteceu na clínica), cada uma com a própria contagem. Ele abre na aba que tem novidade. O modal vai para o `body` (portal), senão o topo fixo o prenderia atrás da barra de baixo.
- **Conta** (`AccountMenu`): a foto abre um menu curto com nome, e-mail, atalhos do perfil e **Sair**. É o jeito de sair no celular.
- O "Voltar" de cada tela continua no cabeçalho da tela (`PageHeader`), não no topo.
- O topo do app tem 64px e fica sempre por cima. O que gruda dentro da tela (abas, filtros) usa `sticky top-16`, logo abaixo dele (uma coluna lateral pode usar `top-20`, com folga); nunca `sticky top-0`.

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
- **Cancelar é sempre dourado** (`<Button variant="cancel">`), em tela, modal e confirmação. Só o cancelar que destrói algo (cancelar agendamento, cancelar contrato de pacote) fica vermelho, porque é uma ação e não um "fechar sem salvar".
- Sobre fundo escuro (cartão verde), a ação principal é branca com texto verde e a secundária é contorno claro. Botão dourado cheio não é usado.
- O texto do botão nunca quebra de linha (`whitespace-nowrap` já vem no `Button`); se não couber, encurte o texto.
- O teste `src/theme/components.test.ts` cobra o título centralizado, o "Voltar" em texto e o botão em caixa alta.

## Campos

- Todo campo de formulário tem 48px de altura, cantos de 12px, borda `divider`, fundo branco e anel verde suave no foco. Use `.input-field` em `<input>`, `<select>` e `<textarea>` (o select já traz a seta; o textarea cresce a partir de 96px).
- **Foco é sempre verde e de um jeito só**: borda `primary` com halo `ring-[3px] ring-primary/15`, uma linha. Campo não ganha o contorno extra de teclado (`:focus-visible`), e foco nunca é dourado: o dourado claro tem contraste 2,2:1 com o branco, abaixo dos 3:1 que um indicador de foco precisa. Erro troca o verde pelo vermelho (`<Input error>`).
- Campo com ícone ou botão dentro (senha, busca): `<div className="input-shell"><Icon /><input … /></div>`. O foco vale para o conjunto. O ícone não leva cor própria: fica `ink-muted` parado e verde com o campo em foco (no `<Input leftIcon>` também).
- Filtro compacto em barra de ferramentas: `input-field input-sm` (40px).
- **Erro ao salvar leva ao campo**: depois de `setErrors`, chame `focarPrimeiroErro()` (`src/lib/focarErro.ts`). O campo com erro usa `aria-invalid`; aviso de um bloco inteiro (lista de itens) usa `data-erro`.
- Rótulo acima do campo com `.label`. Os componentes `<Input>` e `<Textarea>` de `components/ui` já fazem tudo isso.
- Em celular o texto do campo tem 16px, para o iPhone não dar zoom ao tocar.

### Campos de dinheiro

- **Todo valor em reais que se digita usa `<MoneyInput>`** (`components/ui/MoneyInput`): preço, promoção, custo, valor do pacote, abertura, sangria e fechamento de caixa, desconto em R$, crédito da fidelidade, cupom em reais.
- Vazio, mostra **`0,00`** em cinza, com **`R$` fixo à esquerda**. Nunca `R$` dentro do valor, nunca placeholder de exemplo ("20,00").
- **A digitação vai da direita para a esquerda**: cada dígito entra nos centavos (1 → 0,01 → 0,12 → 1,23 → 12,34). Teclado numérico (`inputMode="numeric"`), cursor sempre no fim e número com `.num`.
- O valor fica em reais (`number | null`); apagar tudo devolve `null`. Campo obrigatório converte com `v ?? 0`; opcional guarda o `null`.
- Nunca `type="number"` para dinheiro (aceita "e", ponto e vírgula trocados, e as setinhas somam de 1 em 1). Porcentagem e quantidade não são dinheiro e seguem com o campo comum.
- Quando o campo é opcional e fica lado a lado com outro, o "· Opcional" vai no rótulo, na mesma linha. No celular o rótulo encurta se for preciso (ex.: "Promoção · Opcional"), e abaixo de 360px os dois campos empilham.
- Guarda: `src/theme/campos-dinheiro.test.ts`.

## Busca

Todo campo de busca é o `<CampoBusca value onChange placeholder />` (`components/ui/CampoBusca.tsx`), no estilo da busca de clínicas: caixa branca com sombra, cantos concêntricos, lupa e o campo de 44px. Ocupa a largura toda do contêiner; ao lado só vai o que filtra junto (ex.: a ordem da lista de espera). Aceita `label`, `erro`, `dica` e, como filhos, o que vai à direita dentro da caixa (ex.: o botão Buscar). Nada de `<Input leftIcon={<Search…} />` (guarda: `src/theme/busca.test.ts`).

## Interruptor e abas

- **Interruptor** (liga/desliga): `<Toggle checked onChange label />` (`components/ui/Toggle.tsx`), trilho de 44×24px. Quando a linha inteira é clicável, use só o desenho: `<ToggleTrack checked />` dentro de um `role="switch"`.
- **Abas** de uma tela: `<Tabs items value onChange />` (`components/ui/Tabs.tsx`), segmentado, 40px de altura. Toda faixa de opções (abas, agrupar por dia/semana/mês, R$/%, vincular/criar) é o `Tabs`: ocupa 100% da largura do contêiner e divide o espaço por igual, tenha 2, 3, 4 ou 5 abas. Nunca limite a largura no `className` nem monte um seletor à mão (guarda: `src/theme/abas-largura.test.ts`). Mais abas do que cabem: rolam para o lado sem barra, e o próprio `Tabs` põe setas ‹ › nas pontas (aba anterior e próxima; a seta some na primeira e na última) e o contador "3 de 13" embaixo, à direita. Se todas cabem, nada disso aparece.
- **Rolagem horizontal** (abas, chips, dias da semana) sempre com `no-scrollbar`. Só tabela larga mantém a barra, marcada com `table-scroll`. Se a faixa passa da largura do celular, some `scroll-fade` (borda direita esmaecida) para mostrar que continua.

## Faixa de dias

Escolha de dia em agenda usa `<DayStrip value onChange isUnavailable />` (`components/agenda/DayStrip.tsx`):

```
[‹]  [ter 24] [qua 25] [ qui 26 ] [sex 27] [sáb 28]  [›]
```

- Só dias inteiros: a faixa calcula quantos cabem (3 a 9, sempre ímpar) e põe o dia escolhido no meio. Nunca um dia cortado na borda.
- As setas voltam e avançam **um dia**, passando de um mês para o outro. O título do mês acompanha.
- Dia fechado ou bloqueado: vermelho claro com cadeado. Hoje: ponto dourado embaixo do número.
- Mês por extenso só com a primeira letra maiúscula ("Novembro de 2026"): use `capitalize()`, não a classe `capitalize`.

## Ícones ilustrados

Os ícones coloridos (verde e dourado) da biblioteca do sistema, em `public/icons/icones-sistema/`, estão entrando no lugar dos ícones de traço, **uma tela por vez**, e cada tela vai até o fim antes de passar para a próxima. Clientes é `clientes2` em todo o sistema (o `clientes` antigo saiu da pasta). Lista de espera: "Encaixar" com `calendario-agendar`. Ficha do cliente (admin e profissional): as 15 abas ilustradas (informações `informacoes`, agendamentos `calendario`, produtos `produtos`, pacotes `vazio-pacotes`, orçamentos `orcamentos`, links `link-pagamento`, avaliações `vazio-avaliacoes`, linha do tempo `historico`, prontuário `prontuario`, evolução `minha-evolucao`, orientações `orientacao-pos-atendimento`, termos `termo-consentimento`, fotos `vazio-fotos`, fidelidade `vazio-fidelidade`, acessos `acessos`). Caixa: "Fechar caixa" (botão e modal), a tela de caixa fechado e cada caixa fechado do histórico com `caixa-fechado`. Caixa aberto com `caixa-aberto`: botão "Abrir caixa", o modal de abrir, cada caixa aberto do histórico, o botão "Reabrir" e a confirmação de reabrir. **Atividades** (`ActivityTypeIcon`, a mesma peça no feed do painel, na central e no detalhe): agendamento `calendario`, confirmação `calendario-confirmado`, cancelamento `calendario-cancelado`, reagendamento `calendario-reagendamento`, mudança de status `calendario-horario` (agendamento cancelado, que o banco grava como mudança de status, `calendario-cancelado`), edição `lapis`, pagamento e venda `venda`, configuração `configuracao2`, avaliação `brilho`, caixa `caixa-registradora`, profissional `vazio-profissionais`, cliente `user`, outros `calendario`. **Notificações** (`IconeNotificacao`, admin, profissional e cliente): agendamento `calendario`, cancelamento `calendario-cancelado`, reagendamento `calendario-reagendamento`, confirmado/concluído `calendario-confirmado`, mudança de status `calendario-horario`, avaliação/avaliação recebida/boas-vindas `brilho`, avaliar/avaliação baixa `vazio-avaliacoes`, pagamento `cartao`, fidelidade `vazio-fidelidade`, novo usuário `user`, novo profissional `adicionar-profissional`, orçamento `orcamentos`, link de pagamento `link-pagamento`, aniversário `aniversario` (o cliente vê `presente`), orientações `orientacao-pos-atendimento`, insumos `insumos`; as demais (o antigo sino) `vazio-notificacoes`; assinatura, novo procedimento e retorno seguem de traço até o usuário escolher. O sino do topo (`NotificationCenter`) é o `vazio-notificacoes`, com a bolinha vermelha de quantidade no canto. **Adicionar:** todo botão de adicionar (+), em todos os perfis, usa o `adicionar` (inclusive o botão redondo de novo agendamento do profissional); só os controles de quantidade (– e +) do link de pagamento, do orçamento e da venda de produto seguem de traço, para o + não ficar diferente do –. O + dourado fica sempre sobre fundo verde: todo botão de adicionar usa o estilo principal (nada de `outline`), os links de texto "Nova categoria" e "Adicionar opção" viraram botão pequeno principal e o botão redondo do profissional é `bg-primary`. **Menu dos 3 pontos** (`MenuSuspenso`, em `components/ui`): fica no body (portal), por cima de tudo, abre embaixo do botão quando cabe e em cima quando esbarraria na barra de baixo (`--bottom-nav-h`), e rola por dentro se não couber em nenhum dos dois. Menu do profissional: editar `lapis`, vincular serviços `brilho`, vincular pacotes `vazio-pacotes`, horários de trabalho `horario-trabalho`, horário de almoço `horario-almoco` (inativar segue com o X de traço: não há desenho). Nos menus de 3 pontos o ícone fica menor, perto da altura do texto: `iconeSistema('nome', { tamanho: 'menu' })`, 20px (`TAMANHO_ICONE_MENU`). Editar dados do profissional: atalhos vincular serviços `brilho`, vincular pacotes `vazio-pacotes`, horário de almoço `horario-almoco`. Ficha do cliente › Informações: telefone `whatsapp`, e-mail `email`, data de nascimento `aniversario`, cadastro `calendario`. Editar as observações da clínica: `lapis`. **Janelas** (ícone ao lado do título): lançar pagamento `venda`, trocar profissional `equipe`, caixa fechado (agenda e produtos) `caixa-fechado`, mandar parabéns `aniversario`, detalhes do caixa `historico`, movimentação do caixa sem ícone próprio `caixa-registradora`, pacote do cliente `vazio-pacotes`, detalhes da compra, registrar venda e vender produto `venda-produtos`, cliente cadastrado `email`, agendamentos pendentes `calendario-horario`, boas-vindas `brilho`, categoria `vazio-categorias`. **Primeiros passos** (Painel): serviços `vazio-procedimentos`, equipe `adicionar-profissional`, horários `relogio`, logo e dados `clinicas`, pagamento online `planos-cobrancas`, conhecer o painel `bussula`; o passo feito mostra `correto`. **Concluído** é `correto` também em: fechar comissão (botão e janela), pagar despesa (janela), resolver retorno da satisfação (botão e janela) e chave do pagamento online configurada. **Prints de 24/12** (os ícones de tela que já tinham desenho): fotos (biblioteca de fotos, Linha do tempo e fotos da evolução) `vazio-fotos`, "Escolher da biblioteca" e "Fotos antes/depois" `antes-depois-fotos`; menu da agenda: reagendar `calendario-reagendamento`, trocar profissional `profissional-troca`, lançar pagamento `dinheiro`, link de pagamento `copiar-link`, nova ficha `ficha-anamnese`, coletar termo `termo-consentimento`, evolução `minha-evolucao`, NFS-e `nfe`, ver cliente `user`; copiar link do orçamento `copiar-link`, criar link de pagamento `link-pagamento`, duplicar orçamento `copiar`, cada ficha dos Modelos `ficha-anamnese`, registrar venda e vender `venda-produtos`, produto da lista, estoque e venda `produtos`, histórico `historico`, recibo da comissão `recibo`; serviço `brilho`, pacote `vazio-pacotes`, categoria `vazio-categorias`, excluir `excluir`, cliente `user`, avisos `informacoes`, evolução `minha-evolucao`, orientação `orientacao-pos-atendimento`, editar `lapis`, equipe `equipe`, aviso automático `vazio-notificacoes`, agendar `calendario-agendar`, parabéns `aniversario`, cupom `cupom`, baixar `download`, guia `bussula`, ISS retido `nfe`, pendentes `calendario-horario` e `calendario`. O "R$" do cupom segue de traço (é controle). **Cliente (24/12):** menu de baixo e lateral com clínicas `clinicas`, agendamentos `calendario-agendar` e perfil `user`. Perfil: dados (nome `user`, e-mail `email`, telefone `telefone`, nascimento `aniversario`, CPF `documento`, atendimentos feitos `calendario-confirmado`) e atalhos (produtos comprados `venda-produtos`, pacotes `vazio-pacotes`, pontos `vazio-fidelidade`, fichas `vazio-fichas-cliente`, termos `termo-consentimento`, antes e depois `antes-depois-fotos`, evoluções `minha-evolucao`, orientações `orientacao-pos-atendimento`, orçamentos `orcamentos`, histórico de avaliações `vazio-avaliacoes`, ajuda `suporte`, pedidos de clínicas `clinicas`, alterar senha `trocar-senha`, duas etapas `duas-etapas`, baixar meus dados `download`, excluir conta `excluir`, sair `sair`). Editar dados `lapis`; "Cliente desde" em cima e a data por extenso embaixo, alinhados, a data numa linha só. Meus pacotes: pagar agora `cartao`, cancelar pacote `cancelar`. Ajuda e suporte: tour guiado `bussula`, sobre o app `informacoes`, agendamentos `calendario`, pagamentos `planos-cobrancas`, pacotes e procedimentos `venda-servico`, enviar e-mail `email`. Comodidades da clínica (aba Detalhes): numa linha só, de ponta a ponta — a primeira começa junto do título "Comodidades" e a última termina na borda do cartão de horários, com o espaço livre dividido igual entre elas; o ícone fica sem o círculo branco atrás; cada palavra inteira (nunca "Estacio-namento"), e no celular o rótulo de mais de uma palavra pode ir para a linha de baixo entre as palavras ("Atendimento / a crianças"); abaixo de 360px ficam 2 por linha. Detalhes do agendamento do cliente: data e horário `calendario`, local `localizacao`, telefone `telefone`, "Pagar online agora" `cartao`. Voltar da clínica para a lista de Clínicas volta no histórico e a lista reaparece onde estava. Detalhes do serviço: investimento `dinheiro`, duração estimada `relogio`. Detalhes do pacote: sem foto `brilho`, investimento `dinheiro`, sessões `sessoes`, o que está incluído `correto`. Confirmação do agendamento: sem foto `brilho`, data `calendario`, horário `relogio`; pacote sem foto (contratar e sessões) `brilho`. "Tenho um cupom" com o `cupom` em 16px (tamanho `'linha'`) e 20px no aviso de aplicado (tamanho `'menu'`), na reserva e no pacote. Abas da clínica: Serviços, Pacotes, Equipe, Detalhes, Avaliações. **Pacote pago na clínica:** na primeira sessão de um pacote que não foi pago nem escolhido online, a confirmação mostra o total do pacote ("Total do pacote (pago na clínica)") e só confirma depois do aceite "o pacote é pago direto na clínica; forma de pagamento e parcelamento são combinados com a clínica"; pago ou escolhido online, segue "Incluso no pacote". **Reagendar:** a cliente reagenda um agendamento confirmado e ele volta para aguardando (pendente), com a presença zerada, para confirmar de novo (`cliente_reagendar_agendamento`, migration `20270119000000`). Cartão de agendamento do cliente (Próximos e Histórico): o horário fica no meio da altura, do lado esquerdo; clínica `clinicas` e profissional `profissional` em 16px (`iconeSistema(nome, { tamanho: 'linha' })`, terceira exceção ao tamanho único, a pedido do usuário). **Topo que some (24/12):** no celular, em todas as áreas, o topo (nome/logo, sino e conta) some ao deslizar para baixo e volta ao deslizar para cima (`useTopoAoRolar`; sempre à vista nos primeiros 64px e no tablet/computador). As barras grudadas logo abaixo do topo usam `top-[var(--topo-visivel,4rem)]` para subir junto. **Data de nascimento do cliente:** entra uma vez só; no Editar dados, antes de salvar, um aviso pede para conferir porque não dá para alterar depois, e com a data já salva o campo fica travado. O CPF não aparece no Editar dados. O banco segura o mesmo (`fn_guard_perfil`, migration `20270118000000`): pelo app, a própria pessoa preenche CPF e data só quando estão vazios; correção só pelo suporte (super admin). Ícones dentro de campos e no meio do texto seguem de traço (decisão do usuário). **Listas vazias:** toda `EmptyState` de lista tem o ícone ilustrado do assunto (agenda `vazio-agenda`, clientes `vazio-clientes`, produtos `vazio-produtos`, compras `vazio-sacola`, relatórios, atividade recente e listas do super `vazio-relatorio`, favoritas `favorito`, sem profissional `sem-profissional`, escolher profissional `profissional` e os demais da pasta); teste de guarda em `components/common/listasVazias.test.tsx`. Erros e itens não encontrados seguem sem ícone até o usuário escolher. Caixa: os três botões que abrem o histórico usam `historico`. Menu lateral: Configurações com `configuracao2` (o atalho do Painel segue com `configuracoes`). Meu plano no Painel com a forma de pagamento atual (`IconeFormaPagamento`). **Versão no endereço:** `caminhoIconeSistema` põe `?v=` com um pedaço do md5 do arquivo (`versoesIconesSistema.ts`, gerado por `scripts/icones/versoes.mjs`, que o `padronizar-icone.sh` roda no fim; teste de guarda). Assim, um desenho trocado aparece na hora, sem esperar o navegador largar o guardado (a pasta tem cache de 1 dia + 7 de stale). Aniversários: "Agendar" com `calendario-agendar` e "Presente de aniversário" com `presente`. Onde já entraram: menu lateral, "Mais" e barra de baixo do admin (inclusive o botão "Mais" e o "Sair" do rodapé) e Configurações do admin (os 16 atalhos, com Cupons junto de Promoções e Fidelidade; Dados da clínica mostra a logo e, sem logo, `clinicas`) e Assinatura do admin (o círculo mostra a forma de pagamento atual com `IconeFormaPagamento`: Pix `pix`, cartão ou sem forma `cartao`, boleto de traço até ter desenho; cada cobrança do histórico tem o mesmo círculo com a forma dela) e Relatórios do admin (o ícone `relatorios` foi redesenhado em 23/12; os 10 relatórios, Performance operacional com `desempenho-operacional` e Clientes com `clientes2`; os 6 cartões de resumo do topo: faturamento total `faturamento`, procedimentos `calendario`, produtos `produtos`, atendimentos `calendario-confirmado`, ticket médio `ticket-medio`, clientes `clientes2`), Caixa (entradas `entrada`, saídas `saida` e sangrias `sangria`, na linha e no topo do modal de cada uma; o botão "Sangria" e o modal de registrar sangria também `sangria`; no modal o título da movimentação quebra em mais linhas em vez de cortar), Detalhes da clínica (comodidades, formas de pagamento, redes e os atalhos de horários e endereço), Dados da clínica (sem logo, `clinicas`), Pagamento online, Taxas (desconto máximo com `desconto`), NFS-e, Promoções (vínculo `brilho` ou `vazio-pacotes`, na tela e no modal), Fidelidade, as comodidades da aba Detalhes do app do cliente e os Modelos (cada ficha com `ficha-anamnese`, cada termo com `termo-consentimento`, cada orientação com `orientacao-pos-atendimento`; "Compartilhar com a equipe" dos três editores com `equipe`). **Copiar** é o `copiar` ilustrado em todas as telas de todos os usuários (o lucide `Copy` não entra mais; teste de guarda). No link de pagamento, os itens usam `calendario` (agendamento), `produtos` (produto) e `valor-livre` (valor livre, também no botão "Valor livre"); no catálogo ("Adicionar produtos", do link e do orçamento) o produto é `produtos`. No cupom e no link de pagamento, copiar link usa `copiar-link`; no cupom, editar usa `lapis`. O atalho "Fotos antes/depois" das Configurações abre `/admin/fotos` (sessões de todos os clientes; tocar abre a sessão no perfil e o voltar retorna à lista). **Formas de pagamento e redes em todo o sistema:** `WhatsAppIcon` e `PixIcon` já são o ícone ilustrado (toda tela que usa a peça), e cartão (`cartao`), dinheiro (`dinheiro`) e as redes (`instagram`, `facebook`, `tiktok`, `youtube`, `linkedin`) entram onde o ícone representa a forma ou a rede. O cartão de traço segue onde quer dizer "pagar online", plano ou aviso, não a forma de pagamento. Na lista de atalhos (`MenuItem`) o ícone fica com os mesmos 28px dentro do círculo; só a logo da clínica enche o círculo.

- **Um tamanho só, em qualquer lugar: 28px.** Nenhum ícone ilustrado é maior que outro. A peça `iconeSistema('nome')` (`components/icons/IconeSistema.tsx`) trava o tamanho (`TAMANHO_ICONE_SISTEMA`) e ignora o que vier na classe. A margem negativa em cima e embaixo (`-my-1`) mantém a altura da linha que antes tinha um ícone de 20px. Única exceção, a pedido: o `copiar` fica em 24px (`TAMANHO_ICONE_MENOR`), porque o desenho enche mais o quadro e parecia maior que os outros. Nos menus de 3 pontos, a pedido, 20px (`{ tamanho: 'menu' }`).
- **Todo arquivo passa pelo mesmo corte:** `scripts/icones/padronizar-icone.sh <arquivo.png>` corta a borda transparente, centraliza num quadrado com 2% de folga de cada lado e grava **AVIF** 256×256, o formato mais leve (a cor num quadro e a transparência num quadro de alfa; até 30 KB, a maioria abaixo de 12 KB). Desde 23/12/2026 toda a biblioteca é AVIF, inclusive os ícones que já estavam no site. Quem converte é o script, nunca o arquivo vindo pronto. Assim o desenho ocupa o quadro do mesmo jeito em todos, e um não parece maior que o outro. Nome do arquivo: minúsculas e hífen (`retorno-cliente.avif`); nunca renomeie um arquivo já usado.
- **Nada de `<img>` direto** para essa pasta nem tamanho próprio: sempre a peça. O ícone é imagem e não muda de cor, então o item marcado continua sinalizado pelo fundo e pelo texto.
- **Faltou ícone para algum item?** Ele não é inventado com outro desenho parecido: a falta é avisada ao usuário, que gera o ícone.
- Setas de abrir e fechar e outros sinais pequenos de controle continuam de traço até que se combine outra coisa.
- O teste `components/icons/IconeSistema.test.tsx` cobra: 256×256 em todos os arquivos, tamanho travado na peça e nenhum uso fora dela.

## Imagens

- Foto de serviço, de profissional, de pacote ou da clínica vem **só da própria clínica**. Imagem de banco (Unsplash e afins) no lugar dela engana o cliente, que pensa que é da clínica.
- Sem foto: serviço, pacote e capa da clínica mostram o ícone ✦ em fundo `accent/10`; pessoa mostra a inicial do nome no `<Avatar>` (fundo `primary-50`). Se a foto não carregar, vale o mesmo.
- Exceção: landing e telas de login/senha, onde a imagem é enfeite do próprio Lembrê. O teste `src/theme/imagens.test.ts` cobra.
- Toda `<img>` diz quando carregar: `loading="lazy" decoding="async"` por padrão; `loading="eager"` só no que aparece na abertura (logo do topo, capa no alto da tela de detalhe, carregamento Lembrê). Folhas de impressão ficam de fora: imagem lazy fora da tela não sai no papel. O mesmo teste cobra.
- **Remover foto:** onde dá para anexar uma foto também dá para tirar. A peça `<RemoverFoto>` (`components/common/RemoverFoto.tsx`) fica ao lado de "Trocar foto" e só aparece com foto. No formulário a foto sai da tela e é gravada vazia ao salvar; no perfil, sai na hora. Exceções, com o motivo, em `src/theme/remover-foto.test.ts` (várias fotos com lixeira própria, comprovante, planilha, banner de promoção, ícone de categoria).

## Fluxo de reserva

O caminho do cliente: página da clínica → detalhes do serviço → **Horário → Confirmação → Pagamento**. O teste `src/theme/fluxo-reserva.test.ts` cobra.

- **Cartão de serviço:** baixo, e o cartão inteiro abre os detalhes. Tem foto de 64px (ou ✦), nome, "categoria · duração", preço e seta. Não tem botão de reservar no cartão: a reserva começa nos detalhes. Lista com 12px entre cartões.
- **Abas da clínica:** rótulos curtos (Serviços · Detalhes · Equipe · Pacotes · Avaliações), em Inter, para as cinco caberem numa tela de 390px.
- **Nota da clínica:** abaixo do endereço vai a nota (★ 4,8 (12 avaliações) ›), que abre a aba de avaliações. Os números são os da lista de clínicas (`clinicas_vitrine`, média e total de todas as avaliações), nunca uma conta feita com as avaliações carregadas. Sem avaliações, não aparece nada no topo. A aba mostra as 50 mais recentes e avisa quando há mais.
- **Passo:** toda tela do fluxo começa com `<FlowSteps>` (traços finos e "Passo 2 de 3 · Confirmação"). O pagamento só conta como passo quando a clínica cobra online e há valor (`usePassosReserva`).
- **Título das telas do fluxo em uma linha:** `PageHeader` com `fit`, que diminui a fonte na escala (3xl → base) até caber na largura da tela. Nunca quebra em duas linhas nem corta com reticências.
- **Fontes das seções (regra fixa):** cada seção abre com o sobretítulo em itálico dourado (`.eyebrow`, ex.: "Quem vai te atender", "Escolha o melhor horário") e o título em Playfair (`font-display text-xl font-bold`, `md:text-2xl`). O nome da profissional também vai em Playfair, com o cargo embaixo em itálico dourado (`.eyebrow-sm`).
- **Horário:**
  - O título é o nome do serviço, e embaixo vem "duração · preço".
  - Profissional em fila horizontal, com foto de 56px.
  - Mês centralizado, em Playfair, com setas dos dois lados para trocar de mês. A seta cai no primeiro dia com vaga do mês, e não volta para antes do mês atual. Não há rótulo "Dia".
  - Embaixo do mês, a faixa de dias (`DayStrip` com `min` = hoje e `travar`). Dia passado ou sem vaga fica apagado e riscado, e as setas da faixa pulam para o próximo dia livre. Nada de calendário do mês.
  - Horários em botões de 44px, 4 por linha, só com a hora de início, agrupados em Manhã, Tarde e Noite.
- **Botão de avançar:** sempre na `StickyActionBar`, preso embaixo. Acima dele vai o resumo do que foi escolhido ("Sáb, 21 de nov · 10:00 · R$ 150,00") ou o que falta escolher.
- **Detalhes do serviço:** preço e duração em cartões empilhados, um por linha.
- **Confirmação:** um cartão de resumo em lista (serviço com foto pequena, data, horário, profissional) com o **total** no rodapé do cartão. O aviso da política de cancelamento fica logo acima do botão de confirmar.

## Admin e profissional no celular

Telas de quem trabalha na clínica, pensadas primeiro para 390px. O teste `src/theme/admin-celular.test.ts` cobra.

- **Fontes das seções:** a mesma regra do fluxo de reserva: sobretítulo `.eyebrow` + título Playfair (`font-display text-xl font-bold`, `md:text-2xl`).
- **Fundo dos cartões:** `bg-bg-card`, como no resto do app (ver Cartões e raios).
- **Painel (`/admin`):**
  - Título **Painel**, o mesmo nome da barra de baixo, em `PageHeader`; o filtro de período fica nas ações.
  - Faturamento num cartão escuro só: total em cima e Serviços · Produtos embaixo, cada parte abrindo o detalhe.
  - Agendamentos pendentes como aviso âmbar em linha (`PendingAppointmentsCard variant="row"`), logo abaixo do faturamento; só aparece quando há pendentes.
  - Indicadores em grade de 3 colunas: número em cima, rótulo curto embaixo ("Faltas", não "No-show"). Âmbar só quando há algo a fazer.
  - Ações rápidas em grade de 3 colunas (ícone ilustrado + nome), com "Novo agendamento" primeiro: `calendario-agendar`, `brilho` (novo serviço), `adicionar-profissional`, `caixa-registradora`, `relatorios`, `configuracoes`.
  - No celular, uma coluna nesta ordem: faturamento, indicadores, primeiros passos com as ações rápidas logo abaixo, resumos e atividades. Fechada (ou pronta) a lista, as ações rápidas sobem para o lugar dela e o Meu plano vem logo depois. No computador, o mesmo par fica no alto da coluna da direita, antes dos resumos. Quem decide a ordem do par é o `OnboardingChecklist` (prop `acoes`).
  - Atividades recentes: as 3 últimas num cartão só, separadas por fios, com "Ver todas".
- **Início da profissional (`/profissional/inicio`):** o molde do Painel.
  - Título **Início**, o nome da barra de baixo; sem saudação nem subtítulo.
  - Cartão escuro com a comissão do mês; embaixo Hoje, Próximos (abrem a lista) e Avaliação.
  - Pendentes em linha (`PendingAppointmentsCard variant="row"`), depois "Próximos atendimentos" (3, em cartão único, com "Ver agenda").
  - Ações rápidas em grade de 3 colunas; as que dependem de permissão só aparecem com ela.
- **Relatórios da profissional (`/profissional/relatorios`):** o molde do Painel.
  - Título **Relatórios**, o nome da barra de baixo; período em pílula nas ações (mesmo filtro dos relatórios detalhados).
  - Cartão escuro com a comissão do período (e a variação, quando houver); embaixo atendimentos concluídos e comissão média.
  - Relatórios em listas de cartão único, um grupo por área com o nome no `.eyebrow` dourado.
- **Relatório detalhado da profissional (`/profissional/relatorios/detalhes/:categoria`):**
  - Título curto ("Financeiro", não "Relatório Financeiro"), sem subtítulo. O nome longo fica só no PDF.
  - Uma linha só embaixo do título: período em pílula, datas curtas (`num`) e exportar como ícones (planilha e PDF).
  - Destaque no cartão escuro do Painel (`Destaque`): número principal em cima e as partes embaixo.
  - Cada bloco é uma `Secao`: sobretítulo dourado + título ("Dia a dia · Evolução no período").
  - Divisões (por serviço, por forma de pagamento) em lista de cartão único: nome em verde, valor com `num`, barra de proporção embaixo. Sem dados, `EmptyState compact`.
  - Dia a dia em barras, nunca em linha (com um dia só a linha vira um ponto; entre dias ela inventa valores). Anel de forma de pagamento só com 2 formas ou mais.
  - **Financeiro** = o que ela gerou (valor bruto, ticket médio, descontos). **Comissões** = o que ela ganha: atendimentos e produtos separados, os percentuais dela e o que falta receber de atendimentos marcados e não pagos. Os dois nunca mostram o mesmo número.
  - **Operacional:** cartão escuro com os atendimentos do período e Concluídos · Cancelados · Faltas ("Faltas", nunca "No-show"). Taxas numa lista de cartão único: nome, "n de total" em cinza, porcentagem no formato do idioma ("12,5%") e barra na cor do status (vermelho cancelamento, âmbar falta).
  - **Horário de pico:** cartão escuro com o horário mais cheio, o dia mais cheio e o total. Barras com eixo de inteiros; o pico em dourado só quando algo se destaca. Empate não escolhe um ao acaso: diz "6 empatados" ou lista os dias ("Terça, quarta e sexta"), e a nota embaixo do gráfico explica.
  - **Vendas (produtos e serviços):** o número grande do cartão escuro é a **comissão** (o que ela ganha); embaixo, a quantidade e o total vendido. Itens em `ListaVendas` (cartão único), ordenados pela comissão: nome em verde, **comissão à direita**, "3 un. · R$ 195,00 vendidos" em cinza e barra de proporção da comissão. Nunca tabela de colunas no celular: ela vaza da tela.
- **Perfil da profissional (`/profissional/perfil`):** o molde do perfil da cliente.
  - Título **Perfil** em `PageHeader`; foto, nome e cargo soltos, sem cartão.
  - "Seus dados · Dados pessoais" (sobretítulo + h2) e os campos num cartão só, com "Editar" sublinhado (sem lápis).
  - "Sua conta · Configurações" com os atalhos em grupos `MenuList`: Sua agenda, Seus modelos, Conta (Alterar senha e Sair, em vermelho).
  - Nomes sem iniciais maiúsculas ("Horário de trabalho").
- **Agenda (`/admin/agendamentos` e `/profissional/agenda`):** a da profissional segue o mesmo desenho, sem a fila de profissionais.
  - Título **Agenda** em `PageHeader`, sem subtítulo; os botões de novo ficam nas ações.
  - Controles numa coluna sem moldura: pílulas de profissional (40px, foto ou inicial), abas `Tabs` **Lista · Grade · Mês** com o filtro de status num botão de 48px ao lado (verde com ponto quando ligado), mês no centro entre setas e `DayStrip` embaixo.
  - Sem o calendário "Abrir calendário": as setas do mês e da faixa levam a qualquer dia.
  - Título do dia: sobretítulo "Sexta-feira · 1 atendimento" + Playfair "27 de novembro". Na vista Mês: "No mês todo · N" e rótulo curto por dia ("Qui, 26 de nov · N").
  - Celular abre na **Lista**; a partir de 768px, na Grade.
  - Horários em `.num` (Inter), nunca Playfair.
  - Linha e cartão do atendimento sem foto da cliente: quase nenhuma tem foto, e a inicial só repetia o nome ao lado.
- **Clientes (`/admin/clientes`):**
  - Título **Clientes** sem subtítulo; "Novo cliente" vira **+** no celular.
  - Busca e filtros soltos, sem cartão em volta; filtros em pílulas de 40px que rolam (`fade-x`). Sem botão de recarregar: a lista se atualiza ao voltar para a tela.
  - Lista com sobretítulo do filtro + Playfair com a contagem ("Todos · 1 cliente"); clientes num cartão só, separadas por fios, com nome em Inter, último atendimento e seta.
- **Ficha da cliente (`/admin/clientes/:id`):**
  - Nome só no título; embaixo, foto ou inicial, "Cliente desde" e telefone formatado (`phoneMask`).
  - Informações: "Contato · Dados de contato" e "Anotações da clínica · Observações"; números em `.num`, copiar em `.icon-btn`.
  - Agendamentos: "N atendimentos · Histórico"; cada um em três linhas: serviço, data · hora · profissional, selos de status e pagamento com o valor à direita.
- **Caixa (`/admin/caixa`):**
  - Título **Caixa** sem subtítulo; Histórico como `.icon-btn` no celular.
  - Aberto: saldo esperado no cartão escuro com "Saldo inicial · Aberto às" numa linha; **Sangria** e **Fechar caixa** logo abaixo, nunca no fim da tela.
  - "Entradas e saídas" em lista (Entradas, Saídas, Sangrias) com sinal de menos nas saídas; a contagem de movimentações vai no sobretítulo.
  - "Recebido · Por forma de pagamento" em lista; vazio em `EmptyState compact`.
  - Fechado: `EmptyState` com Abrir caixa hoje.
- **Histórico de caixas:** filtro de data sem cartão; "Mais recentes primeiro · N caixas"; linha com data em `.num` e só a hora.
- **Formulários do admin (molde: Novo cliente; já seguem: cliente, serviço, profissional, produto, pacote, novo agendamento):**
  - `PageHeader` com voltar e título em caixa normal ("Novo cliente"), sem subtítulo; largura `max-w-6xl`, como as outras telas do painel.
  - Foto opcional numa linha: círculo de 80px + "Escolher foto · Opcional". Nunca um cartão só para a foto.
  - Seções na ordem de preenchimento (obrigatórios primeiro, opcionais por último), cada uma com `.eyebrow` + h2 Playfair e os campos num cartão `rounded-2xl bg-bg-card p-4 shadow-card`.
  - Campos com `type`/`inputMode`/`autoComplete` certos (tel, email, name). Valor em reais sempre com `<MoneyInput>` (ver Campos de dinheiro).
  - Seleção múltipla em lista (serviços do pacote): linha com marcador redondo de 20px (`role="checkbox"`); o detalhe do item marcado abre na própria linha, recuado `pl-12` para alinhar com o nome.
  - Ações no fim: principal com largura total no celular (`w-full sm:w-auto`), Cancelar dourado embaixo dela.
- **Novo agendamento (admin e profissional):** um componente só, `components/agenda/NovoAgendamentoForm`; cada página guarda só os dados.
  - Título fixo "Novo agendamento"; o passo vai no `.eyebrow` ("Passo 1 de 2") com dois traços de progresso, nunca bolinhas numeradas.
  - Passo 1 "O que vai ser feito": serviços e pacotes em listas de cartão único (`role="radiogroup"`), linha com miniatura de 48px, nome em até 2 linhas (`line-clamp-2`), apoio em `.num` cinza e marcador redondo de 20px. Pacote com fundo `bg-soft-gold`. Busca só com mais de 6 opções.
  - Passo 2 "Para quem": cartão com o procedimento escolhido e "Trocar", depois busca e lista de clientes (avatar, nome, telefone).
  - Cliente já escolhida (veio da lista de espera, de aniversariantes ou de retornos): aparece num cartão no topo do passo 1 com "Trocar", e o botão vai direto para "Escolher horário".
  - Botão diz o próximo passo ("Escolher cliente", "Escolher horário"), nunca "Agendar" antes do horário. Cancelar dourado no passo 1, Voltar no passo 2.
- **Listas em cartão único:** `rounded-2xl bg-bg-card shadow-card` com `divide-y`. Nunca `.concentric` em lista dividida: ele põe padding e arredonda cada linha.

## Lista de atalhos

Linha com ícone, nome, descrição e seta que abre outra tela: perfil da cliente e da profissional, relatórios, configurações, meus termos, minhas fotos. Vale para admin, profissional e cliente.

- **Só `MenuList` + `MenuItem`** (`components/ui/MenuList.tsx`). Nunca montar essa linha à mão nem criar `ActionItem`, `ActionCard` ou `ShortcutCard`.
- **Um cartão só** por grupo, itens separados por fio. Nada de cartões soltos.
- **Grade de cartõezinhos** só com `MenuList variante="grade"`: o grupo vira título dentro de um cartão e cada item é um cartãozinho de fundo creme claro (1 coluna no celular, 2 no tablet, 3 no computador; o último completa a linha). Uso: "Seu histórico" no perfil da cliente.
- **Excluir conta e sair** no perfil da cliente: `MenuList variante="perigo"`, cartão de borda vermelha separado, depois de todos os grupos.
- **Ícone** num círculo verde claro de 40px. Em lista de registros com foto (Minhas fotos), a foto entra no círculo.
- **Nome** em Playfair verde `font-display text-base font-bold`, **descrição** em Inter cinza `text-sm`.
- **Seta dourada** (`text-accent`) em todo item. Só o item de perigo (sair, excluir conta) fica todo vermelho: ícone, nome e seta.
- **Nome do grupo** no sobretítulo dourado (`grupo`, que vira `.eyebrow`) acima do cartão. Título da seção é sobretítulo + h2, nunca ícone em quadrado ao lado do título.
- Sair fica num `MenuList` separado no fim, ou no último grupo ("Conta e privacidade").
- Fora da regra: cartões de escolha com poucas opções grandes (Opções de pagamento). Esses também têm o nome em Playfair (`font-display text-base font-bold`) e a seta dourada.

Guarda: `src/theme/lista-atalhos.test.ts`.

## Estado vazio

Lista sem itens mostra `<EmptyState>` (`components/common/EmptyState.tsx`), nunca um parágrafo solto.

| Variante | Onde | Desenho |
|---|---|---|
| `page` (padrão) | lista principal da tela | ícone de 28px num círculo verde claro de 64px, título em Playfair `text-xl`, frase em `text-sm` |
| `compact` | dentro de card, aba, modal ou bloco secundário | ícone de 20px em círculo de 40px, título `text-sm font-semibold` |

- O título diz o que falta ("Nenhum agendamento por aqui"); a descrição, o que vai aparecer ali ou como começar. Quando houver próximo passo, passe o botão em `action`.
- Escolha um ícone do assunto (calendário para agenda, sino para avisos). Sem borda tracejada.
- Sugestão de busca vazia dentro de lista suspensa pode ficar em texto simples.

## Sem conexão e erro ao carregar

- Tela que não conseguiu ler os dados **nunca** aparece vazia, zerada ou com formulário em branco. O `LimiteDaPagina` (em volta de toda tela) troca o conteúdo por "Você está sem conexão" ou "Não foi possível carregar", com "Tentar de novo". O menu continua.
- Consulta do React Query já faz isso sozinha. Tela que lê num `useEffect` usa `useFalhaAoCarregar`: `catch (e) { falhou(e) }`, em vez de só um aviso rápido.
- Cartão, contagem ou selo de apoio leva `...DE_APOIO` na consulta: se falhar, some ou mostra o próprio erro, sem derrubar a tela.
- Dentro de um modal ou painel, use `AvisoDeFalha` com `variant="compact"`.
- Sem internet, a `FaixaSemConexao` fica no topo. Quando a conexão volta, a tela carrega sozinha.
- Servidor fora do ar não desloga: o guard mostra o mesmo aviso e tenta de novo.

## Edição e rascunho

- Tela de edição lê o registro do banco ao abrir (`useRegistroAtual`) e grava só o que mudou (`soOQueMudou`). O que vem da lista serve só para o id.
- Formulário longo (anamnese, evolução, orçamento) usa `useRascunho` com `<CuidarDoRascunho>`: guarda sozinho o que foi digitado, devolve ao abrir de novo e pergunta "Sair sem salvar?" ao trocar de tela. O rascunho fica só no navegador, por conta e clínica, vale um dia e some ao salvar ou sair da conta.

## Tela de resultado

O fim de um fluxo (agendou, cancelou, reagendou, avaliou) usa `<ResultScreen>` (`components/common/ResultScreen.tsx`):

```
                                   [X]
              ( ✓ )   selo de 80px
          Título em Playfair
       uma frase do que acontece agora
      [ resumo opcional (card branco) ]
         ───────── ✦ ─────────   ornamento

[        Ação principal (48px)         ]
[      ação secundária (opcional)      ]
```

- `tone="success"` (selo verde, check branco) para o que deu certo; `tone="neutral"` (selo dourado claro) para encerramentos, como cancelar.
- Sem título de cabeçalho ("Sucesso", "Confirmação") e sem seta de voltar: só o X, que leva ao mesmo lugar da ação principal.
- Sem foto de banco de imagem e sem brilho piscando; o único movimento é o `anim-pop` do selo.
- **Ornamento de fechamento** (`<Ornament />`, `components/common/Ornament.tsx`): dois fios dourados que somem nas pontas e uma estrela dourada no meio, logo antes das ações. É a assinatura do fim de um fluxo e já vem no `ResultScreen`. Use só em telas de finalização (sucesso, cancelamento, avaliação enviada, pagamento concluído); não use como divisor comum entre seções.

## Barra de ação

A ação que conclui uma tela longa (Confirmar, Próximo, Salvar) fica numa `<StickyActionBar>` (`components/common/StickyActionBar.tsx`): gruda no rodapé, **logo acima da navegação inferior**, e nunca por baixo dela.

- A navegação inferior publica a própria altura em `--bottom-nav-h` (`useBottomNavOffset`); a barra lê essa variável. No admin, sem navegação inferior, ela vai até a borda.
- `stack`: botões um embaixo do outro, largura total (telas do cliente). Sem `stack`: alinhados à direita (formulários do painel).
- `mobileOnly`: some no desktop quando a tela já mostra o botão na coluna lateral. `bleed`: ocupa a largura toda quando a tela está dentro do recuo do shell.
- Formulário de configuração curto mantém o "Salvar" nas ações do `PageHeader`. Modal usa o próprio rodapé (`footer`).
- **Todo cadastro e edição** (rota que termina em `novo`, `nova` ou `editar`) leva o Cancelar e o Salvar na barra, no celular e no computador, para salvar sem rolar a tela inteira. Excluir, quando houver, fica à esquerda (`mr-auto`) e mostra só o ícone no celular. A guarda é `src/theme/barra-fixa-formularios.test.ts`.
- O teste `src/theme/texto-e-campos.test.ts` cobra caixa alta, espaçamento de letras, fonte fora da escala, rolagem com barra e campo feito à mão.

## Modais

Todo conteúdo que abre por cima da tela é um **modal centralizado**. O app não usa folhas que sobem de baixo.

- Use o componente `Modal` (`components/dialogs/Modal.tsx`). Quando precisar de layout próprio, use as classes `.modal-overlay` (fundo escurecido) e `.modal-panel` (painel branco, cantos de 24px, altura máxima de 90% da tela) e dê só a largura (`max-w-sm|md|lg|xl|2xl`) e o respiro (`p-6`).
- Sem alça de arrastar. Fechar pelo X, pelo botão de ação ou tocando fora.
- Um modal sobre outro: acrescente `z-[60]` ao segundo `.modal-overlay`.
- Exceções: menu lateral do painel no celular (gaveta), aviso de cookies e menus de contexto.

## Financeiro

Tela `/admin/financeiro` (e `/profissional/financeiro` para quem tem a permissão `financeiro`), com as abas **A pagar**, **A receber**, **Fluxo de caixa**, **Resultado** e **Comissões** (`Tabs`).

- **Mês no topo:** setas dos dois lados e o nome do mês em Playfair. Embaixo, quatro cartões: total do mês, pago, a pagar e atrasado (vermelho quando há atraso). Dois por linha no celular, quatro no computador.
- **Lista:** "Atrasadas" primeiro (a mais antiga no topo), depois "Despesas de <mês>", pendentes por vencimento e as pagas no fim. Cada linha: nome, "categoria · fornecedor", selo da situação (Atrasada em vermelho, Vence hoje em âmbar, A vencer neutro, Paga em verde), ícone de série e de comprovante, valor e o botão "Pagar". Tocar na linha abre a despesa.
- **Pagar:** modal com a forma e a data (hoje ou antes). Em dinheiro, com caixa aberto e permissão de caixa, aparece "Sai do caixa aberto": aí a data some e o valor entra no caixa como saída.
- **A receber:** total no topo e a lista do que as clientes devem: atendido sem pagamento (selo vermelho), resto depois do sinal (selo dourado, com "Sinal pago: R$ X") e pacote em aberto (âmbar). Os dados vêm de `financeiro_a_receber` (só com a permissão). "Receber" abre a ficha da cliente, onde o caixa recebe.
- **Fluxo de caixa:** filtros numa linha (agrupar por Dia, Semana ou Mês e a janela com setas), quatro números (entrou, saiu, saldo e previsto), o gráfico `GraficoFluxo` e a tabela com os mesmos números (por dia, só os dias com movimento). No gráfico, as entradas sobem e as saídas descem da linha do zero, nas cores `CHART_ENTRADA` e `CHART_SAIDA` (validadas para daltonismo e contraste). O previsto empilha depois do realizado, na mesma cor com hachura; a legenda mostra as três marcas. Sangria não é saída.
- **Resultado:** mês com setas e exportar (CSV e PDF, ícones) numa linha. O resultado em destaque no topo (Playfair grande, vermelho se negativo) com o mês anterior e a variação. Embaixo, três listas em cartão único (`ul divide-y`): Receitas (por origem, com a receita bruta), Deduções e custos (estornos, receita líquida, custo dos produtos, comissões) e Despesas (por categoria, a maior primeiro). Cada linha mostra o valor do mês e, menor, o do mês anterior com a variação. Conta pela data em que o dinheiro entrou ou saiu.
- **Comissões:** profissional e período (De, Até) num cartão; embaixo, a lista do que falta pagar (atendimentos pagos e produtos vendidos, cartão único) e o total com "Fechar e marcar como pago" (modal com forma, data e observação). Depois, "Fechamentos": cada um com a profissional, o período, quando e como foi pago, o valor, "Recibo" (PDF A4 com linhas de assinatura) e "Desfazer" (confirmação de perigo). A despesa "Comissão" gerada pelo fechamento aparece em A pagar mas não abre para editar. A profissional vê os próprios fechamentos em Perfil › Conta › Minhas comissões.
- **Série:** salvar ou excluir uma despesa que repete pergunta "Só esta" ou "Esta e as próximas". As já pagas nunca mudam.

## Aviso de cookies

O `CookieConsentBanner` aparece até a pessoa aceitar ou recusar os cookies de análise (LGPD).

- **No celular ocupa pouco** (cerca de 10% da tela; antes eram 25%): texto curto (`cookies.textCurto`), sem o ícone, e Recusar e Aceitar ao lado do texto.
- **A partir do `sm`:** volta o texto completo e o ícone.
- **Fica acima da barra de baixo** (`bottom: var(--bottom-nav-h)`), sem cobrir a navegação.
- **Não cobre botão:** publica a própria altura em `--aviso-cookies-h`, e a `StickyActionBar`, o fim do `<main>` e o botão flutuante sobem junto. A faixa vazia ao lado do cartão deixa o clique passar. Fica abaixo dos diálogos.
- O teste `CookieConsentBanner.test.tsx` cobra.

## Avisos e confirmações

O app tem só dois jeitos de avisar ou perguntar.

**Aviso rápido** — `toast.success(…)`, `toast.error(…)`, `toast(…)` (informação) e `toast.loading(…)` do `react-hot-toast`. O visual vem do `AppToaster` (`components/feedback/AppToaster.tsx`), montado uma vez no `main.tsx`: cartão branco no topo e no centro, círculo de cor (verde, vermelho, dourado, girando) e X para fechar. Embaixo, uma barra fina na cor do aviso esvazia no tempo que falta para ele sumir (para com o mouse em cima; o "carregando" não tem barra). A barra anda até com "reduzir movimento" ligado, porque marca tempo. Sucesso fica 3 s, informação 3,5 s e erro 5 s. Não monte aviso próprio na tela.

**Modal e teclado** — o `Modal` guarda o `onClose` num ref: as telas passam uma função nova a cada render e, sem isso, o efeito de foco rodava a cada letra e tirava o foco do campo (no celular, o teclado fechava). **Voltar para a lista** — a lista de clientes abre a ficha com `state: { daLista: true }`; o voltar da ficha faz `navigate(-1)`, e o `RestaurarRolagem` devolve a lista na altura em que estava. Sem esse estado (link direto), vai para a lista do topo.

**Copiar** — todo botão de copiar chama `copiarTexto(texto, aviso)` (`lib/copiar.ts`): copia e mostra o aviso rápido de sucesso; se não der, o de erro. Sem a área de transferência moderna, copia pelo jeito antigo. Nenhuma tela usa `navigator.clipboard` direto (teste de guarda em `lib/copiar.test.ts`).

**Confirmação** — `<ConfirmDialog>` (`components/dialogs/ConfirmDialog.tsx`), ou `await confirmar({…})` quando a pergunta nasce dentro de uma função. Modal pequeno: ícone em círculo, título em forma de pergunta, uma ou duas frases do que acontece, e dois botões do mesmo tamanho (Cancelar em contorno à esquerda, ação à direita).
- Ação sem volta: `variant="danger"` (ícone e botão vermelhos).
- Apaga dados para sempre (excluir conta): `requireText="PALAVRA"` pede a palavra digitada antes de liberar o botão.
- O botão da ação diz o que faz ("Excluir", "Cancelar assinatura"), não "Sim" ou "OK".

Proibido: `window.confirm`, `alert()`, `prompt()` e faixa de aviso feita à mão. O teste `src/theme/avisos.test.ts` cobra.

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

Nunca `transition-all`: ele anima também o que não devia (altura, padding) e pesa. Diga o que anima: `transition` (cor, sombra, opacidade e transform), `transition-colors` ou `transition-[width]`.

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
| Escolha única (abas, chips de filtro, segmentos) | a cor da opção marcada é uma pílula só, que **desliza** até a nova opção, 250ms | `Tabs` e `FiltroChips` já fazem; grupo próprio usa `GrupoDeslizante` (`components/ui/PilulaDeslizante.tsx`) |

### Escolha única: pílula deslizante

Em todo grupo em que só uma opção fica marcada, a cor não troca de opção: ela desliza.

- Peça pronta: `Tabs` (faixa de abas) e `FiltroChips` (chips redondos). Para um grupo próprio, troque o contêiner por `<GrupoDeslizante valor={escolhido}>` (serve também dentro de `.map`); quem precisa do contêiner próprio usa `const { ref, pilula, grupo } = usePilulaDeslizante(valor)`: o contêiner leva `ref`, `{...grupo}` e `relative`; `{pilula}` vem antes das opções; a opção marcada tem `aria-pressed`, `aria-selected` ou `aria-checked`, e o conteúdo dela fica num `<span className="relative">` (o texto passa por cima da pílula).
- O visual parado não muda: a opção marcada mantém as próprias classes; com a pílula medida, o `[data-deslizante]` do `index.css` apaga o fundo dela e a pílula copia o tamanho e o raio.
- Ao abrir a tela a pílula já está no lugar (só anima a partir da segunda troca). Com "reduzir movimento" ela pula direto.
- Cor diferente da marcada (ex.: vermelho): `classePilula` no `GrupoDeslizante` (ou o 2º argumento do hook).
- A opção marcada não pode ter `relative` (o fundo das outras cobriria a pílula); só o `<span>` de dentro tem.
- Não vale para: grupos que marcam vários (dias da semana, etiquetas), cartões com contorno, faixa em que o escolhido fica parado no meio.
- Barra de baixo do celular: a cor fica num elemento de dentro do link, marcado com `data-marcada`.
- Guarda: `src/theme/pilula-deslizante.test.ts` (com a lista do que não se aplica e o motivo).

### Carregando

| Situação | O que mostrar |
|---|---|
| Tela ou lista carregando | **esqueleto** com brilho: `<Loading />` (cards) ou `<Skeleton className="h-4 w-1/2" />` para formas próprias |
| Troca de tela (código da tela ainda baixando) e abertura do app | `<LembreLoader />` e `<LembreLoader variant="app" />`: a estrela dourada da logo respira e o traço se desenha (ciclo de 1,8s). Já ligados no `PageLoader` e no `main.tsx`; não use em outro lugar |
| Ação em botão (salvar, pagar) | `<Button loading>` (spinner pequeno dentro do botão; o botão fica desabilitado) |
| Ação pontual fora de botão | `<Spinner size="sm|md|lg" />` |

- O esqueleto tem **o formato do que vai chegar**, para a tela não pular quando os dados aparecem:

  | Tela | Esqueleto |
  |---|---|
  | Listas (padrão) | `<Loading />` |
  | Painel, Início da profissional | `<Loading variant="painel" />` (cartão escuro + grade de indicadores) |
  | Só o cartão escuro carrega (resumo de relatórios, Caixa) | `<Loading variant="destaque" />` |
  | Detalhe de relatório | `<Loading variant="relatorio" />` (cartão escuro + gráfico + linhas) |
  | Telas de editar (serviço, pacote, produto, profissional, modelos, configurações) | `<Loading variant="formulario" />` |
  | Detalhe de cliente | `<Loading variant="detalhe" />` (avatar, abas, dados) |
  | Profissionais e horários no agendamento | `<Skeleton>` no formato do avatar e dos botões de horário |

  Sobre o cartão escuro use `skeleton-dark`. Quando a tela tem título, mostre o `PageHeader` já no carregamento.
- O carregamento só aparece se demorar **mais de 300ms** (`loading-delay`), para não piscar.
- Nada de spinner feito à mão (`animate-spin rounded-full …`); o teste `src/theme/motion.test.ts` cobra isso, as folhas de baixo e as durações fora da paleta.

### Acessibilidade

Com "reduzir movimento" ligado no aparelho, todas as animações e atrasos caem para zero (regra em `index.css`). Nenhuma informação pode depender só da animação.
