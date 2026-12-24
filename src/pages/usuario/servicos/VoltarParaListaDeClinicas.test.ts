// Clínicas (24/12): abrir uma clínica da lista e tocar em voltar faz a lista
// reaparecer onde estava. Para isso a lista marca a navegação e o voltar da
// clínica volta no histórico (RestaurarRolagem devolve a posição); quem entrou
// por link direto continua indo para a lista.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (f: string) => readFileSync(path.resolve(__dirname, f), 'utf8');

describe('voltar da clínica para a lista', () => {
  it('a lista marca que a clínica foi aberta dela', () => {
    expect(ler('../../cliente/ClinicasListPage.tsx')).toContain('navigate(`/c/${c.slug}`, { state: { daListaDeClinicas: true } })');
  });

  it('o voltar da clínica volta no histórico quando veio da lista; senão abre a lista', () => {
    const fonte = ler('ServicosPage.tsx');
    expect(fonte).toContain("initialState.daListaDeClinicas ? navigate(-1) : navigate('/clinicas')");
    expect(fonte).toContain('back={voltar}');
    expect(fonte).not.toContain("back={() => navigate('/clinicas')}");
  });
});
