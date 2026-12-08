import { describe, expect, it } from 'vitest';
import { criarOrcamentoSchema } from './orcamentos.dto.js';

const base = {
  atendimentoId: 1,
  atividades: [
    {
      etapaId: 1,
      subServicoId: 2,
      linhas: [
        {
          verboId: 1,
          objetoId: 2,
          materiais: [],
        },
      ],
    },
  ],
};

describe('criarOrcamentoSchema — despesas adicionais', () => {
  it('aceita despesas válidas e aplica default vazio', () => {
    const parsed = criarOrcamentoSchema.parse(base);
    expect(parsed.despesas).toEqual([]);

    const comDespesas = criarOrcamentoSchema.parse({
      ...base,
      despesas: [
        {
          categoria: 'HOSPEDAGEM',
          descricao: ' Hotel ',
          quantidade: 2,
          valorUnitario: 150,
        },
        {
          categoria: 'LOCACAO_VEICULO',
          descricao: 'Van',
          quantidade: 1.5,
          valorUnitario: 320,
        },
      ],
    });
    expect(comDespesas.despesas).toEqual([
      {
        categoria: 'HOSPEDAGEM',
        descricao: 'Hotel',
        quantidade: 2,
        valorUnitario: 150,
      },
      {
        categoria: 'LOCACAO_VEICULO',
        descricao: 'Van',
        quantidade: 1.5,
        valorUnitario: 320,
      },
    ]);
  });

  it('rejeita categoria desconhecida e quantidade/valor inválidos (descrição vazia é aceita)', () => {
    expect(() =>
      criarOrcamentoSchema.parse({
        ...base,
        despesas: [
          {
            categoria: 'TAXI',
            descricao: 'Corrida',
            quantidade: 1,
            valorUnitario: 20,
          },
        ],
      }),
    ).toThrow();
    // descrição é opcional: soma é qtd × valor (a categoria identifica o custo)
    expect(
      criarOrcamentoSchema.parse({
        ...base,
        despesas: [
          {
            categoria: 'COMBUSTIVEL',
            descricao: '   ',
            quantidade: 1,
            valorUnitario: 20,
          },
        ],
      }).despesas,
    ).toEqual([
      {
        categoria: 'COMBUSTIVEL',
        descricao: '',
        quantidade: 1,
        valorUnitario: 20,
      },
    ]);
    expect(() =>
      criarOrcamentoSchema.parse({
        ...base,
        despesas: [
          {
            categoria: 'COMBUSTIVEL',
            descricao: 'Gasolina',
            quantidade: 0,
            valorUnitario: 20,
          },
        ],
      }),
    ).toThrow();
    expect(() =>
      criarOrcamentoSchema.parse({
        ...base,
        despesas: [
          {
            categoria: 'ALIMENTACAO',
            descricao: 'Jantar',
            quantidade: 1,
            valorUnitario: -5,
          },
        ],
      }),
    ).toThrow();
  });
});

describe('criarOrcamentoSchema — epis por linha', () => {
  it('aceita linha com epis válidos', () => {
    const parsed = criarOrcamentoSchema.parse({
      ...base,
      atividades: [
        {
          ...base.atividades[0],
          linhas: [
            {
              verboId: 1,
              objetoId: 2,
              materiais: [],
              epis: [
                { epiId: 10, quantidade: 2, custoUnitario: 5.5 },
                { epiId: 11, quantidade: 1 },
              ],
            },
          ],
        },
      ],
    });
    expect(parsed.atividades[0].linhas[0].epis).toEqual([
      { epiId: 10, quantidade: 2, custoUnitario: 5.5 },
      { epiId: 11, quantidade: 1 },
    ]);
  });

  it('epis sem envio vira [] (default)', () => {
    const parsed = criarOrcamentoSchema.parse(base);
    expect(parsed.atividades[0].linhas[0].epis).toEqual([]);
  });

  it('rejeita quantidade não positiva', () => {
    expect(() =>
      criarOrcamentoSchema.parse({
        ...base,
        atividades: [
          {
            ...base.atividades[0],
            linhas: [
              {
                verboId: 1,
                objetoId: 2,
                epis: [{ epiId: 10, quantidade: 0 }],
              },
            ],
          },
        ],
      }),
    ).toThrow();
  });

  it('rejeita custoUnitario negativo', () => {
    expect(() =>
      criarOrcamentoSchema.parse({
        ...base,
        atividades: [
          {
            ...base.atividades[0],
            linhas: [
              {
                verboId: 1,
                objetoId: 2,
                epis: [{ epiId: 10, quantidade: 1, custoUnitario: -1 }],
              },
            ],
          },
        ],
      }),
    ).toThrow();
  });

  it('aceita custoUnitario null (preço não cadastrado)', () => {
    const parsed = criarOrcamentoSchema.parse({
      ...base,
      atividades: [
        {
          ...base.atividades[0],
          linhas: [
            {
              verboId: 1,
              objetoId: 2,
              epis: [{ epiId: 10, quantidade: 1, custoUnitario: null }],
            },
          ],
        },
      ],
    });
    expect(parsed.atividades[0].linhas[0].epis).toEqual([
      { epiId: 10, quantidade: 1, custoUnitario: null },
    ]);
  });
});

describe('criarOrcamentoSchema — imagens', () => {
  it('aceita até 4 imagens e remove espaços das bordas', () => {
    const parsed = criarOrcamentoSchema.parse({
      ...base,
      imagens: [
        '  data:image/webp;base64,AAAA  ',
        '/uploads/orcamentos/1_a.webp',
      ],
    });
    expect(parsed.imagens).toEqual([
      'data:image/webp;base64,AAAA',
      '/uploads/orcamentos/1_a.webp',
    ]);
  });

  it('rejeita mais de 4 imagens e item vazio', () => {
    expect(() =>
      criarOrcamentoSchema.parse({
        ...base,
        imagens: ['a', 'b', 'c', 'd', 'e'],
      }),
    ).toThrow('Máximo de 4 imagens');
    expect(() =>
      criarOrcamentoSchema.parse({ ...base, imagens: ['   '] }),
    ).toThrow();
  });
});
