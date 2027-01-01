import { ObrasService } from './obras.service.js';

const mockTx = {
  obra: { create: vi.fn(), update: vi.fn() },
  obraEtapa: { create: vi.fn() },
  obraAtividade: { create: vi.fn(), update: vi.fn() },
  obraAtividadeMaterial: { create: vi.fn(), deleteMany: vi.fn() },
  aditivoObra: {
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  aditivoObraItem: { createMany: vi.fn() },
};

const mockPrisma = {
  obra: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  obraEtapa: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  obraAtividade: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  aditivoObra: {
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  material: {
    findMany: vi.fn(),
  },
  epi: {
    findMany: vi.fn(),
  },
  notificacao: {
    createMany: vi.fn(),
  },
  $transaction: vi.fn(
    async (arg: ((tx: typeof mockTx) => unknown) | Promise<unknown>[]) =>
      typeof arg === 'function' ? arg(mockTx) : Promise.all(arg),
  ),
};

describe('ObrasService', () => {
  let service: ObrasService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ObrasService(mockPrisma as any);
  });

  describe('listar', () => {
    it('retorna a lista de obras formatada', async () => {
      mockPrisma.obra.findMany.mockResolvedValue([
        { id: 1, codigo: 'OBR-0001', status: 'EM_PREPARACAO' },
      ]);

      const result = await service.listar({});
      expect(result.obras).toHaveLength(1);
      expect(result.obras[0].codigo).toBe('OBR-0001');
    });
  });

  describe('detalhar', () => {
    it('lança 404 se a obra não for encontrada', async () => {
      mockPrisma.obra.findUnique.mockResolvedValue(null);
      await expect(service.detalhar(999)).rejects.toThrow(
        'Obra não encontrada',
      );
    });

    it('retorna os detalhes da obra', async () => {
      const mockObra = { id: 1, codigo: 'OBR-0001', etapas: [] };
      mockPrisma.obra.findUnique.mockResolvedValue(mockObra);

      const result = await service.detalhar(1);
      expect(result.obra.codigo).toBe('OBR-0001');
    });
  });

  describe('concluir', () => {
    it('lança 404 se a obra não for encontrada', async () => {
      mockPrisma.obra.findUnique.mockResolvedValue(null);
      await expect(service.concluir(999, 1)).rejects.toThrow(
        'Obra não encontrada',
      );
    });

    it.each(['CONCLUIDA', 'CANCELADA'])(
      'lança 409 se a obra já estiver encerrada (%s)',
      async (status) => {
        mockPrisma.obra.findUnique.mockResolvedValue({
          id: 1,
          status,
          etapas: [],
        });
        await expect(service.concluir(1, 1)).rejects.toThrow(
          'Obra já está encerrada',
        );
      },
    );

    it('lança 409 se existirem execuções não concluídas', async () => {
      mockPrisma.obra.findUnique.mockResolvedValue({
        id: 1,
        status: 'EM_EXECUCAO',
        etapas: [
          {
            atividades: [
              {
                execucoes: [
                  { id: 20, status: 'CONCLUIDA' },
                  { id: 21, status: 'EM_ANDAMENTO' },
                ],
              },
            ],
          },
        ],
      });
      await expect(service.concluir(1, 1)).rejects.toThrow(
        'Existem 1 execuções pendentes',
      );
    });

    it('conclui a obra com sucesso quando todas as execuções estiverem concluídas ou canceladas', async () => {
      mockPrisma.obra.findUnique.mockResolvedValue({
        id: 1,
        status: 'EM_EXECUCAO',
        etapas: [
          {
            atividades: [
              {
                execucoes: [
                  { id: 20, status: 'CONCLUIDA' },
                  { id: 21, status: 'CANCELADA' },
                ],
              },
            ],
          },
          { atividades: [] },
        ],
      });
      mockPrisma.obra.update.mockResolvedValue({ id: 1, status: 'CONCLUIDA' });

      const result = await service.concluir(1, 1);
      expect(result.obra.status).toBe('CONCLUIDA');
      expect(mockPrisma.obra.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { status: 'CONCLUIDA' },
      });
    });
  });

  describe('aditivos', () => {
    it('cria aditivo no status PENDENTE persistindo itens', async () => {
      mockPrisma.obra.findUnique.mockResolvedValue({
        id: 1,
        status: 'EM_EXECUCAO',
      });
      mockPrisma.material.findMany.mockResolvedValue([
        { id: 7, nome: 'Tinta', unidadeId: 1 },
      ]);
      mockTx.aditivoObra.create.mockResolvedValue({
        id: 1,
        obraId: 1,
        descricao: 'Teste',
        valor: 500,
        status: 'PENDENTE',
      });
      mockTx.aditivoObraItem.createMany.mockResolvedValue({ count: 1 });
      mockTx.aditivoObra.findUnique.mockResolvedValue({
        id: 1,
        obraId: 1,
        descricao: 'Teste',
        valor: 500,
        status: 'PENDENTE',
        itens: [],
      });

      const result = await service.criarAditivo(1, {
        descricao: 'Teste',
        valor: 500,
        itens: [
          {
            acrescimo: 'novoMaterial',
            tipo: 'MATERIAL',
            materialId: 7,
            quantidade: 2,
            valorUnitario: 100,
          },
        ],
      });
      expect(result.aditivo.status).toBe('PENDENTE');
      expect(mockTx.aditivoObraItem.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.arrayContaining([
            expect.objectContaining({
              materialId: 7,
              tipo: 'MATERIAL',
              quantidade: 2,
              valorTotal: 200,
            }),
          ]),
        }),
      );
      // valor do aditivo = soma dos itens
      expect(mockTx.aditivoObra.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ valor: 200, status: 'PENDENTE' }),
        }),
      );
    });

    it('cria aditivo com prestador terceirizado/locação calculando dias x diária e detalhesJson', async () => {
      mockPrisma.obra.findUnique.mockResolvedValue({
        id: 10,
        status: 'PLANEJADA',
      });
      mockTx.aditivoObra.create.mockResolvedValue({
        id: 2,
        obraId: 10,
        descricao: 'Locação de andaime',
        valor: 750,
        status: 'PENDENTE',
      });
      mockTx.aditivoObraItem.createMany.mockResolvedValue({ count: 1 });
      mockTx.aditivoObra.findUnique.mockResolvedValue({
        id: 2,
        obraId: 10,
        descricao: 'Locação de andaime',
        valor: 750,
        status: 'PENDENTE',
        itens: [],
      });

      await service.criarAditivo(10, {
        descricao: 'Locação de andaime',
        valor: 0,
        itens: [
          {
            acrescimo: 'prestadorTerceirizado',
            nome: 'Andaime Tubular',
            prestadorNome: 'Locadora Alfa Ltda',
            prestadorFone: '(35) 99999-0000',
            prestadorCep: '37701-000',
            dataLocacao: '2026-12-30',
            dataDevolucao: '2027-01-04',
            quantidadeDias: 5,
            valorDiaria: 150,
          },
        ],
      });

      expect(mockTx.aditivoObraItem.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.arrayContaining([
            expect.objectContaining({
              tipo: 'EQUIPAMENTO',
              nome: 'Andaime Tubular',
              quantidade: 5,
              valorUnitario: 150,
              valorTotal: 750,
              detalhesJson: expect.objectContaining({
                prestadorNome: 'Locadora Alfa Ltda',
                prestadorFone: '(35) 99999-0000',
                prestadorCep: '37701-000',
                dataLocacao: '2026-12-30',
                dataDevolucao: '2027-01-04',
                quantidadeDias: 5,
                valorDiaria: 150,
              }),
            }),
          ]),
        }),
      );
      expect(mockTx.aditivoObra.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ valor: 750, status: 'PENDENTE' }),
        }),
      );
    });

    it('aprova aditivo e incrementa valor contratado da Obra', async () => {
      mockPrisma.aditivoObra.findUnique.mockResolvedValue({
        id: 1,
        obraId: 10,
        valor: 1000,
        status: 'PENDENTE',
      });
      mockTx.aditivoObra.updateMany.mockResolvedValue({ count: 1 });
      mockTx.aditivoObra.findUnique.mockResolvedValue({
        id: 1,
        obraId: 10,
        valor: 1000,
        status: 'APROVADO',
      });

      const result = await service.aprovarAditivo(1, 2);
      expect(result.aditivo.status).toBe('APROVADO');
      expect(mockTx.obra.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 10 },
          data: { valorContratado: { increment: 1000 } },
        }),
      );
    });

    it('recusa aditivo alterando status para RECUSADO', async () => {
      mockPrisma.aditivoObra.findUnique
        .mockResolvedValueOnce({
          id: 1,
          status: 'PENDENTE',
        })
        .mockResolvedValueOnce({
          id: 1,
          status: 'RECUSADO',
        });
      mockPrisma.aditivoObra.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.recusarAditivo(1, 2);
      expect(result.aditivo.status).toBe('RECUSADO');
    });
  });

  describe('salvarCronograma', () => {
    it('bloqueia quem não tem permissão para editar obra', async () => {
      await expect(
        service.salvarCronograma(
          1,
          { atividades: [{ atividadeId: 'a1', dataPrevista: '2026-12-01' }] },
          [],
        ),
      ).rejects.toThrow('Permissão para editar obra necessária');
    });

    it('lança 404 quando a obra não existe', async () => {
      mockPrisma.obra.findUnique.mockResolvedValue(null);

      await expect(
        service.salvarCronograma(
          1,
          { atividades: [{ atividadeId: 'a1', dataPrevista: null }] },
          ['editar_obra'],
        ),
      ).rejects.toThrow('Obra não encontrada');
    });

    it('rejeita atividade que não pertence à obra', async () => {
      mockPrisma.obra.findUnique.mockResolvedValue({ id: 1 });
      mockPrisma.obraAtividade.findMany.mockResolvedValue([{ id: 'a1' }]);

      await expect(
        service.salvarCronograma(
          1,
          {
            atividades: [
              { atividadeId: 'a1', dataPrevista: '2026-12-01' },
              { atividadeId: 'a2', dataPrevista: '2026-12-02' },
            ],
          },
          ['editar_obra'],
        ),
      ).rejects.toThrow('Atividade não pertence a esta obra');
    });

    it('atualiza as datas previstas em lote', async () => {
      mockPrisma.obra.findUnique.mockResolvedValue({ id: 1 });
      mockPrisma.obraAtividade.findMany.mockResolvedValue([
        { id: 'a1' },
        { id: 'a2' },
      ]);
      mockPrisma.obraAtividade.update.mockResolvedValue({});

      const result = await service.salvarCronograma(
        1,
        {
          atividades: [
            { atividadeId: 'a1', dataPrevista: '2026-12-01' },
            { atividadeId: 'a2', dataPrevista: null },
          ],
        },
        ['editar_obra'],
      );

      expect(result).toEqual({ atualizadas: 2 });
      expect(mockPrisma.obraAtividade.update).toHaveBeenCalledWith({
        where: { id: 'a1' },
        data: { dataPrevista: new Date('2026-12-01') },
      });
      expect(mockPrisma.obraAtividade.update).toHaveBeenCalledWith({
        where: { id: 'a2' },
        data: { dataPrevista: null },
      });
    });
  });

  describe('responderRevisao', () => {
    it('lança 404 quando a atividade não existe', async () => {
      mockPrisma.obraAtividade.findUnique.mockResolvedValue(null);

      await expect(service.responderRevisao('a1', 2, {})).rejects.toThrow(
        'Atividade não encontrada',
      );
    });

    it('lança 400 quando não há revisão pendente', async () => {
      mockPrisma.obraAtividade.findUnique.mockResolvedValue({
        id: 'a1',
        revisaoSolicitada: false,
      });

      await expect(service.responderRevisao('a1', 2, {})).rejects.toThrow(
        'Não há revisão pendente para esta atividade',
      );
    });

    it('responde a revisão, limpa o flag e notifica o cliente', async () => {
      mockPrisma.obraAtividade.findUnique.mockResolvedValue({
        id: 'a1',
        descricao: 'Pintura',
        revisaoSolicitada: true,
        obraEtapa: {
          obraId: 10,
          obra: { id: 10, codigo: 'OBR-010', userId: 7 },
        },
      });
      mockPrisma.obraAtividade.update.mockResolvedValue({
        id: 'a1',
        revisaoSolicitada: false,
      });
      mockPrisma.notificacao.createMany.mockResolvedValue({ count: 1 });

      const result = await service.responderRevisao('a1', 2, {
        resposta: 'Ajustado',
      });

      expect(result.revisaoSolicitada).toBe(false);
      expect(mockPrisma.obraAtividade.update).toHaveBeenCalledWith({
        where: { id: 'a1' },
        data: expect.objectContaining({
          revisaoSolicitada: false,
          revisaoRespondidaPorId: 2,
          revisaoResposta: 'Ajustado',
        }),
      });
      expect(mockPrisma.notificacao.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            userId: 7,
            titulo: expect.stringContaining('Revisão respondida'),
            obraId: 10,
          }),
        ],
      });
    });
  });
});
