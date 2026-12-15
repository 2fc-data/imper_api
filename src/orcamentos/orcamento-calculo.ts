export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function moValorTotal(l: {
  moPessoas?: number | null;
  moHoras?: number | null;
  moValorHora?: number | null;
}): number {
  if (l.moPessoas == null || l.moHoras == null || l.moValorHora == null) {
    return 0;
  }
  return round2(l.moPessoas * l.moHoras * l.moValorHora);
}

// Desconto % de bloco (Materiais / EPIs). pct null/undefined/<=0 ⇒ bruto.
// Espelho obrigatório de imper_web/src/lib/orcamento-calculo.ts.
export function valorComDesconto(
  bruto: number,
  descontoPct: number | null | undefined,
): number {
  const pct = descontoPct ?? 0;
  if (pct <= 0) return bruto;
  return round2(bruto * (1 - pct / 100));
}

export function materiaisValor(
  m: { quantidade: number; custoUnitario: number }[],
  descontoPct?: number | null,
): number {
  const bruto = round2(
    m.reduce((acc, x) => acc + x.quantidade * x.custoUnitario, 0),
  );
  return valorComDesconto(bruto, descontoPct);
}

export function episValor(
  e: { quantidade: number; custoUnitario: number }[],
  descontoPct?: number | null,
): number {
  const bruto = round2(
    e.reduce((acc, x) => acc + x.quantidade * x.custoUnitario, 0),
  );
  return valorComDesconto(bruto, descontoPct);
}

export function linhaValorTotal(
  l: {
    moPessoas?: number | null;
    moHoras?: number | null;
    moValorHora?: number | null;
  },
  mats: { quantidade: number; custoUnitario: number }[],
  epis: { quantidade: number; custoUnitario: number }[] = [],
  descontos?: { materiais?: number | null; epis?: number | null },
): number {
  return round2(
    moValorTotal(l) +
      materiaisValor(mats, descontos?.materiais) +
      episValor(epis, descontos?.epis),
  );
}

export function valorTotalOrcamento(p: {
  areaM2?: number | null;
  valorM2?: number | null;
  linhas: number[];
  despesas?: number[];
}): number {
  const base = p.areaM2 != null && p.valorM2 != null ? p.areaM2 * p.valorM2 : 0;
  const extras = (p.despesas ?? []).reduce((a, b) => a + b, 0);
  return round2(base + p.linhas.reduce((a, b) => a + b, 0) + extras);
}

export type DespesaCalculo = {
  quantidade: number;
  valorUnitario: number;
};

export function despesaValorTotal(d: DespesaCalculo): number {
  return round2(d.quantidade * d.valorUnitario);
}

export function despesasValor(d: DespesaCalculo[]): number {
  return round2(d.reduce((acc, x) => acc + despesaValorTotal(x), 0));
}

export const FORMAS_PAGAMENTO_AVISTA: ReadonlySet<string> = new Set([
  'DINHEIRO',
  'CARTAO_DEBITO',
  'TRANSFERENCIA',
]);

export type ParcelaCronograma = {
  numero: number;
  vencimento: Date;
  valor: number;
};

export function gerarCronogramaParcelas(
  total: number,
  numeroParcelas: number,
  dataPrimeiraParcela: Date,
): ParcelaCronograma[] {
  const base = round2(total / numeroParcelas);
  const diaOriginal = dataPrimeiraParcela.getUTCDate();
  const parcelas: ParcelaCronograma[] = [];
  for (let i = 0; i < numeroParcelas; i++) {
    const ano = dataPrimeiraParcela.getUTCFullYear();
    const mes = dataPrimeiraParcela.getUTCMonth() + i;
    const alvo = new Date(Date.UTC(ano, mes, 1));
    const ultimoDia = new Date(
      Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0),
    ).getUTCDate();
    const vencimento = new Date(
      Date.UTC(
        alvo.getUTCFullYear(),
        alvo.getUTCMonth(),
        Math.min(diaOriginal, ultimoDia),
      ),
    );
    const valor =
      i < numeroParcelas - 1
        ? base
        : round2(total - base * (numeroParcelas - 1));
    parcelas.push({ numero: i + 1, vencimento, valor });
  }
  return parcelas;
}
