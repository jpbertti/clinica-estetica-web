# Edge Function: `send-push`

Entrega notificações **Web Push** (PWA) aos dispositivos inscritos de um usuário.
Lê as inscrições de `push_subscriptions` (service_role) e envia o payload via VAPID.

## 1. Gerar as chaves VAPID (uma vez)

```bash
npx web-push generate-vapid-keys
```

Saída:

```
Public Key:  BNc...   (base64url)
Private Key: x9Z...   (base64url)
```

- A **pública** vai no front, em `VITE_VAPID_PUBLIC_KEY` (arquivo `.env` / variável do host).
- A **privada** vai nas **secrets** desta função (nunca no front, nunca commitada).

> A pública do front e a privada da função têm que ser **do mesmo par**.

## 2. Configurar as secrets da função

```bash
supabase secrets set \
  VAPID_PUBLIC_KEY="BNc..." \
  VAPID_PRIVATE_KEY="x9Z..." \
  VAPID_SUBJECT="mailto:contato@suaclinica.com.br"
```

`SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` já existem no ambiente da função.
Opcional: `CRON_SECRET` para invocar via header `x-cron-secret` em vez do service_role.

## 3. Deploy

```bash
supabase functions deploy send-push
```

## 4. Disparo automático (trigger do banco)

A migration `0013_push_subscriptions.sql` cria o trigger `trg_notificacao_push`,
que chama esta função (via `pg_net`) a cada nova linha em `notificacoes`. Para
ativar, habilite a extensão `pg_net` e configure (uma vez, como admin do projeto):

```sql
create extension if not exists pg_net;
alter database postgres set app.settings.functions_url    = 'https://<PROJECT_REF>.functions.supabase.co';
alter database postgres set app.settings.service_role_key = '<SERVICE_ROLE_KEY>';
```

Sem essa configuração, o trigger é inofensivo (engole a exceção) e o app segue
criando notificações normalmente — só não dispara o push automático.

## 5. Teste manual

```bash
curl -X POST 'https://<PROJECT_REF>.functions.supabase.co/send-push' \
  -H "Authorization: Bearer <SERVICE_ROLE_KEY>" \
  -H 'Content-Type: application/json' \
  -d '{"userId":"<UUID>","title":"Olá!","body":"Push de teste","url":"/"}'
```

Resposta: `{ inscricoes, enviados, removidos, falhas }`. Inscrições expiradas
(HTTP 404/410) são removidas automaticamente.

## Payload aceito

| Campo     | Tipo       | Obrigatório | Descrição                              |
|-----------|------------|-------------|----------------------------------------|
| `userId`  | string     | um dos dois | UUID do destinatário                   |
| `userIds` | string[]   | um dos dois | Vários destinatários                   |
| `title`   | string     | não         | Título (default "Clínica Estética")    |
| `body`    | string     | não         | Texto da notificação                   |
| `url`     | string     | não         | Rota aberta ao clicar (default `/`)    |
