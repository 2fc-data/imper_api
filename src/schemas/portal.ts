import { z } from 'zod';
import { cpfCnpjValidator } from './usuarios.js';

export const atualizarPerfilSchema = z.object({
  nome: z
    .string()
    .trim()
    .min(2, 'Nome deve ter pelo menos 2 caracteres')
    .optional(),
  email: z
    .union([z.literal(''), z.string().trim().email('E-mail inválido')])
    .optional(),
  telefone: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => {
        if (!val || val.trim() === '') return true;
        const digits = val.replace(/\D/g, '');
        return digits.length >= 10 && digits.length <= 11;
      },
      {
        message: 'Telefone inválido. Informe DDD + número com 10 ou 11 dígitos',
      },
    ),
  cpfCnpj: cpfCnpjValidator,
});

export type AtualizarPerfilInput = z.infer<typeof atualizarPerfilSchema>;

export const recusarOrcamentoPortalSchema = z.object({
  motivo: z.string().trim().max(500).optional(),
});

export type RecusarOrcamentoPortalInput = z.infer<
  typeof recusarOrcamentoPortalSchema
>;

export const avaliarAtividadePortalSchema = z.object({
  nota: z
    .number()
    .int('Nota deve ser um número inteiro')
    .min(1, 'Nota mínima é 1')
    .max(5, 'Nota máxima é 5'),
  comentario: z
    .string()
    .trim()
    .max(1000, 'Comentário deve ter no máximo 1000 caracteres')
    .optional(),
});

export type AvaliarAtividadePortalInput = z.infer<
  typeof avaliarAtividadePortalSchema
>;

export const avaliarColaboradorPortalSchema = z.object({
  nota: z
    .number()
    .int('Nota deve ser um número inteiro')
    .min(1, 'Nota mínima é 1')
    .max(5, 'Nota máxima é 5'),
});

export type AvaliarColaboradorPortalInput = z.infer<
  typeof avaliarColaboradorPortalSchema
>;

export const solicitarRevisaoPortalSchema = z.object({
  motivo: z
    .string()
    .trim()
    .min(5, 'Motivo deve ter pelo menos 5 caracteres')
    .max(1000, 'Motivo deve ter no máximo 1000 caracteres'),
});

export type SolicitarRevisaoPortalInput = z.infer<
  typeof solicitarRevisaoPortalSchema
>;

export const aprovarAditivoPortalSchema = z.object({
  motivo: z.string().trim().max(500).optional(),
});

export type AprovarAditivoPortalInput = z.infer<
  typeof aprovarAditivoPortalSchema
>;

export const recusarAditivoPortalSchema = z.object({
  motivo: z
    .string()
    .trim()
    .min(5, 'Motivo deve ter pelo menos 5 caracteres')
    .max(1000, 'Motivo deve ter no máximo 1000 caracteres'),
});

export type RecusarAditivoPortalInput = z.infer<
  typeof recusarAditivoPortalSchema
>;
