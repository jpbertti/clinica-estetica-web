# Gateway de pagamento (Asaas) — `process-payment` + `asaas-webhook`

Integração de pagamento online real com o **Asaas** (PIX e cartão de crédito).
A chave de API é **por clínica** (`pagamentos_config.chave_api`) — multi-tenant.

## Fluxo

1. Cliente conclui o agendamento → tela de checkout.
2. Frontend chama `process-payment` (JWT do cliente).
   - **PIX**: cria a cobrança e retorna QR + copia-e-cola. O agendamento fica
     pendente; o cliente paga no banco; o Asaas chama `asaas-webhook` e aí o
     agendamento é marcado como pago. O frontend faz polling em
     `pagamentos_transacoes` até `status='confirmado'`.
   - **Cartão**: confirma sincronamente; em sucesso já marca o agendamento pago.
3. O valor é **recalculado no servidor** (não confia no client).

Se a clínica não tiver `pagamentos_config` com `ativo=true`, `provedor='asaas'` e
`chave_api`, a função retorna `gateway_not_configured` e o frontend cai no fluxo
**simulado** (comportamento anterior) — por isso é "pronto-para-plugar".

## Deploy

```bash
supabase functions deploy process-payment
supabase functions deploy asaas-webhook
```

## Secrets (Supabase → Edge Functions → Secrets)

| Secret | Usado por | Observação |
| --- | --- | --- |
| `SUPABASE_URL` | ambas | injetado pelo Supabase |
| `SUPABASE_ANON_KEY` | process-payment | valida o JWT do cliente |
| `SUPABASE_SERVICE_ROLE_KEY` | ambas | escreve ignorando RLS |
| `ASAAS_WEBHOOK_TOKEN` | asaas-webhook | mesmo token configurado no painel do Asaas |

> A chave de API do Asaas **não** é um secret global: cada clínica salva a sua em
> Configurações → Pagamentos (`pagamentos_config.chave_api`).

## Configurar o webhook no Asaas

Painel Asaas → Integrações → Webhooks:

- **URL**: `https://<PROJECT_REF>.functions.supabase.co/asaas-webhook`
- **Token de autenticação**: o mesmo valor de `ASAAS_WEBHOOK_TOKEN`
- **Eventos**: pagamentos (`PAYMENT_RECEIVED`, `PAYMENT_CONFIRMED`,
  `PAYMENT_OVERDUE`, `PAYMENT_REFUNDED`, …).

## CPF do cliente

O Asaas exige **CPF/CNPJ** para criar o cliente. O CPF é coletado **uma única
vez** no checkout online (modal `CpfModal`) e salvo em `perfis.cpf` (coluna já criada
pelas migrations de `supabase/migrations/`). A função usa `perfis.cpf` (ou o `cpf` do
body como fallback) e retorna `cpf_required` se não houver — mas o frontend já
garante o CPF antes de chegar ao checkout.
