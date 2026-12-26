# FEATURES: o que o Lembrê faz hoje e o que falta

Estado em 05/12/2026. Stack: React 18, TypeScript, Vite, Tailwind e Supabase (Postgres, Auth, Storage e Edge Functions), com Asaas para cobrança.

- Plano de trabalho em andamento, com a origem de cada item: [auditoria/PLANO_DE_IMPLEMENTACAO.md](auditoria/PLANO_DE_IMPLEMENTACAO.md)

Ao mudar uma funcionalidade, atualize este arquivo junto.

---

## O produto, por perfil

### Cliente final
- Página pública de cada clínica (`/c/:slug`): serviços, pacotes, profissionais e avaliações.
- Agendamento online com horários livres de verdade. O banco trava a agenda do profissional, e duas reservas simultâneas do mesmo horário não passam.
- Pagamento online, se a clínica ativar: Pix com QR e copia-e-cola, ou cartão pela página do Asaas. Aceita sinal ou valor total. Também dá para pagar na clínica.
- Pacotes de sessões e pontos de fidelidade com resgate. Cada sessão do pacote tem um só agendamento de pé (o banco recusa o segundo).
- Lembrete por WhatsApp com link para confirmar ou cancelar.
- Minha agenda: o atendimento de hoje fica em "Próximos" até o fim do dia. O motivo escolhido ao cancelar vai para a clínica, que o vê na agenda e no atendimento. Se já pagou, a cliente vê antes de cancelar quanto volta e, depois, se a devolução está pendente ou feita.
- Aviso de retorno no app e por e-mail ("hora do retorno" e "sentimos sua falta"). O aviso abre o serviço para agendar, e o e-mail tem um link para parar de receber (`/retorno/parar/:token`, sem login).
- Perfil:
  - agendamentos, pacotes, produtos, avaliações e fichas;
  - termos assinados ("Meus termos");
  - evoluções dos atendimentos ("Minhas evoluções"), só para leitura: o que foi feito, o produto, o lote, as orientações e os adendos, sem os parâmetros do aparelho;
  - baixar os próprios dados e excluir a conta (LGPD).
- Notificações no app e por push (PWA), em português e inglês.

### Profissional
- Início com indicadores, agenda, relatórios e perfil.
- Com permissão dada pela clínica: caixa, clientes (com a página Retornos), lista de espera, venda de produtos e modelos de ficha e de termo. A permissão é conferida no banco (`has_permissao`), não só na tela.

### Admin da clínica
- Painel, agendamentos (lista, grade e mês) e lista de espera com encaixe. A cliente só sai da fila quando o horário é marcado.
- Concluir e marcar falta só a partir do dia do atendimento, em qualquer tela (a regra é do banco).
- Clientes com prontuário:
  - fichas de anamnese a partir de modelos personalizáveis;
  - rascunho automático da anamnese, da evolução e do orçamento: o que foi digitado volta se a página recarregar, e sair pergunta antes;
  - evolução por atendimento (aba **Evoluções** e item "Evolução" na agenda): o que foi feito, áreas, produtos com lote, validade e dose, parâmetros do aparelho, intercorrências e orientações. Registram só a profissional do atendimento e o admin. Pode ser editada por 24 horas depois de criada; depois disso, a correção é por adendo. A validade vencida gera aviso, e o atendimento concluído sem evolução ganha o selo "Evolução pendente" (não é obrigatória);
  - mapa de aplicação na evolução: a profissional toca no desenho (rosto, corpo de frente ou de costas) para marcar cada ponto, com o produto da evolução e a quantidade; os pontos ficam numerados e a soma por produto aparece abaixo. Vale a mesma trava de 24 horas, e a cliente não vê o mapa;
  - busca por lote (`/admin/clientes/lote`, só o admin), para recall: quem recebeu, quando, quem aplicou e quanto;
  - termos de consentimento assinados na tela, que não podem ser alterados depois;
  - fotos antes e depois em armazenamento privado, com o botão **Comparar** (duas fotos de qualquer data, lado a lado). As fotos do atendimento aparecem também na tela da evolução;
  - aba **Linha do tempo**: anamneses, termos, evoluções (com os adendos) e fotos em ordem de data, separadas por mês e com filtro por tipo;
  - aba **Acessos**, que mostra quem abriu ou mudou o prontuário;
  - **Editar dados**: a clínica corrige nome e telefone de quem só é cliente dela, e o e-mail enquanto a pessoa nunca entrou no app (depois, é o login dela).
- Serviços, pacotes, promoções, produtos e estoque (nunca fica negativo), além dos profissionais com comissão. O admin que também atende entra na equipe com a própria conta.
- "Sua página" no painel e nas configurações: link público, WhatsApp e QR code, e se já recebe reservas ou o que falta.
- Retornos (`/admin/retornos`):
  - cada serviço pode ter um retorno recomendado, de 7 a 730 dias;
  - aba "Retornos do mês", com atrasados, vencendo e agendados, e aba "Clientes sumidas" (60, 90 ou 180 dias sem vir);
  - por cliente: mensagem pronta no WhatsApp, envio pelo app, Agendar e Dispensar;
  - aviso automático todo dia, de 0 a 14 dias antes, no app e por e-mail, com textos da clínica (até 80 e-mails por dia);
  - cartão no Painel e "Próximo retorno" na ficha da cliente, com a chave para ela não receber os avisos.
- Cancelar e marcar falta pedem confirmação. Ao cancelar um atendimento pago, a clínica escolhe se vai devolver; o cancelado fica com "Reembolso pendente" na agenda até alguém usar "Registrar devolução", que lança a saída no caixa e avisa a cliente. Remarcar um cancelado o reativa, com aviso antes.
- Caixa: abrir, sangria e fechar. Sangria maior que o dinheiro da gaveta pede confirmação, e dá para desfazer enquanto o caixa está aberto. O valor esperado na gaveta conta só o dinheiro. Só pode haver um caixa aberto por clínica.
- Relatórios em CSV e PDF, com a comissão calculada no banco. O faturamento é o mesmo no painel, nos relatórios e no Resultado: tudo o que entrou no período (serviços, pacotes, produtos e outras), com as devoluções mostradas à parte. O Resultado desconta a taxa da forma de pagamento, guardada em cada recebimento. A margem separa o que já entrou do que falta receber.
- Configurações:
  - dados da clínica, horários e lembretes;
  - pagamentos online (a conta Asaas da clínica, com a chave guardada no Vault);
  - NFS-e (só a configuração, veja "O que falta");
  - fidelidade.
- Assinatura do Lembrê (`/admin/assinatura`): plano, ciclo, troca de plano com cálculo proporcional, cupom de desconto e faturas.

### Super admin
- Painel, clínicas (cadastro com teste grátis e membros), clientes, mensalidades e cupons.

### Entrada e páginas públicas
- Landing (`/`), cadastro de cliente e cadastro de clínica em 4 passos.
  - O cadastro da clínica passa por uma Edge Function com CAPTCHA (Turnstile) e limite de tentativas.
  - A clínica ganha 30 dias de teste.
- Páginas legais:
  - `/termos` e `/privacidade`, para as clientes;
  - `/termos-clinica` (contrato do SaaS) e `/dpa` (acordo de tratamento de dados), para as clínicas.
- `/status`: situação da plataforma, a partir da Edge Function `health`.

---

## Cobrança (Asaas)

São dois fluxos, em contas Asaas diferentes:

| | Fluxo 1 | Fluxo 2 |
|---|---|---|
| Quem paga | A cliente da clínica | A clínica |
| Quem recebe | A clínica | O Lembrê |
| Conta Asaas | A da clínica (chave no Vault) | A da plataforma (segredos das funções) |
| Funções | `process-payment`, `payment-config`, `asaas-webhook` | `subscription-create`, `subscription-manage`, `asaas-platform-webhook` |

- O valor é sempre calculado no servidor. O Pix pendente do dia é reaproveitado, e o webhook ignora evento repetido.
- Assinatura: o atraso dá 7 dias de carência e depois bloqueia (`fn_processar_assinaturas_vencidas`, no cron diário). Os limites do plano (profissionais, admins e recursos pagos) são conferidos no banco.
- Para ligar a cobrança, siga o `supabase/functions/subscription-create/README.md`: segredos `ASAAS_PLATFORM_*` e o webhook da conta da plataforma.

---

## Segurança e LGPD

- RLS em todas as tabelas, com cada clínica isolada. As funções auxiliares não podem ser executadas por `PUBLIC` nem `anon`. Os campos de texto têm tamanho máximo.
- Buckets privados para fotos, com URL assinada.
- Fichas, termos e fotos só podem ser de cliente da própria clínica.
- PostHog sem capturar texto da tela. Sentry e PostHog identificam a pessoa só pelo id.
- Consentimentos registrados em `consentimentos`: privacidade e termos no cadastro da cliente e da clínica, e o contrato do SaaS e o DPA no cadastro da clínica, gravados pelo servidor.
- Log de acesso ao prontuário em `auditoria_acesso`:
  - mudanças entram por trigger, leituras por RPC conferida no banco;
  - ninguém do app altera o log;
  - leem o admin da clínica e a própria cliente.
- Prazos de guarda: `limpar_dados_vencidos`, no cron diário. Os prazos estão na Política de Privacidade.
- Dados da empresa e do encarregado (DPO) nos documentos legais: variáveis `VITE_EMPRESA_*` e `VITE_DPO_*`.

---

## Engenharia

- **Testes**
  - Vitest e Testing Library: cerca de 720 testes, com telas, repositórios, hooks e regras.
  - Testes da regra das Edge Functions de pagamento e de webhook, no vitest (`src/edge/`).
  - 38 arquivos de teste SQL em `supabase/tests/`, rodados num banco montado do zero no CI.
- **CI no PR para `main`**
  - typecheck, lint, testes com cobertura (piso de 40% das linhas em `repositories/`, `features/` e `utils/`) e build;
  - testes do banco;
  - prova de que `supabase/database/estrutura_completa.sql` monta o mesmo schema das migrations.
- **Banco**: só por migration em `supabase/migrations/`, cada uma com teste SQL. O `estrutura_completa.sql` repete as migrations, para criar um banco novo.
- **Observabilidade**: Sentry com ErrorBoundary e PostHog (só depois do aceite de cookies). Ficam desligados sem as chaves.
- **i18n**: português e inglês no app inteiro. Um teste garante que os dois dicionários têm as mesmas chaves.
- **Acessibilidade**: foco visível, skip-link, modais com foco preso e `aria-*` nos formulários.
- **Feature flags por plano** (`useFeature`, `<FeatureGate>`), com override pelo PostHog. É só na tela. O bloqueio de verdade é feito no banco.

---

## O que falta

Detalhes e ordem estão no [plano](auditoria/PLANO_DE_IMPLEMENTACAO.md).

- **Esperando domínio próprio e número de WhatsApp:**
  - SMTP próprio no Auth e confirmação de e-mail (1.4);
  - número real de vendas na landing (4.1);
  - e-mail transacional (5.1);
  - WhatsApp oficial pela Meta (5.3).
- **Cartão na assinatura da clínica** (2.14): digitado na página de pagamento do Asaas, sem o número passar pelo app nem pelo servidor. O cartão fica salvo na assinatura; trocar é pagar a próxima fatura com o cartão novo.
- **NFS-e** (5.2): a tela de configuração existe, mas a emissão (`emitir-nfse`) ainda não foi feita.
- **Importação** de clientes por planilha (5.4).
- **Redesenho** das telas que faltam, no molde novo (fase 6).
- **Refatoração** (fase 7):
  - tipos gerados do banco e o fim dos `any`;
  - CORS restrito ao domínio nas Edge Functions;
  - `unwrap()` nos repositórios;
  - quebrar as telas gigantes.
- **Operação**: ambiente de staging separado do de produção (hoje há um Supabase só).
- **Jurídico**: preencher os dados da empresa e pedir uma revisão de advogado dos textos legais.

---

## Checklist de produção (configuração, não código)

- **Variáveis no Vercel**
  - Obrigatórias: `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
  - Opcionais: `VITE_SENTRY_DSN`, `VITE_POSTHOG_KEY`, `VITE_VAPID_PUBLIC_KEY` e `VITE_TURNSTILE_SITE_KEY`.
  - Legais: `VITE_EMPRESA_RAZAO_SOCIAL`, `VITE_EMPRESA_CNPJ`, `VITE_EMPRESA_ENDERECO`, `VITE_EMPRESA_FORO`, `VITE_DPO_NOME` e `VITE_DPO_EMAIL`.
- **Edge Functions**
  - Publicar: `cadastrar-clinica`, `process-payment`, `payment-config`, `asaas-webhook`, `subscription-create`, `subscription-manage`, `asaas-platform-webhook`, `send-push`, `send-whatsapp-reminders` e `health`.
  - `health` vai com `--no-verify-jwt`: é pública e não expõe dados.
  - Segredos: `TURNSTILE_SECRET_KEY`, `ASAAS_PLATFORM_*`, `CRON_SECRET`, VAPID e o provedor de WhatsApp.
- **Banco**
  - As migrations de `supabase/migrations/`, em ordem.
  - Segredos do Vault: `functions_url`, `anon_key` e `cron_secret`. Ver `20261119010000_cron_push_vault.sql`.
  - Crons criados pelas migrations: lembretes de hora em hora, assinaturas vencidas às 00:07 e limpeza por prazo às 00:17 (horário de Brasília).
- **Backups**: agendar `scripts/db-backup.ps1` (diário, com cópia fora da máquina) e testar o restore de tempos em tempos. Ver [supabase/database/BACKUP_RESTORE.md](supabase/database/BACKUP_RESTORE.md).
- **Monitor externo** (opcional): UptimeRobot ou Better Stack apontando para `…/functions/v1/health`, esperando `200`.
