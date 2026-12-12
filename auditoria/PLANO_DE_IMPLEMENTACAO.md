# Lembrê (antigo Vellora) — Plano de implementação das auditorias

> **Situação em 12/12/2026:** as fases 0 a 8 estão feitas. O que ainda está aberto aqui (4.1, 4.5, o teste real do 5.2, 5.3, a sobra do 5.4, 8.2, o PITR do 8.3, a marca e as pendências anotadas na 6.11, na 6.12 e na 6.20) e a fase 9 inteira foram levados para o **[PLANO_DE_MELHORIAS.md](PLANO_DE_MELHORIAS.md)**, junto com as correções da auditoria de 12/12 e as funcionalidades que faltam. A partir de agora, o que está aberto fica naquele plano; este arquivo fica como histórico do que foi feito.

04/12/2026 · Fontes: Auditoria completa v2 (22–25/11), Banca de revisão (28/11), Avaliação geral (04/12)

Códigos usados: **H** = hacker, **C** = usuário confuso, **S** = programador sênior, **T** = testador (todos da Banca); **V2** = Auditoria v2; **AV** = Avaliação geral.

## Situação conferida no código em 04/12

Já resolvido (não entra no plano):

- Landing antiga, `StubPage` e as páginas e rotas de notificações órfãs foram apagadas
- `.gitattributes` com `eol=lf` existe
- O CI roda `npm ci` e os testes SQL (`supabase/tests`, 20 arquivos)
- O token do cartão já é branco (`COLOR_BG_CARD = '#FFFFFF'`). Restam 15 `bg-white` e 30 raios avulsos em `src/pages` e `src/components`

Continua aberto, conferido:

- `register_clinic_owner` ainda tem `GRANT ... TO anon` (H2)
- Não há índice único de caixa aberto (C4), e o saldo esperado ainda soma todas as formas de pagamento (T1)
- `packageContractAmount` ainda ignora o prazo da promoção e usa o modelo atual (T2, T3)
- PostHog `autocapture: true`, e Sentry envia o e-mail (H7)
- Não existem `emitir-nfse`, e-mail transacional nem CAPTCHA
- Não há tipos gerados do banco: 357 `any` e 48 `eslint-disable`
- CORS aberto em 6 Edge Functions; `_shared/` existe, mas sem `http.ts`
- WhatsApp `5511999999999` na `LandingNovaPage.tsx:22`
- Pasta `database/` com `estrutura_completa.sql` ao lado das migrations
- Os 34 testes da banca **não estão no repositório**: ficaram na cópia de trabalho. Precisam ser reescritos

## Deixado para depois: sem domínio e sem WhatsApp (decisão de 04/12)

> Atualizado em 12/12: o domínio `lembre.app.br` existe desde 08/12, e o **1.4** (SMTP do Auth) e o **5.1** (e-mail transacional) foram feitos. A confirmação de e-mail obrigatória continua desligada, por decisão (ver a decisão 2 do plano de melhorias). Os outros itens desta lista seguem abertos e estão no plano de melhorias (fase 10C).

Estes itens ficam parados até existirem um domínio próprio e um número de WhatsApp:

- **1.4** SMTP próprio no Supabase Auth
- **4.1** Número real do WhatsApp de vendas na landing
- **5.1** E-mail transacional, que depende das configurações de DNS do domínio (SPF, DKIM e DMARC)
- **5.3** WhatsApp oficial e conta Meta Business
- As decisões 1, 3 e 6 da lista do fim
- **4.5** Variáveis dos documentos legais no Vercel (dependem de abrir a empresa)
- **5.2 (teste real)** Emitir uma NFS-e de teste numa conta sandbox do Asaas antes de usar com clientes (pedido em 06/12: fazer no fim). Passos: aplicar a migration `20261206000000_nfse_asaas.sql`, publicar `emitir-nfse` e `asaas-webhook`, preencher os dados fiscais no sandbox, salvar de novo a chave em Pagamentos, pagar um atendimento e emitir.

Efeito no item **1.2**: tudo do cadastro seguro é feito agora: tirar o `anon`, usar `auth.signUp`, CAPTCHA, limite, mensagem única e senha de 8 caracteres. O Turnstile funciona no domínio `*.vercel.app`. Só a **confirmação de e-mail obrigatória** fica desligada até o 1.4, porque o SMTP padrão do Supabase só envia para os e-mails da equipe do projeto. O código fica pronto para ligar a confirmação com uma configuração.

## Regras de trabalho para todas as fases

1. Uma branch e um PR por grupo, no padrão que já está em uso (`seguranca/...`, `fix/...`, `design/...`).
2. **Teste antes da correção:** um commit `test(...)` que falha mostrando o bug e depois um commit `fix(...)` que o faz passar.
3. Banco só por migration nova em `supabase/migrations/`, com teste SQL em `supabase/tests/`.
4. Antes de cada merge: `tsc`, `eslint`, `vitest`, `build` e o CI verde.

---

## Fase 0: Preparação (1 dia)

- [x] **0.1** Conferir o `npm ci` num clone limpo. A banca viu o lock fora de sincronia (`esbuild@0.28.2`); o CI tem uma nota sobre o Node 20. Sincronizar se ainda falhar
- [x] **0.2** Reescrever os 6 arquivos de teste da banca, com casos pela descrição dela:
  - `routeGuard.test.ts`: os 9 casos de guard por papel
  - `i18nParity.test.ts`: as mesmas chaves PT/EN, os mesmos `{tokens}` e toda chave usada no código existente (S15)
  - `MoneyInput.test.tsx`: 12345 vira 123,45; apagar vira 12,34; de 0,01 a 999,99
  - `cpf.test.ts`: validação e máscaras
  - `datas.test.ts`: inclui o caso `dateTimeBR('2026-11-19')`
  - `caixa.test.ts`: totais, sangria e saldo esperado
- [x] **0.3** Ligar o relatório de cobertura no CI (`vitest --coverage`), só para acompanhar, sem limite mínimo por enquanto
- [x] **0.4** Decisões que dependem de você (ver o fim deste arquivo)

**Resultado da Fase 0 (04/12):**

- O `npm ci` passa num clone limpo com o npm 11, então o lock já está em sincronia
- 7 arquivos de teste novos. Os bugs T1 a T7 ficam marcados com `it.fails`: quando cada um for corrigido, troque `it.fails` por `it`
- A conta do saldo do caixa foi levada para `calcSaldoEsperado`, em `repositories/caixa.ts`, para poder ser testada
- O limite de tempo dos testes subiu para 20 s, porque as guardas de design passavam dos 5 s com a cobertura ligada
- 214 testes passando e 8 falhas esperadas. Cobertura de linhas: de 1,21% para 2,02%
- Decisões tomadas por padrão: Turnstile, NFS-e pelo Asaas, upgrade com cobrança proporcional e downgrade no fim do ciclo. O staging fica para a Fase 8

## Fase 1: Bloqueios de lançamento, segurança e dinheiro (antes de qualquer clínica real)

### 1A. Vazamento entre clínicas (H1 + H2): o ataque principal

- [x] **1.1 (H1)** Em `fn_guard_agendamento`, no INSERT feito pela equipe, exigir que o `cliente_id` já seja cliente da clínica: vínculo existente, ou criado por `register_user_as_admin`. O vínculo não pode nascer do próprio agendamento
  - Revisar a policy "admin vê membros e clientes" (`baseline.sql:686-699`) e `buscar_clientes`, para que o vínculo venha só de fonte confiável
  - Teste SQL: um admin da clínica A cria um agendamento com um cliente da clínica B e é recusado; depois não consegue ler o e-mail nem o telefone desse cliente
- [x] **1.2 (H2)** Tirar o `anon` do `register_clinic_owner`. O cadastro passa a ser:
  1. `auth.signUp` com confirmação de e-mail obrigatória (depende do 1.4)
  2. CAPTCHA (Cloudflare Turnstile) no formulário, validado no servidor
  3. Limite por IP e por e-mail
  4. A mesma mensagem para e-mail novo e já existente ("Se o e-mail for válido, enviamos um link")
  5. Senha mínima de 8 caracteres
  6. O trial de 30 dias só começa depois do e-mail confirmado
- [x] **1.3 (C5, C10)** Refazer o `CadastroClinicaPage` em cima do novo fluxo:
  - Passos guardados em `sessionStorage`, sem a senha
  - "Clínica criada" separado de "falha no login", com a mensagem "Clínica criada, entre com seu e-mail"
  - Nenhuma clínica fica órfã
- [x] **1.4 (AV)** SMTP próprio no Supabase Auth, pelo provedor de e-mail da Fase 5, com o domínio do Vellora. É pré-requisito do 1.2
  - Feito em 08/12: SMTP do Resend (`naoresponda@lembre.app.br`, "Lembrê") e os 3 modelos do login no painel; "Esqueci a senha" testado. A confirmação de e-mail obrigatória fica **desligada** por decisão do usuário (08/12): a cliente entra e recebe a boas-vindas na hora do cadastro.

### 1B. Dinheiro

- [x] **1.5 (H3)** Proração na troca de plano (`subscription-manage/index.ts:109,127`):
  - Upgrade: cobrar a diferença proporcional e só trocar o `plano_id` depois do pagamento confirmado pelo webhook
  - Downgrade: agendar para o fim do ciclo (campo `plano_id_proximo`)
  - Antes, conferir o comportamento atual, que a banca não verificou
  - Testes: unitário do cálculo e SQL ou de Edge Function do fluxo
- [x] **1.6 (C1)** Pix sem duplicar:
  - `process-payment` devolve a transação Pix pendente e ainda válida do mesmo agendamento, em vez de criar outra
  - `CheckoutPage` carrega o Pix pendente ao abrir
  - Índice único parcial de transação pendente por agendamento
- [x] **1.7 (T1)** Saldo esperado do caixa só com as entradas em **dinheiro** (`AdminCaixaPage.tsx:105-108`, `caixa.ts:223-224`). Mostrar PIX e cartão separados, como informação
- [x] **1.8 (C4)** Índice único parcial `(clinica_id) WHERE status = 'aberto'` e mensagem amigável: "Já existe um caixa aberto"

## Fase 2: O que quebra a operação (próximas 2 semanas)

### 2A. Dinheiro e pacotes

- [x] **2.1 (C2)** Resgate de pontos só depois do pagamento aprovado, ou estornado se a cobrança falhar. Se o resgate já foi aplicado, a nova tentativa pula a etapa. Vale para `CheckoutPage.tsx:218-220` e `PaymentDialog.tsx:192-199`
- [x] **2.2 (C3)** `ConfirmacaoAgendamentoPage.tsx:191-219`: ler o `error` da criação do contrato e parar com "Pacote indisponível nesta clínica"
- [x] **2.3 (T2)** `packageContractAmount` respeita o início e o fim da promoção, igual ao `fn_promo_vigente`
- [x] **2.4 (T3)** O valor do pacote vem do contrato (`valorPago`) e não do modelo atual (`AdminAgendamentosPage.tsx:476-481`, `packages.ts:120`). Conferir se alguma trigger bloqueia o UPDATE
- [x] **2.5 (H4)** A recompensa "produto grátis" não zera o serviço (`..._pagamentos.sql:75`): no agendamento, aceitar só desconto ou o próprio serviço grátis
- [x] **2.6 (S12)** Comissão numa RPC única, e o front (`reports.ts:400-415`) só mostra

### 2B. Segurança média e baixa

- [x] **2.7 (H5)** Buckets públicos:
  - Tipos MIME e tamanho máximo por bucket
  - Caminho `{clinica_id}/...` com checagem de membro nas policies
- [x] **2.8 (H6)** CHECKs de tamanho nos campos de texto (nome, comentário, descrição etc.) e slug com `^[a-z0-9-]{3,60}$`
- [x] **2.9 (H7)** PostHog sem autocapture de texto (`mask_all_text`, ou desligar), e `identify` só com o id. Sentry `setUser` só com o id
- [x] **2.10 (H8)** `safeEqual` para o `CRON_SECRET` em `send-push` e `send-whatsapp-reminders`
- [x] **2.11 (H9)** `ALTER DEFAULT PRIVILEGES ... REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC` e revogar das funções auxiliares (`fn_clinic_plan_limits`, `has_permissao`, `is_clinic_member`, `fn_preco_vigente_servico`). Liberar uma por uma o que o app precisa
  - Feito: as quatro auxiliares sem PUBLIC e anon. Fora: o `ALTER DEFAULT PRIVILEGES ... REVOKE FROM PUBLIC`, que no Postgres vale para o banco todo e fecharia as funções `pg_temp` dos testes SQL. Cada migration segue dando REVOKE/GRANT explícito
- [x] **2.12 (H10)** `validar_cupom`: só com login, com limite de tentativas e resposta genérica
- [x] **2.13 (H11)** `get_clinic_reviews`: nome abreviado ("Maria S.") e no máximo 50 linhas
- [x] **2.14 (H12)** Cartão tokenizado no navegador (tokenização do Asaas), sem o número passar pela Edge Function. Devolver erro genérico ao navegador e registrar o detalhe só no log
  - Feito: erro genérico no navegador e detalhe só no log (`mensagemPublica`)
  - Feito: o checkout do cliente não pede mais o cartão. `process-payment` cria a cobrança sem os dados do cartão e devolve o link da página do Asaas (`invoiceUrl`); o app abre a página e aguarda o webhook. Um cartão pendente por agendamento (como o Pix do item 1.6), e o webhook soma as parcelas antes de comparar o valor
  - Feito em 08/12: a assinatura das clínicas também usa a página do Asaas. O Asaas não tem tokenização no navegador; em vez disso, `subscription-create` cria a assinatura (ou o parcelado) sem cartão e devolve a fatura, e a clínica paga com o cartão na página do Asaas. Testado no sandbox: pagar a fatura salva o cartão na assinatura, e pagar a fatura seguinte com outro cartão troca o cartão
  - O `asaas-platform-webhook` guarda bandeira e 4 finais do cartão que pagou. "Trocar cartão" abre a fatura em aberto. Mudar a forma de pagamento é a ação `payment_method` do `subscription-manage`, que só muda a forma da recorrência, sem cobrar de novo
  - A função `payment-method` (tokenização) saiu do código. Depois do deploy, apagar a publicada: `supabase functions delete payment-method`

### 2C. Mensagens e validações (usuário confuso)

- [x] **2.15 (C6, S11)** Criar `humanizeError()` em `src/lib/errors.ts`:
  - Rede vira "Sem conexão"
  - 401 e JWT vencido viram "Sua sessão expirou"
  - Recusa de RLS vira "Você não tem permissão"
  - Código Postgres conhecido vira texto em PT/EN
  - Aplicar em todas as telas que mostram `e.message` (Confirmação, Caixa, Checkout, Cadastro etc.). Já existe um `humanize` em `utils/format.ts`: unificar com ele
  - Feito: `humanizeError(e, fallback)` em `src/lib/errors.ts`, aplicado nas 80 telas (≈150 pontos). Mensagem do nosso banco (RAISE) e do próprio app passa como está; texto técnico vira o fallback da tela. O `humanizeKey` de `utils/format.ts` é outra coisa (nome de campo vira rótulo), então ficou separado
- [x] **2.16 (C7)** Cadastro de cliente: validar o formato do e-mail e traduzir os erros do Auth (`CadastroPage.tsx:41,56`, `stores/auth.ts:346-356`)
  - Feito: `emailValido` (`src/utils/validacao.ts`) em cadastro, login, esqueci a senha, cadastro de clínica, perfis e novo cliente. Erros do Auth traduzidos pelo `humanizeError` (credenciais, e-mail em uso, e-mail não confirmado, senha fraca com o mínimo pedido, limite de tentativas); mensagens fixas do `stores/auth.ts` passam pelo i18n
- [x] **2.17 (C8)** As consultas de conflito da Confirmação param quando vem `error` (`:102-111, 129-136`)
  - Feito: as duas consultas e o `getProfessionalBlocksAndLunch` (almoço e bloqueios) param no erro; a tela mostra a mensagem do `humanizeError`
- [x] **2.18 (C9)** Cupom na assinatura:
  - Validar o cupom digitado ao clicar em Assinar
  - Mostrar carregando no Aplicar
  - Separar erro de rede de cupom inválido
  - Feito: ao Assinar, cupom digitado e não aplicado é validado antes; recusado, não assina e pede para corrigir ou apagar (`cupomAntesDeAssinar`). "Aplicar" mostra carregando. Falha na chamada vira motivo `erro`, com mensagem própria
- [x] **2.19 (C11)** Tela "Clínica não encontrada ou indisponível" para slug inexistente ou clínica inativa
  - Feito: `clinicSelection` guarda `status` (`ok`, `nao_encontrada`, `erro`); o `UsuarioShell` mostra a tela no lugar da página, com "Ver clínicas" ou "Tentar novamente" quando foi falha de rede
- [x] **2.20 (C12)** Sangria com valor 0 ou motivo vazio mostra erro no campo
  - Feito: `errosSangria` (`src/utils/validacao.ts`); o modal mostra o erro em cada campo e limpa ao digitar
- [x] **2.21 (C13)** Estoque de produto `>= 0`, no front e com CHECK no banco
  - Feito: `estoqueValido` no formulário (erro no campo) e `chk_produtos_estoque_atual`/`chk_produtos_estoque_minimo` (migration `20261204001200`). Produto que já estava negativo volta para 0 com um 'ajuste' no histórico de estoque
- [x] **2.22 (C14)** "% do sinal": guardar o texto digitado e validar de 1 a 100 com mensagem
  - Feito: a tela guarda o texto (`sinalTexto`) e valida com `percentualSinalDe` (inteiro de 1 a 100); fora disso mostra o erro no campo e não salva. Nada é corrigido sem aviso
- [x] **2.23 (C15)** Avaliação mostra só a mensagem humana
  - Feito junto com o 2.15: `humanizeError(e, t('cli.eval.saveError'))`, sem concatenar a mensagem crua; o texto da tela perdeu o ": " do fim

### 2D. Utilitários (testador)

- [x] **2.24 (T4)** `dateTimeBR` usa `parseData` para data sem hora (`format.ts:36`)
- [x] **2.25 (T5, T6)** `cpfMask` e `phoneMask` progressivos a partir do primeiro dígito
- [x] **2.26 (T7)** `currencyInputToCents` com limite de dígitos, ou apagar se nenhuma tela usa

## Fase 3: Testes (junto com as Fases 1 e 2)

- [x] **3.1** Um teste para cada bug das Fases 1 e 2, escrito antes da correção (é a regra 2)
  - Seguido em cada PR das Fases 1 e 2: o commit do teste vem antes do commit da correção
- [x] **3.2** Testes SQL que faltam:
  - INSERT duplicado no mesmo horário (`agenda_mesmo_horario.sql`). O teste achou uma corrida: duas reservas da mesma vaga ao mesmo tempo passavam. Corrigido com uma trava por profissional (`20261204001300_agenda_trava_profissional.sql`); a corrida é provada com uma segunda conexão (`dblink`)
  - Comissão de serviço avulso (`comissao_avulso.sql`)
  - Ganhar pontos de fidelidade (`fidelidade_ganho.sql`)
  - Cupom: o app não tem cupom de serviço, só o da assinatura. `cupom_regras_resgate.sql` cobre o que faltava no resgate (inativo, vencido, plano, ciclo) e confere que a tela concorda
- [x] **3.3** Testes de Edge Function para `process-payment` e `asaas-webhook`. Cobrem: Pix pendente reaproveitado, preço recalculado, token inválido, evento repetido e erro genérico
  - A regra de cada função foi para `handler.ts`, com as dependências injetadas; os testes rodam no vitest (`src/edge/`, com o Supabase falso de `src/test/supabaseFalso.ts`), sem precisar de Deno no CI
- [x] **3.4** Testes de tela (Testing Library) para login, cadastro de cliente, cadastro de clínica, reserva, checkout, caixa e os formulários do admin
  - Feito: login (papéis e volta para a tela de origem), cadastro da cliente (campos, aceite da LGPD), cadastro da clínica (4 passos, CEP, link, "testar sem escolher", erros de e-mail e link), reserva (horários livres com atendimento, almoço e bloqueio; login para escolher), checkout (Pix com espera, cartão pela página do Asaas, sinal, recompensa desfeita se a cobrança falha), caixa (abrir, dinheiro esperado, sangria, fechar com diferença) e os cadastros de serviço e de profissional. Ajudante `src/test/tela.tsx`.
  - Bug achado e corrigido: no cadastro da clínica não dava para digitar hífen no link ("bella-pele" virava "bellapele").
- [x] **3.5** Testes de hooks e do `clinicSelection`
  - Feito: `src/hooks/hooks.test.tsx` (reserva com e sem pagamento online, push liga/desliga/sem login/permissão negada, instalação do PWA) e `clinicSelection` com a memória do aparelho (guarda, restaura, limpa, não busca de novo a mesma clínica).
- [x] **3.6** Meta de cobertura: sair de 1,21% para pelo menos 40% em `repositories/`, `features/` e `utils/`, depois ligar um limite mínimo no CI
  - Feito: 44,8% das linhas nessas pastas (antes 8,9%). Cliente Supabase falso em `src/test/supabaseMock.ts`; testes de relatórios, painel, profissionais, agendamentos, clínicas, assinatura, mensalidades, ficha de anamnese, LGPD e status. O `vitest.config.ts` tem o piso de 40% de linhas nessas pastas e o CI falha abaixo disso.

## Fase 4: Pronto para vender

- [ ] **4.1 (V2, AV)** Trocar o WhatsApp `5511999999999` (`LandingNovaPage.tsx:22`) pelo número real, de preferência numa variável de ambiente
- [x] **4.2 (AV)** Termos de uso **do SaaS**, o contrato entre o Vellora e a clínica. É diferente do `TermosUsoPage` atual, que é da cliente final. Inclui plano, cobrança, cancelamento, SLA e responsabilidades. Aceite registrado no cadastro da clínica
  - Feito: página `/termos-clinica`. A clínica cancela sem multa e o acesso vale até o fim do período pago, sem reembolso proporcional. Tem 90 dias para exportar os dados. A meta de disponibilidade é 99,5%, sem crédito. O aceite é obrigatório no cadastro, e a `cadastrar-clinica` grava a versão em `consentimentos` (`termos_clinica_dpa`).
  - Pendente: nome, CNPJ, endereço e foro vêm de `VITE_EMPRESA_*`, que ainda estão vazias. Sem elas, o texto fica só com o nome "Vellora". Os textos ainda precisam de revisão jurídica.
- [x] **4.3 (V2, LGPD)**
  - DPA (o Vellora como operador e a clínica como controladora)
  - Encarregado (DPO) publicado
  - **Log de acesso ao prontuário**, em tabela `auditoria_acesso`, gravado por trigger ou RPC
  - Política de retenção e exclusão de dados
  - Feito:
    - DPA em `/dpa`.
    - Encarregado na Política de Privacidade e no DPA, vindo de `VITE_DPO_NOME` e `VITE_DPO_EMAIL`.
    - Prazos de guarda na Política de Privacidade.
    - `auditoria_acesso`: trigger nas mudanças e RPC na leitura, com a aba "Acessos" na ficha da cliente (PR #45).
    - `limpar_dados_vencidos` no cron diário.
- [x] **4.4** Atualizar `FEATURES.md`, que ainda descreve o estado de junho
  - Feito: reescrito com o estado de 05/12, organizado por perfil, cobrança, segurança e LGPD, engenharia, o que falta e checklist de produção. Saíram afirmações erradas: pagamento simulado e uma `emitir-nfse` que não existe.
- [ ] **4.5** Criar no Vercel (Production e Preview) as variáveis dos documentos legais e fazer um novo deploy. Sem elas, os textos mostram só "Vellora" e mandam falar com o encarregado pelo canal de suporte:
  - `VITE_DPO_NOME` e `VITE_DPO_EMAIL`: o encarregado (você). Dá para criar já, com o e-mail atual, e trocar pelo e-mail do domínio quando ele existir
  - `VITE_EMPRESA_RAZAO_SOCIAL`, `VITE_EMPRESA_CNPJ` e `VITE_EMPRESA_ENDERECO`: quando a empresa for aberta
  - `VITE_EMPRESA_FORO`, no formato `Cidade/UF`
  - Depois de criar, abrir `/termos-clinica`, `/dpa` e `/privacidade` e conferir os dados
  - Levar os textos para revisão jurídica antes da primeira clínica pagante

## Fase 5: Integrações

- [x] **5.1 (AV) E-mail transacional** com um provedor (Resend recomendado) e o domínio próprio, com SPF, DKIM e DMARC:
  - SMTP do Auth (pré-requisito do 1.2)
  - Edge Function `send-email` com modelos: boas-vindas, confirmação de agendamento, recibo, fatura da assinatura, aviso de inadimplência e trial acabando
  - Feito em 08/12 (a função e os modelos):
    - `_shared/email/modelos.ts`: os 6 modelos, com validação dos dados, escape no HTML, link só https e data no fuso de São Paulo.
    - `_shared/email/enviar.ts`: envio pela API do Resend, com `Idempotency-Key` (`chave`) e sem enviar para `@importado.invalid`. As outras funções importam direto.
    - `send-email`: só chamada interna (service_role ou `CRON_SECRET`). Configuração em `supabase/functions/send-email/README.md`.
  - Disparos ligados (08/12):
    - Boas-vindas no `cadastrar-clinica`.
    - Fatura (nova, fora do cartão) e inadimplência no `asaas-platform-webhook`.
    - Recibo no `asaas-webhook`, na primeira confirmação.
    - Boas-vindas ao Lembrê para a cliente que cria a conta sozinha (conhecer clínicas, primeiro agendamento): trigger `trg_email_boas_vindas_conta` em `auth.users`, só para contas do servidor de Auth, com o e-mail confirmado.
    - Boas-vindas da clínica à cliente: trigger `trg_email_boas_vindas_cliente` em `clinica_clientes` (origem `cadastro_clinica` ou `convite`). Cadastrada pela equipe, o botão leva a criar a senha. A importação por planilha não manda (`importar_clientes` liga `lembre.importando_clientes`).
    - Confirmação de agendamento: trigger `trg_email_agendamento_confirmado`. Trial acabando: cron `email_trial_acabando`, 3 e 1 dia antes. Os dois estão na migration `20261208000000_email_transacional.sql`.
  - O `RESEND_API_KEY` está nos secrets de produção (08/12).
  - Modelos separados por quem recebe (`modelos/clientes.ts` e `modelos/clinicas.ts`), com o logo escrito no topo. Os e-mails do login (confirmação, redefinir senha e troca de e-mail) estão em `supabase/templates/`, gerados de `_shared/email/auth.ts`.
  - Turnstile com `lembre.app.br` e as Redirect URLs do Auth: feitos pelo usuário em 08/12.
  - Concluído em 08/12:
    - DNS no registro.br: site (A e `www`) e Resend (DKIM, `send`, `rsend`, `_dmarc`). Domínio verificado no Resend; HTTPS na Vercel, com `www` redirecionando (308) para `lembre.app.br`.
    - Deploy em produção (PRs #96 e #97). Boas-vindas ao Lembrê testada com um cadastro real.
    - SMTP e modelos do login: ver 1.4. A confirmação de e-mail obrigatória continua desligada por decisão do usuário.
- [x] **5.2 (AV) NFS-e:** criar a `emitir-nfse` com um provedor. Recomendo o Asaas, que já está integrado e emite NFS-e; a alternativa é Focus NFe ou NFE.io
  - Configurar por clínica: inscrição municipal, regime e código de serviço
  - Emitir depois do pagamento e guardar o PDF e o XML
  - A tela `AdminNfsePage` já existe
  - Feito em 06/12 com o Asaas (a conta de pagamentos da clínica):
    - Migration `20261206000000_nfse_asaas.sql`: nota só com o atendimento pago, com o valor pago e o cliente do atendimento; uma nota viva por atendimento; id do Asaas único; retenção de ISS e serviço municipal na config.
    - Edge Function `emitir-nfse` (emitir, consultar e cancelar; cancelar só o admin). Com pagamento online, a nota vai ligada à cobrança do Asaas. O cliente precisa de CPF.
    - O `asaas-webhook` trata os avisos `INVOICE_*` e grava o número, o PDF e o XML (links do Asaas).
    - Modal do atendimento com os estados reais: disponível depois do pagamento, tentar de novo, atualizar, PDF e XML.
    - Para ligar: aplicar a migration, publicar `emitir-nfse` e `asaas-webhook`, preencher os dados fiscais e o certificado no painel do Asaas e salvar de novo a chave em Pagamentos (o webhook passa a receber os avisos de nota). Sem salvar de novo, o botão Atualizar busca o resultado.
- [ ] **5.3 (AV) WhatsApp oficial:**
  - Terminar o provedor da Meta (Cloud API) com templates aprovados de lembrete, confirmação e cancelamento
  - Migrar `send-whatsapp-reminders` da Evolution API e deixar a Evolution só como opção
- [x] **5.4 (AV) Importação de dados:** importar clientes por CSV ou planilha, com prévia, validação de CPF e telefone, aviso de duplicados e relatório de erros. Depois, serviços e histórico
  - Feito em 06/12 (clientes, por CSV):
    - Tela `/admin/clientes/importar` (só o admin): modelo para baixar, colunas achadas pelo nome e trocáveis, prévia com os problemas, envio em lotes de 50 e relatório em CSV. Aceita o CSV do Excel em português (`;` e Windows-1252).
    - Migration `20261206000100_importar_clientes.sql`: `importar_clientes` confere tudo de novo, não duplica (e-mail, telefone ou CPF) e manda o pedido de vínculo para quem já tem conta por outra clínica.
    - Sem e-mail (decisão de 06/12): a cliente entra com um e-mail interno `@importado.invalid`, que não aparece na tela. A equipe põe o real na ficha ("Adicionar e-mail", `definir_email_cliente`). Para ela entrar no app falta o e-mail de "Esqueci a senha" (depende do 1.4).
    - Quando existir o envio de e-mails (5.1), ele precisa pular os endereços `@importado.invalid`.
  - Falta: arquivo .xlsx direto (hoje é salvar como CSV), serviços e histórico de atendimentos.

## Fase 6: Terminar o redesenho e travar o padrão

### 6A. Guardas primeiro

As guardas ficam em `src/theme/`. Elas falham e listam as telas fora do padrão, e essa lista vira o checklist do 6B.

- [x] **6.1** Guardas novas:
  - Raio avulso (`rounded-[Npx]`, `rounded-md`, `rounded-lg`)
  - `bg-white` em cartão
  - `shadow-sm`
  - `transition-all` e `hover:-translate-y` em cartões
  - `<table>` em página
  - `div` ou `span` com `onClick` sem `role`
  - `e.message` cru em JSX
  - Feito em 06/12: `bg-white`, `<table>`, `transition-all`, `rounded-[Npx]` e `onClick` sem `role` já tinham guarda (`cartoes.test.ts`, `botoes.test.ts`). Entraram em `cartoes.test.ts`: `rounded-md`/`rounded-lg` (`RAIO_PEQUENO_PENDENTE`, 30 arquivos), `shadow-sm` (`SOMBRA_PEQUENA`: interruptor, balão do WhatsApp e um selo pendente), `hover:-translate-y` (`CARTAO_SOBE_PENDENTE`) e erro cru em JSX ou `toast.error` (só o `ErrorBoundary`, em desenvolvimento). As listas `*_PENDENTE` são o checklist do 6B e só encolhem
- [x] **6.2** Regra de lint `react/button-has-type` (305 ocorrências) e correção automática
  - Já coberto: `botoes.test.ts` exige `type` em todo `<button>` (lendo o JSX com o TypeScript) e passa. Não entrou o plugin de lint, que faria o mesmo
- [x] **6.3** Conferir se o `DESIGN.md` já diz "cartão `bg-bg-card` (branco) em todas as áreas"
  - Já diz (seção Cartões e raios): cartão branco em todo o app e `bg-white` fora de cartão

### Checklist do 6B gerado pelas guardas

Prints de cada tela para aprovação antes do PR (pedido de 06/12).

- Raio pequeno (`rounded-md`/`rounded-lg`): `RAIO_PEQUENO_PENDENTE` em `src/theme/cartoes.test.ts`. Os maiores: `Loading` (19), `AgendaViews` e `PaymentDialog` (5), `AdminDetalhesClientePage` e `AdminProdutosPage` (4), e as classes `@apply rounded-lg` do `index.css` (2)
- Raio avulso (`rounded-[Npx]`): `RAIO_AVULSO_PENDENTE` (`ServicosPage`, `AgendaPage`, `ServicoDetalhesPage`, `LandingNovaPage`, `LanguageSwitcher`)
- `ServicosPage`: cartão que sobe no hover e selo com `shadow-sm`
- Landing: `vh` e `text-[15px]` (item 6.19)

### 6B. Telas (lista da V2, seção "Telas que faltou alterar")

Cliente:

- [x] **6.4** Meus agendamentos e Detalhes do agendamento no molde novo
  - Feito em 06/12 (prints aprovados): Meus agendamentos com `Tabs`, dia em sobretítulo + data em Playfair, atendimentos do dia em lista de cartão único (horário `.num` à esquerda, sessão de pacote no título), selos nas cores de status do admin, promoção com raio da escala e setas no canto, avaliação no `Modal`. Detalhes já estava no molde; os rótulos do cartão (Data e horário, Profissional, Local, Telefone, Total, Pagamento) passaram para `.eyebrow-sm`
- [x] **6.5** Um único componente de reagendar com `DayStrip` e horários em Manhã/Tarde/Noite. Substitui `_RescheduleSheet` e `AdminRescheduleSheet`, que passam a se chamar `*Modal` (S13)
  - Feito em 06/12 (prints aprovados): o `ReagendarModal` já era o componente único; `_RescheduleSheet` virou `components/agenda/RescheduleModal` e `AdminRescheduleSheet` virou `components/agenda/AdminRescheduleModal`. Dia sugerido sem vaga (domingo fechado) pula para o próximo com vaga; Manhã/Tarde/Noite em `.eyebrow-sm`. De quebra: a regra global de `:focus-visible` não força mais `border-radius: 4px`, que achatava os cantos de todo modal ao abrir
- [x] **6.6** Opções de pagamento, Checkout, Cancelar e Avaliar, com sobretítulo e o botão final na `StickyActionBar`
  - Feito em 06/12 (prints aprovados, PR #55): rótulos de dado em `.eyebrow-sm`, nome do serviço em Playfair verde, sugestões da avaliação em minúsculas (avaliação antiga continua marcada ao editar). De quebra (PR #56): a barra de baixo do celular virou uma pílula de vidro solta do rodapé, aba ativa verde com ícone branco e faixa de vidro leve atrás (DESIGN.md › Navegação)
- [x] **6.7** Fluxo de pacote (Detalhes, Escolher sessão, Confirmação) com `FlowSteps` e `StickyActionBar`
  - Feito em 06/12 (prints aprovados): as três telas já tinham `FlowSteps` e `StickyActionBar`. Rótulos em `.eyebrow-sm`; nomes dentro dos cartões (serviços, profissionais, "Sessão N") em Playfair verde; selo de status abaixo da data, nas cores de Meus agendamentos; profissional do pacote não se repete em cada sessão. Corrigida a data da promoção, que voltava um dia (data pura lida como UTC) em Detalhes do pacote, Detalhes do serviço e na lista de serviços
- [x] **6.8** Perfil: Meus pacotes, Meus produtos, Histórico de avaliações, Minhas fichas, Ajuda e suporte
  - Feito em 06/12 (prints e vídeos aprovados): rótulos em `.eyebrow-sm`, nomes de produto e serviço em Playfair verde, selos de pacote nas cores de Meus agendamentos (em uso verde, concluído azul), "Cartão de crédito/débito" em caixa normal. Ajuda e suporte: perguntas frequentes gerais por assunto (app, agendamentos, pagamentos, pacotes), sem horário nem endereço de uma clínica, e o "Tour guiado" da cliente (`GuiaCliente`, abre em `/clinicas?guia=1`), que reaproveita o desenho do guia do painel (`components/common/Guia`). Ícone oficial do WhatsApp. Minhas fichas segue com a 6.9
- [x] **6.9** Ficha, foto e termo da cliente; Lista de clínicas
  - Feito em 06/12 (prints aprovados): o cartão do topo (`LinhaResumo`) tem os rótulos em `.eyebrow-sm` e o que é nome (serviço, profissional, região) em Playfair verde; datas seguem em tinta. O mesmo cartão está no detalhe de atividade do admin. "Assinatura" do termo em `.eyebrow-sm`. Meus termos e Minhas fotos com a largura e o carregamento de Minhas fichas. Minhas fichas, o formulário da ficha (o mesmo do painel) e a lista de clínicas já estavam no molde

Admin:

- [x] **6.10** Relatório detalhado no molde do relatório da profissional, sem tabelas e com cartão `Destaque`. Fica unificado com o da profissional (S9)
  - Feito em 06/12 (prints aprovados): o admin já usava as peças da profissional (`features/relatorios/RelatorioUI`), com o cartão escuro em cada visão e sem tabelas (guarda em `admin-celular.test.ts`). Nomes dentro dos cartões (serviço, profissional, forma de pagamento, origem, produto, taxas) em Playfair verde nos dois relatórios; "Tentar de novo" do admin com o `Button`
- [x] **6.11** Detalhe do faturamento com o cartão escuro
  - Feito em 06/12 (prints aprovados): a tela de detalhe dos números do Painel (`AdminDashboardDetalhePage`) já abria com o `Destaque`. Nome de cada linha (cliente, produto) em Playfair verde; selos nas cores de Meus agendamentos (confirmado verde, concluído azul; estavam trocados). Em aberto: o "Valor somado" de Atendimentos inclui cancelados e faltas
- [x] **6.12** Atividades e detalhe da atividade; Lista de serviços; Pacotes e Promoções; Dados da clínica; Lembretes
  - Feito em 06/12 (prints aprovados): cantos, `bg-white` e sobretítulos já estavam resolvidos. Título da atividade (`ActivityRow`, também no Painel, e a central de avisos) e, no detalhe, quem fez, o tipo e o campo alterado em Playfair verde; "Como era"/"Como ficou" e o rótulo do `ItemDado` (Serviços, Pacotes, Clientes, Profissionais, Produtos, Lista de espera) em `.eyebrow-sm`. Promoções e dados da clínica são formulários e já estavam no molde. Corrigido `isPromoVigente`: a promoção acabava um dia antes (data pura lida como UTC). Lembretes ficam com o WhatsApp (adiado). Notado: a aba "Categorias" de Serviços aparece cortada no celular (rola)
- [x] **6.13** As 4 telas de horário num desenho só
  - Feito em 06/12 (prints aprovados, PR #65): as telas já usavam `HorariosUI`. Dia sem registro agora aparece como a agenda usa: expediente segue o horário da clínica, almoço fica sem pausa (`semanaExpediente`, `semanaAlmoco`, `diasAbertos` em `horarioUtils`)
- [x] **6.14** Pagamentos, NFS-e (sem tabela), Taxas e Fidelidade
  - Feito em 06/12 (prints aprovados): as telas já estavam sem tabela e no molde. Campo de valor (`LinhaValor`) mais largo, porque cortava "1,99" no celular (Taxas e Fidelidade); nota cancelada em vermelho e valor em `.num`; data do webhook sem segundos; nome da recompensa em Playfair verde com "Recompensa N" em `.eyebrow-sm` e selo "Oculta" padrão
- [x] **6.15** Modelos de ficha e de termo (4 telas), Anamnese, Assinar termo, Vincular serviços e Vincular pacotes
  - Feito em 06/12 (prints aprovados): listas de modelos, editor de termo, Assinar termo e Vincular já estavam no molde. Ficha de anamnese: rótulos de "Dados do cliente" em `.eyebrow-sm`, nome do cliente em Playfair verde, celular da ficha nova já formatado, "Cliente preenche"/"Profissional preenche" em `.eyebrow-sm` (vale também para Minhas fichas da cliente). Editor de modelo de ficha: "Seção N" em `.eyebrow-sm`
- [x] **6.16** Uma confirmação de saída só, com `ConfirmDialog variant="danger"`, para os três perfis
  - Feito em 06/12 (prints aprovados): `useSairDaConta` já era a confirmação única (menus, perfil da cliente e da profissional, links antigos de `confirmacao-logout`, super admin). Faltava o "Sair" de Escolher clínica, que saía direto; agora usa o mesmo diálogo. Sem diálogo, de propósito: depois de excluir a conta e de trocar a senha

Super admin:

- [x] **6.17** Clínicas, Clientes, Painel (sem tabela e sem `bg-white`) e formulário de clínica
  - Feito em 06/12 (prints aprovados): já sem tabela e sem `bg-white`. Meses dos gráficos do Painel pelo nome (`mesCurto`); assinatura cancelada em vermelho (Painel e Clínicas); nome do cliente e dos membros da clínica em Playfair verde; plural certo em Clientes (sem "(s)"); telefone e WhatsApp do formulário de clínica com máscara

Acessibilidade e landing:

- [x] **6.18** Os 6 elementos clicáveis sem `role` nem teclado (`AdminAssinaturaPage`, `AdminProfissionaisPage`, `CadastroClinicaPage`, `SuperCuponsPage`, `PendingAppointmentsCard`, `UserNotificationsModal`)
  - Conferido em 06/12: a guarda de `botoes.test.ts` passa, nenhum `div`/`span` com `onClick` sem `role`
- [x] **6.19** Landing: `vh` vira `dvh` (10 ocorrências) e `text-[Npx]` vira a escala (9 ocorrências)
  - Feito em 06/12 (prints aprovados): alturas de seção em `dvh`, deslocamentos do topo em `svh` (não pulam quando a barra do navegador some); `text-[15px]`→`text-base`, `text-[13px]`→`text-sm`, `text-[10px]/[11px]`→`text-xs`, e os dois `text-[…rem]` da demonstração para `text-xl`/`text-2xl`. Guarda nova `theme/landing.test.ts`

### 6C. Verificação visual

- [x] **6.20** Passe com Playwright em 390 px e em 1.280 px, tela por tela, nos quatro perfis. Procurar erros no console, quebra de texto, sobreposição e tela vazando. Guardar as capturas como referência
  - Feito em 07/12 (prints aprovados): 156 telas × 2 larguras, capturas em `auditoria/capturas-6.20/` (fora do git). Corrigido: Assinatura vazando a 390, painel caindo com descrição nula, cores de status num mapa único (`utils/statusAgendamento`), situação do pacote, máscaras de CNPJ e telefone, plurais com "(s)", ~110 textos em Title Case, `capitalize` do CSS, larguras do cliente. Decisões aplicadas: "Inativo" cinza, cancelado vermelho, senha mínima 8, cabeçalho único nas páginas legais e Status, imagem lateral no cadastro da clínica, aba "Faturas" no Super, "Pix", telefone de exemplo único, dias "Seg"/"Ter", Perfil e Agenda do cliente em 704px. Guarda nova: `theme/textos.test.ts`
  - Pendente fora do código: subir o mínimo de senha para 8 no painel do Supabase (Auth > Providers > Email)

## Fase 7: Manutenção e refatoração (contínuo, por ordem de retorno)

- [x] **7.1 (S2, S3)** ~~Gerar os tipos com `supabase gen types` e usar `createClient<Database>`. Os models passam a derivar de `Tables<'x'>`. Depois, `no-explicit-any` como erro (357 hoje)~~ *(feito: `src/types/database.ts` com `npm run types:gen`; os conversores dos repositórios recebem `Tables<'x'>` ou o tipo do próprio select (`QueryData`); `no-explicit-any` é erro em `src/`, fora testes. As Edge Functions (34 `any`) entram na 7.2)*
- [x] **7.2 (S10)** ~~Criar `supabase/functions/_shared/http.ts` com `cors`, `json()` e `withAuth()`. Junto, tirar os `any` das funções e ligar o `no-explicit-any` nelas~~ *(feito: `_shared/http.ts` (cors, json, fail, preflight, lerCorpo), `_shared/auth.ts` (withAuth, ehAdminAtivo) e `_shared/tipos.ts`; sem `any` nas funções e `no-explicit-any` como erro nelas; `deno check` de todas no CI)*. O CORS restrito ao domínio do app (V2) fica para quando houver domínio: a troca é só `ORIGEM_PERMITIDA` em `http.ts`
- [x] **7.3 (S8)** ~~Trocar os 44 formatadores locais por `utils/format.ts`~~ *(feito: `horaMin`, `diaMes`, `dataLonga`, `dataLongaSemana` e `dataHoraNumerica` novos, e `dateBR` com idioma; 34 arquivos passam a usá-los e saem `horarioUtils.dataBR` e as cópias de "HH:mm" e "dd/MM". A saída das telas é a mesma; o recibo deixa de voltar um dia quando a data vem sem hora. Ficam locais só os de uso único e com regra própria: distância, rótulo de gráfico, link do Google Agenda, "dd/MM/yy" das atividades e a data da assinatura)*
- [x] **7.4 (S1, S6)** Um `AgendaScreen` com `escopo` e o hook `useAgenda`. As páginas do admin e da profissional viram cascas. Quebrar os componentes gigantes (`AdminAgendamentosPage`, `ServicosPage`, `AdminDetalhesClientePage`) em subcomponentes e `useReducer`
  - [x] Agenda *(feito: `features/agenda/AgendaScreen` com `escopo` 'admin' | 'profissional'; `useAgenda` (dia, vista, filtro e consultas) e `useAcoesAgenda` (status, pagamento, não pago, NFS-e; diálogos num `useReducer`); controles, conteúdo e diálogos em arquivos próprios; o aviso da cliente virou `avisoDeStatus`, puro e testado. As duas páginas são cascas. Prints antes/depois idênticos nas 22 capturas)*
  - [x] `ServicosPage` *(feito: de 1321 para 181 linhas. `features/servicos/useServicosPage` (consulta, busca com espera e filtro) e `estadoServicos` (dados, filtro, ordem e o estado da tela num `useReducer`, puros e testados); cada aba em arquivo próprio (`ProcedimentosTab`, `DetalhesTab`, `ProfissionaisTab`, `PacotesTab`, `AvaliacoesTab`), mais cartões, busca e filtro avançado. Prints antes/depois idênticos nas 20 capturas)*
  - [x] `AdminDetalhesClientePage` *(feito: de 905 para 229 linhas. `features/clientes/fichaCliente` (aba inicial, rótulos, progresso do pacote e o estado da tela num `useReducer`: aba, dados e diálogos; puros e testados) e `useFichaCliente` (carregamento, sessões do pacote, recebimento e copiar); informações, listas, diálogos e fidelidade em arquivos próprios. Sai o `ApptInfo`, que não era usado. Prints antes/depois idênticos nas 54 capturas, admin e profissional)*
- [x] **7.5 (S11)** Função `unwrap()` + `AppError` nos repositórios. Lint que proíbe importar `lib/supabase` em `pages/` (13 arquivos hoje). Eliminar os 21 `catch {}` vazios
  - [x] `unwrap()` + `AppError` e os `catch {}` vazios *(feito: `lib/appError` (`AppError` com stack, código, status, detalhes e o erro original em `cause`; `unwrap()`); 240 `if (error) throw error` trocados em repositórios, stores, lib e features; `humanizeError` classifica igual. Os `catch {}` vazios eram 48, não 21 (a contagem não via o comentário na linha de baixo): storage passa por `lib/armazenamento` (`lerLocal`, `gravarSessao`...), falhas que não podem travar o fluxo vão para o `captureError`, a cópia da ficha e a marcação da cliente na agenda avisam na tela. Ficam 5 de propósito, listados na guarda com o motivo)*
  - [x] Tirar o `supabase` das páginas e componentes (7 páginas e 2 componentes) e a regra de lint *(feito: as consultas foram para `configuracoesRepo`, `horariosClinicaRepo`, `appointmentsRepo`, `packagesRepo` e `useAuth().senhaConfere`; `no-restricted-imports` em `pages/` e `components/`; a guarda do `if (error) throw error` vale para o `src` todo, e o endereço da clínica deixou de falhar em silêncio)*
- [x] **7.6 (S7)** Corrigir os 48 `eslint-disable` de `exhaustive-deps` e proibir o disable *(feito em 3 lotes: eram 47 disables e mais 15 avisos sem disable. `hooks/useEvento` (o `useEffectEvent` do React 19 para o React 18) deixa o efeito listar só o que deve fazê-lo rodar, e os efeitos disparam nos mesmos momentos de antes; o `t` do `useT` ficou estável. `react-hooks/exhaustive-deps` virou erro no `src`, e um teste barra o disable)*
- [x] **7.7 (S4)** Mensagens das funções plpgsql numa tabela ou função auxiliar. Funções grandes quebradas em partes, para que cada migration mude só o trecho necessário *(feito: tabela `mensagens_sistema` + `public.msg(codigo, args...)`; trocar um texto é um UPDATE. Convertidas as funções reescritas 3 vezes ou mais que lançam texto (`fidelidade_resgatar`, `fn_guard_agendamento`, `fn_guard_perfil`, `register_clinic_owner`, `register_user_as_admin`), com os mesmos textos. Trechos repetidos viraram funções: `fn_criar_usuario_auth` e `fn_exigir_email_livre` (os dois cadastros), `fn_agendamento_sem_pagamento` e `fn_agendamento_mantem_pagamento` (os 16 campos de pagamento da guarda, em 3 lugares) e `fn_desconto_recompensa`. As outras 50 funções com texto passam para o `msg()` quando forem mexidas: uma guarda barra texto literal em `RAISE EXCEPTION` nas migrations novas)*
- [x] ~~**7.8 (S5, V2)** Migrations como fonte única: arquivar `database/estrutura_completa.sql` e `fix_super_admin.sql`, mantendo só o `BACKUP_RESTORE.md`~~ *(desconsiderado: cada migration nova continua indo também para o `estrutura_completa.sql`, e o teste de guarda segue cobrando)*
  - 06/12: a pasta `database/` mudou para `supabase/database/` (mesmos arquivos) e saíram `BANCO_DE_DADOS.md` e `MANUAL_ADMIN.md`. O arquivamento continua pendente
- [x] **7.9 (S13)** Levar os arquivos `_*.tsx` de `pages/` para `components/` *(feito: eram 4. `components/admin/ProfissionalForm` e `ProcedimentoForm`, `components/common/PeriodFilter` (usado por admin e profissional) e `components/super/ClinicMembersSection`; um teste barra `_*` em `pages/`)*
- [x] **7.10 (S14)** Um idioma só para identificadores, registrado no README *(feito: português, no mesmo idioma do banco; termos do React e das bibliotecas ficam como estão, e o código antigo passa quando for mexido. Trocados os exemplos da auditoria: as 14 funções de `utils/format.ts` (`currency`→`moeda`, `dateBR`→`dataBR`, `phoneMask`→`mascaraTelefone`…), os 29 campos dos relatórios em `repositories/reports.ts` (`totalRevenue`→`receitaTotal`, `noShowRate`→`taxaAusencia`…) e `STATUS_OPTIONS`→`STATUS_OPCOES`. Seção “Idioma dos identificadores” no README; `theme/idioma-identificadores.test.ts` barra os nomes antigos. As chaves de i18n ficam para a 7.11)*
- [x] **7.11 (S15)** Chaves i18n com namespaces de nome inteiro. A paridade é coberta pelo teste do 0.2 *(feito: as 89 áreas abreviadas viraram nomes inteiros em português (`cli.`→`appCliente.`, `lp.`→`landing.`, `lp2.`→`landingNova.`, `cfm.`→`confirmacao.`, `nav.`→`navegacao.`, `common.`→`comum.`…), nos dois dicionários e no código, incluindo as chaves montadas com `${}`; `clogout.confirm` foi para `sair.botaoPerfil`. `src/i18n/namespaces.test.ts` guarda a lista das 103 áreas. As notificações já gravadas no banco com `notif.` continuam achando o texto: `chaveNotificacao()` em `features/notificacoes/display.ts` traduz para `notificacoes.`)*

## Fase 8: Operação e infra

- [x] **8.1 (V2)** CI com deploy: `supabase db push` e `supabase functions deploy` na `main`, com aprovação manual *(feito: `.github/workflows/deploy.yml`. Depois de cada CI verde na `main`, uma prévia lista as migrations pendentes (`--dry-run`). O deploy só roda à mão (Run workflow na `main`, digitando `PRODUCAO`), confere o CI verde do commit e sobe migrations e funções. O GitHub gratuito não tem revisor obrigatório em repositório privado, por isso a aprovação é o disparo manual. Faltam os secrets `SUPABASE_ACCESS_TOKEN` e `SUPABASE_DB_PASSWORD`; `security/deploy-supabase.test.ts` guarda as travas)*
- [ ] **8.2 (V2, AV)** Staging: um segundo projeto Supabase e um preview da Vercel apontando para ele
  - 07/12: adiado. A organização no Supabase já tem 2 projetos ativos (limite do plano gratuito), e um projeto a mais no Pro custa cerca de US$ 10/mês
- [x] **8.3 (V2)** Confirmar o PITR ativo no Supabase e testar uma restauração (`BACKUP_RESTORE.md`) *(feito em parte: **o PITR está desligado** e o Supabase não lista nenhum backup (plano gratuito); ligar exige o Pro e o add-on pago, e fica para decisão. O teste de restauração ficou automático: `.github/workflows/restauracao.yml` roda toda segunda, faz o dump da produção, restaura num Supabase descartável com Postgres 17 e confere as linhas tabela por tabela. Primeira execução: 93 tabelas e 721 linhas conferidas. `security/teste-restauracao.test.ts` garante que ele só lê a produção e não guarda o dump)*
- [x] **8.4 (V2, AV)** Sentry ligado em produção, com o DSN conferido e alertas configurados. Monitor de uptime na função `health`
  - 07/12: monitor feito. A `health` ficou pública (`verify_jwt = false`) e parou de devolver a mensagem de erro do banco; `.github/workflows/monitor.yml` confere o site e a `health` a cada 15 min. Falta o Sentry: não há `VITE_SENTRY_DSN` na Vercel, então depende do DSN de um projeto criado em sentry.io (passos no README, Observabilidade)

## Para fazer depois (registrado em 08/12)

- [x] **8.4b Sentry em produção:** criar o projeto React em sentry.io, cadastrar `VITE_SENTRY_DSN` na Vercel (produção), fazer o deploy e conferir que um erro de teste chega com `environment=production` e o `release` do commit. Configurar os alertas (issue novo; mais de N eventos em 1 h). Passos no README, Observabilidade
  - Feito em 08/12:
    - Projeto `lembre` (React) na organização `lembre` do Sentry. `VITE_SENTRY_DSN` na Vercel em Production e Preview (tipo config: o DSN é público).
    - PR #100: o `release` vinha vazio (ninguém definia `VITE_APP_VERSION`) e os previews chegariam como produção. Agora `env.ts` usa `VITE_VERCEL_GIT_COMMIT_SHA` (7 caracteres) e `VITE_VERCEL_ENV`. O build de produção leva o DSN, o commit e `production`.
    - Alertas por e-mail para o time `#lembre`: "Erro novo ou que voltou" e "Erro repetido (mais de 20 em 1 h)", no máximo um aviso por hora por erro.
  - Conferido em 09/12: um erro disparado em `lembre.app.br` chegou como LEMBRE-1 com `environment=production` e `release=d112425`, e o e-mail do alerta chegou. Os dois alertas ficaram só em `production` e a issue de teste foi resolvida
- [x] **8.4c Monitor externo:** UptimeRobot ou Better Stack (grátis, a cada 5 min) no site e na `health`, com alerta por e-mail ou WhatsApp. O `monitor.yml` do GitHub fica como rede de segurança
  - Feito em 09/12 no UptimeRobot (plano grátis, a cada 5 min, alerta por e-mail): `https://lembre.app.br` e a função `health` de produção. A `health` responde 503 quando o banco cai, então o monitor HTTP basta
- [ ] **Marca nos vídeos da landing:** regravar os vídeos (`public/landing/v2/videos/*.mp4`) e as capas (`agendar`, `instalar_android`, `instalar_ios`), que ainda mostram VELLORA e `vellora.app`
- [x] **Domínio:** ligar o domínio registrado no registro.br na Vercel e no Supabase (URLs de redirecionamento do Auth), trocar `SITE_URL` do monitor e as URLs dos e-mails
  - Feito em 08/12: `lembre.app.br` na Vercel (HTTPS, `www` com 308), Resend verificado, `SITE_URL` do monitor e links dos e-mails no domínio novo. O e-mail de "esqueci a senha" chegou com o link certo
- [ ] **Marca fora do repositório:** conferir os modelos de e-mail do Supabase Auth, o nome da conta e do webhook no Asaas e o nome do projeto na Vercel (`lembre`), que não ficam no código
  - Feito: modelos de e-mail do Supabase Auth com a marca Lembrê (08/12)
  - Feito em 08/12: projeto da Vercel renomeado de `bellora` para `lembre` (o domínio e as Redirect URLs do Auth não mudam) e webhook da plataforma no Asaas de produção com o nome "Lembrê Plataforma"
  - Webhook da plataforma em produção (08/12): URL `asaas-platform-webhook` do projeto `hbvhrnapsfgvbiiiecgd`, envio sequencial, eventos `PAYMENT_CREATED`, `CONFIRMED`, `RECEIVED`, `OVERDUE` e `REFUNDED`. Testado com uma cobrança de R$ 5 (excluída depois): o primeiro envio deu 404 porque `ASAAS_PLATFORM_AMBIENTE` e `ASAAS_PLATFORM_API_KEY` apontavam para o sandbox; com os dois corrigidos, 200
  - Falta: o nome da conta Asaas. Ela é de pessoa física, então a fatura que a clínica recebe mostra o nome e o CPF do titular. Só muda com a conta de pessoa jurídica (CNPJ, o mesmo do 4.5). Até lá dá para pôr o logo e a cor da marca em Minha conta → Personalização
- [ ] **Paleta da marca:** o verde do logo novo é mais escuro e mais saturado que o `#2F5E46` do app (`theme_color` do manifest e tokens do Tailwind). Decidir se a paleta acompanha o logo

## Fase 9: Ideias de produto (depois do piloto)

A avaliação não verificou se estas já existem. Conferir no código antes de começar cada uma.

> Conferido em 12/12: nenhuma existe ainda. Todas foram para o [plano de melhorias](PLANO_DE_MELHORIAS.md), com o desenho detalhado: 9.1 → 12.2, 9.2 → 12.3, 9.3 → 11.4, 9.4 → 12.5, 9.5 → 13.4, 9.6 → 14.2, 9.7 → 14.1.

- [ ] **9.1** Clientes sumidos (mais de 60 dias sem voltar), com um botão de mensagem de retorno
- [ ] **9.2** Aniversariantes do mês, com sugestão de cupom
- [ ] **9.3** Baixa automática de insumos por procedimento, com alerta de estoque baixo
- [ ] **9.4** Link de avaliação no Google depois do atendimento
- [ ] **9.5** Sincronização com o Google Agenda da profissional
- [ ] **9.6** Pacote parcelado ou recorrente, com cobrança automática todo mês
- [ ] **9.7** Avaliações disponivel para todos os clientes visualizarem, tanto avaliações quanto a nota da clinica (soma das avaliações)


---

## Decisões que dependem de você

> Atualizado em 12/12: as decisões 2 (Turnstile), 3 (Resend), 4 (Asaas) e 5 (regra de troca de plano) foram tomadas e aplicadas. As decisões 1, 6, 7 e 8 seguem abertas e estão na seção de decisões do [plano de melhorias](PLANO_DE_MELHORIAS.md) (o login com o Google virou o item 14.6).

1. **Número real do WhatsApp de vendas** (4.1)
2. **CAPTCHA:** Cloudflare Turnstile (recomendado: grátis e sem quebra-cabeça) ou hCaptcha (1.2)
3. **Provedor de e-mail:** Resend (recomendado), Postmark ou Amazon SES. Também é preciso ter acesso ao DNS do domínio (1.4, 5.1)
4. **Provedor de NFS-e:** Asaas (recomendado, já integrado), Focus NFe ou NFE.io (5.2)
5. **Regra de troca de plano:** upgrade com cobrança proporcional na hora e downgrade no fim do ciclo, como proposto em 1.5?
6. **Conta Meta Business** verificada para o WhatsApp oficial (5.3)
7. **Staging:** criar o segundo projeto Supabase (há custo) (8.2)
8. **Login com o google** 


## Ordem resumida

Fase 0 → Fase 1 (sem o 1.4, que fica para depois) → Fase 2 + Fase 3 → Fase 4 → restante da Fase 5 → Fase 6 → Fases 7 e 8 em paralelo → Fase 9.

Concluídas as Fases 1 a 5, a Avaliação estima a nota perto de 8, pronta para um piloto com 3 a 5 clínicas.

Em 12/12, a auditoria completa deu nota geral 7,8. O próximo passo é a fase 10 do [plano de melhorias](PLANO_DE_MELHORIAS.md) (correções da auditoria), seguida das funcionalidades das fases 11 a 15.
