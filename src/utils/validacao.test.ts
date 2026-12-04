// Fase 2, item 2.16 (Banca 28/11, C7): e-mail validado antes de ir ao Auth.
// O cadastro só conferia se havia "@": "maria@", "@x.com" e "maria@gmail"
// passavam e voltavam com um erro em inglês do Supabase.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { emailValido } from './validacao';

describe('emailValido', () => {
  it.each([
    'maria@gmail.com',
    'maria.souza+promo@clinica.com.br',
    '  ana@x.io  ',
    'JOAO@EMPRESA.COM',
  ])('aceita %s', (e) => expect(emailValido(e)).toBe(true));

  it.each([
    '',
    'maria',
    'maria@',
    '@gmail.com',
    'maria@gmail',
    'maria@gmail.',
    'maria @gmail.com',
    'maria@@gmail.com',
    'maria@gmail..com',
    'maria.@gmail.com',
    '.maria@gmail.com',
    'maria@gmail.c',
    `${'a'.repeat(250)}@x.com`,
  ])('recusa %s', (e) => expect(emailValido(e)).toBe(false));
});

describe('os formulários usam emailValido', () => {
  it.each([
    'src/pages/auth/CadastroPage.tsx',
    'src/pages/auth/LoginPage.tsx',
    'src/pages/auth/EsqueciSenhaPage.tsx',
    'src/pages/auth/CadastroClinicaPage.tsx',
    'src/pages/usuario/perfil/PerfilPage.tsx',
    'src/pages/profissional/perfil/ProfissionalPerfilPage.tsx',
    'src/pages/admin/clientes/AdminAddClientePage.tsx',
  ])('%s', (arquivo) => {
    const src = readFileSync(join(process.cwd(), arquivo), 'utf8');
    expect(src).toMatch(/emailValido\(/);
    expect(src).not.toMatch(/includes\('@'\)/);
  });
});
