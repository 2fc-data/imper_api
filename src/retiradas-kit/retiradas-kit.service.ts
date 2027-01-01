import {
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AppError } from '../lib/errors.js';
import { normalize } from '../lib/utils.js';
import { ListasComprasService } from '../listas-compras/listas-compras.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

export type OrigemRetirada = 'KIT' | 'OBRA';
export type TipoItemKit = 'EQUIPAMENTO' | 'EPI';
export type StatusKit = 'EM_USO' | 'DEVOLVIDO' | 'PERDIDO';

export interface ItemRetiradaKitInput {
  tipo: TipoItemKit;
  epiId?: number;
  equipamentoId?: number;
  quantidade?: number;
  dataPrevisaoDevolucao?: string;
}

export interface RegistrarRetiradaKitInput {
  colaboradorId: number;
  dataRetirada?: string;
  observacao?: string;
  registradoPorId: number;
  itens: ItemRetiradaKitInput[];
}

export interface RegistroKitUnificado {
  id: number;
  chave: string;
  tipo: TipoItemKit;
  origem: OrigemRetirada;
  status: string;
  quantidade: number;
  dataRetirada: string;
  dataDevolucao: string | null;
  dataPrevisaoDevolucao: string | null;
  observacao: string | null;
  colaborador: { id: number; nome: string };
  registradoPor: { id: number; nome: string } | null;
  item: {
    id: number;
    codigo: string;
    nome: string;
    numeroPatrimonio: string | null;
    numeroCa?: string | null;
  };
}

@Injectable()
export class RetiradasKitService {
  private readonly logger = new Logger(RetiradasKitService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly listasCompras?: ListasComprasService,
  ) {}

  async listar(
    filtros: {
      colaboradorId?: number;
      tipo?: TipoItemKit;
      status?: StatusKit;
      origem?: OrigemRetirada | 'TODAS';
      dataInicio?: string;
      dataFim?: string;
    } = {},
  ): Promise<RegistroKitUnificado[]> {
    const origem = filtros.origem ?? 'KIT';

    const filtroData =
      filtros.dataInicio || filtros.dataFim
        ? {
            ...(filtros.dataInicio
              ? { gte: new Date(`${filtros.dataInicio}T00:00:00`) }
              : {}),
            ...(filtros.dataFim
              ? { lte: new Date(`${filtros.dataFim}T23:59:59.999`) }
              : {}),
          }
        : undefined;

    const whereEquipamento: Prisma.RetiradaEquipamentoWhereInput = {
      ...(filtros.colaboradorId
        ? { colaboradorId: filtros.colaboradorId }
        : {}),
      ...(filtros.status ? { status: filtros.status } : {}),
      ...(origem === 'KIT'
        ? { executucaoAtividadeId: null }
        : origem === 'OBRA'
          ? { executucaoAtividadeId: { not: null } }
          : {}),
      ...(filtroData ? { dataRetirada: filtroData } : {}),
    };

    const whereEpi: Prisma.EntregaEpiWhereInput = {
      ...(filtros.colaboradorId
        ? { colaboradorId: filtros.colaboradorId }
        : {}),
      ...(filtros.status ? { status: filtros.status } : {}),
      ...(origem === 'KIT'
        ? { executucaoAtividadeId: null, separacaoId: null }
        : origem === 'OBRA'
          ? {
              OR: [
                { executucaoAtividadeId: { not: null } },
                { separacaoId: { not: null } },
              ],
            }
          : {}),
      ...(filtroData ? { data: filtroData } : {}),
    };

    const [equipamentos, epis] = await Promise.all([
      filtros.tipo === 'EPI'
        ? Promise.resolve([])
        : this.prisma.retiradaEquipamento.findMany({
            where: whereEquipamento,
            include: {
              colaborador: { select: { id: true, nome: true } },
              registradoPor: { select: { id: true, nome: true } },
              equipamento: {
                select: {
                  id: true,
                  codigo: true,
                  descricao: true,
                  numeroPatrimonio: true,
                },
              },
            },
            orderBy: [{ dataRetirada: 'desc' }, { id: 'desc' }],
          }),
      filtros.tipo === 'EQUIPAMENTO'
        ? Promise.resolve([])
        : this.prisma.entregaEpi.findMany({
            where: whereEpi,
            include: {
              colaborador: { select: { id: true, nome: true } },
              registradoPor: { select: { id: true, nome: true } },
              epi: {
                select: {
                  id: true,
                  codigo: true,
                  nome: true,
                  numeroPatrimonio: true,
                  numeroCa: true,
                },
              },
            },
            orderBy: [{ data: 'desc' }, { id: 'desc' }],
          }),
    ]);

    const listaEquipamentos: RegistroKitUnificado[] = equipamentos.map((r) => ({
      id: r.id,
      chave: `EQUIPAMENTO-${r.id}`,
      tipo: 'EQUIPAMENTO',
      origem: r.executucaoAtividadeId ? 'OBRA' : 'KIT',
      status: r.status,
      quantidade: 1,
      dataRetirada: r.dataRetirada.toISOString(),
      dataDevolucao: r.dataDevolucao ? r.dataDevolucao.toISOString() : null,
      dataPrevisaoDevolucao: r.dataPrevisaoDevolucao
        ? r.dataPrevisaoDevolucao.toISOString()
        : null,
      observacao: r.observacao ?? null,
      colaborador: r.colaborador,
      registradoPor: r.registradoPor ?? null,
      item: {
        id: r.equipamento.id,
        codigo: r.equipamento.codigo,
        nome: r.equipamento.descricao,
        numeroPatrimonio: r.equipamento.numeroPatrimonio ?? null,
      },
    }));

    const listaEpis: RegistroKitUnificado[] = epis.map((e) => ({
      id: e.id,
      chave: `EPI-${e.id}`,
      tipo: 'EPI',
      origem: e.executucaoAtividadeId || e.separacaoId ? 'OBRA' : 'KIT',
      status: e.status,
      quantidade: Number(e.quantidade),
      dataRetirada: e.data.toISOString(),
      dataDevolucao: e.dataDevolucao ? e.dataDevolucao.toISOString() : null,
      dataPrevisaoDevolucao: null,
      observacao: e.observacao ?? null,
      colaborador: e.colaborador,
      registradoPor: e.registradoPor ?? null,
      item: {
        id: e.epi.id,
        codigo: e.epi.codigo,
        nome: e.epi.nome,
        numeroPatrimonio: e.epi.numeroPatrimonio ?? null,
        numeroCa: e.epi.numeroCa ?? null,
      },
    }));

    return [...listaEquipamentos, ...listaEpis].sort(
      (a, b) =>
        new Date(b.dataRetirada).getTime() - new Date(a.dataRetirada).getTime(),
    );
  }

  async resumoColaboradores(
    filtros: { origem?: OrigemRetirada | 'TODAS' } = {},
  ) {
    const registros = await this.listar({ origem: filtros.origem ?? 'KIT' });
    const mapa = new Map<
      number,
      {
        colaborador: { id: number; nome: string };
        equipamentosEmUso: number;
        episEmUso: number;
        quantidadeEpisEmUso: number;
        totalDevolvidos: number;
        totalPerdidos: number;
        ultimaRetirada: string | null;
      }
    >();

    for (const r of registros) {
      const atual = mapa.get(r.colaborador.id) ?? {
        colaborador: r.colaborador,
        equipamentosEmUso: 0,
        episEmUso: 0,
        quantidadeEpisEmUso: 0,
        totalDevolvidos: 0,
        totalPerdidos: 0,
        ultimaRetirada: null,
      };
      if (r.status === 'EM_USO') {
        if (r.tipo === 'EQUIPAMENTO') atual.equipamentosEmUso += 1;
        else {
          atual.episEmUso += 1;
          atual.quantidadeEpisEmUso += r.quantidade;
        }
      } else if (r.status === 'DEVOLVIDO') {
        atual.totalDevolvidos += 1;
      } else if (r.status === 'PERDIDO') {
        atual.totalPerdidos += 1;
      }
      if (
        !atual.ultimaRetirada ||
        new Date(r.dataRetirada) > new Date(atual.ultimaRetirada)
      ) {
        atual.ultimaRetirada = r.dataRetirada;
      }
      mapa.set(r.colaborador.id, atual);
    }

    return Array.from(mapa.values()).sort((a, b) =>
      a.colaborador.nome.localeCompare(b.colaborador.nome, 'pt-BR'),
    );
  }

  async registrar(dados: RegistrarRetiradaKitInput) {
    if (!dados.colaboradorId) {
      throw new AppError(400, 'Colaborador é obrigatório');
    }
    if (!Array.isArray(dados.itens) || dados.itens.length === 0) {
      throw new AppError(400, 'Selecione ao menos um equipamento ou EPI');
    }

    const colaborador = await this.prisma.user.findUnique({
      where: { id: dados.colaboradorId },
      select: { id: true, nome: true, ativo: true },
    });
    if (!colaborador) {
      throw new NotFoundException(
        `Colaborador ${dados.colaboradorId} não encontrado`,
      );
    }
    if (!colaborador.ativo) {
      throw new AppError(409, `Colaborador "${colaborador.nome}" está inativo`);
    }

    const dataRetirada = dados.dataRetirada
      ? new Date(dados.dataRetirada)
      : new Date();
    if (Number.isNaN(dataRetirada.getTime())) {
      throw new AppError(400, 'Data da retirada inválida');
    }

    const epiIdsNotificados: number[] = [];
    const equipIdsNotificados: number[] = [];

    const criados = await this.prisma.$transaction(async (tx) => {
      const resultados: Array<{ tipo: TipoItemKit; id: number }> = [];
      const equipamentosVistos = new Set<number>();

      for (const item of dados.itens) {
        if (item.tipo === 'EQUIPAMENTO') {
          if (!item.equipamentoId) {
            throw new AppError(400, 'equipamentoId é obrigatório');
          }
          if (equipamentosVistos.has(item.equipamentoId)) {
            throw new AppError(
              400,
              `Equipamento #${item.equipamentoId} informado mais de uma vez na mesma retirada`,
            );
          }
          equipamentosVistos.add(item.equipamentoId);

          const equip = await tx.equipamento.findUnique({
            where: { id: item.equipamentoId },
            select: {
              id: true,
              descricao: true,
              ativo: true,
              podeComporKit: true,
            },
          });
          if (!equip) {
            throw new NotFoundException(
              `Equipamento ${item.equipamentoId} não encontrado`,
            );
          }
          if (!equip.ativo) {
            throw new AppError(
              409,
              `Equipamento "${equip.descricao}" está inativo`,
            );
          }
          if (!equip.podeComporKit) {
            throw new AppError(
              409,
              `Equipamento "${equip.descricao}" não está habilitado para compor kit de colaborador`,
            );
          }

          const emUso = await tx.retiradaEquipamento.findFirst({
            where: { equipamentoId: item.equipamentoId, status: 'EM_USO' },
            select: { id: true, colaborador: { select: { nome: true } } },
          });
          if (emUso) {
            throw new AppError(
              409,
              `Equipamento "${equip.descricao}" já está em uso com ${emUso.colaborador.nome}`,
            );
          }

          const dataPrev = item.dataPrevisaoDevolucao
            ? new Date(item.dataPrevisaoDevolucao)
            : null;
          if (dataPrev && Number.isNaN(dataPrev.getTime())) {
            throw new AppError(400, 'Data de previsão de devolução inválida');
          }

          const retirada = await tx.retiradaEquipamento.create({
            data: {
              equipamentoId: item.equipamentoId,
              colaboradorId: dados.colaboradorId,
              dataRetirada,
              dataPrevisaoDevolucao: dataPrev,
              observacao: dados.observacao ?? null,
              registradoPorId: dados.registradoPorId,
              status: 'EM_USO',
            },
          });
          resultados.push({ tipo: 'EQUIPAMENTO', id: retirada.id });
          equipIdsNotificados.push(item.equipamentoId);
        } else if (item.tipo === 'EPI') {
          if (!item.epiId) {
            throw new AppError(400, 'epiId é obrigatório');
          }
          const qtd = Number(item.quantidade ?? 1);
          if (!Number.isFinite(qtd) || qtd <= 0) {
            throw new AppError(
              400,
              'Quantidade do EPI deve ser maior que zero',
            );
          }

          const epi = await tx.epi.findUnique({
            where: { id: item.epiId },
            select: { id: true, nome: true, ativo: true },
          });
          if (!epi) {
            throw new NotFoundException(`EPI ${item.epiId} não encontrado`);
          }
          if (!epi.ativo) {
            throw new AppError(409, `EPI "${epi.nome}" está inativo`);
          }

          const entrega = await tx.entregaEpi.create({
            data: {
              epiId: item.epiId,
              colaboradorId: dados.colaboradorId,
              quantidade: qtd,
              data: dataRetirada,
              observacao: dados.observacao ?? null,
              registradoPorId: dados.registradoPorId,
              status: 'EM_USO',
            },
          });
          resultados.push({ tipo: 'EPI', id: entrega.id });
          epiIdsNotificados.push(item.epiId);
        } else {
          throw new AppError(400, 'Tipo de item inválido para kit');
        }
      }

      return resultados;
    });

    for (const epiId of epiIdsNotificados) {
      await this.verificarAlertaEstoque({
        epiId,
        equipamentoId: null,
        usuarioId: dados.registradoPorId,
      });
    }
    for (const equipamentoId of equipIdsNotificados) {
      await this.verificarAlertaEstoque({
        epiId: null,
        equipamentoId,
        usuarioId: dados.registradoPorId,
      });
    }

    return { criados, total: criados.length };
  }

  async registrarDevolucao(
    tipo: 'equipamento' | 'epi',
    id: number,
    dados: {
      status?: 'DEVOLVIDO' | 'PERDIDO';
      dataDevolucao?: string;
      observacao?: string;
    },
  ) {
    const statusFinal = dados.status ?? 'DEVOLVIDO';
    if (statusFinal !== 'DEVOLVIDO' && statusFinal !== 'PERDIDO') {
      throw new AppError(
        400,
        'Status de devolução deve ser DEVOLVIDO ou PERDIDO',
      );
    }

    const dataDev = dados.dataDevolucao
      ? new Date(dados.dataDevolucao)
      : new Date();
    if (Number.isNaN(dataDev.getTime())) {
      throw new AppError(400, 'Data de devolução inválida');
    }

    if (tipo === 'equipamento') {
      const atual = await this.prisma.retiradaEquipamento.findUnique({
        where: { id },
      });
      if (!atual) {
        throw new NotFoundException(
          `Retirada de equipamento ${id} não encontrada`,
        );
      }
      if (atual.status !== 'EM_USO') {
        throw new AppError(
          409,
          `Retirada já finalizada com status ${atual.status}`,
        );
      }
      return this.prisma.retiradaEquipamento.update({
        where: { id },
        data: {
          status: statusFinal,
          dataDevolucao: dataDev,
          observacao: dados.observacao ?? atual.observacao,
        },
      });
    }

    const atualEpi = await this.prisma.entregaEpi.findUnique({
      where: { id },
    });
    if (!atualEpi) {
      throw new NotFoundException(`Entrega de EPI ${id} não encontrada`);
    }
    if (atualEpi.status !== 'EM_USO') {
      throw new AppError(
        409,
        `Entrega de EPI já finalizada com status ${atualEpi.status}`,
      );
    }
    return this.prisma.entregaEpi.update({
      where: { id },
      data: {
        status: statusFinal,
        dataDevolucao: dataDev,
        observacao: dados.observacao ?? atualEpi.observacao,
      },
    });
  }

  private async verificarAlertaEstoque(dados: {
    epiId: number | null;
    equipamentoId: number | null;
    usuarioId: number;
  }): Promise<void> {
    if (!this.listasCompras) return;
    try {
      if (dados.epiId) {
        const epi = await this.prisma.epi.findUnique({
          where: { id: dados.epiId },
          select: {
            quantidadeMinima: true,
            revendedorId: true,
            custoUnitario: true,
          },
        });
        if (!epi || epi.quantidadeMinima == null) return;
        const minima = Number(epi.quantidadeMinima);
        const [conferido, emUso] = await Promise.all([
          this.prisma.listaCompraItem.aggregate({
            where: { epiId: dados.epiId, status: 'CONFERIDO' },
            _sum: { quantidade: true },
          }),
          this.prisma.entregaEpi.aggregate({
            where: { epiId: dados.epiId, status: 'EM_USO' },
            _sum: { quantidade: true },
          }),
        ]);
        const saldoVirtual =
          minima +
          Number(conferido._sum.quantidade ?? 0) -
          Number(emUso._sum.quantidade ?? 0);
        await this.listasCompras.verificarEstoqueMinimo({
          tipo: 'EPI',
          epiId: dados.epiId,
          quantidadeMinima: minima,
          saldoAtual: saldoVirtual,
          usuarioId: dados.usuarioId,
          revendedorId: epi.revendedorId ?? undefined,
        });
      }

      if (dados.equipamentoId) {
        const equipamento = await this.prisma.equipamento.findUnique({
          where: { id: dados.equipamentoId },
          select: {
            modelo: true,
            ativo: true,
            quantidadeMinima: true,
            revendedorId: true,
            custoUnitario: true,
          },
        });
        if (!equipamento) return;
        const modeloNorm = equipamento.modelo
          ? normalize(equipamento.modelo)
          : '';
        if (!modeloNorm) {
          const emUso = await this.prisma.retiradaEquipamento.count({
            where: { equipamentoId: dados.equipamentoId, status: 'EM_USO' },
          });
          await this.listasCompras.verificarEstoqueMinimo({
            tipo: 'EQUIPAMENTO',
            equipamentoId: dados.equipamentoId,
            quantidadeMinima: Number(equipamento.quantidadeMinima ?? 0),
            saldoAtual: (equipamento.ativo ? 1 : 0) - emUso,
            usuarioId: dados.usuarioId,
            revendedorId: equipamento.revendedorId ?? undefined,
          });
          return;
        }
        const todos = await this.prisma.equipamento.findMany({
          where: { ativo: true },
          select: {
            id: true,
            modelo: true,
            quantidadeMinima: true,
            revendedorId: true,
            custoUnitario: true,
          },
        });
        const doGrupo = todos.filter(
          (e) => e.modelo && normalize(e.modelo) === modeloNorm,
        );
        const ids = doGrupo.map((e) => e.id);
        const minima = Math.max(
          0,
          ...doGrupo.map((e) => Number(e.quantidadeMinima ?? 0)),
        );
        const emUso =
          ids.length > 0
            ? await this.prisma.retiradaEquipamento.count({
                where: { equipamentoId: { in: ids }, status: 'EM_USO' },
              })
            : 0;
        await this.listasCompras.verificarEstoqueMinimo({
          tipo: 'EQUIPAMENTO',
          equipamentoId: ids[0] ?? dados.equipamentoId,
          quantidadeMinima: minima,
          saldoAtual: ids.length - emUso,
          usuarioId: dados.usuarioId,
          revendedorId:
            doGrupo[0]?.revendedorId ?? equipamento.revendedorId ?? undefined,
        });
      }
    } catch (err) {
      this.logger.warn(
        `Falha ao verificar estoque mínimo pós-retirada de kit: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
