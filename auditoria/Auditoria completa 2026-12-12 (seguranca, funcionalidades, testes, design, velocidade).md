# Auditoria completa do Lembrê (clinica-estetica-web) em 12/12/2026

Commit auditado: `597b8eb` (main, PR #113).

## Como foi feita

Nada foi lido só no código. Montei o ambiente completo e ataquei o sistema como um invasor faria:

- Subi um **Supabase local** (Postgres 17, Auth, REST e Storage) com as 56 migrations e o seed demo (3 clínicas, admins, profissionais e super admin).
- Rodei os **testes de banco do CI**: todos passaram.
- Escrevi **scripts de ataque** que chamam a API REST como cinco perfis: anônimo, cliente recém-cadastrada, admin de clínica, profissional e admin de outra clínica. Foram mais de 120 tentativas: ler tabelas, escalar privilégio, forjar pagamento, criar avaliação falsa, mexer em dados de outra clínica, abusar das funções `SECURITY DEFINER` e do Storage.
- Li as 13 Edge Functions: autenticação, CORS, webhooks, tokens e mensagens de erro.
- Rodei typecheck, lint, os 1.227 testes com cobertura e o build.
- Abri **74 telas** no Chromium (celular de 390 px) com os cinco perfis. Medi o tempo, os erros de console e a estrutura visual, e tirei capturas.
- Medi a primeira visita com o script do próprio projeto (`scripts/rede-lenta.mjs`): **4G lenta e CPU 4x mais lenta**.

As capturas e os scripts de ataque ficaram fora do repositório.

---

## Notas

| Área | Nota | Resumo |
|---|---|---|
| **Segurança** | **7,5** | A base é muito boa: RLS em 100% das tabelas, guards no banco e webhooks reconsultados. Não achei nada crítico (dinheiro, prontuário ou dado de outra clínica aberto ao público). Achei **1 falha alta e 5 médias**, quase todas **entre clínicas** ou de **abuso de regra de negócio**. |
| **Funcionalidades** | **8,5** | Muito completo para o segmento. Todas as 74 telas abriram sem erro de JavaScript. Há 2 bugs pequenos, e o FEATURES.md está desatualizado. |
| **Testes** | **7,5** | 1.227 testes de front, todos verdes, e 673 asserções SQL de segurança. Cobertura de linhas de só **34%**, sem teste ponta a ponta (E2E) e as Edge Functions de assinatura sem teste. |
| **Design** | **8,5** | O padrão vale em quase todas as telas: tipografia, cores, cabeçalho, cartões e estados vazios. Há inconsistências pequenas de largura, de hierarquia de título e de onde ficam os botões. |
| **Velocidade** | **6,5** | Com o app aberto, a navegação é rápida (0,6 a 0,8 s por tela). A **primeira visita no celular é lenta**: o primeiro conteúdo aparece em cerca de 3,2 s em todas as páginas e o maior elemento da landing em **6,0 s**. |
| **Engenharia (extra)** | **8,0** | Typecheck limpo, lint com 0 erros e 26 avisos, build de 2 s e CI com 3 jobs, deploy manual protegido e monitor de uptime. |
| **Geral** | **7,8** | Pronto para um piloto. Corrija antes a V1, a V2 e a V4. |

---

## 1. Segurança (7,5)

### O que resistiu aos ataques

Tudo isto foi testado de verdade e foi **bloqueado**:

- **Anônimo:** não lê perfis, clínicas (CNPJ), agendamentos, pagamentos, consentimentos, auditoria nem notificações. Também não chama `pagamento_segredos`, `super_admin_*`, `fidelidade_ajustar` nem `update_clinic_address`.
- **Escalada de privilégio:** a cliente não vira `super_admin` mudando o próprio perfil (o guard reverte `tipo`, `email`, comissão e observações). A profissional não vira admin e não se dá permissão de caixa. Ninguém se põe na equipe de uma clínica pela tabela.
- **Dinheiro:**
  - agendamento criado com `pago=true`, `valor_total=0` e `status=concluido` volta para pendente com o preço do serviço;
  - o `PATCH` posterior não muda nada;
  - o resgate de fidelidade de outra pessoa é recusado.
- **Falsificação:**
  - não dá para criar avaliação sem atendimento concluído;
  - nem notificação ou push para outra pessoa;
  - nem consentimento em nome de outra pessoa;
  - nem assinatura de clínica.
- **Entre clínicas (leitura):** o admin da clínica A não lê agendamentos, clientes, configurações nem pagamentos da clínica B. Também não reativa a própria clínica suspensa nem muda a própria assinatura.
- **Edge Functions:**
  - os webhooks do Asaas exigem token comparado em tempo constante e **reconsultam a cobrança no Asaas** (o corpo recebido não é confiável);
  - cada evento é processado uma vez;
  - o valor do pagamento é recalculado no servidor;
  - o 2FA é exigido também nas funções com service_role;
  - o CORS é restrito ao domínio;
  - `send-push`, `send-email` e os lembretes só aceitam chamada interna.
- **Front-end:**
  - nenhum `dangerouslySetInnerHTML`;
  - nenhum segredo no bundle (só a chave anon);
  - CSP rígida, HSTS e `frame-ancestors 'none'`;
  - o service worker só abre links do próprio app.

### Vulnerabilidades encontradas

Gravidade: **Alta**, **Média**, **Baixa** ou **Info**. As marcadas com ✔ foram **reproduzidas** no banco local.

#### V1. Alta ✔ Uma clínica altera o perfil global de uma profissional que também atende em outra clínica

A policy `Perfis: admin atualiza membros da clínica` deixa o admin de **qualquer** clínica da profissional mudar a linha **global** dela em `perfis`. Ataque reproduzido: o admin da Renova mudou a profissional Ana, que também atende na Bella.

- `ativo = false`: **a Ana perdeu o acesso na Bella também**, porque `is_clinic_member` passou a dar falso.
- `comissao_agendamentos_percentual` foi de 40 (valor da Bella) para 0. A comissão fica em `perfis` e vale para as duas clínicas, então **a outra clínica mexe no relatório de comissão da Bella**.
- O nome da Ana mudou em todas as clínicas.

O app oferece multi-clínica (`ClinicSwitcher`, membros pelo super admin), então o cenário é real.

**Correção:**
1. Levar `comissao_*`, `observacoes_internas` e o "ativo na clínica" para `profissional_clinicas`.
2. Na policy, deixar o admin mudar só quem é membro **apenas** da clínica dele, ou limitar as colunas (nome, cargo, telefone).
3. Nunca deixar uma clínica mudar o `perfis.ativo` global.

#### V2. Média-alta ✔ Varredura de telefones e e-mails da base inteira com `buscar_clientes`

Qualquer membro de clínica recebe o **nome completo** de qualquer cliente da plataforma ao buscar um telefone ou e-mail exato, mesmo de cliente de outra clínica. Como **qualquer pessoa cria uma clínica de graça** (30 dias de teste), um invasor pode:

- percorrer faixas de celular (11 9xxxx-xxxx) e montar a lista "telefone → nome" de todas as clientes;
- testar uma lista de e-mails vazada.

Medido: **200 buscas aceitas em 0,8 s, sem limite**.

**Correção:**
- devolver só nome abreviado ("Mariana V.") para quem não é cliente da clínica, ou só "existe uma conta";
- limitar a quantidade de buscas por clínica por hora (como já existe no `solicitar_vinculo_cliente`);
- registrar as buscas.

#### V3. Média ✔ `perfis_dados_internos` mostra observações internas e comissão escritas por outra clínica

Quem tem permissão de caixa na Renova leu a observação interna gravada pela Bella sobre a Ana ("[Bella] em processo trabalhista") e a comissão dela. A causa é a mesma da V1 (campo global em `perfis`). A correção também é a mesma: os dados passam a ser por vínculo.

#### V4. Média ✔ Reserva em massa e spam de avisos sem limite

Uma conta falsa, criada em segundos e sem confirmar o e-mail, **reservou 27 horários** da mesma profissional em 3 dias. Os horários ficam ocupados e somem para clientes reais. A reserva também **gerou 28 notificações (e push) para o admin**. A mesma conta pôs **20 entradas na lista de espera** da clínica.

**Correção:**
- limitar os agendamentos pendentes por cliente e clínica (por exemplo, 3 futuros);
- limitar quantos uma conta cria por hora;
- exigir e-mail confirmado ou telefone para reservar;
- aceitar uma só entrada aberta na lista de espera por cliente e clínica.

#### V5. Média ✔ "Excluir minha conta" não apaga nome, telefone nem CPF (LGPD)

A tela promete "Apagar/anonimizar meus dados (LGPD)". `excluir_meus_dados` troca só o e-mail e desliga a conta. **Nome, telefone e CPF continuam em `perfis`**, e a clínica segue vendo a pessoa na lista de clientes. O telefone continua "em uso" e impede um novo cadastro com ele.

O prontuário pode ser guardado por obrigação legal. Contato e CPF fora do prontuário, não.

**Correção:**
- anonimizar nome (por exemplo, "Cliente removida"), telefone, CPF e avatar;
- guardar o que a lei exige em tabela própria, com prazo;
- ajustar o texto da tela.

#### V6. Média ✔ Contas criadas sem confirmar o e-mail, inclusive com o e-mail de outra pessoa

`fn_criar_usuario_auth` grava `email_confirmed_at = now()`. É ela que cria as contas no cadastro da clínica, no cadastro de cliente pela clínica, no cadastro de profissional e na importação. Assim, qualquer pessoa pode:

- registrar uma clínica com o e-mail de terceiros e uma senha que ela escolhe;
- como clínica, criar a conta de cliente "joana@gmail.com" com uma senha que a equipe conhece.

A conta nasce "confirmada" no nome de alguém que nunca aceitou nada. Isso pesa na LGPD e no consentimento registrado. O FEATURES.md já cita a confirmação de e-mail como pendente (1.4).

**Correção:**
- criar a conta sem confirmação e mandar convite ou link mágico (o `inviteUserByEmail` do Auth);
- no cadastro de clínica, confirmar o e-mail antes de liberar o painel.

#### V7. Baixa ✔ Anônimo grava consentimento por outra pessoa e testa se um e-mail existe

`registrar_consentimento` sem login aceita qualquer e-mail de conta criada há menos de 1 hora. Isso permite forjar o aceite e serve de **oráculo** para saber se um e-mail acabou de se cadastrar. Gravar o consentimento só na Edge Function de cadastro, ou exigir a sessão recém-criada, resolve.

#### V8. Baixa: o admin apaga um termo de consentimento assinado

A policy `Termos: excluir` deixa o admin apagar termos já assinados. A auditoria registra a exclusão, mas o documento some. Se o termo é prova jurídica, troque a exclusão por "invalidar" ou "arquivar" (soft delete), sem `DELETE`.

#### V9. Baixa: os buckets públicos deixam listar todos os arquivos

A policy `Storage: leitura pública` (SELECT) nos buckets `perfis`, `avaliacoes`, `clinicas` e outros também libera a **listagem**. Qualquer pessoa enumera os avatares e as fotos de avaliação. Para servir um arquivo público, a policy de SELECT não é necessária. Remova-a ou restrinja a listagem.

#### V10. Baixa: `payment-config` devolve mensagens internas

`fail('db_error', error.message)` e `fail('webhook_error', e.message)` mandam ao navegador o texto cru do Postgres ou do Asaas. Use `mensagemPublica`, como as outras funções.

#### V11. Baixa: o limite por IP do cadastro de clínica pode ser burlado

`cadastrar-clinica` usa o **primeiro** valor de `X-Forwarded-For`, e quem chama controla esse valor. O CAPTCHA e o limite por e-mail continuam valendo. Use o último salto confiável (ou `cf-connecting-ip`).

#### V12. Baixa: `ehAdminAtivo` não confere `perfis.ativo`

Nas funções de assinatura (`subscription-create` e `subscription-manage`), um admin desativado globalmente, com JWT ainda válido, continua passando. Use `is_clinic_admin` como em `payment-config`.

#### V13. Info: hardening

- `TRUNCATE` está concedido a `anon` e `authenticated` em todas as tabelas. A RLS não vale para TRUNCATE. A API REST não expõe esse comando, mas revogar custa uma linha.
- O link do lembrete (`/lembrete/:token`) não expira e funciona até em agendamento passado.
- As configurações do Auth de produção não estão versionadas: tamanho mínimo de senha, limite de tentativas e CAPTCHA no login. Vale conferir no painel do Supabase.

---

## 2. Funcionalidades (8,5)

### Todas funcionando?

As 74 telas abertas (público, cliente, admin, profissional e super admin) carregaram sem erro de JavaScript e sem rolagem horizontal no celular. As profissionais sem permissão voltam para o Início ao abrir Caixa, Clientes, Lista de espera e Produtos, como deveriam.

**Bugs encontrados:**

1. **Página pública da clínica (`/c/:slug`)**: o visitante sem login chama `config_financeira`, que só aceita usuário logado, e leva **401** no console. A tela não quebra, mas a chamada não deveria acontecer.
2. **`/inicio`** leva a cliente logada para a **landing de marketing** (`/`), e não para a tela dela. Ela cai em "Sua agenda em ordem, sem viver no WhatsApp", com o botão "Testar grátis".
3. `/status` mostra "degradado" quando a função `health` não responde, como esperado. Confira se o monitor externo cobre isso.

### São todas úteis?

Sim. O conjunto cobre de ponta a ponta o fluxo de uma clínica de estética:

- agenda com trava de horário;
- prontuário com anamnese, termo assinado na tela e fotos antes e depois privadas;
- pagamentos (Pix e cartão pelo Asaas) e caixa;
- comissão, fidelidade, pacotes, produtos com estoque e promoções;
- lembrete por WhatsApp, NFS-e e importação por planilha;
- LGPD (exportar dados e log de acesso ao prontuário) e 2FA.

Nada parece sobrar. O único ponto a observar é o **programa de fidelidade junto com cupons e promoções**: são três formas de desconto, e uma clínica pequena pode se confundir. Vale um guia de configuração.

### O que falta

Em ordem de impacto para vender:

1. **Confirmação de e-mail e SMTP próprio** (também resolve a V6), e **WhatsApp oficial (Meta)**. Hoje o lembrete depende de provedor "simulado" ou da Evolution.
2. **Avaliações públicas na página da clínica** (item 9.7 do plano). A `clinicas_vitrine` já calcula a nota, falta mostrar.
3. **Reengajamento:** clientes sumidas há mais de 60 dias e aniversariantes do mês (9.1 e 9.2). É o que mais traz receita para a clínica.
4. **Google Agenda da profissional** (9.5) e **link de avaliação no Google** (9.4).
5. **Pacote recorrente ou parcelado com cobrança automática** (9.6).
6. **Baixa automática de insumos por procedimento** (9.3).
7. **Ambiente de staging** separado da produção (hoje há um Supabase só).
8. **Documentação:** o FEATURES.md ainda lista NFS-e e importação como "o que falta", mas as duas já existem (`emitir-nfse` e `importar_clientes`). A marca VELLORA ainda aparece nos vídeos da landing.

---

## 3. Testes (7,5)

| Item | Resultado |
|---|---|
| Testes de front (Vitest) | **1.227 passaram, 0 falharam** (138 arquivos, 71 s) |
| Testes do banco (`supabase/tests`, 44 arquivos) | **673 asserções, todas passaram** no banco local |
| Typecheck | Limpo |
| Lint | 0 erros e 26 avisos (variáveis sem uso, como `setLoading`, `setImagemUrl` e `ChevronDown`) |
| Build | OK em 2,2 s |
| Cobertura de linhas | **34,5%** (instruções 33,7%, ramos 30%, funções 27,7%) |

**Pontos fortes:**
- cada migration de segurança tem o seu teste SQL;
- o CI prova que `estrutura_completa.sql` monta o mesmo schema;
- há testes das regras de webhook e de pagamento (`src/edge/`);
- há testes de padrão visual (`src/theme/*.test.ts`).

**O que falta:**

1. **E2E (Playwright)** nos 3 fluxos que dão dinheiro: cadastro de clínica, reserva com pagamento e caixa. Nenhum teste hoje abre o navegador com o banco de verdade. O `playwright-core` já está nas dependências.
2. **Testes de abuso no banco** que pegariam V1 a V4:
   - admin da clínica B alterando membro compartilhado;
   - varredura com `buscar_clientes`;
   - muitas reservas por uma conta só;
   - anonimização na exclusão.
3. **Edge Functions sem teste:** `subscription-create`, `subscription-manage`, `asaas-platform-webhook` (a cobrança do Lembrê) e `cadastrar-clinica`.
4. **Cobertura:** a meta de 40% nas pastas `repositories`, `features` e `utils` é modesta. As telas grandes (`AdminDetalhesClientePage`, `AgendaScreen`) quase não têm cobertura.

---

## 4. Design (8,5)

O padrão do `DESIGN.md` vale em praticamente todas as telas:

- títulos em Playfair Display (24 px no app, 30 px nas telas de entrada) e corpo em Inter;
- verde `#2F5E46` com dourado e fundo creme;
- o mesmo cabeçalho (logo ou nome da clínica, sino, avatar);
- seções com sobretítulo em itálico dourado e traço;
- botões e chips arredondados;
- estados vazios com ícone em círculo, título e texto;
- cartões de destaque verde-escuros iguais no Início da profissional e no Painel do super admin.

**Inconsistências encontradas:**

1. **Largura das telas do admin varia:** sem limite (Painel, Agenda, Clientes, Serviços), 672 px (Dados, Fidelidade, Modelos), 768 px (Caixa, Importar, Atividades) e 1024 px (só Lembretes). No computador, umas telas ocupam a largura toda e outras ficam estreitas. No super admin, Cupons não tem limite e as outras telas usam 768 px.
2. **`h1` em 14 px** em 3 telas (`/cadastro-clinica`, a escolha de serviço em `/c/:slug/agendamento` e `/admin/assinatura/planos`). O `h1` virou rótulo do passo, e o título visual é outro elemento. Isso atrapalha leitores de tela e a hierarquia.
3. **Botões de ação do topo:** em Clientes ficam abaixo do título, à esquerda. Em Agenda e Cupons o "+" fica à direita do título.
4. **Área da cliente:** "Olá" e "Perfil" usam o topo com folhas, mas "Minha agenda", "Meus pontos" e "Termos" usam o topo liso.
5. **Aviso de cookies** ocupa cerca de 25% da tela do celular em todas as páginas até a pessoa responder. Uma faixa menor ajudaria na primeira impressão.

---

## 5. Velocidade de navegação (6,5)

**Dentro do app:** cada tela abriu em 0,6 a 0,8 s com o banco local. O código é dividido por página (`lazyPage`), e Sentry, PostHog e o inglês só carregam depois.

**Primeira visita** (4G lenta, CPU 4x, celular de 390 px, sem cache):

| Página | LCP | FCP | CLS | Tempo travado | Baixou |
|---|---|---|---|---|---|
| `/` (landing) | **6,0 s (ruim)** | 3,6 s (ruim) | 0,012 | 521 ms | 800 KB |
| `/login` | 3,3 s | 3,2 s (ruim) | 0 | 51 ms | 437 KB |
| `/clinicas` | **4,9 s (ruim)** | 3,3 s (ruim) | 0,005 | 126 ms | 459 KB |
| `/c/bella-estetica` | 3,4 s | 3,2 s (ruim) | 0 | 126 ms | 420 KB |
| `/cadastro-clinica` | 3,4 s | 3,2 s (ruim) | 0 | 49 ms | 455 KB |

O `vite preview` não comprime os arquivos. Na Vercel (brotli), o volume cai bastante, mas o FCP de cerca de 3 s vem da quantidade de JavaScript que precisa rodar antes de pintar a tela.

**Causas e correções:**

1. **O LCP da landing é um galho decorativo** (`img.lpn-leaf`, `galho.webp`, `loading="eager"`), e o de `/clinicas` é o fundo de folhas. Deixe a imagem decorativa em `loading="lazy"` e com prioridade baixa, ou torne o título o LCP (texto aparece com a fonte já pré-carregada).
2. **O dicionário PT inteiro (236 KB, 67 KB comprimido) vai no carregamento inicial** (`i18n-*.js` em `modulepreload`), inclusive na landing. Dividir por área (público, cliente, admin) corta cerca de 2/3 disso na primeira visita.
3. **Supabase (199 KB) e React (232 KB)** também carregam antes da primeira pintura. Na landing, que não precisa de login, o cliente Supabase pode carregar depois do primeiro desenho.
4. **A landing traz o GSAP e o Lenis** (168 KB) e 521 ms de tempo travado. Carregue as animações só quando o usuário rolar a página (`requestIdleCallback`).
5. Os vídeos da landing (240 a 370 KB cada) já usam `preload="none"` e capa em webp: isso está certo.

---

## Ordem sugerida de correção

| # | O quê | Esforço |
|---|---|---|
| 1 | **V1 e V3:** levar comissão, observações e "ativo" para `profissional_clinicas`; travar a policy de perfis | 1 a 2 dias |
| 2 | **V2:** `buscar_clientes` com nome abreviado e limite de buscas | meio dia |
| 3 | **V4:** limite de agendamentos pendentes por cliente e uma entrada por cliente na lista de espera | meio dia |
| 4 | **V5:** anonimizar nome, telefone e CPF na exclusão | meio dia |
| 5 | **V6:** convite por e-mail em vez de conta confirmada (junto com o SMTP do item 1.4) | 1 dia |
| 6 | Testes SQL de abuso (V1 a V5) e E2E dos 3 fluxos de dinheiro | 2 a 3 dias |
| 7 | Velocidade: imagem do LCP, i18n por área, animações sob demanda | 1 dia |
| 8 | Baixas (V7 a V13), 2 bugs funcionais e padronizar largura e `h1` | 1 dia |
