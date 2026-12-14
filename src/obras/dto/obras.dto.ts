import { z } from 'zod';
import type {
  atualizarAtividadeObraSchema,
  atualizarEtapaSchema,
  atualizarObraSchema,
  criarAditivoSchema,
  criarAtividadeSchema,
  criarEtapaSchema,
  listarObrasQuerySchema,
  responderRevisaoSchema,
  salvarCronogramaSchema,
} from '../../schemas/obras.js';

export type ListarObrasQueryInput = z.infer<typeof listarObrasQuerySchema>;
export type CriarEtapaInput = z.infer<typeof criarEtapaSchema>;
export type AtualizarEtapaInput = z.infer<typeof atualizarEtapaSchema>;
export type CriarAtividadeInput = z.infer<typeof criarAtividadeSchema>;
export type AtualizarAtividadeObraInput = z.infer<
  typeof atualizarAtividadeObraSchema
>;
export type CriarAditivoInput = z.infer<typeof criarAditivoSchema>;
export type AtualizarObraInput = z.infer<typeof atualizarObraSchema>;
export type SalvarCronogramaInput = z.infer<typeof salvarCronogramaSchema>;
export type ResponderRevisaoInput = z.infer<typeof responderRevisaoSchema>;

export const adicionarImagemObraSchema = z.object({
  dataUrl: z
    .string()
    .trim()
    .min(1, 'Imagem obrigatória')
    .max(2_000_000, 'Imagem muito grande (máx. 2 MB)'),
});

export type AdicionarImagemObraInput = z.infer<
  typeof adicionarImagemObraSchema
>;
