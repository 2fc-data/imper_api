import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ExecucaoService } from './execucao.service.js';

const mockPrisma = {
  execucaoAtividade: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  user: {
    findUnique: vi.fn(),
  },
};

const service = new ExecucaoService(mockPrisma as unknown as PrismaService);

describe('ExecucaoService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('listar inclui atribuidoA e obra completa (cliente e endereço)', async () => {
    mockPrisma.execucaoAtividade.findMany.mockResolvedValue([]);
    await service.listar();
    expect(mockPrisma.execucaoAtividade.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          atribuidoA: { select: { id: true, nome: true } },
          atividade: {
            include: {
              obraEtapa: {
                include: {
                  obra: {
                    select: {
                      id: true,
                      codigo: true,
                      user: { select: { nome: true } },
                      endereco: {
                        select: {
                          logradouro: true,
                          numero: true,
                          bairro: true,
                          cidade: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        }),
      }),
    );
  });

  it('atribuirColaborador valida usuário e atualiza atribuidoAId', async () => {
    mockPrisma.execucaoAtividade.findUnique.mockResolvedValue({ id: 'exe-1' });
    mockPrisma.user.findUnique.mockResolvedValue({ id: 5 });
    mockPrisma.execucaoAtividade.update.mockResolvedValue({
      id: 'exe-1',
      atribuidoAId: 5,
      atribuidoA: { id: 5, nome: 'Carlos' },
    });

    const res = await service.atribuirColaborador('exe-1', 5);
    expect(mockPrisma.execucaoAtividade.update).toHaveBeenCalledWith({
      where: { id: 'exe-1' },
      data: { atribuidoAId: 5 },
      include: { atribuidoA: { select: { id: true, nome: true } } },
    });
    expect(res.atribuidoA?.nome).toBe('Carlos');
  });

  it('atribuirColaborador lança NotFoundException quando colaborador não existe', async () => {
    mockPrisma.execucaoAtividade.findUnique.mockResolvedValue({ id: 'exe-1' });
    mockPrisma.user.findUnique.mockResolvedValue(null);

    await expect(service.atribuirColaborador('exe-1', 999)).rejects.toThrow(
      NotFoundException,
    );
  });
});
