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

export type EquipamentoCriarInput =
  Partial<Prisma.EquipamentoUncheckedCreateInput> & {
    descricao: string;
    statusId: number;
  };

export type EquipamentoAtualizarInput = Partial<
  Omit<Prisma.EquipamentoUncheckedCreateInput, 'id' | 'createdAt' | 'updatedAt'>
>;

/**
 * Teto de lacunas devolvidas por `patrimoniosDisponiveis`.
 *
 * A lista é montada varrendo de 1 até o maior patrimônio cadastrado. Um único
 * registro atípico (ex.: 60538) inflaria a resposta para dezenas de milhares de
 * opções e congelaria o `<select>` do formulário.
 */
const MAX_LACUNAS = 2000;

@Injectable()
export class EquipamentosService {
  private readonly categorias: LookupCrud;
  private readonly subcategorias: LookupCrud;
  private readonly fabricantes: LookupCrud;
  private readonly revendedores: LookupCrud;
  private readonly statuses: LookupCrud;
  private readonly estadosConservacao: LookupCrud;
  private readonly tiposManutencao: LookupCrud;
  private readonly unidadesMedida: LookupCrud;

  constructor(
    private readonly prisma: PrismaService,
    private readonly lookup: LookupService,
  ) {
    this.categorias = this.lookup.criarCrud(this.prisma.categoria, {
      labelSingular: 'Categoria',
      duplicateMessage: () => 'Categoria já cadastrada',
      tipoInsumo: 'EQUIPAMENTO',
    });
    this.subcategorias = this.lookup.criarCrud(this.prisma.subcategoria, {
      labelSingular: 'Subcategoria',
      duplicateMessage: () => 'Subcategoria já cadastrada',
      tipoInsumo: 'EQUIPAMENTO',
    });
    this.fabricantes = this.lookup.criarCrud(this.prisma.fabricante, {
      labelSingular: 'Fabricante',
      duplicateMessage: () => 'Fabricante já cadastrado',
      tipoInsumo: 'EQUIPAMENTO',
    });
    this.revendedores = this.lookup.criarCrud(this.prisma.revendedor, {
      labelSingular: 'Revendedor',
      duplicateMessage: () => 'Revendedor já cadastrado',
      tipoInsumo: 'EQUIPAMENTO',
    });
    this.statuses = this.lookup.criarCrud(this.prisma.statusEquipamento, {
      labelSingular: 'Status',
      duplicateMessage: () => 'Status já cadastrado',
      tipoInsumo: 'EQUIPAMENTO',
    });
    this.estadosConservacao = this.lookup.criarCrud(
      this.prisma.estadoConservacao,
      {
        labelSingular: 'Estado de conservação',
        duplicateMessage: () => 'Estado de conservação já cadastrado',
        tipoInsumo: 'EQUIPAMENTO',
      },
    );
    this.tiposManutencao = this.lookup.criarCrud(this.prisma.tipoManutencao, {
      labelSingular: 'Tipo de manutenção',
      duplicateMessage: () => 'Tipo de manutenção já cadastrado',
      tipoInsumo: 'EQUIPAMENTO',
    });
    this.unidadesMedida = this.lookup.criarCrud(this.prisma.unidadeMedida, {
      labelSingular: 'Unidade de medida',
      orderBy: 'ordem',
      duplicateMessage: () => 'Unidade de medida já cadastrada',
      tipoInsumo: 'EQUIPAMENTO',
    });
  }

  async listar(params?: {
    q?: string;
    statusId?: number;
    categoriaId?: number;
    podeComporKit?: boolean;
  }) {
    const where: Record<string, unknown> = { ativo: true };
    if (params?.q) {
      where.OR = [
        { descricao: { contains: params.q } },
        { codigo: { contains: params.q } },
      ];
    }
    if (params?.statusId) where.statusId = params.statusId;
    if (params?.categoriaId) where.categoriaId = params.categoriaId;
    if (params?.podeComporKit !== undefined) {
      where.podeComporKit = params.podeComporKit;
    }

    const itens = await this.prisma.equipamento.findMany({
      where,
      include: {
        fabricante: true,
        categoria: true,
        subcategoria: true,
        revendedor: true,
        status: true,
        estadoConservacao: true,
        unidadeMedida: true,
        responsavel: { select: { id: true, nome: true } },
        itensListaCompra: {
          where: { status: 'CONFERIDO' },
          select: { quantidade: true },
        },
      },
      orderBy: { descricao: 'asc' },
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
      fabricantes,
      categorias,
      subcategorias,
      revendedores,
      statusList,
      estadosConservacao,
      tiposManutencao,
      responsaveis,
      unidadesMedida,
    ] = await Promise.all([
      this.prisma.fabricante.findMany({
        where: { ativo: true, tipoInsumo: 'EQUIPAMENTO' },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.categoria.findMany({
        where: { ativo: true, tipoInsumo: 'EQUIPAMENTO' },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.subcategoria.findMany({
        where: { ativo: true, tipoInsumo: 'EQUIPAMENTO' },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.revendedor.findMany({
        where: { ativo: true },
        distinct: ['nome'],
        orderBy: { nome: 'asc' },
      }),
      this.prisma.statusEquipamento.findMany({
        where: { ativo: true, tipoInsumo: 'EQUIPAMENTO' },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.estadoConservacao.findMany({
        where: { ativo: true, tipoInsumo: 'EQUIPAMENTO' },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.tipoManutencao.findMany({
        where: { ativo: true, tipoInsumo: 'EQUIPAMENTO' },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.user.findMany({
        where: {
          ativo: true,
          papeis: { none: { papel: { nome: 'CLIENTE' } } },
        },
        select: { id: true, nome: true },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.unidadeMedida.findMany({
        where: { ativo: true },
        distinct: ['nome'],
        orderBy: { nome: 'asc' },
      }),
    ]);

    return {
      fabricantes,
      categorias,
      subcategorias,
      revendedores,
      statuses: statusList,
      estadosConservacao,
      tiposManutencao,
      responsaveis,
      unidadesMedida,
    };
  }

  // --- CRUD para Lookups Específicos ---

  async listarCategorias() {
    return this.categorias.listar();
  }
  async criarCategoria(data: {
    nome: string;
    descricao?: string;
    ordem?: number;
  }) {
    return this.categorias.criar(data);
  }
  async atualizarCategoria(
    id: number,
    data: {
      nome?: string;
      descricao?: string;
      ordem?: number;
      ativo?: boolean;
    },
  ) {
    return this.categorias.atualizar(id, data);
  }
  async desativarCategoria(id: number) {
    return this.categorias.desativar(id);
  }

  async listarSubcategorias() {
    return this.prisma.subcategoria.findMany({
      where: { ativo: true, tipoInsumo: 'EQUIPAMENTO' },
      include: { categoria: true },
      orderBy: { nome: 'asc' },
    });
  }
  async criarSubcategoria(data: {
    nome: string;
    categoriaId: number;
    descricao?: string;
    ordem?: number;
  }) {
    return this.subcategorias.criar(data);
  }
  async atualizarSubcategoria(
    id: number,
    data: {
      nome?: string;
      descricao?: string;
      ordem?: number;
      ativo?: boolean;
    },
  ) {
    return this.subcategorias.atualizar(id, data);
  }
  async desativarSubcategoria(id: number) {
    return this.subcategorias.desativar(id);
  }

  async listarFabricante() {
    return this.fabricantes.listar();
  }
  async criarMarca(data: { nome: string; ordem?: number }) {
    return this.fabricantes.criar(data);
  }
  async atualizarMarca(
    id: number,
    data: { nome?: string; ordem?: number; ativo?: boolean },
  ) {
    return this.fabricantes.atualizar(id, data);
  }
  async desativarMarca(id: number) {
    return this.fabricantes.desativar(id);
  }

  async listarRevendedores() {
    return this.prisma.revendedor.findMany({
      where: { ativo: true },
      distinct: ['nome'],
      orderBy: { nome: 'asc' },
    });
  }
  async criarRevendedor(data: {
    nome: string;
    cnpj?: string;
    telefone?: string;
    email?: string;
  }) {
    return this.revendedores.criar(data);
  }
  async atualizarRevendedor(
    id: number,
    data: {
      nome?: string;
      cnpj?: string;
      telefone?: string;
      email?: string;
      ativo?: boolean;
    },
  ) {
    return this.revendedores.atualizar(id, data);
  }
  async desativarRevendedor(id: number) {
    return this.revendedores.desativar(id);
  }

  async listarStatus() {
    return this.statuses.listar();
  }
  async criarStatus(data: { nome: string; ordem?: number }) {
    return this.statuses.criar(data);
  }
  async atualizarStatus(
    id: number,
    data: { nome?: string; ordem?: number; ativo?: boolean },
  ) {
    return this.statuses.atualizar(id, data);
  }
  async desativarStatus(id: number) {
    return this.statuses.desativar(id);
  }

  async listarEstadosConservacao() {
    return this.estadosConservacao.listar();
  }
  async criarEstadoConservacao(data: { nome: string; ordem?: number }) {
    return this.estadosConservacao.criar(data);
  }
  async atualizarEstadoConservacao(
    id: number,
    data: { nome?: string; ordem?: number; ativo?: boolean },
  ) {
    return this.estadosConservacao.atualizar(id, data);
  }
  async desativarEstadoConservacao(id: number) {
    return this.estadosConservacao.desativar(id);
  }

  async listarTiposManutencao() {
    return this.tiposManutencao.listar();
  }
  async criarTipoManutencao(data: { nome: string; ordem?: number }) {
    return this.tiposManutencao.criar(data);
  }
  async atualizarTipoManutencao(
    id: number,
    data: { nome?: string; ordem?: number; ativo?: boolean },
  ) {
    return this.tiposManutencao.atualizar(id, data);
  }
  async desativarTipoManutencao(id: number) {
    return this.tiposManutencao.desativar(id);
  }

  // --- CRUD Unidades de Medida ---

  async listarUnidadesMedida() {
    return this.unidadesMedida.listar();
  }
  async criarUnidadeMedida(data: { nome: string; ordem?: number }) {
    return this.unidadesMedida.criar(data);
  }
  async atualizarUnidadeMedida(
    id: number,
    data: { nome?: string; ativo?: boolean; ordem?: number },
  ) {
    return this.unidadesMedida.atualizar(id, data);
  }
  async desativarUnidadeMedida(id: number) {
    return this.unidadesMedida.desativar(id);
  }

  // --- CRUD Principal Equipamento ---

  async detalhar(id: number) {
    const equip = await this.prisma.equipamento.findUnique({
      where: { id },
      include: {
        fabricante: true,
        categoria: true,
        subcategoria: true,
        revendedor: true,
        status: true,
        estadoConservacao: true,
        unidadeMedida: true,
        responsavel: { select: { id: true, nome: true } },
        retiradas: {
          take: 10,
          orderBy: { dataRetirada: 'desc' },
          include: { colaborador: { select: { id: true, nome: true } } },
        },
        manutencoes: {
          take: 10,
          orderBy: { data: 'desc' },
          include: { tipo: true },
        },
      },
    });
    if (!equip) throw new NotFoundException(`Equipamento ${id} não encontrado`);
    return equip;
  }

  async proximoCodigo(): Promise<{ codigo: string }> {
    const existentes = await this.prisma.equipamento.findMany({
      where: { codigo: { startsWith: 'EQP-' } },
      select: { codigo: true },
    });

    return { codigo: calcularProximoCodigo(existentes, 'EQP-', 3) };
  }

  async patrimoniosDisponiveis(): Promise<{
    disponiveis: number[];
    proximo: number;
    existentes: number[];
  }> {
    // A sequência de patrimônio é compartilhada com os EPIs:
    // números usados em qualquer cadastro ficam indisponíveis aqui.
    const [equipamentos, epis] = await Promise.all([
      this.prisma.equipamento.findMany({
        where: { numeroPatrimonio: { not: null } },
        select: { numeroPatrimonio: true },
      }),
      this.prisma.epi.findMany({
        where: { numeroPatrimonio: { not: null } },
        select: { numeroPatrimonio: true },
      }),
    ]);

    const numerosExistentes = new Set<number>();
    for (const eq of [...equipamentos, ...epis]) {
      if (!eq.numeroPatrimonio) continue;
      const num = parseInt(eq.numeroPatrimonio.trim(), 10);
      if (!Number.isNaN(num) && num > 0) {
        numerosExistentes.add(num);
      }
    }

    if (numerosExistentes.size === 0) {
      return {
        disponiveis: [],
        proximo: 1,
        existentes: [],
      };
    }

    const ordenados = Array.from(numerosExistentes).sort((a, b) => a - b);
    const max = ordenados.at(-1) ?? 0;
    const proximo = max + 1;

    // Teto de opções: o select é um dropdown simples e uma lacuna muito
    // distante (ex.: um patrimônio isolado na casa das dezenas de milhares)
    // não deve transformar a lista em dezenas de milhares de opções.
    const lacunas: number[] = [];
    for (let i = 1; i <= max && lacunas.length < MAX_LACUNAS; i++) {
      if (!numerosExistentes.has(i)) {
        lacunas.push(i);
      }
    }

    return {
      disponiveis: lacunas,
      proximo,
      existentes: ordenados,
    };
  }

  async criar(data: EquipamentoCriarInput) {
    const payload = { ...data };
    delete payload.codigo;

    if (payload.descricao) {
      payload.descricao = payload.descricao.toUpperCase();
      const exists = await this.prisma.equipamento.findFirst({
        where: { descricao: normalize(payload.descricao) },
      });
      if (exists) throw new AppError(409, 'Equipamento já cadastrado');
    }

    if (await patrimonioJaUtilizado(this.prisma, payload.numeroPatrimonio)) {
      throw new AppError(409, 'Patrimônio já cadastrado');
    }

    return criarComCodigoSequencial(
      async () => (await this.proximoCodigo()).codigo,
      (codigo) =>
        this.prisma.equipamento.create({ data: { ...payload, codigo } }),
      'Não foi possível gerar o código do equipamento',
    );
  }

  async atualizar(id: number, data: EquipamentoAtualizarInput) {
    await this.detalhar(id);

    const payload = { ...data };
    delete payload.codigo;

    if (payload.descricao) {
      payload.descricao = payload.descricao.toUpperCase();
      const exists = await this.prisma.equipamento.findFirst({
        where: { descricao: normalize(payload.descricao), NOT: { id } },
      });
      if (exists) throw new AppError(409, 'Equipamento já cadastrado');
    }

    if (
      await patrimonioJaUtilizado(this.prisma, payload.numeroPatrimonio, {
        tabela: 'equipamento',
        id,
      })
    ) {
      throw new AppError(409, 'Patrimônio já cadastrado');
    }

    return this.prisma.equipamento.update({
      where: { id },
      data: payload,
    });
  }

  async excluir(id: number) {
    await this.detalhar(id);
    return this.prisma.equipamento.update({
      where: { id },
      data: { ativo: false },
    });
  }
}
