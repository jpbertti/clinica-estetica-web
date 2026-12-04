# Vellora — Avaliação geral do app

Dec 4, 2026 · @João Bertti

## Nota geral: 6,5 de 10

O Vellora é um produto muito completo para um projeto de uma pessoa só, mas ainda não está pronto para cobrar de clínicas reais. Funcionalidade e design puxam a nota para cima. Testes, operação e prontidão comercial puxam para baixo.

| Área | Nota | Por quê |
| --- | --- | --- |
| Funcionalidades | 8,5 | Agenda, prontuário, termos, fotos, caixa, comissão, fidelidade, pacotes, cobrança de mensalidade, PWA e dois idiomas. Poucos concorrentes têm tudo isso |
| Design | 7 | O `DESIGN.md`, com 14 guardas automáticas, é de nível profissional. Mas cerca de 48 telas ainda estavam no visual antigo em 25/11 |
| Segurança | 6 | As migrations de 27/11 fecharam muitas brechas. A banca de 28/11 ainda achou um caminho para ler dados de clientes de outras clínicas |
| Experiência de uso | 6 | Os fluxos principais são bons. Os problemas são o Pix duplicado, erro técnico em inglês na tela e dados perdidos ao recarregar |
| Operação | 5 | Tem migrations versionadas e CI com testes do banco. Faltam staging confirmado, e-mail próprio e monitoramento ligado |
| Testes | 4 | Os 20 testes SQL são fortes, mas a cobertura do front é de 1,21% |
| Pronto para vender | 4 | WhatsApp fictício na landing, NFS-e que não emite e nenhum termo de uso do SaaS |

Resolvendo os bloqueios de segurança e dinheiro e entregando as três integrações (NFS-e, e-mail e WhatsApp oficial), a nota sobe para perto de 8. Aí o app fica pronto para um piloto com 3 a 5 clínicas.

## O que ainda não existe

São recursos que uma clínica vai perguntar antes de assinar, ou que protegem a plataforma quando ela abrir ao público.

| Recurso | Situação no código | Por que importa |
| --- | --- | --- |
| NFS-e de verdade | A tela e a tabela existem, mas a função `emitir-nfse` não | Para clínica, costuma ser decisivo na compra |
| E-mail transacional | Nenhum provedor no código; só os e-mails padrão do Supabase Auth | Sem confirmação, recibo, fatura nem aviso de inadimplência com o seu domínio |
| WhatsApp oficial | Lembretes pela Evolution API (não oficial). O provedor da Meta existe, mas sem os templates que lembretes exigem | O número pode ser banido |
| Proração na troca de plano | O plano novo libera na hora e o preço novo só vale no próximo vencimento | Dá para usar o plano caro pagando o barato |
| Proteção contra cadastro em massa | O cadastro de clínica aceita visitante sem login e já marca o e-mail como confirmado; não há CAPTCHA | Contas falsas sem limite, cada uma com 30 dias de teste |
| Importação de dados | Não encontrada | A clínica que vem de outro sistema recadastra os clientes um por um |

## O que existe, mas está precário

Todos os itens abaixo foram achados nas auditorias e na banca, com arquivo e linha nos relatórios de origem.

| Área | Problema | Efeito para o usuário |
| --- | --- | --- |
| Caixa | O saldo esperado soma PIX e cartão como se fossem dinheiro na gaveta | O fechamento acusa falta que não existe |
| Caixa | Não há trava para um caixa aberto por clínica | Dois caixas abertos ao mesmo tempo |
| Checkout | O Pix gerado fica só na memória da tela | Recarregar a página cria uma segunda cobrança válida |
| Checkout | Os pontos de fidelidade são resgatados antes da cobrança | Cartão recusado faz a cliente perder os pontos |
| Pacotes | A promoção é aplicada mesmo vencida | Cobra o valor errado |
| Pacotes | O valor é recalculado pelo modelo atual, e não pelo contrato | O pagamento sai pré-preenchido com o valor errado |
| Pacotes | O erro da criação do contrato não é lido | A cliente acha que comprou o pacote e recebe um agendamento avulso pelo preço cheio |
| Agendamento | A equipe pode agendar qualquer pessoa da plataforma | Junto com o cadastro aberto, permite ler dados de clientes de outras clínicas |
| Mensagens de erro | O erro técnico vai cru para a tela | Aparecem "Failed to fetch", "JWT expired" e mensagens em inglês |
| Cadastro de clínica | Os passos ficam só na memória da tela | Recarregar volta ao passo 1 vazio; uma falha no login deixa a clínica órfã |
| Uploads | Os buckets públicos não filtram tipo nem tamanho | Qualquer conta envia qualquer arquivo |
| Analytics | O PostHog grava o texto do que é clicado | Nomes e telefones de clientes vão para um terceiro |
| Visual | Cerca de 48 telas fora do padrão em 25/11 | O app parece feito por partes |
| Landing | WhatsApp de vendas `5511999999999` em 25/11 | Todo botão de contato leva a lugar nenhum |

## Sugestões de melhoria

### Para corrigir primeiro

- [ ] **Bloqueios de segurança e dinheiro da banca:** cadastro de clínica com CAPTCHA e confirmação de e-mail, agendamento só com cliente da própria clínica, Pix sem duplicar, saldo do caixa só com dinheiro, um caixa aberto por clínica e proração na troca de plano
- [ ] **As três integrações que a clínica vai pedir:** NFS-e com um provedor, e-mail transacional com seu domínio e WhatsApp oficial com templates aprovados
- [ ] **Testes de comportamento nos fluxos de dinheiro:** caixa, checkout, pacotes e fidelidade, com um teste para cada bug antes da correção
- [ ] **Mensagens de erro humanas:** uma função única que traduz falta de conexão, sessão expirada e recusa do banco
- [ ] **Terminar o redesenho:** as telas fora do padrão e o cartão branco em todo o app
- [ ] **Trocar o WhatsApp fictício da landing:** antes de qualquer divulgação

### Ideias de produto

Não verifiquei se já existem no código. São recursos que costumam fazer a clínica pagar, porque trazem faturamento ou economizam tempo.

| Ideia | O que faz | Por que vende |
| --- | --- | --- |
| Clientes sumidos | Lista quem não volta há mais de 60 dias, com um botão para mandar mensagem de retorno | Traz faturamento direto para a clínica |
| Aniversariantes do mês | Lista do mês com sugestão de cupom | Campanha pronta, sem esforço |
| Baixa automática de insumos | Cada procedimento consome produtos do estoque e avisa quando um item está acabando | Evita falta de material no meio do dia |
| Avaliação no Google | Depois do atendimento, um link pede uma avaliação no perfil da clínica | Melhora a reputação local |
| Sincronização com o Google Agenda | A agenda da profissional aparece no celular dela | Menos faltas e conflitos |
| Pacote parcelado ou recorrente | Cobrança automática todo mês | Facilita vender pacotes caros |

## Plano de testes de front e verificação de padrão

**Ainda não executado.** Em 28/11 o computador estava desconectado, então nenhum teste foi escrito na pasta e nenhuma tela foi aberta no navegador. Este é o plano para quando houver acesso. Falta decidir uma coisa: só criar os testes e apontar os erros, ou também corrigir.

1. **Testes de front na pasta do projeto:**
   - Trazer os 34 testes que o testador da banca escreveu numa cópia: guard de rotas, paridade PT/EN, `MoneyInput`, CPF e máscaras, datas e caixa.
   - Acrescentar testes de tela para login, cadastro, reserva, checkout, caixa e formulários do admin.
2. **Mesmo padrão em todas as telas.** Criar guardas automáticas novas, no estilo das de `src/theme/`, para o que hoje escapa: raio fora da escala, cartão `bg-white`, `transition-all`, tabela no celular, `div` clicável sem `role` e erro cru na tela. Cada guarda lista as telas fora do padrão.
3. **Erros no front:**
   - Rodar TypeScript, lint, testes e build numa cópia com dependências de Linux.
   - Subir o app localmente e abrir as telas principais em celular e computador, procurando erros no console e telas quebradas.

Algumas guardas e alguns testes vão falhar de propósito, porque os bugs da banca e as telas fora do padrão ainda estão lá. Essa falha é a lista exata do que falta corrigir. O trabalho vai numa branch nova, sem commit.

## Base desta avaliação

Esta avaliação junta as análises da pasta feitas entre 18/11 e 28/11/2026. Mudanças no código depois de 28/11 não estão refletidas. Os detalhes, com arquivo e linha, estão nos relatórios de origem:

- [Vellora — Auditoria do projeto SaaS](https://claude.ai/artifact/PMdJ9zgUvZ1KK2UL2yZQ4u) (18/11)
- [Vellora — Auditoria completa v2 (código + design)](https://claude.ai/artifact/6VmF5R3mJkQzVBC4uhivdj) (22 a 25/11)
- [Vellora — Auditoria de segurança de aplicação (14 pontos)](https://claude.ai/artifact/Jc7teiL4vkejB5YQRecuv3) (28/11)
- [Vellora — Banca de revisão](https://claude.ai/artifact/1uXmUiF2uv4S1uWGRnQgbF) (28/11), que corrige dois pontos da auditoria de segurança
