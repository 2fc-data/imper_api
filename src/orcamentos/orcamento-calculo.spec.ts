import { describe, expect, it } from 'vitest';
import {
  despesasValor,
  despesaValorTotal,
  episValor,
  gerarCronogramaParcelas,
  linhaValorTotal,
  materiaisValor,
  moValorTotal,
  round2,
  valorTotalOrcamento,
} from './orcamento-calculo.js';

describe('round2', () => {
  it('corrige a imprecisão de ponto flutuante (0.1 + 0.2 → 0.3)', () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
  });

  it('arredonda para 2 casas', () => {
    expect(round2(26.666666)).toBe(26.67);
    expect(round2(10)).toBe(10);
  });
});

describe('moValorTotal', () => {
  it('calcula pessoas × horas × valorHora', () => {
    expect(moValorTotal({ moPessoas: 2, moHoras: 3.5, moValorHora: 50 })).toBe(
      350,
    );
  });

  it('retorna 0 quando qualquer campo está null/undefined', () => {
    expect(
      moValorTotal({ moPessoas: null, moHoras: 3.5, moValorHora: 50 }),
    ).toBe(0);
    expect(moValorTotal({ moPessoas: 2, moHoras: null, moValorHora: 50 })).toBe(
      0,
    );
    expect(
      moValorTotal({ moPessoas: 2, moHoras: 3.5, moValorHora: null }),
    ).toBe(0);
    expect(moValorTotal({})).toBe(0);
  });

  it('arredonda o resultado em 2 casas', () => {
    expect(moValorTotal({ moPessoas: 1, moHoras: 0.1, moValorHora: 0.2 })).toBe(
      0.02,
    );
  });
});

describe('materiaisValor', () => {
  it('soma quantidade × custoUnitario com round2', () => {
    expect(
      materiaisValor([
        { quantidade: 2.5, custoUnitario: 10.4 },
        { quantidade: 1, custoUnitario: 3.3 },
      ]),
    ).toBe(29.3);
  });

  it('retorna 0 para lista vazia', () => {
    expect(materiaisValor([])).toBe(0);
  });
});

describe('episValor', () => {
  it('soma quantidade × custoUnitario com round2', () => {
    expect(
      episValor([
        { quantidade: 3, custoUnitario: 12.34 },
        { quantidade: 1.5, custoUnitario: 0.07 },
      ]),
    ).toBe(37.12);
  });

  it('retorna 0 para lista vazia', () => {
    expect(episValor([])).toBe(0);
  });
});

describe('linhaValorTotal', () => {
  it('soma mo + materiais', () => {
    const mo = { moPessoas: 2, moHoras: 3.5, moValorHora: 50 };
    const mats = [{ quantidade: 2.5, custoUnitario: 10.4 }];
    expect(linhaValorTotal(mo, mats)).toBe(round2(350 + 26));
  });

  it('funciona com MO e materiais vazios', () => {
    expect(linhaValorTotal({}, [])).toBe(0);
  });

  it('inclui EPIs quando o 3º parâmetro é informado', () => {
    const mo = { moPessoas: 1, moHoras: 2, moValorHora: 50 };
    const mats = [{ quantidade: 1, custoUnitario: 20 }];
    const epis = [{ quantidade: 4, custoUnitario: 3.5 }];
    expect(linhaValorTotal(mo, mats, epis)).toBe(round2(100 + 20 + 14));
  });

  it('3º parâmetro opcional: padrão [] mantém mo + materiais', () => {
    const mo = { moPessoas: 1, moHoras: 1, moValorHora: 30 };
    expect(linhaValorTotal(mo, [{ quantidade: 2, custoUnitario: 5 }])).toBe(40);
    expect(linhaValorTotal(mo, [], [])).toBe(30);
  });
});

describe('valorTotalOrcamento', () => {
  it('área × valorM² + Σ linhas', () => {
    expect(
      valorTotalOrcamento({
        areaM2: 100,
        valorM2: 25.5,
        linhas: [350, 26, 74.5],
      }),
    ).toBe(round2(2550 + 450.5));
  });

  it('sem área/valorM² usa apenas Σ linhas', () => {
    expect(valorTotalOrcamento({ linhas: [10, 20.5] })).toBe(30.5);
    expect(
      valorTotalOrcamento({ areaM2: null, valorM2: 25.5, linhas: [1] }),
    ).toBe(1);
  });

  it('sem linhas usa apenas a base', () => {
    expect(
      valorTotalOrcamento({ areaM2: 100, valorM2: 25.5, linhas: [] }),
    ).toBe(2550);
  });

  it('soma despesas adicionais quando presentes', () => {
    expect(
      valorTotalOrcamento({
        areaM2: 100,
        valorM2: 25.5,
        linhas: [100],
        despesas: [300, 135.5],
      }),
    ).toBe(round2(2550 + 100 + 435.5));
  });

  it('despesas ausente ou vazia mantém o total antigo', () => {
    expect(
      valorTotalOrcamento({ areaM2: 100, valorM2: 25.5, linhas: [100] }),
    ).toBe(2650);
    expect(
      valorTotalOrcamento({
        areaM2: 100,
        valorM2: 25.5,
        linhas: [100],
        despesas: [],
      }),
    ).toBe(2650);
  });
});

describe('despesaValorTotal / despesasValor', () => {
  it('calcula cada linha e o somatório com round2', () => {
    expect(despesaValorTotal({ quantidade: 2, valorUnitario: 150 })).toBe(300);
    expect(despesaValorTotal({ quantidade: 40, valorUnitario: 6.19 })).toBe(
      247.6,
    );
    expect(
      despesasValor([
        { quantidade: 2, valorUnitario: 150 },
        { quantidade: 3, valorUnitario: 45 },
        { quantidade: 40, valorUnitario: 6.19 },
      ]),
    ).toBe(round2(300 + 135 + 247.6));
    expect(despesasValor([])).toBe(0);
  });
});

describe('gerarCronogramaParcelas', () => {
  it('divide com resto na última e soma exata', () => {
    const p = gerarCronogramaParcelas(
      100,
      3,
      new Date('2027-01-10T00:00:00.000Z'),
    );
    expect(p.map((x) => x.valor)).toEqual([33.33, 33.33, 33.34]);
    expect(p.reduce((a, x) => a + x.valor, 0)).toBeCloseTo(100, 2);
    expect(p.map((x) => x.numero)).toEqual([1, 2, 3]);
  });

  it('faz clamp do dia sem drift (ano bissexto)', () => {
    const p = gerarCronogramaParcelas(
      300,
      3,
      new Date('2028-01-31T00:00:00.000Z'),
    );
    expect(p.map((x) => x.vencimento.toISOString().slice(0, 10))).toEqual([
      '2028-01-31',
      '2028-02-29',
      '2028-03-31',
    ]);
  });

  it('aceita 1x e 12x', () => {
    expect(
      gerarCronogramaParcelas(250.5, 1, new Date('2027-05-01T00:00:00.000Z')),
    ).toEqual([
      {
        numero: 1,
        vencimento: new Date('2027-05-01T00:00:00.000Z'),
        valor: 250.5,
      },
    ]);
    const p12 = gerarCronogramaParcelas(
      1200,
      12,
      new Date('2027-01-15T00:00:00.000Z'),
    );
    expect(p12).toHaveLength(12);
    expect(p12.reduce((a, x) => a + x.valor, 0)).toBeCloseTo(1200, 2);
  });
});
