import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AppError } from '../lib/errors.js';
import { RetiradasKitService } from './retiradas-kit.service.js';

describe('RetiradasKitService', () => {
  const mockTx = {
    equipamento: { findUnique: vi.fn() },
    retiradaEquipamento: { findFirst: vi.fn(), create: vi.fn() },
    epi: { findUnique: vi.fn() },
    entregaEpi: { create: vi.fn() },
  };

  const mockPrisma = {
    user: { findUnique: vi.fn() },
    retiradaEquipamento: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    entregaEpi: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      aggregate: vi.fn(),
    },
    epi: { findUnique: vi.fn() },
    equipamento: { findUnique: vi.fn(), findMany: vi.fn() },
    listaCompraItem: { aggregate: vi.fn() },
    $transaction: vi.fn((cb: (tx: typeof mockTx) => unknown) => cb(mockTx)),
  };

  const service = new RetiradasKitService(mockPrisma as never);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('registra retirada de EPI com quantidade e data para o kit do colaborador', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 7,
      nome: 'João',
      ativo: true,
    });
    mockTx.epi.findUnique.mockResolvedValue({
      id: 3,
      nome: 'Capacete',
      ativo: true,
    });
    mockTx.entregaEpi.create.mockResolvedValue({ id: 55 });

    const res = await service.registrar({
      colaboradorId: 7,
      dataRetirada: '2026-12-28T10:00:00.000Z',
      observacao: 'Kit inicial',
      registradoPorId: 1,
      itens: [{ tipo: 'EPI', epiId: 3, quantidade: 2 }],
    });

    expect(res).toEqual({
      criados: [{ tipo: 'EPI', id: 55 }],
      total: 1,
    });
    expect(mockTx.entregaEpi.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        epiId: 3,
        colaboradorId: 7,
        quantidade: 2,
        status: 'EM_USO',
        observacao: 'Kit inicial',
      }),
    });
  });

  it('bloqueia retirada de equipamento que já está EM_USO', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 7,
      nome: 'João',
      ativo: true,
    });
    mockTx.equipamento.findUnique.mockResolvedValue({
      id: 12,
      descricao: 'Martelete',
      ativo: true,
      podeComporKit: true,
    });
    mockTx.retiradaEquipamento.findFirst.mockResolvedValue({
      id: 99,
      colaborador: { nome: 'Carlos' },
    });

    await expect(
      service.registrar({
        colaboradorId: 7,
        registradoPorId: 1,
        itens: [{ tipo: 'EQUIPAMENTO', equipamentoId: 12 }],
      }),
    ).rejects.toThrow(AppError);
  });

  it('bloqueia retirada para kit de equipamento com podeComporKit=false', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 7,
      nome: 'João',
      ativo: true,
    });
    mockTx.equipamento.findUnique.mockResolvedValue({
      id: 15,
      descricao: 'Furadeira Elétrica',
      ativo: true,
      podeComporKit: false,
    });

    await expect(
      service.registrar({
        colaboradorId: 7,
        registradoPorId: 1,
        itens: [{ tipo: 'EQUIPAMENTO', equipamentoId: 15 }],
      }),
    ).rejects.toThrow(AppError);
  });

  it('registra devolução de equipamento e EPI atualizando status e data', async () => {
    mockPrisma.retiradaEquipamento.findUnique.mockResolvedValue({
      id: 10,
      status: 'EM_USO',
      observacao: null,
    });
    mockPrisma.retiradaEquipamento.update.mockResolvedValue({
      id: 10,
      status: 'DEVOLVIDO',
    });

    const devEquip = await service.registrarDevolucao('equipamento', 10, {
      status: 'DEVOLVIDO',
      dataDevolucao: '2026-12-28T15:00:00.000Z',
    });
    expect(devEquip).toEqual({ id: 10, status: 'DEVOLVIDO' });

    mockPrisma.entregaEpi.findUnique.mockResolvedValue({
      id: 20,
      status: 'EM_USO',
      observacao: null,
    });
    mockPrisma.entregaEpi.update.mockResolvedValue({
      id: 20,
      status: 'PERDIDO',
    });

    const devEpi = await service.registrarDevolucao('epi', 20, {
      status: 'PERDIDO',
    });
    expect(devEpi).toEqual({ id: 20, status: 'PERDIDO' });
  });
});
