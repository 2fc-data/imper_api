import { AppError } from '../lib/errors.js';
import { PortalService } from './portal.service.js';

const mockAtendimentos = {
  listarDoUsuario: vi.fn(),
  detalharParaUsuario: vi.fn(),
  listarLogs: vi.fn(),
};
const mockAgendamentos = {
  listarDoUsuario: vi.fn(),
};
const mockOrcamentos = {
  listarDoUsuario: vi.fn(),
  detalharParaUsuario: vi.fn(),
  aprovar: vi.fn(),
  recusar: vi.fn(),
};
const mockPrisma: any = {
  user: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  obra: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
  },
  aditivoObra: {
    findUnique: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  obraAtividade: {
    findFirst: vi.fn(),
    update: vi.fn(),
  },
  execucaoAtividade: {
    updateMany: vi.fn(),
  },
  avaliacaoColaborador: {
    upsert: vi.fn(),
  },
  papelRbac: {
    findMany: vi.fn(),
  },
  usuarioPapel: {
    findMany: vi.fn(),
  },
  notificacao: {
    createMany: vi.fn(),
  },
};
mockPrisma.$transaction = vi.fn(
  async (fn: (tx: typeof mockPrisma) => unknown) => fn(mockPrisma),
);

function criarService() {
  return new PortalService(
    mockPrisma as any,
    mockAtendimentos as any,
    mockAgendamentos as any,
    mockOrcamentos as any,
  );
}

describe('PortalService', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockPrisma.aditivoObra.updateMany.mockResolvedValue({ count: 1 });
  });

  describe('delegação', () => {
    it('listarAtendimentos → atendimentos.listarDoUsuario(userId)', async () => {
      mockAtendimentos.listarDoUsuario.mockResolvedValue([{ id: 1 }]);
      const res = await criarService().listarAtendimentos(7);
      expect(mockAtendimentos.listarDoUsuario).toHaveBeenCalledWith(7);
      expect(res).toEqual([{ id: 1 }]);
    });

    it('listarAgendamentos → agendamentos.listarDoUsuario(userId)', async () => {
      await criarService().listarAgendamentos(7);
      expect(mockAgendamentos.listarDoUsuario).toHaveBeenCalledWith(7);
    });

    it('listarOrcamentos → orcamentos.listarDoUsuario(userId)', async () => {
      await criarService().listarOrcamentos(7);
      expect(mockOrcamentos.listarDoUsuario).toHaveBeenCalledWith(7);
    });

    it('detalharOrcamento → orcamentos.detalharParaUsuario(userId, id)', async () => {
      await criarService().detalharOrcamento(7, 10);
      expect(mockOrcamentos.detalharParaUsuario).toHaveBeenCalledWith(7, 10);
    });

    it('listarObras → prisma.obra.findMany com escopo do usuário', async () => {
      await criarService().listarObras(7);
      expect(mockPrisma.obra.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            OR: [
              { userId: 7 },
              { acessos: { some: { userId: 7, ativo: true } } },
            ],
          },
        }),
      );
    });

    it('detalharObra → prisma.obra.findFirst com escopo do usuário', async () => {
      mockPrisma.obra.findFirst.mockResolvedValue({ id: 10, etapas: [] });
      const res = await criarService().detalharObra(7, 10);
      expect(mockPrisma.obra.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 10,
            OR: [
              { userId: 7 },
              { acessos: { some: { userId: 7, ativo: true } } },
            ],
          },
        }),
      );
      expect(res).toEqual({ id: 10, etapas: [] });
    });

    it('detalharObra lança 404 quando obra não encontrada', async () => {
      mockPrisma.obra.findFirst.mockResolvedValue(null);
      await expect(criarService().detalharObra(7, 999)).rejects.toThrow(
        'Obra não encontrada',
      );
    });
  });

  describe('detalharAtendimento', () => {
    it('propaga 404 sem chamar listarLogs', async () => {
      mockAtendimentos.detalharParaUsuario.mockRejectedValue(
        new AppError(404, 'Atendimento não encontrado'),
      );
      await expect(criarService().detalharAtendimento(7, 999)).rejects.toThrow(
        'Atendimento não encontrado',
      );
      expect(mockAtendimentos.listarLogs).not.toHaveBeenCalled();
    });

    it('retorna { ...item, logs } quando o usuário é dono', async () => {
      mockAtendimentos.detalharParaUsuario.mockResolvedValue({ id: 10 });
      mockAtendimentos.listarLogs.mockResolvedValue([{ id: 100 }]);
      const res = await criarService().detalharAtendimento(7, 10);
      expect(mockAtendimentos.detalharParaUsuario).toHaveBeenCalledWith(7, 10);
      expect(mockAtendimentos.listarLogs).toHaveBeenCalledWith(10);
      expect(res).toEqual({ id: 10, logs: [{ id: 100 }] });
    });
  });

  describe('atualizarPerfil', () => {
    it('404 Usuário não encontrado quando findUnique retorna null', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      await expect(criarService().atualizarPerfil(7, {})).rejects.toThrow(
        'Usuário não encontrado',
      );
      expect(mockPrisma.user.update).not.toHaveBeenCalled();
    });

    it('409 Nome já cadastrado por outro usuário', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 7 });
      mockPrisma.user.findFirst.mockResolvedValue({ id: 8 });
      try {
        await criarService().atualizarPerfil(7, { nome: 'Maria' });
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(409);
        expect((e as AppError).message).toBe(
          'Nome já cadastrado por outro usuário',
        );
      }
      expect(mockPrisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { nome: 'Maria', id: { not: 7 } } }),
      );
    });

    it('409 E-mail já cadastrado por outro usuário', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 7 });
      mockPrisma.user.findFirst.mockResolvedValue({ id: 8 });
      await expect(
        criarService().atualizarPerfil(7, { email: 'maria@x.com' }),
      ).rejects.toThrow('E-mail já cadastrado por outro usuário');
    });

    it('409 Telefone já cadastrado por outro usuário', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 7 });
      mockPrisma.user.findFirst.mockResolvedValue({ id: 8 });
      await expect(
        criarService().atualizarPerfil(7, { telefone: '11999998888' }),
      ).rejects.toThrow('Telefone já cadastrado por outro usuário');
    });

    it('409 CPF/CNPJ já cadastrado (dup de outro usuário)', async () => {
      mockPrisma.user.findUnique
        .mockResolvedValueOnce({ id: 7 }) // lookup do usuário
        .mockResolvedValueOnce({ id: 8 }); // dup de outro usuário
      await expect(
        criarService().atualizarPerfil(7, { cpfCnpj: '52998224725' }),
      ).rejects.toThrow('CPF/CNPJ já cadastrado');
    });

    it('dup com id === userId não lança (mesmo valor de si mesmo)', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 7 });
      mockPrisma.user.findFirst.mockResolvedValue({ id: 7 });
      mockPrisma.user.update.mockResolvedValue({ id: 7 });
      await criarService().atualizarPerfil(7, { nome: 'Mesmo Nome' });
      expect(mockPrisma.user.update).toHaveBeenCalled();
    });

    it("email: '' → update com email null; email ausente → não entra em dados", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 7 });
      mockPrisma.user.update.mockResolvedValue({ id: 7 });
      await criarService().atualizarPerfil(7, { email: '' });
      expect(mockPrisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { email: null } }),
      );

      mockPrisma.user.update.mockClear();
      await criarService().atualizarPerfil(7, { nome: 'Sem Email' });
      const dados = mockPrisma.user.update.mock.calls[0][0].data;
      expect(dados).not.toHaveProperty('email');
      expect(dados).toEqual({ nome: 'Sem Email' });
    });

    it("cpfCnpj: undefined não altera; '' → null; formatado → só dígitos", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 7 });
      mockPrisma.user.update.mockResolvedValue({ id: 7 });

      await criarService().atualizarPerfil(7, {});
      expect(mockPrisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: {} }),
      );

      await criarService().atualizarPerfil(7, { cpfCnpj: '' });
      expect(mockPrisma.user.update).toHaveBeenLastCalledWith(
        expect.objectContaining({ data: { cpfCnpj: null } }),
      );

      mockPrisma.user.findFirst.mockResolvedValue(null);
      await criarService().atualizarPerfil(7, {
        cpfCnpj: '529.982.247-25',
      });
      expect(mockPrisma.user.update).toHaveBeenLastCalledWith(
        expect.objectContaining({ data: { cpfCnpj: '52998224725' } }),
      );
    });

    it("telefone '' → null e telefone preenchido grava só dígitos", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 7 });
      mockPrisma.user.findFirst.mockResolvedValue(null);
      mockPrisma.user.update.mockResolvedValue({ id: 7 });

      await criarService().atualizarPerfil(7, { telefone: '' });
      expect(mockPrisma.user.update).toHaveBeenLastCalledWith(
        expect.objectContaining({ data: { telefone: null } }),
      );

      await criarService().atualizarPerfil(7, {
        telefone: '(11) 99999-8888',
      });
      expect(mockPrisma.user.update).toHaveBeenLastCalledWith(
        expect.objectContaining({ data: { telefone: '11999998888' } }),
      );
    });

    it('retorna update com select exato { id, nome, email, telefone, cpfCnpj }', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 7 });
      mockPrisma.user.findFirst.mockResolvedValue(null);
      mockPrisma.user.update.mockResolvedValue({ id: 7 });
      await criarService().atualizarPerfil(7, { nome: 'Ana' });
      expect(mockPrisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 7 },
          select: {
            id: true,
            nome: true,
            email: true,
            telefone: true,
            cpfCnpj: true,
          },
        }),
      );
    });
  });

  describe('decisão do orçamento pelo cliente', () => {
    it('aprovarOrcamento exige status ENVIADO, aprova e notifica quem pode aprovar', async () => {
      mockOrcamentos.detalharParaUsuario.mockResolvedValue({
        id: 10,
        codigo: 'ORC-010',
        status: 'RASCUNHO',
      });
      await expect(criarService().aprovarOrcamento(7, 10)).rejects.toThrow(
        'Somente orçamentos enviados podem ser aprovados pelo cliente',
      );

      mockOrcamentos.detalharParaUsuario.mockResolvedValue({
        id: 10,
        codigo: 'ORC-010',
        status: 'ENVIADO',
      });
      mockOrcamentos.aprovar.mockResolvedValue({
        orcamento: { id: 10, status: 'APROVADO' },
        obra: { id: 99, codigo: 'OBR-099' },
      });
      mockPrisma.usuarioPapel.findMany.mockResolvedValue([{ userId: 1 }]);

      const res = await criarService().aprovarOrcamento(7, 10);
      expect(res.obra).toEqual({ id: 99, codigo: 'OBR-099' });
      expect(mockOrcamentos.aprovar).toHaveBeenCalledWith(10, 7, undefined);
      expect(mockPrisma.notificacao.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            userId: 1,
            titulo: 'Orçamento ORC-010 aprovado pelo cliente',
            link: '/obras/99',
          }),
        ],
      });
      const mensagemSemPagamento =
        mockPrisma.notificacao.createMany.mock.calls[0][0].data[0].mensagem;
      expect(mensagemSemPagamento).not.toContain('Pagamento:');
    });

    it('aprovarOrcamento com pagamento inclui forma, parcelas e data na notificação', async () => {
      mockOrcamentos.detalharParaUsuario.mockResolvedValue({
        id: 10,
        codigo: 'ORC-010',
        status: 'ENVIADO',
      });
      mockOrcamentos.aprovar.mockResolvedValue({
        orcamento: { id: 10, status: 'APROVADO' },
        obra: { id: 99, codigo: 'OBR-099' },
      });
      mockPrisma.usuarioPapel.findMany.mockResolvedValue([{ userId: 1 }]);

      const pagamento = {
        formaPagamento: 'CARTAO_CREDITO' as const,
        numeroParcelas: 12,
        dataPrimeiraParcela: '2027-02-10',
      };
      await criarService().aprovarOrcamento(7, 10, pagamento);
      expect(mockOrcamentos.aprovar).toHaveBeenCalledWith(10, 7, pagamento);
      const mensagem =
        mockPrisma.notificacao.createMany.mock.calls[0][0].data[0].mensagem;
      expect(mensagem).toBe(
        'O cliente aprovou o orçamento ORC-010 e a obra #99 foi gerada. Pagamento: Cartão de crédito, 12x, 1ª parcela em 10/02/2027.',
      );
    });

    it('aprovarOrcamento com pagamento sem obra gerada mantém período único após o código', async () => {
      mockOrcamentos.detalharParaUsuario.mockResolvedValue({
        id: 10,
        codigo: 'ORC-010',
        status: 'ENVIADO',
      });
      mockOrcamentos.aprovar.mockResolvedValue({
        orcamento: { id: 10, status: 'APROVADO' },
      });
      mockPrisma.usuarioPapel.findMany.mockResolvedValue([{ userId: 1 }]);

      const pagamento = {
        formaPagamento: 'CARTAO_CREDITO' as const,
        numeroParcelas: 12,
        dataPrimeiraParcela: '2027-02-10',
      };
      await criarService().aprovarOrcamento(7, 10, pagamento);
      const mensagem =
        mockPrisma.notificacao.createMany.mock.calls[0][0].data[0].mensagem;
      expect(mensagem).toBe(
        'O cliente aprovou o orçamento ORC-010. Pagamento: Cartão de crédito, 12x, 1ª parcela em 10/02/2027.',
      );
    });

    it('recusarOrcamento exige status ENVIADO, aceita motivo opcional e notifica quem pode aprovar', async () => {
      mockOrcamentos.detalharParaUsuario.mockResolvedValue({
        id: 10,
        codigo: 'ORC-010',
        status: 'ENVIADO',
      });
      mockOrcamentos.recusar.mockResolvedValue({ id: 10, status: 'RECUSADO' });
      mockPrisma.usuarioPapel.findMany.mockResolvedValue([{ userId: 1 }]);

      await criarService().recusarOrcamento(7, 10, undefined);
      expect(mockOrcamentos.recusar).toHaveBeenCalledWith(10, undefined);
      expect(mockPrisma.notificacao.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            userId: 1,
            titulo: 'Orçamento ORC-010 recusado pelo cliente',
            link: '/orcamentos?abrir=10',
          }),
        ],
      });
    });

    describe('aprovarOrcamento — sugestões de pagamento', () => {
      const ENVIADO = {
        id: 10,
        codigo: 'ORM-001',
        status: 'ENVIADO',
        sugestoesPagamento: [
          { forma: 'PIX', parcelas: 1, observacao: '' },
          { forma: 'CARTAO_CREDITO', parcelas: 6, observacao: '' },
        ],
      };

      it('sem pagamento havendo sugestões → 400 e não aprova', async () => {
        mockOrcamentos.detalharParaUsuario.mockResolvedValue(ENVIADO);

        await expect(criarService().aprovarOrcamento(7, 10)).rejects.toThrow(
          AppError,
        );
        expect(mockOrcamentos.aprovar).not.toHaveBeenCalled();
      });

      it('forma fora das sugeridas → 400', async () => {
        mockOrcamentos.detalharParaUsuario.mockResolvedValue(ENVIADO);

        await expect(
          criarService().aprovarOrcamento(7, 10, {
            formaPagamento: 'BOLETO',
            numeroParcelas: 1,
            dataPrimeiraParcela: '2026-12-20',
          }),
        ).rejects.toThrow(AppError);
        expect(mockOrcamentos.aprovar).not.toHaveBeenCalled();
      });

      it('parcelas diferentes da sugerida (Cartão 6x sugerido, 10x enviado) → 400', async () => {
        mockOrcamentos.detalharParaUsuario.mockResolvedValue(ENVIADO);

        await expect(
          criarService().aprovarOrcamento(7, 10, {
            formaPagamento: 'CARTAO_CREDITO',
            numeroParcelas: 10,
            dataPrimeiraParcela: '2026-12-20',
          }),
        ).rejects.toThrow(AppError);
        expect(mockOrcamentos.aprovar).not.toHaveBeenCalled();
      });

      it('forma+parcelas de uma sugestão válida → aprova', async () => {
        mockOrcamentos.detalharParaUsuario.mockResolvedValue(ENVIADO);
        mockOrcamentos.aprovar.mockResolvedValue({
          orcamento: { id: 10, status: 'APROVADO' },
        });
        mockPrisma.usuarioPapel.findMany.mockResolvedValue([{ userId: 1 }]);

        await criarService().aprovarOrcamento(7, 10, {
          formaPagamento: 'CARTAO_CREDITO',
          numeroParcelas: 6,
          dataPrimeiraParcela: '2026-12-20',
        });
        expect(mockOrcamentos.aprovar).toHaveBeenCalled();
      });

      it('sem sugestões → aprova sem pagamento continua livre', async () => {
        mockOrcamentos.detalharParaUsuario.mockResolvedValue({
          id: 10,
          codigo: 'ORM-002',
          status: 'ENVIADO',
          sugestoesPagamento: null,
        });
        mockOrcamentos.aprovar.mockResolvedValue({
          orcamento: { id: 10, status: 'APROVADO' },
        });
        mockPrisma.usuarioPapel.findMany.mockResolvedValue([{ userId: 1 }]);

        await criarService().aprovarOrcamento(7, 10);
        expect(mockOrcamentos.aprovar).toHaveBeenCalled();
      });
    });
  });

  describe('avaliação da atividade — reavaliação', () => {
    function prepararCenario(status = 'CONCLUIDA') {
      mockPrisma.obra.findFirst.mockResolvedValue({
        id: 5,
        codigo: 'OBR-5',
        user: { nome: 'Ana' },
      });
      mockPrisma.obraAtividade.findFirst.mockResolvedValue({
        id: 'ativ-1',
        descricao: 'Pintura',
        execucoes: [{ status }],
      });
      mockPrisma.obraAtividade.update.mockResolvedValue({
        id: 'ativ-1',
        avaliacaoCliente: 2,
      });
      mockPrisma.papelRbac.findMany.mockResolvedValue([{ id: 1 }]);
      mockPrisma.usuarioPapel.findMany.mockResolvedValue([{ userId: 9 }]);
      mockPrisma.notificacao.createMany.mockResolvedValue({ count: 1 });
    }

    it('nota ≤ 3 coloca execução em REFAZER e notifica', async () => {
      prepararCenario();
      mockPrisma.execucaoAtividade.updateMany.mockResolvedValue({ count: 1 });

      await criarService().avaliarAtividade(7, 5, 'ativ-1', {
        nota: 2,
        comentario: 'Ficou ruim',
      });

      expect(mockPrisma.execucaoAtividade.updateMany).toHaveBeenCalledWith({
        where: { atividadeId: 'ativ-1' },
        data: { status: 'REFAZER' },
      });
      expect(mockPrisma.notificacao.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            userId: 9,
            titulo: expect.stringContaining('precisa ser refeita'),
          }),
        ],
      });
    });

    it('nota ≥ 4 reverte REFAZER → CONCLUIDA e notifica', async () => {
      prepararCenario();
      mockPrisma.execucaoAtividade.updateMany.mockResolvedValue({ count: 1 });

      await criarService().avaliarAtividade(7, 5, 'ativ-1', { nota: 4 });

      expect(mockPrisma.execucaoAtividade.updateMany).toHaveBeenCalledWith({
        where: { atividadeId: 'ativ-1', status: 'REFAZER' },
        data: { status: 'CONCLUIDA' },
      });
      expect(mockPrisma.notificacao.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            userId: 9,
            titulo: expect.stringContaining('Retrabalho dispensado'),
          }),
        ],
      });
    });

    it('nota ≥ 4 sem execução em REFAZER não notifica', async () => {
      prepararCenario();
      mockPrisma.execucaoAtividade.updateMany.mockResolvedValue({ count: 0 });

      await criarService().avaliarAtividade(7, 5, 'ativ-1', { nota: 5 });

      expect(mockPrisma.notificacao.createMany).not.toHaveBeenCalled();
    });

    it('rejeita avaliação sem execução concluída', async () => {
      prepararCenario('EM_ANDAMENTO');

      await expect(
        criarService().avaliarAtividade(7, 5, 'ativ-1', { nota: 5 }),
      ).rejects.toThrow(
        'Apenas atividades concluídas podem ser avaliadas pelo cliente',
      );
    });
  });

  describe('avaliação de colaboradores', () => {
    it('lista colaboradores elegíveis com a nota do cliente', async () => {
      mockPrisma.obra.findFirst.mockResolvedValue({ id: 5, codigo: 'OBR-5' });
      const avaliadoEm = new Date('2026-11-28T12:00:00Z');
      mockPrisma.obraAtividade.findFirst.mockResolvedValue({
        id: 'ativ-1',
        execucoes: [
          {
            status: 'CONCLUIDA',
            atribuidoAId: 3,
            atribuidoA: { id: 3, nome: 'Beto' },
          },
          {
            status: 'CONCLUIDA',
            atribuidoAId: 3,
            atribuidoA: { id: 3, nome: 'Beto' },
          },
        ],
        avaliacoesColaborador: [
          { colaboradorId: 3, nota: 4, atualizadoEm: avaliadoEm },
        ],
      });

      const res = await criarService().listarColaboradoresAtividade(
        7,
        5,
        'ativ-1',
      );

      expect(res.colaboradores).toEqual([
        {
          colaboradorId: 3,
          nome: 'Beto',
          nota: 4,
          avaliadoEm,
        },
      ]);
    });

    it('bloqueia listagem sem execução concluída', async () => {
      mockPrisma.obra.findFirst.mockResolvedValue({ id: 5, codigo: 'OBR-5' });
      mockPrisma.obraAtividade.findFirst.mockResolvedValue({
        id: 'ativ-1',
        execucoes: [{ status: 'EM_ANDAMENTO', atribuidoAId: 3 }],
        avaliacoesColaborador: [],
      });

      await expect(
        criarService().listarColaboradoresAtividade(7, 5, 'ativ-1'),
      ).rejects.toThrow(
        'Apenas atividades concluídas podem ter a equipe avaliada',
      );
    });

    it('faz upsert da nota do colaborador elegível', async () => {
      mockPrisma.obra.findFirst.mockResolvedValue({ id: 5, codigo: 'OBR-5' });
      mockPrisma.obraAtividade.findFirst.mockResolvedValue({
        id: 'ativ-1',
        execucoes: [{ status: 'CONCLUIDA', atribuidoAId: 3 }],
      });
      mockPrisma.avaliacaoColaborador.upsert.mockResolvedValue({
        id: 'av-1',
        nota: 5,
      });

      await criarService().avaliarColaborador(7, 5, 'ativ-1', 3, 5);

      expect(mockPrisma.avaliacaoColaborador.upsert).toHaveBeenCalledWith({
        where: {
          atividadeId_colaboradorId: {
            atividadeId: 'ativ-1',
            colaboradorId: 3,
          },
        },
        create: {
          atividadeId: 'ativ-1',
          colaboradorId: 3,
          nota: 5,
          criadoPorId: 7,
        },
        update: { nota: 5, criadoPorId: 7 },
      });
    });

    it('rejeita colaborador não vinculado à atividade', async () => {
      mockPrisma.obra.findFirst.mockResolvedValue({ id: 5, codigo: 'OBR-5' });
      mockPrisma.obraAtividade.findFirst.mockResolvedValue({
        id: 'ativ-1',
        execucoes: [{ status: 'CONCLUIDA', atribuidoAId: 3 }],
      });

      await expect(
        criarService().avaliarColaborador(7, 5, 'ativ-1', 99, 5),
      ).rejects.toThrow('Colaborador não está vinculado a esta atividade');
    });
  });

  describe('solicitação de revisão', () => {
    function prepararCenario(overrides: Record<string, unknown> = {}) {
      mockPrisma.obra.findFirst.mockResolvedValue({
        id: 5,
        codigo: 'OBR-5',
        user: { nome: 'Ana' },
      });
      mockPrisma.obraAtividade.findFirst.mockResolvedValue({
        id: 'ativ-1',
        descricao: 'Pintura',
        revisaoSolicitada: false,
        execucoes: [{ status: 'CONCLUIDA' }],
        ...overrides,
      });
      mockPrisma.obraAtividade.update.mockResolvedValue({
        id: 'ativ-1',
        revisaoSolicitada: true,
      });
      mockPrisma.papelRbac.findMany.mockResolvedValue([{ id: 1 }]);
      mockPrisma.usuarioPapel.findMany.mockResolvedValue([{ userId: 9 }]);
      mockPrisma.notificacao.createMany.mockResolvedValue({ count: 1 });
    }

    it('marca a revisão e notifica Admin/Supervisor', async () => {
      prepararCenario();

      await criarService().solicitarRevisao(7, 5, 'ativ-1', 'Acabamento ruim');

      expect(mockPrisma.obraAtividade.update).toHaveBeenCalledWith({
        where: { id: 'ativ-1' },
        data: expect.objectContaining({
          revisaoSolicitada: true,
          revisaoMotivo: 'Acabamento ruim',
          revisaoSolicitadaPorId: 7,
        }),
      });
      expect(mockPrisma.notificacao.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            userId: 9,
            titulo: expect.stringContaining('Revisão solicitada'),
          }),
        ],
      });
    });

    it('409 ao re-solicitar revisão já aberta', async () => {
      prepararCenario({ revisaoSolicitada: true });

      await expect(
        criarService().solicitarRevisao(7, 5, 'ativ-1', 'Outro motivo'),
      ).rejects.toThrow('Revisão já solicitada e aguardando resposta');
    });

    it('400 sem execução concluída', async () => {
      prepararCenario({ execucoes: [{ status: 'EM_ANDAMENTO' }] });

      await expect(
        criarService().solicitarRevisao(7, 5, 'ativ-1', 'Motivo válido'),
      ).rejects.toThrow(
        'Apenas atividades concluídas podem ter revisão solicitada',
      );
    });
  });

  describe('aditivos pelo portal — ownership', () => {
    const aditivoPendente = {
      id: 30,
      obraId: 5,
      valor: 1200,
      status: 'PENDENTE',
    };
    const obraDoUsuario = {
      id: 5,
      codigo: 'OBR-5',
      userId: 7,
      user: { nome: 'Ana' },
    };

    it('aprovarAditivoPortal → 404 quando o aditivo não existe', async () => {
      mockPrisma.aditivoObra.findUnique.mockResolvedValue(null);

      try {
        await criarService().aprovarAditivoPortal(7, 30, {});
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(404);
        expect((e as AppError).message).toBe('Aditivo não encontrado');
      }
      expect(mockPrisma.obra.findFirst).not.toHaveBeenCalled();
      expect(mockPrisma.aditivoObra.update).not.toHaveBeenCalled();
    });

    it('aprovarAditivoPortal → 404 quando a obra não é acessível ao usuário', async () => {
      mockPrisma.aditivoObra.findUnique.mockResolvedValue(aditivoPendente);
      mockPrisma.obra.findFirst.mockResolvedValue(null);

      try {
        await criarService().aprovarAditivoPortal(7, 30, {});
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(404);
        expect((e as AppError).message).toBe('Obra não encontrada');
      }

      expect(mockPrisma.obra.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 5,
            OR: [
              { userId: 7 },
              { acessos: { some: { userId: 7, ativo: true } } },
            ],
          },
        }),
      );
      expect(mockPrisma.aditivoObra.update).not.toHaveBeenCalled();
      expect(mockPrisma.obra.update).not.toHaveBeenCalled();
    });

    it('aprovarAditivoPortal valida ownership antes do status (não vaza 409)', async () => {
      mockPrisma.aditivoObra.findUnique.mockResolvedValue({
        ...aditivoPendente,
        status: 'APROVADO',
      });
      mockPrisma.obra.findFirst.mockResolvedValue(null);

      try {
        await criarService().aprovarAditivoPortal(7, 30, {});
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(404);
        expect((e as AppError).message).toBe('Obra não encontrada');
      }
    });

    it('aprovarAditivoPortal → 409 quando aditivo já foi processado', async () => {
      mockPrisma.aditivoObra.findUnique.mockResolvedValue({
        ...aditivoPendente,
        status: 'RECUSADO',
      });
      mockPrisma.obra.findFirst.mockResolvedValue(obraDoUsuario);

      try {
        await criarService().aprovarAditivoPortal(7, 30, {});
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(409);
        expect((e as AppError).message).toBe('Aditivo já foi processado');
      }
      expect(mockPrisma.aditivoObra.update).not.toHaveBeenCalled();
    });

    it('aprovarAditivoPortal aprova e incrementa o valorContratado da obra', async () => {
      mockPrisma.aditivoObra.findUnique
        .mockResolvedValueOnce(aditivoPendente)
        .mockResolvedValueOnce({
          ...aditivoPendente,
          status: 'APROVADO',
          aprovadoPorId: 7,
          aprovadoEm: new Date(),
          motivoDecisao: null,
        });
      mockPrisma.obra.findFirst.mockResolvedValue(obraDoUsuario);
      const aprovado = {
        ...aditivoPendente,
        status: 'APROVADO',
        aprovadoPorId: 7,
        aprovadoEm: new Date(),
        motivoDecisao: null,
      };
      mockPrisma.aditivoObra.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.obra.update.mockResolvedValue({ id: 5 });

      const res = await criarService().aprovarAditivoPortal(7, 30, {});

      expect(mockPrisma.aditivoObra.updateMany).toHaveBeenCalledWith({
        where: { id: 30, status: 'PENDENTE' },
        data: {
          status: 'APROVADO',
          motivoDecisao: null,
          aprovadoPorId: 7,
          aprovadoEm: expect.any(Date),
        },
      });
      expect(mockPrisma.obra.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { valorContratado: { increment: 1200 } },
      });
      expect(res).toEqual({ aditivo: aprovado });
    });

    it('recusarAditivoPortal → 404 quando o aditivo não existe', async () => {
      mockPrisma.aditivoObra.findUnique.mockResolvedValue(null);

      try {
        await criarService().recusarAditivoPortal(7, 30, 'Muito caro');
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(404);
        expect((e as AppError).message).toBe('Aditivo não encontrado');
      }
      expect(mockPrisma.obra.findFirst).not.toHaveBeenCalled();
      expect(mockPrisma.aditivoObra.update).not.toHaveBeenCalled();
    });

    it('recusarAditivoPortal → 404 quando a obra não é acessível ao usuário', async () => {
      mockPrisma.aditivoObra.findUnique.mockResolvedValue(aditivoPendente);
      mockPrisma.obra.findFirst.mockResolvedValue(null);

      try {
        await criarService().recusarAditivoPortal(7, 30, 'Muito caro');
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(404);
        expect((e as AppError).message).toBe('Obra não encontrada');
      }
      expect(mockPrisma.obra.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 5,
            OR: [
              { userId: 7 },
              { acessos: { some: { userId: 7, ativo: true } } },
            ],
          },
        }),
      );
      expect(mockPrisma.aditivoObra.update).not.toHaveBeenCalled();
    });

    it('recusarAditivoPortal → 409 quando aditivo já foi processado', async () => {
      mockPrisma.aditivoObra.findUnique.mockResolvedValue({
        ...aditivoPendente,
        status: 'APROVADO',
      });
      mockPrisma.obra.findFirst.mockResolvedValue(obraDoUsuario);

      try {
        await criarService().recusarAditivoPortal(7, 30, 'Muito caro');
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).getStatus()).toBe(409);
        expect((e as AppError).message).toBe('Aditivo já foi processado');
      }
      expect(mockPrisma.aditivoObra.update).not.toHaveBeenCalled();
    });

    it('recusarAditivoPortal recusa o aditivo com o usuário decisor', async () => {
      mockPrisma.aditivoObra.findUnique
        .mockResolvedValueOnce(aditivoPendente)
        .mockResolvedValueOnce({
          ...aditivoPendente,
          status: 'RECUSADO',
          aprovadoPorId: 7,
          aprovadoEm: new Date(),
          motivoDecisao: 'Muito caro',
        });
      mockPrisma.obra.findFirst.mockResolvedValue(obraDoUsuario);
      const recusado = {
        ...aditivoPendente,
        status: 'RECUSADO',
        aprovadoPorId: 7,
        aprovadoEm: new Date(),
        motivoDecisao: 'Muito caro',
      };
      mockPrisma.aditivoObra.updateMany.mockResolvedValue({ count: 1 });

      const res = await criarService().recusarAditivoPortal(
        7,
        30,
        'Muito caro',
      );

      expect(mockPrisma.aditivoObra.updateMany).toHaveBeenCalledWith({
        where: { id: 30, status: 'PENDENTE' },
        data: {
          status: 'RECUSADO',
          motivoDecisao: 'Muito caro',
          aprovadoPorId: 7,
          aprovadoEm: expect.any(Date),
        },
      });
      expect(res).toEqual({ aditivo: recusado });
    });
  });
});
