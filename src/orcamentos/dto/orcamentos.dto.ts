import { z } from 'zod';

const cascataIds = z.object({
  verboId: z.number().int(),
  objetoId: z.number().int(),
  localId: z.number().int().nullable().optional(),
  caracteristicaId: z.number().int().nullable().optional(),
});

const materialLinha = z.object({
  materialId: z.number().int(),
  quantidade: z.number().positive('Quantidade deve ser positiva'),
});

const epiLinha = z.object({
  epiId: z.number().int(),
  quantidade: z.number().positive('Quantidade deve ser positiva'),
  // preço enviado pelo cliente; o server decide a precedência (cadastro > enviado > 0)
  custoUnitario: z.number().min(0).nullable().optional(),
});

const linhaSchema = cascataIds.extend({
  titulo: z.string().trim().max(200).nullable().optional(),
  descricao: z.string().trim().max(1000).default(''),
  unidadeId: z.number().int().nullable().optional(),
  quantidade: z.number().positive().nullable().optional(),
  areaM2: z.number().positive().nullable().optional(),
  // unidade da área: m, m2, m3 ou un (unit)
  areaUnidade: z.enum(['m', 'm2', 'm3', 'un']).nullable().optional(),
  moValorHora: z.number().min(0).nullable().optional(),
  moPessoas: z.number().int().min(1).nullable().optional(),
  moHoras: z.number().min(0).nullable().optional(),
  // desconto % do bloco (0 a 100); null/ausente = 0 (sem desconto)
  materiaisDescontoPct: z.number().min(0).max(100).nullable().optional(),
  episDescontoPct: z.number().min(0).max(100).nullable().optional(),
  materiais: z.array(materialLinha).default([]),
  epis: z.array(epiLinha).default([]),
});

const atividadeSchema = z.object({
  etapaId: z.number().int(),
  subServicoId: z.number().int(),
  linhas: z.array(linhaSchema).min(1, 'Informe ao menos 1 linha por atividade'),
});

// Despesas do card "4. Despesas adicionais": hospedagem, alimentação,
// combustível e locação de veículos (qtd = pernoites/refeições/litros/diárias).
const despesaSchema = z.object({
  categoria: z.enum([
    'HOSPEDAGEM',
    'ALIMENTACAO',
    'COMBUSTIVEL',
    'LOCACAO_VEICULO',
  ]),
  // descrição é opcional: a soma usa qtd × valor (categoria já identifica
  // o tipo de custo); campos vazios viram ''.
  descricao: z.string().trim().max(200).default(''),
  quantidade: z.number().positive('Quantidade deve ser positiva'),
  valorUnitario: z.number().min(0, 'Valor não pode ser negativo'),
});

const fichaSchema = z.object({
  areaPisoM2: z.number().positive().nullable().optional(),
  areaParedeM2: z.number().positive().nullable().optional(),
  areaTetoM2: z.number().positive().nullable().optional(),
  perimetroM: z.number().positive().nullable().optional(),
  acabamentoPiso: z
    .enum(['CERAMICA', 'PORCELANATO', 'CIMENTO', 'REVESTIMENTO', 'OUTRO'])
    .nullable()
    .optional(),
  acabamentoParede: z
    .enum(['PINTURA', 'REVESTIMENTO_CERAMICO', 'APLICACAO', 'OUTRO'])
    .nullable()
    .optional(),
  tipoForro: z
    .enum(['GESSO', 'PVC', 'DRYWALL', 'ALVENARIA', 'NENHUM'])
    .nullable()
    .optional(),
  tipoEsquadria: z
    .enum(['ALUMINIO', 'MADEIRA', 'FERRO', 'PVC', 'OUTRO'])
    .nullable()
    .optional(),
  padraoAcabamento: z
    .enum(['BASICO', 'STANDARD', 'PREMIUM'])
    .nullable()
    .optional(),
  caixasLuz: z.number().int().min(0).nullable().optional(),
  cuidados: z.array(z.string().max(300)).default([]),
  risco1: z.string().max(500).nullable().optional(),
  acao1: z.string().max(500).nullable().optional(),
  risco2: z.string().max(500).nullable().optional(),
  acao2: z.string().max(500).nullable().optional(),
  risco3: z.string().max(500).nullable().optional(),
  acao3: z.string().max(500).nullable().optional(),
});

// Espelho de ehFormaAVista em imper_web/.../pagamento-aprovacao.ts
// (a API não importa código do web): formas à vista exigem 1 parcela.
const FORMAS_AVISTA = new Set(['DINHEIRO', 'CARTAO_DEBITO', 'TRANSFERENCIA']);

// Sugestão de pagamento criada pelo vendedor no passo 2 do wizard.
export const sugestaoPagamentoSchema = z
  .object({
    forma: z.enum([
      'DINHEIRO',
      'PIX',
      'BOLETO',
      'CARTAO_CREDITO',
      'CARTAO_DEBITO',
      'TRANSFERENCIA',
    ]),
    parcelas: z.number().int().min(1).max(12),
    observacao: z.string().trim().max(200).default(''),
  })
  .superRefine((s, ctx) => {
    if (FORMAS_AVISTA.has(s.forma) && s.parcelas !== 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'Forma à vista deve ter 1 parcela',
        path: ['parcelas'],
      });
    }
  });

export type SugestaoPagamentoDto = z.infer<typeof sugestaoPagamentoSchema>;

/** Lê a coluna JSON `sugestoesPagamento` tolerando null/lixo; [] = nenhuma. */
export function parseSugestoesPagamento(
  valor: unknown,
): SugestaoPagamentoDto[] {
  const r = z.array(sugestaoPagamentoSchema).safeParse(valor);
  return r.success ? r.data : [];
}

export const criarOrcamentoSchema = z.object({
  atendimentoId: z.number().int(),
  visitaId: z.number().int().nullable().optional(),
  agendamentoId: z.number().int().nullable().optional(),
  enderecoId: z.number().int().nullable().optional(),
  servicoMarketingId: z.number().int().nullable().optional(),
  urgencia: z.enum(['NORMAL', 'URGENTE', 'URGENTISSIMO']).default('NORMAL'),
  observacoes: z.string().max(2000).optional(),
  validade: z.string().datetime({ offset: true }).optional(), // default: hoje + 30d
  areaM2: z.number().positive('Informe a área (m²)').nullable().optional(),
  valorM2: z.number().min(0, 'Informe o valor/m²').nullable().optional(),
  ficha: fichaSchema.optional(),
  atividades: z.array(atividadeSchema).default([]),
  despesas: z.array(despesaSchema).default([]),
  // Cada item é uma data URL WebP (nova imagem) ou um caminho /uploads/...
  // já salvo (imagem existente preservada na edição).
  imagens: z
    .array(z.string().trim().min(1).max(2_000_000))
    .max(4, 'Máximo de 4 imagens')
    .optional(),
  // Sugestões do vendedor (passo 2, card 5): máx. 5; ordem do array =
  // ordem de exibição. Ausente ⇒ servidor limpa (Prisma.DbNull).
  sugestoesPagamento: z
    .array(sugestaoPagamentoSchema)
    .max(5, 'Máximo de 5 sugestões de pagamento')
    .optional(),
});

export type CriarOrcamentoDto = z.infer<typeof criarOrcamentoSchema>;

export const recusarSchema = z.object({
  motivo: z.string().trim().min(1, 'Informe o motivo').max(500),
});

export type RecusarDto = z.infer<typeof recusarSchema>;
