# send-whatsapp-reminders

Motor dos **lembretes automáticos de agendamento** via WhatsApp. Roda por cron,
varre as clínicas com lembretes ativos e dispara as mensagens da janela.

## Como funciona

```
cron (1x/hora) ──► Edge Function ──► para cada clínica com lembretes ativos:
                                       acha agendamentos em [agora + antecedência]
                                       monta a msg a partir do template
                                       adapter.send()  (simulado | evolution | meta)
                                       grava em lembretes_log (dedupe)
```

- **Número central da plataforma**: as credenciais do provedor são envs globais
  da função (Supabase secrets), não por clínica. Cada clínica só controla
  *liga/desliga*, *antecedência* e *texto* (tabela `lembretes_config`).
- **Dedupe**: `lembretes_log` tem `UNIQUE(agendamento_id)` — cada agendamento
  recebe no máximo 1 lembrete.
- **Infra agnóstica**: o provedor default é `simulado` — não envia nada, só
  registra no log (`status = 'simulado'`). Você valida tudo sem custo nem risco.

## Pré-requisitos

Rodar as migrations:
- `supabase/migrations/0002_lembretes_whatsapp.sql` — cria `lembretes_config` e `lembretes_log`.
- `supabase/migrations/0003_lembretes_confirmacao.sql` — adiciona `acao_token` aos
  agendamentos e as RPCs públicas usadas pela página de confirmação/cancelamento.

## Confirmação/cancelamento pelo link ({{link}})

O template aceita o placeholder `{{link}}`. No envio, ele vira uma URL do tipo
`{APP_BASE_URL}/lembrete/<token>`. O cliente abre essa página (sem login), vê os
dados do agendamento e tem 3 ações: **Confirmar**, **Falar com atendente**
(abre wa.me da clínica) e **Cancelar**.

> A ação NUNCA acontece ao abrir o link (o WhatsApp faz prefetch de URLs) — só
> quando o cliente toca no botão, que chama a RPC `agendamento_acao_token`.

Para o link funcionar, configure a URL base do app:

```bash
supabase secrets set APP_BASE_URL=https://app.suaclinica.com
```

Sem `APP_BASE_URL`, o `{{link}}` sai vazio (o resto do lembrete funciona normal).

## Adapters (env `WHATSAPP_PROVIDER`)

| Valor        | Provedor                | Envs necessárias                                            |
|--------------|-------------------------|------------------------------------------------------------|
| `simulado`   | Teste (default)         | nenhuma                                                     |
| `evolution`  | Evolution API (QR code) | `EVOLUTION_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE`  |
| `meta`       | WhatsApp Cloud (oficial)| `META_TOKEN`, `META_PHONE_ID` *(template p/ envio >24h: TODO)* |

Trocar de provedor = trocar a env. Nenhuma mudança de código.

## Deploy

```bash
# 1. Login e link do projeto
supabase login
supabase link --project-ref <SEU_PROJECT_REF>

# 2. Deploy da função
supabase functions deploy send-whatsapp-reminders

# 3. Secrets (proteção + provedor)
supabase secrets set CRON_SECRET="$(openssl rand -hex 32)"
supabase secrets set WHATSAPP_PROVIDER=simulado
# quando for pra produção real, ex Evolution:
# supabase secrets set WHATSAPP_PROVIDER=evolution \
#   EVOLUTION_URL=https://... EVOLUTION_API_KEY=... EVOLUTION_INSTANCE=...
```

> `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` são injetadas automaticamente
> pela plataforma — não precisa setar.

## Agendar o cron (pg_cron + pg_net)

No SQL Editor do Supabase (uma vez):

```sql
-- Habilita extensões (se ainda não)
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Roda de hora em hora
select cron.schedule(
  'whatsapp-reminders-hourly',
  '0 * * * *',
  $$
  select net.http_post(
    url     := 'https://<SEU_PROJECT_REF>.functions.supabase.co/send-whatsapp-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '<MESMO_VALOR_DO_CRON_SECRET>'
    ),
    body    := '{}'::jsonb
  );
  $$
);
```

> A largura da janela de busca casa com o intervalo do cron via
> `REMINDER_WINDOW_MINUTES` (default 60). Se mudar o cron para outro intervalo,
> ajuste essa env.

## Teste manual

```bash
curl -X POST 'https://<REF>.functions.supabase.co/send-whatsapp-reminders' \
  -H 'x-cron-secret: <CRON_SECRET>'
# retorna um resumo: { provider, clinicas, candidatos, enviados, simulados, ... }
```

Com `WHATSAPP_PROVIDER=simulado`, veja os "envios" em `lembretes_log`
(`status = 'simulado'`) e no histórico da tela **Admin → Lembretes**.
