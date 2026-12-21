import { FORMAS_PAGAMENTO_AVISTA } from '../orcamentos/orcamento-calculo.js';

/**
 * Derivação do método de pagamento da compra inteira (AVISTA/APRAZO/
 * PARCELADO). O usuário nunca escolhe o método manualmente — ele sai da
 * forma + parcelas + data da 1a parcela.
 *
 * Regra em 4 passos (espelho de `derivarMetodoPagamento` em
 * `imper_web/src/components/pagamentos/pagamento-aprovacao.ts`):
 * 1) forma à vista → AVISTA;
 * 2) parcelas > 1 → PARCELADO;
 * 3) 1x com data futura → APRAZO;
 * 4) senão → AVISTA.
 */
export function derivarMetodoPagamento(
  forma: string | null | undefined,
  numeroParcelas: number | null | undefined,
  dataPrimeiraParcela: Date | string | null | undefined,
): 'AVISTA' | 'APRAZO' | 'PARCELADO' | null {
  if (!forma) return null;
  if (FORMAS_PAGAMENTO_AVISTA.has(forma)) return 'AVISTA';
  const parcelas = numeroParcelas ?? 1;
  if (parcelas > 1) return 'PARCELADO';
  const dataIso =
    typeof dataPrimeiraParcela === 'string'
      ? dataPrimeiraParcela.slice(0, 10)
      : dataPrimeiraParcela?.toISOString().slice(0, 10);
  if (dataIso && dataIso > hojeIso()) return 'APRAZO';
  return 'AVISTA';
}

/** yyyy-mm-dd de `date` em UTC (mesmo formato do input date do front). */
export function hojeIso(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}
