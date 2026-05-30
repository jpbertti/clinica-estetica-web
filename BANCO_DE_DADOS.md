# Banco de Dados — Clínica Estética Web

A versão web **compartilha o MESMO backend Supabase** do app Flutter — mesmo
projeto, mesmas tabelas, mesma autenticação. Login feito no Flutter funciona
imediatamente no Web e vice-versa.

## ✅ Configuração

Copie `.env.example` para `.env` e preencha com as credenciais do seu projeto
Supabase (NUNCA commite o `.env` — já está no `.gitignore`):

```bash
VITE_SUPABASE_URL=https://SEU_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=sua-anon-key
```

> ⚠️ As credenciais reais **não devem ser versionadas**. Em produção/staging,
> configure-as como variáveis de ambiente do host (Vercel/Netlify) e como
> *repository secrets* no GitHub Actions (veja `.github/workflows/ci.yml`).

### Migrations versionadas

O schema agora é versionado em `supabase/migrations/` e aplicável com a Supabase
CLI (`supabase db push`). Veja `supabase/README.md`. Os arquivos antigos em
`database/` ficam como referência histórica.

## 🗄️ Tabelas utilizadas pelo cliente

Estas são as tabelas que **o fluxo do cliente** acessa:

| Tabela | Uso |
|--------|-----|
| `perfis` | Dados do usuário (nome, email, telefone, avatar, tipo, cargo, criado_em) |
| `servicos` | Lista de procedimentos disponíveis |
| `categorias_servicos` | Categorias para filtros |
| `pacotes_templates` | Templates de pacotes oferecidos |
| `pacote_servicos` | Quais serviços compõem cada pacote |
| `pacotes_contratados` | Pacotes que o cliente comprou |
| `agendamentos` | Reservas do cliente |
| `avaliacoes` | Estrelas + comentários do cliente |
| `notificacoes` | Avisos para o cliente |
| `promocoes` | Banners/promoções na home |
| `horarios_clinica` | Horários de funcionamento da clínica |
| `horarios_trabalho_profissional` | Horários de trabalho dos profissionais |
| `horarios_almoco_profissional` | Horários de almoço dos profissionais |
| `bloqueios_agenda` | Bloqueios de agenda (feriados, indisponibilidade) |
| `profissional_servicos` | M2M: profissional ↔ serviço |
| `profissional_pacotes` | M2M: profissional ↔ pacote |
| `vendas_produtos` | Histórico de compras de produtos (Meus Produtos) |
| `configuracoes_clinica` | Nome, endereço, WhatsApp, email, logo, mapa, taxas |

## 📦 Storage Buckets necessários

A versão web faz upload em 2 buckets do Supabase Storage:

| Bucket | Usado em | Operação |
|--------|----------|----------|
| `avaliacoes` | `AvaliarAtendimentoPage` | Upload de fotos de antes/depois |
| `avatares` | `PerfilPage` | Upload de foto de perfil (fallback: `avatars`) |

**Se algum desses buckets não existir no Supabase**, crie via Dashboard:
1. Supabase Dashboard → Storage → New bucket
2. Nome: `avaliacoes` (e `avatares`)
3. Marque como **Public** se você quiser que as URLs sejam acessíveis sem auth
4. RLS Policies: permita `insert` para `authenticated` users e `select` para `public`

## 🔐 Sessão

A autenticação web compartilha sessões com o app Flutter pois usa o **mesmo
Supabase Auth**. Login/logout em um dispositivo não afeta o outro
(sessões independentes), mas:

- Mesmo email/senha funciona em ambos
- Recuperação de senha por email vale para os dois
- Mudança de senha derruba a sessão em todos os dispositivos

## ⚙️ Funcionalidades por tela (resumo)

### 🔐 Auth (5)
- **LoginPage** — `supabase.auth.signInWithPassword`, role detection (admin/profissional/cliente)
- **CadastroPage** — `supabase.auth.signUp` com metadata (nome/telefone/tipo=cliente)
- **EsqueciSenhaPage** — `supabase.auth.resetPasswordForEmail` com redirect para `/redefinir-senha`
- **RedefinirSenhaPage** — `supabase.auth.updateUser({ password })` + verifica se é igual à anterior
- **ConfirmacaoLogoutPage** — limpa estado local + `supabase.auth.signOut()` resiliente

### 🏠 Home / Notificações (2)
- **InicioPage** — promoções, categorias, próximos agendamentos, pacotes promocionais, recomendados, busca debounce
- **NotificacoesPage** — listagem agrupada por data (Novas/Anteriores), marca como lida, diff cards para metadata.changes

### 🛍️ Catálogo (5)
- **ServicosPage** — tabs sticky (Procedimentos/Pacotes/Contato/Localização), busca, filtros (categoria + preço + ordem), mapa iframe
- **ServicoDetalhesPage** — card + detalhes + reservar
- **PacoteDetalhesPage** — card + detalhes + lista de serviços + escolher pacote
- **PacoteConfirmacaoPage** — seleciona profissional + confirma + cria contrato + vai para sessão 1
- **PacoteSessaoSelecaoPage** — lista todas as sessões do pacote (agendada/disponível/bloqueada/passada) + cancela contrato

### 📅 Agenda (9)
- **AgendaPage** — tabs Próximos/Histórico, agrupamento por data, status badges, ações condicionais (avaliar/reagendar/cancelar)
- **AgendamentoPage** — wizard com profissional + calendar + slots (calcula bloqueios/almoço/clínica/ocupação)
- **ConfirmacaoAgendamentoPage** — valida overlaps cliente+profissional, cria contrato pacote condicional, insere agendamento, notifica
- **DetalhesAgendamentoPage** — info completa + bottom sheet reagendar (respeita 24h)
- **CancelarAgendamentoPage** — motivo + comentário + notifica admins
- **AvaliarAtendimentoPage** — 1-5 estrelas + tags + comentário + upload de fotos
- **SucessoAgendamentoPage / SucessoCancelamentoPage / SucessoManterAgendamentoPage / ReagendamentoSucessoPage / AvaliacaoSucessoPage**

### 👤 Perfil (6)
- **PerfilPage** — avatar upload (storage), edição inline (nome/email/telefone), atalhos para configurações
- **MeusPacotesPage** — listagem com gradient header, progress bar, cancelar contrato
- **MeusProdutosPage** — histórico de compras com dialog de detalhes
- **HistoricoAvaliacoesPage** — minhas avaliações, editar se < 7 dias
- **AjudaSuportePage** — FAQ por categoria, WhatsApp/email, horários da clínica
- **AlterarSenhaPage** — valida senha atual via signIn, depois `updateUser({ password })`

## 🧪 Como testar

```bash
cd c:/Users/joaob/Desktop/clinica_estetica_web
npm install
npm run dev
# abre em http://localhost:5173
```

Use as **mesmas credenciais** que você usa no app Flutter — o login funciona
imediatamente. Se quiser criar um cliente novo via `/cadastro`, ele aparecerá
também no app Flutter (mesmo banco).

## 🐛 Logout

Bug do logout foi corrigido — agora o `logout()`:
1. Limpa o estado local **antes** de chamar `signOut()`
2. Trata erros do `signOut()` com try/catch (sem propagar)
3. Sempre navega para `/login` (no `finally`)
4. Bloqueia cliques duplicados durante o processo

## 🎨 Design system aplicado

- **Cores**: `#2F5E46` (verde), `#C7A36B` (dourado), `#F6F4EF` / `#F9F7F2` / `#FBF9F6` (backgrounds)
- **Tipografia**: Playfair Display (títulos), Inter (corpo)
- **Border radius**: 15-30px (cards), full (botões)
- **Sombras**: leves (`0 4-10px ... rgba(0,0,0,0.03-0.05)`)
- **Responsividade**: todos os layouts adaptam para desktop (`md:` 768px, `lg:` 1024px)
