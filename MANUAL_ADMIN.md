# Manual do Administrador — Sistema da Clínica Estética

Guia completo, do zero ao dia a dia: como criar a conta, configurar a clínica,
cadastrar tudo, ativar pagamento online e NFS-e, e operar agenda, caixa e relatórios.

> **Papéis no sistema**
> - **Administrador (admin):** acesso total à clínica (este manual).
> - **Profissional:** agenda, atendimentos e o que o admin liberar por permissão.
> - **Cliente:** agenda pelo app/site, paga online, vê fichas, termos, fotos e avalia.
>
> Dica: faça a **configuração inicial na ordem deste manual**. Cada passo depende do anterior.

---

## Sumário

1. [Primeiro acesso (criar conta e entrar)](#1-primeiro-acesso)
2. [Configuração inicial da clínica](#2-configuração-inicial-da-clínica)
3. [Pagamento online (gateway por clínica)](#3-pagamento-online)
4. [NFS-e (nota fiscal de serviço)](#4-nfs-e)
5. [Lembretes automáticos por WhatsApp](#5-lembretes-por-whatsapp)
6. [Cadastros base (serviços, pacotes, produtos)](#6-cadastros-base)
7. [Profissionais (cadastro, vínculos, horários, comissão, permissões)](#7-profissionais)
8. [Modelos de ficha e de termo](#8-modelos-de-ficha-e-de-termo)
9. [Promoções](#9-promoções)
10. [Operação do dia a dia](#10-operação-do-dia-a-dia)
11. [Clientes e prontuário](#11-clientes-e-prontuário)
12. [Caixa e financeiro](#12-caixa-e-financeiro)
13. [Relatórios](#13-relatórios)
14. [App do cliente, PWA, push e avaliações](#14-app-do-cliente)
15. [Conta, segurança e várias clínicas](#15-conta-e-segurança)
16. [Perguntas frequentes](#16-perguntas-frequentes)

---

## 1. Primeiro acesso

### 1.1. Criar a conta da clínica
1. Acesse a página inicial do sistema e escolha **Criar conta / Cadastrar clínica**.
2. Informe os dados do responsável (nome, e-mail, senha) e o **nome da clínica**.
3. Ao concluir, sua clínica é criada e você entra como **administrador**.
4. Você começa em **período de teste (trial)**. Um aviso no topo mostra os dias restantes.

### 1.2. Entrar (login)
- Use **e-mail e senha** cadastrados. Esqueceu a senha? Use a opção de redefinição na tela de login.

### 1.3. Visão geral da tela
- **Menu lateral (esquerda):** Dashboard, Agendamentos, Lembretes, Lista de espera, Serviços,
  Clientes, Profissionais, Produtos, Caixa, Relatórios, Configurações.
- **Topo:** seletor de clínica (se você administra mais de uma), **sino de notificações**
  (com bolinha vermelha e o número de novidades) e botão **Sair**.

---

## 2. Configuração inicial da clínica

Vá em **Configurações** (menu lateral). Faça nesta ordem:

### 2.1. Identidade e contato
Em **Configurações**:
- **Nome comercial**, **logotipo** (clique na câmera para enviar).
- **Endereço:** digite o **CEP** para preencher rua/bairro/cidade/UF automaticamente; complete o número.
- **Contato:** telefone fixo (com opção de exibir ou não ao cliente), WhatsApp e e-mail.
- **Descrição:** texto curto que o cliente vê.
- Clique em **Salvar**.

### 2.2. Detalhes da clínica
Atalho **Configurações → Detalhes da clínica**: textos "Sobre", comodidades, formas de
pagamento exibidas ao cliente e redes sociais.

### 2.3. Horários de funcionamento
Atalho **Configurações → Horários de funcionamento** (ou menu **Caixa**? não — fica em
Configurações): defina os dias/horários de abertura e bloqueios da clínica. Isso limita os
horários que aparecem para agendamento.

### 2.4. Taxas financeiras
Atalho **Configurações → Taxas financeiras**: cadastre as taxas de cartão (crédito/débito),
PIX e o **desconto máximo** permitido nos pagamentos. Esse desconto máximo é respeitado na
hora de lançar pagamentos no caixa.

---

## 3. Pagamento online

> **Modelo adotado:** cada clínica usa a **própria conta** no gateway (Asaas, Pagar.me,
> Mercado Pago ou Stripe). O dinheiro cai **direto na conta da clínica** — a plataforma não
> intermedia o valor. A chave de API fica protegida (somente o admin da clínica a acessa).

### 3.1. Pré-requisito: ter conta no gateway
1. Crie uma conta no provedor de sua preferência (recomendado no Brasil: **Asaas** ou
   **Pagar.me** — aceitam Pix e cartão).
2. No painel do provedor, gere a **chave de API (token secreto)** e, se houver, a **chave pública**.

### 3.2. Configurar no sistema
Vá em **Configurações → Pagamentos online**:
1. Marque **Pagamento online ativo**.
2. Escolha o **Provedor (gateway)**.
3. Selecione o **Ambiente**: `Sandbox` (teste, sem cobrança real) ou `Produção`.
4. Cole a **Chave de API (secret)** e, se tiver, a **Chave pública**.
5. Marque os **meios aceitos**: PIX e/ou Cartão de crédito.
6. (Opcional) **Permitir pagamento de sinal** e defina o **percentual** (ex.: 50%).
   - Com isso o cliente pode escolher pagar só o sinal agora e o **restante na clínica**.
7. Clique em **Salvar**.

### 3.3. Como o cliente paga
- Após confirmar o agendamento, o cliente vê duas opções: **Pagar na clínica** ou **Pagar online**.
- No **Pagar online** (checkout): escolhe Pix ou cartão e, se ativado, **Sinal x Valor total**.
- Pagamento **total** → o atendimento já aparece como **Pago** (na agenda do cliente e nos detalhes).
- Pagamento de **sinal** → aparece **Sinal pago** e o restante é cobrado na clínica.

> **Importante:** o pagamento online **não passa pelo caixa físico** (cai direto no gateway).
> Por isso ele aparece nos **relatórios** (faturamento por data), mas **não** no fechamento do
> caixa do dia — o que é o comportamento contábil correto.

---

## 4. NFS-e

Atalho **Configurações → NFS-e (nota fiscal)**:
1. Ative a emissão e escolha o **provedor** (Focus NFe, NFe.io, eNotas ou Manual).
2. Selecione o **ambiente**: Homologação (teste) ou Produção.
3. Preencha **razão social, CNPJ, inscrição municipal, regime tributário, código do serviço
   (LC 116) e alíquota de ISS**, além da **descrição padrão** do serviço.
4. Salve. As notas emitidas aparecem na lista **Notas emitidas** com status e link do PDF.

> A emissão automática depende da função de emissão do provedor (configurada em produção pelo
> responsável técnico). No modo **Homologação** as notas são de teste.

---

## 5. Lembretes por WhatsApp

Menu **Lembretes**:
- Configure por clínica **quando** enviar (ex.: 24h antes), o **texto** do lembrete e o número.
- O lembrete pode incluir um **link de confirmação** para o cliente Confirmar / Cancelar /
  Falar com a atendente — reduz faltas (no-show).

> O envio real depende da função de mensagens estar implantada em produção (provedor de
> WhatsApp configurado pelo responsável técnico).

---

## 6. Cadastros base

### 6.1. Serviços (procedimentos)
Menu **Serviços**:
1. **Novo procedimento**: nome, descrição, **duração (min)**, **preço** (e preço promocional, se houver), imagem e categoria.
2. Salve. O serviço passa a aparecer para agendamento.
3. Para editar/inativar, abra o serviço na lista.

### 6.2. Pacotes
**Serviços → Pacotes** (Gerenciador de pacotes):
1. **Novo pacote**: título, imagem, **serviços incluídos**, **quantidade de sessões** e **valor total**.
2. A **comissão do pacote** segue a comissão do profissional (definida no cadastro do profissional).
3. O cliente contrata o pacote ao agendar; o pagamento do pacote é **cobrança única**
   (veja [Caixa](#12-caixa-e-financeiro) → pagamento de pacote).

### 6.3. Produtos
Menu **Produtos**:
1. **Novo produto**: nome, preço, **estoque**, comissão (se aplicável) e imagem.
2. A venda de produtos é registrada no caixa/atendimento e baixa o estoque automaticamente.

---

## 7. Profissionais

Menu **Profissionais**:

### 7.1. Cadastrar
1. **Novo profissional**: nome, contato, cargo/especialidade, foto e **percentual de comissão**
   (de atendimentos). Campos obrigatórios em vermelho são validados ao salvar.
2. Salve.

### 7.2. Vincular serviços e pacotes
- Em cada profissional, use **Vincular serviços** e **Vincular pacotes** para definir o que
  ele atende. Só serviços vinculados aparecem na agenda dele.

### 7.3. Horários de trabalho e almoço
- **Horários de trabalho:** dias e faixas em que o profissional atende.
- **Horário de almoço:** intervalos bloqueados por dia. Dias com a **clínica fechada**
  aparecem como "Clínica fechada".

### 7.4. Comissão
- A comissão do profissional é definida **no cadastro dele** (percentual de atendimentos).
  Pacotes e produtos usam essa configuração — não há comissão separada por pacote.

### 7.5. Permissões do profissional
No **Editar profissional**, card **Permissões do profissional**, você libera por clínica:
- **Caixa** (abrir/fechar/sangria/entradas)
- **Clientes** (cadastrar/editar)
- **Vender produtos**
- **Lista de espera**

> As permissões valem de verdade (são aplicadas também no servidor). Sem a permissão, a área
> fica oculta para o profissional. Admin sempre tem tudo.

---

## 8. Modelos de ficha e de termo

### 8.1. Modelos de ficha (anamnese)
**Configurações → Modelos de ficha** (ou menu de modelos):
- Crie modelos próprios (seções, campos de vários tipos, quem preenche: cliente ou profissional).
- Há **modelos-semente** (Facial/Corporal) prontos para copiar e editar.
- Modelos ficam categorizados em **Clínica**, **Meus modelos** e **De outros profissionais**
  (estes só podem ser **copiados**, não editados).
- A ficha preenchida guarda um **snapshot** do modelo — editar o modelo **não** altera fichas antigas.

### 8.2. Modelos de termo (consentimento)
**Configurações → Modelos de termo**:
- Crie/edite termos. Na coleta, o cliente **assina na tela** (no aparelho da clínica).
- O termo assinado é **imutável** (texto + assinatura salvos) e pode ser impresso em A4.

---

## 9. Promoções

Atalho **Configurações → Promoções**: cadastre banners e ofertas exibidos ao cliente.

---

## 10. Operação do dia a dia

### 10.1. Dashboard e notificações
- **Dashboard:** indicadores do dia (faturamento, atendimentos, avaliações, novos clientes).
  Clique nos cards para ver detalhes.
- **Sino (topo):** abre as **Atividades/Notificações**. A bolinha vermelha mostra o número de
  novidades. Clique em uma notificação para ver os detalhes; use **Marcar todas como lidas**.

### 10.2. Agendamentos
Menu **Agendamentos**:
- Visualize por dia/semana/mês. **Novo agendamento**: escolha cliente, profissional, serviço/pacote, data e horário.
- No menu de **ações (⋮)** de cada agendamento: **Alterar status**, **Reagendar**, **Trocar
  profissional**, **Lançar pagamento**, **Nova ficha**, **Coletar termo**, **Nova foto**,
  **Imprimir recibo**, **NFS-e** e **Ver dados do cliente**.
- O sistema evita conflitos de horário (do cliente e do profissional).

### 10.3. Lista de espera
Menu **Lista de espera**:
- Adicione clientes aguardando vaga (com preferência de dia/horário).
- Quando abrir um horário, use **Encaixar** — o cliente é notificado e você é levado ao novo agendamento.

---

## 11. Clientes e prontuário

Menu **Clientes**:
- **Novo cliente** ou abra um cliente para ver o **detalhe**.
- No detalhe do cliente há abas:
  - **Prontuário / Fichas de anamnese** (criar, preencher, imprimir em A4).
  - **Termos** de consentimento assinados.
  - **Fotos antes/depois** (álbum por sessão; imagens em bucket privado, abertas por link seguro).
  - **Pacotes** do cliente (incl. **Receber pagamento** do pacote — cobrança única).
  - **Avaliações** do cliente.
- O cliente também acessa fichas, termos e fotos pelo próprio app.

---

## 12. Caixa e financeiro

Menu **Caixa**:

### 12.1. Abrir e operar o caixa
1. **Abrir caixa** (informe o valor inicial, se aplicável).
2. Durante o dia: **Sangria** (retirada), **Entrada** (reforço) e **lançamento de pagamentos**
   dos atendimentos/produtos.
3. **Fechar caixa** ao final — confira os valores.

### 12.2. Lançar pagamento de um atendimento
- Pelo agendamento (ação **Lançar pagamento**) ou pelo caixa: escolha **forma de pagamento**,
  **parcelas** (no crédito), **desconto** (até o máximo configurado, com motivo) e confirme.
- O pagamento entra no caixa aberto e gera a comissão do profissional automaticamente.

### 12.3. Pagamento de pacote (cobrança única)
- No detalhe do cliente → aba **Pacotes** → **Receber pagamento**: lança **uma** entrada no
  caixa e marca todas as sessões como pagas, distribuindo a comissão por sessão concluída.

### 12.4. Pagamentos online x caixa
- Pagamentos feitos **online pelo cliente** não entram no caixa físico (caem no gateway), mas
  contam no **faturamento** dos relatórios. Veja a separação em [Relatórios](#13-relatórios).

### 12.5. Histórico de caixa
- **Caixa → Histórico:** lista de caixas fechados, com o **nome do operador** que realizou.

---

## 13. Relatórios

Menu **Relatórios**: visão consolidada + relatórios detalhados por área.

### 13.1. Categorias
- **Financeiro** (receita, descontos, ticket médio, evolução, por profissional/serviço/forma de pagamento e **por origem: online x presencial**).
- **Comissões de atendimentos** e **Comissões de produtos** (por profissional e %).
- **Performance operacional** (cancelamentos, no-show, ocupação).
- **Horário de pico** (por hora e por dia da semana).
- **Clientes** (novos, recorrentes, retenção).
- **Vendas de produtos** e **Vendas de serviços**.

### 13.2. Filtros e exportação
- **Período:** mês atual, anteriores ou personalizado.
- **Comissões:** filtro **por profissional** (ou todos).
- **Exportar CSV** (abre no Excel) e **Exportar PDF** (documento A4 com logo, período, KPIs e
  tabelas). As comissões têm o **Fechamento (PDF)** por profissional/período.

---

## 14. App do cliente

- **Agendamento online** pelo site/app da clínica (link público por clínica).
- **Pagamento online** (Pix/cartão), com opção de **sinal** se a clínica permitir.
- **PWA:** o cliente pode **instalar o app** pelo Perfil e **ativar notificações push**.
- **Avaliação pós-atendimento:** o cliente avalia (estrelas + comentário); aparece nos
  relatórios e no detalhe do cliente. Janela de edição de 7 dias.
- **Lembretes** com link de confirmação reduzem faltas.

---

## 15. Conta e segurança

- **Alterar senha:** atalho em Configurações / Perfil.
- **Sair:** botão no topo (vermelho).
- **Várias clínicas:** se você administra mais de uma, use o **seletor de clínica** no topo —
  todos os dados (agenda, caixa, relatórios) seguem a clínica ativa.
- **Privacidade:** fotos antes/depois ficam em armazenamento **privado**, abertas só por link
  temporário; termos assinados são imutáveis.

---

## 16. Perguntas frequentes

**Não aparece a opção de pagar online para o cliente.**
Verifique em **Configurações → Pagamentos online** se está **ativo**, se há **chave de API** e
ao menos um **meio** (Pix/cartão) habilitado. Online só é oferecido para serviços avulsos com
preço (pacotes são pagos no contrato).

**O pagamento online não apareceu no caixa.**
É esperado: pagamento online cai no gateway, não no caixa físico. Ele aparece no **Relatório
Financeiro** (inclusive na linha **Recebido online**).

**O cliente pagou só o sinal. E o resto?**
O restante é cobrado **na clínica**, no atendimento. Em Detalhes do agendamento aparece
"Sinal pago" e o valor restante.

**Um profissional não vê o Caixa / Clientes / Produtos.**
Libere em **Editar profissional → Permissões do profissional**.

**Editei um modelo de ficha. As fichas antigas mudaram?**
Não. Cada ficha guarda um snapshot do modelo no momento do preenchimento.

**Os horários não aparecem para agendar.**
Confira os **Horários de funcionamento** da clínica e os **Horários de trabalho** do
profissional (e se o serviço está **vinculado** a ele).

---

> Dúvidas técnicas de implantação (gateway real, NFS-e em produção, push, lembretes) são
> tratadas no checklist de produção mantido pela equipe técnica.
