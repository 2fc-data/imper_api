import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { AppError } from '../lib/errors.js';
import { normalize } from '../lib/utils.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Permissão necessária para marcar um usuário como ativo (ativo = true). */
const PERMISSAO_ATIVAR_USUARIO = 'ativar_usuario';

type SessaoUsuario = { permissoes?: string[] };

function podeAtivar(sessao?: SessaoUsuario): boolean {
  return !!sessao?.permissoes?.includes(PERMISSAO_ATIVAR_USUARIO);
}

const selectPublico = {
  id: true,
  nome: true,
  email: true,
  cpfCnpj: true,
  rg: true,
  telefone: true,
  ativo: true,
  createdAt: true,
  cargoId: true,
  papeis: {
    select: {
      papel: { select: { id: true, nome: true, descricao: true } },
    },
  },
  enderecos: {
    where: { principal: true },
    take: 1,
    select: {
      id: true,
      logradouro: true,
      numero: true,
      complemento: true,
      bairro: true,
      cidade: true,
      estado: true,
      cep: true,
    },
  },
};

@Injectable()
export class UsuariosService {
  constructor(private readonly prisma: PrismaService) {}

  async listar() {
    const users = await this.prisma.user.findMany({
      select: { ...selectPublico, cargo: { select: { id: true, nome: true } } },
      orderBy: { nome: 'asc' },
    });
    return users.map((u) => {
      const { enderecos, ...rest } = u;
      return {
        ...rest,
        papeis: u.papeis.map(
          (up: {
            papel: { id: number; nome: string; descricao: string | null };
          }) => up.papel,
        ),
        endereco: enderecos[0] ?? null,
      };
    });
  }

  async buscar(q: string) {
    const where: Prisma.UserWhereInput = {
      OR: [
        { nome: { contains: q } },
        { email: { contains: q } },
        { telefone: { contains: q } },
        { cpfCnpj: { contains: q } },
        { rg: { contains: q } },
      ],
    };
    return this.prisma.user.findMany({
      where,
      select: {
        id: true,
        nome: true,
        email: true,
        telefone: true,
        cpfCnpj: true,
        rg: true,
      },
      orderBy: { nome: 'asc' },
      take: 20,
    });
  }

  async criar(
    data: {
      nome: string;
      email?: string;
      senha: string;
      telefone?: string;
      papelIds: number[];
      cargoId?: number | null;
      ativo?: boolean;
      cpfCnpj?: string;
      rg?: string;
      cep?: string;
      endereco?: string;
      bairro?: string;
      cidade?: string;
      estado?: string;
      numero?: string;
      complemento?: string;
    },
    sessao?: SessaoUsuario,
  ) {
    if (data.ativo === true && !podeAtivar(sessao)) {
      throw new AppError(403, 'Seu perfil não pode ativar usuários');
    }

    if (data.nome) {
      const nomeTrimmed = data.nome.trim();
      const existenteNome = await this.prisma.user.findFirst({
        where: { nome: nomeTrimmed },
      });
      if (existenteNome) throw new AppError(409, 'Nome já cadastrado');
    }

    if (data.email) {
      const emailTrimmed = data.email.trim();
      const existenteEmail = await this.prisma.user.findFirst({
        where: { email: emailTrimmed },
      });
      if (existenteEmail) throw new AppError(409, 'E-mail já cadastrado');
    }

    if (data.telefone) {
      const telLimpo = data.telefone.replace(/\D/g, '');
      if (telLimpo) {
        const existenteTel = await this.prisma.user.findFirst({
          where: {
            OR: [
              { telefone: data.telefone },
              { telefone: telLimpo },
              { telefone: { contains: telLimpo } },
            ],
          },
        });
        if (existenteTel) throw new AppError(409, 'Telefone já cadastrado');
      }
    }

    if (data.cpfCnpj) {
      const cpfLimpo = data.cpfCnpj.replace(/\D/g, '');
      if (cpfLimpo) {
        const existenteCpf = await this.prisma.user.findFirst({
          where: { cpfCnpj: cpfLimpo },
        });
        if (existenteCpf) throw new AppError(409, 'CPF/CNPJ já cadastrado');
      }
    }

    const papeis = await this.prisma.papelRbac.findMany({
      where: { id: { in: data.papelIds } },
      select: { id: true, nome: true, descricao: true },
      orderBy: { id: 'asc' },
    });
    if (papeis.length !== data.papelIds.length) {
      throw new AppError(400, 'Papel inválido');
    }

    const senhaHash = await bcrypt.hash(data.senha, 10);
    const user = await this.prisma.$transaction(async (tx) => {
      const novoUser = await tx.user.create({
        data: {
          nome: data.nome,
          email: data.email,
          telefone: data.telefone,
          cargoId: data.cargoId ?? null,
          cpfCnpj: data.cpfCnpj?.replace(/\D/g, '') ?? null,
          rg: data.rg?.trim() || null,
          senhaHash,
          ativo: data.ativo ?? false,
        },
        select: selectPublico,
      });
      await tx.usuarioPapel.createMany({
        data: data.papelIds.map((papelId) => ({
          userId: novoUser.id,
          papelId,
        })),
      });

      if (data.endereco) {
        await tx.endereco.create({
          data: {
            userId: novoUser.id,
            logradouro: data.endereco,
            numero: data.numero ?? null,
            complemento: data.complemento ?? null,
            bairro: data.bairro ?? null,
            cidade: data.cidade ?? null,
            estado: data.estado ?? null,
            cep: data.cep?.replace(/\D/g, '') ?? null,
            principal: true,
          },
        });
      }

      return novoUser;
    });
    return { ...user, papeis };
  }

  async atualizar(
    id: number,
    data: {
      nome?: string;
      email?: string;
      telefone?: string;
      papelIds?: number[];
      cargoId?: number | null;
      ativo?: boolean;
      cpfCnpj?: string;
      rg?: string;
      cep?: string;
      endereco?: string;
      bairro?: string;
      cidade?: string;
      estado?: string;
      numero?: string;
      complemento?: string;
    },
    sessao?: SessaoUsuario,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { enderecos: { where: { principal: true } } },
    });
    if (!user) throw new AppError(404, 'Usuário não encontrado');

    if (data.ativo === true && user.ativo !== true && !podeAtivar(sessao)) {
      throw new AppError(403, 'Seu perfil não pode ativar usuários');
    }

    const {
      cpfCnpj,
      rg,
      cep,
      endereco,
      bairro,
      cidade,
      estado,
      numero,
      complemento,
      papelIds: _papelIds,
      ...userData
    } = data;

    if (data.nome !== undefined && data.nome) {
      const nomeTrimmed = data.nome.trim();
      const existenteNome = await this.prisma.user.findFirst({
        where: {
          nome: nomeTrimmed,
          id: { not: id },
        },
      });
      if (existenteNome)
        throw new AppError(409, 'Nome já cadastrado por outro usuário');
    }

    if (data.email !== undefined && data.email) {
      const emailTrimmed = data.email.trim();
      const existenteEmail = await this.prisma.user.findFirst({
        where: {
          email: emailTrimmed,
          id: { not: id },
        },
      });
      if (existenteEmail)
        throw new AppError(409, 'E-mail já cadastrado por outro usuário');
    }

    if (data.telefone !== undefined && data.telefone) {
      const telLimpo = data.telefone.replace(/\D/g, '');
      if (telLimpo) {
        const existenteTel = await this.prisma.user.findFirst({
          where: {
            id: { not: id },
            OR: [
              { telefone: data.telefone },
              { telefone: telLimpo },
              { telefone: { contains: telLimpo } },
            ],
          },
        });
        if (existenteTel)
          throw new AppError(409, 'Telefone já cadastrado por outro usuário');
      }
    }

    if (data.papelIds !== undefined) {
      const papeisValidados = await this.prisma.papelRbac.findMany({
        where: { id: { in: data.papelIds } },
        select: { id: true },
      });
      if (papeisValidados.length !== data.papelIds.length) {
        throw new AppError(400, 'Papel inválido');
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      let cpfCnpjFinal: string | null | undefined;

      if (cpfCnpj !== undefined) {
        const cpfLimpo = cpfCnpj.replace(/\D/g, '');
        if (cpfLimpo) {
          const existente = await tx.user.findUnique({
            where: { cpfCnpj: cpfLimpo },
          });
          if (existente && existente.id !== id) {
            throw new AppError(409, 'CPF/CNPJ já cadastrado');
          }
        }
        cpfCnpjFinal = cpfLimpo || null;
      }

      let rgFinal: string | null | undefined;
      if (rg !== undefined) {
        rgFinal = rg?.trim() || null;
      }

      if (endereco !== undefined && endereco) {
        const atual = user.enderecos?.[0];
        if (atual) {
          await tx.endereco.update({
            where: { id: atual.id },
            data: {
              logradouro: endereco,
              numero: numero ?? null,
              complemento: complemento ?? null,
              bairro: bairro ?? null,
              cidade: cidade ?? null,
              estado: estado ?? null,
              cep: cep?.replace(/\D/g, '') ?? atual.cep,
            },
          });
        } else {
          await tx.endereco.create({
            data: {
              userId: id,
              logradouro: endereco,
              numero: numero ?? null,
              complemento: complemento ?? null,
              bairro: bairro ?? null,
              cidade: cidade ?? null,
              estado: estado ?? null,
              cep: cep?.replace(/\D/g, '') ?? null,
              principal: true,
            },
          });
        }
      }

      if (data.papelIds !== undefined) {
        await tx.usuarioPapel.deleteMany({ where: { userId: id } });
        await tx.usuarioPapel.createMany({
          data: data.papelIds.map((papelId) => ({ userId: id, papelId })),
        });
      }

      const result = await tx.user.update({
        where: { id },
        data: {
          ...userData,
          ...(cpfCnpjFinal !== undefined && { cpfCnpj: cpfCnpjFinal }),
          ...(rgFinal !== undefined && { rg: rgFinal }),
        },
        select: selectPublico,
      });

      const papeis = await tx.usuarioPapel.findMany({
        where: { userId: id },
        select: {
          papel: { select: { id: true, nome: true, descricao: true } },
        },
      });

      return {
        ...result,
        papeis: papeis.map(
          (up: {
            papel: { id: number; nome: string; descricao: string | null };
          }) => up.papel,
        ),
      };
    });

    return updated;
  }

  async listarPapeis() {
    return this.prisma.papelRbac.findMany({
      where: { ativo: true },
      select: { id: true, nome: true, descricao: true },
      orderBy: { nome: 'asc' },
    });
  }

  async listarCargos() {
    return this.prisma.cargo.findMany({
      select: { id: true, nome: true, descricao: true, ativo: true },
      orderBy: { nome: 'asc' },
    });
  }

  async criarCargo(data: { nome: string; descricao?: string }) {
    const existente = await this.prisma.cargo.findFirst({
      where: { nome: normalize(data.nome) },
    });
    if (existente) throw new AppError(409, 'Já existe um cargo com esse nome');
    return this.prisma.cargo.create({
      data: { nome: data.nome, descricao: data.descricao ?? null },
      select: { id: true, nome: true, descricao: true, ativo: true },
    });
  }

  async atualizarCargo(
    id: number,
    data: { nome?: string; descricao?: string; ativo?: boolean },
  ) {
    const cargo = await this.prisma.cargo.findUnique({ where: { id } });
    if (!cargo) throw new AppError(404, 'Cargo não encontrado');
    if (data.nome) {
      const existente = await this.prisma.cargo.findFirst({
        where: { nome: normalize(data.nome), NOT: { id } },
      });
      if (existente)
        throw new AppError(409, 'Já existe um cargo com esse nome');
    }
    return this.prisma.cargo.update({
      where: { id },
      data,
      select: { id: true, nome: true, descricao: true, ativo: true },
    });
  }

  async resetarSenha(id: number, novaSenha: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new AppError(404, 'Usuário não encontrado');
    const senhaHash = await bcrypt.hash(novaSenha, 10);
    await this.prisma.user.update({ where: { id }, data: { senhaHash } });
    return { ok: true };
  }

  /**
   * Exclui um usuário. Bloqueia auto-exclusão e vínculos que impedem a
   * remoção (FKs RESTRICT): nesses casos devolve 409 com o motivo — o usuário
   * deve ser desativado em vez de excluído.
   */
  async excluir(id: number, sessao?: SessaoUsuario & { id?: number }) {
    if (sessao?.id === id) {
      throw new AppError(403, 'Você não pode excluir seu próprio usuário');
    }

    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, nome: true },
    });
    if (!user) throw new AppError(404, 'Usuário não encontrado');

    const [orcamentos, retiradas, entregas, obras, itensLista] =
      await Promise.all([
        this.prisma.orcamento.count({ where: { criadoPorId: id } }),
        this.prisma.retiradaEquipamento.count({ where: { colaboradorId: id } }),
        this.prisma.entregaEpi.count({ where: { colaboradorId: id } }),
        this.prisma.obra.count({ where: { aprovadoPorId: id } }),
        this.prisma.listaCompraItem.count({ where: { adicionadoPorId: id } }),
      ]);

    const motivos: string[] = [];
    if (orcamentos) motivos.push(`${orcamentos} orçamento(s) criado(s)`);
    if (retiradas) motivos.push(`${retiradas} retirada(s) de equipamento(s)`);
    if (entregas) motivos.push(`${entregas} entrega(s) de EPI(s)`);
    if (obras) motivos.push(`${obras} obra(s) aprovada(s)`);
    if (itensLista) motivos.push(`${itensLista} item(ns) de lista de compras`);

    if (motivos.length > 0) {
      throw new AppError(
        409,
        `Não foi possível excluir "${user.nome}": vínculo com ${motivos.join(', ')}. Desative o usuário em vez de excluí-lo.`,
      );
    }

    try {
      await this.prisma.user.delete({ where: { id } });
    } catch (error) {
      // Rede de segurança: `compras` (tabela legada, fora do Prisma) e
      // corridas entre os counts acima e o delete — FK RESTRICT devolve P2003.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new AppError(
          409,
          `Não foi possível excluir "${user.nome}": o usuário possui vínculos com registros do sistema. Desative o usuário em vez de excluí-lo.`,
        );
      }
      throw error;
    }

    return { ok: true };
  }
}
