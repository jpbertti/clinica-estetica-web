import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';

type Tipo = 'cliente' | 'admin' | 'profissional' | 'super_admin';

interface FakeAuth {
  ready: boolean;
  isAuthenticated: boolean;
  recoveryMode: boolean;
  mfaPendente?: boolean;
  tipo: Tipo | null;
  clinicas: number;
  clinicaAtivaId: string | null;
}

let auth: FakeAuth;

vi.mock('@/stores/auth', () => ({
  useAuth: () => ({
    ready: auth.ready,
    isAuthenticated: auth.isAuthenticated,
    recoveryMode: auth.recoveryMode,
    mfaPendente: !!auth.mfaPendente,
    isAdmin: () => auth.tipo === 'admin',
    isProfissional: () => auth.tipo === 'profissional',
    isSuperAdmin: () => auth.tipo === 'super_admin',
    clinicasAcessiveis: Array.from({ length: auth.clinicas }, (_, i) => ({ clinicaId: `c${i}` })),
    clinicaAtivaId: auth.clinicaAtivaId,
  }),
}));

import { esquecerVolta, guardarVolta, lerVolta } from '@/lib/voltaDepois';
import { RouteGuard } from './guards';

function Onde() {
  const { pathname, search } = useLocation();
  return <div data-testid="onde" data-busca={search}>{pathname}</div>;
}

/** Abre `path` protegido pelo guard e devolve onde o usuário terminou. */
function abrir(path: string) {
  cleanup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="*"
          element={
            <RouteGuard>
              <Onde />
            </RouteGuard>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  return screen.queryByTestId('onde')?.textContent ?? null;
}

function logado(tipo: Tipo, extra: Partial<FakeAuth> = {}) {
  auth = { ...auth, isAuthenticated: true, tipo, clinicas: tipo === 'cliente' ? 0 : 1, clinicaAtivaId: 'c0', ...extra };
}

beforeEach(() => {
  esquecerVolta();
  auth = { ready: true, isAuthenticated: false, recoveryMode: false, tipo: null, clinicas: 0, clinicaAtivaId: null };
});

describe('RouteGuard', () => {
  it('não mostra nada enquanto a sessão não carregou', () => {
    auth.ready = false;
    expect(abrir('/admin')).toBeNull();
  });

  it('cliente que entrou no meio da reserva volta para ela, uma vez só (T-31)', () => {
    logado('cliente');
    guardarVolta({ from: '/c/bella/agendamento' });
    expect(abrir('/login')).toBe('/c/bella/agendamento');
    expect(lerVolta()).toBeNull();
    expect(abrir('/login')).toBe('/clinicas');
  });

  it('a equipe segue para a própria área, mesmo com uma reserva guardada', () => {
    logado('admin');
    guardarVolta({ from: '/c/bella/agendamento' });
    expect(abrir('/login')).toBe('/admin');
  });

  it('visitante em área logada vai para o login', () => {
    expect(abrir('/admin')).toBe('/login');
    expect(abrir('/agenda')).toBe('/login');
    expect(abrir('/super/clinicas')).toBe('/login');
  });

  it('visitante navega nas páginas públicas', () => {
    expect(abrir('/clinicas')).toBe('/clinicas');
    expect(abrir('/c/clinica-x')).toBe('/c/clinica-x');
    expect(abrir('/lembrete/abc')).toBe('/lembrete/abc');
    expect(abrir('/retorno/parar/abc')).toBe('/retorno/parar/abc');
    expect(abrir('/orcamento/abc')).toBe('/orcamento/abc');
    expect(abrir('/pagar/abc')).toBe('/pagar/abc'); // link de pagamento: quem paga não tem login
    expect(abrir('/cadastro-clinica')).toBe('/cadastro-clinica');
  });

  it('modo de recuperação de senha força /redefinir-senha', () => {
    logado('cliente', { recoveryMode: true });
    expect(abrir('/agenda')).toBe('/redefinir-senha');
  });

  it('cliente não entra no admin, na profissional nem no super admin', () => {
    logado('cliente');
    expect(abrir('/admin')).toBe('/clinicas');
    expect(abrir('/profissional/agenda')).toBe('/clinicas');
    expect(abrir('/super/clinicas')).toBe('/clinicas');
  });

  it('profissional não entra no admin nem no super admin', () => {
    logado('profissional');
    expect(abrir('/admin/caixa')).toBe('/profissional/agenda');
    expect(abrir('/super/clinicas')).toBe('/profissional/agenda');
    expect(abrir('/profissional/agenda')).toBe('/profissional/agenda');
  });

  it('admin entra no admin e na profissional, mas não no super admin', () => {
    logado('admin');
    expect(abrir('/admin/caixa')).toBe('/admin/caixa');
    expect(abrir('/profissional/agenda')).toBe('/profissional/agenda');
    expect(abrir('/super/clinicas')).toBe('/admin');
  });

  it('super admin entra em todas as áreas', () => {
    logado('super_admin');
    expect(abrir('/super/clinicas')).toBe('/super/clinicas');
    expect(abrir('/admin')).toBe('/admin');
    expect(abrir('/profissional/agenda')).toBe('/profissional/agenda');
  });

  it('já logado em tela de login vai para a home do papel', () => {
    logado('admin');
    expect(abrir('/login')).toBe('/admin');
    logado('cliente');
    expect(abrir('/login')).toBe('/clinicas');
    logado('super_admin');
    expect(abrir('/cadastro')).toBe('/super/clinicas');
  });

  it('raiz (landing): visitante fica; quem tem login vai para a sua área', () => {
    expect(abrir('/')).toBe('/');
    logado('cliente');
    expect(abrir('/')).toBe('/clinicas');
    logado('admin');
    expect(abrir('/')).toBe('/admin');
    logado('profissional');
    expect(abrir('/')).toBe('/profissional/agenda');
    logado('super_admin');
    expect(abrir('/')).toBe('/super/clinicas');
    logado('admin', { clinicas: 2, clinicaAtivaId: null });
    expect(abrir('/')).toBe('/escolher-clinica');
  });

  it('toque num aviso sem link (/?aviso=<id>): vai para a área com o ?aviso junto', () => {
    const id = '33333333-3333-4333-8333-333333333333';
    logado('profissional');
    expect(abrir(`/?aviso=${id}`)).toBe('/profissional/agenda');
    expect(screen.getByTestId('onde').dataset.busca).toBe(`?aviso=${id}`);
    // Outra busca na raiz não passa adiante.
    expect(abrir('/?aviso=<script>&x=1')).toBe('/profissional/agenda');
    expect(screen.getByTestId('onde').dataset.busca).toBe('');
  });

  it('2FA: senha certa e falta o código, só a tela do código abre', () => {
    auth.mfaPendente = true;
    expect(abrir('/admin')).toBe('/verificar-codigo');
    expect(abrir('/login')).toBe('/verificar-codigo');
    expect(abrir('/c/clinica-x')).toBe('/verificar-codigo');
    expect(abrir('/verificar-codigo')).toBe('/verificar-codigo');
  });

  it('2FA: tela do código sem login pendente volta ao login; já logado vai para a home', () => {
    expect(abrir('/verificar-codigo')).toBe('/login');
    logado('admin');
    expect(abrir('/verificar-codigo')).toBe('/admin');
  });

  it('equipe com mais de uma clínica e nenhuma ativa escolhe a clínica primeiro', () => {
    logado('admin', { clinicas: 2, clinicaAtivaId: null });
    expect(abrir('/admin/caixa')).toBe('/escolher-clinica');
    expect(abrir('/login')).toBe('/escolher-clinica');
  });

  it('/inicio (endereço antigo): cliente logada vai para Minha agenda; visitante para a página inicial', () => {
    // Como no app: /inicio passa pelo guard; o destino não (a página inicial é pública).
    const inicio = () => {
      cleanup();
      render(
        <MemoryRouter initialEntries={['/inicio']}>
          <Routes>
            <Route path="/inicio" element={<RouteGuard><Navigate to="/" replace /></RouteGuard>} />
            <Route path="*" element={<Onde />} />
          </Routes>
        </MemoryRouter>,
      );
      return screen.queryByTestId('onde')?.textContent ?? null;
    };
    expect(inicio()).toBe('/');
    logado('cliente');
    expect(inicio()).toBe('/agenda');
    logado('admin');
    expect(inicio()).toBe('/admin');
  });
});
