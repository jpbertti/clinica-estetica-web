# Mensalidade do SaaS — `subscription-create` + `asaas-platform-webhook`

Cobrança recorrente da **mensalidade das clínicas** na **sua** conta Asaas
(plataforma). Diferente do fluxo cliente→clínica (`process-payment`), que usa a
conta Asaas de cada clínica.

## Fluxo
1. Admin da clínica abre **/admin/assinatura** → escolhe plano + ciclo
   (mensal/semestral/anual) + forma (cartão/PIX/boleto) + CPF/CNPJ.
2. `subscription-create` cria o cliente + a **assinatura recorrente** no Asaas.
   - **Cartão**: cobrança automática a cada ciclo.
   - **PIX/Boleto**: gera a 1ª fatura (retorna QR/linha) e o cliente paga; as
     próximas o Asaas gera sozinho.
3. `asaas-platform-webhook` recebe os eventos → atualiza
   `assinaturas_clinicas` (status/vencimento) e `assinaturas_faturas`, e libera/
   bloqueia o acesso (`clinicas.ativo`). Atraso → `inadimplente` + 7 dias de
   carência; depois bloqueia (via `fn_processar_assinaturas_vencidas`, cron).

## Deploy
```bash
supabase functions deploy subscription-create
supabase functions deploy asaas-platform-webhook
```

## Secrets
| Secret | Usado por | Observação |
| --- | --- | --- |
| `ASAAS_PLATFORM_API_KEY` | subscription-create | API key da **sua** conta Asaas |
| `ASAAS_PLATFORM_AMBIENTE` | subscription-create | `sandbox` ou `producao` (default sandbox) |
| `ASAAS_PLATFORM_WEBHOOK_TOKEN` | asaas-platform-webhook | mesmo token no webhook do Asaas |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | ambas | injetados pelo Supabase |

```bash
supabase secrets set ASAAS_PLATFORM_API_KEY="$aact_..." ASAAS_PLATFORM_AMBIENTE="sandbox" ASAAS_PLATFORM_WEBHOOK_TOKEN="<token>"
```

## Webhook no Asaas (conta da plataforma)
- **URL**: `https://<PROJECT_REF>.functions.supabase.co/asaas-platform-webhook`
- **Token**: o valor de `ASAAS_PLATFORM_WEBHOOK_TOKEN`
- **Eventos**: cobranças (`PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_OVERDUE`, `PAYMENT_REFUNDED`).

## Migration
As tabelas e funções da cobrança já estão em `supabase/migrations/` (e no
`supabase/database/estrutura_completa.sql` para banco novo); não há SQL avulso para rodar.
O bloqueio diário usa `pg_cron` se disponível; senão, um cron externo chama
`select public.fn_processar_assinaturas_vencidas();` com a service role (a
função não está liberada para `anon` nem `authenticated`).
