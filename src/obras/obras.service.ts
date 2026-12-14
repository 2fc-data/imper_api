import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { StatusObra } from '@prisma/client';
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
          include: { itens: { include: { servicoItem: true, unidade: true } } },
        },
      },
    });

    if (!obra) throw new AppError(404, 'Obra não encontrada');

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

    const aditivo = await this.prisma.aditivoObra.create({
      data: {
        obraId,
        descricao: dto.descricao,
        valor: dto.valor,
        status: 'PENDENTE',
      },
    });

    return { aditivo };
  }

  async aprovarAditivo(aditivoId: number, userId: number) {
    const aditivo = await this.prisma.aditivoObra.findUnique({
      where: { id: aditivoId },
      include: { obra: true },
    });
    if (!aditivo) throw new AppError(404, 'Aditivo não encontrado');
    if (aditivo.status !== 'PENDENTE') {
      throw new AppError(409, 'Aditivo já foi processado');
    }

    return this.prisma.$transaction(async (tx) => {
      const aprovado = await tx.aditivoObra.update({
        where: { id: aditivoId },
        data: {
          status: 'APROVADO',
          aprovadoPorId: userId,
          aprovadoEm: new Date(),
        },
      });

      await tx.obra.update({
        where: { id: aditivo.obraId },
        data: { valorContratado: { increment: aditivo.valor } },
      });

      return { aditivo: aprovado };
    });
  }

  async recusarAditivo(aditivoId: number, userId: number) {
    const aditivo = await this.prisma.aditivoObra.findUnique({
      where: { id: aditivoId },
    });
    if (!aditivo) throw new AppError(404, 'Aditivo não encontrado');
    if (aditivo.status !== 'PENDENTE') {
      throw new AppError(409, 'Aditivo já foi processado');
    }

    const recusado = await this.prisma.aditivoObra.update({
      where: { id: aditivoId },
      data: {
        status: 'RECUSADO',
        aprovadoPorId: userId,
        aprovadoEm: new Date(),
      },
    });
    return { aditivo: recusado };
  }

  async salvarCronograma(
    obraId: number,
    data: SalvarCronogramaInput,
    papeis: string[],
  ) {
    const podeEditar = papeis.some(
      (p) => p === 'ADMIN' || p === 'ADMINISTRATIVO',
    );
    if (!podeEditar) {
      throw new AppError(
        403,
        'Apenas administradores podem definir o cronograma',
      );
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
