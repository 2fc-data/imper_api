import { z } from 'zod';

export const StatusObraEnum = z.enum([
  'EM_PREPARACAO',
  'EM_EXECUCAO',
  'CONCLUIDA',
  'CANCELADA',
]);
export const UrgenciaEnum = z.enum(['NORMAL', 'URGENTE', 'URGENTISSIMO']);

export const listarObrasQuerySchema = z.object({
  status: StatusObraEnum.optional(),
  clienteId: z.coerce.number().optional(),
  busca: z.string().optional(),
});

export const criarEtapaSchema = z.object({
  nome: z.string().min(1, 'Nome é obrigatório'),
  etapaId: z.number().int().positive('etapaId é obrigatório'),
});

export const atualizarEtapaSchema = z
  .object({
    nome: z.string().min(1).optional(),
    inativo: z.boolean().optional(),
    ordem: z.number().int().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Ao menos um campo deve ser fornecido',
  });

export const materialItemSchema = z.object({
  materialId: z.number().int().positive(),
  quantidade: z.number().positive('Quantidade deve ser positiva'),
  custoUnitario: z.number().nonnegative().optional(),
});

export const epiItemSchema = z.object({
  epiId: z.number().int().positive(),
  quantidade: z.number().positive(),
});

export const equipamentoItemSchema = z.object({
  equipamentoId: z.number().int().positive(),
  quantidade: z.number().positive(),
});

export const criarAtividadeSchema = z.object({
  obraEtapaId: z.number().int().positive(),
  subServicoId: z.number().int().positive(),
  descricao: z.string().min(1),
  verboId: z.number().int().positive(),
  objetoId: z.number().int().positive(),
  localId: z.number().int().positive().optional(),
  caracteristicaId: z.number().int().positive().optional(),
  unidadeId: z.number().int().positive().optional(),
  quantidade: z.number().positive().optional(),
  areaM2: z.number().positive().optional(),
  moValorHora: z.number().nonnegative().optional(),
  moPessoas: z.number().int().positive().optional(),
  moHoras: z.number().positive().optional(),
  moValorTotal: z.number().nonnegative().optional(),
  materiaisValor: z.number().nonnegative().optional(),
  linhaValorTotal: z.number().nonnegative().optional(),
  ordem: z.number().int().optional(),
  materiais: z.array(materialItemSchema).optional(),
  epis: z.array(epiItemSchema).optional(),
  equipamentos: z.array(equipamentoItemSchema).optional(),
});

export const atualizarAtividadeObraSchema = z
  .object({
    updatedAt: z
      .string()
      .datetime({ message: 'updatedAt deve ser uma data ISO válida' }),
    descricao: z.string().min(1).optional(),
    quantidade: z.number().positive().optional(),
    areaM2: z.number().positive().optional(),
    moValorHora: z.number().nonnegative().optional(),
    moPessoas: z.number().int().positive().optional(),
    moHoras: z.number().positive().optional(),
    materiais: z.array(materialItemSchema).optional(),
    epis: z.array(epiItemSchema).optional(),
    equipamentos: z.array(equipamentoItemSchema).optional(),
  })
  .refine(
    (data) => {
      const keys = Object.keys(data).filter((k) => k !== 'updatedAt');
      return keys.length > 0;
    },
    { message: 'Ao menos um campo além de updatedAt deve ser fornecido' },
  );

const aditivoMaterialSchema = z.object({
  materialId: z.number().int().positive(),
  quantidade: z.number().positive(),
  custoUnitario: z.number().nonnegative().optional(),
});

const aditivoEpiSchema = z.object({
  epiId: z.number().int().positive(),
  quantidade: z.number().positive(),
  custoUnitario: z.number().nonnegative().optional(),
});

export const itemAditivoSchema = z.object({
  acrescimo: z.enum([
    'novaEtapa',
    'novaAtividade',
    'cancelarAtividade',
    'novoMaterial',
    'novoEpi',
    'prestadorTerceirizado',
  ]),
  nome: z.string().optional(),
  etapaId: z.number().int().positive().optional(),
  obraAtividadeId: z.string().optional(),
  tipo: z.enum(['SERVICO', 'MATERIAL', 'EQUIPAMENTO', 'EPI']).optional(),
  materialId: z.number().int().positive().optional(),
  epiId: z.number().int().positive().optional(),
  unidadeId: z.number().int().positive().optional(),
  quantidade: z.number().positive().optional(),
  valorUnitario: z.number().nonnegative().optional(),
  valorTotal: z.number().nonnegative().optional(),
  // Campos estruturados para novaAtividade (espelhando 2. Cobertura)
  subServicoId: z.number().int().positive().optional(),
  verboId: z.number().int().positive().optional(),
  objetoId: z.number().int().positive().optional(),
  localId: z.number().int().positive().nullable().optional(),
  caracteristicaId: z.number().int().positive().nullable().optional(),
  areaM2: z.number().positive().nullable().optional(),
  areaUnidade: z.enum(['m', 'm2', 'm3', 'un']).nullable().optional(),
  moValorHora: z.number().nonnegative().nullable().optional(),
  moPessoas: z.number().int().min(1).nullable().optional(),
  moHoras: z.number().nonnegative().nullable().optional(),
  materiais: z.array(aditivoMaterialSchema).optional(),
  epis: z.array(aditivoEpiSchema).optional(),
  // Campos estruturados para prestadorTerceirizado (ex.: locadora de equipamentos)
  prestadorNome: z.string().trim().min(1).max(150).optional(),
  prestadorFone: z.string().trim().max(40).nullable().optional(),
  prestadorCep: z.string().trim().max(20).nullable().optional(),
  dataLocacao: z.string().trim().nullable().optional(),
  dataDevolucao: z.string().trim().nullable().optional(),
  quantidadeDias: z.number().int().positive().optional(),
  valorDiaria: z.number().nonnegative().optional(),
});

export const criarAditivoSchema = z.object({
  descricao: z.string().min(1, 'Descrição é obrigatória'),
  valor: z.number().nonnegative('Valor deve ser não-negativo'),
  itens: z.array(itemAditivoSchema).min(1, 'Ao menos um item é obrigatório'),
});

export const FormaPagamentoEnum = z.enum([
  'DINHEIRO',
  'PIX',
  'CARTAO_CREDITO',
  'CARTAO_DEBITO',
  'BOLETO',
  'TRANSFERENCIA',
]);

export const atualizarObraSchema = z
  .object({
    urgencia: UrgenciaEnum.optional(),
    status: StatusObraEnum.optional(),
    observacoes: z.string().optional(),
    formaPagamento: FormaPagamentoEnum.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Ao menos um campo deve ser fornecido',
  });

export const salvarCronogramaSchema = z.object({
  atividades: z
    .array(
      z.object({
        atividadeId: z.string().min(1, 'atividadeId é obrigatório'),
        dataPrevista: z
          .union([
            z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida'),
            z.string().datetime({ offset: true, message: 'Data inválida' }),
          ])
          .nullable(),
      }),
    )
    .min(1, 'Informe ao menos uma atividade'),
});

export type SalvarCronogramaInput = z.infer<typeof salvarCronogramaSchema>;

export const responderRevisaoSchema = z.object({
  resposta: z
    .string()
    .trim()
    .max(1000, 'Resposta deve ter no máximo 1000 caracteres')
    .optional(),
});

export type ResponderRevisaoInput = z.infer<typeof responderRevisaoSchema>;
