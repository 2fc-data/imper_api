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

describe('criarOrcamentoSchema — sugestoesPagamento', () => {
  const comSugestoes = (sugestoesPagamento: unknown) => ({
    ...base,
    sugestoesPagamento,
  });

  it('campo ausente fica undefined (servidor limpa com DbNull)', () => {
    expect(criarOrcamentoSchema.parse(base).sugestoesPagamento).toBeUndefined();
  });

  it('aceita sugestões válidas preservando ordem', () => {
    const parsed = criarOrcamentoSchema.parse(
      comSugestoes([
        { forma: 'PIX', parcelas: 1, observacao: '5% de desconto à vista' },
        { forma: 'CARTAO_CREDITO', parcelas: 10, observacao: '' },
      ]),
    );
    expect(parsed.sugestoesPagamento).toEqual([
      { forma: 'PIX', parcelas: 1, observacao: '5% de desconto à vista' },
      { forma: 'CARTAO_CREDITO', parcelas: 10, observacao: '' },
    ]);
  });

  it('rejeita mais de 5 sugestões', () => {
    const seis = Array.from({ length: 6 }, (_, i) => ({
      forma: 'PIX',
      parcelas: 1,
      observacao: `s${i}`,
    }));
    expect(criarOrcamentoSchema.safeParse(comSugestoes(seis)).success).toBe(
      false,
    );
  });

  it('rejeita parcelas fora de 1..12 e valores não inteiros', () => {
    for (const parcelas of [0, 13, 2.5]) {
      expect(
        criarOrcamentoSchema.safeParse(
          comSugestoes([{ forma: 'PIX', parcelas, observacao: '' }]),
        ).success,
      ).toBe(false);
    }
  });

  it('rejeita forma à vista com parcelas > 1', () => {
    for (const forma of ['DINHEIRO', 'CARTAO_DEBITO', 'TRANSFERENCIA']) {
      expect(
        criarOrcamentoSchema.safeParse(
          comSugestoes([{ forma, parcelas: 3, observacao: '' }]),
        ).success,
      ).toBe(false);
    }
  });

  it('aceita forma à vista com 1 parcela', () => {
    expect(
      criarOrcamentoSchema.safeParse(
        comSugestoes([{ forma: 'DINHEIRO', parcelas: 1, observacao: '' }]),
      ).success,
    ).toBe(true);
  });

  it('rejeita forma inválida e observação > 200', () => {
    expect(
      criarOrcamentoSchema.safeParse(
        comSugestoes([{ forma: 'BITCOIN', parcelas: 1, observacao: '' }]),
      ).success,
    ).toBe(false);
    expect(
      criarOrcamentoSchema.safeParse(
        comSugestoes([
          { forma: 'PIX', parcelas: 1, observacao: 'x'.repeat(201) },
        ]),
      ).success,
    ).toBe(false);
  });
});

describe('criarOrcamentoSchema — desconto % por bloco', () => {
  const linhaComDesconto = {
    ...base.atividades[0].linhas[0],
    materiaisDescontoPct: 10,
    episDescontoPct: 0,
  };

  it('aceita 0, 100 e null', () => {
    const ok = criarOrcamentoSchema.safeParse({
      ...base,
      atividades: [
        {
          ...base.atividades[0],
          linhas: [{ ...linhaComDesconto, materiaisDescontoPct: 0 }],
        },
      ],
    });
    expect(ok.success).toBe(true);
    const ok2 = criarOrcamentoSchema.safeParse({
      ...base,
      atividades: [
        {
          ...base.atividades[0],
          linhas: [
            {
              ...linhaComDesconto,
              materiaisDescontoPct: 100,
              episDescontoPct: null,
            },
          ],
        },
      ],
    });
    expect(ok2.success).toBe(true);
  });

  it('rejeita >100 e negativo', () => {
    for (const pct of [101, -1]) {
      const r = criarOrcamentoSchema.safeParse({
        ...base,
        atividades: [
          {
            ...base.atividades[0],
            linhas: [{ ...linhaComDesconto, materiaisDescontoPct: pct }],
          },
        ],
      });
      expect(r.success).toBe(false);
    }
  });

  it('campos ausentes são aceitos (opt-in)', () => {
    expect(
      criarOrcamentoSchema.safeParse(base).success,
    ).toBe(true);
  });
});
