import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppError } from '../lib/errors.js';
import type { CriarOrcamentoDto } from './dto/orcamentos.dto.js';
import { OrcamentosService } from './orcamentos.service.js';

const mockTx = {
  orcamento: {
    update: vi.fn(),
    updateMany: vi.fn(),
    findUnique: vi.fn(),
    delete: vi.fn(),
  },
  orcamentoObraFicha: { upsert: vi.fn(), deleteMany: vi.fn() },
  orcamentoAtividade: { deleteMany: vi.fn(), create: vi.fn() },
  orcamentoDespesaAdicional: { deleteMany: vi.fn(), create: vi.fn() },
  orcamentoImagem: { deleteMany: vi.fn(), create: vi.fn() },
  obraImagem: { create: vi.fn() },
  etapa: { findMany: vi.fn() },
  etapaOS: { create: vi.fn() },
  atividadeOS: { create: vi.fn() },
  atividadeOSLinha: { create: vi.fn() },
  checklistExecucao: { create: vi.fn() },
  separacao: { create: vi.fn() },
  etapaOSMaterial: { upsert: vi.fn() },
  obra: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn() },
  obraParcela: { createMany: vi.fn() },
  obraEtapa: { create: vi.fn() },
  obraAtividade: { create: vi.fn() },
  obraAtividadeMaterial: { create: vi.fn() },
};

const mockPrisma = {
  atendimento: { findUnique: vi.fn() },
  visitaTecnica: { findFirst: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() },
  agendamento: { findMany: vi.fn() },
  endereco: { findMany: vi.fn() },
  servicoMarketing: { findMany: vi.fn() },
  etapa: { findMany: vi.fn() },
  subServico: { findMany: vi.fn() },
  verbo: { findMany: vi.fn() },
  objeto: { findMany: vi.fn() },
  localObra: { findMany: vi.fn() },
  caracteristica: { findMany: vi.fn() },
  unidadeMedida: { findMany: vi.fn() },
  material: { findMany: vi.fn() },
  epi: { findMany: vi.fn() },
  orcamento: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    delete: vi.fn(),
  },
  orcamentoObraFicha: { deleteMany: vi.fn() },
  orcamentoAtividade: { deleteMany: vi.fn() },
  orcamentoDespesaAdicional: { deleteMany: vi.fn() },
  orcamentoImagem: { findMany: vi.fn().mockResolvedValue([]) },
  $transaction: vi.fn((arg: any) =>
    typeof arg === 'function' ? arg(mockTx) : Promise.all(arg),
  ),
};

function dtoBase(): CriarOrcamentoDto {
  return {
    atendimentoId: 10,
    urgencia: 'NORMAL',
    areaM2: 100,
    valorM2: 25.5,
    ficha: {
      cuidados: ['proteger pisos'],
      acabamentoPiso: 'CERAMICA',
      risco1: 'Queda de objetos',
      acao1: 'Isolar a área de trabalho',
    },
    atividades: [
      {
        etapaId: 1,
        subServicoId: 1,
        linhas: [
          {
            descricao: 'Aplicar tinta PVA na parede',
            verboId: 1,
            objetoId: 2,
            moPessoas: 2,
            moHoras: 3.5,
            moValorHora: 50,
            materiais: [{ materialId: 1, quantidade: 2 }],
            epis: [],
          },
          {
            descricao: 'Segunda linha sem MO',
            verboId: 2,
            objetoId: 3,
            localId: 5,
            materiais: [{ materialId: 2, quantidade: 1 }],
            epis: [],
          },
        ],
      },
    ],
    despesas: [],
  };
}

describe('OrcamentosService', () => {
  let service: OrcamentosService;

  beforeEach(() => {
    service = new OrcamentosService(mockPrisma as any);
    vi.clearAllMocks();
    // delegates de validação de FK: ecoam os ids pedidos (tudo existe por padrão)
    for (const d of [
      mockPrisma.visitaTecnica,
      mockPrisma.agendamento,
      mockPrisma.endereco,
      mockPrisma.servicoMarketing,
      mockPrisma.etapa,
      mockPrisma.subServico,
      mockPrisma.verbo,
      mockPrisma.objeto,
      mockPrisma.localObra,
      mockPrisma.caracteristica,
      mockPrisma.unidadeMedida,
    ]) {
      d.findMany.mockImplementation((args: any) =>
        Promise.resolve(
          (args?.where?.id?.in ?? []).map((id: number) => ({ id })),
        ),
      );
    }
  });

  describe('criar', () => {
    beforeEach(() => {
      mockPrisma.atendimento.findUnique.mockResolvedValue({
        userId: 7,
        status: 'ORCAMENTAMENTO',
        visitaSolicitada: false,
      });
      mockPrisma.orcamento.findMany.mockResolvedValue([{ codigo: 'ORM-005' }]);
      mockPrisma.material.findMany.mockResolvedValue([
        { id: 1, custoUnitario: 10.5 },
        { id: 2, custoUnitario: 3 },
      ]);
      mockPrisma.orcamento.create.mockImplementation((args: any) =>
        Promise.resolve(args.data),
      );
    });

    it('persiste atividades com custoUnitario snapshotado e totais calculados', async () => {
      const result: any = await service.criar(dtoBase(), 1);

      expect(result.codigo).toBe('ORM-006');
      expect(result.status).toBe('RASCUNHO');
      expect(result.criadoPorId).toBe(1);
      expect(result.userId).toBe(7);
      expect(result.areaM2).toBe(100);
      expect(result.validade).toBeInstanceOf(Date);

      // 100 × 25.5 = 2550; linhas: (350 + 2×10.5) + (0 + 1×3) = 371 + 3
      expect(result.valorTotal).toBe(2924);

      const linhas = result.atividades.create;
      expect(linhas).toHaveLength(2);

      expect(linhas[0]).toMatchObject({
        ordem: 0,
        etapaId: 1,
        subServicoId: 1,
        moValorTotal: 350,
        materiaisValor: 21,
        linhaValorTotal: 371,
      });
      expect(linhas[0].materiais.create).toEqual([
        { materialId: 1, quantidade: 2, custoUnitario: 10.5 },
      ]);

      expect(linhas[1]).toMatchObject({
        ordem: 1,
        localId: 5,
        caracteristicaId: null,
        moValorTotal: 0,
        materiaisValor: 3,
        linhaValorTotal: 3,
      });
      expect(linhas[1].materiais.create).toEqual([
        { materialId: 2, quantidade: 1, custoUnitario: 3 },
      ]);

      expect(result.ficha.create).toMatchObject({
        cuidados: ['proteger pisos'],
        acabamentoPiso: 'CERAMICA',
        risco1: 'Queda de objetos',
      });
    });

    it('snapshota epis: cadastro > enviado > 0 e recalcula totais', async () => {
      mockPrisma.epi.findMany.mockResolvedValue([
        { id: 10, custoUnitario: 12.5 }, // cadastro vence o enviado (99)
        { id: 11, custoUnitario: null }, // sem preço no cadastro → enviado (0.80)
        { id: 12, custoUnitario: null }, // sem preço em lugar nenhum → 0
      ]);
      const dto = dtoBase();
      dto.atividades[0].linhas[0].epis = [
        { epiId: 10, quantidade: 2, custoUnitario: 99 },
        { epiId: 11, quantidade: 3, custoUnitario: 0.8 },
        { epiId: 12, quantidade: 1 },
      ];

      const result: any = await service.criar(dto, 1);

      const linhas = result.atividades.create;
      // linha 1: MO 350 + mats 21 + epis (2×12.5 + 3×0.8 + 0) = 350 + 21 + 27.4 = 398.4
      expect(linhas[0]).toMatchObject({
        episValor: 27.4,
        linhaValorTotal: 398.4,
      });
      expect(linhas[0].epis.create).toEqual([
        { epiId: 10, quantidade: 2, custoUnitario: 12.5 },
        { epiId: 11, quantidade: 3, custoUnitario: 0.8 },
        { epiId: 12, quantidade: 1, custoUnitario: 0 },
      ]);
      expect(mockPrisma.epi.findMany).toHaveBeenCalledWith({
        where: { id: { in: [10, 11, 12] } },
        select: { id: true, custoUnitario: true },
      });
      // linha 2 sem epis permanece com episValor 0
      expect(linhas[1].episValor).toBe(0);
      expect(linhas[1].epis.create).toEqual([]);
      // 2550 + 398.4 + 3 = 2951.4
      expect(result.valorTotal).toBe(2951.4);
    });

    it('aplica desconto % por bloco: persiste o pct e os valores líquidos', async () => {
      const dto = dtoBase();
      dto.atividades[0].linhas[0].materiaisDescontoPct = 10;
      dto.atividades[0].linhas[0].epis = [
        { epiId: 10, quantidade: 2, custoUnitario: 5 },
      ];
      dto.atividades[0].linhas[0].episDescontoPct = 20;
      mockPrisma.epi.findMany.mockResolvedValue([
        { id: 10, custoUnitario: null }, // sem cadastro: usa o enviado (5)
      ]);

      const result: any = await service.criar(dto, 1);
      const linhas = result.atividades.create;

      // linha 1: MO 350 (intacta) + mats 21 × 0.9 = 18.9 + epis 10 × 0.8 = 8
      expect(linhas[0]).toMatchObject({
        materiaisDescontoPct: 10,
        episDescontoPct: 20,
        materiaisValor: 18.9,
        episValor: 8,
        linhaValorTotal: 376.9,
      });
      // snapshot dos itens mantém o preço cheio (desconto é só do bloco)
      expect(linhas[0].materiais.create).toEqual([
        { materialId: 1, quantidade: 2, custoUnitario: 10.5 },
      ]);
      // linha 2 sem pcts: null e valores cheios (regressão)
      expect(linhas[1].materiaisDescontoPct).toBeNull();
      expect(linhas[1].episDescontoPct).toBeNull();
      expect(linhas[1].linhaValorTotal).toBe(3);
      // 2550 + 376.9 + 3 = 2929.9
      expect(result.valorTotal).toBe(2929.9);
    });

    it('não consulta prisma.epi quando nenhuma linha tem epis', async () => {
      await service.criar(dtoBase(), 1);
      expect(mockPrisma.epi.findMany).not.toHaveBeenCalled();
    });

    it('persiste despesas adicionais com valorTotal snapshotado e soma no total', async () => {
      const dto = dtoBase();
      dto.despesas = [
        {
          categoria: 'HOSPEDAGEM',
          descricao: 'Hotel perto da obra',
          quantidade: 2,
          valorUnitario: 150,
        },
        {
          categoria: 'ALIMENTACAO',
          descricao: 'Almoço da equipe',
          quantidade: 3,
          valorUnitario: 45,
        },
        {
          categoria: 'COMBUSTIVEL',
          descricao: 'Gasolina da van',
          quantidade: 40,
          valorUnitario: 6.19,
        },
      ];

      const result: any = await service.criar(dto, 1);

      expect(result.despesas.create).toEqual([
        {
          categoria: 'HOSPEDAGEM',
          descricao: 'Hotel perto da obra',
          quantidade: 2,
          valorUnitario: 150,
          valorTotal: 300,
          ordem: 0,
        },
        {
          categoria: 'ALIMENTACAO',
          descricao: 'Almoço da equipe',
          quantidade: 3,
          valorUnitario: 45,
          valorTotal: 135,
          ordem: 1,
        },
        {
          categoria: 'COMBUSTIVEL',
          descricao: 'Gasolina da van',
          quantidade: 40,
          valorUnitario: 6.19,
          valorTotal: 247.6,
          ordem: 2,
        },
      ]);
      // 2550 (base) + 374 (linhas) + 682.6 (despesas)
      expect(result.valorTotal).toBe(3606.6);
    });

    it('usa validade padrão de 30 dias quando ausente', async () => {
      const dto = dtoBase();
      delete dto.validade;
      const antes = Date.now();
      const result = await service.criar(dto, 1);

      const diff = result.validade.getTime() - antes;
      expect(diff).toBeGreaterThan(29 * 86400000);
      expect(diff).toBeLessThan(31 * 86400000);
    });

    it('ignora códigos legados (seed) e gera ORM-001 sem colidir', async () => {
      mockPrisma.orcamento.findMany.mockResolvedValue([
        { codigo: 'seed2-abc12-ORC' },
        { codigo: 'ORM-001' },
      ]);

      const result: any = await service.criar(dtoBase(), 1);

      expect(result.codigo).toBe('ORM-002');
      expect(mockPrisma.orcamento.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { codigo: { startsWith: 'ORM-' } },
        }),
      );
    });

    it('re-tenta quando o ORM-NNN colide (P2002) e grava na 2ª tentativa', async () => {
      mockPrisma.orcamento.create
        .mockRejectedValueOnce(
          new Prisma.PrismaClientKnownRequestError('Unique constraint', {
            code: 'P2002',
            clientVersion: 'test',
            meta: { target: ['codigo'] },
          }),
        )
        .mockImplementation((args: any) => Promise.resolve(args.data));

      const result: any = await service.criar(dtoBase(), 1);

      expect(result.codigo).toBe('ORM-006');
      expect(mockPrisma.orcamento.create).toHaveBeenCalledTimes(2);
    });

    it('lança 409 quando as 3 tentativas de código colidem', async () => {
      mockPrisma.orcamento.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: 'test',
          meta: { target: ['codigo'] },
        }),
      );

      try {
        await service.criar(dtoBase(), 1);
        expect.unreachable('deveria lançar AppError');
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(409);
      }
      expect(mockPrisma.orcamento.create).toHaveBeenCalledTimes(3);
    });

    it('lança 404 quando o atendimento não existe', async () => {
      mockPrisma.atendimento.findUnique.mockResolvedValue(null);
      await expect(service.criar(dtoBase(), 1)).rejects.toThrow(AppError);
    });

    it('gate 4: status EM_ANDAMENTO → 400 deve estar em ORCAMENTAMENTO', async () => {
      mockPrisma.atendimento.findUnique.mockResolvedValue({
        userId: 7,
        status: 'EM_ANDAMENTO',
        visitaSolicitada: false,
      });
      await expect(service.criar(dtoBase(), 1)).rejects.toThrow(
        'Atendimento deve estar em ORCAMENTAMENTO para gerar orçamento',
      );
      expect(mockPrisma.orcamento.create).not.toHaveBeenCalled();
    });

    it('gate 4: status CONCLUIDO → 400 idem', async () => {
      mockPrisma.atendimento.findUnique.mockResolvedValue({
        userId: 7,
        status: 'CONCLUIDO',
        visitaSolicitada: true,
      });
      await expect(service.criar(dtoBase(), 1)).rejects.toThrow(
        'Atendimento deve estar em ORCAMENTAMENTO para gerar orçamento',
      );
      expect(mockPrisma.orcamento.create).not.toHaveBeenCalled();
    });

    it('gate 4: flag=true sem agendamentoId/visitaId → 400', async () => {
      mockPrisma.atendimento.findUnique.mockResolvedValue({
        userId: 7,
        status: 'ORCAMENTAMENTO',
        visitaSolicitada: true,
      });
      await expect(service.criar(dtoBase(), 1)).rejects.toThrow(
        'Informe agendamentoId e visitaId da visita realizada',
      );
      expect(mockPrisma.orcamento.create).not.toHaveBeenCalled();
    });

    it('gate 4: flag=true com visita inexistente → 400 visita não pertence', async () => {
      mockPrisma.atendimento.findUnique.mockResolvedValue({
        userId: 7,
        status: 'ORCAMENTAMENTO',
        visitaSolicitada: true,
      });
      mockPrisma.visitaTecnica.findUnique.mockResolvedValue(null);
      await expect(
        service.criar({ ...dtoBase(), agendamentoId: 3, visitaId: 5 }, 1),
      ).rejects.toThrow(
        'Visita não pertence ao atendimento/agendamento informado',
      );
      expect(mockPrisma.orcamento.create).not.toHaveBeenCalled();
    });

    it('gate 4: flag=true com visita divergente → 400', async () => {
      mockPrisma.atendimento.findUnique.mockResolvedValue({
        userId: 7,
        status: 'ORCAMENTAMENTO',
        visitaSolicitada: true,
      });
      mockPrisma.visitaTecnica.findUnique.mockResolvedValue({
        id: 5,
        atendimentoId: 99,
        agendamentoId: 88,
      });
      await expect(
        service.criar({ ...dtoBase(), agendamentoId: 3, visitaId: 5 }, 1),
      ).rejects.toThrow(
        'Visita não pertence ao atendimento/agendamento informado',
      );
    });

    it('gate 4: flag=true com visita coerente → create com agendamentoId', async () => {
      mockPrisma.atendimento.findUnique.mockResolvedValue({
        userId: 7,
        status: 'ORCAMENTAMENTO',
        visitaSolicitada: true,
      });
      mockPrisma.visitaTecnica.findUnique.mockResolvedValue({
        id: 5,
        atendimentoId: 10,
        agendamentoId: 3,
      });
      const result = await service.criar(
        { ...dtoBase(), agendamentoId: 3, visitaId: 5 },
        1,
      );
      expect(mockPrisma.orcamento.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ agendamentoId: 3 }),
        }),
      );
      expect(result.status).toBe('RASCUNHO');
    });

    it('gate 4: flag=false com agendamentoId → 400 não tem visita solicitada', async () => {
      await expect(
        service.criar({ ...dtoBase(), agendamentoId: 3 }, 1),
      ).rejects.toThrow(
        'Atendimento não tem visita solicitada para vincular agendamento/visita',
      );
      expect(mockPrisma.orcamento.create).not.toHaveBeenCalled();
    });

    it('gate 4: flag=false dto limpo → create com agendamentoId null', async () => {
      await service.criar(dtoBase(), 1);
      expect(mockPrisma.orcamento.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ agendamentoId: null }),
        }),
      );
    });

    describe('validação de referências (409)', () => {
      it('enderecoId inexistente → 409 e não cria', async () => {
        mockPrisma.endereco.findMany.mockResolvedValue([]);
        await expect(
          service.criar({ ...dtoBase(), enderecoId: 99 }, 1),
        ).rejects.toThrow('Endereço não existe mais: #99');
        expect(mockPrisma.orcamento.create).not.toHaveBeenCalled();
      });

      it('servicoMarketingId inexistente → 409 e não cria', async () => {
        mockPrisma.servicoMarketing.findMany.mockResolvedValue([]);
        await expect(
          service.criar({ ...dtoBase(), servicoMarketingId: 77 }, 1),
        ).rejects.toThrow('Serviço de marketing não existe mais: #77');
        expect(mockPrisma.orcamento.create).not.toHaveBeenCalled();
      });

      it('subServicoId inexistente → 409 e não cria', async () => {
        const dto = dtoBase();
        dto.atividades[0].subServicoId = 99;
        mockPrisma.subServico.findMany.mockResolvedValue([]);
        await expect(service.criar(dto, 1)).rejects.toThrow(
          'Sub-serviço não existe mais: #99',
        );
        expect(mockPrisma.orcamento.create).not.toHaveBeenCalled();
      });

      it('verboId inexistente → 409 e não cria', async () => {
        const dto = dtoBase();
        dto.atividades[0].linhas[0].verboId = 42;
        mockPrisma.verbo.findMany.mockResolvedValue([]);
        await expect(service.criar(dto, 1)).rejects.toThrow(
          'Verbo não existe mais: #42',
        );
        expect(mockPrisma.orcamento.create).not.toHaveBeenCalled();
      });

      it('material que saiu do cadastro → 409 com mensagem específica', async () => {
        mockPrisma.material.findMany.mockResolvedValue([
          { id: 1, custoUnitario: 10.5 },
        ]);
        await expect(service.criar(dtoBase(), 1)).rejects.toThrow(
          'Material não existe mais: #2 — remova o item da linha ou troque por um material existente',
        );
        expect(mockPrisma.orcamento.create).not.toHaveBeenCalled();
      });

      it('epi inexistente → 409 com mensagem específica', async () => {
        const dto = dtoBase();
        dto.atividades[0].linhas[0].epis = [{ epiId: 9, quantidade: 1 }];
        mockPrisma.epi.findMany.mockResolvedValue([]);
        await expect(service.criar(dto, 1)).rejects.toThrow(
          'EPI não existe mais: #9 — remova o item da linha ou troque por um EPI existente',
        );
        expect(mockPrisma.orcamento.create).not.toHaveBeenCalled();
      });

      it('referências válidas → cria normalmente (409s são só para ids stale)', async () => {
        await expect(service.criar(dtoBase(), 1)).resolves.toMatchObject({
          status: 'RASCUNHO',
        });
        expect(mockPrisma.orcamento.create).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('listar', () => {
    it('conta atividades (não itens) e inclui servicoMarketing', async () => {
      mockPrisma.orcamento.findMany.mockResolvedValue([]);
      await service.listar();

      const arg = mockPrisma.orcamento.findMany.mock.calls[0][0];
      expect(arg.include._count.select).toEqual({ atividades: true });
      expect(arg.include._count.select.itens).toBeUndefined();
      expect(arg.include).toHaveProperty('servicoMarketing');
      expect(arg.include).toHaveProperty('obra');
    });

    it('filtra por atendimentoId quando informado', async () => {
      mockPrisma.orcamento.findMany.mockResolvedValue([]);
      await service.listar({ atendimentoId: 2 });

      const arg = mockPrisma.orcamento.findMany.mock.calls[0][0];
      expect(arg.where).toEqual({ atendimentoId: 2 });
    });

    it('não filtra atendimentoId quando ausente', async () => {
      mockPrisma.orcamento.findMany.mockResolvedValue([]);
      await service.listar({ status: 'RASCUNHO' });

      const arg = mockPrisma.orcamento.findMany.mock.calls[0][0];
      expect(arg.where).toEqual({ status: 'RASCUNHO' });
    });
  });

  describe('detalhar', () => {
    it('lança 404 quando não encontra', async () => {
      mockPrisma.orcamento.findFirst.mockResolvedValue(null);
      try {
        await service.detalhar(999);
        expect.unreachable('deveria lançar AppError');
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(404);
      }
    });

    it('retorna o orçamento com include de detalhe', async () => {
      const esperado = { id: 5, codigo: 'ORM-005' };
      mockPrisma.orcamento.findFirst.mockResolvedValue(esperado);
      const result = await service.detalhar(5);

      expect(result).toEqual(esperado);
      const arg = mockPrisma.orcamento.findFirst.mock.calls[0][0];
      expect(arg.where).toEqual({ id: 5 });
      expect(arg.include).toHaveProperty('atividades');
      expect(arg.include).toHaveProperty('ficha');
      expect(arg.include._count.select).toEqual({ atividades: true });
    });
  });

  describe('atualizar', () => {
    beforeEach(() => {
      mockPrisma.orcamento.findUnique.mockResolvedValue({
        id: 1,
        status: 'RASCUNHO',
      });
      mockPrisma.atendimento.findUnique.mockResolvedValue({ userId: 7 });
      mockPrisma.material.findMany.mockResolvedValue([
        { id: 1, custoUnitario: 10.5 },
        { id: 2, custoUnitario: 3 },
      ]);
      mockTx.orcamento.update.mockResolvedValue({});
      mockTx.orcamentoObraFicha.upsert.mockResolvedValue({});
      mockTx.orcamentoAtividade.deleteMany.mockResolvedValue({ count: 2 });
      mockTx.orcamentoAtividade.create.mockResolvedValue({});
      mockTx.orcamentoImagem.deleteMany.mockResolvedValue({ count: 0 });
      mockTx.orcamentoImagem.create.mockResolvedValue({});
      mockTx.orcamento.findUnique.mockResolvedValue({ id: 1 });
    });

    it('atualiza, recria atividades e recalcula o total na transação', async () => {
      const result = await service.atualizar(1, dtoBase());

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
      expect(mockTx.orcamento.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 1 },
          data: expect.objectContaining({
            atendimentoId: 10,
            userId: 7,
            valorTotal: 2924,
          }),
        }),
      );
      expect(mockTx.orcamentoAtividade.deleteMany).toHaveBeenCalledWith({
        where: { orcamentoId: 1 },
      });
      expect(mockTx.orcamentoAtividade.create).toHaveBeenCalledTimes(2);

      const primeira = mockTx.orcamentoAtividade.create.mock.calls[0][0];
      expect(primeira.data).toMatchObject({
        orcamentoId: 1,
        ordem: 0,
        linhaValorTotal: 371,
      });
      expect(primeira.data.materiais.create).toEqual([
        { materialId: 1, quantidade: 2, custoUnitario: 10.5 },
      ]);

      expect(mockTx.orcamento.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 1 } }),
      );
      expect(result).toEqual({ id: 1 });
    });

    it('não toca a ficha quando dto.ficha está ausente', async () => {
      const dto = dtoBase();
      delete dto.ficha;
      await service.atualizar(1, dto);

      expect(mockTx.orcamentoObraFicha.upsert).not.toHaveBeenCalled();
      expect(mockTx.orcamento.update).toHaveBeenCalled();
    });

    it('faz upsert da ficha quando dto.ficha está presente', async () => {
      await service.atualizar(1, dtoBase());

      expect(mockTx.orcamentoObraFicha.upsert).toHaveBeenCalledWith({
        where: { orcamentoId: 1 },
        update: expect.objectContaining({ acabamentoPiso: 'CERAMICA' }),
        create: expect.objectContaining({
          orcamentoId: 1,
          acabamentoPiso: 'CERAMICA',
        }),
      });
    });

    it('substitui as imagens na ordem enviada quando dto.imagens é informado', async () => {
      await service.atualizar(1, {
        ...dtoBase(),
        imagens: ['/uploads/orcamentos/a.webp', '/uploads/orcamentos/b.webp'],
      });

      expect(mockTx.orcamentoImagem.deleteMany).toHaveBeenCalledWith({
        where: { orcamentoId: 1 },
      });
      expect(mockTx.orcamentoImagem.create).toHaveBeenCalledTimes(2);
      expect(mockTx.orcamentoImagem.create).toHaveBeenNthCalledWith(1, {
        data: { orcamentoId: 1, url: '/uploads/orcamentos/a.webp', ordem: 0 },
      });
      expect(mockTx.orcamentoImagem.create).toHaveBeenNthCalledWith(2, {
        data: { orcamentoId: 1, url: '/uploads/orcamentos/b.webp', ordem: 1 },
      });
    });

    it('não toca nas imagens quando dto.imagens está ausente', async () => {
      const dto = dtoBase();
      delete dto.imagens;
      await service.atualizar(1, dto);

      expect(mockTx.orcamentoImagem.deleteMany).not.toHaveBeenCalled();
      expect(mockTx.orcamentoImagem.create).not.toHaveBeenCalled();
    });

    it('remove as imagens existentes quando dto.imagens é uma lista vazia', async () => {
      mockPrisma.orcamentoImagem.findMany.mockResolvedValue([
        { url: '/uploads/orcamentos/antiga.webp' },
      ]);

      await service.atualizar(1, { ...dtoBase(), imagens: [] });

      expect(mockTx.orcamentoImagem.deleteMany).toHaveBeenCalledWith({
        where: { orcamentoId: 1 },
      });
      expect(mockTx.orcamentoImagem.create).not.toHaveBeenCalled();
    });

    it('lança 409 quando o status não permite edição', async () => {
      mockPrisma.orcamento.findUnique.mockResolvedValue({
        id: 1,
        status: 'APROVADO',
      });

      try {
        await service.atualizar(1, dtoBase());
        expect.unreachable('deveria lançar AppError');
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(409);
      }
    });

    it('lança 404 quando não encontra o orçamento', async () => {
      mockPrisma.orcamento.findUnique.mockResolvedValue(null);

      try {
        await service.atualizar(999, dtoBase());
        expect.unreachable('deveria lançar AppError');
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(404);
      }
    });

    describe('validação de referências (409)', () => {
      it('visitaId stale → 409 e não inicia a transação', async () => {
        mockPrisma.visitaTecnica.findMany.mockResolvedValue([]);
        await expect(
          service.atualizar(1, { ...dtoBase(), visitaId: 88 }),
        ).rejects.toThrow('Visita técnica não existe mais: #88');
        expect(mockPrisma.$transaction).not.toHaveBeenCalled();
      });

      it('enderecoId stale → 409 e não inicia a transação', async () => {
        mockPrisma.endereco.findMany.mockResolvedValue([]);
        await expect(
          service.atualizar(1, { ...dtoBase(), enderecoId: 99 }),
        ).rejects.toThrow('Endereço não existe mais: #99');
        expect(mockPrisma.$transaction).not.toHaveBeenCalled();
      });

      it('servicoMarketingId stale → 409 e não inicia a transação', async () => {
        mockPrisma.servicoMarketing.findMany.mockResolvedValue([]);
        await expect(
          service.atualizar(1, { ...dtoBase(), servicoMarketingId: 77 }),
        ).rejects.toThrow('Serviço de marketing não existe mais: #77');
        expect(mockPrisma.$transaction).not.toHaveBeenCalled();
      });

      it('etapa inexistente → 409 antes de recriar as atividades', async () => {
        mockPrisma.etapa.findMany.mockResolvedValue([]);
        await expect(service.atualizar(1, dtoBase())).rejects.toThrow(
          'Etapa não existe mais: #1',
        );
        expect(mockPrisma.$transaction).not.toHaveBeenCalled();
      });

      it('verbo inexistente → 409 e não recria linhas', async () => {
        mockPrisma.verbo.findMany.mockResolvedValue([]);
        await expect(service.atualizar(1, dtoBase())).rejects.toThrow(
          'Verbo não existe mais: #1, #2',
        );
        expect(mockPrisma.$transaction).not.toHaveBeenCalled();
      });
    });
  });

  describe('remover', () => {
    it('lança 409 para orçamentos que não estão em rascunho', async () => {
      mockPrisma.orcamento.findUnique.mockResolvedValue({
        id: 1,
        status: 'ENVIADO',
      });

      try {
        await service.remover(1);
        expect.unreachable('deveria lançar AppError');
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(409);
      }
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('remove rascunho em transação (ficha + atividades + orçamento)', async () => {
      mockPrisma.orcamento.findUnique.mockResolvedValue({
        id: 1,
        status: 'RASCUNHO',
      });
      mockPrisma.orcamentoObraFicha.deleteMany.mockResolvedValue({});
      mockPrisma.orcamentoAtividade.deleteMany.mockResolvedValue({});
      mockPrisma.orcamento.delete.mockResolvedValue({});

      const result = await service.remover(1);

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
      expect(mockPrisma.orcamentoObraFicha.deleteMany).toHaveBeenCalledWith({
        where: { orcamentoId: 1 },
      });
      expect(mockPrisma.orcamentoAtividade.deleteMany).toHaveBeenCalledWith({
        where: { orcamentoId: 1 },
      });
      expect(mockPrisma.orcamento.delete).toHaveBeenCalledWith({
        where: { id: 1 },
      });
      expect(result).toEqual({ ok: true });
    });

    it('lança 404 quando não encontra o orçamento', async () => {
      mockPrisma.orcamento.findUnique.mockResolvedValue(null);

      try {
        await service.remover(999);
        expect.unreachable('deveria lançar AppError');
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(404);
      }
    });
  });

  describe('recusar', () => {
    it('recusa orçamento enviado e grava o motivo', async () => {
      mockPrisma.orcamento.findUnique.mockResolvedValue({
        id: 1,
        status: 'ENVIADO',
      });
      mockTx.orcamento.updateMany.mockResolvedValue({ count: 1 });
      mockTx.orcamento.findUnique.mockResolvedValue({
        id: 1,
        status: 'RECUSADO',
        motivoRejeicao: 'Valor acima do orçado',
      });

      const result = await service.recusar(1, 'Valor acima do orçado');

      expect(mockTx.orcamento.updateMany).toHaveBeenCalledWith({
        where: {
          id: 1,
          status: { in: ['RASCUNHO', 'ENVIADO'] },
        },
        data: { status: 'RECUSADO', motivoRejeicao: 'Valor acima do orçado' },
      });
      expect(result).toEqual({
        id: 1,
        status: 'RECUSADO',
        motivoRejeicao: 'Valor acima do orçado',
      });
    });

    it('recusa orçamento em rascunho', async () => {
      mockPrisma.orcamento.findUnique.mockResolvedValue({
        id: 2,
        status: 'RASCUNHO',
      });
      mockTx.orcamento.updateMany.mockResolvedValue({ count: 1 });
      mockTx.orcamento.findUnique.mockResolvedValue({
        id: 2,
        status: 'RECUSADO',
        motivoRejeicao: 'Desistência do cliente',
      });

      await service.recusar(2, 'Desistência do cliente');

      expect(mockTx.orcamento.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            status: 'RECUSADO',
            motivoRejeicao: 'Desistência do cliente',
          },
        }),
      );
    });

    it('lança 409 para status APROVADO', async () => {
      mockPrisma.orcamento.findUnique.mockResolvedValue({
        id: 1,
        status: 'APROVADO',
      });

      try {
        await service.recusar(1, 'motivo qualquer');
        expect.unreachable('deveria lançar AppError');
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(409);
        expect((e as AppError).message).toContain('APROVADO');
      }
      expect(mockPrisma.orcamento.update).not.toHaveBeenCalled();
    });

    it('lança 404 quando não encontra o orçamento', async () => {
      mockPrisma.orcamento.findUnique.mockResolvedValue(null);

      try {
        await service.recusar(999, 'motivo');
        expect.unreachable('deveria lançar AppError');
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(404);
      }
    });
  });

  describe('aprovar', () => {
    beforeEach(() => {
      mockTx.orcamento.updateMany.mockResolvedValue({ count: 1 });
    });

    function orcamentoAprovavel(): any {
      return {
        id: 1,
        status: 'ENVIADO',
        userId: 7,
        atendimentoId: 10,
        enderecoId: 3,
        urgencia: 'NORMAL',
        valorTotal: 1234.56,
        observacoes: 'Obs do orçamento',
        areaM2: 100,
        valorM2: 25,
        obra: null,
        ficha: {
          risco1: 'Queda de objetos',
          acao1: 'Isolar a área',
          risco2: null,
          acao2: null,
          risco3: null,
          acao3: null,
        },
        atividades: [
          {
            id: 1,
            ordem: 0,
            etapaId: 1,
            subServicoId: 1,
            descricao: 'Linha A',
            verboId: 1,
            objetoId: 2,
            localId: null,
            caracteristicaId: null,
            unidadeId: null,
            quantidade: null,
            areaM2: null,
            materiais: [{ materialId: 1, quantidade: 2 }],
          },
          {
            id: 2,
            ordem: 1,
            etapaId: 1,
            subServicoId: 1,
            descricao: 'Linha B',
            verboId: 2,
            objetoId: 3,
            localId: null,
            caracteristicaId: null,
            unidadeId: null,
            quantidade: null,
            areaM2: null,
            materiais: [{ materialId: 1, quantidade: 3 }],
          },
          {
            id: 3,
            ordem: 2,
            etapaId: 2,
            subServicoId: 2,
            descricao: 'Linha C',
            verboId: 3,
            objetoId: 4,
            localId: null,
            caracteristicaId: null,
            unidadeId: null,
            quantidade: null,
            areaM2: null,
            materiais: [{ materialId: 5, quantidade: 1 }],
          },
        ],
      };
    }

    function setupAprovarMocks() {
      mockPrisma.orcamento.findUnique.mockResolvedValue(orcamentoAprovavel());
      mockTx.obra.findMany.mockResolvedValue([]);
      mockTx.obra.create.mockResolvedValue({ id: 50, codigo: 'OBR-001' });
      mockTx.etapa.findMany.mockResolvedValue([
        { id: 1, nome: 'Preparação', ordem: 1 },
        { id: 2, nome: 'Execução', ordem: 2 },
      ]);
      mockTx.obraEtapa.create.mockResolvedValue({ id: 11 });
      mockTx.obraAtividade.create.mockResolvedValue({ id: 'obat-1' });
      mockTx.obraParcela.createMany.mockResolvedValue({ count: 1 });
      mockTx.orcamento.findUnique.mockResolvedValue({
        id: 1,
        status: 'APROVADO',
      });
      mockTx.obra.findUnique.mockResolvedValue({
        id: 50,
        codigo: 'OBR-001',
        parcelas: [],
      });
    }

    it('bloqueia com ANALISE_CRITICA quando risco1 não tem acao1', async () => {
      const orcamento = orcamentoAprovavel();
      orcamento.ficha.risco1 = 'Queda de objetos';
      orcamento.ficha.acao1 = null;
      mockPrisma.orcamento.findUnique.mockResolvedValue(orcamento);

      try {
        await service.aprovar(1, 99);
        expect.unreachable('deveria lançar HttpException');
      } catch (e) {
        expect((e as HttpException).getResponse()).toEqual({
          codigo: 'ANALISE_CRITICA',
          pendencias: ['analise-critica-incompleta'],
        });
      }
    });

    it('aprova: cria Obra OBR-NNN, etapas e atividades do orçamento', async () => {
      mockPrisma.orcamento.findUnique.mockResolvedValue(orcamentoAprovavel());

      mockTx.obra.findMany.mockResolvedValue([]);
      mockTx.obra.create.mockResolvedValue({ id: 50, codigo: 'OBR-001' });
      mockTx.etapa.findMany.mockResolvedValue([
        { id: 1, nome: 'Preparação', ordem: 1 },
        { id: 2, nome: 'Execução', ordem: 2 },
      ]);
      mockTx.obraEtapa.create
        .mockResolvedValueOnce({ id: 11 })
        .mockResolvedValueOnce({ id: 12 });
      mockTx.obraAtividade.create.mockResolvedValue({ id: 'obat-1' });
      mockTx.orcamento.findUnique.mockResolvedValue({
        id: 1,
        status: 'APROVADO',
      });
      mockTx.obra.findUnique.mockResolvedValue({ id: 50, codigo: 'OBR-001' });

      const result = await service.aprovar(1, 99);

      expect(mockTx.orcamento.updateMany).toHaveBeenCalledWith({
        where: {
          id: 1,
          status: { in: ['RASCUNHO', 'ENVIADO'] },
          obra: { is: null },
        },
        data: {
          status: 'APROVADO',
          aprovadoPorId: 99,
          aprovadoEm: expect.any(Date),
          motivoRejeicao: null,
          formaPagamento: null,
          numeroParcelas: null,
          dataPrimeiraParcela: null,
        },
      });
      expect(mockTx.obraParcela.createMany).not.toHaveBeenCalled();
      expect(mockTx.etapa.findMany).toHaveBeenCalledTimes(1);
      expect(mockTx.obra.create).toHaveBeenCalledTimes(1);
      expect(mockTx.obra.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          codigo: 'OBR-001',
          orcamentoId: 1,
          userId: 7,
          atendimentoId: 10,
          enderecoId: 3,
          urgencia: 'NORMAL',
          valorContratado: 1234.56,
          observacoes: 'Obs do orçamento',
          aprovadoPorId: 99,
        }),
      });
      expect(mockTx.obraEtapa.create).toHaveBeenCalledTimes(2);
      expect(mockTx.obraEtapa.create).toHaveBeenNthCalledWith(1, {
        data: { obraId: 50, etapaId: 1, nome: 'Preparação', ordem: 1 },
      });
      expect(mockTx.obraEtapa.create).toHaveBeenNthCalledWith(2, {
        data: { obraId: 50, etapaId: 2, nome: 'Execução', ordem: 2 },
      });
      expect(mockTx.obraAtividade.create).toHaveBeenCalledTimes(3);
      expect(mockTx.obraAtividade.create).toHaveBeenNthCalledWith(1, {
        data: expect.objectContaining({
          obraEtapaId: 11,
          subServicoId: 1,
          descricao: 'Linha A',
          ordem: 0,
          aditivoId: null,
          cancelada: false,
        }),
      });
      expect(mockTx.obraAtividade.create).toHaveBeenNthCalledWith(2, {
        data: expect.objectContaining({
          obraEtapaId: 11,
          subServicoId: 1,
          descricao: 'Linha B',
          ordem: 1,
        }),
      });
      expect(mockTx.obraAtividade.create).toHaveBeenNthCalledWith(3, {
        data: expect.objectContaining({
          obraEtapaId: 12,
          subServicoId: 2,
          descricao: 'Linha C',
          ordem: 2,
        }),
      });
      expect(mockTx.obraAtividadeMaterial.create).toHaveBeenCalledTimes(3);
      expect(mockTx.obraAtividadeMaterial.create).toHaveBeenNthCalledWith(1, {
        data: {
          obraAtividadeId: 'obat-1',
          materialId: 1,
          quantidade: 2,
          custoUnitario: 0,
        },
      });
      expect(mockTx.obraAtividadeMaterial.create).toHaveBeenNthCalledWith(2, {
        data: {
          obraAtividadeId: 'obat-1',
          materialId: 1,
          quantidade: 3,
          custoUnitario: 0,
        },
      });
      expect(mockTx.obraAtividadeMaterial.create).toHaveBeenNthCalledWith(3, {
        data: {
          obraAtividadeId: 'obat-1',
          materialId: 5,
          quantidade: 1,
          custoUnitario: 0,
        },
      });
      expect(result).toEqual({
        orcamento: { id: 1, status: 'APROVADO' },
        obra: { id: 50, codigo: 'OBR-001' },
      });
    });

    it('com pagamento: grava snapshot, copia forma p/ obra e cria parcelas na mesma tx', async () => {
      mockPrisma.orcamento.findUnique.mockResolvedValue(orcamentoAprovavel());

      mockTx.obra.findMany.mockResolvedValue([]);
      mockTx.obra.create.mockResolvedValue({ id: 50, codigo: 'OBR-001' });
      mockTx.etapa.findMany.mockResolvedValue([
        { id: 1, nome: 'Preparação', ordem: 1 },
        { id: 2, nome: 'Execução', ordem: 2 },
      ]);
      mockTx.obraEtapa.create
        .mockResolvedValueOnce({ id: 11 })
        .mockResolvedValueOnce({ id: 12 });
      mockTx.obraAtividade.create.mockResolvedValue({ id: 'obat-1' });
      mockTx.obraParcela.createMany.mockResolvedValue({ count: 3 });
      mockTx.orcamento.findUnique.mockResolvedValue({
        id: 1,
        status: 'APROVADO',
      });
      const parcelas = [
        {
          obraId: 50,
          numero: 1,
          vencimento: new Date('2027-01-31T00:00:00.000Z'),
          valor: 411.52,
          formaPagamento: 'PIX',
        },
        {
          obraId: 50,
          numero: 2,
          vencimento: new Date('2027-02-28T00:00:00.000Z'),
          valor: 411.52,
          formaPagamento: 'PIX',
        },
        {
          obraId: 50,
          numero: 3,
          vencimento: new Date('2027-03-31T00:00:00.000Z'),
          valor: 411.52,
          formaPagamento: 'PIX',
        },
      ];
      mockTx.obra.findUnique.mockResolvedValue({
        id: 50,
        codigo: 'OBR-001',
        parcelas,
      });

      const res: any = await service.aprovar(1, 7, {
        formaPagamento: 'PIX',
        numeroParcelas: 3,
        dataPrimeiraParcela: '2027-01-31',
      });

      expect(mockTx.orcamento.updateMany).toHaveBeenCalledWith({
        where: {
          id: 1,
          status: { in: ['RASCUNHO', 'ENVIADO'] },
          obra: { is: null },
        },
        data: expect.objectContaining({
          status: 'APROVADO',
          formaPagamento: 'PIX',
          numeroParcelas: 3,
          dataPrimeiraParcela: new Date('2027-01-31T00:00:00.000Z'),
        }),
      });
      expect(mockTx.obra.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          formaPagamento: 'PIX',
        }),
      });
      expect(mockTx.obraParcela.createMany).toHaveBeenCalledWith({
        data: [
          {
            obraId: expect.any(Number),
            numero: 1,
            vencimento: new Date('2027-01-31T00:00:00.000Z'),
            valor: 411.52,
            formaPagamento: 'PIX',
          },
          {
            obraId: expect.any(Number),
            numero: 2,
            vencimento: new Date('2027-02-28T00:00:00.000Z'),
            valor: 411.52,
            formaPagamento: 'PIX',
          },
          {
            obraId: expect.any(Number),
            numero: 3,
            vencimento: new Date('2027-03-31T00:00:00.000Z'),
            valor: 411.52,
            formaPagamento: 'PIX',
          },
        ],
      });
      expect(res.obra.parcelas).toHaveLength(3);
    });

    it('defesa: forma à vista com numeroParcelas != 1 → 400 sem escrever', async () => {
      mockPrisma.orcamento.findUnique.mockResolvedValue(orcamentoAprovavel());

      try {
        await service.aprovar(1, 7, {
          formaPagamento: 'DINHEIRO',
          numeroParcelas: 3,
          dataPrimeiraParcela: '2027-01-10',
        } as any);
        expect.unreachable('deveria lançar AppError');
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(400);
      }
      expect(mockTx.orcamento.update).not.toHaveBeenCalled();
      expect(mockTx.obraParcela.createMany).not.toHaveBeenCalled();
    });

    it('à vista 1x com pagamento: snapshot numeroParcelas 1 e 1 parcela DINHEIRO', async () => {
      setupAprovarMocks();

      await service.aprovar(1, 7, {
        formaPagamento: 'DINHEIRO',
        numeroParcelas: 1,
        dataPrimeiraParcela: '2027-01-10',
      });

      expect(mockTx.orcamento.updateMany).toHaveBeenCalledWith({
        where: {
          id: 1,
          status: { in: ['RASCUNHO', 'ENVIADO'] },
          obra: { is: null },
        },
        data: expect.objectContaining({
          status: 'APROVADO',
          formaPagamento: 'DINHEIRO',
          numeroParcelas: 1,
          dataPrimeiraParcela: new Date('2027-01-10T00:00:00.000Z'),
        }),
      });
      expect(mockTx.obra.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          formaPagamento: 'DINHEIRO',
        }),
      });
      expect(mockTx.obraParcela.createMany).toHaveBeenCalledTimes(1);
      expect(mockTx.obraParcela.createMany).toHaveBeenCalledWith({
        data: [
          {
            obraId: 50,
            numero: 1,
            vencimento: new Date('2027-01-10T00:00:00.000Z'),
            valor: 1234.56,
            formaPagamento: 'DINHEIRO',
          },
        ],
      });
    });

    it('defesa (schema): pagamento inválido → 400 sem tx.orcamento.update', async () => {
      setupAprovarMocks();

      const casosInvalidos: any[] = [
        // numeroParcelas não inteiro
        {
          formaPagamento: 'PIX',
          numeroParcelas: 2.5,
          dataPrimeiraParcela: '2027-01-10',
        },
        // numeroParcelas acima do máximo
        {
          formaPagamento: 'PIX',
          numeroParcelas: 13,
          dataPrimeiraParcela: '2027-01-10',
        },
        // formaPagamento fora do enum
        {
          formaPagamento: 'CHEQUE',
          numeroParcelas: 2,
          dataPrimeiraParcela: '2027-01-10',
        },
        // data impossível (31 de fevereiro rolaria para março)
        {
          formaPagamento: 'PIX',
          numeroParcelas: 2,
          dataPrimeiraParcela: '2027-02-31',
        },
        // parcial: só a forma, sem parcelas/data
        { formaPagamento: 'PIX' },
      ];

      for (const pagamento of casosInvalidos) {
        try {
          await service.aprovar(1, 7, pagamento);
          expect.unreachable('deveria lançar AppError');
        } catch (e) {
          expect(e).toBeInstanceOf(AppError);
          expect((e as AppError).getStatus()).toBe(400);
        }
      }
      expect(mockTx.orcamento.update).not.toHaveBeenCalled();
      expect(mockTx.obraParcela.createMany).not.toHaveBeenCalled();
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('propaga rejeição do createMany de parcelas (rollback é do Prisma)', async () => {
      setupAprovarMocks();
      mockTx.obraParcela.createMany.mockRejectedValueOnce(new Error('boom'));

      await expect(
        service.aprovar(1, 7, {
          formaPagamento: 'PIX',
          numeroParcelas: 3,
          dataPrimeiraParcela: '2027-01-31',
        }),
      ).rejects.toThrow('boom');
    });

    it('retry de código da obra com pagamento: createMany 1x com 3 parcelas e forma na 2ª tentativa', async () => {
      setupAprovarMocks();
      mockTx.obra.create
        .mockRejectedValueOnce(
          new Prisma.PrismaClientKnownRequestError('Unique constraint', {
            code: 'P2002',
            clientVersion: 'test',
            meta: { target: ['codigo'] },
          }),
        )
        .mockResolvedValue({ id: 50, codigo: 'OBR-001' });

      await service.aprovar(1, 7, {
        formaPagamento: 'PIX',
        numeroParcelas: 3,
        dataPrimeiraParcela: '2027-01-31',
      });

      expect(mockTx.obra.create).toHaveBeenCalledTimes(2);
      expect(mockTx.obra.create).toHaveBeenNthCalledWith(2, {
        data: expect.objectContaining({
          codigo: 'OBR-001',
          formaPagamento: 'PIX',
        }),
      });
      expect(mockTx.obraParcela.createMany).toHaveBeenCalledTimes(1);
      expect(mockTx.obraParcela.createMany).toHaveBeenCalledWith({
        data: [
          {
            obraId: 50,
            numero: 1,
            vencimento: new Date('2027-01-31T00:00:00.000Z'),
            valor: 411.52,
            formaPagamento: 'PIX',
          },
          {
            obraId: 50,
            numero: 2,
            vencimento: new Date('2027-02-28T00:00:00.000Z'),
            valor: 411.52,
            formaPagamento: 'PIX',
          },
          {
            obraId: 50,
            numero: 3,
            vencimento: new Date('2027-03-31T00:00:00.000Z'),
            valor: 411.52,
            formaPagamento: 'PIX',
          },
        ],
      });
    });

    it('lança 409 ao aprovar duas vezes', async () => {
      mockPrisma.orcamento.findUnique.mockResolvedValue({
        ...orcamentoAprovavel(),
        status: 'APROVADO',
        obra: { id: 50 },
      });

      try {
        await service.aprovar(1, 99);
        expect.unreachable('deveria lançar AppError');
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(409);
        expect((e as AppError).message).toBe('Orçamento já aprovado');
      }
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
      expect(mockTx.obraParcela.createMany).not.toHaveBeenCalled();
    });

    it('lança 409 e não retorna obra quando a criação da Obra falha', async () => {
      mockPrisma.orcamento.findUnique.mockResolvedValue(orcamentoAprovavel());
      mockTx.obra.findMany.mockResolvedValue([]);
      mockTx.obra.create.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: 'test',
          meta: { target: ['orcamentoId'] },
        }),
      );

      try {
        await service.aprovar(1, 99);
        expect.unreachable('deveria lançar AppError');
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(409);
        expect((e as AppError).message).toBe('Orçamento já aprovado');
      }
      expect(mockPrisma.$transaction).toHaveBeenCalled();
    });
  });

  describe('listarDoUsuario', () => {
    it('filtra por userId com includeResumo e orderBy createdAt desc', async () => {
      mockPrisma.orcamento.findMany.mockResolvedValue([]);
      await service.listarDoUsuario(7);
      expect(mockPrisma.orcamento.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 7 },
          orderBy: { createdAt: 'desc' },
          include: expect.objectContaining({
            atendimento: expect.anything(),
            _count: expect.anything(),
          }),
        }),
      );
    });

    it('devolve os itens do findMany', async () => {
      const itens = [{ id: 5, userId: 7 }];
      mockPrisma.orcamento.findMany.mockResolvedValue(itens);
      const res = await service.listarDoUsuario(7);
      expect(res).toEqual(itens);
    });
  });

  describe('detalharParaUsuario', () => {
    it('lança 404 Orçamento não encontrado sem chamar detalhar quando não é dono', async () => {
      mockPrisma.orcamento.findFirst.mockResolvedValue(null);
      const spy = vi.spyOn(service, 'detalhar');
      await expect(service.detalharParaUsuario(7, 999)).rejects.toThrow(
        'Orçamento não encontrado',
      );
      expect(mockPrisma.orcamento.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 999, userId: 7 } }),
      );
      expect(spy).not.toHaveBeenCalled();
    });

    it('delega para detalhar quando o usuário é dono', async () => {
      mockPrisma.orcamento.findFirst.mockResolvedValue({ id: 10 });
      const spy = vi
        .spyOn(service, 'detalhar')
        .mockResolvedValue({ id: 10, atividades: [] } as never);
      const res = await service.detalharParaUsuario(7, 10);
      expect(spy).toHaveBeenCalledWith(10);
      expect(res).toEqual({ id: 10, atividades: [] });
    });
  });

  describe('sugestoesPagamento — criar/editar', () => {
    const sugestoes = [
      { forma: 'PIX' as const, parcelas: 1, observacao: '5%' },
      { forma: 'CARTAO_CREDITO' as const, parcelas: 6, observacao: '' },
    ];

    beforeEach(() => {
      // mocks do caminho criar
      mockPrisma.atendimento.findUnique.mockResolvedValue({
        userId: 7,
        status: 'ORCAMENTAMENTO',
        visitaSolicitada: false,
      });
      mockPrisma.orcamento.findMany.mockResolvedValue([{ codigo: 'ORM-005' }]);
      mockPrisma.material.findMany.mockResolvedValue([
        { id: 1, custoUnitario: 10.5 },
        { id: 2, custoUnitario: 3 },
      ]);
      mockPrisma.orcamento.create.mockImplementation((args: any) =>
        Promise.resolve(args.data),
      );
      // mocks do caminho atualizar
      mockPrisma.orcamento.findUnique.mockResolvedValue({
        id: 1,
        status: 'RASCUNHO',
      });
      mockTx.orcamento.update.mockResolvedValue({});
      mockTx.orcamentoObraFicha.upsert.mockResolvedValue({});
      mockTx.orcamentoAtividade.deleteMany.mockResolvedValue({ count: 2 });
      mockTx.orcamentoAtividade.create.mockResolvedValue({});
      mockTx.orcamentoImagem.deleteMany.mockResolvedValue({ count: 0 });
      mockTx.orcamentoImagem.create.mockResolvedValue({});
      mockTx.orcamento.findUnique.mockResolvedValue({ id: 1 });
    });

    it('criar persiste sugestoesPagamento no create', async () => {
      await service.criar({ ...dtoBase(), sugestoesPagamento: sugestoes }, 7);
      expect(mockPrisma.orcamento.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ sugestoesPagamento: sugestoes }),
        }),
      );
    });

    it('criar sem o campo grava Prisma.DbNull (limpa)', async () => {
      await service.criar(dtoBase(), 7);
      expect(mockPrisma.orcamento.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            sugestoesPagamento: Prisma.DbNull,
          }),
        }),
      );
    });

    it('atualizar com o campo grava o array na transação', async () => {
      await service.atualizar(1, {
        ...dtoBase(),
        sugestoesPagamento: sugestoes,
      });
      expect(mockTx.orcamento.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ sugestoesPagamento: sugestoes }),
        }),
      );
    });

    it('atualizar sem o campo limpa com Prisma.DbNull', async () => {
      await service.atualizar(1, dtoBase());
      expect(mockTx.orcamento.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            sugestoesPagamento: Prisma.DbNull,
          }),
        }),
      );
    });
  });
});
