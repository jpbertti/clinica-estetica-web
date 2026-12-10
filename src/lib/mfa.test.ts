// Verificação em duas etapas (TOTP, Google Authenticator): o que o app pede ao
// Supabase Auth para ligar, conferir e desligar.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mfa = vi.hoisted(() => ({
  listFactors: vi.fn(),
  getAuthenticatorAssuranceLevel: vi.fn(),
  enroll: vi.fn(),
  unenroll: vi.fn(),
  challengeAndVerify: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { mfa } } }));

import { qrSeguro, codigoValido, confirmarCadastro, desativar, fatorAtivo, iniciarCadastro, precisaCodigo, verificarCodigo } from './mfa';

const fatores = (...lista: Array<{ id: string; status: string }>) => ({
  data: {
    all: lista.map((f) => ({ ...f, factor_type: 'totp' })),
    totp: lista.filter((f) => f.status === 'verified').map((f) => ({ ...f, factor_type: 'totp' })),
  },
  error: null,
});

beforeEach(() => {
  Object.values(mfa).forEach((f) => f.mockReset());
  mfa.unenroll.mockResolvedValue({ error: null });
  mfa.challengeAndVerify.mockResolvedValue({ error: null });
});

describe('fatorAtivo', () => {
  it('só conta o fator confirmado', async () => {
    mfa.listFactors.mockResolvedValue(fatores({ id: 'f1', status: 'unverified' }));
    expect(await fatorAtivo()).toBeNull();
    mfa.listFactors.mockResolvedValue(fatores({ id: 'f2', status: 'verified' }));
    expect(await fatorAtivo()).toBe('f2');
  });
});

describe('precisaCodigo', () => {
  it('só quando a sessão tem a senha (aal1) e a conta pede o código (aal2)', async () => {
    mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({ data: { currentLevel: 'aal1', nextLevel: 'aal2' }, error: null });
    expect(await precisaCodigo()).toBe(true);
    mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({ data: { currentLevel: 'aal2', nextLevel: 'aal2' }, error: null });
    expect(await precisaCodigo()).toBe(false);
    mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({ data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null });
    expect(await precisaCodigo()).toBe(false);
  });
});

describe('iniciarCadastro', () => {
  it('apaga o cadastro pela metade e gera o QR code do Lembrê', async () => {
    mfa.listFactors.mockResolvedValue(fatores({ id: 'velho', status: 'unverified' }));
    mfa.enroll.mockResolvedValue({ data: { id: 'f9', totp: { qr_code: 'data:image/svg+xml;x', secret: 'ABC' } }, error: null });
    expect(await iniciarCadastro()).toEqual({ factorId: 'f9', qrCode: 'data:image/svg+xml;x', segredo: 'ABC' });
    expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: 'velho' });
    expect(mfa.enroll).toHaveBeenCalledWith(expect.objectContaining({ factorType: 'totp', issuer: 'Lembrê' }));
  });

  it('não mexe no fator já confirmado', async () => {
    mfa.listFactors.mockResolvedValue(fatores({ id: 'ok', status: 'verified' }));
    mfa.enroll.mockResolvedValue({ data: { id: 'f9', totp: { qr_code: 'q', secret: 's' } }, error: null });
    await iniciarCadastro();
    expect(mfa.unenroll).not.toHaveBeenCalled();
  });
});

describe('qrSeguro', () => {
  it('codifica o SVG cru para o "#" das cores não cortar a imagem', () => {
    const svg = '<svg fill="#000"><rect/></svg>';
    expect(qrSeguro(`data:image/svg+xml;utf-8,${svg}`)).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    expect(qrSeguro('data:image/png;base64,AAA')).toBe('data:image/png;base64,AAA');
  });
});

describe('códigos', () => {
  it('confirmar e verificar usam o fator certo', async () => {
    await confirmarCadastro('f9', ' 123456 ');
    expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'f9', code: '123456' });
    mfa.listFactors.mockResolvedValue(fatores({ id: 'f2', status: 'verified' }));
    await verificarCodigo('654321');
    expect(mfa.challengeAndVerify).toHaveBeenLastCalledWith({ factorId: 'f2', code: '654321' });
  });

  it('código errado vira erro', async () => {
    mfa.challengeAndVerify.mockResolvedValue({ error: { message: 'Invalid TOTP code entered', code: 'mfa_verification_failed' } });
    await expect(confirmarCadastro('f9', '000000')).rejects.toMatchObject({ code: 'mfa_verification_failed' });
  });

  it('verificar sem 2FA ligado avisa', async () => {
    mfa.listFactors.mockResolvedValue(fatores());
    await expect(verificarCodigo('123456')).rejects.toThrow('não está ativa');
  });

  it('desativar apaga o fator', async () => {
    await desativar('f2');
    expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: 'f2' });
  });

  it('codigoValido: 6 números, com espaço no meio', () => {
    expect(codigoValido('123456')).toBe(true);
    expect(codigoValido('123 456')).toBe(true);
    expect(codigoValido('12345')).toBe(false);
    expect(codigoValido('12a456')).toBe(false);
  });
});
