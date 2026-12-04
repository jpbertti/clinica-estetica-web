# Vellora — Banca de revisão

Nov 28, 2026 · @João Bertti

## Veredito da banca

**Reprovado, por 4 votos a 0.** O código compila, passa no lint e nos 162 testes, mas os quatro revisores acharam motivo para barrar o lançamento:

- **Segurança:** um visitante sem login vira admin de uma clínica de teste e, a partir dela, lê dados pessoais de clientes de outras clínicas e manda mensagens a eles.
- **Dinheiro:** há caminhos que geram Pix duplicado, caixa duplicado, falta falsa no fechamento, pontos de fidelidade perdidos e pacote cobrado pela promoção errada.
- **Testes:** a cobertura do front é de 1,21%. Nada testa páginas, caixa nem Edge Functions.
- **Manutenção:** a agenda existe duas vezes (85% igual), há 357 `any` e o schema tem três fontes de verdade.

| Revisor | Voto | Achado mais grave |
| --- | --- | --- |
| Hacker | Reprovo | Cadastro de clínica sem login + agendamento com cliente de outra clínica = vazamento de e-mail e telefone e phishing |
| Usuário confuso | Reprovo | F5 depois de gerar o Pix cria uma segunda cobrança válida |
| Programador sênior | Reprovo | Agenda do admin e do profissional duplicada; sem tipos gerados do banco |
| Testador | Reprovo | O caixa acusa falta de dinheiro que não existe, porque soma PIX e cartão como se fossem dinheiro na gaveta |

Os achados mais graves foram conferidos por mim no código: o agendamento da equipe sem checar o cliente, o cadastro de clínica aberto a `anon`, o saldo do caixa e o caixa duplicado. Um ponto foi corrigido: o pacote desativado não gera atendimento de R$ 0, mas um agendamento avulso pelo preço cheio, sem aviso.

**Esta banca corrige a auditoria de segurança de 28/11:** os achados 1 e 2 do hacker não tinham aparecido naquela auditoria, que dava os itens 2 e 8 como seguros.

Nada foi alterado na sua pasta. Os 34 testes novos do testador estão só na cópia de trabalho.

## Revisor 1: o hacker

**Veredito: reprovo.** Qualquer pessoa, sem login, abre uma clínica de teste. Com ela, lê o e-mail e o telefone de clientes e funcionários de outras clínicas e manda mensagens a eles em nome da clínica falsa. A troca de plano também deixa usar o plano mais caro pagando o mais barato.

**Correção à auditoria de 28/11:** os achados 1 e 2 abaixo não apareceram naquela auditoria, que marcou os itens 2 (IDOR) e 8 (elevação pelo login) como seguros. Conferi os dois no código e eles procedem. O item 8 continua certo no sentido estrito (ninguém vira admin de clínica alheia), mas qualquer visitante vira admin de uma clínica própria. Combinado ao achado 1, isso dá acesso a dados de outras clínicas.

| # | Severidade | Achado | Evidência | Como explorar | Correção |
| --- | --- | --- | --- | --- | --- |
| 1 | Alta (conferido) | A equipe liga qualquer usuário da plataforma como cliente da clínica e passa a ver os dados pessoais dele | `20261127000100_seguranca_c03_c34_c35_agendamento.sql:59-77` (no INSERT da equipe, a guarda confere serviço, profissional e pacote, mas não o `cliente_id`); policy "admin vê membros e clientes" (`20261119000000_baseline.sql:686-699`); `buscar_clientes` (`20261127001100_..._dados.sql:73,82,95`) | Acha o id da vítima pelo telefone e cria um agendamento com `cliente_id` = vítima. A partir daí lê e-mail e telefone dela | A equipe só agenda quem já é cliente da clínica ou quem ela cadastrou por `register_user_as_admin`. O vínculo não pode nascer de uma linha escrita pela própria equipe |
| 2 | Alta (conferido) | Cadastro de clínica aberto ao visitante sem login, com o e-mail já marcado como confirmado | `20261127001000_seguranca_c09_c16_c19_cobranca.sql:148` (`GRANT ... TO anon, authenticated`), `:80` (conta criada já confirmada), `:57` (responde "E-mail já cadastrado"), `:48` (senha mínima de 6) | Um script cria contas sem limite, cada uma com 30 dias de teste. Também dá para registrar o e-mail de outra pessoa e descobrir quais e-mails existem na plataforma | Tirar o `anon`; cadastrar por `auth.signUp` com confirmação de e-mail, CAPTCHA e limite; mensagem única para e-mail existente ou não |
| 3 | Alta (não conferido) | A troca de plano libera o plano novo na hora e só cobra o preço novo no próximo vencimento | `supabase/functions/subscription-manage/index.ts:127` (`plano_id` gravado na hora), `:109` (valor novo só no ciclo seguinte) | Paga o Básico, troca para o Premium e volta ao Básico um dia antes do vencimento. Repetindo, usa o Premium pagando o Básico | Upgrade só depois de cobrar a diferença proporcional; downgrade só no fim do ciclo |
| 4 | Média | A recompensa "produto grátis" zera o valor do serviço inteiro | `20261127000600_seguranca_c06_c13_c15_pagamentos.sql:75` | Troca pontos por um brinde barato e aplica num procedimento caro | No agendamento, aceitar só desconto ou o próprio serviço grátis |
| 5 | Média | Qualquer conta envia qualquer arquivo, de qualquer tamanho, em qualquer caminho dos 6 buckets públicos | `20261127001200_seguranca_c11_storage.sql:17-19`; `baseline.sql:2036-2048` | Hospeda HTML, SVG ou malware no domínio do projeto e gasta o armazenamento | Tipos e tamanho por bucket; caminho `{clinica_id}/...` com checagem de membro |
| 6 | Média | Nenhum limite de tamanho em campos de texto (zero CHECKs de tamanho nas migrations) e slug sem formato | `register_clinic_owner` (`..._cobranca.sql:51-60`); tabelas do baseline | Grava megabytes num nome ou comentário; cria um slug parecido com o de outra clínica para se passar por ela | CHECKs de tamanho e regex no slug (`^[a-z0-9-]{3,60}$`) |
| 7 | Média | Dados pessoais vão para terceiros | `src/lib/analytics.ts:67` (`autocapture: true`, sem máscara), `:121` (`identify` com e-mail e nome); `src/lib/monitoring.ts:81` (Sentry `setUser` com e-mail) | O autocapture do PostHog grava o texto do que é clicado nas telas do admin, inclusive nomes e telefones de clientes | Máscara de texto no autocapture (ou desligar) e enviar só o id |
| 8 | Baixa | Segredo do cron comparado sem tempo constante | `send-push/index.ts:31`; `send-whatsapp-reminders/index.ts:94` | Ataque de tempo contra o `CRON_SECRET`, difícil na prática | Usar o `safeEqual` que já existe |
| 9 | Baixa | Sem `ALTER DEFAULT PRIVILEGES ... REVOKE EXECUTE FROM PUBLIC`: funções auxiliares (`fn_clinic_plan_limits`, `has_permissao`, `is_clinic_member`, `fn_preco_vigente_servico`) ficam chamáveis por `anon` | `baseline.sql:3200`, sem REVOKE | Um visitante lê os limites e os recursos do plano de qualquer clínica | Revogar por padrão e liberar função por função |
| 10 | Baixa | `validar_cupom` aberto a `anon`, sem limite de tentativas, diz se o código existe ou está esgotado | `20261125000000_cupons_duracao_planos.sql:58-80` | Testa códigos em massa | Só com login, com limite e resposta genérica |
| 11 | Baixa | `get_clinic_reviews` (anon) devolve nome completo e foto de quem avaliou, e o limite de linhas não tem teto | `baseline.sql:1956-1984` | Lista quem fez procedimento estético em cada clínica, um dado sensível | Nome abreviado e no máximo 50 linhas |
| 12 | Baixa | O número do cartão passa pela Edge Function, e o erro do gateway volta inteiro ao navegador | `supabase/functions/process-payment/index.ts` (`card.number`, `fail('gateway_error', e.message)`) | Aumenta o escopo PCI e pode expor detalhes internos | Tokenizar o cartão no navegador e devolver erro genérico |

**Ataque principal, juntando os achados 1 e 2:**

1. Sem login, o atacante chama `register_clinic_owner` e sai com uma conta confirmada, admin de uma clínica em teste.
2. Descobre o id da vítima. Funcionários de outras clínicas aparecem em `perfis_publicos` e `get_clinic_professionals`. Clientes saem de `buscar_clientes` quando o telefone bate exatamente.
3. Cria um agendamento com `cliente_id` = vítima e um serviço da clínica dele. A policy deixa, e a guarda não confere o cliente.
4. A vítima passa a contar como "cliente da clínica". O atacante lê e-mail, telefone e foto dela. As notificações e os lembretes de WhatsApp mandam à vítima mensagens com o nome de clínica que o atacante escolheu: phishing pronto.

**O que o hacker verificou e está seguro:**

- **Segredos:** nenhum no Git nem no código. Os valores reais de `CRON_SECRET`, `ASAAS_WEBHOOK_TOKEN`, `VAPID_PRIVATE_KEY` e `SUPER_ADMIN_SENHA` não aparecem em arquivo versionado.
- **Webhooks do Asaas:** token por clínica com `safeEqual`, valor e status reconsultados no Asaas e proteção contra evento repetido.
- **Pagamento:** `process-payment` recalcula o preço e confere o dono.
- **Perfis:** a guarda trava tipo, comissão e e-mail, e o CPF não é legível pelo app.
- **Infra:** `antes-depois` privado, RLS em todas as tabelas e CSP com HSTS no `vercel.json`.

**Fora da cobertura:** testes SQL (não rodados) e o front tela por tela.

## Revisor 2: o usuário confuso

**Veredito: reprovo.** Usando o sistema do jeito errado, dá para gerar duas cobranças Pix para o mesmo atendimento, perder os pontos de fidelidade sem conseguir pagar e abrir dois caixas ao mesmo tempo. Na maioria das falhas de rede, a mensagem que aparece é técnica e em inglês.

| # | Gravidade | O que eu fiz | O que acontece | Mensagem (literal) | Evidência | Correção |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Quebra | Gerei o Pix no checkout e apertei F5, ou saí e voltei | O QR fica só em `useState` e some. Cada novo clique cria outra cobrança no Asaas, sem reaproveitar a pendente. Ficam dois Pix válidos, e a cliente pode pagar os dois | "Aguardando a confirmação do pagamento…" (a cada Pix novo) | `CheckoutPage.tsx:94, 254-257, 466-474`; `process-payment/index.ts:189-205` | O servidor devolve a transação pendente que já existe; a tela recarrega o Pix pendente ao abrir |
| 2 | Quebra | Escolhi uma recompensa de fidelidade, o cartão foi recusado e tentei de novo | O resgate roda antes da cobrança: os pontos saem e o desconto fica gravado. Na segunda tentativa o banco recusa o resgate e não consigo pagar | "Este agendamento já foi pago ou já tem desconto." | `CheckoutPage.tsx:218-220`; `20261127000400_seguranca_c05_resgate_concorrente.sql:47-50`; o mesmo em `PaymentDialog.tsx:192-199` | Resgatar só depois do pagamento aprovado, ou desfazer se falhar, ou pular se já foi aplicado |
| 3 | Quebra | Agendei uma sessão de um pacote que o admin tinha acabado de desativar | A criação do contrato falha, mas o erro não é lido. O sistema cria um agendamento avulso no lugar. A tela manda `valorTotal: 0`, mas o banco regrava o preço cheio do serviço (conferido em `fn_guard_agendamento`). A cliente acha que comprou o pacote e tem um agendamento comum pelo preço cheio | Nenhuma: vai para a tela de sucesso | `ConfirmacaoAgendamentoPage.tsx:191-219` (o `error` do insert não é lido) | Ler o `error` e parar com "Pacote indisponível nesta clínica." |
| 4 | Quebra | Abri o caixa em duas abas, ou dois admins abriram juntos | Ficam dois caixas abertos na mesma clínica. Não há índice único nem checagem antes de gravar (conferido) | "Caixa aberto", duas vezes | `src/repositories/caixa.ts:69-82`; `baseline.sql:251` (índice comum, não único) | Índice único parcial `(clinica_id) WHERE status = 'aberto'` com mensagem amigável |
| 5 | Quebra | No cadastro de clínica, a clínica foi criada, mas o login automático falhou por rede. Cliquei de novo | Volto ao passo 1 com o e-mail marcado como erro. A clínica fica órfã | "E-mail fulano@x.com já cadastrado." | `CadastroClinicaPage.tsx:267-283, 306-313` | Separar os dois erros e dizer "Clínica criada, entre com seu e-mail" |
| 6 | Confunde | Sem internet ou com a sessão expirada, cliquei em Confirmar, Abrir caixa, Sangria, Pagar ou Cadastrar | O app mostra o `e.message` cru. Não existe tradutor de erro global | "TypeError: Failed to fetch", "JWT expired", "new row violates row-level security policy…" | `ConfirmacaoAgendamentoPage.tsx:260-262`; `AdminCaixaPage.tsx:155, 178, 195`; `CheckoutPage.tsx:266`; `CadastroPage.tsx:56` | Um `humanizeError()` único: rede vira "Sem conexão"; 401 vira "Sua sessão expirou" |
| 7 | Confunde | No cadastro de cliente, usei um e-mail que já existe, ou digitei "a@b" | A única checagem é `includes('@')`, então "a@b" passa. O erro do Supabase aparece em inglês | "User already registered" / "Unable to validate email address: invalid format" | `CadastroPage.tsx:41, 56`; `stores/auth.ts:346-356` | Validar o formato do e-mail e traduzir os erros do Auth |
| 8 | Confunde | Confirmei o agendamento com a rede instável | As consultas de conflito ignoram o `error`; com resposta nula, a checagem é pulada sem aviso | Só o erro do banco no fim, se houver conflito | `ConfirmacaoAgendamentoPage.tsx:102-111, 129-136` | Parar quando vier `error` |
| 9 | Confunde | Na assinatura, digitei o cupom e cliquei em Assinar sem clicar em Aplicar; depois, sem internet, cliquei em Aplicar | No primeiro caso o cupom é descartado e pago o preço cheio. No segundo, a falha de rede vira "cupom inválido". O Aplicar não mostra carregando | Nenhuma / "Cupom inválido ou expirado." | `AdminEscolherPlanoPage.tsx:152-158, 194`; `repositories/coupons.ts:91` | Validar o cupom ao assinar e separar erro de rede de cupom inválido |
| 10 | Confunde | Apertei F5 no passo 3 ou 4 do cadastro de clínica | Volto ao passo 1 vazio | Nenhuma | `CadastroClinicaPage.tsx:57-88` | Guardar os passos em `sessionStorage` (sem a senha) |
| 11 | Confunde | Abri `/c/slug-que-nao-existe` ou o link de uma clínica inativa | Tela vazia, sem explicação; o erro só aparece ao confirmar um agendamento | "Nenhuma clínica selecionada." | `stores/clinicSelection.ts:36-39`; `UsuarioShell.tsx:43-48`; `ServicosPage.tsx:106-108` | Tela "Clínica não encontrada ou indisponível" |
| 12 | Incomoda | Cliquei em Registrar sangria com valor 0 ou motivo vazio | O botão não faz nada | Nenhuma | `AdminCaixaPage.tsx:592-593` | Erro no campo |
| 13 | Incomoda | Digitei "-5" no estoque do produto | Salva estoque negativo | Aviso de sucesso | `AdminAddEditProdutoPage.tsx:283-299, 83-93` | Validar `>= 0` |
| 14 | Incomoda | Apaguei o "% do sinal" para digitar 30; depois digitei 500 | O campo vira "0" na hora; 500 é salvo como 100 sem aviso | Nenhuma | `AdminPagamentosPage.tsx:280-281, 104` | Guardar o texto e validar 1 a 100 com mensagem |
| 15 | Incomoda | A avaliação falhou ao salvar | O erro técnico vem colado ao texto em português | "Erro ao salvar avaliação: " + mensagem crua | `AvaliarAtendimentoPage.tsx:213` | Só a mensagem humana |

**O que está bem tratado:**

- **Clique duplo na mesma aba:** o `Button` fica desabilitado durante o carregamento (`Button.tsx:46`), e isso vale em Confirmação, Checkout, caixa, cadastro de clínica e avaliação.
- **Campo vazio:** cadastro de cliente, cadastro de clínica (passo a passo), cliente, produto, serviço e pacote são validados antes de salvar.
- **Texto em campo de número:** dinheiro usa `MoneyInput`; duração e sessões são listas fixas; cartão tem máscara.
- **Voltar ou recarregar:** Confirmação e Checkout não ficam em branco sem os dados ("Dados do agendamento não encontrados."), e a avaliação recarrega pelo `?id`.
- **Erros traduzidos:** cancelar, reagendar, login e limites de plano têm mensagem humana.
- **Horário recém-ocupado e horário no passado:** aparecem mensagens claras, e o banco também barra.

## Revisor 3: o programador sênior

**Veredito: reprovo.** A tela de agenda existe duas vezes, quase igual. Há 357 `any` e nenhum tipo gerado do banco, e funções plpgsql de mais de 100 linhas são recopiadas inteiras a cada migration. São três fontes de verdade que vão divergir no primeiro bug.

Método: leitura com grep, awk, comm e diff (o jscpd não estava instalado). "Linhas comuns" são linhas únicas com mais de 25 caracteres que aparecem idênticas nos dois arquivos.

| # | Peso | Categoria | Achado medido | Evidência | Como refatorar |
| --- | --- | --- | --- | --- | --- |
| 1 | Bloqueia merge | Repetição | A agenda do profissional é cópia da agenda do admin: 302 de 356 linhas únicas (85%) são idênticas, até as constantes de status | `AdminAgendamentosPage.tsx:64-89` = `ProfissionalAgendaPage.tsx:58-80` | Um `AgendaScreen` com `escopo` (admin ou profissional) e um hook `useAgenda`; as duas páginas viram cascas de cerca de 30 linhas |
| 2 | Bloqueia merge | Manutenção | Sem tipo `Database` gerado: o `createClient` não tem genérico. O `models.ts` tem 822 linhas e 66 tipos escritos à mão, que dizem espelhar os modelos do Flutter | `src/lib/supabase.ts:35`; `src/types/models.ts:1-3` | `supabase gen types`, client tipado e models derivados com `Tables<'x'>` |
| 3 | Bloqueia merge | Manutenção | 285 `: any` e 72 `as any` fora dos testes; 206 callbacks `(r: any)`. Os piores são `reports.ts` (21) e `professionals.ts` (19) | `src/repositories/reports.ts:217,292,400,413` | Sai quase todo com o item 2; depois, `no-explicit-any` como erro |
| 4 | Dívida séria | Repetição | 28 funções plpgsql redefinidas inteiras em mais de uma migration. `fn_guard_perfil` e `fidelidade_resgatar` aparecem 4 vezes cada; `register_clinic_owner`, 3 vezes, com 115 a 120 linhas por cópia. A migration `textos_sem_travessao` só reescreve funções para trocar texto | `20261120000000_fase1_blindar.sql:74`, `20261127000000_seguranca_c01_vinculo.sql:82`, `20261127000800_...identidade.sql:52,147`, `20261127001400_...anon.sql:21`, `20261122030000_textos_sem_travessao.sql:201,265` | Mensagens numa tabela ou função auxiliar e funções grandes quebradas em partes, para cada migration mudar só o trecho |
| 5 | Dívida séria | Manutenção | Duas fontes de schema: `database/estrutura_completa.sql` (8.721 linhas, 53 tabelas) se diz "schema canônico", ao lado das migrations | `database/estrutura_completa.sql:4`; `supabase/README.md:83` | Migrations como fonte única; o dump sai de `supabase db dump` ou é apagado |
| 6 | Dívida séria | Tamanho | Componentes gigantes. `AdminAgendamentosPage` tem uma função de 868 linhas (91 a 958) com 27 `useState` e 6 `useEffect`. `ServicosPage` tem 1.319 linhas e 20 `useState`; `ProfissionalAgendaPage`, 22 `useState`; `AdminDetalhesClientePage`, 24 | `AdminAgendamentosPage.tsx:91`; `ServicosPage.tsx:66`; `AdminDetalhesClientePage.tsx:96` | Estado em `useReducer` ou hooks de feature e tela dividida em subcomponentes |
| 7 | Dívida séria | Tamanho | 48 `eslint-disable` de `exhaustive-deps` | `UsuarioShell.tsx:47,55`; `AdminNovoAgendamentoPage.tsx:56,80`; `AtividadesScreen.tsx:244` | Corrigir as dependências e proibir o disable no lint |
| 8 | Dívida séria | Repetição | `utils/format.ts` já tem `dateBR`/`timeBR`, mas existem 44 formatadores locais. `fmtTime` é idêntico em 3 páginas; `fmtHora` e `fmtDataHora` estão copiados entre 2 componentes | `CancelarAgendamentoPage.tsx:16`, `ConfirmacaoAgendamentoPage.tsx:21`, `DetalhesAgendamentoPage.tsx:48`; `AtividadesScreen.tsx:117-123` = `UserNotificationsModal.tsx:85-88` | Apagar as cópias e importar de `utils/format.ts` |
| 9 | Dívida séria | Repetição | Relatório detalhado: 86 linhas comuns entre admin e profissional | `AdminDetalhesRelatorioPage.tsx` × `ProfissionalDetalhesRelatorioPage.tsx` | Um relatório parametrizado por papel |
| 10 | Dívida séria | Repetição | Edge Functions: o objeto `CORS` está redefinido em 6 funções e `json()` em 8, com 3 assinaturas diferentes | `health/index.ts:20`, `payment-config/index.ts:28,34`, `process-payment/index.ts:34,40`, `asaas-webhook/index.ts:30` e outras | `_shared/http.ts` com `cors`, `json()` e `withAuth(handler)` |
| 11 | Dívida séria | Manutenção | Sem camada de erro: 239 `if (error) throw error` em 36 arquivos e 21 `catch {}` vazios. 13 arquivos de tela importam o `supabase` direto e pulam os repositórios | `AtividadesScreen.tsx:266`; `ConfirmacaoAgendamentoPage.tsx:105,131` | `unwrap()` + `AppError` nos repositórios e proibir `lib/supabase` em `pages/` |
| 12 | Dívida séria | Manutenção | Comissão calculada no front (`valor_total * pct / 100`) e também no banco: as regras vão divergir | `src/repositories/reports.ts:400-415` | Uma RPC única de comissão; o front só mostra |
| 13 | Melhoria | Nome | `_RescheduleSheet` e `AdminRescheduleSheet` são modais, não "sheets". Há 5 arquivos com prefixo `_` em `pages/` | `_RescheduleSheet.tsx:12-14,83`; `AdminRescheduleSheet.tsx:6` | Renomear para `*Modal` e levar os parciais para `components/` |
| 14 | Melhoria | Nome | Português e inglês misturados: `STATUS_OPTIONS` e `STATUS_OPCOES` no mesmo arquivo; `aReceber` ao lado de `totalRevenue`; `dataCurta` ao lado de `dateBR` | `AdminAgendamentosPage.tsx:64,74`; `reports.ts:416-419`; `utils/format.ts:20,29` | Um idioma só para identificadores, registrado no README |
| 15 | Melhoria | Nome | Chaves i18n crípticas (`nb.to`, `vinc.of`; prefixos `as.`, `scp.`, `men.`, `nb.`). São 3.598 e 3.600 chaves, sem teste de paridade | `src/i18n/translations.ts`, `src/i18n/en-US.ts` | Namespaces com nome inteiro e um teste que compare as chaves |

O que ele mediu e está bem: nenhum arquivo órfão em `components/`, `features/`, `pages/`, `hooks/`, `lib/` e `utils/`; zero `@ts-ignore`; nenhum TODO real; poucos números mágicos.

**Top 5 refatorações, por retorno sobre esforço:**

1. Gerar os tipos do Supabase e tipar o client (itens 2 e 3): uma tarde de trabalho, que elimina a maioria dos `any`.
2. Criar o `_shared/http.ts` nas Edge Functions (item 10): cerca de 2 horas, que tiram 14 definições repetidas.
3. Trocar os 44 formatadores locais pelo `utils/format.ts` (item 8): trabalho mecânico.
4. Unificar agenda e relatório de admin e profissional (itens 1, 6 e 9): mais de 1.000 linhas a menos e cada bug corrigido uma vez só.
5. Migrations como fonte única do schema, sem recopiar funções inteiras (itens 4 e 5).

## Revisor 4: o testador

**Veredito: reprovo.** Os comandos passam, mas isso diz pouco: a cobertura de linhas do front é de **1,21%** (163 de 13.392 linhas). O testador escreveu 34 testes novos e 7 falharam, 3 deles por bug real de dinheiro.

Tudo rodou numa cópia separada da pasta, com dependências de Linux. A sua pasta não foi alterada. Os testes novos ficaram só na cópia.

### Resultado dos comandos

| Comando | Resultado |
| --- | --- |
| `npm ci` | **Falhou**: o `package-lock.json` está fora de sincronia com o `package.json` ("Missing: esbuild@0.28.2 from lock file"). O CI usa `npm ci`, então tende a quebrar no próximo push |
| `tsc --noEmit` | 0 erros |
| `eslint .` | 0 erros, 48 avisos |
| `vitest run` | 28 arquivos, 162 testes, todos passando |
| `vitest --coverage` | Linhas 1,21%, funções 0,8%, ramos 0,78% |
| `vite build` | Ok em 16,5 s, com 1 aviso (`stores/clinicSelection.ts` importado de forma dinâmica e estática) |
| Testes SQL | **Não rodaram**: o ambiente não tem Docker, Supabase CLI nem `psql`. Eles rodam no CI do GitHub |

### O que os testes existentes cobrem

- **Guardas de padrão:** 17 dos 28 arquivos do front ficam em `src/theme/` e só leem o código-fonte procurando padrões de design. Varreduras de texto parecidas existem em `security/brechasLegado`, `security/semSenhaFixa` e `repositories/gravacoes`.
- **Testes de comportamento:** `utils/format` (só entradas completas), `enderecoClinica`, IMC da anamnese, `Button`, `ErrorBoundary`, e as regras de pagamento e cobrança em `security/pagamentoPush` e `cobrancaPlataforma`.
- **Testes SQL (20 arquivos):** são fortes. Cobrem RLS, preço no servidor, cancelar e reagendar com prazo, resgate concorrente, comissão de pacote, cobrança e webhook.
- **Nada testa:** páginas, hooks, guard de rotas, i18n, caixa no front, `MoneyInput` e Edge Functions. As pastas `pages/admin` (4.306 linhas), `pages/usuario` (1.861) e `pages/profissional` (783) estão com 0%.

### Casos críticos

| Caso | Coberto? | Onde | Risco se quebrar |
| --- | --- | --- | --- |
| Agendar com preço do servidor | Sim (SQL) | `fase1_blindar.sql`, `seguranca_c03...sql` | Cliente paga o que quiser |
| Não duplicar no mesmo horário | Só no reagendar | `fase1_blindar.sql` R7; sem teste de INSERT duplicado | Dois clientes no mesmo horário |
| Cancelar dentro e fora do prazo | Sim (SQL) | `fase1_blindar.sql` R1 a R4 | Cancelamento indevido |
| Pagamento online e webhook | Parcial | `pagamentoPush.test.ts`, `fase1_asaas_vault.sql`, `c09` | Pago sem registro, ou registro sem pagamento |
| Caixa: abrir, sangria e fechar | **Não, e falha** | testes da banca | Diferença falsa no fechamento |
| Comissão | Só a de pacote (SQL) | `c03` | Pagar errado à profissional |
| Fidelidade: ganhar pontos | **Não** (só o resgate) | `c05`, `c06` | Saldo de pontos errado |
| Cupom | Só o de plano (SQL) | `c09` | Desconto indevido |
| MoneyInput | Só na banca | testes da banca | Valor digitado errado |
| Validar CPF | Só na banca | testes da banca | Cadastro com CPF inválido |
| Guard de rotas por papel | Só na banca | testes da banca | Cliente entra no admin |
| i18n PT × EN sem chave faltando | Só na banca | testes da banca | Chave crua na tela |

### Testes escritos pela banca: 34 no total, 27 passaram

Passaram: validação de CPF; `MoneyInput` (digitar 12345 dá 123,45, apagar dá 12,34, sem perder centavo de 0,01 a 999,99); 9 casos do guard de rotas; paridade completa das chaves PT × EN, com os mesmos `{tokens}` e toda chave usada no código existente; totais e sangria do caixa; pagamento com sinal.

**Falharam por bug real (dinheiro):**

1. **O caixa acusa falta que não existe.** O saldo esperado soma as entradas de todas as formas de pagamento, inclusive PIX e cartão (`src/pages/admin/financeiro/AdminCaixaPage.tsx:105-108`, com `totalEntradas` montado em `src/repositories/caixa.ts:223-224`). Só que o campo do fechamento pede o "Saldo final em dinheiro contado" (`caixa.countedFinal`). Num dia com R$ 200 de PIX e R$ 150 de cartão, a tela espera R$ 350 a mais na gaveta. Conferi esse trecho do código e confirmei o bug. Falha: `expected 450.3 to be close to 100.1`
2. **Pacote cobra promoção vencida.** `src/features/atendimentos/packagePayment.ts:15-17` ignora as datas de início e fim da promoção, enquanto o banco (`fn_promo_vigente`) respeita o prazo. Falha: `expected 400 to be 500`
3. **Pacote recalcula o valor pelo modelo atual, e não pelo contrato.** Um pacote contratado a R$ 500 cujo modelo ganha depois uma promoção de R$ 400 tem o pagamento pré-preenchido com R$ 400 (`AdminAgendamentosPage.tsx:476-481`, gravando via `packages.ts:120`). O testador não conferiu se alguma trigger bloqueia esse UPDATE. Falha: `expected 400 to be 500`

```ts
const c = { valorPago: 500, template: { valorTotal: 500, precoPromocional: 400 } };
expect(packageContractAmount(c as any)).toBe(500); // recebe 400
```

**Falhou por bug latente:**

4. `dateTimeBR('2026-11-19')` no fuso de São Paulo devolve `18/11/2026, 21:00`, um dia antes (`src/utils/format.ts:36`, que usa `new Date(str)` em vez do `parseData` que o `dateBR` usa). Hoje só recebe data com hora, então o erro não aparece na tela.

**Falharam por UX ou código morto (baixo risco):**

5. `cpfMask('5299')` devolve `5299`: a máscara só entra a partir de 9 dígitos e "pula" de uma vez (`format.ts:61`, usada em `CpfModal.tsx:70`).
6. `phoneMask('129')` tem o mesmo problema (`format.ts:49-51`, usada em `CadastroPage.tsx:105`).
7. `currencyInputToCents` com 25 noves perde precisão, por não ter limite de dígitos (`format.ts:86-88`). Nenhuma tela usa essa função.

O testador descartou 3 falhas que eram erro do próprio teste. Os 6 arquivos de teste da banca podem virar parte do projeto: são guard de rotas, paridade i18n, `MoneyInput`, CPF e máscaras, datas e caixa.

## O que corrigir primeiro

A ordem segue o dano possível: primeiro o que vaza dado ou dinheiro, depois o que quebra a operação, por último a manutenção.

**Bloqueia o lançamento (antes de qualquer cliente real)**

- [ ] Hacker 1: no `fn_guard_agendamento`, a equipe só agenda quem já é cliente da clínica ou foi cadastrado por ela
- [ ] Hacker 2: tirar o `anon` do `register_clinic_owner`; cadastro com confirmação de e-mail, CAPTCHA, limite e mensagem única
- [ ] Hacker 3: upgrade de plano só depois de cobrar a diferença; downgrade só no fim do ciclo (não conferido por mim: valide antes)
- [ ] Confuso 1: reaproveitar a transação Pix pendente em vez de criar outra
- [ ] Testador 1: saldo esperado do caixa só com as entradas em dinheiro
- [ ] Confuso 4: índice único de um caixa aberto por clínica

**Quebra a operação (próximas duas semanas)**

- [ ] Confuso 2: resgate de pontos só depois do pagamento aprovado
- [ ] Confuso 3: ler o erro da criação do contrato de pacote
- [ ] Testador 2 e 3: pacote com prazo da promoção e valor do contrato, e não do modelo atual
- [ ] Hacker 4: recompensa "produto grátis" não zera serviço
- [ ] Hacker 5: tipos e tamanho de arquivo nos buckets
- [ ] Hacker 7: PostHog sem autocapture de texto; Sentry e PostHog só com o id
- [ ] Confuso 6: um `humanizeError()` para todas as telas
- [ ] Testador: sincronizar o `package-lock.json` (o `npm ci` falha)

**Testes (junto com as correções acima)**

- [ ] Trazer os 6 arquivos de teste da banca para o projeto: guard de rotas, paridade i18n, `MoneyInput`, CPF e máscaras, datas e caixa
- [ ] Um teste para cada bug corrigido acima, antes da correção
- [ ] Testes de Edge Function para `process-payment` e `asaas-webhook`

**Manutenção (contínuo)**

- [ ] Sênior 2 e 3: `supabase gen types` e client tipado
- [ ] Sênior 10: `_shared/http.ts` nas Edge Functions
- [ ] Sênior 8: formatadores únicos em `utils/format.ts`
- [ ] Sênior 1, 6 e 9: uma agenda e um relatório só para admin e profissional
- [ ] Sênior 4 e 5: migrations como fonte única; fim das funções recopiadas
