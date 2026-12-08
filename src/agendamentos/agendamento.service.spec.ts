import { AgendamentoService } from './agendamento.service.js';

const mockTx = {
  agendamento: { create: vi.fn().mockResolvedValue({ id: 100 }) },
  atendimento: { update: vi.fn() },
  endereco: { create: vi.fn() },
  visitaTecnica: { findUnique: vi.fn(), create: vi.fn() },
};

const mockPrisma = {
  agendamento: {
    create: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  atendimento: { findUnique: vi.fn() },
  endereco: { create: vi.fn() },
  $transaction: vi.fn(async (fn: (tx: typeof mockTx) => unknown) => fn(mockTx)),
};

function dataFutura(): string {
  const d = new Date();
  d.setHours(10, 0, 0, 0);
  let dias = 0;
  while (dias < 3) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) dias++;
  }
  return d.toISOString();
}

function dto(parcial: Record<string, unknown>) {
  return {
    userId: 1,
    atendimentoId: 10,
    dataPrevista: dataFutura(),
    ...parcial,
  } as any;
}

describe('AgendamentoService (gate 1)', () => {
  let service: AgendamentoService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AgendamentoService(mockPrisma as any);
    mockPrisma.atendimento.findUnique.mockResolvedValue({
      id: 10,
      status: 'EM_ANDAMENTO',
      visitaSolicitada: true,
    });
    mockPrisma.agendamento.create.mockResolvedValue({ id: 100 });
    mockTx.agendamento.create.mockResolvedValue({ id: 100 });
    mockTx.endereco.create.mockResolvedValue({ id: 55 });
  });

  it('dto sem atendimentoId → 400 atendimentoId é obrigatório', async () => {
    await expect(
      service.criar(dto({ atendimentoId: undefined })),
    ).rejects.toThrow('atendimentoId é obrigatório');
    expect(mockPrisma.agendamento.create).not.toHaveBeenCalled();
  });

  it('atendimento inexistente → 404 Atendimento não encontrado', async () => {
    mockPrisma.atendimento.findUnique.mockResolvedValue(null);
    await expect(service.criar(dto({}))).rejects.toThrow(
      'Atendimento não encontrado',
    );
    expect(mockPrisma.agendamento.create).not.toHaveBeenCalled();
  });

  it('atendimento CONCLUIDO → 400 Atendimento encerrado', async () => {
    mockPrisma.atendimento.findUnique.mockResolvedValue({
      id: 10,
      status: 'CONCLUIDO',
      visitaSolicitada: true,
    });
    await expect(service.criar(dto({}))).rejects.toThrow(
      'Atendimento encerrado',
    );
    expect(mockPrisma.agendamento.create).not.toHaveBeenCalled();
  });

  it('tipo VISITA sem visitaSolicitada → atualiza atendimento para visitaSolicitada = true e cria agendamento', async () => {
    mockPrisma.atendimento.findUnique.mockResolvedValue({
      id: 10,
      status: 'EM_ANDAMENTO',
      visitaSolicitada: false,
    });
    await service.criar(dto({ tipo: 'VISITA' }));
    expect(mockTx.atendimento.update).toHaveBeenCalledWith({
      where: { id: 10 },
      data: { visitaSolicitada: true },
    });
    expect(mockTx.agendamento.create).toHaveBeenCalled();
  });

  it('tipo VISITA + flag=true → cria com atendimentoId e include visita', async () => {
    await service.criar(dto({ tipo: 'VISITA' }));
    expect(mockTx.agendamento.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ atendimentoId: 10 }),
      }),
    );
  });

  it('tipo ≠ VISITA + flag=false → cria (gate só cobre VISITA)', async () => {
    mockPrisma.atendimento.findUnique.mockResolvedValue({
      id: 10,
      status: 'EM_ANDAMENTO',
      visitaSolicitada: false,
    });
    const res = await service.criar(dto({ tipo: 'ORCAMENTO' }));
    expect(res).toEqual({ id: 100 });
    expect(mockTx.agendamento.create).toHaveBeenCalled();
  });
});

describe('AgendamentoService (portal)', () => {
  let service: AgendamentoService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AgendamentoService(mockPrisma as any);
    mockPrisma.agendamento.findMany.mockResolvedValue([]);
  });

  it('listarDoUsuario filtra por userId', async () => {
    await service.listarDoUsuario(7);
    expect(mockPrisma.agendamento.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 7 },
        include: expect.objectContaining({
          user: expect.anything(),
        }),
        orderBy: { dataPrevista: 'asc' },
      }),
    );
  });

  it('listarDoUsuario devolve o retorno de listar', async () => {
    const itens = [{ id: 1, userId: 7 }];
    mockPrisma.agendamento.findMany.mockResolvedValue(itens);
    const res = await service.listarDoUsuario(7);
    expect(res).toEqual(itens);
  });
});

describe('AgendamentoService (atualizar bloqueado em REALIZADO)', () => {
  let service: AgendamentoService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AgendamentoService(mockPrisma as any);
  });

  it('agendamento REALIZADO → 409 e não chama update', async () => {
    mockPrisma.agendamento.findUnique.mockResolvedValue({
      id: 1,
      status: 'REALIZADO',
    });

    await expect(
      service.atualizar(1, { observacoes: 'tentativa' }),
    ).rejects.toThrow('não pode mais ser editado');

    expect(mockPrisma.agendamento.update).not.toHaveBeenCalled();
  });

  it('agendamento PENDENTE → atualiza normalmente', async () => {
    mockPrisma.agendamento.findUnique.mockResolvedValue({
      id: 1,
      status: 'PENDENTE',
    });
    mockPrisma.agendamento.update.mockResolvedValue({ id: 1 });

    await service.atualizar(1, { observacoes: 'nova obs' });

    expect(mockPrisma.agendamento.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
        data: expect.objectContaining({ observacoes: 'nova obs' }),
      }),
    );
  });

  it('agendamento inexistente → 404 (detalhar)', async () => {
    mockPrisma.agendamento.findUnique.mockResolvedValue(null);

    await expect(service.atualizar(99, {})).rejects.toThrow(
      'Agendamento não encontrado',
    );
  });
});
