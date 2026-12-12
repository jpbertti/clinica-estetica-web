# Lembrê: plano de melhorias

12/12/2026. Junta numa lista só tudo o que ainda está aberto:

- as correções da [auditoria completa de 12/12](Auditoria%20completa%202026-12-12%20(seguranca%2C%20funcionalidades%2C%20testes%2C%20design%2C%20velocidade).md);
- o que falta para o app ficar completo como produto;
- as pendências que sobraram do [plano de implementação](PLANO_DE_IMPLEMENTACAO.md).

As fases 0 a 8 daquele plano estão feitas, com as exceções listadas aqui na fase 10C. A fase 9 dele (ideias de produto) foi absorvida por este plano. Cada item herdado leva o código original entre parênteses, por exemplo (9.7) ou (4.1).

**Conferido no código em 12/12.** Não existem hoje:
- despesas, contas a pagar ou fluxo de caixa;
- orçamento ou plano de tratamento;
- evolução por sessão;
- insumos com lote e validade;
- salas ou equipamentos;
- data de nascimento da cliente;
- aniversariantes, NPS, vale-presente, cashback, indicação e cupom da clínica para as clientes.

**Esforço:** P = até 1 dia, M = 2 a 4 dias, G = 1 a 2 semanas.

## Regras de trabalho

As mesmas do plano de implementação:

1. Uma branch e um PR por grupo (`seguranca/...`, `fix/...`, `feat/...`, `design/...`).
2. Teste antes da correção: um commit `test(...)` que falha e depois o `fix(...)` ou `feat(...)` que o faz passar.
3. Banco só por migration nova em `supabase/migrations/`, com teste SQL em `supabase/tests/` e a mesma mudança no `supabase/database/estrutura_completa.sql`.
4. Antes do merge: `tsc`, `eslint`, `vitest`, `build` e CI verde. Tela nova ou alterada com prints para aprovação.
5. Ao entregar uma funcionalidade, atualizar o `FEATURES.md`.

---

## Fase 10: corrigir antes de crescer

### 10A. Segurança (auditoria de 12/12)

Gravidade e passos para reproduzir estão no relatório da auditoria.

- [ ] **10.1 (V1 e V3) Dados do vínculo, não da pessoa.** Esforço M.
  - Levar `comissao_produtos_percentual`, `comissao_agendamentos_percentual`, `observacoes_internas` e o "ativo na clínica" de `perfis` para `profissional_clinicas`. Os relatórios de comissão passam a ler do vínculo.
  - A policy `Perfis: admin atualiza membros da clínica` não muda `perfis.ativo` nem a comissão. Só nome, cargo, telefone e avatar, e só de quem é membro apenas da clínica do admin.
  - `perfis_dados_internos` devolve só os dados do vínculo com a clínica de quem pergunta.
  - Teste SQL: o admin da clínica B não desativa, não muda a comissão e não lê as observações de uma profissional que também é da clínica A.
- [ ] **10.2 (V2) Varredura com `buscar_clientes`.** Esforço P.
  - Fora da clínica, devolver só o nome abreviado ("Mariana V.") e esconder o contato.
  - Limite de buscas por clínica por hora (como o de `solicitar_vinculo_cliente`) e registro de cada busca.
  - Teste SQL da varredura.
- [ ] **10.3 (V4) Abuso de reserva e de lista de espera.** Esforço P.
  - No máximo 3 agendamentos pendentes futuros por cliente e clínica, e um limite de criados por hora.
  - Uma entrada aberta por cliente e clínica na lista de espera.
  - A fase 13.2 (política de faltas) completa este item.
- [ ] **10.4 (V5) Exclusão de conta de verdade.** Esforço P.
  - `excluir_meus_dados` anonimiza nome, telefone, CPF e avatar.
  - O prontuário fica guardado pelo prazo legal, já previsto em `limpar_dados_vencidos`.
  - Ajustar o texto "Apagar/anonimizar meus dados".
- [ ] **10.5 (V6) Conta sem e-mail confirmado.** Esforço M.
  - As contas criadas pela clínica (cadastro de cliente, de profissional e importação) passam a nascer sem confirmação e recebem convite (`inviteUserByEmail`). O SMTP já existe (1.4, feito em 08/12).
  - Ligar a confirmação de e-mail obrigatória no cadastro de clínica. Hoje ela está desligada por decisão (ver Decisões).
- [ ] **10.6 (V7 a V13) Reforços.** Esforço M.
  - `registrar_consentimento` sem login só pela Edge Function de cadastro.
  - Termo assinado é "invalidado", não apagado: sem `DELETE` na policy.
  - Tirar a listagem dos buckets públicos.
  - `payment-config` com `mensagemPublica`.
  - IP confiável em `cadastrar-clinica`.
  - `ehAdminAtivo` usando `is_clinic_admin`.
  - Revogar `TRUNCATE` de `anon` e `authenticated`.
  - Validade no token do lembrete (até o horário do atendimento).
- [ ] **10.7 (6.20) Auth de produção.** Esforço P.
  - Senha mínima de 8 no painel do Supabase (Auth > Providers > Email).
  - Conferir o limite de tentativas e o CAPTCHA no login e no cadastro de cliente.
  - Anotar no README o que ficou configurado.

### 10B. Bugs

- [ ] **10.8** A página pública `/c/:slug` sem login chama `config_financeira` e leva 401. Não chamar sem sessão. Esforço P.
- [ ] **10.9** `/inicio` leva a cliente logada para a landing. Levar para `/clinicas`, ou para a tela inicial do perfil dela. Esforço P.
- [ ] **10.10 (6.11)** No detalhe de Atendimentos do Painel, o "Valor somado" inclui cancelados e faltas. Conferido em 12/12: ainda soma todos. Esforço P.
- [ ] **10.11 (6.12)** Aba "Categorias" de Serviços cortada no celular. Conferir e corrigir. Esforço P.

### 10C. Pendências herdadas do plano de implementação

- [ ] **10.12 (4.1)** Número real do WhatsApp de vendas na landing (hoje `5511999999999`), numa variável de ambiente. Depende do número.
- [ ] **10.13 (4.5)** Variáveis dos documentos legais na Vercel (`VITE_DPO_*` já dá para criar; `VITE_EMPRESA_*` quando a empresa abrir). Revisão jurídica dos textos antes da primeira clínica pagante.
- [ ] **10.14 (5.2, teste real)** Emitir uma NFS-e de teste no sandbox do Asaas, com os passos do 5.2 do plano de implementação.
- [ ] **10.15 (5.3)** WhatsApp oficial: provedor da Meta (Cloud API) com templates aprovados de lembrete, confirmação e cancelamento. A Evolution fica só como opção. Depende da conta Meta Business. Esforço M.
- [ ] **10.16 (5.4)** Importação: arquivo .xlsx direto (hoje só CSV), serviços e histórico de atendimentos. Esforço M.
- [ ] **10.17 (8.2)** Staging: um segundo projeto Supabase e um preview da Vercel apontando para ele. Custa cerca de US$ 10 por mês.
- [ ] **10.18 (8.3)** Backup: o PITR está desligado (plano gratuito). O teste semanal de restauração existe, mas o backup é um dump por semana. Decidir pelo Pro e PITR antes de ter dados de clínicas pagantes.
- [ ] **10.19 (marca)**
  - Regravar os vídeos e as capas da landing, que ainda mostram VELLORA e `vellora.app`.
  - Conta Asaas de pessoa jurídica: a fatura hoje mostra o nome e o CPF do titular.
  - Decidir se a paleta acompanha o verde do logo novo.
- [ ] **10.20** FEATURES.md: tirar NFS-e e importação de "O que falta" (já existem) e pôr a lista deste plano no lugar.

### 10D. Testes

- [ ] **10.21** E2E com Playwright (já nas dependências), rodando no CI contra o Supabase local que o job do banco já sobe: cadastro de clínica, reserva com pagamento simulado e caixa (abrir, receber e fechar). Esforço M.
- [ ] **10.22** Testes das Edge Functions `subscription-create`, `subscription-manage`, `asaas-platform-webhook` e `cadastrar-clinica`, no molde de `src/edge/`. Esforço M.
- [ ] **10.23** Subir aos poucos a meta de cobertura: hoje são 34% das linhas no total. Começar pelas telas grandes (`AdminDetalhesClientePage` e `AgendaScreen`). Esforço contínuo.

### 10E. Velocidade

Primeira visita em 4G lenta: a landing leva 6,0 s para mostrar o conteúdo principal e todas as páginas levam cerca de 3,2 s para mostrar algo.

- [ ] **10.24** Maior elemento da landing e de `/clinicas`: a imagem decorativa (galho e folhas) vai para `loading="lazy"` e prioridade baixa, e o título passa a ser o maior elemento. Esforço P.
- [ ] **10.25** Dicionário de português dividido por área (público, cliente e admin). Hoje vão 236 KB na primeira carga, inclusive na landing. Esforço M.
- [ ] **10.26** GSAP e Lenis da landing só depois do primeiro desenho. Supabase fora da primeira carga da landing. Meta: menos de 2,5 s para o maior elemento aparecer, medido com `npm run medir:rede-lenta`. Esforço P.

### 10F. Design

- [ ] **10.27** Uma largura padrão por tipo de tela no admin e no super admin (lista, formulário e painel). Hoje variam entre sem limite, 672, 768 e 1024 px. Registrar no `DESIGN.md` e criar uma guarda em `src/theme/`. Esforço P.
- [ ] **10.28** `h1` de verdade nas 3 telas em que ele virou rótulo de passo: `/cadastro-clinica`, a escolha de serviço e `/admin/assinatura/planos`. Esforço P.
- [ ] **10.29** Botões de ação do topo sempre à direita do título. Topo da área da cliente num padrão só (com folhas ou liso). Esforço P.
- [ ] **10.30** Aviso de cookies menor no celular: hoje cobre cerca de 25% da tela. Esforço P.

---

## Fase 11: o essencial para o app ficar completo

### 11.1 Financeiro (G)

Hoje o app só registra o que entra.

- [ ] **11.1.1** Despesas e contas a pagar:
  - categoria (aluguel, insumos, pessoal, impostos, marketing), fornecedor, vencimento e forma de pagamento;
  - recorrência mensal e anexo do comprovante.
- [ ] **11.1.2** Contas a receber: saldos em aberto de clientes (sinal pago e resto no dia, pacote parcelado na clínica).
- [ ] **11.1.3** Fluxo de caixa por dia, semana e mês, com o previsto e o realizado.
- [ ] **11.1.4** Resultado do mês: receita, custo dos insumos (11.4), despesas e lucro. Exportação em CSV e PDF.
- [ ] **11.1.5** Fechamento de comissão:
  - marcar o período como pago, com a data e a forma de pagamento;
  - recibo da profissional em PDF;
  - a profissional vê o histórico no perfil dela. Depende do 10.1 (comissão no vínculo).
- [ ] **11.1.6** Permissão nova `financeiro`, separada de `caixa`.

### 11.2 Orçamento e plano de tratamento (M)

- [ ] **11.2.1** A profissional monta o orçamento com serviços, pacotes e produtos, quantidade de sessões, desconto e validade.
- [ ] **11.2.2** A cliente recebe o link e aprova ou recusa pelo celular. O aceite fica registrado, como no consentimento.
- [ ] **11.2.3** Aprovado, o orçamento vira pacote contratado ou agendamentos, com a opção de pagar o sinal online.
- [ ] **11.2.4** Lista de orçamentos em aberto, com lembrete de follow-up e taxa de conversão nos relatórios.

### 11.3 Evolução clínica por sessão (G)

- [ ] **11.3.1** Uma anotação por atendimento, ligada ao agendamento:
  - o que foi feito e a área tratada;
  - produto, **lote**, validade e dose ou unidades;
  - parâmetros do aparelho;
  - intercorrências.
- [ ] **11.3.2** Mapa facial ou corporal para marcar os pontos de aplicação (toxina e preenchedor).
- [ ] **11.3.3** Fotos do dia ligadas à evolução, com **antes e depois lado a lado**.
- [ ] **11.3.4** Linha do tempo do prontuário: anamnese, termos, evoluções e fotos em ordem.
- [ ] **11.3.5** Evolução fechada (não editável) depois de 24 h. Correção só por adendo. Tudo entra no log de acesso ao prontuário (`auditoria_acesso`).

### 11.4 Estoque de insumos (9.3) (M)

- [ ] **11.4.1** Insumo separado do produto de venda, com unidade (ml, seringa, unidade, ampola).
- [ ] **11.4.2** Receita do procedimento: quanto de cada insumo cada serviço usa.
- [ ] **11.4.3** Baixa automática ao concluir o atendimento. Ajuste na evolução (11.3) quando usar mais ou menos.
- [ ] **11.4.4** Lote e validade na entrada. Uso do lote que vence primeiro.
- [ ] **11.4.5** Alertas de estoque baixo e de lote vencendo em 30 dias.
- [ ] **11.4.6** Custo do insumo no resultado do mês (11.1.4) e margem por procedimento.

---

## Fase 12: o que traz receita para a clínica

- [ ] **12.1 Retorno do procedimento (M):**
  - cada serviço com um prazo de retorno (toxina 120 dias, limpeza 30 dias);
  - lembrete automático para a cliente com o link de agendamento;
  - lista "retornos do mês" para a clínica.
- [ ] **12.2 (9.1) Clientes sumidas (P):** sem atendimento há mais de 60 dias, com um botão de mensagem de retorno.
- [ ] **12.3 (9.2) Aniversariantes do mês (P):** sugestão de cupom e envio em um toque. Precisa da data de nascimento no perfil e no cadastro.
- [ ] **12.4 Campanhas (M):**
  - mensagem para um grupo filtrado (serviço feito, tempo sem vir, aniversário, pacote acabando);
  - por WhatsApp (10.15) e e-mail (Resend);
  - opção de descadastro e limite de envios.
- [ ] **12.5 (9.4) Pesquisa de satisfação (P):** NPS depois do atendimento. Nota 9 ou 10 leva para a avaliação no Google; nota baixa avisa a clínica.
- [ ] **12.6 Indicação (M):** código ou link da cliente. Quando a amiga conclui o primeiro atendimento, as duas ganham pontos ou desconto (usa a fidelidade que já existe).
- [ ] **12.7 Vale-presente (M):**
  - compra online de um crédito ou de um serviço para outra pessoa, com cartão digital para enviar;
  - saldo usado no agendamento;
  - prazo de validade.
- [ ] **12.8 Cupom da clínica para as clientes (P):** hoje os cupons são só da mensalidade do Lembrê.

---

## Fase 13: agenda mais robusta

- [ ] **13.1 Salas e equipamentos (M):** o serviço diz qual sala ou aparelho usa, e a trava da agenda não deixa dois atendimentos usarem o mesmo recurso no mesmo horário.
- [ ] **13.2 Política de faltas (M):**
  - contador de faltas por cliente;
  - sinal obrigatório depois de N faltas;
  - bloqueio da reserva online depois de N faltas;
  - taxa de cancelamento fora do prazo.
- [ ] **13.3 Agendamento recorrente (M):** "toda terça às 10h" ou todas as sessões de um pacote de uma vez, mostrando os conflitos antes de confirmar.
- [ ] **13.4 (9.5) Google Agenda da profissional (M):** sincronização nos dois sentidos para os bloqueios.
- [ ] **13.5 Botão "Agendar" (P):** para o Instagram e o Google (Reserve with Google ou link direto para `/c/:slug`).
- [ ] **13.6 Confirmação inteligente (P):** sem resposta ao lembrete em X horas, a clínica recebe um aviso para ligar, e o horário pode ir para a lista de espera.

---

## Fase 14: experiência da cliente

- [ ] **14.1 (9.7) Avaliações e nota públicas (P):** na página da clínica e na lista de clínicas. `clinicas_vitrine` e `get_clinic_reviews` já existem.
- [ ] **14.2 (9.6) Clube ou pacote recorrente (G):** cobrança automática pelo Asaas, numa assinatura na conta da clínica. Exemplo: R$ 199 por mês com 1 limpeza e 10% de desconto.
- [ ] **14.3 Link de pagamento avulso (P):** a clínica gera uma cobrança Pix ou cartão e manda pelo WhatsApp.
- [ ] **14.4 Orientações pós-procedimento e receituário (P):** modelo por serviço, enviado à cliente depois do atendimento, e guardado em "Minhas fichas".
- [ ] **14.5 Saldo da cliente (M):** cashback que soma devoluções, vale-presente (12.7) e indicações (12.6) num só lugar.
- [ ] **14.6 Login com Google (P):** estava nas decisões do plano de implementação. Reduz o atrito do cadastro da cliente.

---

## Fase 15: clínicas maiores

- [ ] **15.1 Rede de unidades (G):** relatórios consolidados das clínicas do mesmo dono e cliente compartilhada entre as unidades, com o consentimento dela. Depende do 10.1.
- [ ] **15.2 Metas por profissional (M):** faturamento, atendimentos e vendas de produto, com o progresso no Início dela.
- [ ] **15.3 Assinatura digital com validade jurídica (M):** nos termos, por ICP-Brasil ou um provedor como D4Sign ou Clicksign, opcional por modelo de termo.

---

## Decisões que dependem de você

1. **Número do WhatsApp de vendas** (10.12) e **conta Meta Business** (10.15). Vêm do plano de implementação.
2. **Confirmação de e-mail obrigatória** (10.5). Ficou desligada por decisão em 08/12. A auditoria recomenda ligar, pelo menos no cadastro de clínica e para reservar.
3. **Plano pago do Supabase:** staging (10.17) e PITR (10.18).
4. **Limites contra abuso** (10.3 e 13.2): quantos agendamentos pendentes por cliente e a partir de quantas faltas exigir sinal. Sugestão: 3 pendentes e 2 faltas.
5. **Nome público na busca de clientes** (10.2): só a inicial do sobrenome ou só "existe uma conta".
6. **Assinatura digital jurídica** (15.3): vale o custo por documento?

## Ordem sugerida

| Ordem | O quê | Por quê |
|---|---|---|
| 1 | 10.1 a 10.4 e 10.8 a 10.10 | Falhas confirmadas e bugs pequenos. Cerca de 1 semana |
| 2 | 10.21 e 10.22 (E2E e Edge Functions) | Rede de segurança antes das funcionalidades grandes |
| 3 | 14.1 Avaliações públicas | O mais rápido: a nota já é calculada |
| 4 | 10.24 a 10.26 Velocidade | Primeira impressão de quem chega pelo Instagram |
| 5 | 11.1 Financeiro | Tira a clínica da planilha e segura a assinatura |
| 6 | 12.1 e 12.2 Retorno e clientes sumidas | Receita direta para a clínica |
| 7 | 11.3 Evolução por sessão com lote | Exigência do prontuário de estética |
| 8 | 11.2 Orçamento e plano de tratamento | Aumenta a conversão das avaliações |
| 9 | 11.4 Insumos e 13.1 Salas | Custo real e agenda de clínicas com aparelhos |
| 10 | O resto das fases 12 a 15 | Conforme o pedido das clínicas do piloto |

O restante da 10C anda em paralelo, quando chegar o que cada item espera: número, CNPJ, conta Meta ou decisão de custo. Os itens de design (10F) entram junto com o PR que mexer em cada tela.
