import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  montarRotuloAtividade,
  PlanejamentoService,
} from './planejamento.service.js';

describe('PlanejamentoService', () => {
  let service: PlanejamentoService;

  const mockTx = {
    obra: { update: vi.fn() },
    execucaoAtividade: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    separacao: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    separacaoItem: {
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    obraAtividade: {
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
  };

  const mockPrisma = {
    obra: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    user: {
      findMany: vi.fn(),
    },
    veiculo: {
      findMany: vi.fn(),
    },
    epi: {
      findMany: vi.fn(),
    },
    equipamento: {
      findMany: vi.fn(),
    },
    material: {
      findMany: vi.fn(),
    },
    execucaoAtividade: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    obraAtividade: {
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(async (fn: (tx: typeof mockTx) => unknown) =>
      fn(mockTx),
    ),
  };

  const mockWhatsApp = {
    enviarMensagem: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    service = new PlanejamentoService(mockPrisma as any, mockWhatsApp as any);
  });

  describe('salvarPlanejamento com múltiplos colaboradores', () => {
    it('cria/atualiza execuções para todos os colaboradores selecionados na atividade', async () => {
      mockPrisma.obra.findUnique.mockResolvedValue({
        id: 1,
        codigo: 'OBR-001',
        statusWhatsapp: 'PENDENTE',
        etapas: [],
      });

      // Simula que para a atividade não havia execuções prévias
      mockTx.execucaoAtividade.findMany.mockResolvedValue([]);
      mockTx.execucaoAtividade.create
        .mockResolvedValueOnce({ id: 'exec-1' })
        .mockResolvedValueOnce({ id: 'exec-2' });
      mockTx.separacao.findFirst.mockResolvedValue(null);
      mockTx.separacao.count.mockResolvedValue(0);
      mockTx.separacao.create.mockResolvedValue({ id: 10 });
      mockPrisma.veiculo.findMany.mockResolvedValue([]);

      // Mock para a chamada subsequente de obterPlanejamento
      vi.spyOn(service, 'obterPlanejamento').mockResolvedValue({
        obra: { id: 1 } as any,
        catalogos: {} as any,
      });

      const resultado = await service.salvarPlanejamento(
        1,
        {
          dispararAgora: false,
          atividades: [
            {
              atividadeId: 'ativ-100',
              colaboradoresIds: [10, 20],
              colaboradorId: 10,
              dataPrevisao: '2026-11-10',
              veiculoId: 2,
              materiais: [{ materialId: 1, quantidade: 5 }],
              epis: [{ epiId: 2, quantidade: 2 }],
              equipamentos: [{ equipamentoId: 3 }],
            },
          ],
        },
        99,
      );

      // Deve ter criado execução para o colaborador 10 e para o 20
      expect(mockTx.execucaoAtividade.create).toHaveBeenCalledTimes(2);
      expect(mockTx.execucaoAtividade.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            atividadeId: 'ativ-100',
            atribuidoAId: 10,
          }),
        }),
      );
      expect(mockTx.execucaoAtividade.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            atividadeId: 'ativ-100',
            atribuidoAId: 20,
          }),
        }),
      );

      // Separação de insumos é criada vinculada à execução primária (exec-1)
      expect(mockTx.separacao.create).toHaveBeenCalledTimes(1);
      expect(mockTx.separacao.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            executucaoAtividadeId: 'exec-1',
          }),
        }),
      );

      expect(resultado).toBeDefined();
    });
  });

  describe('salvarPlanejamento - veículo em manutenção', () => {
    const baseObra = {
      id: 1,
      codigo: 'OBR-001',
      statusWhatsapp: 'PENDENTE',
      etapas: [],
    };

    const salvarComVeiculo = (dataPrevisao: string | null) => {
      mockPrisma.obra.findUnique.mockResolvedValue(baseObra);
      vi.spyOn(service, 'obterPlanejamento').mockResolvedValue({
        obra: { id: 1 } as any,
        catalogos: {} as any,
      });
      mockTx.execucaoAtividade.findMany.mockResolvedValue([]);
      mockTx.execucaoAtividade.create.mockResolvedValue({ id: 'exec-1' });
      mockTx.separacao.findFirst.mockResolvedValue(null);
      mockTx.separacao.count.mockResolvedValue(0);
      mockTx.separacao.create.mockResolvedValue({ id: 10 });

      return service.salvarPlanejamento(
        1,
        {
          dispararAgora: false,
          atividades: [
            {
              atividadeId: 'ativ-100',
              colaboradoresIds: [10],
              colaboradorId: 10,
              dataPrevisao,
              veiculoId: 2,
              materiais: [],
              epis: [],
              equipamentos: [],
            },
          ],
        },
        99,
      );
    };

    it('recusa o salvamento quando o veículo está em manutenção na data prevista', async () => {
      mockPrisma.veiculo.findMany.mockResolvedValue([
        {
          id: 2,
          nome: 'Kombi',
          manutencoes: [
            {
              data: new Date('2026-11-10T00:00:00.000Z'),
              dataSaida: new Date('2026-11-13T00:00:00.000Z'),
              status: 'EM_ANDAMENTO',
            },
          ],
        },
      ]);

      await expect(salvarComVeiculo('2026-11-11')).rejects.toThrow(
        /Kombi.*em manutenção na data prevista 11\/11\/2026/,
      );
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('permite o veículo quando a data está fora da janela de manutenção', async () => {
      mockPrisma.veiculo.findMany.mockResolvedValue([
        {
          id: 2,
          nome: 'Kombi',
          manutencoes: [
            {
              data: new Date('2026-11-10T00:00:00.000Z'),
              dataSaida: new Date('2026-11-13T00:00:00.000Z'),
              status: 'EM_ANDAMENTO',
            },
          ],
        },
      ]);

      await expect(salvarComVeiculo('2026-11-20')).resolves.toBeDefined();
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('não bloqueia manutenção já concluída', async () => {
      mockPrisma.veiculo.findMany.mockResolvedValue([
        {
          id: 2,
          nome: 'Kombi',
          manutencoes: [
            {
              data: new Date('2026-11-10T00:00:00.000Z'),
              dataSaida: new Date('2026-11-13T00:00:00.000Z'),
              status: 'CONCLUIDA',
            },
          ],
        },
      ]);

      await expect(salvarComVeiculo('2026-11-11')).resolves.toBeDefined();
    });

    it('não consulta veículos quando nenhuma atividade tem veículo + data', async () => {
      mockPrisma.obra.findUnique.mockResolvedValue(baseObra);
      vi.spyOn(service, 'obterPlanejamento').mockResolvedValue({
        obra: { id: 1 } as any,
        catalogos: {} as any,
      });
      mockTx.execucaoAtividade.findMany.mockResolvedValue([]);
      mockTx.execucaoAtividade.create.mockResolvedValue({ id: 'exec-1' });
      mockTx.separacao.findFirst.mockResolvedValue(null);
      mockTx.separacao.count.mockResolvedValue(0);
      mockTx.separacao.create.mockResolvedValue({ id: 10 });

      await service.salvarPlanejamento(
        1,
        {
          dispararAgora: false,
          atividades: [
            {
              atividadeId: 'ativ-100',
              colaboradoresIds: [10],
              dataPrevisao: null,
              veiculoId: 2,
              materiais: [],
              epis: [],
              equipamentos: [],
            },
          ],
        },
        99,
      );

      expect(mockPrisma.veiculo.findMany).not.toHaveBeenCalled();
    });
  });

  describe('obterPlanejamento - catálogo de colaboradores', () => {
    it('filtra catálogo de colaboradores especialistas somente com papéis de Colaboradores', async () => {
      mockPrisma.obra.findUnique.mockResolvedValue({
        id: 1,
        codigo: 'OBR-001',
        status: 'EM_PREPARACAO',
        dataInicioPrevista: null,
        dataDisparoWhatsapp: null,
        statusWhatsapp: 'PENDENTE',
        user: { nome: 'Cliente Teste' },
        endereco: null,
        etapas: [],
      });

      mockPrisma.user.findMany.mockResolvedValue([
        {
          id: 5,
          nome: 'Colaborador Um',
          telefone: '1234',
          cargo: { id: 1, nome: 'Impermeabilizador' },
          papeis: [{ papel: { id: 1, nome: 'COLABORADOR' } }],
        },
      ]);
      mockPrisma.veiculo.findMany.mockResolvedValue([]);
      mockPrisma.epi.findMany.mockResolvedValue([]);
      mockPrisma.equipamento.findMany.mockResolvedValue([]);
      mockPrisma.material.findMany.mockResolvedValue([]);

      const resultado = await service.obterPlanejamento(1);

      expect(mockPrisma.user.findMany).toHaveBeenCalledTimes(1);
      const callArg = mockPrisma.user.findMany.mock.calls[0][0];
      expect(callArg.where).toEqual(
        expect.objectContaining({
          ativo: true,
          papeis: {
            some: {
              papel: {
                nome: {
                  in: [
                    'COLABORADOR',
                    'Colaborador',
                    'Colaboradores',
                    'COLABORADORES',
                  ],
                },
              },
            },
          },
        }),
      );
      // Garante que não inclui filtro genérico por qualquer cargo
      expect(callArg.where.OR).toBeUndefined();
      expect(callArg.where.cargoId).toBeUndefined();

      expect(resultado.catalogos.colaboradores).toHaveLength(1);
      expect(resultado.catalogos.colaboradores[0].nome).toBe('Colaborador Um');
    });

    it('inclui as janelas de manutenção em aberto no catálogo de veículos', async () => {
      mockPrisma.obra.findUnique.mockResolvedValue({
        id: 1,
        codigo: 'OBR-001',
        status: 'EM_PREPARACAO',
        dataInicioPrevista: null,
        dataDisparoWhatsapp: null,
        statusWhatsapp: 'PENDENTE',
        user: { nome: 'Cliente Teste' },
        endereco: null,
        etapas: [],
      });
      mockPrisma.user.findMany.mockResolvedValue([]);
      mockPrisma.veiculo.findMany.mockResolvedValue([
        {
          id: 2,
          nome: 'Kombi',
          placa: 'ABC-1234',
          modelo: null,
          manutencoes: [
            {
              data: '2026-11-10T00:00:00.000Z',
              dataSaida: null,
              status: 'EM_ANDAMENTO',
            },
          ],
        },
      ]);
      mockPrisma.epi.findMany.mockResolvedValue([]);
      mockPrisma.equipamento.findMany.mockResolvedValue([]);
      mockPrisma.material.findMany.mockResolvedValue([]);

      const resultado = await service.obterPlanejamento(1);

      const arg = mockPrisma.veiculo.findMany.mock.calls[0][0];
      expect(arg.where).toEqual({ ativo: true });
      expect(arg.select.manutencoes.where.status).toEqual({
        notIn: ['CONCLUIDA', 'CANCELADA'],
      });
      expect(resultado.catalogos.veiculos[0].manutencoes).toHaveLength(1);
    });
  });

  describe('dispararWhatsapp - status por atividade', () => {
    const fixture = (telefone: string | null, atividade: any = {}) => ({
      obra: {
        id: 1,
        codigo: 'OBR-001',
        enderecoCompleto: 'Rua X, 100',
        etapas: [
          {
            nome: 'Fundação',
            atividades: [
              {
                id: 'ativ-1',
                descricao: 'Aplicar impermeabilizante',
                execucoes: [
                  {
                    atribuidoA: { id: 10, nome: 'João', telefone },
                    tokenAcesso: 'tok-1',
                    dataPrevisao: '2026-11-10',
                    separacoes: [],
                  },
                ],
                ...atividade,
              },
            ],
          },
        ],
      },
      catalogos: {},
    });

    it('marca as atividades como ENVIADO quando o envio é bem-sucedido', async () => {
      vi.spyOn(service, 'obterPlanejamento').mockResolvedValue(
        fixture('5511999999999') as any,
      );
      mockWhatsApp.enviarMensagem.mockResolvedValue(true);

      const res = await service.dispararWhatsapp(1);

      expect(res.enviosSucesso).toBe(1);
      expect(mockPrisma.obraAtividade.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['ativ-1'] } },
        data: { statusWhatsapp: 'ENVIADO' },
      });
      expect(mockPrisma.obra.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { statusWhatsapp: 'ENVIADO' },
      });
    });

    it('não marca atividades quando o envio falha', async () => {
      vi.spyOn(service, 'obterPlanejamento').mockResolvedValue(
        fixture('5511999999999') as any,
      );
      mockWhatsApp.enviarMensagem.mockResolvedValue(false);

      const res = await service.dispararWhatsapp(1);

      expect(res.enviosSucesso).toBe(0);
      expect(mockPrisma.obraAtividade.updateMany).not.toHaveBeenCalled();
    });

    it('não marca atividades quando o colaborador não tem telefone', async () => {
      vi.spyOn(service, 'obterPlanejamento').mockResolvedValue(
        fixture(null) as any,
      );

      await service.dispararWhatsapp(1);

      expect(mockWhatsApp.enviarMensagem).not.toHaveBeenCalled();
      expect(mockPrisma.obraAtividade.updateMany).not.toHaveBeenCalled();
    });

    it('compõe a descrição pelo vocabulário quando a descricao está vazia', async () => {
      vi.spyOn(service, 'obterPlanejamento').mockResolvedValue(
        fixture('5511999999999', {
          descricao: '',
          verbo: { nome: 'Aplicar' },
          objeto: { nome: 'impermeabilizante' },
          local: { nome: 'sala' },
          caracteristica: { nome: 'Lisa' },
        }) as any,
      );
      mockWhatsApp.enviarMensagem.mockResolvedValue(true);

      await service.dispararWhatsapp(1);

      const mensagem: string = mockWhatsApp.enviarMensagem.mock.calls[0][1];
      expect(mensagem).toContain('*1. Fundação*');
      expect(mensagem).toContain(
        '   Descrição: Aplicar impermeabilizante sala — Lisa',
      );
    });

    it('mantém a descricao livre já cadastrada no corpo da mensagem', async () => {
      vi.spyOn(service, 'obterPlanejamento').mockResolvedValue(
        fixture('5511999999999', {
          descricao: 'Segunda demão',
          verbo: { nome: 'Aplicar' },
          objeto: { nome: 'impermeabilizante' },
        }) as any,
      );
      mockWhatsApp.enviarMensagem.mockResolvedValue(true);

      await service.dispararWhatsapp(1);

      const mensagem: string = mockWhatsApp.enviarMensagem.mock.calls[0][1];
      expect(mensagem).toContain(
        '   Descrição: Aplicar impermeabilizante · Segunda demão',
      );
    });

    it('omite o hífen quando não há descrição nem termos do vocabulário', async () => {
      vi.spyOn(service, 'obterPlanejamento').mockResolvedValue(
        fixture('5511999999999', {
          descricao: '',
          verbo: null,
          objeto: null,
          local: null,
          caracteristica: null,
        }) as any,
      );
      mockWhatsApp.enviarMensagem.mockResolvedValue(true);

      await service.dispararWhatsapp(1);

      const mensagem: string = mockWhatsApp.enviarMensagem.mock.calls[0][1];
      expect(mensagem).toContain('*1. Fundação*');
      expect(mensagem).not.toContain('Fundação -');
    });

    it('não envia ícones e inclui a descrição da atividade', async () => {
      vi.spyOn(service, 'obterPlanejamento').mockResolvedValue(
        fixture('5511999999999', {
          descricao: 'Segunda demão',
          verbo: { nome: 'Aplicar' },
          objeto: { nome: 'impermeabilizante' },
        }) as any,
      );
      mockWhatsApp.enviarMensagem.mockResolvedValue(true);

      await service.dispararWhatsapp(1);

      const mensagem: string = mockWhatsApp.enviarMensagem.mock.calls[0][1];
      expect(mensagem).toContain('*Local:* Rua X, 100');
      expect(mensagem).toContain('*Suas Atividades Programadas:*');
      expect(mensagem).toContain(
        '   Descrição: Aplicar impermeabilizante · Segunda demão',
      );
      for (const icone of [
        '📅',
        '📦',
        '🦺',
        '🛠️',
        '🖼️',
        '📍',
        '📋',
        '✅',
        '🚗',
      ]) {
        expect(mensagem).not.toContain(icone);
      }
    });
  });

  describe('montarRotuloAtividade', () => {
    it('junta verbo e objeto com local e característica', () => {
      expect(
        montarRotuloAtividade({
          descricao: '',
          verbo: { nome: 'Aplicar' },
          objeto: { nome: 'pintura' },
          local: { nome: 'sala' },
          caracteristica: { nome: 'Lisa' },
        }),
      ).toBe('Aplicar pintura sala — Lisa');
    });

    it('anexa a descrição livre quando existe', () => {
      expect(
        montarRotuloAtividade({
          descricao: '  segunda demão  ',
          verbo: { nome: 'Aplicar' },
          objeto: { nome: 'pintura' },
          local: null,
          caracteristica: null,
        }),
      ).toBe('Aplicar pintura · segunda demão');
    });

    it('cai na descrição quando não há termos do vocabulário', () => {
      expect(
        montarRotuloAtividade({
          descricao: 'Descrição avulsa',
          verbo: null,
          objeto: null,
        }),
      ).toBe('Descrição avulsa');
    });

    it('retorna vazio sem termos e sem descrição', () => {
      expect(
        montarRotuloAtividade({
          descricao: '   ',
          verbo: null,
          objeto: null,
          local: null,
          caracteristica: null,
        }),
      ).toBe('');
    });

    it('ignora termos em branco vindos do cadastro', () => {
      expect(
        montarRotuloAtividade({
          descricao: '',
          verbo: { nome: '  ' },
          objeto: { nome: '' },
        }),
      ).toBe('');
    });
  });

  describe('salvarPlanejamento - statusWhatsapp por atividade', () => {
    const prepararSalvamento = (dataDisparoWhatsapp: string | null) => {
      mockPrisma.obra.findUnique.mockResolvedValue({
        id: 1,
        codigo: 'OBR-001',
        statusWhatsapp: 'PENDENTE',
        etapas: [],
      });
      vi.spyOn(service, 'obterPlanejamento').mockResolvedValue({
        obra: { id: 1 } as any,
        catalogos: {} as any,
      });
      mockTx.execucaoAtividade.findMany.mockResolvedValue([]);
      mockTx.execucaoAtividade.create.mockResolvedValue({ id: 'exec-nova' });
      return service.salvarPlanejamento(
        1,
        {
          dispararAgora: false,
          atividades: [
            {
              atividadeId: 'ativ-100',
              dataDisparoWhatsapp,
              colaboradoresIds: [],
              materiais: [],
              epis: [],
              equipamentos: [],
            },
          ],
        },
        99,
      );
    };

    it('reseta o status para PENDENTE quando a data de disparo é alterada', async () => {
      mockTx.obraAtividade.findUnique.mockResolvedValue({
        dataDisparoWhatsapp: new Date('2026-11-10T10:00:00.000Z'),
      });

      await prepararSalvamento('2026-11-20T10:00');

      expect(mockTx.obraAtividade.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ativ-100' },
          data: expect.objectContaining({
            statusWhatsapp: 'PENDENTE',
          }),
        }),
      );
    });

    it('mantém o status atual quando a data de disparo não muda', async () => {
      const data = new Date('2026-11-10T10:00:00.000Z');
      mockTx.obraAtividade.findUnique.mockResolvedValue({
        dataDisparoWhatsapp: data,
      });

      await prepararSalvamento(data.toISOString());

      expect(mockTx.obraAtividade.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ativ-100' },
          data: expect.not.objectContaining({
            statusWhatsapp: expect.anything(),
          }),
        }),
      );
    });
  });
});
