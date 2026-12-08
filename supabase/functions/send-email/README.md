# Edge Function: `send-email`

Envia e-mail transacional pelo **Resend**, a partir de um dos modelos de
`_shared/email/modelos.ts`. Item 5.1 do plano.

## Modelos

| `modelo` | Para quem | Dados (`dados`) |
|---|---|---|
| `boas_vindas` | admin que cadastrou a clínica | `nome`, `clinica`, `trialAte`, `linkAcesso` |
| `agendamento_confirmado` | cliente da clínica | `nomeCliente`, `clinica`, `servico`, `inicio`, `linkAgendamentos`; opcionais `profissional`, `endereco` |
| `recibo` | cliente da clínica | `nomeCliente`, `clinica`, `descricao`, `valor`, `pagoEm`; opcionais `formaPagamento`, `linkRecibo` |
| `fatura_assinatura` | admin da clínica | `nome`, `clinica`, `valor`, `vencimento`, `linkFatura`; opcional `plano` |
| `inadimplencia` | admin da clínica | `nome`, `clinica`, `valor`, `vencimento`, `bloqueioEm`, `linkFatura` |
| `trial_acabando` | admin da clínica | `nome`, `clinica`, `trialAte`, `diasRestantes`, `linkAssinatura` |

- Datas sem hora em `AAAA-MM-DD`. Data com hora (`inicio`, `pagoEm`) em ISO; sai no fuso de São Paulo.
- `valor` em reais (número). Links só `https`.
- E-mail para a cliente sai com o nome da clínica no remetente ("Espaço Bella via Lembrê"). Use `responderPara` com o e-mail da clínica.
- Endereço `@importado.invalid` (cliente importada sem e-mail) não é enviado: volta `{ ok: true, pulado: 'endereco_importado' }`.
- `chave` vira o `Idempotency-Key` do Resend: o mesmo envio repetido em 24 h não sai em dobro. Use algo como `recibo:<id do pagamento>`.

## Quando cada e-mail sai

| Modelo | Onde | Quando |
|---|---|---|
| `boas_vindas` | `cadastrar-clinica` | logo depois de criar a conta |
| `fatura_assinatura` | `asaas-platform-webhook` | a cobrança da mensalidade chega pela primeira vez, pendente e fora do cartão |
| `inadimplencia` | `asaas-platform-webhook` | a mensalidade vence (com a data do bloqueio) |
| `recibo` | `asaas-webhook` | a primeira confirmação de um pagamento online da cliente |
| `agendamento_confirmado` | trigger `trg_email_agendamento_confirmado` | o status vira `confirmado`, ou o horário muda já confirmado, num horário futuro |
| `trial_acabando` | cron `email_trial_acabando` (09:00 de Brasília) | faltam 3 ou 1 dia para o fim do teste, e a clínica ainda não escolheu plano |

O e-mail é um aviso a mais: sem `RESEND_API_KEY` ou com erro no Resend, o
cadastro, o webhook ou o agendamento seguem iguais, e o erro fica no log.

## De onde chamar

- **De outra Edge Function:** use `avisarPorEmail` ou `avisarAdmins` de `_shared/email/servidor.ts`, sem passar por HTTP.
- **Do banco:** `public.invoke_edge_function('send-email', ...)` com uma tarefa:
  `{ "tarefa": "agendamento_confirmado", "agendamentoId": "<uuid>" }` ou `{ "tarefa": "trial_acabando" }`.
  A função lê os dados de novo no banco e responde `{ ok, enviados, pulados, falhas }`.
- **Teste manual:** `POST` com `Authorization: Bearer <service_role>`.

```bash
curl -X POST 'https://<PROJECT_REF>.supabase.co/functions/v1/send-email' \
  -H "Authorization: Bearer <SERVICE_ROLE_KEY>" \
  -H 'Content-Type: application/json' \
  -d '{"para":"voce@exemplo.com","modelo":"boas_vindas","dados":{"nome":"Ana","clinica":"Espaço Bella","trialAte":"2027-01-07","linkAcesso":"https://lembre.app.br/login"}}'
```

Respostas: `200 { ok: true, id }`, `400 { ok: false, code }` (pedido inválido; em
`dados_invalidos` vem o `campo`), `401` sem chave, `502` erro do Resend (o
detalhe fica no log da função), `503` sem `RESEND_API_KEY`.

## Configuração

1. **Domínio no Resend:** `lembre.app.br`, região São Paulo. Registros no DNS do registro.br:

   | Tipo | Nome | Valor |
   |---|---|---|
   | TXT | `resend._domainkey` | a chave DKIM que o Resend mostra (`p=MIGf...`) |
   | CNAME | `send` | `send.forge.rmta.net` |
   | CNAME | `rsend` | `rsend-sae1.forge.rmta.net` |
   | TXT | `_dmarc` | `v=DMARC1; p=none;` (começa em `none`; depois de algumas semanas sem falha, `quarantine`) |

2. **Secrets da função** (você digita a chave):

   ```bash
   supabase secrets set RESEND_API_KEY="re_..." --project-ref hbvhrnapsfgvbiiiecgd
   ```

   Opcionais: `EMAIL_REMETENTE` (padrão `naoresponda@lembre.app.br`) e `APP_URL`
   (padrão `https://lembre.app.br`, usado nos botões dos e-mails).

3. **Deploy:** pelo `deploy.yml` (Actions → deploy → `confirmacao=PRODUCAO`).
