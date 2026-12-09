import { z } from 'zod';
import {
  aprovarOrcamentoSchema,
  type PagamentoAprovacaoInput,
} from './orcamentos.js';

type Equal<X, Y> =
  (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2
    ? true
    : false;

export const _assertOutputType: Equal<
  z.infer<typeof aprovarOrcamentoSchema>,
  PagamentoAprovacaoInput | undefined
> = true;

describe('aprovarOrcamentoSchema', () => {
  it('aceita body ausente e vazio', () => {
    expect(aprovarOrcamentoSchema.safeParse(undefined).success).toBe(true);
    expect(aprovarOrcamentoSchema.safeParse({}).success).toBe(true);
  });
  it('aceita pagamento completo parcelado', () => {
    expect(
      aprovarOrcamentoSchema.safeParse({
        formaPagamento: 'PIX',
        numeroParcelas: 12,
        dataPrimeiraParcela: '2027-01-10',
      }).success,
    ).toBe(true);
  });
  it('rejeita forma sem data, 13 parcelas e Dinheiro em 3x', () => {
    expect(
      aprovarOrcamentoSchema.safeParse({
        formaPagamento: 'PIX',
        numeroParcelas: 3,
      }).success,
    ).toBe(false);
    expect(
      aprovarOrcamentoSchema.safeParse({
        formaPagamento: 'PIX',
        numeroParcelas: 13,
        dataPrimeiraParcela: '2027-01-10',
      }).success,
    ).toBe(false);
    expect(
      aprovarOrcamentoSchema.safeParse({
        formaPagamento: 'DINHEIRO',
        numeroParcelas: 3,
        dataPrimeiraParcela: '2027-01-10',
      }).success,
    ).toBe(false);
  });
  it('normaliza body ausente e vazio para undefined e mantém pagamento completo', () => {
    expect(aprovarOrcamentoSchema.parse(undefined)).toBeUndefined();
    expect(aprovarOrcamentoSchema.parse({})).toBeUndefined();
    expect(
      aprovarOrcamentoSchema.parse({
        formaPagamento: 'PIX',
        numeroParcelas: 3,
        dataPrimeiraParcela: '2027-01-10',
      }),
    ).toEqual({
      formaPagamento: 'PIX',
      numeroParcelas: 3,
      dataPrimeiraParcela: '2027-01-10',
    });
  });
  it('rejeita parcelas ou data órfãs sem forma de pagamento', () => {
    expect(
      aprovarOrcamentoSchema.safeParse({ numeroParcelas: 3 }).success,
    ).toBe(false);
    expect(
      aprovarOrcamentoSchema.safeParse({
        dataPrimeiraParcela: '2027-01-10',
      }).success,
    ).toBe(false);
  });
  it('rejeita data inexistente no calendário', () => {
    expect(
      aprovarOrcamentoSchema.safeParse({
        formaPagamento: 'PIX',
        numeroParcelas: 2,
        dataPrimeiraParcela: '2027-02-31',
      }).success,
    ).toBe(false);
  });
  it('aceita forma à vista em 1x', () => {
    expect(
      aprovarOrcamentoSchema.safeParse({
        formaPagamento: 'DINHEIRO',
        numeroParcelas: 1,
        dataPrimeiraParcela: '2027-01-10',
      }).success,
    ).toBe(true);
  });
});
