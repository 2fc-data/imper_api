import { describe, expect, it } from 'vitest';
import { derivarMetodoPagamento, hojeIso } from './pagamento.js';

function emDias(n: number): string {
  const d = new Date(Date.now() + n * 86400000);
  return d.toISOString().slice(0, 10);
}

describe('derivarMetodoPagamento (regra em 4 passos)', () => {
  it('sem forma → null (limpar pagamento)', () => {
    expect(derivarMetodoPagamento(null, 1, null)).toBeNull();
    expect(derivarMetodoPagamento(undefined, undefined, undefined)).toBeNull();
  });

  it('1) forma à vista → AVISTA (mesmo com data futura)', () => {
    expect(derivarMetodoPagamento('DINHEIRO', 1, emDias(30))).toBe('AVISTA');
    expect(derivarMetodoPagamento('CARTAO_DEBITO', 1, emDias(30))).toBe(
      'AVISTA',
    );
    expect(derivarMetodoPagamento('TRANSFERENCIA', 1, emDias(30))).toBe(
      'AVISTA',
    );
  });

  it('2) parcelas > 1 → PARCELADO', () => {
    expect(derivarMetodoPagamento('CARTAO_CREDITO', 12, emDias(30))).toBe(
      'PARCELADO',
    );
    expect(derivarMetodoPagamento('BOLETO', 2, null)).toBe('PARCELADO');
  });

  it('3) 1x com data futura → APRAZO; 4) senão → AVISTA', () => {
    expect(derivarMetodoPagamento('BOLETO', 1, emDias(1))).toBe('APRAZO');
    expect(derivarMetodoPagamento('CARTAO_CREDITO', 1, emDias(1))).toBe(
      'APRAZO',
    );
    expect(derivarMetodoPagamento('CARTAO_CREDITO', 1, hojeIso())).toBe(
      'AVISTA',
    );
    expect(derivarMetodoPagamento('CARTAO_CREDITO', 1, null)).toBe('AVISTA');
  });

  it('aceita data como Date (valor vindo do Prisma)', () => {
    const amanha = new Date(`${emDias(1)}T00:00:00.000Z`);
    expect(derivarMetodoPagamento('BOLETO', 1, amanha)).toBe('APRAZO');
    const hoje = new Date(`${hojeIso()}T00:00:00.000Z`);
    expect(derivarMetodoPagamento('BOLETO', 1, hoje)).toBe('AVISTA');
  });
});
