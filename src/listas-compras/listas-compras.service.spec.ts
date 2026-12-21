import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { TipoListaCompra } from '@prisma/client';
import { ListasComprasService } from './listas-compras.service.js';

// Valor legado aceito pelo service (normalizado para DESPESAS_EXTRAS no controller)
const SUPERMERCADO = 'SUPERMERCADO' as unknown as TipoListaCompra;

const mockPrisma = {
  $transaction: vi.fn(),
  listaCompra: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  listaCompraItem: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    createMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  material: { findFirst: vi.fn(), findMany: vi.fn() },
  epi: { findFirst: vi.fn(), findMany: vi.fn() },
  equipamento: { findFirst: vi.fn(), findMany: vi.fn() },
  revendedor: { findMany: vi.fn() },
  notificacao: { create: vi.fn() },
};

function servico() {
  return new ListasComprasService(mockPrisma as never);
}

const INCLUDE_LISTA = expect.any(Object);

beforeEach(() => {
  vi.resetAllMocks();
  mockPrisma.$transaction.mockImplementation((arg: unknown) =>
    typeof arg === 'function'
      ? (arg as (tx: typeof mockPrisma) => unknown)(mockPrisma)
      : Promise.all(arg as Promise<unknown>[]),
  );
});

describe('ListasComprasService — obter', () => {
  it('devolve null quando não há lista para o mês', async () => {
    mockPrisma.listaCompra.findFirst.mockResolvedValue(null);
    const r = await servico().obter(SUPERMERCADO, 'LOJA', 3, 2026);
    expect(r).toBeNull();
    expect(mockPrisma.listaCompra.findFirst).toHaveBeenCalledTimes(2);
    expect(mockPrisma.listaCompra.findFirst).toHaveBeenNthCalledWith(1, {
      where: {
        tipo: 'SUPERMERCADO',
        setor: 'LOJA',
        mes: 3,
        ano: 2026,
        status: { not: 'COMPRADA' },
      },
      orderBy: { id: 'desc' },
      include: INCLUDE_LISTA,
    });
    expect(mockPrisma.listaCompra.findFirst).toHaveBeenNthCalledWith(2, {
      where: { tipo: 'SUPERMERCADO', setor: 'LOJA', mes: 3, ano: 2026 },
      orderBy: { id: 'desc' },
      include: INCLUDE_LISTA,
    });
  });

  it('prefere a rodada mais recente que não está comprada', async () => {
    mockPrisma.listaCompra.findFirst.mockResolvedValueOnce({
      id: 8,
      status: 'APROVADA',
    });
    const r = await servico().obter('MATERIAL', 'LOJA', 3, 2026);
    expect(r).toEqual({ id: 8, status: 'APROVADA' });
    expect(mockPrisma.listaCompra.findFirst).toHaveBeenCalledTimes(1);
  });

  it('cai na COMPRADA mais recente quando todas as rodadas estão compradas', async () => {
    mockPrisma.listaCompra.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 8, status: 'COMPRADA' });
    const r = await servico().obter('MATERIAL', 'LOJA', 3, 2026);
    expect(r).toEqual({ id: 8, status: 'COMPRADA' });
    expect(mockPrisma.listaCompra.findFirst).toHaveBeenCalledTimes(2);
  });

  it('devolve null para DESPESAS_EXTRAS sem tipoDespesaId', async () => {
    const r = await servico().obter('DESPESAS_EXTRAS', 'LOJA', 3, 2026);
    expect(r).toBeNull();
    expect(mockPrisma.listaCompra.findFirst).not.toHaveBeenCalled();
  });
});

describe('ListasComprasService — listarRodadas', () => {
  it('lista as rodadas em ordem cronológica com o total de itens', async () => {
    mockPrisma.listaCompra.findMany.mockResolvedValue([
      {
        id: 3,
        status: 'COMPRADA',
        createdAt: new Date('2026-11-02T10:00:00Z'),
        _count: { itens: 4 },
      },
      {
        id: 9,
        status: 'ABERTA',
        createdAt: new Date('2026-11-18T10:00:00Z'),
        _count: { itens: 0 },
      },
    ]);

    const r = await servico().listarRodadas('MATERIAL', 'LOJA', 11, 2026);

    expect(mockPrisma.listaCompra.findMany).toHaveBeenCalledWith({
      where: { tipo: 'MATERIAL', setor: 'LOJA', mes: 11, ano: 2026 },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        status: true,
        createdAt: true,
        _count: { select: { itens: true } },
      },
    });
    expect(r).toEqual([
      {
        id: 3,
        status: 'COMPRADA',
        createdAt: new Date('2026-11-02T10:00:00Z'),
        totalItens: 4,
      },
      {
        id: 9,
        status: 'ABERTA',
        createdAt: new Date('2026-11-18T10:00:00Z'),
        totalItens: 0,
      },
    ]);
  });

  it('devolve [] para DESPESAS_EXTRAS sem tipoDespesaId', async () => {
    const r = await servico().listarRodadas(
      'DESPESAS_EXTRAS',
      'LOJA',
      11,
      2026,
    );
    expect(r).toEqual([]);
    expect(mockPrisma.listaCompra.findMany).not.toHaveBeenCalled();
  });
});

describe('ListasComprasService — salvarItens', () => {
  it('cria lista ABERTA com itens quando não existe', async () => {
    mockPrisma.listaCompra.findFirst.mockResolvedValueOnce(null);
    mockPrisma.listaCompra.findUnique.mockResolvedValueOnce({
      id: 1,
      status: 'ABERTA',
    });
    mockPrisma.material.findFirst.mockResolvedValue({ id: 7 });
    mockPrisma.listaCompra.create.mockResolvedValue({ id: 1 });
    mockPrisma.listaCompraItem.createMany.mockResolvedValue({ count: 1 });

    const r = await servico().salvarItens(
      SUPERMERCADO,
      'LOJA',
      3,
      2026,
      { itens: [{ itemId: 7, quantidade: 2 }] },
      99,
    );

    expect(mockPrisma.listaCompra.create).toHaveBeenCalledWith({
      data: {
        tipo: 'SUPERMERCADO',
        setor: 'LOJA',
        mes: 3,
        ano: 2026,
        tipoDespesaId: null,
      },
    });
    expect(mockPrisma.listaCompraItem.createMany).toHaveBeenCalledWith({
      data: [
        {
          listaId: 1,
          materialId: 7,
          epiId: null,
          equipamentoId: null,
          quantidade: 2,
          revendedorId: null,
          valorUnitario: null,
          dataCompra: null,
          adicionadoPorId: 99,
        },
      ],
    });
    expect(r.id).toBe(1);
  });

  it('persiste revendedor, valor unitário e data do item', async () => {
    mockPrisma.listaCompra.findFirst.mockResolvedValue({
      id: 5,
      status: 'ABERTA',
    });
    mockPrisma.listaCompra.findUnique.mockResolvedValue({
      id: 5,
      status: 'ABERTA',
    });
    mockPrisma.material.findFirst.mockResolvedValue({ id: 7 });
    mockPrisma.revendedor.findMany.mockResolvedValue([{ id: 2 }]);
    mockPrisma.listaCompraItem.deleteMany.mockResolvedValue({ count: 0 });
    mockPrisma.listaCompraItem.createMany.mockResolvedValue({ count: 1 });

    await servico().salvarItens(
      'MATERIAL',
      'LOJA',
      3,
      2026,
      {
        itens: [
          {
            itemId: 7,
            quantidade: 2,
            revendedorId: 2,
            valorUnitario: 9.9,
            dataCompra: '2026-11-10',
          },
        ],
      },
      42,
    );

    expect(mockPrisma.revendedor.findMany).toHaveBeenCalledWith({
      where: { id: { in: [2] } },
      select: { id: true },
    });
    expect(mockPrisma.listaCompraItem.createMany).toHaveBeenCalledWith({
      data: [
        {
          listaId: 5,
          materialId: 7,
          epiId: null,
          equipamentoId: null,
          quantidade: 2,
          revendedorId: 2,
          valorUnitario: 9.9,
          dataCompra: new Date('2026-11-10'),
          adicionadoPorId: 42,
        },
      ],
    });
  });

  it('rejeita revendedor inexistente', async () => {
    mockPrisma.listaCompra.findFirst.mockResolvedValue(null);
    mockPrisma.material.findFirst.mockResolvedValue({ id: 7 });
    mockPrisma.revendedor.findMany.mockResolvedValue([]);

    await expect(
      servico().salvarItens(
        'MATERIAL',
        'LOJA',
        3,
        2026,
        { itens: [{ itemId: 7, quantidade: 1, revendedorId: 99 }] },
        1,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejeita itemId inexistente para o domínio', async () => {
    mockPrisma.listaCompra.findFirst.mockResolvedValue(null);
    mockPrisma.material.findFirst.mockResolvedValue(null);

    await expect(
      servico().salvarItens(
        SUPERMERCADO,
        'LOJA',
        3,
        2026,
        { itens: [{ itemId: 999, quantidade: 1 }] },
        1,
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('lança 409 quando a lista está travada', async () => {
    mockPrisma.listaCompra.findFirst.mockResolvedValue({
      id: 5,
      status: 'ENVIADA',
    });

    await expect(
      servico().salvarItens('MATERIAL', 'LOJA', 3, 2026, { itens: [] }, 1),
    ).rejects.toThrow(ConflictException);
    expect(mockPrisma.listaCompraItem.deleteMany).not.toHaveBeenCalled();
  });

  it('cria uma nova rodada quando a rodada anterior já foi comprada', async () => {
    mockPrisma.listaCompra.findFirst.mockResolvedValueOnce(null);
    mockPrisma.material.findFirst.mockResolvedValue({ id: 7 });
    mockPrisma.listaCompra.create.mockResolvedValue({ id: 11 });
    mockPrisma.listaCompra.findUnique.mockResolvedValueOnce({
      id: 11,
      status: 'ABERTA',
    });
    mockPrisma.listaCompraItem.createMany.mockResolvedValue({ count: 1 });

    const r = await servico().salvarItens(
      'MATERIAL',
      'LOJA',
      3,
      2026,
      { itens: [{ itemId: 7, quantidade: 1 }] },
      7,
    );

    expect(mockPrisma.listaCompra.findFirst).toHaveBeenCalledWith({
      where: {
        tipo: 'MATERIAL',
        setor: 'LOJA',
        mes: 3,
        ano: 2026,
        status: { not: 'COMPRADA' },
      },
      orderBy: { id: 'desc' },
      include: INCLUDE_LISTA,
    });
    expect(mockPrisma.listaCompra.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.listaCompraItem.deleteMany).not.toHaveBeenCalled();
    expect(r.id).toBe(11);
  });

  it('cria uma nova compra quando novaCompra=true mesmo havendo lista aberta/enviada', async () => {
    mockPrisma.material.findFirst.mockResolvedValue({ id: 7 });
    mockPrisma.listaCompra.create.mockResolvedValue({ id: 22 });
    mockPrisma.listaCompra.findUnique.mockResolvedValueOnce({
      id: 22,
      status: 'ABERTA',
    });
    mockPrisma.listaCompraItem.createMany.mockResolvedValue({ count: 1 });

    const r = await servico().salvarItens(
      'MATERIAL',
      'LOJA',
      3,
      2026,
      { novaCompra: true, itens: [{ itemId: 7, quantidade: 1 }] },
      7,
    );

    expect(mockPrisma.listaCompra.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.listaCompra.create).toHaveBeenCalledTimes(1);
    expect(r.id).toBe(22);
  });

  it('rejeita criar lista sem nenhum item do catálogo', async () => {
    mockPrisma.listaCompra.findFirst.mockResolvedValueOnce(null);

    await expect(
      servico().salvarItens('MATERIAL', 'LOJA', 3, 2026, { itens: [] }, 7),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.listaCompra.create).not.toHaveBeenCalled();
    expect(mockPrisma.listaCompraItem.createMany).not.toHaveBeenCalled();
  });

  it('rejeita esvaziar uma lista existente (payload sem itens)', async () => {
    mockPrisma.listaCompra.findFirst.mockResolvedValue({
      id: 5,
      status: 'ABERTA',
      itens: [{ id: 1, automatico: false }],
    });

    await expect(
      servico().salvarItens('MATERIAL', 'LOJA', 3, 2026, { itens: [] }, 7),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.listaCompraItem.deleteMany).not.toHaveBeenCalled();
    expect(mockPrisma.listaCompra.create).not.toHaveBeenCalled();
  });

  it('substitui itens (deleteMany + createMany) em lista ABERTA', async () => {
    mockPrisma.listaCompra.findFirst.mockResolvedValue({
      id: 5,
      status: 'ABERTA',
    });
    mockPrisma.listaCompra.findUnique.mockResolvedValue({
      id: 5,
      status: 'ABERTA',
    });
    mockPrisma.epi.findFirst.mockResolvedValue({ id: 3 });
    mockPrisma.listaCompraItem.deleteMany.mockResolvedValue({ count: 2 });
    mockPrisma.listaCompraItem.createMany.mockResolvedValue({ count: 1 });

    await servico().salvarItens(
      'EPI',
      'ALMOXARIFADO',
      4,
      2026,
      { itens: [{ itemId: 3, quantidade: 10 }] },
      42,
    );

    expect(mockPrisma.listaCompraItem.deleteMany).toHaveBeenCalledWith({
      where: { listaId: 5, automatico: false },
    });
    expect(mockPrisma.listaCompraItem.createMany).toHaveBeenCalledWith({
      data: [
        {
          listaId: 5,
          materialId: null,
          epiId: 3,
          equipamentoId: null,
          quantidade: 10,
          revendedorId: null,
          valorUnitario: null,
          dataCompra: null,
          adicionadoPorId: 42,
        },
      ],
    });
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockPrisma.$transaction.mock.calls[0][0]).toEqual(
      expect.any(Function),
    );
  });
});

describe('ListasComprasService — verificarEstoqueMinimo', () => {
  const input = {
    tipo: 'MATERIAL' as const,
    materialId: 7,
    quantidadeMinima: 10,
    saldoAtual: 4,
    usuarioId: 1,
  };

  it('cria a lista (se preciso) e o item automático', async () => {
    mockPrisma.listaCompra.findFirst.mockResolvedValue(null);
    mockPrisma.listaCompra.create.mockResolvedValue({ id: 9 });
    mockPrisma.listaCompraItem.findUnique.mockResolvedValue(null);
    mockPrisma.listaCompraItem.create.mockResolvedValue({ id: 100 });

    const r = await servico().verificarEstoqueMinimo(input);

    expect(r).toBe(true);
    expect(mockPrisma.listaCompraItem.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ listaId: 9, quantidade: 6 }),
      }),
    );
    expect(mockPrisma.listaCompra.deleteMany).not.toHaveBeenCalled();
  });

  it('desfaz a lista recém-criada se o item automático falhar', async () => {
    mockPrisma.listaCompra.findFirst.mockResolvedValue(null);
    mockPrisma.listaCompra.create.mockResolvedValue({ id: 9 });
    mockPrisma.listaCompraItem.findUnique.mockResolvedValue(null);
    mockPrisma.listaCompraItem.create.mockRejectedValue(new Error('boom'));
    mockPrisma.listaCompra.deleteMany.mockResolvedValue({ count: 1 });

    await expect(servico().verificarEstoqueMinimo(input)).rejects.toThrow(
      'boom',
    );
    expect(mockPrisma.listaCompra.deleteMany).toHaveBeenCalledWith({
      where: { id: 9, status: 'ABERTA' },
    });
  });
});

describe('transições', () => {
  it('enviar: ABERTA → ENVIADA, zera itens e limpa motivo', async () => {
    mockPrisma.listaCompra.findUnique
      .mockResolvedValueOnce({ id: 5, status: 'ABERTA', itens: [{ id: 1 }] })
      .mockResolvedValueOnce({ id: 5, status: 'ENVIADA' });
    mockPrisma.listaCompra.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.listaCompraItem.updateMany.mockResolvedValue({ count: 1 });

    await servico().enviar(5, 9);

    expect(mockPrisma.listaCompra.updateMany).toHaveBeenCalledWith({
      where: { id: 5, status: { in: ['ABERTA', 'RECUSADA'] } },
      data: {
        status: 'ENVIADA',
        enviadoPorId: 9,
        enviadoEm: expect.any(Date),
        motivoRecusa: null,
        formaPagamento: null,
        metodoPagamento: null,
        numeroParcelas: null,
        dataPrimeiraParcela: null,
      },
    });
    expect(mockPrisma.listaCompraItem.updateMany).toHaveBeenCalledWith({
      where: { listaId: 5, status: { not: 'PENDENTE' } },
      data: {
        status: 'PENDENTE',
        custoReal: null,
        dataCompra: null,
        compradoPorId: null,
        compradoEm: null,
      },
    });
  });

  it('enviar: lança 409 se lista não está ABERTA/RECUSADA', async () => {
    mockPrisma.listaCompra.findUnique.mockResolvedValue({
      id: 5,
      status: 'ENVIADA',
    });
    await expect(servico().enviar(5, 9)).rejects.toThrow(ConflictException);
  });

  it('enviar: lança 400 se a lista não tem nenhum item do catálogo', async () => {
    mockPrisma.listaCompra.findUnique.mockResolvedValue({
      id: 5,
      status: 'ABERTA',
      itens: [],
    });

    await expect(servico().enviar(5, 9)).rejects.toThrow(BadRequestException);
    expect(mockPrisma.listaCompra.updateMany).not.toHaveBeenCalled();
    expect(mockPrisma.listaCompraItem.updateMany).not.toHaveBeenCalled();
  });

  it('aprovar: ENVIADA → APROVADA e avalia COMPRADA automática', async () => {
    mockPrisma.listaCompra.findUnique
      .mockResolvedValueOnce({ id: 5, status: 'ENVIADA' })
      .mockResolvedValueOnce({ id: 5, status: 'APROVADA' });
    mockPrisma.listaCompra.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.listaCompraItem.findMany.mockResolvedValue([
      { id: 1, status: 'COMPRADO' },
    ]);

    await servico().aprovar(5, 9);

    expect(mockPrisma.listaCompra.updateMany).toHaveBeenCalledWith({
      where: { id: 5, status: 'ENVIADA' },
      data: {
        status: 'APROVADA',
        aprovadoPorId: 9,
        aprovadoEm: expect.any(Date),
      },
    });
    expect(mockPrisma.listaCompra.updateMany).toHaveBeenCalledWith({
      where: { id: 5, status: 'APROVADA' },
      data: { status: 'COMPRADA' },
    });
  });

  it('recusar: exige ENVIADA e grava motivo', async () => {
    mockPrisma.listaCompra.findUnique
      .mockResolvedValueOnce({ id: 5, status: 'ENVIADA' })
      .mockResolvedValueOnce({ id: 5, status: 'RECUSADA' });
    mockPrisma.listaCompra.updateMany.mockResolvedValue({ count: 1 });

    await servico().recusar(5, 'Sem verba', 9);

    expect(mockPrisma.listaCompra.updateMany).toHaveBeenCalledWith({
      where: { id: 5, status: 'ENVIADA' },
      data: {
        status: 'RECUSADA',
        motivoRecusa: 'Sem verba',
        aprovadoPorId: 9,
        aprovadoEm: expect.any(Date),
      },
    });
  });

  it('recusarItem: exige lista ENVIADA e item PENDENTE; reverterItem volta a PENDENTE', async () => {
    // DEVIATION (plan bug): o Step 1 enfileira apenas 2 valores, mas o teste
    // executa 4 chamadas de buscarOuFalhar (guard+retorno em cada método) →
    // 3ª/4ª chamada retornariam undefined e quebrariam com TypeError.
    mockPrisma.listaCompra.findUnique.mockResolvedValue({
      id: 5,
      status: 'ENVIADA',
    });
    mockPrisma.listaCompraItem.updateMany.mockResolvedValue({ count: 1 });

    await servico().recusarItem(5, 11, 9);
    expect(mockPrisma.listaCompraItem.updateMany).toHaveBeenCalledWith({
      where: { id: 11, listaId: 5, status: 'PENDENTE' },
      data: { status: 'RECUSADO' },
    });

    await servico().reverterItem(5, 12);
    expect(mockPrisma.listaCompraItem.updateMany).toHaveBeenCalledWith({
      where: { id: 12, listaId: 5, status: 'RECUSADO' },
      data: { status: 'PENDENTE' },
    });
  });

  it('comprarItem: calcula o total pelo valor unitário e avalia COMPRADA automática', async () => {
    mockPrisma.listaCompra.findUnique
      .mockResolvedValueOnce({
        id: 5,
        status: 'APROVADA',
        itens: [
          {
            id: 11,
            quantidade: 2,
            valorUnitario: null,
            revendedorId: null,
            dataCompra: null,
          },
        ],
      })
      .mockResolvedValueOnce({ id: 5, status: 'APROVADA' });
    mockPrisma.listaCompraItem.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.listaCompraItem.findMany.mockResolvedValue([
      { id: 1, status: 'COMPRADO' },
    ]);

    await servico().comprarItem(5, 11, { valorUnitario: 12.5 }, 9);

    expect(mockPrisma.listaCompraItem.updateMany).toHaveBeenCalledWith({
      where: {
        id: 11,
        listaId: 5,
        status: { notIn: ['COMPRADO', 'CONFERIDO'] },
      },
      data: {
        status: 'COMPRADO',
        valorUnitario: 12.5,
        custoReal: 25,
        revendedorId: null,
        dataCompra: expect.any(Date),
        compradoPorId: 9,
        compradoEm: expect.any(Date),
      },
    });
    expect(mockPrisma.listaCompra.updateMany).toHaveBeenCalledWith({
      where: { id: 5, status: 'APROVADA' },
      data: { status: 'COMPRADA' },
    });
  });

  it('comprarItem: aceita custoReal explícito e data informada', async () => {
    mockPrisma.listaCompra.findUnique
      .mockResolvedValueOnce({
        id: 5,
        status: 'APROVADA',
        itens: [
          {
            id: 11,
            quantidade: 3,
            valorUnitario: 4,
            revendedorId: 2,
            dataCompra: null,
          },
        ],
      })
      .mockResolvedValueOnce({ id: 5, status: 'APROVADA' });
    mockPrisma.listaCompraItem.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.listaCompraItem.findMany.mockResolvedValue([
      { id: 11, status: 'COMPRADO' },
    ]);

    await servico().comprarItem(
      5,
      11,
      { custoReal: 10, dataCompra: '2026-11-10' },
      9,
    );

    expect(mockPrisma.listaCompraItem.updateMany).toHaveBeenCalledWith({
      where: {
        id: 11,
        listaId: 5,
        status: { notIn: ['COMPRADO', 'CONFERIDO'] },
      },
      data: {
        status: 'COMPRADO',
        valorUnitario: 4,
        custoReal: 10,
        revendedorId: 2,
        dataCompra: new Date('2026-11-10'),
        compradoPorId: 9,
        compradoEm: expect.any(Date),
      },
    });
  });

  it('enviar: lança 409 se a CAS do status perde corrida e NÃO zera itens', async () => {
    mockPrisma.listaCompra.findUnique.mockResolvedValue({
      id: 5,
      status: 'ABERTA',
      itens: [{ id: 1 }],
    });
    mockPrisma.listaCompra.updateMany.mockResolvedValue({ count: 0 });

    await expect(servico().enviar(5, 9)).rejects.toThrow(ConflictException);
    expect(mockPrisma.listaCompraItem.updateMany).not.toHaveBeenCalled();
  });

  it('aprovar: lança 409 se a CAS do status perde corrida e não avalia COMPRADA', async () => {
    mockPrisma.listaCompra.findUnique.mockResolvedValue({
      id: 5,
      status: 'ENVIADA',
    });
    mockPrisma.listaCompra.updateMany.mockResolvedValue({ count: 0 });

    await expect(servico().aprovar(5, 9)).rejects.toThrow(ConflictException);
    expect(mockPrisma.listaCompraItem.findMany).not.toHaveBeenCalled();
  });

  it('recusar: lança 409 se a CAS do status perde corrida', async () => {
    mockPrisma.listaCompra.findUnique.mockResolvedValue({
      id: 5,
      status: 'ENVIADA',
    });
    mockPrisma.listaCompra.updateMany.mockResolvedValue({ count: 0 });

    await expect(servico().recusar(5, 'Sem verba', 9)).rejects.toThrow(
      ConflictException,
    );
    expect(mockPrisma.listaCompra.updateMany).toHaveBeenCalledTimes(1);
  });

  it('conferirItem: exige item COMPRADO e atualiza para CONFERIDO', async () => {
    mockPrisma.listaCompraItem.findFirst.mockResolvedValue({
      id: 11,
      listaId: 5,
      status: 'COMPRADO',
    });
    mockPrisma.listaCompraItem.update.mockResolvedValue({
      id: 11,
      status: 'CONFERIDO',
    });
    mockPrisma.listaCompraItem.findMany.mockResolvedValue([
      { id: 11, status: 'CONFERIDO' },
    ]);
    mockPrisma.listaCompra.findUnique.mockResolvedValue({
      id: 5,
      status: 'APROVADA',
    });

    await servico().conferirItem(5, 11, 9);

    expect(mockPrisma.listaCompraItem.update).toHaveBeenCalledWith({
      where: { id: 11 },
      data: { status: 'CONFERIDO' },
    });
  });

  it('reverterConferenciaItem: exige item CONFERIDO e volta para COMPRADO', async () => {
    mockPrisma.listaCompraItem.findFirst.mockResolvedValue({
      id: 11,
      listaId: 5,
      status: 'CONFERIDO',
    });
    mockPrisma.listaCompraItem.update.mockResolvedValue({
      id: 11,
      status: 'COMPRADO',
    });
    mockPrisma.listaCompra.findUnique.mockResolvedValue({
      id: 5,
      status: 'APROVADA',
    });

    await servico().reverterConferenciaItem(5, 11);

    expect(mockPrisma.listaCompraItem.update).toHaveBeenCalledWith({
      where: { id: 11 },
      data: { status: 'COMPRADO' },
    });
  });

  it('listarPendentesAprovacao: retorna listas ENVIADA excluindo as enviadas pelo próprio usuário', async () => {
    mockPrisma.listaCompra.findMany.mockResolvedValue([
      { id: 10, status: 'ENVIADA' },
    ]);

    const res = await servico().listarPendentesAprovacao(42);

    expect(mockPrisma.listaCompra.findMany).toHaveBeenCalledWith({
      where: {
        status: 'ENVIADA',
        NOT: { enviadoPorId: 42 },
      },
      include: INCLUDE_LISTA,
      orderBy: { enviadoEm: 'asc' },
    });
    expect(res).toHaveLength(1);
  });

  it('aprovar: bloqueia autoaprovação (403) e notifica o remetente quando aprovado por outro usuário', async () => {
    mockPrisma.listaCompra.findUnique.mockResolvedValueOnce({
      id: 5,
      status: 'ENVIADA',
      enviadoPorId: 9,
    });
    await expect(servico().aprovar(5, 9)).rejects.toThrow(ForbiddenException);

    mockPrisma.listaCompra.findUnique
      .mockResolvedValueOnce({
        id: 5,
        status: 'ENVIADA',
        tipo: 'MATERIAL',
        setor: 'LOJA',
        mes: 11,
        ano: 2026,
        enviadoPorId: 7,
      })
      .mockResolvedValueOnce({ id: 5, status: 'APROVADA' });
    mockPrisma.listaCompra.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.listaCompraItem.findMany.mockResolvedValue([]);

    await servico().aprovar(5, 9);

    expect(mockPrisma.notificacao.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 7,
        titulo: 'Lista de compras aprovada',
        link: '/compras',
      }),
    });
  });

  it('recusar: bloqueia autorrecusa (403) e notifica o remetente com motivo', async () => {
    mockPrisma.listaCompra.findUnique.mockResolvedValueOnce({
      id: 5,
      status: 'ENVIADA',
      enviadoPorId: 9,
    });
    await expect(servico().recusar(5, 'Sem verba', 9)).rejects.toThrow(
      ForbiddenException,
    );

    mockPrisma.listaCompra.findUnique
      .mockResolvedValueOnce({
        id: 5,
        status: 'ENVIADA',
        tipo: 'EPI',
        setor: 'ALMOXARIFADO',
        mes: 11,
        ano: 2026,
        enviadoPorId: 7,
      })
      .mockResolvedValueOnce({ id: 5, status: 'RECUSADA' });
    mockPrisma.listaCompra.updateMany.mockResolvedValue({ count: 1 });

    await servico().recusar(5, 'Sem verba no mês', 9);

    expect(mockPrisma.notificacao.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 7,
        titulo: 'Lista de compras recusada',
        mensagem: expect.stringContaining('Sem verba no mês'),
        link: '/compras',
      }),
    });
  });

  it('aprovar: perfil Admin pode autorizar lista enviada por ele mesmo', async () => {
    mockPrisma.listaCompra.findUnique
      .mockResolvedValueOnce({
        id: 5,
        status: 'ENVIADA',
        tipo: 'MATERIAL',
        setor: 'LOJA',
        mes: 12,
        ano: 2026,
        enviadoPorId: 9,
      })
      .mockResolvedValueOnce({ id: 5, status: 'APROVADA' });
    mockPrisma.listaCompra.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.listaCompraItem.findMany.mockResolvedValue([]);

    const r = await servico().aprovar(5, 9, true);
    expect(r.status).toBe('APROVADA');
  });

  it('listarPreListaEstoqueMinimo: retorna materiais ativos com estoqueAtual <= quantidadeMinima', async () => {
    mockPrisma.material.findMany.mockResolvedValueOnce([
      {
        id: 10,
        nome: 'ALSAN',
        quantidadeMinima: 6,
        fornecedorId: 2,
        custoUnitario: 80,
        unidade: { nome: 'BD 18L' },
        fornecedor: { id: 2, nome: 'Mercantil' },
        saldo: null,
        itensListaCompra: [],
      },
      {
        id: 11,
        nome: 'PRIMER OK',
        quantidadeMinima: 5,
        fornecedorId: null,
        custoUnitario: 30,
        unidade: { nome: 'UN' },
        fornecedor: null,
        saldo: null,
        itensListaCompra: [{ quantidade: 4 }],
      },
    ]);

    const res = await servico().listarPreListaEstoqueMinimo('MATERIAL');
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({
      id: 10,
      nome: 'ALSAN',
      quantidadeMinima: 6,
      estoqueAtual: 6,
      quantidadeSugerida: 1,
      custoUnitario: 80,
    });
  });
});

describe('salvarPagamento (forma + parcelas + método derivado)', () => {
  const futura = new Date(Date.now() + 30 * 86400000)
    .toISOString()
    .slice(0, 10);

  it('deriva PARCELADO quando há mais de 1x', async () => {
    mockPrisma.listaCompra.findUnique.mockResolvedValue({
      id: 5,
      status: 'APROVADA',
    });

    await servico().salvarPagamento(5, {
      formaPagamento: 'CARTAO_CREDITO',
      numeroParcelas: 3,
      dataPrimeiraParcela: futura,
    });

    expect(mockPrisma.listaCompra.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: {
        formaPagamento: 'CARTAO_CREDITO',
        metodoPagamento: 'PARCELADO',
        numeroParcelas: 3,
        dataPrimeiraParcela: new Date(`${futura}T00:00:00.000Z`),
      },
    });
  });

  it('deriva APRAZO em 1x com vencimento futuro e AVISTA em forma à vista', async () => {
    mockPrisma.listaCompra.findUnique.mockResolvedValue({
      id: 5,
      status: 'APROVADA',
    });

    await servico().salvarPagamento(5, {
      formaPagamento: 'BOLETO',
      numeroParcelas: 1,
      dataPrimeiraParcela: futura,
    });
    expect(mockPrisma.listaCompra.update).toHaveBeenLastCalledWith({
      where: { id: 5 },
      data: {
        formaPagamento: 'BOLETO',
        metodoPagamento: 'APRAZO',
        numeroParcelas: 1,
        dataPrimeiraParcela: new Date(`${futura}T00:00:00.000Z`),
      },
    });

    // Forma à vista vence a regra: data futura não muda o método.
    await servico().salvarPagamento(5, {
      formaPagamento: 'DINHEIRO',
      numeroParcelas: 1,
      dataPrimeiraParcela: futura,
    });
    expect(mockPrisma.listaCompra.update).toHaveBeenLastCalledWith({
      where: { id: 5 },
      data: {
        formaPagamento: 'DINHEIRO',
        metodoPagamento: 'AVISTA',
        numeroParcelas: 1,
        dataPrimeiraParcela: new Date(`${futura}T00:00:00.000Z`),
      },
    });
  });

  it('limpar pagamento zera forma, método, parcelas e data', async () => {
    mockPrisma.listaCompra.findUnique.mockResolvedValue({
      id: 5,
      status: 'APROVADA',
    });

    await servico().salvarPagamento(5, {
      formaPagamento: null,
      numeroParcelas: null,
      dataPrimeiraParcela: null,
    });

    expect(mockPrisma.listaCompra.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: {
        formaPagamento: null,
        metodoPagamento: null,
        numeroParcelas: null,
        dataPrimeiraParcela: null,
      },
    });
  });

  it('rejeita pagamento em lista fora de APROVADA/ENVIADA', async () => {
    mockPrisma.listaCompra.findUnique.mockResolvedValue({
      id: 5,
      status: 'ABERTA',
    });

    await expect(
      servico().salvarPagamento(5, {
        formaPagamento: 'PIX',
        numeroParcelas: 1,
        dataPrimeiraParcela: futura,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(mockPrisma.listaCompra.update).not.toHaveBeenCalled();
  });
});
