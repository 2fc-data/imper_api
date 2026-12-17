import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  type LookupCrud,
  LookupService,
} from '../common/services/lookup.service.js';
import {
  calcularProximoCodigo,
  criarComCodigoSequencial,
} from '../lib/codigo-sequencial.js';
import { AppError } from '../lib/errors.js';
import { patrimonioJaUtilizado } from '../lib/patrimonio.js';
import { normalize } from '../lib/utils.js';
import { PrismaService } from '../prisma/prisma.service.js';

export type EpiCriarInput = Partial<Prisma.EpiUncheckedCreateInput> & {
  nome: string;
};

export type EpiAtualizarInput = Partial<
  Omit<Prisma.EpiUncheckedCreateInput, 'id' | 'createdAt' | 'updatedAt'>
>;

@Injectable()
export class EpisService {
  private readonly categorias: LookupCrud;
  private readonly subcategorias: LookupCrud;
  private readonly fabricantes: LookupCrud;
  private readonly revendedores: LookupCrud;
  private readonly cores: LookupCrud;
  private readonly tamanhos: LookupCrud;

  constructor(
    private readonly prisma: PrismaService,
    private readonly lookup: LookupService,
  ) {
    this.categorias = this.lookup.criarCrud(this.prisma.categoria, {
      labelSingular: 'Categoria',
      duplicateMessage: () => 'Categoria já cadastrada',
      tipoInsumo: 'EPI',
    });
    this.subcategorias = this.lookup.criarCrud(this.prisma.subcategoria, {
      labelSingular: 'Subcategoria',
      duplicateMessage: () => 'Subcategoria já cadastrada',
      tipoInsumo: 'EPI',
    });
    this.fabricantes = this.lookup.criarCrud(this.prisma.fabricante, {
      labelSingular: 'Fabricante',
      duplicateMessage: () => 'Fabricante já cadastrado',
      tipoInsumo: 'EPI',
    });
    this.revendedores = this.lookup.criarCrud(this.prisma.revendedor, {
      labelSingular: 'Revendedor',
      duplicateMessage: () => 'Revendedor já cadastrado',
      tipoInsumo: 'EPI',
    });
    this.cores = this.lookup.criarCrud(this.prisma.cor, {
      labelSingular: 'Cor',
      duplicateMessage: () => 'Cor já cadastrada',
      tipoInsumo: 'EPI',
      relacaoTipos: true,
    });
    this.tamanhos = this.lookup.criarCrud(this.prisma.tamanhoEquipamento, {
      labelSingular: 'Tamanho',
      duplicateMessage: () => 'Tamanho já cadastrado',
      tipoInsumo: 'EPI',
    });
  }

  async listar(params?: { q?: string; categoriaId?: number }) {
    const where: Record<string, unknown> = { ativo: true };
    if (params?.q) {
      where.OR = [
        { nome: { contains: params.q } },
        { codigo: { contains: params.q } },
      ];
    }
    if (params?.categoriaId) where.categoriaId = params.categoriaId;

    const itens = await this.prisma.epi.findMany({
      where,
      include: {
        fabricante: true,
        categoria: true,
        subcategoria: true,
        cor: true,
        tamanho: true,
        revendedor: true,
        unidadeMedida: true,
        itensListaCompra: {
          where: { status: 'CONFERIDO' },
          select: { quantidade: true },
        },
      },
      orderBy: { nome: 'asc' },
    });

    return itens.map((e) => {
      const totalConferido =
        e.itensListaCompra?.reduce((acc, i) => acc + Number(i.quantidade), 0) ??
        0;
      const estoqueAtual =
        (e.quantidadeMinima != null ? Number(e.quantidadeMinima) : 0) +
        totalConferido;
      return {
        ...e,
        totalConferido,
        estoqueAtual,
      };
    });
  }

  async lookups() {
    const [
      fabricantesRaw,
      categorias,
      subcategorias,
      cores,
      tamanhos,
      revendedores,
      colaboradores,
      unidadesMedida,
    ] = await Promise.all([
      this.prisma.fabricante.findMany({
        where: {
          ativo: true,
          tipoInsumo: { in: ['EPI', 'EQUIPAMENTO', 'MATERIAL'] },
        },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.categoria.findMany({
        where: { ativo: true, tipoInsumo: 'EPI' },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.subcategoria.findMany({
        where: { ativo: true, tipoInsumo: 'EPI' },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.cor.findMany({
        where: { ativo: true, tipos: { some: { tipoInsumo: 'EPI' } } },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.tamanhoEquipamento.findMany({
        where: { ativo: true, tipoInsumo: 'EPI' },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.revendedor.findMany({
        where: { ativo: true },
        distinct: ['nome'],
        orderBy: { nome: 'asc' },
      }),
      this.prisma.user.findMany({
        where: { ativo: true },
        select: { id: true, nome: true },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.unidadeMedida.findMany({
        where: { ativo: true },
        distinct: ['nome'],
        orderBy: { nome: 'asc' },
      }),
    ]);

    const fabricantesMap = new Map<string, (typeof fabricantesRaw)[0]>();
    for (const m of fabricantesRaw) {
      const key = m.nome.trim().toUpperCase();
      if (!fabricantesMap.has(key) || m.tipoInsumo === 'EPI') {
        fabricantesMap.set(key, m);
      }
    }
    const fabricantes = Array.from(fabricantesMap.values()).sort((a, b) =>
      a.nome.localeCompare(b.nome),
    );

    return {
      fabricantes,
      categorias,
      subcategorias,
      cores,
      tamanhos,
      revendedores,
      colaboradores,
      unidadesMedida,
    };
  }

  async listarCategorias() {
    return this.categorias.listar();
  }

  async listarSubcategorias() {
    return this.prisma.subcategoria.findMany({
      where: { ativo: true, tipoInsumo: 'EPI' },
      include: { categoria: true },
      orderBy: { nome: 'asc' },
    });
  }

  async listarFabricante() {
    const raw = await this.prisma.fabricante.findMany({
      where: {
        ativo: true,
        tipoInsumo: { in: ['EPI', 'EQUIPAMENTO', 'MATERIAL'] },
      },
      orderBy: { nome: 'asc' },
    });
    const map = new Map<string, (typeof raw)[0]>();
    for (const m of raw) {
      const key = m.nome.trim().toUpperCase();
      if (!map.has(key) || m.tipoInsumo === 'EPI') {
        map.set(key, m);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.nome.localeCompare(b.nome),
    );
  }

  async listarRevendedores() {
    return this.prisma.revendedor.findMany({
      where: { ativo: true },
      distinct: ['nome'],
      orderBy: { nome: 'asc' },
    });
  }

  async listarCores() {
    return this.cores.listar();
  }

  async listarTamanhos() {
    return this.tamanhos.listar();
  }

  async listarColaboradores() {
    return this.prisma.user.findMany({
      where: {
        ativo: true,
        papeis: {
          some: {
            papel: {
              nome: {
                in: [
                  'COLABORADOR',
                  'Colaborador',
                  'Colaboradores',
                  'COLABORADORES',
                ],
              },
            },
          },
        },
      },
      select: { id: true, nome: true },
      orderBy: { nome: 'asc' },
    });
  }

  async listarUnidadesMedida() {
    return this.prisma.unidadeMedida.findMany({
      where: { ativo: true },
      distinct: ['nome'],
      orderBy: { nome: 'asc' },
    });
  }

  async detalhar(id: number) {
    const epi = await this.prisma.epi.findUnique({
      where: { id },
      include: {
        fabricante: true,
        categoria: true,
        subcategoria: true,
        cor: true,
        tamanho: true,
        revendedor: true,
        unidadeMedida: true,
        entregas: {
          take: 10,
          orderBy: { data: 'desc' },
          include: { colaborador: { select: { id: true, nome: true } } },
        },
        itensListaCompra: {
          where: { status: 'CONFERIDO' },
          select: { quantidade: true },
        },
      },
    });
    if (!epi) throw new NotFoundException(`EPI ${id} não encontrado`);
    const totalConferido =
      epi.itensListaCompra?.reduce((acc, i) => acc + Number(i.quantidade), 0) ??
      0;
    const estoqueAtual =
      (epi.quantidadeMinima != null ? Number(epi.quantidadeMinima) : 0) +
      totalConferido;
    return {
      ...epi,
      totalConferido,
      estoqueAtual,
    };
  }

  async proximoCodigo(): Promise<{ codigo: string }> {
    const existentes = await this.prisma.epi.findMany({
      where: { codigo: { startsWith: 'EPI-' } },
      select: { codigo: true },
    });

    return { codigo: calcularProximoCodigo(existentes, 'EPI-', 3) };
  }

  async criar(data: EpiCriarInput) {
    const payload = { ...data };
    delete payload.codigo;

    const nomeUpper =
      typeof payload.nome === 'string'
        ? payload.nome.toUpperCase()
        : payload.nome;
    if (payload.nome) {
      const exists = await this.prisma.epi.findFirst({
        where: { nome: normalize(nomeUpper) },
      });
      if (exists) throw new AppError(409, 'EPI já cadastrado');
    }

    if (await patrimonioJaUtilizado(this.prisma, payload.numeroPatrimonio)) {
      throw new AppError(409, 'Patrimônio já cadastrado');
    }

    return criarComCodigoSequencial(
      async () => (await this.proximoCodigo()).codigo,
      (codigo) =>
        this.prisma.epi.create({
          data: { ...payload, codigo, nome: nomeUpper },
        }),
      'Não foi possível gerar o código do EPI',
    );
  }

  async atualizar(id: number, data: EpiAtualizarInput) {
    await this.detalhar(id);

    const payload = { ...data };
    delete payload.codigo;

    if (payload.nome) {
      const nomeUpper =
        typeof payload.nome === 'string'
          ? payload.nome.toUpperCase()
          : payload.nome;
      const exists = await this.prisma.epi.findFirst({
        where: { nome: normalize(nomeUpper), NOT: { id } },
      });
      if (exists) throw new AppError(409, 'EPI já cadastrado');
    }

    if (
      await patrimonioJaUtilizado(this.prisma, payload.numeroPatrimonio, {
        tabela: 'epi',
        id,
      })
    ) {
      throw new AppError(409, 'Patrimônio já cadastrado');
    }

    const nomeValue =
      typeof payload.nome === 'string'
        ? payload.nome.toUpperCase()
        : payload.nome;
    return this.prisma.epi.update({
      where: { id },
      data: { ...payload, nome: nomeValue },
    });
  }

  async excluir(id: number) {
    await this.detalhar(id);
    return this.prisma.epi.update({ where: { id }, data: { ativo: false } });
  }

  async criarCategoria(data: { nome: string; descricao?: string }) {
    return this.categorias.criar(data);
  }
  async atualizarCategoria(
    id: number,
    data: { nome?: string; ativo?: boolean },
  ) {
    return this.categorias.atualizar(id, data);
  }
  async desativarCategoria(id: number) {
    return this.categorias.desativar(id);
  }

  async criarSubcategoria(data: {
    nome: string;
    descricao?: string;
    categoriaId: number;
  }) {
    return this.subcategorias.criar(data);
  }
  async atualizarSubcategoria(
    id: number,
    data: { nome?: string; ativo?: boolean },
  ) {
    return this.subcategorias.atualizar(id, data);
  }
  async desativarSubcategoria(id: number) {
    return this.subcategorias.desativar(id);
  }

  async criarMarca(data: { nome: string }) {
    return this.fabricantes.criar(data);
  }
  async atualizarMarca(id: number, data: { nome?: string; ativo?: boolean }) {
    return this.fabricantes.atualizar(id, data);
  }
  async desativarMarca(id: number) {
    return this.fabricantes.desativar(id);
  }

  async criarCor(data: { nome: string }) {
    return this.cores.criar(data);
  }
  async atualizarCor(id: number, data: { nome?: string; ativo?: boolean }) {
    return this.cores.atualizar(id, data);
  }
  async desativarCor(id: number) {
    return this.cores.desativar(id);
  }

  async criarTamanho(data: { nome: string }) {
    return this.tamanhos.criar(data);
  }
  async atualizarTamanho(id: number, data: { nome?: string; ativo?: boolean }) {
    return this.tamanhos.atualizar(id, data);
  }
  async desativarTamanho(id: number) {
    return this.tamanhos.desativar(id);
  }

  async criarRevendedor(data: { nome: string; cnpj?: string }) {
    return this.revendedores.criar(data);
  }
  async atualizarRevendedor(
    id: number,
    data: { nome?: string; ativo?: boolean },
  ) {
    return this.revendedores.atualizar(id, data);
  }
  async desativarRevendedor(id: number) {
    return this.revendedores.desativar(id);
  }
}
