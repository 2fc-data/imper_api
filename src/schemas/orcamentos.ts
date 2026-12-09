import { z } from 'zod';
import { FORMAS_PAGAMENTO_AVISTA } from '../orcamentos/orcamento-calculo.js';
import { FormaPagamentoEnum } from './obras.js';

const objetoAprovacao = z.object({
  formaPagamento: FormaPagamentoEnum.optional(),
  numeroParcelas: z.number().int().min(1).max(12).optional(),
  dataPrimeiraParcela: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve estar no formato yyyy-mm-dd')
    .optional(),
});

function dataValida(s: string): boolean {
  const [a, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d));
  return (
    dt.getUTCFullYear() === a &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export type PagamentoAprovacaoInput = {
  formaPagamento: z.infer<typeof FormaPagamentoEnum>;
  numeroParcelas: number;
  dataPrimeiraParcela: string;
};

export const aprovarOrcamentoSchema = objetoAprovacao
  .superRefine((v, ctx) => {
    const temForma = v.formaPagamento !== undefined;
    const temParcelas = v.numeroParcelas !== undefined;
    const temData = v.dataPrimeiraParcela !== undefined;
    if (!temForma && (temParcelas || temData)) {
      ctx.addIssue({
        code: 'custom',
        path: ['formaPagamento'],
        message: 'Informe a forma de pagamento ou limpe os campos de pagamento',
      });
      return;
    }
    if (temForma) {
      if (!temParcelas)
        ctx.addIssue({
          code: 'custom',
          path: ['numeroParcelas'],
          message: 'Número de parcelas é obrigatório',
        });
      if (!temData)
        ctx.addIssue({
          code: 'custom',
          path: ['dataPrimeiraParcela'],
          message: 'Data da primeira parcela é obrigatória',
        });
      if (
        temParcelas &&
        FORMAS_PAGAMENTO_AVISTA.has(v.formaPagamento as string) &&
        v.numeroParcelas !== 1
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['numeroParcelas'],
          message: 'Esta forma de pagamento aceita somente 1x',
        });
      }
    }
    if (temData && !dataValida(v.dataPrimeiraParcela as string)) {
      ctx.addIssue({
        code: 'custom',
        path: ['dataPrimeiraParcela'],
        message: 'Data inválida',
      });
    }
  })
  .transform((v) =>
    v.formaPagamento ? (v as unknown as PagamentoAprovacaoInput) : undefined,
  )
  .optional();
