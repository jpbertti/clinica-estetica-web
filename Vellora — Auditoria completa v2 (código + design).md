# Vellora — Auditoria completa v2 (código + design)

Nov 22, 2026 · @João Bertti

## Resumo

Em uma semana o Vellora mudou de patamar: a falha crítica de pagamento foi fechada, o banco foi para São Paulo com migrations versionadas e quase todo o app ganhou um design system com regras testadas. O que falta agora é **terminar o redesenho**: cerca de 30 telas ainda estão no visual antigo, concentradas na área do cliente fora do fluxo de reserva, nas listas e configurações do admin, no relatório detalhado do admin e no super admin.

Entre 18/11 e 25/11 foram 84 commits e 11 pull requests mesclados. Hoje a `main` tem 249 commits, cerca de 67,8 mil linhas de TypeScript, 115 páginas e 14 migrations.

| Área | Nota em 18/11 | Nota em 25/11 | O que mudou |
| --- | --- | --- | --- |
| Funcionalidades | 8 | 8 | Cupons com duração, cadastro de clínica seguro; NFS-e e e-mail transacional seguem ausentes |
| Segurança | 4 | 8 | 8 das 9 falhas corrigidas, com testes SQL |
| Testes | 2 | 6 | De 4 para 20 arquivos (87 testes), 14 deles guardas de design; ainda sem e2e e sem testes SQL no CI |
| Infra e operação | 3 | 6 | Supabase em São Paulo, migrations pela CLI, PRs; falta deploy pelo CI e staging |
| Desempenho | sem nota | 8 | Three.js e recharts removidos; inglês, Sentry e PostHog fora da primeira carga |
| Design e consistência | sem nota | 6 | Sistema completo e testado no `DESIGN.md`, mas cerca de 30 telas ainda fora dele |
| Arquitetura e código | 6 | 6 | 369 `any`, código morto (landing antiga, páginas de notificação órfãs) |
| Negócio e lançamento | 3 | 4 | Landing nova; o WhatsApp de vendas ainda é `5511999999999` |

As 5 prioridades agora:

1. **Terminar o redesenho** das telas listadas na seção "Telas que faltou alterar", começando pela área do cliente.
2. **Trocar o número fictício** de WhatsApp da landing antes de qualquer tráfego pago.
3. **Apagar o código morto:** a landing antiga (1.633 linhas), as duas páginas de notificação sem link e o `StubPage`.
4. **CI completo:** testes SQL, deploy de migrations e Edge Functions e `npm ci` com `.gitattributes`.
5. **Integrações reais que faltam:** NFS-e (`emitir-nfse` ainda não existe) e e-mail transacional.

## Inventário atualizado

Os módulos são os mesmos de 18/11. O que mudou foi a base por baixo deles e algumas peças novas.

| Item | 18/11 | 25/11 |
| --- | --- | --- |
| Páginas (`src/pages`) | 130 rotas | 115 arquivos de página |
| Linhas de TypeScript | 63,7 mil | 67,8 mil |
| Edge Functions | 10 | 11 (nova: `payment-config`) |
| Migrations versionadas | 0 | 14 em `supabase/migrations/` |
| Testes | 4 arquivos | 20 arquivos (87 testes) + 4 testes SQL |
| Regras de design | não havia | `DESIGN.md` com 457 linhas e 14 testes de guarda |
| Landing | antiga, com Three.js | `LandingNovaPage` em cenas (a antiga continua no código, sem rota) |
| Cupons | só na 1ª cobrança | Configuráveis, com duração por plano |

Continuam faltando:

- **NFS-e:** a tela existe, mas a função `emitir-nfse` não.
- **E-mail transacional:** nenhum provedor no código.
- **WhatsApp oficial:** o provedor da Meta ainda não usa templates.

## Saúde técnica

Tudo passa: tipagem, lint, testes e build estão verdes. Rodei numa cópia da pasta com dependências de Linux, em 25/11, sem tocar no seu `node_modules`.

| Verificação | 18/11 | 25/11 |
| --- | --- | --- |
| TypeScript | 0 erros | 0 erros |
| ESLint | 0 erros, 88 avisos | 0 erros, 77 avisos (30 de dependências de hooks, 29 de variáveis sem uso, 16 de fast refresh) |
| Testes | 4 arquivos, não rodaram | 20 arquivos, 87 testes, todos passando |
| Build | não rodou | Ok em 16,5 s |
| Uso de `any` | 366 | 369 |

O bundle encolheu bastante (tamanhos sem gzip):

| Pedaço | 18/11 | 25/11 |
| --- | --- | --- |
| Three.js | 733 KB | removido (fundo do hero em canvas 2D) |
| Gráficos (recharts) | 411 KB | removido (SVG próprio) |
| Sentry + PostHog | 191 KB na primeira carga | carregados depois da abertura |
| Chunk principal | 458 KB | 341 KB (105 KB gzip) |
| Landing | 182 KB | 170 KB |
| Inglês | dentro do chunk principal | 147 KB, baixado só quando escolhido |

Pontos de atenção:

- **Fim de linha.** 55 arquivos aparecem como modificados no Git, mas a diferença é só CRLF × LF. Um `.gitattributes` com `* text=auto eol=lf` resolve e deixa o CI usar `npm ci`.
- **Código morto:** `LandingPage.tsx` (1.633 linhas, sem rota), `StubPage.tsx` (sem uso) e as páginas `/notificacoes` e `/profissional/notificacoes` (622 linhas, sem nenhum link desde o sino único).
- **Arquivos grandes:** `translations.ts` (3.565 linhas) e `en-US.ts` (3.480), `ServicosPage.tsx` (1.307), `AdminAgendamentosPage.tsx` (990) e `AdminDetalhesClientePage.tsx` (897).
- **Tipos:** `models.ts` tem 798 linhas escritas à mão. Gerar com `supabase gen types` reduziria boa parte dos 369 `any`.

## Segurança

Das 9 falhas apontadas em 18/11, 8 foram corrigidas, inclusive a crítica. Sobrou só o CORS aberto nas Edge Functions, que é de baixo risco. Também há testes SQL para as correções (4 arquivos em `supabase/tests/`, 819 linhas).

| # | Falha de 18/11 | Situação em 22/11 | Como foi resolvida |
| --- | --- | --- | --- |
| 1 | Cliente marcava o próprio agendamento como pago | Corrigida | O cliente não tem mais UPDATE; a trigger `fn_guard_agendamento` recalcula o preço no INSERT e zera os campos de pagamento; cancelar e reagendar viraram RPCs com prazo; equipe sem a permissão "caixa" não altera dinheiro |
| 2 | Webhook aceitava chamada sem token e confiava no conteúdo | Corrigida | Sem token válido dá 401; comparação em tempo constante; a cobrança é reconsultada no Asaas; tabela `asaas_webhook_eventos` impede processar duas vezes |
| 3 | Token de webhook único para todas as clínicas | Corrigida | Token aleatório por clínica, guardado no Vault |
| 4 | Qualquer um inseria notificações | Corrigida | Migration `fase1_notificacoes`, com teste |
| 5 | Token do cartão legível por profissionais | Corrigida | `REVOKE` na tabela; só o service role lê |
| 6 | Chave Asaas da clínica em texto | Corrigida | Movida para o Supabase Vault |
| 7 | Funções SECURITY DEFINER sem `search_path` | Corrigida nas funções novas | Migration `fase1_endurecer`; as novas funções usam `SET search_path = ''` |
| 8 | Taxas, perfis e avaliações públicos demais | Corrigida | Migration `fase1_dados_publicos`, com teste |
| 9 | CORS `*` e sem headers de segurança | Parcial | O `vercel.json` agora tem CSP, HSTS, X-Frame-Options, Referrer-Policy, Permissions-Policy e COOP. O CORS `*` continua em 6 funções |
|  |  |  |  |
|  |  |  |  |

O checkout simulado também ficou seguro: agora só funciona em desenvolvimento e com `VITE_CHECKOUT_SIMULADO=true`. Em produção, sem gateway, o cliente vê "indisponível".

O que ainda falta em segurança:

- Restringir o CORS das funções de pagamento e assinatura ao domínio do app.
- Rodar os testes de `supabase/tests/` no CI. Hoje o CI só roda os testes do front, então uma regressão de RLS passa despercebida.
- LGPD continua igual ao relatório anterior: DPA, encarregado, log de acesso ao prontuário e política de retenção. A migração do Supabase para São Paulo resolveu a questão da transferência internacional.

## Design system

O `DESIGN.md` é o ponto mais maduro do projeto: grade de 4 px, paleta fechada em OKLCH, escala de fonte, cabeçalho único, botões, campos, campos de dinheiro, navegação, modais, estados vazios, telas de resultado, movimento e carregamento. 14 testes de guarda passam em todo o código. O problema está no que as guardas ainda não cobrem.

| Regra | O que as guardas pegam | O que escapa (contagem em `src/pages` + `src/components`) |
| --- | --- | --- |
| Cores | `#hex`, `text-gray-*` e afins | `bg-white` em cartão: o branco `#FFFFFF` e o creme do cartão `#FAF9F6` dão dois tons de cartão lado a lado |
| Raios | nada | 87 raios avulsos (`rounded-[12px]`, `[15px]`, `[20px]`, `[30px]`…) e 131 `rounded-md`/`rounded-lg`, fora do par `rounded-xl` (botão e campo) e `rounded-2xl` (cartão) |
| Sombra | nada | 6 `shadow-sm` no lugar de `shadow-card` |
| Movimento | durações fora da paleta, spinner feito à mão | `transition-all` em 9 arquivos e `hover:-translate-y` em cartões do cliente |
| Cartão | nada | A regra "`bg-bg-card`, nunca `bg-white`" só está escrita para admin e profissional. Na área do cliente são 57 `bg-white` contra 15 `bg-bg-card` |

Onde se concentram os raios avulsos:

| Arquivo | Raios avulsos |
| --- | --- |
| `usuario/servicos/ServicosPage.tsx` | 12 |
| `usuario/agenda/CheckoutPage.tsx` | 7 |
| `usuario/agenda/AgendaPage.tsx` | 7 |
| `landing/LandingNovaPage.tsx` | 6 (exceção permitida) |
| `usuario/agenda/DetalhesAgendamentoPage.tsx`, `OpcoesPagamentoPage.tsx`, `servicos/PacoteSessaoSelecaoPage.tsx`, `components/common/AtividadesScreen.tsx` | 5 cada |

**Decisão tomada (25/11): cartão branco em todo o app.** O mesmo tipo de cartão hoje é creme no admin e branco no cliente. A partir de agora, todo cartão é branco (`#FFFFFF`) sobre o fundo creme da página (`#F6F4EF`), no cliente, na profissional, no admin e no super admin. Os motivos:

- **Contraste.** O creme do cartão (`#FAF9F6`) e o fundo são quase da mesma cor. Em tela simples, com brilho baixo ou no sol, o cartão some.
- **Menos trabalho.** A área do cliente já é branca. Basta mudar o token `bg-card` no `tailwind.config.ts` e `COLOR_BG_CARD` no `tokens.ts` para branco, e o admin e a profissional acompanham sozinhos.
- **O motivo antigo não vale.** O `DESIGN.md` diz que o branco "some no modo escuro", mas o app não tem modo escuro.

O que fazer:

- [ ] Trocar `bg-card` e `COLOR_BG_CARD` para `#FFFFFF`
- [ ] Reescrever no `DESIGN.md` a regra "Fundo dos cartões": cartão é `bg-bg-card` (agora branco) em todas as áreas, e `bg-white` solto não é usado em cartão
- [ ] Trocar os `bg-white` de cartão por `bg-bg-card`, para que a cor fique num lugar só
- [ ] Acrescentar três guardas: raio avulso, `bg-white` em cartão e `transition-all`

## Telas que faltou alterar e inconsistências

Sim, faltou alterar páginas: cerca de 30 telas ainda estão no visual antigo. Cruzei duas evidências: (1) quais arquivos receberam algum commit de design desde 20/11, e (2) se a tela usa o molde novo, isto é, sobretítulo `.eyebrow` + título Playfair nas seções, cartão `bg-bg-card` e raios da escala. Telas que só delegam para um componente já refeito (por exemplo `NovoAgendamentoForm` e `_ProcedimentoForm`) não entram na lista.

### Cliente: fora do fluxo de reserva

O fluxo de reserva de serviço (etapa 3) ficou bem feito. O resto da área do cliente não acompanhou.

| Tela | O que está fora do padrão |
| --- | --- |
| Meus agendamentos (`AgendaPage`) | 8 `bg-white`, 7 raios avulsos; não segue o molde da agenda do admin |
| Detalhes do agendamento | 5 `bg-white`, 5 raios avulsos, nenhum sobretítulo de seção |
| Reagendar (`_RescheduleSheet`) | Usa calendário do mês; o agendamento usa `DayStrip`, e a regra diz "nada de calendário do mês" |
| Opções de pagamento e Checkout | Raios avulsos (5 e 7), sem sobretítulo; o botão final não está na `StickyActionBar` |
| Cancelar e Avaliar atendimento | Raios avulsos, sem sobretítulo |
| Fluxo de pacote (Detalhes, Escolher sessão, Confirmação) | Nenhuma das três usa `FlowSteps`, e Escolher sessão não tem `StickyActionBar`. Fica diferente do fluxo de serviço, que é o mesmo gesto para a cliente |
| Perfil: Meus pacotes, Meus produtos, Histórico de avaliações, Minhas fichas, Ajuda e suporte | Raios avulsos e cartões brancos |
| Ficha, foto e termo da cliente (`ClienteFichaPage`, `ClienteFotoPage`, `ClienteTermoPage`) | Nenhum commit de design |
| Lista de clínicas (`ClinicasListPage`) | 5 `bg-white` |

### Admin

| Tela | O que está fora do padrão |
| --- | --- |
| Relatório detalhado (`AdminDetalhesRelatorioPage`, 764 linhas) | 3 tabelas de colunas, sem cartão escuro `Destaque`, títulos `h3 text-lg` em vez de sobretítulo + `text-xl`. O relatório da profissional já foi refeito: hoje o mesmo relatório tem dois visuais |
| Detalhe do faturamento (`AdminDashboardDetalhePage`) | Sem cartão escuro, apesar de abrir a partir dele no Painel |
| Atividades e detalhe da atividade | 3 `bg-white`, sem sobretítulo |
| Lista de serviços (`AdminServicosPage`) | 11 `rounded-md`/`lg`, 3 `bg-white`. O formulário foi refeito, a lista não |
| Pacotes e Promoções (gerenciadores) | `rounded-md`/`lg` e `bg-white` |
| Dados da clínica (`AdminDetalhesPage`) | 5 `bg-white`, 6 `rounded-md`/`lg` |
| Lembretes | 4 `bg-white` |
| Horários: da clínica, de trabalho e de almoço do profissional, e a configuração de agenda da profissional | Sem sobretítulo; quatro telas do mesmo assunto com desenhos diferentes |
| Pagamentos, NFS-e, Taxas e Fidelidade | Sem sobretítulo de seção; o último commit foi de desempenho, não de design |
| Modelos de ficha e de termo (lista e editor, 4 telas), Anamnese e Assinar termo | Nenhum commit de design |
| Vincular serviços e Vincular pacotes ao profissional | `rounded-md`/`lg`, sem sobretítulo |

### Super admin

| Tela | O que está fora do padrão |
| --- | --- |
| Clínicas e Clientes | Nenhum commit de design |
| Painel | Tabela de colunas, `bg-white` |
| Formulário de clínica | Sem sobretítulo, fora do molde dos formulários do admin |

### Inconsistências entre telas que fazem a mesma coisa

| Mesma função | Como está | Como deveria ficar |
| --- | --- | --- |
| Confirmar saída | 3 versões: a da cliente usa `Modal` + `Button`; admin e profissional montam modal, botões e título à mão (título `text-ink` 3xl em vez de verde, botão vermelho feito à mão) | Uma tela só com `ConfirmDialog variant="danger"`, usada pelos três perfis |
| Reagendar | Duas implementações (`_RescheduleSheet` da cliente e `AdminRescheduleSheet`), ambas com calendário | Um componente com `DayStrip` e horários em Manhã/Tarde/Noite, igual ao agendamento |
| Relatório detalhado | Profissional no molde novo, admin no antigo | Admin no molde da profissional, com as divisões extras (por profissional) |
| Reservar | Serviço com `FlowSteps` e barra fixa; pacote sem | O pacote no mesmo fluxo de passos |
| Cartão | Creme no admin, branco no cliente | Uma cor só (decisão da seção anterior) |
| Notificações | Sino único em modal, mas as páginas antigas `/notificacoes` e `/profissional/notificacoes` continuam com rota e sem link | Remover as páginas e as rotas |

**Ponto de lançamento:** a landing nova usa o WhatsApp de vendas `5511999999999`, um número fictício. Todo botão "Falar no WhatsApp" leva a lugar nenhum.

## UX, acessibilidade e responsivo

A base está bem resolvida: foco visível, "reduzir movimento", alturas em `dvh`, texto de campo com 16 px no celular, toque de 40 a 48 px, i18n completo (nenhum texto fixo encontrado fora da landing e das páginas legais) e esqueletos no formato do conteúdo. Os achados abaixo são pontuais.

| Achado | Onde | Impacto |
| --- | --- | --- |
| Tabelas de colunas no celular | `AdminDetalhesRelatorioPage` (3), `SuperDashboardPage`, `AdminNfsePage` | Vazam da tela em 390 px; a regra pede lista em cartão único |
| Elementos clicáveis sem `role` nem teclado | 6 `div`/`span` com `onClick` (`AdminAssinaturaPage`, `AdminProfissionaisPage`, `CadastroClinicaPage`, `SuperCuponsPage`, `PendingAppointmentsCard`, `UserNotificationsModal`) | Quem usa teclado ou leitor de tela não alcança. Alguns podem ser só para parar a propagação do clique: vale revisar um a um |
| `<button>` sem `type` | 305 ocorrências | Dentro de um `<form>`, vira "submit" e pode salvar sem querer. Uma regra de lint (`react/button-has-type`) resolve |
| `vh` e fonte em px na landing | `LandingNovaPage`: 10 `vh` e 9 `text-[Npx]` | A landing é exceção na paleta, mas o problema da barra do navegador no celular vale para ela também: troque por `dvh` |
| Dois jeitos de reagendar | Cliente e admin com calendário, agendamento com faixa de dias | A cliente aprende um gesto para marcar e outro para remarcar |
| Pacote sem passos | Fluxo de pacote sem `FlowSteps` | A cliente não sabe quantos passos faltam |

Não testei as telas renderizadas no navegador: esta auditoria é do código. Um passe visual em 390 px e em 1.280 px, tela por tela, confirmaria os pontos das seções de design e pegaria o que não aparece no código, como quebra de texto e sobreposição.

## Banco e infraestrutura

A infraestrutura deu o maior salto desde 18/11: o banco foi para São Paulo, as migrations passaram a ser versionadas pela CLI e o trabalho agora passa por branches e pull requests. O que falta é automatizar o que ainda é manual.

| Tema | 18/11 | 22/11 |
| --- | --- | --- |
| Região do banco | Não verificada | Supabase em São Paulo |
| Migrations | 20 arquivos soltos aplicados à mão | 12 migrations em `supabase/migrations/`, a partir de um baseline de 19/11 |
| Testes do banco | Nenhum | 4 testes SQL em `supabase/tests/` (não rodam no CI) |
| Tarefas agendadas | Não verificadas | `pg_cron` + `pg_net` com segredos no Vault (migration `cron_push_vault`) |
| Scripts perigosos | `reset_database.sql` e seeds junto das migrations | Movidos para `scripts/dev/` |
| Fluxo de Git | Tudo direto na `main` | Branches por fase e 11 PRs mesclados |
| Índices | 60 | Novos índices para as consultas mais usadas (migration `indices_desempenho`) |

Pendências:

- **Duas fontes de verdade do schema.** A pasta `database/` continua com o `estrutura_completa.sql` e as 20 migrations antigas, ao lado de `supabase/migrations/`. Alguém pode rodar o arquivo errado. Arquive `database/` ou deixe só o runbook de backup.
- **Branch `perf/velocidade` já mesclada na `main`.** Resolvido em 24/11: todo o trabalho entrou por PR (#1 a #11). Falta um \`.gitattributes\` para o fim de linha parar de marcar 55 arquivos como modificados.
- **CI sem deploy.** Migrations e Edge Functions ainda são publicadas à mão. Falta um job com `supabase db push` e `supabase functions deploy`, além dos testes SQL.
- **Staging.** Não encontrei sinal de um segundo projeto Supabase: confirme se já existe.
- **Backup, Sentry e monitor de uptime:** sem mudança visível no código. Confirme no painel do Supabase se o PITR está ativo.
- **README e FEATURES.** O README já aponta para `supabase/migrations/`. O FEATURES ainda descreve o estado de junho.

## Plano de ação

A Fase 1 (blindar) do plano de 18/11 está concluída, e a Fase 2 (operação) avançou bastante. O novo plano começa por fechar o redesenho, porque é o que a cliente e a clínica vêem.

**Etapa A — Antes de qualquer divulgação (1 dia)**

- [ ] Trocar o WhatsApp `5511999999999` da landing pelo número real
- [ ] Apagar `LandingPage.tsx`, `StubPage.tsx` e as páginas e rotas de notificações órfãs
- [ ] Adicionar o `.gitattributes` e normalizar o fim de linha

**Etapa B — Redesenho da área do cliente (etapa 6)**

- [ ] `Cartão branco em todo o app: trocar o token e atualizar o DESIGN.md (ver Design system)`
- [ ] Meus agendamentos e Detalhes do agendamento no molde novo
- [ ] Um componente de reagendar com `DayStrip`, usado por cliente, admin e profissional
- [ ] Opções de pagamento, Checkout, Cancelar e Avaliar no molde novo, com o botão final na `StickyActionBar`
- [ ] Fluxo de pacote com `FlowSteps` e barra fixa
- [ ] Subpáginas do perfil (pacotes, produtos, avaliações, fichas, ajuda) e as telas de ficha, foto e termo

**Etapa C — Redesenho do que falta no admin, profissional e super admin (etapa 7)**

- [ ] Relatório detalhado do admin no molde do relatório da profissional, sem tabelas
- [ ] Detalhe do faturamento com o cartão escuro
- [ ] Listas de serviços, pacotes e promoções; dados da clínica; lembretes; atividades
- [ ] As 4 telas de horário num desenho só
- [ ] Pagamentos, NFS-e, Taxas, Fidelidade, Modelos, Anamnese, Assinar termo, Vincular serviços e pacotes
- [ ] Uma confirmação de saída só, com `ConfirmDialog`
- [ ] Super admin: Clínicas, Clientes, Painel e formulário

**Etapa D — Travar o padrão (junto com B e C)**

- [ ] Novas guardas: raio avulso, `bg-white` em cartão, `transition-all`, tabela em página, `div` clicável sem `role`
- [ ] Regra de lint `react/button-has-type`
- [ ] Passe visual em 390 px e 1.280 px de todas as telas

**Etapa E — Operação e integrações**

- [ ] CI com testes SQL, `supabase db push` e deploy das funções; `npm ci`
- [ ] Restringir o CORS das 6 funções ao domínio do app
- [ ] Arquivar a pasta `database/` para ficar uma fonte só do schema
- [ ] Confirmar staging, PITR, Sentry e monitor de uptime
- [ ] NFS-e com provedor, e-mail transacional e templates do WhatsApp oficial
- [ ] Gerar os tipos com `supabase gen types`

**Próximo passo sugerido:** Etapa A inteira hoje (são tarefas de minutos) e, em seguida, a troca do cartão para branco, que destrava toda a Etapa B. A lista tela por tela está na seção "Lista exata das telas a remodelar".
