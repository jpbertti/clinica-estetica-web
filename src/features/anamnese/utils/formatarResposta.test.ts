import { describe, expect, it } from 'vitest';
import type { FichaSchema } from '../schema/types';
import { mudancasDaFicha } from './formatarResposta';

const schema = {
  tipo: 'facial', titulo: 'Ficha', schemaVersao: 1,
  sections: [
    {
      key: 's', title: 'Saúde', audience: 'cliente',
      fields: [
        { key: 'alergia', label: 'Tem alergia?', type: 'boolean_detail' },
        { key: 'remedio', label: 'Remédios', type: 'text' },
        { key: 'gestante', label: 'Gestante', type: 'boolean' },
      ],
    },
  ],
} as FichaSchema;

describe('histórico da ficha', () => {
  it('mostra só o que mudou, com o detalhe da resposta', () => {
    expect(
      mudancasDaFicha(
        schema,
        { alergia: { sim: false }, remedio: 'Nenhum', gestante: false },
        { alergia: { sim: true }, alergia_detalhe: 'látex', remedio: 'Nenhum', gestante: false },
      ),
    ).toEqual([{ campo: 'Tem alergia?', antes: 'Não', depois: 'Sim: látex' }]);
  });

  it('resposta preenchida depois aparece como não informada antes', () => {
    expect(mudancasDaFicha(schema, {}, { remedio: 'Roacutan' })).toEqual([
      { campo: 'Remédios', antes: 'Não informado', depois: 'Roacutan' },
    ]);
  });
});
