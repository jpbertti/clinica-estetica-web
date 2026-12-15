// Guardas e layouts das áreas com login. Ficam num pedaço à parte (o
// routes/index.tsx os importa por import()), porque trazem a loja de login e o
// cliente Supabase, que a landing não precisa na primeira carga (auditoria
// 12/12, 10.26).
export { RouteGuard } from './guards';
export { PermissaoGuard } from '@/components/common/PermissaoGuard';
export { UsuarioShell } from '@/components/layouts/UsuarioShell';
export { AdminShell } from '@/components/layouts/AdminShell';
export { ProfissionalShell } from '@/components/layouts/ProfissionalShell';
export { SuperAdminShell } from '@/components/layouts/SuperAdminShell';
