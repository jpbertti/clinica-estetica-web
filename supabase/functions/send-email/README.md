# Edge Function: `send-email`

Envia e-mail transacional pelo **Resend**. Item 5.1 do plano.

Os modelos ficam em `_shared/email/`, separados por quem recebe:

| Arquivo | Para quem |
|---|---|
| `modelos/clientes.ts` | clientes das clínicas. Remetente "<Clínica> via Lembrê" |
| `modelos/clinicas.ts` | admins das clínicas: a conta e a mensalidade do Lembrê. Remetente "Lembrê" |
| `auth.ts` | login (Supabase Auth), para todo mundo. Ver "E-mails do login" abaixo |
| `layout.ts` | o layout (logo no topo) e a formatação, comuns a todos |

## Modelos para clientes

| `modelo` | Dados (`dados`) |
|---|---|
| `boas_vindas_conta` (boas-vindas ao Lembrê) | `nome`, `linkClinicas`. Sai em nome do Lembrê, não de uma clínica |
| `boas_vindas_cliente` (boas-vindas da clínica) | `nomeCliente`, `clinica`, `linkAgendar`; opcionais `endereco`, `linkCriarSenha` (cadastrada pela equipe: o botão leva a criar a senha) |
| `agendamento_confirmado` | `nomeCliente`, `clinica`, `servico`, `inicio`, `linkAgendamentos`; opcionais `profissional`, `endereco` |
| `recibo` | `nomeCliente`, `clinica`, `descricao`, `valor`, `pagoEm`; opcionais `formaPagamento`, `linkRecibo` |

## Modelos para clínicas

| `modelo` | Dados (`dados`) |
|---|---|
| `boas_vindas` | `nome`, `clinica`, `trialAte`, `linkAcesso` |
| `fatura_assinatura` (mensalidade do Lembrê) | `nome`, `clinica`, `valor`, `vencimento`, `linkFatura`; opcional `plano` |
| `inadimplencia` (mensalidade em atraso) | `nome`, `clinica`, `valor`, `vencimento`, `bloqueioEm`, `linkFatura` |
| `trial_acabando` | `nome`, `clinica`, `trialAte`, `diasRestantes`, `linkAssinatura` |

- Datas sem hora em `AAAA-MM-DD`. Data com hora (`inicio`, `pagoEm`) em ISO; sai no fuso de São Paulo.
- `valor` em reais (número). Links só `https`.
- E-mail para a cliente sai com o nome da clínica no remetente ("Espaço Bella via Lembrê"). Use `responderPara` com o e-mail da clínica.
- Endereço `@importado.invalid` (cliente importada sem e-mail) não é enviado: volta `{ ok: true, pulado: 'endereco_importado' }`.
- `chave` vira o `Idempotency-Key` do Resend: o mesmo envio repetido em 24 h não sai em dobro. Use algo como `recibo:<id do pagamento>`.

## Quando cada e-mail sai

| Modelo | Onde | Quando |
|---|---|---|
| `boas_vindas` | `cadastrar-clinica` | logo depois de criar a conta |
| `boas_vindas_conta` | trigger `trg_email_boas_vindas_conta` em `auth.users` | a cliente cria a conta sozinha pelo app (signUp ou Google), com o e-mail confirmado. Contas criadas pela clínica, pelo cadastro de clínica ou pela importação não mandam |
| `boas_vindas_cliente` | trigger `trg_email_boas_vindas_cliente` | a equipe cadastra a cliente, ou ela aceita o pedido de vínculo. Não sai no primeiro agendamento pela página da clínica (ela já recebeu a do Lembrê) nem na importação por planilha |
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
  `{ "tarefa": "boas_vindas_conta", "usuarioId": "<uuid>" }`,
  `{ "tarefa": "boas_vindas_cliente", "clinicaId": "<uuid>", "clienteId": "<uuid>" }`,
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

## E-mails do login (Supabase Auth)

Quem envia é o próprio Supabase Auth, pelo SMTP do Resend. O HTML fica em
`supabase/templates/` e é gerado de `_shared/email/auth.ts`:

```bash
node scripts/email/gerar-modelos-auth.mts
```

Um teste falha se os arquivos ficarem diferentes do que o script gera.

| Modelo no painel | Arquivo | Assunto |
|---|---|---|
| Confirm signup | `confirmacao.html` | Confirme o seu e-mail no Lembrê |
| Reset password | `recuperacao.html` | Redefinir a sua senha do Lembrê |
| Change email address | `troca_email.html` | Confirme o seu novo e-mail no Lembrê |

O `config.toml` só vale para o Supabase local. Em produção:

1. **SMTP:** Authentication → Emails → SMTP Settings.
   - Host `smtp.resend.com`, porta `465`, usuário `resend`, senha = uma API key do Resend.
   - Remetente `naoresponda@lembre.app.br`, nome `Lembrê`.
2. **Modelos:** Authentication → Emails → Templates. Em cada um dos três, cole o assunto e o conteúdo do arquivo.
3. **Confirmação obrigatória:** Authentication → Sign In / Providers → Email → ligue "Confirm email" (item 1.2). Só depois do SMTP: o SMTP padrão do Supabase manda poucos e-mails por hora.
