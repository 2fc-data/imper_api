import { z } from 'zod';
import { FORMAS_PAGAMENTO_AVISTA } from '../orcamentos/orcamento-calculo.js';

const FormaPagamentoEnum = z.enum([
  'DINHEIRO',
  'PIX',
  'CARTAO_CREDITO',
  'CARTAO_DEBITO',
  'BOLETO',
  'TRANSFERENCIA',
]);

const MetodoPagamentoEnum = z.enum(['AVISTA', 'APRAZO', 'PARCELADO']);

const dataPagamentoSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve estar no formato yyyy-mm-dd');

function dataPagamentoValida(s: string): boolean {
  const [a, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d));
  return (
    dt.getUTCFullYear() === a &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

const dataCompraSchema = z
  .string()
  .trim()
  .refine((v) => !Number.isNaN(Date.parse(v)), 'Data da compra inválida')
  .nullable()
  .optional();

const itemCompraSchema = z.object({
  itemId: z.number().int().positive(),
  quantidade: z.number().positive(),
  revendedorId: z.number().int().positive().nullable().optional(),
  valorUnitario: z.number().nonnegative().nullable().optional(),
  dataCompra: dataCompraSchema,
});

export const listarListaComprasQuerySchema = z.object({
  tipo: z
    .enum(['DESPESAS_EXTRAS', 'SUPERMERCADO', 'MATERIAL', 'EPI', 'EQUIPAMENTO'])
    .transform((t) => (t === 'SUPERMERCADO' ? 'DESPESAS_EXTRAS' : t)),
  setor: z.enum(['LOJA', 'ALMOXARIFADO']),
  mes: z.coerce.number().int().min(1).max(12),
  ano: z.coerce.number().int().min(2020).max(2100),
  tipoDespesaId: z.coerce.number().int().positive().optional(),
});
export type ListarListaComprasQueryInput = z.infer<
  typeof listarListaComprasQuerySchema
>;

export const salvarItensListaSchema = z.object({
  tipoDespesaId: z.number().int().positive().optional(),
  novaCompra: z.boolean().optional(),
  itens: z
    .array(itemCompraSchema)
    .min(1, 'Adicione ao menos um item do catálogo'),
});
export type SalvarItensListaInput = z.infer<typeof salvarItensListaSchema>;
export type SalvarItemListaInput = z.infer<typeof itemCompraSchema>;

export const recusarListaSchema = z.object({
  motivo: z.string().trim().min(1, 'Informe o motivo da recusa'),
});
export type RecusarListaInput = z.infer<typeof recusarListaSchema>;

export const comprarItemSchema = z.object({
  custoReal: z.number().positive().optional(),
  revendedorId: z.number().int().positive().nullable().optional(),
  valorUnitario: z.number().nonnegative().nullable().optional(),
  dataCompra: dataCompraSchema,
});
export type ComprarItemInput = z.infer<typeof comprarItemSchema>;

export const salvarPagamentoListaSchema = z
  .object({
    formaPagamento: FormaPagamentoEnum.nullable().optional(),
    // Mantido por retrocompatibilidade: o método é derivado no servidor a
    // partir de forma + parcelas + data (derivarMetodoPagamento).
    metodoPagamento: MetodoPagamentoEnum.nullable().optional(),
    numeroParcelas: z.number().int().min(1).max(12).nullable().optional(),
    dataPrimeiraParcela: dataPagamentoSchema.nullable().optional(),
  })
  .superRefine((v, ctx) => {
    const temForma =
      v.formaPagamento !== undefined && v.formaPagamento !== null;
    const temParcelas =
      v.numeroParcelas !== undefined && v.numeroParcelas !== null;
    const temData =
      v.dataPrimeiraParcela !== undefined && v.dataPrimeiraParcela !== null;
    if (!temForma && (temParcelas || temData)) {
      ctx.addIssue({
        code: 'custom',
        path: ['formaPagamento'],
        message: 'Informe a forma de pagamento ou limpe os campos de pagamento',
      });
      return;
    }
    if (
      temForma &&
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
    if (temData && !dataPagamentoValida(v.dataPrimeiraParcela as string)) {
      ctx.addIssue({
        code: 'custom',
        path: ['dataPrimeiraParcela'],
        message: 'Data inválida',
      });
    }
  });
export type SalvarPagamentoListaInput = z.infer<
  typeof salvarPagamentoListaSchema
>;
