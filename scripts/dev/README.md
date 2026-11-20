# Scripts só de desenvolvimento

Nada aqui é migration. **Nunca rode estes arquivos contra um banco com dados reais.**

| Arquivo | O que faz |
| --- | --- |
| `reset_database.sql` | Apaga o schema `public` e os usuários do Auth. Destrutivo. |
| `seed_demo.sql` | Cria 3 clínicas demo, admins, profissionais, serviços e pacotes (senha `123456`). Troque a senha do super admin antes de rodar num projeto acessível pela internet. |
| `seed_admins_demo.sql` | Garante um admin por clínica demo. |
| `seed_equipe_juliana.sql`, `seed_teste_juliana.sql` | Seeds antigos de teste. |
| `cleanup_nomes_teste.sql` | Limpa nomes de teste. |

Para rodar num projeto linkado: `npx supabase db query --linked -f scripts/dev/<arquivo>.sql`

O schema oficial fica em `supabase/migrations/`.
