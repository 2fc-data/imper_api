import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Injectable } from '@nestjs/common';
import { Prisma, StatusObra } from '@prisma/client';
import { decorarAtividades, janelaEtapa } from '../lib/cronograma.js';
import { AppError } from '../lib/errors.js';
import { notificarUsuarios } from '../lib/notificacao.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  AtualizarAtividadeObraInput,
  AtualizarEtapaInput,
  AtualizarObraInput,
  CriarAditivoInput,
  CriarAtividadeInput,
  CriarEtapaInput,
  ListarObrasQueryInput,
  ResponderRevisaoInput,
  SalvarCronogramaInput,
} from './dto/obras.dto.js';

interface ViewerObra {
  userId?: number;
  papeis?: string[];
}

@Injectable()
export class ObrasService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(query: ListarObrasQueryInput) {
    const where: Prisma.ObraWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.clienteId) where.userId = query.clienteId;
    if (query.busca) {
      where.OR = [
        { codigo: { contains: query.busca } },
        { observacoes: { contains: query.busca } },
        { user: { nome: { contains: query.busca } } },
      ];
    }

    const obras = await this.prisma.obra.findMany({
      where,
      include: {
        user: { select: { id: true, nome: true, email: true, telefone: true } },
        endereco: {
          select: {
            logradouro: true,
            numero: true,
            bairro: true,
            cidade: true,
          },
        },
        aprovadoPor: { select: { id: true, nome: true } },
        _count: { select: { aditivos: true, etapas: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return { obras };
  }

  // New method: list obras with status EM_ANDAMENTO
  async listarEmAndamento() {
    const obras = await this.prisma.obra.findMany({
      where: { status: StatusObra.EM_EXECUCAO },
      include: {
        user: { select: { id: true, nome: true } },
        endereco: { select: { cidade: true, estado: true } },
        _count: { select: { etapas: true, aditivos: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return { obras };
  }

  async detalhar(id: number, viewer?: ViewerObra) {
    const obra = await this.prisma.obra.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, nome: true, email: true, telefone: true } },
        endereco: true,
        atendimento: true,
        aprovadoPor: { select: { id: true, nome: true } },
        imagens: { orderBy: { ordem: 'asc' } },
        orcamento: {
          select: {
            id: true,
            codigo: true,
            valorTotal: true,
            atividades: {
              orderBy: { ordem: 'asc' },
              include: { materiais: { include: { material: true } } },
            },
          },
        },
        etapas: {
          orderBy: { ordem: 'asc' },
          include: {
            atividades: {
              orderBy: { ordem: 'asc' },
              include: {
                materiais: { include: { material: true } },
                subServico: true,
                verbo: true,
                objeto: true,
                local: true,
                caracteristica: true,
                execucoes: {
                  orderBy: { criadoEm: 'desc' },
                  include: {
                    checklist: true,
                    separacoes: { include: { itens: true } },
                  },
                },
                avaliacoesColaborador: {
                  include: {
                    colaborador: { select: { id: true, nome: true } },
                  },
                },
              },
            },
          },
        },
        aditivos: {
          orderBy: { createdAt: 'desc' },
          include: {
            itens: {
              include: {
                servicoItem: true,
                unidade: true,
                material: {
                  select: { id: true, nome: true, unidadeId: true },
                },
                epi: {
                  select: { id: true, nome: true, unidadeMedidaId: true },
                },
              },
            },
          },
        },
      },
    });

    if (!obra) throw new AppError(404, 'Obra não encontrada');

    // Filtro de visibilidade das avaliações por papel é intencional e segue o
    // spec docs/superpowers/specs/2026-11-28-cronograma-atividades-avaliacoes-revisao-design.md:
    // Cliente vê apenas as próprias avaliações; Supervisor nunca vê as
    // avaliações de colaborador (nem o resumo); Admin vê tudo + média por obra.
    const papeis = viewer?.papeis ?? [];
    const somenteSupervisor =
      papeis.length > 0 &&
      papeis.every((p) => p === 'SUPERVISOR' || p === 'SUPERVISOR OBRAS');
    const cliente =
      viewer?.userId !== undefined &&
      papeis.length > 0 &&
      papeis.every((p) => p === 'CLIENTE');

    const agora = new Date();
    const etapas = obra.etapas.map((etapa) => {
      const atividades = decorarAtividades(
        etapa.atividades.map((atividade) => {
          const { avaliacoesColaborador, ...resto } = atividade;
          if (somenteSupervisor) return resto;
          const visiveis = cliente
            ? avaliacoesColaborador.filter(
                (a) => a.criadoPorId === viewer?.userId,
              )
            : avaliacoesColaborador;
          return { ...resto, avaliacoesColaborador: visiveis };
        }),
        agora,
      );
      return { ...etapa, janela: janelaEtapa(atividades), atividades };
    });

    let avaliacoesColaboradorResumo:
      | Array<{
          colaboradorId: number;
          nome: string;
          media: number;
          total: number;
        }>
      | undefined;

    if (!cliente && !somenteSupervisor) {
      const acumulado = new Map<
        number,
        { colaboradorId: number; nome: string; soma: number; total: number }
      >();
      for (const etapa of obra.etapas) {
        for (const atividade of etapa.atividades) {
          for (const avaliacao of atividade.avaliacoesColaborador) {
            const atual = acumulado.get(avaliacao.colaboradorId) ?? {
              colaboradorId: avaliacao.colaboradorId,
              nome: avaliacao.colaborador.nome,
              soma: 0,
              total: 0,
            };
            atual.soma += avaliacao.nota;
            atual.total += 1;
            acumulado.set(avaliacao.colaboradorId, atual);
          }
        }
      }
      avaliacoesColaboradorResumo = [...acumulado.values()].map((item) => ({
        colaboradorId: item.colaboradorId,
        nome: item.nome,
        media: Number((item.soma / item.total).toFixed(2)),
        total: item.total,
      }));
    }

    return {
      obra: {
        ...obra,
        etapas,
        ...(avaliacoesColaboradorResumo ? { avaliacoesColaboradorResumo } : {}),
      },
    };
  }

  async detalharParaCliente(clienteId: number, id: number) {
    const { obra } = await this.detalhar(id, {
      userId: clienteId,
      papeis: ['CLIENTE'],
    });
    if (obra.userId !== clienteId) {
      throw new AppError(403, 'Acesso negado a esta obra');
    }
    return { obra };
  }

  async listarDoCliente(clienteId: number) {
    return this.listar({ clienteId });
  }

  async atualizar(id: number, data: AtualizarObraInput) {
    const obra = await this.prisma.obra.findUnique({ where: { id } });
    if (!obra) throw new AppError(404, 'Obra não encontrada');

    const atualizada = await this.prisma.obra.update({
      where: { id },
      data,
    });
    return { obra: atualizada };
  }

  async concluir(id: number, userId: number) {
    const obra = await this.prisma.obra.findUnique({
      where: { id },
      include: {
        etapas: {
          include: {
            atividades: {
              include: { execucoes: { select: { id: true, status: true } } },
            },
          },
        },
      },
    });
    if (!obra) throw new AppError(404, 'Obra não encontrada');
    if (obra.status === 'CONCLUIDA' || obra.status === 'CANCELADA') {
      throw new AppError(409, 'Obra já está encerrada');
    }

    const execucoes = obra.etapas.flatMap((e) =>
      e.atividades.flatMap((a) => a.execucoes),
    );
    const pendentes = execucoes.filter(
      (ex) => ex.status !== 'CONCLUIDA' && ex.status !== 'CANCELADA',
    );
    if (pendentes.length > 0) {
      throw new AppError(
        409,
        `Existem ${pendentes.length} execuções pendentes de conclusão nesta Obra`,
      );
    }

    const obraConcluida = await this.prisma.obra.update({
      where: { id },
      data: {
        status: 'CONCLUIDA',
      },
    });

    return { obra: obraConcluida };
  }

  async obterComparacao(id: number) {
    const { obra } = await this.detalhar(id);

    const baseline = obra.orcamento?.atividades ?? [];
    const mestre = obra.etapas.flatMap((e) => e.atividades);
    const aditivosAprovados = obra.aditivos.filter(
      (a) => a.status === 'APROVADO',
    );

    return {
      obraId: obra.id,
      codigo: obra.codigo,
      valorContratado: obra.valorContratado,
      baseline,
      mestre,
      aditivos: aditivosAprovados,
    };
  }

  async criarEtapa(obraId: number, dto: CriarEtapaInput) {
    const obra = await this.prisma.obra.findUnique({ where: { id: obraId } });
    if (!obra) throw new AppError(404, 'Obra não encontrada');

    const ultimaOrdem = await this.prisma.obraEtapa.findFirst({
      where: { obraId },
      orderBy: { ordem: 'desc' },
      select: { ordem: true },
    });

    const etapa = await this.prisma.obraEtapa.create({
      data: {
        obraId,
        etapaId: dto.etapaId,
        nome: dto.nome,
        ordem: (ultimaOrdem?.ordem ?? 0) + 1,
      },
    });

    return { etapa };
  }

  async atualizarEtapa(
    obraId: number,
    etapaId: number,
    dto: AtualizarEtapaInput,
  ) {
    const etapa = await this.prisma.obraEtapa.findFirst({
      where: { id: etapaId, obraId },
    });
    if (!etapa) throw new AppError(404, 'Etapa da obra não encontrada');

    const atualizada = await this.prisma.obraEtapa.update({
      where: { id: etapaId },
      data: dto,
    });

    return { etapa: atualizada };
  }

  async excluirEtapa(obraId: number, etapaId: number) {
    const etapa = await this.prisma.obraEtapa.findFirst({
      where: { id: etapaId, obraId },
      include: {
        atividades: {
          include: { execucoes: { select: { id: true } } },
        },
      },
    });
    if (!etapa) throw new AppError(404, 'Etapa da obra não encontrada');

    const comExecucao = etapa.atividades.some((a) => a.execucoes.length > 0);
    if (comExecucao) {
      throw new AppError(
        409,
        'Etapa possui execuções vinculadas e não pode ser excluída',
      );
    }

    await this.prisma.obraEtapa.delete({ where: { id: etapaId } });
    return { ok: true };
  }

  async criarAtividade(obraId: number, dto: CriarAtividadeInput) {
    const etapa = await this.prisma.obraEtapa.findFirst({
      where: { id: dto.obraEtapaId, obraId },
    });
    if (!etapa) throw new AppError(404, 'Etapa da obra não encontrada');

    const ultimaOrdem = await this.prisma.obraAtividade.findFirst({
      where: { obraEtapaId: dto.obraEtapaId },
      orderBy: { ordem: 'desc' },
      select: { ordem: true },
    });

    return this.prisma.$transaction(async (tx) => {
      const atividade = await tx.obraAtividade.create({
        data: {
          obraEtapaId: dto.obraEtapaId,
          subServicoId: dto.subServicoId,
          descricao: dto.descricao,
          verboId: dto.verboId,
          objetoId: dto.objetoId,
          localId: dto.localId ?? null,
          caracteristicaId: dto.caracteristicaId ?? null,
          unidadeId: dto.unidadeId ?? null,
          quantidade: dto.quantidade ?? null,
          areaM2: dto.areaM2 ?? null,
          moValorHora: dto.moValorHora ?? null,
          moPessoas: dto.moPessoas ?? null,
          moHoras: dto.moHoras ?? null,
          moValorTotal: dto.moValorTotal ?? 0,
          materiaisValor: dto.materiaisValor ?? 0,
          linhaValorTotal: dto.linhaValorTotal ?? 0,
          ordem: dto.ordem ?? (ultimaOrdem?.ordem ?? 0) + 1,
        },
      });

      if (dto.materiais && dto.materiais.length > 0) {
        for (const mat of dto.materiais) {
          await tx.obraAtividadeMaterial.create({
            data: {
              obraAtividadeId: atividade.id,
              materialId: mat.materialId,
              quantidade: mat.quantidade,
              custoUnitario: mat.custoUnitario ?? 0,
            },
          });
        }
      }

      return { atividade };
    });
  }

  async syncAtividadeObra(
    obraId: number,
    atividadeId: string,
    dto: AtualizarAtividadeObraInput,
  ) {
    const atividade = await this.prisma.obraAtividade.findFirst({
      where: { id: atividadeId, obraEtapa: { obraId } },
    });
    if (!atividade) throw new AppError(404, 'Atividade da obra não encontrada');

    if (atividade.updatedAt.toISOString() !== dto.updatedAt) {
      throw new AppError(
        409,
        'CONFLITO_EDICAO: a atividade foi modificada por outro usuário',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.obraAtividade.update({
        where: { id: atividadeId },
        data: {
          descricao: dto.descricao ?? undefined,
          quantidade: dto.quantidade ?? undefined,
          areaM2: dto.areaM2 ?? undefined,
          moValorHora: dto.moValorHora ?? undefined,
          moPessoas: dto.moPessoas ?? undefined,
          moHoras: dto.moHoras ?? undefined,
        },
      });

      if (dto.materiais) {
        await tx.obraAtividadeMaterial.deleteMany({
          where: { obraAtividadeId: atividadeId },
        });
        for (const m of dto.materiais) {
          await tx.obraAtividadeMaterial.create({
            data: {
              obraAtividadeId: atividadeId,
              materialId: m.materialId,
              quantidade: m.quantidade,
              custoUnitario: m.custoUnitario ?? 0,
            },
          });
        }
      }

      return { atividade: updated };
    });
  }

  async criarAditivo(obraId: number, dto: CriarAditivoInput) {
    const obra = await this.prisma.obra.findUnique({ where: { id: obraId } });
    if (!obra) throw new AppError(404, 'Obra não encontrada');
    if (obra.status === 'CONCLUIDA' || obra.status === 'CANCELADA') {
      throw new AppError(
        409,
        'Não é possível adicionar aditivos a uma obra encerrada',
      );
    }

    const itens = dto.itens ?? [];
    const itensData = await this.prepararItensAditivo(itens);
    const somaItens = itensData.reduce(
      (total, item) => total + Number(item.valorTotal),
      0,
    );
    // Valor do aditivo = soma dos itens; sem itens precificados, cai no dto.valor
    const valor = somaItens > 0 ? somaItens : (dto.valor ?? 0);

    return this.prisma.$transaction(async (tx) => {
      const aditivo = await tx.aditivoObra.create({
        data: {
          obraId,
          descricao: dto.descricao,
          valor,
          status: 'PENDENTE',
        },
      });

      if (itensData.length > 0) {
        await tx.aditivoObraItem.createMany({
          data: itensData.map((item) => ({ ...item, aditivoId: aditivo.id })),
        });
      }

      const completo = await tx.aditivoObra.findUnique({
        where: { id: aditivo.id },
        include: {
          itens: {
            include: {
              servicoItem: true,
              unidade: true,
              material: { select: { id: true, nome: true, unidadeId: true } },
              epi: { select: { id: true, nome: true, unidadeMedidaId: true } },
            },
          },
        },
      });

      return { aditivo: completo ?? aditivo };
    });
  }

  /** Resolve tipo, unidade e nome dos itens de aditivo a partir do catálogo. */
  private async prepararItensAditivo(itens: CriarAditivoInput['itens']) {
    const lista = itens ?? [];
    const materialIds = [
      ...new Set([
        ...lista.map((i) => i.materialId).filter((id): id is number => !!id),
        ...lista.flatMap((i) => (i.materiais ?? []).map((m) => m.materialId)),
      ]),
    ];
    const epiIds = [
      ...new Set([
        ...lista.map((i) => i.epiId).filter((id): id is number => !!id),
        ...lista.flatMap((i) => (i.epis ?? []).map((e) => e.epiId)),
      ]),
    ];

    const [materiais, epis] = await Promise.all([
      materialIds.length > 0
        ? this.prisma.material.findMany({
            where: { id: { in: materialIds } },
            select: {
              id: true,
              nome: true,
              unidadeId: true,
              custoUnitario: true,
            },
          })
        : Promise.resolve([]),
      epiIds.length > 0
        ? this.prisma.epi.findMany({
            where: { id: { in: epiIds } },
            select: {
              id: true,
              nome: true,
              unidadeMedidaId: true,
              custoUnitario: true,
            },
          })
        : Promise.resolve([]),
    ]);

    const unidadePorMaterial = new Map(
      materiais.map((m) => [m.id, m.unidadeId]),
    );
    const unidadePorEpi = new Map(epis.map((e) => [e.id, e.unidadeMedidaId]));
    const nomePorMaterial = new Map(materiais.map((m) => [m.id, m.nome]));
    const nomePorEpi = new Map(epis.map((e) => [e.id, e.nome]));
    const custoPorMaterial = new Map(
      materiais.map((m) => [m.id, Number(m.custoUnitario ?? 0)]),
    );
    const custoPorEpi = new Map(
      epis.map((e) => [e.id, Number(e.custoUnitario ?? 0)]),
    );

    const idsMaterialInvalidos = materialIds.filter(
      (id) => !nomePorMaterial.has(id),
    );
    const idsEpiInvalidos = epiIds.filter((id) => !nomePorEpi.has(id));
    if (idsMaterialInvalidos.length > 0 || idsEpiInvalidos.length > 0) {
      throw new AppError(400, 'Material ou EPI informado não existe');
    }

    return lista.map((item) => {
      const tipo =
        item.tipo ??
        (item.materialId ? 'MATERIAL' : item.epiId ? 'EPI' : 'SERVICO');
      const quantidade = item.quantidade ?? 1;
      const arred = (v: number) => Math.round(v * 100) / 100;

      if (item.acrescimo === 'prestadorTerceirizado') {
        const dias = item.quantidadeDias ?? quantidade;
        const diaria = item.valorDiaria ?? item.valorUnitario ?? 0;
        const valorTotal =
          item.valorTotal != null && item.valorTotal > 0
            ? arred(item.valorTotal)
            : arred(dias * diaria);
        const nomeBase =
          item.nome?.trim() ||
          (item.prestadorNome?.trim()
            ? `Locação / Serviço — ${item.prestadorNome.trim()}`
            : 'Serviço / Locação Terceirizada');

        return {
          servicoItemId: null,
          materialId: null,
          epiId: null,
          obraAtividadeId: null,
          nome: nomeBase.slice(0, 150),
          tipo: 'EQUIPAMENTO' as const,
          quantidade: dias,
          valorUnitario: arred(diaria),
          valorTotal,
          unidadeId: item.unidadeId ?? null,
          detalhesJson: {
            prestadorNome: item.prestadorNome?.trim() ?? null,
            prestadorFone: item.prestadorFone?.trim() || null,
            prestadorCep: item.prestadorCep?.trim() || null,
            dataLocacao: item.dataLocacao ?? null,
            dataDevolucao: item.dataDevolucao ?? null,
            quantidadeDias: dias,
            valorDiaria: arred(diaria),
          } satisfies Prisma.InputJsonValue,
        };
      }

      if (item.acrescimo === 'novaAtividade') {
        const moValorHora = item.moValorHora ?? 0;
        const moPessoas = item.moPessoas ?? 1;
        const moHoras = item.moHoras ?? 0;
        const moValorTotal = arred(moValorHora * moPessoas * moHoras);

        const matsResolvidos = (item.materiais ?? []).map((m) => ({
          materialId: m.materialId,
          quantidade: m.quantidade,
          custoUnitario:
            m.custoUnitario ?? custoPorMaterial.get(m.materialId) ?? 0,
        }));
        const episResolvidos = (item.epis ?? []).map((e) => ({
          epiId: e.epiId,
          quantidade: e.quantidade,
          custoUnitario: e.custoUnitario ?? custoPorEpi.get(e.epiId) ?? 0,
        }));
        const materiaisValor = arred(
          matsResolvidos.reduce(
            (s, m) => s + m.quantidade * m.custoUnitario,
            0,
          ),
        );
        const episValor = arred(
          episResolvidos.reduce(
            (s, e) => s + e.quantidade * e.custoUnitario,
            0,
          ),
        );
        const totalCalc = arred(moValorTotal + materiaisValor + episValor);
        const valorTotal =
          item.valorTotal != null && item.valorTotal > 0
            ? item.valorTotal
            : totalCalc;
        const valorUnitario =
          quantidade > 0 ? arred(valorTotal / quantidade) : valorTotal;

        return {
          servicoItemId: null,
          materialId: null,
          epiId: null,
          obraAtividadeId: null,
          nome: (item.nome?.trim() || 'Nova atividade do aditivo').slice(
            0,
            150,
          ),
          tipo: 'SERVICO' as const,
          quantidade,
          valorUnitario,
          valorTotal,
          unidadeId: item.unidadeId ?? null,
          detalhesJson: {
            etapaId: item.etapaId ?? null,
            subServicoId: item.subServicoId ?? null,
            verboId: item.verboId ?? null,
            objetoId: item.objetoId ?? null,
            localId: item.localId ?? null,
            caracteristicaId: item.caracteristicaId ?? null,
            areaM2: item.areaM2 ?? null,
            areaUnidade: item.areaUnidade ?? null,
            moValorHora,
            moPessoas,
            moHoras,
            moValorTotal,
            materiaisValor,
            episValor,
            materiais: matsResolvidos,
            epis: episResolvidos,
          } satisfies Prisma.InputJsonValue,
        };
      }

      const valorUnitario =
        item.valorUnitario ??
        (item.materialId
          ? (custoPorMaterial.get(item.materialId) ?? 0)
          : item.epiId
            ? (custoPorEpi.get(item.epiId) ?? 0)
            : 0);
      const valorTotal = item.valorTotal ?? arred(quantidade * valorUnitario);
      const unidadeId =
        item.unidadeId ??
        (item.materialId
          ? (unidadePorMaterial.get(item.materialId) ?? null)
          : item.epiId
            ? (unidadePorEpi.get(item.epiId) ?? null)
            : null);
      const nome =
        item.nome ??
        (item.materialId
          ? nomePorMaterial.get(item.materialId)
          : item.epiId
            ? nomePorEpi.get(item.epiId)
            : undefined) ??
        'Item do aditivo';

      return {
        servicoItemId: null,
        materialId: item.materialId ?? null,
        epiId: item.epiId ?? null,
        obraAtividadeId: item.obraAtividadeId ?? null,
        nome: nome.slice(0, 150),
        tipo,
        quantidade,
        valorUnitario,
        valorTotal,
        unidadeId,
        detalhesJson: Prisma.DbNull,
      };
    });
  }

  async aprovarAditivo(aditivoId: number, userId: number) {
    const aditivo = await this.prisma.aditivoObra.findUnique({
      where: { id: aditivoId },
      include: {
        obra: true,
        itens: true,
      },
    });
    if (!aditivo) throw new AppError(404, 'Aditivo não encontrado');
    if (aditivo.status !== 'PENDENTE') {
      throw new AppError(409, 'Aditivo já foi processado');
    }

    return this.prisma.$transaction(async (tx) => {
      const reservado = await tx.aditivoObra.updateMany({
        where: { id: aditivoId, status: 'PENDENTE' },
        data: {
          status: 'APROVADO',
          aprovadoPorId: userId,
          aprovadoEm: new Date(),
        },
      });
      if (reservado.count !== 1) {
        throw new AppError(409, 'Aditivo já foi processado');
      }

      const aprovado = await tx.aditivoObra.findUnique({
        where: { id: aditivoId },
        include: { obra: true, itens: true },
      });
      if (!aprovado) throw new AppError(404, 'Aditivo não encontrado');

      await tx.obra.update({
        where: { id: aditivo.obraId },
        data: { valorContratado: { increment: aditivo.valor } },
      });

      await this.aplicarItensAditivoNaObra(
        tx,
        aditivo.obraId,
        aditivo.id,
        aditivo.itens ?? [],
      );

      return { aditivo: aprovado };
    });
  }

  private async aplicarItensAditivoNaObra(
    tx: Prisma.TransactionClient,
    obraId: number,
    aditivoId: number,
    itens: Array<{
      tipo: string;
      nome: string;
      materialId: number | null;
      epiId: number | null;
      obraAtividadeId: string | null;
      unidadeId: number | null;
      quantidade: Prisma.Decimal;
      valorUnitario: Prisma.Decimal;
      valorTotal: Prisma.Decimal;
      detalhesJson: Prisma.JsonValue | null;
    }>,
  ) {
    for (const item of itens) {
      const detalhes =
        item.detalhesJson && typeof item.detalhesJson === 'object'
          ? (item.detalhesJson as Record<string, unknown>)
          : null;

      if (
        item.tipo === 'SERVICO' &&
        detalhes &&
        typeof detalhes.etapaId === 'number' &&
        typeof detalhes.subServicoId === 'number' &&
        typeof detalhes.verboId === 'number' &&
        typeof detalhes.objetoId === 'number'
      ) {
        let obraEtapa = await tx.obraEtapa.findFirst({
          where: { obraId, etapaId: detalhes.etapaId },
        });
        if (!obraEtapa) {
          const etapaCat = await tx.etapa.findUnique({
            where: { id: detalhes.etapaId },
            select: { nome: true },
          });
          const ultimaEtapa = await tx.obraEtapa.findFirst({
            where: { obraId },
            orderBy: { ordem: 'desc' },
            select: { ordem: true },
          });
          obraEtapa = await tx.obraEtapa.create({
            data: {
              obraId,
              etapaId: detalhes.etapaId,
              nome: etapaCat?.nome ?? 'Etapa Aditiva',
              ordem: (ultimaEtapa?.ordem ?? 0) + 1,
            },
          });
        }

        const ultimaAtiv = await tx.obraAtividade.findFirst({
          where: { obraEtapaId: obraEtapa.id },
          orderBy: { ordem: 'desc' },
          select: { ordem: true },
        });

        const subExiste = await tx.subServico.findUnique({
          where: { id: detalhes.subServicoId },
          select: { id: true },
        });
        const subServicoIdFinal =
          subExiste?.id ??
          (
            await tx.subServico.findFirst({
              where: { etapaId: detalhes.etapaId },
              select: { id: true },
            })
          )?.id ??
          (await tx.subServico.findFirst({ select: { id: true } }))?.id ??
          detalhes.subServicoId;

        const atividade = await tx.obraAtividade.create({
          data: {
            obraEtapaId: obraEtapa.id,
            subServicoId: subServicoIdFinal,
            descricao: item.nome,
            verboId: detalhes.verboId,
            objetoId: detalhes.objetoId,
            localId:
              typeof detalhes.localId === 'number' ? detalhes.localId : null,
            caracteristicaId:
              typeof detalhes.caracteristicaId === 'number'
                ? detalhes.caracteristicaId
                : null,
            unidadeId: item.unidadeId,
            quantidade: item.quantidade,
            areaM2:
              typeof detalhes.areaM2 === 'number' ? detalhes.areaM2 : null,
            areaUnidade:
              typeof detalhes.areaUnidade === 'string'
                ? detalhes.areaUnidade
                : null,
            moValorHora:
              typeof detalhes.moValorHora === 'number'
                ? detalhes.moValorHora
                : null,
            moPessoas:
              typeof detalhes.moPessoas === 'number'
                ? detalhes.moPessoas
                : null,
            moHoras:
              typeof detalhes.moHoras === 'number' ? detalhes.moHoras : null,
            moValorTotal: Number(detalhes.moValorTotal ?? 0),
            materiaisValor: Number(detalhes.materiaisValor ?? 0),
            linhaValorTotal: Number(item.valorTotal),
            ordem: (ultimaAtiv?.ordem ?? 0) + 1,
            aditivoId,
          },
        });

        const mats = Array.isArray(detalhes.materiais)
          ? (detalhes.materiais as Array<{
              materialId: number;
              quantidade: number;
              custoUnitario: number;
            }>)
          : [];
        if (mats.length > 0) {
          await tx.obraAtividadeMaterial.createMany({
            data: mats.map((m) => ({
              obraAtividadeId: atividade.id,
              materialId: m.materialId,
              quantidade: m.quantidade,
              custoUnitario: m.custoUnitario,
            })),
          });
        }
      } else if (
        item.tipo === 'MATERIAL' &&
        item.materialId &&
        item.obraAtividadeId
      ) {
        await tx.obraAtividadeMaterial.create({
          data: {
            obraAtividadeId: item.obraAtividadeId,
            materialId: item.materialId,
            quantidade: Number(item.quantidade),
            custoUnitario: Number(item.valorUnitario),
          },
        });
        await tx.obraAtividade.update({
          where: { id: item.obraAtividadeId },
          data: {
            materiaisValor: { increment: Number(item.valorTotal) },
            linhaValorTotal: { increment: Number(item.valorTotal) },
          },
        });
      } else if (item.tipo === 'EPI' && item.obraAtividadeId) {
        await tx.obraAtividade.update({
          where: { id: item.obraAtividadeId },
          data: {
            linhaValorTotal: { increment: Number(item.valorTotal) },
          },
        });
      }
    }
  }

  async recusarAditivo(aditivoId: number, userId: number) {
    const aditivo = await this.prisma.aditivoObra.findUnique({
      where: { id: aditivoId },
    });
    if (!aditivo) throw new AppError(404, 'Aditivo não encontrado');
    if (aditivo.status !== 'PENDENTE') {
      throw new AppError(409, 'Aditivo já foi processado');
    }
    const reservado = await this.prisma.aditivoObra.updateMany({
      where: { id: aditivoId, status: 'PENDENTE' },
      data: {
        status: 'RECUSADO',
        aprovadoPorId: userId,
        aprovadoEm: new Date(),
      },
    });
    if (reservado.count !== 1) {
      throw new AppError(409, 'Aditivo já foi processado');
    }

    const recusado = await this.prisma.aditivoObra.findUnique({
      where: { id: aditivoId },
    });
    if (!recusado) throw new AppError(404, 'Aditivo não encontrado');
    return { aditivo: recusado };
  }

  async salvarCronograma(
    obraId: number,
    data: SalvarCronogramaInput,
    permissoes: string[],
  ) {
    const podeEditar = permissoes.includes('editar_obra');
    if (!podeEditar) {
      throw new AppError(403, 'Permissão para editar obra necessária');
    }

    const obra = await this.prisma.obra.findUnique({
      where: { id: obraId },
      select: { id: true },
    });
    if (!obra) throw new AppError(404, 'Obra não encontrada');

    // Última data informada vence em caso de duplicidade
    const porAtividade = new Map<string, string | null>();
    for (const item of data.atividades) {
      porAtividade.set(item.atividadeId, item.dataPrevista);
    }
    const ids = [...porAtividade.keys()];

    const existentes = await this.prisma.obraAtividade.findMany({
      where: { id: { in: ids }, obraEtapa: { obraId } },
      select: { id: true },
    });
    if (existentes.length !== ids.length) {
      throw new AppError(400, 'Atividade não pertence a esta obra');
    }

    await this.prisma.$transaction(
      ids.map((atividadeId) => {
        const dataPrevista = porAtividade.get(atividadeId);
        return this.prisma.obraAtividade.update({
          where: { id: atividadeId },
          data: { dataPrevista: dataPrevista ? new Date(dataPrevista) : null },
        });
      }),
    );

    return { atualizadas: ids.length };
  }

  async responderRevisao(
    atividadeId: string,
    userId: number,
    data: ResponderRevisaoInput,
  ) {
    const atividade = await this.prisma.obraAtividade.findUnique({
      where: { id: atividadeId },
      include: {
        obraEtapa: {
          select: {
            obraId: true,
            obra: { select: { id: true, codigo: true, userId: true } },
          },
        },
      },
    });
    if (!atividade) throw new AppError(404, 'Atividade não encontrada');
    if (!atividade.revisaoSolicitada) {
      throw new AppError(400, 'Não há revisão pendente para esta atividade');
    }

    const agora = new Date();
    const resposta = data.resposta?.trim() || null;
    const atualizada = await this.prisma.obraAtividade.update({
      where: { id: atividadeId },
      data: {
        revisaoSolicitada: false,
        revisaoRespondidaPorId: userId,
        revisaoRespondidaEm: agora,
        revisaoResposta: resposta,
      },
    });

    const obra = atividade.obraEtapa.obra;
    if (obra.userId) {
      const sufixo = resposta ? ` Mensagem: "${resposta}"` : '';
      await notificarUsuarios(this.prisma, [obra.userId], {
        titulo: `Revisão respondida — Obra ${obra.codigo}`,
        mensagem: `Sua solicitação de revisão da atividade "${atividade.descricao}" foi respondida.${sufixo}`,
        link: `/portal/obras/${obra.id}`,
        obraId: obra.id,
      });
    }

    return atualizada;
  }

  async adicionarImagem(obraId: number, dataUrl: string) {
    const obra = await this.prisma.obra.findUnique({
      where: { id: obraId },
      select: { id: true },
    });
    if (!obra) throw new AppError(404, 'Obra não encontrada');

    const valor = dataUrl.trim();
    if (!valor.startsWith('data:image/')) {
      throw new AppError(400, 'Formato de imagem inválido');
    }

    const base64 = valor.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    const buffer = Buffer.from(base64, 'base64');
    if (buffer.length === 0) {
      throw new AppError(400, 'Imagem inválida');
    }

    const dir = path.join(process.cwd(), 'uploads', 'obras');
    await fs.mkdir(dir, { recursive: true });
    const nome = `${Date.now()}_${randomUUID().slice(0, 8)}.webp`;
    await fs.writeFile(path.join(dir, nome), buffer);
    const url = `/uploads/obras/${nome}`;

    const ultima = await this.prisma.obraImagem.findFirst({
      where: { obraId },
      orderBy: { ordem: 'desc' },
      select: { ordem: true },
    });

    return this.prisma.obraImagem.create({
      data: {
        obraId,
        url,
        ordem: (ultima?.ordem ?? -1) + 1,
      },
    });
  }
}
