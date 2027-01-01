import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class ExecucaoService {
  constructor(private readonly prisma: PrismaService) {}

  listarColaboradores() {
    return this.prisma.user.findMany({
      where: {
        ativo: true,
        papeis: {
          some: {
            papel: { nome: { in: ['COLABORADOR', 'COLABORADORES'] } },
          },
        },
      },
      select: {
        id: true,
        nome: true,
        papeis: {
          select: { papel: { select: { id: true, nome: true } } },
        },
      },
      orderBy: { nome: 'asc' },
    });
  }

  listar(obraId?: number) {
    return this.prisma.execucaoAtividade.findMany({
      where: obraId ? { atividade: { obraEtapa: { obraId } } } : undefined,
      include: {
        atribuidoA: { select: { id: true, nome: true } },
        atividade: {
          include: {
            obraEtapa: {
              include: {
                obra: {
                  select: {
                    id: true,
                    codigo: true,
                    user: { select: { nome: true } },
                    endereco: {
                      select: {
                        logradouro: true,
                        numero: true,
                        bairro: true,
                        cidade: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        checklist: true,
        separacoes: { include: { itens: true } },
      },
      orderBy: { criadoEm: 'desc' },
    });
  }

  async detalhar(id: string) {
    const item = await this.prisma.execucaoAtividade.findUnique({
      where: { id },
      include: {
        atividade: { include: { obraEtapa: true } },
        checklist: true,
        separacoes: { include: { itens: true } },
        retiradas: true,
        entregasEpi: true,
      },
    });
    if (!item)
      throw new NotFoundException(`ExecucaoAtividade ${id} não encontrada`);
    return item;
  }

  async planificar(atividadeId: string, userId?: number) {
    const atividade = await this.prisma.obraAtividade.findUnique({
      where: { id: atividadeId },
      include: {
        obraEtapa: { include: { obra: true } },
        materiais: true,
      },
    });
    if (!atividade)
      throw new NotFoundException(
        `ObraAtividade ${atividadeId} não encontrada`,
      );

    const existente = await this.prisma.execucaoAtividade.findFirst({
      where: { atividadeId, status: { not: 'CANCELADA' } },
    });
    if (existente)
      throw new BadRequestException('Atividade já possui execução planejada');

    return this.prisma.$transaction(async (tx) => {
      const execucao = await tx.execucaoAtividade.create({
        data: { atividadeId, criadoPorId: userId, status: 'PENDENTE' },
      });

      const separacao = await tx.separacao.create({
        data: {
          codigo: await this.proximoCodigo(tx),
          executucaoAtividadeId: execucao.id,
          dataNecessidade: new Date(),
          status: 'PENDENTE',
          statusNovo: 'SEPARACAO_PENDENTE',
          criadoPorId: userId,
        },
      });

      const itens: Prisma.SeparacaoItemCreateManyInput[] =
        atividade.materiais.map((m) => ({
          separacaoId: separacao.id,
          materialId: m.materialId,
          quantidadeNecessaria: m.quantidade,
        }));
      if (itens.length) await tx.separacaoItem.createMany({ data: itens });

      return tx.execucaoAtividade.findUniqueOrThrow({
        where: { id: execucao.id },
        include: { checklist: true, separacoes: { include: { itens: true } } },
      });
    });
  }

  async mudarStatus(
    id: string,
    status: 'PENDENTE' | 'EM_ANDAMENTO' | 'CONCLUIDA' | 'CANCELADA',
    userId?: number,
  ) {
    await this.detalhar(id);
    return this.prisma.execucaoAtividade.update({
      where: { id },
      data: {
        status,
        dataInicio: status === 'EM_ANDAMENTO' ? new Date() : undefined,
        dataConclusao: status === 'CONCLUIDA' ? new Date() : undefined,
        atribuidoAId: userId,
      },
    });
  }

  async atribuirColaborador(id: string, colaboradorId: number | null) {
    await this.detalhar(id);
    if (colaboradorId != null) {
      const usuario = await this.prisma.user.findUnique({
        where: { id: colaboradorId },
        select: { id: true },
      });
      if (!usuario) {
        throw new NotFoundException(
          `Colaborador ${colaboradorId} não encontrado`,
        );
      }
    }
    return this.prisma.execucaoAtividade.update({
      where: { id },
      data: { atribuidoAId: colaboradorId },
      include: {
        atribuidoA: { select: { id: true, nome: true } },
      },
    });
  }

  async delegarAtividade(
    atividadeId: string,
    colaboradoresIds: number[],
    criadoPorId?: number,
  ) {
    const atividade = await this.prisma.obraAtividade.findUnique({
      where: { id: atividadeId },
      select: { id: true },
    });
    if (!atividade) {
      throw new NotFoundException(
        `ObraAtividade ${atividadeId} não encontrada`,
      );
    }

    const unicos = [...new Set(colaboradoresIds)];
    if (unicos.length > 0) {
      const usuarios = await this.prisma.user.findMany({
        where: { id: { in: unicos } },
        select: { id: true },
      });
      if (usuarios.length !== unicos.length) {
        throw new NotFoundException('Um ou mais colaboradores não encontrados');
      }
    }

    const existentes = await this.prisma.execucaoAtividade.findMany({
      where: { atividadeId, status: { not: 'CANCELADA' } },
      orderBy: { criadoEm: 'asc' },
    });

    const dataPrevisaoBase =
      existentes.find((e) => e.dataPrevisao != null)?.dataPrevisao ?? null;
    const veiculoBase =
      existentes.find((e) => e.veiculoId != null)?.veiculoId ?? null;

    await this.prisma.$transaction(async (tx) => {
      if (unicos.length === 0) {
        const manter = existentes[0];
        if (manter) {
          await tx.execucaoAtividade.update({
            where: { id: manter.id },
            data: { atribuidoAId: null },
          });
          const extras = existentes
            .slice(1)
            .filter((e) => e.status === 'PENDENTE')
            .map((e) => e.id);
          if (extras.length > 0) {
            await tx.execucaoAtividade.updateMany({
              where: { id: { in: extras } },
              data: { status: 'CANCELADA' },
            });
          }
        } else {
          await tx.execucaoAtividade.create({
            data: {
              atividadeId,
              status: 'PENDENTE',
              atribuidoAId: null,
              dataPrevisao: dataPrevisaoBase,
              veiculoId: veiculoBase,
              criadoPorId,
            },
          });
        }
        return;
      }

      const manterSet = new Set(unicos);
      const removerIds = existentes
        .filter(
          (e) =>
            e.status === 'PENDENTE' &&
            (e.atribuidoAId == null || !manterSet.has(e.atribuidoAId)),
        )
        .map((e) => e.id);

      if (removerIds.length > 0) {
        await tx.execucaoAtividade.updateMany({
          where: { id: { in: removerIds } },
          data: { status: 'CANCELADA' },
        });
      }

      const jaAtribuidos = new Set(
        existentes
          .filter(
            (e) => e.atribuidoAId != null && manterSet.has(e.atribuidoAId),
          )
          .map((e) => e.atribuidoAId as number),
      );

      for (const colabId of unicos) {
        if (!jaAtribuidos.has(colabId)) {
          await tx.execucaoAtividade.create({
            data: {
              atividadeId,
              status: 'PENDENTE',
              atribuidoAId: colabId,
              dataPrevisao: dataPrevisaoBase,
              veiculoId: veiculoBase,
              criadoPorId,
            },
          });
        }
      }
    });

    return this.prisma.execucaoAtividade.findMany({
      where: { atividadeId, status: { not: 'CANCELADA' } },
      include: {
        atribuidoA: { select: { id: true, nome: true } },
        atividade: {
          include: {
            obraEtapa: {
              include: {
                obra: {
                  select: {
                    id: true,
                    codigo: true,
                    user: { select: { nome: true } },
                    endereco: {
                      select: {
                        logradouro: true,
                        numero: true,
                        bairro: true,
                        cidade: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        checklist: true,
        separacoes: { include: { itens: true } },
      },
      orderBy: { criadoEm: 'asc' },
    });
  }

  private async proximoCodigo(tx: Prisma.TransactionClient) {
    const total = await tx.separacao.count();
    return `SEP-${String(total + 1).padStart(6, '0')}`;
  }
}
