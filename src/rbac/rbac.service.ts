import { Injectable } from '@nestjs/common';
import { AppError } from '../lib/errors.js';
import { normalize } from '../lib/utils.js';
import { PrismaService } from '../prisma/prisma.service.js';

const PAPEIS_CRITICOS = ['ADMINISTRATIVO', 'CLIENTE'];
const PERMISSAO_GERENCIAR_PAPEIS = 'gerenciar_papeis';

function ehPapelCritico(nome: string): boolean {
  return PAPEIS_CRITICOS.includes(normalize(nome));
}

@Injectable()
export class RbacService {
  constructor(private readonly prisma: PrismaService) {}

  async listarPapeis() {
    const papeis = await this.prisma.papelRbac.findMany({
      include: { permissoes: { include: { permissao: true } } },
      orderBy: { nome: 'asc' },
    });
    return {
      papeis: papeis.map((p) => ({
        id: p.id,
        nome: p.nome,
        descricao: p.descricao,
        permissoes: p.permissoes.map((pp) => ({
          id: pp.permissao.id,
          chave: pp.permissao.chave,
          descricao: pp.permissao.descricao,
          categoria: pp.permissao.categoria,
        })),
      })),
    };
  }

  async criarPapel(data: { nome: string; descricao?: string }) {
    const exists = await this.prisma.papelRbac.findFirst({
      where: { nome: normalize(data.nome) },
    });
    if (exists) throw new AppError(409, 'Papel já existe');
    const papel = await this.prisma.papelRbac.create({
      data: { nome: normalize(data.nome), descricao: data.descricao },
    });
    return { papel };
  }

  async atualizarPapel(
    id: number,
    data: { nome?: string; descricao?: string },
  ) {
    const papelAtual = await this.prisma.papelRbac.findUnique({
      where: { id },
    });
    if (!papelAtual) throw new AppError(404, 'Papel não encontrado');

    const nomeAtual = normalize(papelAtual.nome);
    const nomeNovo = data.nome ? normalize(data.nome) : undefined;
    if (
      nomeNovo &&
      nomeNovo !== nomeAtual &&
      (ehPapelCritico(nomeAtual) || ehPapelCritico(nomeNovo))
    ) {
      throw new AppError(409, 'Papéis críticos não podem ser renomeados');
    }

    if (data.nome) {
      const exists = await this.prisma.papelRbac.findFirst({
        where: { nome: normalize(data.nome), NOT: { id } },
      });
      if (exists) throw new AppError(409, 'Papel já existe');
    }
    const papel = await this.prisma.papelRbac.update({
      where: { id },
      data: {
        nome: data.nome ? normalize(data.nome) : undefined,
        descricao: data.descricao,
      },
    });
    return { papel };
  }

  async excluirPapel(id: number) {
    const papel = await this.prisma.papelRbac.findUnique({ where: { id } });
    if (!papel) throw new AppError(404, 'Papel não encontrado');
    if (ehPapelCritico(papel.nome)) {
      throw new AppError(409, 'Papéis críticos não podem ser excluídos');
    }
    const hasUsers = await this.prisma.usuarioPapel.findFirst({
      where: { papelId: id },
    });
    if (hasUsers)
      throw new AppError(409, 'Papel vinculado a usuários — remova-os antes');
    await this.prisma.papelPermissao.deleteMany({ where: { papelId: id } });
    return this.prisma.papelRbac.delete({ where: { id } });
  }

  async listarPermissoes() {
    const permissoes = await this.prisma.permissao.findMany({
      orderBy: { categoria: 'asc' },
    });
    return { permissoes };
  }

  async listarPermissoesPorPapel(papelId: number) {
    const papel = await this.prisma.papelRbac.findUnique({
      where: { id: papelId },
      include: { permissoes: { select: { permissaoId: true } } },
    });
    if (!papel) throw new AppError(404, 'Papel não encontrado');
    const permissoesIds = papel.permissoes.map((pp) => pp.permissaoId);
    return { permissoesIds };
  }

  async definirPermissoes(
    papelId: number,
    permissoesIds: number[],
    atorId?: number,
  ) {
    const papel = await this.prisma.papelRbac.findUnique({
      where: { id: papelId },
    });
    if (!papel) throw new AppError(404, 'Papel não encontrado');

    const ids = Array.from(new Set(permissoesIds));
    if (ids.length === 0 && ehPapelCritico(papel.nome)) {
      throw new AppError(409, 'Papéis críticos não podem ficar sem permissões');
    }

    if (atorId !== undefined) {
      const permissaoGerenciar = await this.prisma.permissao.findUnique({
        where: { chave: PERMISSAO_GERENCIAR_PAPEIS },
        select: { id: true },
      });
      if (permissaoGerenciar && !ids.includes(permissaoGerenciar.id)) {
        const outroPapel = await this.prisma.usuarioPapel.findFirst({
          where: {
            userId: atorId,
            papelId: { not: papelId },
            papel: {
              permissoes: {
                some: {
                  permissao: { chave: PERMISSAO_GERENCIAR_PAPEIS },
                },
              },
            },
          },
          select: { papelId: true },
        });
        if (!outroPapel) {
          throw new AppError(
            409,
            'Não é possível remover sua própria permissão de gerenciar papéis',
          );
        }
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.papelPermissao.deleteMany({ where: { papelId } });
      if (ids.length > 0) {
        await tx.papelPermissao.createMany({
          data: ids.map((permissaoId) => ({ papelId, permissaoId })),
        });
      }
    });
    return { ok: true };
  }
}
