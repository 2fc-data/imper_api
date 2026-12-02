import { Injectable } from '@nestjs/common';
import type { TipoInsumo } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import { normalize } from '../../lib/utils.js';

type PrismaModel = {
  findMany(args?: unknown): Promise<unknown[]>;
  findFirst(args?: unknown): Promise<unknown>;
  create(args: unknown): Promise<unknown>;
  update(args: unknown): Promise<unknown>;
  delete(args: unknown): Promise<unknown>;
};

export type LookupInput = { nome: string; [campo: string]: unknown };
export type LookupAtualizacao = { nome?: string; [campo: string]: unknown };

export interface LookupCrud {
  listar: () => Promise<unknown[]>;
  criar: (data: LookupInput) => Promise<unknown>;
  atualizar: (id: number, data: LookupAtualizacao) => Promise<unknown>;
  desativar: (id: number) => Promise<unknown>;
  remover: (id: number) => Promise<unknown>;
}

@Injectable()
export class LookupService {
  criarCrud(
    model: PrismaModel,
    opts: {
      labelSingular: string;
      labelPlural?: string;
      orderBy?: string;
      duplicateMessage?: (nome: string) => string;
      tipoInsumo?: TipoInsumo;
      /**
       * Quando verdadeiro, o tipo de insumo não é uma coluna escalar do model:
       * ele vive em tabela de junção (ex.: `cores_tipos_insumo`) e o escopo vira
       * um filtro de presença (`tipos: { some: ... }`).
       */
      relacaoTipos?: boolean;
    },
  ): LookupCrud {
    const label = opts.labelSingular;
    const orderBy = opts.orderBy || 'nome';
    const relacaoTipos = opts.relacaoTipos === true;
    let escopo: Record<string, unknown> | undefined;
    if (opts.tipoInsumo && relacaoTipos) {
      escopo = { tipos: { some: { tipoInsumo: opts.tipoInsumo } } };
    } else if (opts.tipoInsumo) {
      escopo = { tipoInsumo: opts.tipoInsumo };
    }
    // Nome é único globalmente nas cores: o dup-check ignora o escopo.
    const escopoNome = relacaoTipos ? undefined : escopo;

    return {
      listar: () =>
        model.findMany({
          where: { ativo: true, ...escopo },
          orderBy: { [orderBy]: 'asc' },
        }),

      criar: async (data: LookupInput) => {
        const nomeUpper =
          typeof data.nome === 'string' ? data.nome.toUpperCase() : data.nome;
        const exists = await model.findFirst({
          where: { nome: normalize(nomeUpper), ...escopoNome },
        });
        if (exists)
          throw new AppError(
            409,
            opts.duplicateMessage?.(nomeUpper) ?? `${label} já cadastrado`,
          );
        if (relacaoTipos) {
          if (!opts.tipoInsumo) {
            throw new AppError(400, 'Informe o tipo de insumo');
          }
          return model.create({
            data: {
              ...data,
              nome: nomeUpper,
              tipos: { create: [{ tipoInsumo: opts.tipoInsumo }] },
            },
          });
        }
        return model.create({
          data: { ...data, nome: nomeUpper, ...escopo },
        });
      },

      atualizar: async (id: number, data: LookupAtualizacao) => {
        if (data.nome) {
          data.nome =
            typeof data.nome === 'string' ? data.nome.toUpperCase() : data.nome;
          const exists = await model.findFirst({
            where: { nome: normalize(data.nome), NOT: { id }, ...escopoNome },
          });
          if (exists)
            throw new AppError(
              409,
              opts.duplicateMessage?.(data.nome) ?? `${label} já cadastrado`,
            );
        }
        return model.update({ where: { id }, data });
      },

      desativar: (id: number) =>
        model.update({ where: { id }, data: { ativo: false } }),

      remover: async (id: number) => {
        try {
          return await model.delete({ where: { id } });
        } catch (err: any) {
          if (err?.code === 'P2003') {
            throw new AppError(
              409,
              `Não é possível remover este item (${label.toLowerCase()}) pois ele possui vínculos com outros registros no sistema.`,
            );
          }
          throw err;
        }
      },
    };
  }
}
