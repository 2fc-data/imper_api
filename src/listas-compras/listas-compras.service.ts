import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type {
  FormaPagamento,
  MetodoPagamento,
  Prisma,
  SetorCompra,
  TipoListaCompra,
} from '@prisma/client';
import { normalize } from '../lib/utils.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  ComprarItemInput,
  SalvarItensListaInput,
  SalvarPagamentoListaInput,
} from '../schemas/listas-compras.js';
import { derivarMetodoPagamento } from './pagamento.js';

export const TRAVADOS = ['ENVIADA', 'APROVADA', 'COMPRADA'] as const;

const INCLUDE_ITEM: Prisma.ListaCompraItemInclude = {
  material: {
    include: {
      unidade: true,
      saldo: true,
      revendedor: { select: { id: true, nome: true } },
    },
  },
  epi: { include: { unidadeMedida: true } },
  equipamento: { include: { unidadeMedida: true } },
  revendedor: { select: { id: true, nome: true } },
  adicionadoPor: { select: { id: true, nome: true } },
  compradoPor: { select: { id: true, nome: true } },
};

const INCLUDE_LISTA: Prisma.ListaCompraInclude = {
  tipoDespesa: true,
  itens: { include: INCLUDE_ITEM, orderBy: { id: 'asc' } },
  enviadoPor: { select: { id: true, nome: true } },
  aprovadoPor: { select: { id: true, nome: true } },
};

export interface VerificarEstoqueMinimoInput {
  tipo: 'MATERIAL' | 'EPI' | 'EQUIPAMENTO';
  materialId?: number;
  epiId?: number;
  equipamentoId?: number;
  quantidadeMinima: number;
  /** Estoque real (Material), virtual (EPI) ou disponível do grupo (Equipamento). */
  saldoAtual: number;
  usuarioId: number;
  revendedorId?: number | null;
  valorUnitario?: number | null;
  /** Grupo modelo+fabricante do equipamento, para dedupe entre ativos do mesmo grupo. */
  grupoEquipamento?: { modelo: string | null; fabricanteId: number | null };
}

@Injectable()
export class ListasComprasService {
  private readonly logger = new Logger(ListasComprasService.name);

  constructor(private readonly prisma: PrismaService) {}

  private filtroChave(
    tipo: TipoListaCompra,
    setor: SetorCompra,
    mes: number,
    ano: number,
    tipoDespesaId?: number,
  ): Prisma.ListaCompraWhereInput | null {
    if (tipo === 'DESPESAS_EXTRAS') {
      return tipoDespesaId ? { tipo, setor, mes, ano, tipoDespesaId } : null;
    }
    return { tipo, setor, mes, ano };
  }

  async obter(
    tipo: TipoListaCompra,
    setor: SetorCompra,
    mes: number,
    ano: number,
    tipoDespesaId?: number,
  ) {
    const where = this.filtroChave(tipo, setor, mes, ano, tipoDespesaId);
    if (!where) return null;
    const atual = await this.prisma.listaCompra.findFirst({
      where: { ...where, status: { not: 'COMPRADA' } },
      orderBy: { id: 'desc' },
      include: INCLUDE_LISTA,
    });
    if (atual) return atual;
    return this.prisma.listaCompra.findFirst({
      where,
      orderBy: { id: 'desc' },
      include: INCLUDE_LISTA,
    });
  }

  async listarRodadas(
    tipo: TipoListaCompra,
    setor: SetorCompra,
    mes: number,
    ano: number,
    tipoDespesaId?: number,
  ) {
    const where = this.filtroChave(tipo, setor, mes, ano, tipoDespesaId);
    if (!where) return [];
    const rodadas = await this.prisma.listaCompra.findMany({
      where,
      orderBy: { id: 'asc' },
      select: {
        id: true,
        status: true,
        createdAt: true,
        _count: { select: { itens: true } },
      },
    });
    return rodadas.map((r) => ({
      id: r.id,
      status: r.status,
      createdAt: r.createdAt,
      totalItens: r._count.itens,
    }));
  }

  private async buscarEditavel(
    tipo: TipoListaCompra,
    setor: SetorCompra,
    mes: number,
    ano: number,
    tipoDespesaId?: number,
  ) {
    const where = this.filtroChave(tipo, setor, mes, ano, tipoDespesaId);
    if (!where) return null;
    return this.prisma.listaCompra.findFirst({
      where: { ...where, status: { not: 'COMPRADA' } },
      orderBy: { id: 'desc' },
      include: INCLUDE_LISTA,
    });
  }

  async buscarOuFalhar(id: number) {
    const lista = await this.prisma.listaCompra.findUnique({
      where: { id },
      include: INCLUDE_LISTA,
    });
    if (!lista) throw new NotFoundException('Lista de compras não encontrada');
    return lista;
  }

  /**
   * Gera (uma única vez por lista aberta) o item automático quando o estoque
   * atinge a quantidade mínima. Chamado pós-commit pelas saídas de
   * Material/Separação; nunca deve derrubar a baixa que o disparou — os
   * chamadores envolvem em try/catch e este método apenas retorna `false`
   * para os casos "nada a fazer".
   *
   * Setor: reutiliza a lista ABERTA/RECUSADA do mês em qualquer setor;
   * sem nenhuma aberta, cria em LOJA. Quantidade sugerida = déficit até o
   * mínimo (mínimo 1), editável na lista antes do envio.
   */
  async verificarEstoqueMinimo(
    input: VerificarEstoqueMinimoInput,
  ): Promise<boolean> {
    const minima = Number(input.quantidadeMinima);
    const saldo = Number(input.saldoAtual);
    if (!Number.isFinite(minima) || minima <= 0) return false;
    if (!Number.isFinite(saldo) || saldo > minima) return false;
    if (!input.usuarioId) return false;

    const agora = new Date();
    const mes = agora.getMonth() + 1;
    const ano = agora.getFullYear();

    let lista = await this.prisma.listaCompra.findFirst({
      where: {
        tipo: input.tipo,
        mes,
        ano,
        tipoDespesaId: null,
        status: { in: ['ABERTA', 'RECUSADA'] },
      },
      orderBy: { id: 'desc' },
      select: { id: true },
    });
    let listaCriadaAqui = false;
    if (!lista) {
      lista = await this.prisma.listaCompra.create({
        data: {
          tipo: input.tipo,
          setor: 'LOJA',
          mes,
          ano,
          tipoDespesaId: null,
        },
        select: { id: true },
      });
      listaCriadaAqui = true;
    }

    const jaExiste = await this.itemJaNaLista(lista.id, input);
    if (jaExiste) return false;

    const quantidade = Math.max(1, minima - saldo);
    try {
      await this.prisma.listaCompraItem.create({
        data: {
          listaId: lista.id,
          materialId: input.materialId ?? null,
          epiId: input.epiId ?? null,
          equipamentoId: input.equipamentoId ?? null,
          quantidade,
          revendedorId: input.revendedorId ?? null,
          valorUnitario: input.valorUnitario ?? null,
          adicionadoPorId: input.usuarioId,
          automatico: true,
          saldoNoDisparo: saldo,
          quantidadeMinimaNoDisparo: minima,
        },
      });
    } catch (erro) {
      // Nunca deixa lista vazia para trás: se o item automático falhou e a
      // lista foi criada aqui, desfaz a criação antes de propagar o erro.
      if (listaCriadaAqui) {
        await this.prisma.listaCompra
          .deleteMany({ where: { id: lista.id, status: 'ABERTA' } })
          .catch(() => undefined);
      }
      throw erro;
    }
    this.logger.log(
      `Item automático criado na lista ${lista.id} (${input.tipo}): qtd ${quantidade} (saldo ${saldo} <= mínima ${minima})`,
    );
    return true;
  }

  private async itemJaNaLista(
    listaId: number,
    input: VerificarEstoqueMinimoInput,
  ): Promise<boolean> {
    if (input.materialId) {
      const item = await this.prisma.listaCompraItem.findUnique({
        where: {
          listaId_materialId: { listaId, materialId: input.materialId },
        },
        select: { id: true },
      });
      return Boolean(item);
    }
    if (input.epiId) {
      const item = await this.prisma.listaCompraItem.findUnique({
        where: { listaId_epiId: { listaId, epiId: input.epiId } },
        select: { id: true },
      });
      return Boolean(item);
    }
    if (input.equipamentoId) {
      const direto = await this.prisma.listaCompraItem.findUnique({
        where: {
          listaId_equipamentoId: {
            listaId,
            equipamentoId: input.equipamentoId,
          },
        },
        select: { id: true },
      });
      if (direto) return true;
      const grupo = input.grupoEquipamento;
      if (grupo?.modelo) {
        const modeloNorm = normalize(grupo.modelo);
        const itens = await this.prisma.listaCompraItem.findMany({
          where: { listaId, equipamentoId: { not: null } },
          select: {
            equipamento: { select: { modelo: true, fabricanteId: true } },
          },
        });
        return itens.some(
          (i) =>
            i.equipamento?.modelo != null &&
            normalize(i.equipamento.modelo) === modeloNorm &&
            i.equipamento.fabricanteId === grupo.fabricanteId,
        );
      }
    }
    return false;
  }

  async salvarItens(
    tipo: TipoListaCompra,
    setor: SetorCompra,
    mes: number,
    ano: number,
    input: SalvarItensListaInput,
    usuarioId: number,
    tipoDespesaId?: number,
  ) {
    const tDespesaId =
      tipo === 'DESPESAS_EXTRAS'
        ? (tipoDespesaId ?? input.tipoDespesaId ?? null)
        : null;
    const existente = input.novaCompra
      ? null
      : await this.buscarEditavel(
          tipo,
          setor,
          mes,
          ano,
          tDespesaId ?? undefined,
        );
    if (
      existente &&
      (TRAVADOS as readonly string[]).includes(existente.status)
    ) {
      throw new ConflictException(
        'Lista enviada/aprovada não pode ser editada. Reverta o envio antes de alterar.',
      );
    }

    await this.validarRevendedores(input.itens);

    const resolvidos: {
      materialId?: number;
      epiId?: number;
      equipamentoId?: number;
      quantidade: number;
      revendedorId: number | null;
      valorUnitario: number | null;
      dataCompra: Date | null;
    }[] = [];
    for (const item of input.itens) {
      resolvidos.push({
        ...(await this.resolverItem(tipo, item.itemId)),
        quantidade: item.quantidade,
        revendedorId: item.revendedorId ?? null,
        valorUnitario: item.valorUnitario ?? null,
        dataCompra: this.parseDataCompra(item.dataCompra),
      });
    }

    let listaId: number;
    // Itens automáticos (estoque mínimo) sobrevivem ao salvar manual:
    // só os manuais são substituídos; automáticos presentes no payload
    // são atualizados no lugar (preservando a flag de origem).
    const automaticosExistentes = existente
      ? (existente.itens ?? []).filter((i) => i.automatico)
      : [];
    const chaveDe = (r: (typeof resolvidos)[number]) =>
      r.materialId != null
        ? `m:${r.materialId}`
        : r.epiId != null
          ? `e:${r.epiId}`
          : `q:${r.equipamentoId}`;
    const chaveExistente = (i: (typeof automaticosExistentes)[number]) =>
      i.materialId != null
        ? `m:${i.materialId}`
        : i.epiId != null
          ? `e:${i.epiId}`
          : `q:${i.equipamentoId}`;
    const autoPorChave = new Map(
      automaticosExistentes.map((i) => [chaveExistente(i), i]),
    );
    const aCriar = resolvidos.filter((r) => !autoPorChave.has(chaveDe(r)));
    const aAtualizar = resolvidos.filter((r) => autoPorChave.has(chaveDe(r)));

    // Regra: lista de compra só existe com item do catálogo. Sem isso a lista
    // ficaria "ABERTA" vazia na UI ("Nenhum item no rascunho."). Os itens
    // automáticos (estoque mínimo) já existentes contam como conteúdo.
    if (automaticosExistentes.length + aCriar.length === 0) {
      throw new BadRequestException(
        'Adicione ao menos um item do catálogo: listas de compra vazias não são permitidas.',
      );
    }

    if (existente) {
      listaId = existente.id;
    } else {
      const criada = await this.prisma.listaCompra.create({
        data: { tipo, setor, mes, ano, tipoDespesaId: tDespesaId },
      });
      listaId = criada.id;
    }

    await this.prisma.$transaction(async (tx) => {
      if (existente) {
        await tx.listaCompraItem.deleteMany({
          where: { listaId, automatico: false },
        });
      }
      for (const r of aAtualizar) {
        const atual = autoPorChave.get(chaveDe(r));
        if (!atual) continue;
        await tx.listaCompraItem.update({
          where: { id: atual.id },
          data: {
            quantidade: r.quantidade,
            revendedorId: r.revendedorId,
            valorUnitario: r.valorUnitario,
            dataCompra: r.dataCompra,
          },
        });
      }
      if (aCriar.length > 0) {
        await tx.listaCompraItem.createMany({
          data: aCriar.map((r) => ({
            listaId,
            materialId: r.materialId ?? null,
            epiId: r.epiId ?? null,
            equipamentoId: r.equipamentoId ?? null,
            quantidade: r.quantidade,
            revendedorId: r.revendedorId,
            valorUnitario: r.valorUnitario,
            dataCompra: r.dataCompra,
            adicionadoPorId: usuarioId,
          })),
        });
      }
    });

    return this.buscarOuFalhar(listaId);
  }

  private async resolverItem(
    tipo: TipoListaCompra,
    itemId: number,
  ): Promise<{ materialId?: number; epiId?: number; equipamentoId?: number }> {
    if (
      tipo === 'DESPESAS_EXTRAS' ||
      (tipo as string) === 'SUPERMERCADO' ||
      tipo === 'MATERIAL'
    ) {
      const tipoMaterial =
        tipo === 'DESPESAS_EXTRAS' || (tipo as string) === 'SUPERMERCADO'
          ? 'DESPESAS_EXTRAS'
          : 'MATERIAL';
      const material = await this.prisma.material.findFirst({
        where: { id: itemId, tipo: tipoMaterial, status: 'ATIVO' },
        select: { id: true },
      });
      if (!material) {
        throw new NotFoundException(
          `Material (${tipo.toLowerCase()}) #${itemId} não encontrado ou inativo`,
        );
      }
      return { materialId: material.id };
    }
    if (tipo === 'EPI') {
      const epi = await this.prisma.epi.findFirst({
        where: { id: itemId, ativo: true },
        select: { id: true },
      });
      if (!epi)
        throw new NotFoundException(`EPI #${itemId} não encontrado ou inativo`);
      return { epiId: epi.id };
    }
    const equipamento = await this.prisma.equipamento.findFirst({
      where: { id: itemId, ativo: true },
      select: { id: true },
    });
    if (!equipamento) {
      throw new NotFoundException(
        `Equipamento #${itemId} não encontrado ou inativo`,
      );
    }
    return { equipamentoId: equipamento.id };
  }

  async enviar(id: number, usuarioId: number) {
    const lista = await this.buscarOuFalhar(id);
    if (lista.status !== 'ABERTA' && lista.status !== 'RECUSADA') {
      throw new ConflictException(
        'Somente listas abertas ou recusadas podem ser enviadas',
      );
    }
    if ((lista.itens ?? []).length === 0) {
      throw new BadRequestException(
        'Adicione ao menos um item do catálogo antes de enviar para aprovação',
      );
    }
    const r = await this.prisma.listaCompra.updateMany({
      where: { id, status: { in: ['ABERTA', 'RECUSADA'] } },
      data: {
        status: 'ENVIADA',
        enviadoPorId: usuarioId,
        enviadoEm: new Date(),
        motivoRecusa: null,
        formaPagamento: null,
        metodoPagamento: null,
        numeroParcelas: null,
        dataPrimeiraParcela: null,
      },
    });
    if (r.count === 0) {
      throw new ConflictException(
        'Somente listas abertas ou recusadas podem ser enviadas',
      );
    }
    await this.prisma.listaCompraItem.updateMany({
      where: { listaId: id, status: { not: 'PENDENTE' } },
      data: {
        status: 'PENDENTE',
        custoReal: null,
        dataCompra: null,
        compradoPorId: null,
        compradoEm: null,
      },
    });
    return this.buscarOuFalhar(id);
  }

  async listarPendentesAprovacao(
    usuarioId: number,
    podeGerenciarEstoque = false,
  ) {
    return this.prisma.listaCompra.findMany({
      where: {
        status: 'ENVIADA',
        ...(podeGerenciarEstoque ? {} : { NOT: { enviadoPorId: usuarioId } }),
      },
      include: INCLUDE_LISTA,
      orderBy: { enviadoEm: 'asc' },
    });
  }

  async aprovar(id: number, usuarioId: number, podeGerenciarEstoque = false) {
    const lista = await this.buscarOuFalhar(id);
    if (lista.status !== 'ENVIADA') {
      throw new ConflictException(
        'Somente listas enviadas podem ser aprovadas',
      );
    }
    if (
      !podeGerenciarEstoque &&
      lista.enviadoPorId &&
      lista.enviadoPorId === usuarioId
    ) {
      throw new ForbiddenException(
        'Você não pode aprovar uma lista enviada por você mesmo',
      );
    }

    const agora = new Date();
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.listaCompra.updateMany({
        where: { id, status: 'ENVIADA' },
        data: {
          status: 'APROVADA',
          aprovadoPorId: usuarioId,
          aprovadoEm: agora,
        },
      });
      if (r.count === 0) {
        throw new ConflictException(
          'Somente listas enviadas podem ser aprovadas',
        );
      }

      if (lista.enviadoPorId) {
        await tx.notificacao.create({
          data: {
            userId: lista.enviadoPorId,
            titulo: 'Lista de compras aprovada',
            mensagem: `Sua lista de compras (${lista.tipo} - ${lista.setor}) referente a ${String(lista.mes).padStart(2, '0')}/${lista.ano} foi aprovada.`,
            link: '/compras',
          },
        });
      }
    });

    await this.marcarCompradaSeNecessario(id);
    return this.buscarOuFalhar(id);
  }

  async recusar(
    id: number,
    motivo: string,
    usuarioId: number,
    podeGerenciarEstoque = false,
  ) {
    const lista = await this.buscarOuFalhar(id);
    if (lista.status !== 'ENVIADA') {
      throw new ConflictException(
        'Somente listas enviadas podem ser recusadas',
      );
    }
    if (
      !podeGerenciarEstoque &&
      lista.enviadoPorId &&
      lista.enviadoPorId === usuarioId
    ) {
      throw new ForbiddenException(
        'Você não pode recusar uma lista enviada por você mesmo',
      );
    }

    const agora = new Date();
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.listaCompra.updateMany({
        where: { id, status: 'ENVIADA' },
        data: {
          status: 'RECUSADA',
          motivoRecusa: motivo,
          aprovadoPorId: usuarioId,
          aprovadoEm: agora,
        },
      });
      if (r.count === 0) {
        throw new ConflictException(
          'Somente listas enviadas podem ser recusadas',
        );
      }

      if (lista.enviadoPorId) {
        await tx.notificacao.create({
          data: {
            userId: lista.enviadoPorId,
            titulo: 'Lista de compras recusada',
            mensagem: `Sua lista de compras (${lista.tipo} - ${lista.setor}) referente a ${String(lista.mes).padStart(2, '0')}/${lista.ano} foi recusada. Motivo: ${motivo}`,
            link: '/compras',
          },
        });
      }
    });

    return this.buscarOuFalhar(id);
  }

  async recusarItem(listaId: number, itemId: number, _usuarioId: number) {
    const lista = await this.buscarOuFalhar(listaId);
    if (lista.status !== 'ENVIADA') {
      throw new ConflictException(
        'Itens só podem ser recusados com a lista enviada',
      );
    }
    const r = await this.prisma.listaCompraItem.updateMany({
      where: { id: itemId, listaId, status: 'PENDENTE' },
      data: { status: 'RECUSADO' },
    });
    if (r.count === 0) {
      throw new BadRequestException(
        'Item não está pendente ou não pertence à lista',
      );
    }
    return this.buscarOuFalhar(listaId);
  }

  async reverterItem(listaId: number, itemId: number) {
    const lista = await this.buscarOuFalhar(listaId);
    if (lista.status !== 'ENVIADA') {
      throw new ConflictException(
        'Itens só podem ser revertidos com a lista enviada',
      );
    }
    const r = await this.prisma.listaCompraItem.updateMany({
      where: { id: itemId, listaId, status: 'RECUSADO' },
      data: { status: 'PENDENTE' },
    });
    if (r.count === 0) {
      throw new BadRequestException(
        'Item não está recusado ou não pertence à lista',
      );
    }
    return this.buscarOuFalhar(listaId);
  }

  async comprarItem(
    listaId: number,
    itemId: number,
    input: ComprarItemInput,
    usuarioId: number,
  ) {
    const lista = await this.buscarOuFalhar(listaId);
    if (lista.status !== 'APROVADA' && lista.status !== 'ENVIADA') {
      throw new ConflictException(
        'Compras só em listas aprovadas (ou enviadas)',
      );
    }
    const item = lista.itens.find((i) => i.id === itemId);
    if (!item) {
      throw new BadRequestException('Item não pertence à lista');
    }
    const quantidade = Number(item.quantidade);
    const valorUnitario =
      input.valorUnitario ??
      (item.valorUnitario != null ? Number(item.valorUnitario) : null);
    const custoReal =
      input.custoReal ??
      (valorUnitario != null
        ? Number((valorUnitario * quantidade).toFixed(2))
        : null);
    const revendedorId =
      input.revendedorId !== undefined ? input.revendedorId : item.revendedorId;
    const dataCompra = input.dataCompra
      ? new Date(input.dataCompra)
      : (item.dataCompra ?? new Date());
    const r = await this.prisma.listaCompraItem.updateMany({
      where: {
        id: itemId,
        listaId,
        status: { notIn: ['COMPRADO', 'CONFERIDO'] },
      },
      data: {
        status: 'COMPRADO',
        valorUnitario,
        custoReal,
        revendedorId,
        dataCompra,
        compradoPorId: usuarioId,
        compradoEm: new Date(),
      },
    });
    if (r.count === 0) {
      throw new BadRequestException('Item já comprado ou não pertence à lista');
    }
    await this.marcarCompradaSeNecessario(listaId);
    return this.buscarOuFalhar(listaId);
  }

  async salvarPagamento(listaId: number, input: SalvarPagamentoListaInput) {
    const lista = await this.buscarOuFalhar(listaId);
    if (lista.status !== 'APROVADA' && lista.status !== 'ENVIADA') {
      throw new ConflictException(
        'Pagamento só em listas aprovadas (ou enviadas)',
      );
    }
    const formaPagamento =
      input.formaPagamento !== undefined
        ? (input.formaPagamento as FormaPagamento | null)
        : lista.formaPagamento;
    const numeroParcelas =
      input.numeroParcelas !== undefined
        ? input.numeroParcelas
        : lista.numeroParcelas;
    const dataPrimeiraParcela =
      input.dataPrimeiraParcela !== undefined
        ? input.dataPrimeiraParcela
          ? new Date(`${input.dataPrimeiraParcela}T00:00:00.000Z`)
          : null
        : lista.dataPrimeiraParcela;
    // Método derivado no servidor (forma + parcelas + data) — sem select.
    const metodoPagamento = formaPagamento
      ? (derivarMetodoPagamento(
          formaPagamento,
          numeroParcelas,
          dataPrimeiraParcela,
        ) as MetodoPagamento | null)
      : null;
    await this.prisma.listaCompra.update({
      where: { id: listaId },
      data: {
        formaPagamento,
        metodoPagamento,
        numeroParcelas: formaPagamento ? (numeroParcelas ?? 1) : null,
        dataPrimeiraParcela: formaPagamento ? dataPrimeiraParcela : null,
      },
    });
    return this.buscarOuFalhar(listaId);
  }

  async conferirItem(listaId: number, itemId: number, _usuarioId?: number) {
    const item = await this.prisma.listaCompraItem.findFirst({
      where: { id: itemId, listaId },
    });
    if (!item) {
      throw new NotFoundException('Item não encontrado');
    }
    if (item.status !== 'COMPRADO') {
      throw new BadRequestException(
        'Apenas itens com status COMPRADO podem ser conferidos',
      );
    }
    await this.prisma.listaCompraItem.update({
      where: { id: itemId },
      data: { status: 'CONFERIDO' },
    });
    await this.marcarCompradaSeNecessario(listaId);
    return this.buscarOuFalhar(listaId);
  }

  async reverterConferenciaItem(listaId: number, itemId: number) {
    const item = await this.prisma.listaCompraItem.findFirst({
      where: { id: itemId, listaId },
    });
    if (!item) {
      throw new NotFoundException('Item não encontrado');
    }
    if (item.status !== 'CONFERIDO') {
      throw new BadRequestException(
        'Apenas itens com status CONFERIDO podem ter a conferência revertida',
      );
    }
    await this.prisma.listaCompraItem.update({
      where: { id: itemId },
      data: { status: 'COMPRADO' },
    });
    return this.buscarOuFalhar(listaId);
  }

  async listarPreListaEstoqueMinimo(tipo: TipoListaCompra) {
    if (tipo === 'MATERIAL') {
      const materiais = await this.prisma.material.findMany({
        where: {
          status: 'ATIVO',
          tipo: 'MATERIAL',
          quantidadeMinima: { not: null },
        },
        include: {
          unidade: { select: { nome: true } },
          revendedor: { select: { id: true, nome: true } },
          saldo: { select: { saldo: true } },
          itensListaCompra: {
            where: { status: 'CONFERIDO' },
            select: { quantidade: true },
          },
        },
        orderBy: { nome: 'asc' },
      });

      return materiais
        .map((m) => {
          const minima = Number(m.quantidadeMinima ?? 0);
          const conferido = m.itensListaCompra.reduce(
            (acc, i) => acc + Number(i.quantidade),
            0,
          );
          const estoqueAtual = minima + conferido;
          return {
            id: m.id,
            nome: m.nome,
            unidadeNome: m.unidade?.nome ?? 'un.',
            fornecedorId: m.revendedorId ?? null,
            fornecedorNome: m.revendedor?.nome ?? null,
            custoUnitario:
              m.custoUnitario != null ? Number(m.custoUnitario) : null,
            quantidadeMinima: minima,
            estoqueAtual,
            quantidadeSugerida: Math.max(1, minima - estoqueAtual || 1),
          };
        })
        .filter(
          (item) =>
            item.quantidadeMinima > 0 &&
            item.estoqueAtual <= item.quantidadeMinima,
        );
    }

    if (tipo === 'EPI') {
      const [epis, conferidos, emUso] = await Promise.all([
        this.prisma.epi.findMany({
          where: { ativo: true, quantidadeMinima: { not: null } },
          include: {
            unidadeMedida: { select: { nome: true } },
            revendedor: { select: { id: true, nome: true } },
          },
          orderBy: { nome: 'asc' },
        }),
        this.prisma.listaCompraItem.groupBy({
          by: ['epiId'],
          where: { epiId: { not: null }, status: 'CONFERIDO' },
          _sum: { quantidade: true },
        }),
        this.prisma.entregaEpi.groupBy({
          by: ['epiId'],
          where: { status: 'EM_USO' },
          _sum: { quantidade: true },
        }),
      ]);

      const confMap = new Map<number, number>();
      for (const c of conferidos) {
        if (c.epiId != null) {
          confMap.set(c.epiId, Number(c._sum.quantidade ?? 0));
        }
      }
      const usoMap = new Map(
        emUso.map((u) => [u.epiId, Number(u._sum.quantidade ?? 0)]),
      );

      return epis
        .map((e) => {
          const minima = Number(e.quantidadeMinima ?? 0);
          const estoqueAtual =
            minima + (confMap.get(e.id) ?? 0) - (usoMap.get(e.id) ?? 0);
          return {
            id: e.id,
            nome: e.nome,
            unidadeNome: e.unidadeMedida?.nome ?? 'un.',
            fornecedorId: e.revendedorId ?? null,
            fornecedorNome: e.revendedor?.nome ?? null,
            custoUnitario:
              e.custoUnitario != null ? Number(e.custoUnitario) : null,
            quantidadeMinima: minima,
            estoqueAtual,
            quantidadeSugerida: Math.max(1, minima - estoqueAtual || 1),
          };
        })
        .filter(
          (item) =>
            item.quantidadeMinima > 0 &&
            item.estoqueAtual <= item.quantidadeMinima,
        );
    }

    if (tipo === 'EQUIPAMENTO') {
      const [equipamentos, retiradas] = await Promise.all([
        this.prisma.equipamento.findMany({
          where: { ativo: true, quantidadeMinima: { not: null } },
          include: {
            unidadeMedida: { select: { nome: true } },
            revendedor: { select: { id: true, nome: true } },
          },
          orderBy: { id: 'asc' },
        }),
        this.prisma.retiradaEquipamento.findMany({
          where: { status: 'EM_USO' },
          select: { equipamentoId: true },
        }),
      ]);

      const emUsoIds = new Set(retiradas.map((r) => r.equipamentoId));
      const grupos = new Map<
        string,
        {
          id: number;
          nome: string;
          unidadeNome: string;
          fornecedorId: number | null;
          fornecedorNome: string | null;
          custoUnitario: number | null;
          quantidadeMinima: number;
          disponiveis: number;
        }
      >();

      for (const eq of equipamentos) {
        const key = eq.modelo ? normalize(eq.modelo) : `id-${eq.id}`;
        const prev = grupos.get(key);
        const disp = emUsoIds.has(eq.id) ? 0 : 1;
        if (!prev) {
          grupos.set(key, {
            id: eq.id,
            nome: eq.descricao,
            unidadeNome: eq.unidadeMedida?.nome ?? 'un.',
            fornecedorId: eq.revendedorId ?? null,
            fornecedorNome: eq.revendedor?.nome ?? null,
            custoUnitario:
              eq.custoUnitario != null ? Number(eq.custoUnitario) : null,
            quantidadeMinima: Number(eq.quantidadeMinima ?? 0),
            disponiveis: disp,
          });
        } else {
          prev.disponiveis += disp;
        }
      }

      return Array.from(grupos.values())
        .filter(
          (g) => g.quantidadeMinima > 0 && g.disponiveis <= g.quantidadeMinima,
        )
        .map((g) => ({
          id: g.id,
          nome: g.nome,
          unidadeNome: g.unidadeNome,
          fornecedorId: g.fornecedorId,
          fornecedorNome: g.fornecedorNome,
          custoUnitario: g.custoUnitario,
          quantidadeMinima: g.quantidadeMinima,
          estoqueAtual: g.disponiveis,
          quantidadeSugerida: Math.max(
            1,
            g.quantidadeMinima - g.disponiveis || 1,
          ),
        }));
    }

    return [];
  }

  private parseDataCompra(valor: string | null | undefined): Date | null {
    if (!valor) return null;
    const data = new Date(valor);
    return Number.isNaN(data.getTime()) ? null : data;
  }

  private async validarRevendedores(
    itens: { revendedorId?: number | null }[],
  ): Promise<void> {
    const ids = [
      ...new Set(
        itens
          .map((i) => i.revendedorId)
          .filter((id): id is number => typeof id === 'number'),
      ),
    ];
    if (ids.length === 0) return;
    const encontrados = await this.prisma.revendedor.findMany({
      where: { id: { in: ids } },
      select: { id: true },
    });
    const existentes = new Set(encontrados.map((f) => f.id));
    const ausente = ids.find((id) => !existentes.has(id));
    if (ausente != null) {
      throw new BadRequestException(`Revendedor #${ausente} não encontrado`);
    }
  }

  private async itensSemPendencia(listaId: number) {
    const itens = await this.prisma.listaCompraItem.findMany({
      where: { listaId },
      select: { status: true },
    });
    return itens.every((i) => i.status !== 'PENDENTE');
  }

  private async marcarCompradaSeNecessario(listaId: number) {
    if (!(await this.itensSemPendencia(listaId))) return;
    await this.prisma.listaCompra.updateMany({
      where: { id: listaId, status: 'APROVADA' },
      data: { status: 'COMPRADA' },
    });
  }
}
