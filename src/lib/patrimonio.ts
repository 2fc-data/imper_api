import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service.js';

type Delegates = Pick<PrismaService, 'equipamento' | 'epi'>;

export interface PatrimonioExclusao {
  tabela: 'equipamento' | 'epi';
  id: number;
}

/**
 * Normaliza um número de patrimônio vindo do cliente.
 * Retorna `null` quando o valor está vazio (campo opcional).
 */
export function normalizarPatrimonio(valor?: string | null): string | null {
  if (typeof valor !== 'string') return null;
  const limpo = valor.trim();
  return limpo.length > 0 ? limpo : null;
}

/**
 * A sequência de patrimônio é compartilhada entre equipamentos e EPIs:
 * um número já usado em qualquer um dos cadastros não pode ser
 * atribuído a outro registro.
 *
 * @param exclusao registro atual a desconsiderar (usado na atualização).
 */
export async function patrimonioJaUtilizado(
  prisma: Delegates,
  valor: string | null | undefined,
  exclusao?: PatrimonioExclusao,
): Promise<boolean> {
  const patrimonio = normalizarPatrimonio(valor);
  if (!patrimonio) return false;

  const whereEquipamento: Prisma.EquipamentoWhereInput = {
    numeroPatrimonio: patrimonio,
    ...(exclusao?.tabela === 'equipamento' ? { NOT: { id: exclusao.id } } : {}),
  };
  const whereEpi: Prisma.EpiWhereInput = {
    numeroPatrimonio: patrimonio,
    ...(exclusao?.tabela === 'epi' ? { NOT: { id: exclusao.id } } : {}),
  };

  const [equipamento, epi] = await Promise.all([
    prisma.equipamento.findFirst({ where: whereEquipamento }),
    prisma.epi.findFirst({ where: whereEpi }),
  ]);

  return Boolean(equipamento || epi);
}
