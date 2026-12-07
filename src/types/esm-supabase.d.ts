// As Edge Functions (Deno) importam o supabase-js por URL. Os testes do app
// importam os handlers delas, e o tsc não baixa URL: este módulo aponta o
// mesmo endereço para o pacote npm já instalado. Só tipos.
declare module 'https://esm.sh/@supabase/supabase-js@2.45.4' {
  export * from '@supabase/supabase-js';
}
