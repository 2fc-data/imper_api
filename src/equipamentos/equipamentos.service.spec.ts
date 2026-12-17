import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EquipamentosService } from './equipamentos.service.js';

const mockPrisma = {
  equipamento: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  epi: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
  },
};

const mockLookup = { criarCrud: vi.fn(() => ({})) };

function servico() {
  return new EquipamentosService(mockPrisma as any, mockLookup as any);
}

beforeEach(() => {
  vi.resetAllMocks();
  mockLookup.criarCrud.mockReturnValue({});
});

describe('EquipamentosService', () => {
  describe('proximoCodigo', () => {
    it('retorna o maior código sequencial incrementado', async () => {
      mockPrisma.equipamento.findMany.mockResolvedValue([
        { codigo: 'EQP-002' },
        { codigo: 'EQP-010' },
      ]);

      await expect(servico().proximoCodigo()).resolves.toEqual({
        codigo: 'EQP-011',
      });
      expect(mockPrisma.equipamento.findMany).toHaveBeenCalledWith({
        where: { codigo: { startsWith: 'EQP-' } },
        select: { codigo: true },
      });
    });
  });

  describe('patrimoniosDisponiveis', () => {
    it('retorna lacunas e próximo quando há patrimônios cadastrados', async () => {
      mockPrisma.equipamento.findMany.mockResolvedValue([
        { numeroPatrimonio: '2' },
        { numeroPatrimonio: '5' },
      ]);
      mockPrisma.epi.findMany.mockResolvedValue([]);

      const res = await servico().patrimoniosDisponiveis();
      expect(res).toEqual({
        disponiveis: [1, 3, 4],
        proximo: 6,
        existentes: [2, 5],
      });
    });

    it('retorna proximo=1 quando não há patrimônios cadastrados', async () => {
      mockPrisma.equipamento.findMany.mockResolvedValue([]);
      mockPrisma.epi.findMany.mockResolvedValue([]);

      const res = await servico().patrimoniosDisponiveis();
      expect(res).toEqual({
        disponiveis: [],
        proximo: 1,
        existentes: [],
      });
    });

    it('não oferece patrimônios já usados por EPIs (sequência compartilhada)', async () => {
      mockPrisma.equipamento.findMany.mockResolvedValue([
        { numeroPatrimonio: '2' },
      ]);
      mockPrisma.epi.findMany.mockResolvedValue([{ numeroPatrimonio: '3' }]);

      const res = await servico().patrimoniosDisponiveis();
      expect(res.existentes).toEqual([2, 3]);
      expect(res.disponiveis).not.toContain(3);
      expect(res.proximo).toBe(4);
    });

    it('limita o número de lacunas mesmo com um patrimônio atípico distante', async () => {
      mockPrisma.equipamento.findMany.mockResolvedValue([
        { numeroPatrimonio: '60538' },
      ]);
      mockPrisma.epi.findMany.mockResolvedValue([]);

      const res = await servico().patrimoniosDisponiveis();
      expect(res.disponiveis.length).toBeLessThanOrEqual(2000);
      expect(res.disponiveis).not.toContain(60538);
      expect(res.proximo).toBe(60539);
    });
  });

  describe('listar', () => {
    it('calcula estoqueAtual a partir da qtde. mínima + itens CONFERIDOS', async () => {
      mockPrisma.equipamento.findMany.mockResolvedValue([
        {
          id: 1,
          descricao: 'BETONEIRA',
          quantidadeMinima: '5.000',
          itensListaCompra: [{ quantidade: '2.000' }, { quantidade: '1.500' }],
        },
        {
          id: 2,
          descricao: 'ANDAIME',
          quantidadeMinima: null,
          itensListaCompra: [],
        },
      ]);

      const res = await servico().listar();

      expect(res[0].totalConferido).toBe(3.5);
      expect(res[0].estoqueAtual).toBe(8.5);
      expect(res[1].totalConferido).toBe(0);
      expect(res[1].estoqueAtual).toBe(0);

      const include = mockPrisma.equipamento.findMany.mock.calls[0][0].include;
      expect(include.itensListaCompra).toEqual({
        where: { status: 'CONFERIDO' },
        select: { quantidade: true },
      });
    });
  });

  describe('criar', () => {
    it('gera o código e ignora o código enviado pelo cliente', async () => {
      mockPrisma.equipamento.findFirst.mockResolvedValue(null);
      mockPrisma.equipamento.findMany.mockResolvedValue([]);
      mockPrisma.equipamento.create.mockResolvedValue({
        id: 1,
        codigo: 'EQP-001',
        descricao: 'BETONEIRA',
      });

      await servico().criar({
        codigo: 'EQP-999',
        descricao: 'betoneira',
        statusId: 1,
      });

      const payload = mockPrisma.equipamento.create.mock.calls[0][0].data;
      expect(payload.codigo).toBe('EQP-001');
      expect(payload.descricao).toBe('BETONEIRA');
    });

    it('mantém a validação de descrição duplicada', async () => {
      mockPrisma.equipamento.findFirst.mockResolvedValue({ id: 2 });

      await expect(
        servico().criar({ descricao: 'betoneira', statusId: 1 }),
      ).rejects.toThrow('Equipamento já cadastrado');
    });

    it('rejeita patrimônio já utilizado por um EPI', async () => {
      mockPrisma.equipamento.findFirst.mockResolvedValue(null);
      mockPrisma.epi.findFirst.mockResolvedValue({ id: 7 });

      await expect(
        servico().criar({
          descricao: 'ANDAIME',
          statusId: 1,
          numeroPatrimonio: '25',
        }),
      ).rejects.toThrow('Patrimônio já cadastrado');
      expect(mockPrisma.equipamento.create).not.toHaveBeenCalled();
    });

    it('rejeita patrimônio já utilizado por outro equipamento', async () => {
      mockPrisma.equipamento.findFirst
        .mockResolvedValueOnce(null) // descrição
        .mockResolvedValueOnce({ id: 3 }); // patrimônio
      mockPrisma.epi.findFirst.mockResolvedValue(null);

      await expect(
        servico().criar({
          descricao: 'ANDAIME',
          statusId: 1,
          numeroPatrimonio: '25',
        }),
      ).rejects.toThrow('Patrimônio já cadastrado');
      expect(mockPrisma.equipamento.create).not.toHaveBeenCalled();
    });
  });

  describe('atualizar', () => {
    it('ignora o código enviado no update', async () => {
      mockPrisma.equipamento.findUnique.mockResolvedValue({ id: 1 });
      mockPrisma.equipamento.findFirst.mockResolvedValue(null);
      mockPrisma.equipamento.update.mockResolvedValue({ id: 1 });

      await servico().atualizar(1, {
        codigo: 'EQP-999',
        descricao: 'betoneira',
      });

      const payload = mockPrisma.equipamento.update.mock.calls[0][0].data;
      expect(payload).not.toHaveProperty('codigo');
      expect(payload.descricao).toBe('BETONEIRA');
    });
  });
});
