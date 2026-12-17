import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { StatusMaterial, TipoMaterial } from '@prisma/client';
import {
  type LookupCrud,
  LookupService,
} from '../common/services/lookup.service.js';
import { AppError } from '../lib/errors.js';
import { normalize } from '../lib/utils.js';
import { ListasComprasService } from '../listas-compras/listas-compras.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface MaterialInputDto {
  nome: string;
  tipo: TipoMaterial;
  categoriaId?: number | null;
  unidadeId: number;
  revendedorId?: number | null;
  fabricanteId?: number | null;
  obraId?: number | null;
  quantidadeMinima?: number | null;
  custoUnitario?: number | null;
}

export interface MaterialUpdateDto {
  nome?: string;
  tipo?: TipoMaterial;
  categoriaId?: number | null;
  unidadeId?: number;
  revendedorId?: number | null;
  fabricanteId?: number | null;
  obraId?: number | null;
  quantidadeMinima?: number | null;
  custoUnitario?: number | null;
  status?: StatusMaterial;
}

export interface MaterialMovimentoDto {
  quantidade: number;
  observacao?: string;
}

@Injectable()
export class MateriaisService {
  private readonly logger = new Logger(MateriaisService.name);
  private readonly categorias: LookupCrud;
  private readonly subcategorias: LookupCrud;
  private readonly fabricantes: LookupCrud;
  private readonly cores: LookupCrud;
  private readonly unidadesMedida: LookupCrud;

  constructor(
    private readonly prisma: PrismaService,
    private readonly lookup: LookupService,
    @Optional() private readonly listasCompras?: ListasComprasService,
  ) {
    this.categorias = this.lookup.criarCrud(this.prisma.categoria, {
      labelSingular: 'Categoria',
      duplicateMessage: () => 'Categoria já cadastrada',
      tipoInsumo: 'MATERIAL',
    });
    this.subcategorias = this.lookup.criarCrud(this.prisma.subcategoria, {
      labelSingular: 'Subcategoria',
      duplicateMessage: () => 'Subcategoria já cadastrada',
      tipoInsumo: 'MATERIAL',
    });
    this.fabricantes = this.lookup.criarCrud(this.prisma.fabricante, {
      labelSingular: 'Fabricante',
      duplicateMessage: () => 'Fabricante já cadastrado',
      tipoInsumo: 'MATERIAL',
    });
    this.cores = this.lookup.criarCrud(this.prisma.cor, {
      labelSingular: 'Cor',
      duplicateMessage: () => 'Cor já cadastrada',
      tipoInsumo: 'MATERIAL',
      relacaoTipos: true,
    });
    this.unidadesMedida = this.lookup.criarCrud(this.prisma.unidadeMedida, {
      labelSingular: 'Unidade de medida',
      duplicateMessage: () => 'Unidade de medida já cadastrada',
      tipoInsumo: 'MATERIAL',
    });
  }

  // --- CRUD Tipos de Despesas Extras ---

  async listarTiposDespesas(ativo?: boolean) {
    return this.prisma.tipoDespesa.findMany({
      where: {
        tipoInsumo: 'DESPESAS_EXTRAS',
        ...(ativo === undefined ? {} : { ativo }),
      },
      orderBy: [{ ordem: 'asc' }, { nome: 'asc' }],
    });
  }

  async criarTipoDespesa(data: {
    nome: string;
    descricao?: string;
    requerObra?: boolean;
    ordem?: number;
  }) {
    const nomeTrim = data.nome.trim();
    const exists = await this.prisma.tipoDespesa.findFirst({
      where: { nome: normalize(nomeTrim), tipoInsumo: 'DESPESAS_EXTRAS' },
    });
    if (exists) throw new AppError(409, 'Tipo de despesa já cadastrado');

    return this.prisma.tipoDespesa.create({
      data: {
        nome: nomeTrim,
        descricao: data.descricao?.trim() || null,
        requerObra: !!data.requerObra,
        ordem: data.ordem ?? 0,
        ativo: true,
        tipoInsumo: 'DESPESAS_EXTRAS',
      },
    });
  }

  async atualizarTipoDespesa(
    id: number,
    data: {
      nome?: string;
      descricao?: string;
      requerObra?: boolean;
      ativo?: boolean;
      ordem?: number;
    },
  ) {
    if (data.nome) {
      const nomeTrim = data.nome.trim();
      const exists = await this.prisma.tipoDespesa.findFirst({
        where: {
          nome: normalize(nomeTrim),
          tipoInsumo: 'DESPESAS_EXTRAS',
          NOT: { id },
        },
      });
      if (exists) throw new AppError(409, 'Tipo de despesa já cadastrado');
      data.nome = nomeTrim;
    }

    return this.prisma.tipoDespesa.update({
      where: { id },
      data: {
        ...(data.nome !== undefined && { nome: data.nome }),
        ...(data.descricao !== undefined && {
          descricao: data.descricao?.trim() || null,
        }),
        ...(data.requerObra !== undefined && { requerObra: data.requerObra }),
        ...(data.ativo !== undefined && { ativo: data.ativo }),
        ...(data.ordem !== undefined && { ordem: data.ordem }),
      },
    });
  }

  async desativarTipoDespesa(id: number) {
    return this.prisma.tipoDespesa.update({
      where: { id },
      data: { ativo: false },
    });
  }

  private async validarRegrasDespesaExtra(
    tipo: TipoMaterial,
    obraId?: number | null,
  ) {
    if (tipo !== 'DESPESAS_EXTRAS') return;

    if (obraId) {
      const obra = await this.prisma.obra.findUnique({
        where: { id: obraId },
      });
      if (!obra) {
        throw new BadRequestException('Obra informada não foi encontrada');
      }
    }
  }

  async listar(params?: { q?: string; tipo?: TipoMaterial; obraId?: number }) {
    const where: Record<string, unknown> = {};
    if (params?.q) {
      where.nome = { contains: params.q };
    }
    if (params?.tipo) {
      where.tipo = params.tipo;
    }
    if (params?.obraId) {
      where.obraId = params.obraId;
    }

    const itens = await this.prisma.material.findMany({
      where,
      include: {
        saldo: true,
        categoria: true,
        unidade: true,
        revendedor: true,
        fabricante: true,
        obra: {
          select: {
            id: true,
            codigo: true,
            atendimento: {
              select: {
                id: true,
                user: {
                  select: { id: true, nome: true },
                },
              },
            },
          },
        },
        movimentos: {
          take: 10,
          orderBy: { createdAt: 'desc' },
          include: {
            registradoPor: {
              select: { id: true, nome: true },
            },
          },
        },
        itensListaCompra: {
          where: { status: 'CONFERIDO' },
          select: { quantidade: true },
        },
      },
      orderBy: { nome: 'asc' },
    });

    return itens.map((m) => {
      const totalConferido =
        m.itensListaCompra?.reduce((acc, i) => acc + Number(i.quantidade), 0) ??
        0;
      const estoqueAtual =
        (m.quantidadeMinima != null ? Number(m.quantidadeMinima) : 0) +
        totalConferido;
      return {
        ...m,
        totalConferido,
        estoqueAtual,
      };
    });
  }

  async lookups() {
    const [
      categorias,
      subcategorias,
      fabricantes,
      cores,
      unidadesMedida,
      revendedores,
      tiposDespesas,
      obras,
    ] = await Promise.all([
      this.prisma.categoria.findMany({
        where: { ativo: true, tipoInsumo: 'MATERIAL' },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.subcategoria.findMany({
        where: { ativo: true, tipoInsumo: 'MATERIAL' },
        include: { categoria: true },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.fabricante.findMany({
        where: { ativo: true, tipoInsumo: 'MATERIAL' },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.cor.findMany({
        where: { ativo: true, tipos: { some: { tipoInsumo: 'MATERIAL' } } },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.unidadeMedida.findMany({
        where: { ativo: true },
        distinct: ['nome'],
        orderBy: [{ ordem: 'asc' }, { nome: 'asc' }],
      }),
      this.prisma.revendedor.findMany({
        where: { ativo: true },
        distinct: ['nome'],
        orderBy: { nome: 'asc' },
      }),
      this.prisma.tipoDespesa.findMany({
        where: { ativo: true, tipoInsumo: 'DESPESAS_EXTRAS' },
        orderBy: [{ ordem: 'asc' }, { nome: 'asc' }],
      }),
      this.prisma.obra.findMany({
        where: { status: { in: ['EM_PREPARACAO', 'EM_EXECUCAO'] } },
        select: {
          id: true,
          codigo: true,
          atendimento: {
            select: {
              id: true,
              user: { select: { id: true, nome: true } },
            },
          },
        },
        orderBy: { codigo: 'desc' },
      }),
    ]);
    return {
      categorias,
      subcategorias,
      fabricantes,
      cores,
      unidadesMedida,
      revendedores,
      tiposDespesas,
      obras,
    };
  }

  async detalhar(id: number) {
    const material = await this.prisma.material.findUnique({
      where: { id },
      include: {
        saldo: true,
        categoria: true,
        unidade: true,
        revendedor: true,
        fabricante: true,
        obra: {
          select: {
            id: true,
            codigo: true,
            atendimento: {
              select: {
                id: true,
                user: {
                  select: { id: true, nome: true },
                },
              },
            },
          },
        },
        movimentos: {
          orderBy: { createdAt: 'desc' },
          include: {
            registradoPor: {
              select: { id: true, nome: true },
            },
          },
        },
        itensListaCompra: {
          where: { status: 'CONFERIDO' },
          select: { quantidade: true },
        },
      },
    });

    if (!material) return null;
    const totalConferido =
      material.itensListaCompra?.reduce(
        (acc, i) => acc + Number(i.quantidade),
        0,
      ) ?? 0;
    const estoqueAtual =
      (material.quantidadeMinima != null
        ? Number(material.quantidadeMinima)
        : 0) + totalConferido;
    return {
      ...material,
      totalConferido,
      estoqueAtual,
    };
  }

  async criar(dto: MaterialInputDto) {
    const nomeUpper = dto.nome.toUpperCase();
    const exists = await this.prisma.material.findFirst({
      where: { nome: normalize(nomeUpper), status: 'ATIVO' },
    });
    if (exists) throw new AppError(409, 'Material já cadastrado');

    await this.validarRegrasDespesaExtra(dto.tipo, dto.obraId);

    return this.prisma.material.create({
      data: {
        nome: nomeUpper,
        tipo: dto.tipo,
        categoriaId: dto.categoriaId ?? null,
        unidadeId: dto.unidadeId,
        revendedorId: dto.revendedorId !== undefined ? dto.revendedorId : null,
        fabricanteId: dto.fabricanteId ?? null,
        obraId: dto.obraId ?? null,
        quantidadeMinima:
          dto.quantidadeMinima !== undefined ? dto.quantidadeMinima : null,
        custoUnitario:
          dto.custoUnitario !== undefined ? dto.custoUnitario : null,
        saldo: {
          create: {
            saldo: 0,
          },
        },
      },
      include: {
        saldo: true,
        categoria: true,
        unidade: true,
        revendedor: true,
        fabricante: true,
        obra: {
          select: {
            id: true,
            codigo: true,
            atendimento: {
              select: {
                id: true,
                user: {
                  select: { id: true, nome: true },
                },
              },
            },
          },
        },
      },
    });
  }

  async atualizar(id: number, dto: MaterialUpdateDto) {
    const atual = await this.detalhar(id);
    if (!atual) {
      throw new NotFoundException(`Material com ID ${id} não encontrado`);
    }

    if (dto.nome) {
      const nomeUpper = dto.nome.toUpperCase();
      const exists = await this.prisma.material.findFirst({
        where: { nome: normalize(nomeUpper), NOT: { id }, status: 'ATIVO' },
      });
      if (exists) throw new AppError(409, 'Material já cadastrado');
    }

    const tipoFinal = dto.tipo ?? atual.tipo;
    const obraFinal = dto.obraId !== undefined ? dto.obraId : atual.obraId;

    await this.validarRegrasDespesaExtra(tipoFinal, obraFinal);

    return this.prisma.material.update({
      where: { id },
      data: {
        ...(dto.nome !== undefined && { nome: dto.nome.toUpperCase() }),
        ...(dto.tipo !== undefined && { tipo: dto.tipo }),
        ...(dto.categoriaId !== undefined && {
          categoriaId: dto.categoriaId ?? null,
        }),
        ...(dto.unidadeId !== undefined && { unidadeId: dto.unidadeId }),
        ...(dto.revendedorId !== undefined && {
          revendedorId: dto.revendedorId,
        }),
        ...(dto.fabricanteId !== undefined && {
          fabricanteId: dto.fabricanteId ?? null,
        }),
        ...(dto.obraId !== undefined && {
          obraId: dto.obraId ?? null,
        }),
        ...(dto.quantidadeMinima !== undefined && {
          quantidadeMinima: dto.quantidadeMinima,
        }),
        ...(dto.custoUnitario !== undefined && {
          custoUnitario: dto.custoUnitario,
        }),
        ...(dto.status !== undefined && { status: dto.status }),
      },
      include: {
        saldo: true,
        categoria: true,
        unidade: true,
        revendedor: true,
        fabricante: true,
        obra: {
          select: {
            id: true,
            codigo: true,
            atendimento: {
              select: {
                id: true,
                user: {
                  select: { id: true, nome: true },
                },
              },
            },
          },
        },
      },
    });
  }

  async registrarEntrada(
    id: number,
    dto: MaterialMovimentoDto,
    userId?: number,
  ) {
    if (dto.quantidade <= 0) {
      throw new BadRequestException(
        'A quantidade de entrada deve ser maior que zero.',
      );
    }

    await this.detalhar(id);

    return this.prisma.$transaction(async (tx) => {
      const saldoAtualObj = await tx.saldoEstoque.findUnique({
        where: { materialId: id },
      });
      const saldoAtual = saldoAtualObj ? Number(saldoAtualObj.saldo) : 0;
      const novoSaldo = saldoAtual + dto.quantidade;

      await tx.saldoEstoque.upsert({
        where: { materialId: id },
        create: { materialId: id, saldo: novoSaldo },
        update: { saldo: novoSaldo },
      });

      await tx.movimentoEstoque.create({
        data: {
          materialId: id,
          tipo: 'ENTRADA',
          quantidade: dto.quantidade,
          saldoApos: novoSaldo,
          observacao: dto.observacao || null,
          registradoPorId: userId || null,
        },
      });

      return novoSaldo;
    });
  }

  // --- CRUD para Lookups de Materiais ---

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
      ativo?: boolean;
      ordem?: number;
    },
  ) {
    return this.categorias.atualizar(id, data);
  }
  async desativarCategoria(id: number) {
    return this.categorias.desativar(id);
  }

  async listarSubcategorias() {
    return this.prisma.subcategoria.findMany({
      where: { ativo: true, tipoInsumo: 'MATERIAL' },
      include: { categoria: true },
      orderBy: { nome: 'asc' },
    });
  }
  async criarSubcategoria(data: {
    categoriaId: number;
    nome: string;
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
      ativo?: boolean;
      ordem?: number;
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
  async criarMarca(data: { nome: string }) {
    return this.fabricantes.criar(data);
  }
  async atualizarMarca(id: number, data: { nome?: string; ativo?: boolean }) {
    return this.fabricantes.atualizar(id, data);
  }
  async desativarMarca(id: number) {
    return this.fabricantes.desativar(id);
  }

  async listarCores() {
    return this.cores.listar();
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

  async listarUnidadesMedida() {
    return this.unidadesMedida.listar();
  }
  async criarUnidadeMedida(data: { nome: string }) {
    return this.unidadesMedida.criar(data);
  }
  async atualizarUnidadeMedida(
    id: number,
    data: { nome?: string; ativo?: boolean },
  ) {
    return this.unidadesMedida.atualizar(id, data);
  }
  async desativarUnidadeMedida(id: number) {
    return this.unidadesMedida.desativar(id);
  }

  async excluir(id: number) {
    await this.detalhar(id);
    return this.prisma.material.delete({ where: { id } });
  }

  async registrarSaida(id: number, dto: MaterialMovimentoDto, userId?: number) {
    if (dto.quantidade <= 0) {
      throw new BadRequestException(
        'A quantidade de saída deve ser maior que zero.',
      );
    }

    const material = await this.detalhar(id);

    const novoSaldo = await this.prisma.$transaction(async (tx) => {
      const saldoAtualObj = await tx.saldoEstoque.findUnique({
        where: { materialId: id },
      });
      const saldoAtual = saldoAtualObj ? Number(saldoAtualObj.saldo) : 0;
      const saldoFinal = saldoAtual - dto.quantidade;

      await tx.saldoEstoque.upsert({
        where: { materialId: id },
        create: { materialId: id, saldo: saldoFinal },
        update: { saldo: saldoFinal },
      });

      await tx.movimentoEstoque.create({
        data: {
          materialId: id,
          tipo: 'SAIDA',
          quantidade: dto.quantidade,
          saldoApos: saldoFinal,
          observacao: dto.observacao || null,
          registradoPorId: userId || null,
        },
      });

      return saldoFinal;
    });

    // Pós-commit: estoque mínimo gera item automático na lista de compras.
    // Despesas Extras ficam de fora (manual). Falha aqui nunca derruba a saída.
    if (this.listasCompras && material?.tipo === 'MATERIAL' && userId) {
      try {
        await this.listasCompras.verificarEstoqueMinimo({
          tipo: 'MATERIAL',
          materialId: id,
          quantidadeMinima: Number(material.quantidadeMinima ?? 0),
          saldoAtual: novoSaldo,
          usuarioId: userId,
          revendedorId: material.revendedorId ?? null,
          valorUnitario:
            material.custoUnitario != null
              ? Number(material.custoUnitario)
              : null,
        });
      } catch (err) {
        this.logger.warn(
          `Falha ao verificar estoque mínimo do material ${id}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    return novoSaldo;
  }
}
