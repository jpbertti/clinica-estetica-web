# Testes de ponta a ponta

O job **Testes de ponta a ponta** do CI (`.github/workflows/ci.yml`) testa o app compilado contra o Supabase local: banco, Auth e Edge Functions. O navegador é o Chrome do runner. O job não toca na produção.

| Fluxo | O que prova |
| --- | --- |
| Cadastro de clínica | O CAPTCHA (chave de teste do Turnstile) passa. A clínica é criada no servidor. O dono só entra depois de abrir o link de confirmação, e a senha do cadastro vale. |
| Reserva com pagamento Pix | A cliente reserva, paga por Pix e recebe a tela de sucesso. O Asaas falso recebe a cobrança, e o webhook chega com o token de teste da clínica. O agendamento fica pago. |
| Caixa | O admin abre o caixa e recebe um atendimento em dinheiro pela ficha da cliente. O caixa fecha sem diferença. |

## Arquivos

- `fluxos.mjs`: os três fluxos, com Playwright (`playwright-core`). Quando um fluxo falha, o print da tela vai para o artefato `e2e-resultados`. Os dados são fictícios.
- `asaas-falso.mjs`: responde no lugar do sandbox do Asaas.
  - As funções o encontram por `ASAAS_SANDBOX_URL_TESTE`, definida em `funcoes.env`.
  - Em produção, essa variável não existe.
- `preparar.sql`: roda depois do seed demo.
  - Abre a clínica `bella-estetica` todos os dias, das 06h às 23h.
  - Liga o pagamento online com a chave e o token de teste.
- `funcoes.env`: variáveis das funções no CI.
  - A chave secreta de teste do Turnstile, que é pública e sempre passa.
  - O endereço do Asaas falso.

## Rodar de novo um fluxo

O script aceita um trecho do nome do fluxo, por exemplo `node e2e/fluxos.mjs caixa`. Ele precisa do Supabase local com o seed e o preparo, do Asaas falso, das funções servidas e do app em `http://127.0.0.1:3000`. Os passos estão no job do CI.
