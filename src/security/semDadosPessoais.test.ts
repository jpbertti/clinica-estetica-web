// Fase 2, item 2.9 (Avaliação geral, H7): PostHog e Sentry sem dados pessoais.
// O autocapture levava o texto da tela (nome, telefone, prontuário) e o
// identify mandava e-mail e nome para terceiros.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

describe('analytics e monitoramento só com o id', () => {
  it('PostHog não captura texto nem atributos e não grava sessão', () => {
    const fonte = ler('src/lib/analytics.ts');
    expect(fonte).toContain('mask_all_text: true');
    expect(fonte).toContain('mask_all_element_attributes: true');
    expect(fonte).toContain('disable_session_recording: true');
  });

  it('identify só com o id', () => {
    const fonte = ler('src/lib/analytics.ts');
    expect(fonte).toContain('ph.identify(id))');
    expect(fonte).not.toMatch(/identify\(id, \{/);
    expect(ler('src/stores/auth.ts')).toContain('identifyUser(user.id);');
  });

  it('Sentry setUser só com o id e sem PII padrão', () => {
    const fonte = ler('src/lib/monitoring.ts');
    expect(fonte).toContain('S.setUser(user ? { id: user.id } : null)');
    expect(fonte).toContain('sendDefaultPii: false');
    expect(ler('src/stores/auth.ts')).toContain('setMonitoringUser({ id: user.id });');
  });
});
