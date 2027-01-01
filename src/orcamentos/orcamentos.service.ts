import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppError } from '../lib/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { StatusOrcamento } from '../schemas/enums.js';
import {
  aprovarOrcamentoSchema,
  type PagamentoAprovacaoInput,
} from '../schemas/orcamentos.js';
import type { CriarOrcamentoDto } from './dto/orcamentos.dto.js';
import {
  despesaValorTotal,
  episValor,
  gerarCronogramaParcelas,
  materiaisValor,
  moValorTotal,
  round2,
  valorComDesconto,
  valorTotalOrcamento,
} from './orcamento-calculo.js';

const includeResumo = {
  atendimento: {
    select: {
      id: true,
      user: { select: { id: true, nome: true } },
    },
  },
  user: { select: { id: true, nome: true } },
  obra: {
    select: {
      id: true,
      codigo: true,
      status: true,
      dataInicioPrevista: true,
    },
  },
  servicoMarketing: { select: { id: true, titulo: true } },
  ficha: { select: { id: true } },
  imagens: {
    orderBy: { ordem: 'asc' as const },
    select: { id: true, url: true, ordem: true },
  },
  _count: { select: { atividades: true } },
} satisfies Prisma.OrcamentoInclude;

const includeDetalhe = {
  atendimento: { include: { user: true } },
  endereco: true,
  ficha: true,
  servicoMarketing: true,
  obra: true,
  user: true,
  imagens: { orderBy: { ordem: 'asc' as const } },
  despesas: { orderBy: { ordem: 'asc' as const } },
  atividades: {
    orderBy: { ordem: 'asc' as const },
    include: {
      materiais: {
        include: { material: { select: { id: true, nome: true } } },
      },
      epis: {
        include: {
          epi: {
            select: {
              id: true,
              nome: true,
              codigo: true,
              numeroPatrimonio: true,
            },
          },
        },
      },
    },
  },
  _count: { select: { atividades: true } },
} satisfies Prisma.OrcamentoInclude;

@Injectable()
export class OrcamentosService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(params?: {
    status?: StatusOrcamento;
    q?: string;
    atendimentoId?: number;
  }) {
    const where: Prisma.OrcamentoWhereInput = {};

    if (params?.status) {
      where.status = params.status;
    }

    if (params?.atendimentoId) {
      where.atendimentoId = params.atendimentoId;
    }

    if (params?.q) {
      where.OR = [
        { codigo: { contains: params.q } },
        { observacoes: { contains: params.q } },
        { atendimento: { user: { nome: { contains: params.q } } } },
      ];
    }

    return this.prisma.orcamento.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: includeResumo,
    });
  }

  async detalhar(id: number) {
    const orcamento = await this.prisma.orcamento.findFirst({
      where: { id },
      include: includeDetalhe,
    });
    if (!orcamento) throw new AppError(404, 'Orçamento não encontrado');
    return orcamento;
  }

  async listarDoUsuario(userId: number) {
    return this.prisma.orcamento.findMany({
      where: { userId },
      include: includeResumo,
      orderBy: { createdAt: 'desc' },
    });
  }

  async detalharParaUsuario(userId: number, id: number) {
    const dono = await this.prisma.orcamento.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!dono) throw new AppError(404, 'Orçamento não encontrado');
    return this.detalhar(id);
  }

  async criar(dto: CriarOrcamentoDto, userId: number) {
    const atendimento = await this.prisma.atendimento.findUnique({
      where: { id: dto.atendimentoId },
      select: { userId: true, status: true, visitaSolicitada: true },
    });
    if (!atendimento) throw new AppError(404, 'Atendimento não encontrado');

    if (atendimento.status !== 'ORCAMENTAMENTO') {
      throw new AppError(
        400,
        'Atendimento deve estar em ORCAMENTAMENTO para gerar orçamento',
      );
    }

    if (atendimento.visitaSolicitada) {
      if (!dto.agendamentoId || !dto.visitaId) {
        throw new AppError(
          400,
          'Informe agendamentoId e visitaId da visita realizada',
        );
      }
      const visita = await this.prisma.visitaTecnica.findUnique({
        where: { id: dto.visitaId },
        select: { atendimentoId: true, agendamentoId: true },
      });
      if (
        !visita ||
        visita.atendimentoId !== dto.atendimentoId ||
        visita.agendamentoId !== dto.agendamentoId
      ) {
        throw new AppError(
          400,
          'Visita não pertence ao atendimento/agendamento informado',
        );
      }
    } else if (dto.agendamentoId != null || dto.visitaId != null) {
      throw new AppError(
        400,
        'Atendimento não tem visita solicitada para vincular agendamento/visita',
      );
    }

    await this.validarRefsCabecalho(dto);
    const codigo = await this.gerarCodigo();
    const { linhas, despesas, total } = await this.montarAtividades(dto);
    const imagens = await this.resolverImagens(dto.imagens);

    const validade = dto.validade
      ? new Date(dto.validade)
      : this.validadePadrao();

    const dados = {
      codigo,
      atendimentoId: dto.atendimentoId,
      visitaId: dto.visitaId ?? null,
      agendamentoId: dto.agendamentoId ?? null,
      userId: atendimento.userId,
      enderecoId: dto.enderecoId ?? null,
      servicoMarketingId: dto.servicoMarketingId ?? null,
      urgencia: dto.urgencia,
      status: 'RASCUNHO' as const,
      areaM2: dto.areaM2 ?? null,
      valorM2: dto.valorM2 ?? null,
      valorTotal: total,
      validade,
      observacoes: dto.observacoes ?? null,
      sugestoesPagamento: dto.sugestoesPagamento ?? Prisma.DbNull,
      criadoPorId: userId,
      atividades: { create: linhas },
      despesas: { create: despesas },
      ...(imagens && imagens.length > 0
        ? {
            imagens: {
              create: imagens.map((url, ordem) => ({ url, ordem })),
            },
          }
        : {}),
      ...(dto.ficha ? { ficha: { create: { ...dto.ficha } } } : {}),
    };

    // ORM-NNN pode colidir (corrida entre clientes, códigos legados) → nova tentativa.
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      const codigoTentativa =
        tentativa === 0 ? codigo : await this.gerarCodigo();
      try {
        return await this.prisma.orcamento.create({
          data: { ...dados, codigo: codigoTentativa },
          include: includeResumo,
        });
      } catch (e) {
        if (
          !(e instanceof Prisma.PrismaClientKnownRequestError) ||
          e.code !== 'P2002'
        ) {
          throw e;
        }
      }
    }
    throw new AppError(409, 'Não foi possível gerar o código do orçamento');
  }

  async atualizar(id: number, dto: CriarOrcamentoDto) {
    const orcamento = await this.prisma.orcamento.findUnique({
      where: { id },
    });
    if (!orcamento) throw new AppError(404, 'Orçamento não encontrado');
    if (orcamento.status !== 'RASCUNHO' && orcamento.status !== 'ENVIADO') {
      throw new AppError(
        409,
        `Orçamento não pode ser editado (status: ${orcamento.status})`,
      );
    }

    const atendimento = await this.prisma.atendimento.findUnique({
      where: { id: dto.atendimentoId },
      select: { userId: true },
    });
    if (!atendimento) throw new AppError(404, 'Atendimento não encontrado');

    await this.validarRefsCabecalho(dto, { incluirVisita: true });
    const { linhas, despesas, total } = await this.montarAtividades(dto);
    const imagens = await this.resolverImagens(dto.imagens);
    const imagensAtuais =
      imagens === undefined
        ? []
        : await this.prisma.orcamentoImagem.findMany({
            where: { orcamentoId: id },
            select: { url: true },
          });

    const resultado = await this.prisma.$transaction(async (tx) => {
      await tx.orcamento.update({
        where: { id },
        data: {
          atendimentoId: dto.atendimentoId,
          userId: atendimento.userId,
          visitaId: dto.visitaId ?? null,
          enderecoId: dto.enderecoId ?? null,
          servicoMarketingId: dto.servicoMarketingId ?? null,
          urgencia: dto.urgencia,
          areaM2: dto.areaM2 ?? null,
          valorM2: dto.valorM2 ?? null,
          valorTotal: total,
          observacoes: dto.observacoes ?? null,
          sugestoesPagamento: dto.sugestoesPagamento ?? Prisma.DbNull,
          ...(dto.validade ? { validade: new Date(dto.validade) } : {}),
        },
      });

      if (dto.ficha !== undefined) {
        await tx.orcamentoObraFicha.upsert({
          where: { orcamentoId: id },
          update: { ...dto.ficha },
          create: { orcamentoId: id, ...dto.ficha },
        });
      }

      await tx.orcamentoAtividade.deleteMany({ where: { orcamentoId: id } });
      for (const linha of linhas) {
        await tx.orcamentoAtividade.create({
          data: { ...linha, orcamentoId: id },
        });
      }

      await tx.orcamentoDespesaAdicional.deleteMany({
        where: { orcamentoId: id },
      });
      for (const despesa of despesas) {
        await tx.orcamentoDespesaAdicional.create({
          data: { ...despesa, orcamentoId: id },
        });
      }

      if (imagens !== undefined) {
        await tx.orcamentoImagem.deleteMany({ where: { orcamentoId: id } });
        for (const [ordem, url] of imagens.entries()) {
          await tx.orcamentoImagem.create({
            data: { orcamentoId: id, url, ordem },
          });
        }
      }

      return tx.orcamento.findUnique({
        where: { id },
        include: includeDetalhe,
      });
    });

    if (imagens !== undefined) {
      const mantidas = new Set(imagens);
      await Promise.all(
        imagensAtuais
          .map((i) => i.url)
          .filter((url) => !mantidas.has(url))
          .map((url) => this.removerArquivo(url)),
      );
    }

    return resultado;
  }

  async remover(id: number) {
    const orcamento = await this.prisma.orcamento.findUnique({
      where: { id },
    });
    if (!orcamento) throw new AppError(404, 'Orçamento não encontrado');
    if (orcamento.status !== 'RASCUNHO')
      throw new AppError(409, 'Só é possível excluir orçamentos em rascunho');

    const imagens = await this.prisma.orcamentoImagem.findMany({
      where: { orcamentoId: id },
      select: { url: true },
    });

    await this.prisma.$transaction([
      this.prisma.orcamentoObraFicha.deleteMany({
        where: { orcamentoId: id },
      }),
      this.prisma.orcamentoAtividade.deleteMany({ where: { orcamentoId: id } }),
      this.prisma.orcamentoDespesaAdicional.deleteMany({
        where: { orcamentoId: id },
      }),
      this.prisma.orcamento.delete({ where: { id } }),
    ]);

    await Promise.all(imagens.map((i) => this.removerArquivo(i.url)));

    return { ok: true };
  }

  /**
   * Converte data URLs WebP recebidas do navegador em arquivos e devolve as
   * URLs públicas. Caminhos `/uploads/orcamentos/...` já salvos são mantidos
   * (imagens preservadas na edição). Máximo de 4 imagens por orçamento.
   */
  private async resolverImagens(
    imagens?: string[],
  ): Promise<string[] | undefined> {
    if (imagens === undefined) return undefined;
    const urls: string[] = [];
    for (const item of imagens.slice(0, 4)) {
      const valor = item.trim();
      if (valor.startsWith('data:image/')) {
        urls.push(await this.salvarImagemDataUrl(valor));
      } else if (valor.startsWith('/uploads/orcamentos/')) {
        urls.push(valor);
      } else {
        throw new AppError(400, 'Formato de imagem inválido');
      }
    }
    return urls;
  }

  private async salvarImagemDataUrl(dataUrl: string): Promise<string> {
    const base64 = dataUrl.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    const buffer = Buffer.from(base64, 'base64');
    if (buffer.length === 0) throw new AppError(400, 'Imagem inválida');

    const dir = path.join(process.cwd(), 'uploads', 'orcamentos');
    await fs.mkdir(dir, { recursive: true });

    const nome = `${Date.now()}_${randomUUID().slice(0, 8)}.webp`;
    await fs.writeFile(path.join(dir, nome), buffer);
    return `/uploads/orcamentos/${nome}`;
  }

  private async removerArquivo(url: string): Promise<void> {
    if (!url.startsWith('/uploads/orcamentos/')) return;
    try {
      await fs.unlink(path.join(process.cwd(), url.replace(/^\//, '')));
    } catch {
      // Arquivo já removido/ausente: nada a fazer.
    }
  }

  private async gerarCodigo(): Promise<string> {
    // Só os códigos ORM-NNN entram na sequência: códigos legados/de seed
    // (ex.: "seed2-abc-ORC") não terminam em número e quebravam a lógica.
    const existentes = await this.prisma.orcamento.findMany({
      where: { codigo: { startsWith: 'ORM-' } },
      select: { codigo: true },
    });
    let max = 0;
    for (const { codigo } of existentes) {
      const m = codigo.match(/^ORM-(\d+)$/);
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `ORM-${String(max + 1).padStart(3, '0')}`;
  }

  private validadePadrao(): Date {
    const validade = new Date();
    validade.setDate(validade.getDate() + 30);
    return validade;
  }

  /** Valida uma lista de referências (FK) antes de gravar; falha com 409 clara. */
  private async exigirExistencias(
    tipo: string,
    ids: (number | null | undefined)[],
    buscar: (idsUnicos: number[]) => Promise<Array<{ id: number }>>,
    acao = 'atualize o campo e tente novamente',
  ): Promise<void> {
    const unicos = [
      ...new Set(ids.filter((i): i is number => typeof i === 'number')),
    ];
    if (unicos.length === 0) return;
    const encontrados = await buscar(unicos);
    this.conferirExistencias(tipo, unicos, encontrados, acao);
  }

  /** Mesma validação reaproveitando uma consulta já feita (material/epi). */
  private conferirExistencias(
    tipo: string,
    ids: (number | null | undefined)[],
    encontrados: Array<{ id: number }>,
    acao: string,
  ): void {
    const unicos = [
      ...new Set(ids.filter((i): i is number => typeof i === 'number')),
    ];
    const achados = new Set(encontrados.map((r) => r.id));
    const faltando = unicos.filter((i) => !achados.has(i));
    if (faltando.length > 0) {
      throw new AppError(
        409,
        `${tipo} não existe mais: #${faltando.join(', #')} — ${acao}`,
      );
    }
  }

  private async exigirExistenciasLote(
    consultas: Array<{
      tipo: string;
      ids: (number | null | undefined)[];
      buscar: (idsUnicos: number[]) => Promise<Array<{ id: number }>>;
      acao?: string;
    }>,
  ): Promise<void> {
    for (const c of consultas) {
      await this.exigirExistencias(c.tipo, c.ids, c.buscar, c.acao);
    }
  }

  /** Valida referências do cabeçalho do orçamento (FK diretas) antes de gravar. */
  private async validarRefsCabecalho(
    dto: CriarOrcamentoDto,
    opts: { incluirVisita?: boolean } = {},
  ): Promise<void> {
    const consultas: Array<{
      tipo: string;
      ids: (number | null | undefined)[];
      buscar: (idsUnicos: number[]) => Promise<Array<{ id: number }>>;
    }> = [
      {
        tipo: 'Endereço',
        ids: [dto.enderecoId],
        buscar: (ids) =>
          this.prisma.endereco.findMany({
            where: { id: { in: ids } },
            select: { id: true },
          }),
      },
      {
        tipo: 'Serviço de marketing',
        ids: [dto.servicoMarketingId],
        buscar: (ids) =>
          this.prisma.servicoMarketing.findMany({
            where: { id: { in: ids } },
            select: { id: true },
          }),
      },
    ];
    if (opts.incluirVisita) {
      consultas.push({
        tipo: 'Visita técnica',
        ids: [dto.visitaId],
        buscar: (ids) =>
          this.prisma.visitaTecnica.findMany({
            where: { id: { in: ids } },
            select: { id: true },
          }),
      });
    }
    await this.exigirExistenciasLote(consultas);
  }

  private async montarAtividades(dto: CriarOrcamentoDto) {
    const linhasDto = dto.atividades.flatMap((a) => a.linhas);

    await this.exigirExistenciasLote([
      {
        tipo: 'Etapa',
        ids: dto.atividades.map((a) => a.etapaId),
        buscar: (ids) =>
          this.prisma.etapa.findMany({
            where: { id: { in: ids } },
            select: { id: true },
          }),
      },
      {
        tipo: 'Sub-serviço',
        ids: dto.atividades.map((a) => a.subServicoId),
        buscar: (ids) =>
          this.prisma.subServico.findMany({
            where: { id: { in: ids } },
            select: { id: true },
          }),
      },
      {
        tipo: 'Verbo',
        ids: linhasDto.map((l) => l.verboId),
        buscar: (ids) =>
          this.prisma.verbo.findMany({
            where: { id: { in: ids } },
            select: { id: true },
          }),
      },
      {
        tipo: 'Objeto',
        ids: linhasDto.map((l) => l.objetoId),
        buscar: (ids) =>
          this.prisma.objeto.findMany({
            where: { id: { in: ids } },
            select: { id: true },
          }),
      },
      {
        tipo: 'Local da obra',
        ids: linhasDto.map((l) => l.localId),
        buscar: (ids) =>
          this.prisma.localObra.findMany({
            where: { id: { in: ids } },
            select: { id: true },
          }),
      },
      {
        tipo: 'Característica',
        ids: linhasDto.map((l) => l.caracteristicaId),
        buscar: (ids) =>
          this.prisma.caracteristica.findMany({
            where: { id: { in: ids } },
            select: { id: true },
          }),
      },
      {
        tipo: 'Unidade de medida',
        ids: linhasDto.map((l) => l.unidadeId),
        buscar: (ids) =>
          this.prisma.unidadeMedida.findMany({
            where: { id: { in: ids } },
            select: { id: true },
          }),
      },
    ]);

    const materialIds = [
      ...new Set(
        dto.atividades.flatMap((a) =>
          a.linhas.flatMap((l) => l.materiais.map((m) => m.materialId)),
        ),
      ),
    ];
    const materiais = materialIds.length
      ? await this.prisma.material.findMany({
          where: { id: { in: materialIds } },
          select: { id: true, custoUnitario: true },
        })
      : [];
    this.conferirExistencias(
      'Material',
      materialIds,
      materiais,
      'remova o item da linha ou troque por um material existente',
    );
    const custo = (materialId: number): number => {
      const m = materiais.find((x) => x.id === materialId);
      return m?.custoUnitario != null ? Number(m.custoUnitario) : 0;
    };

    const epiIds = [
      ...new Set(
        dto.atividades.flatMap((a) =>
          a.linhas.flatMap((l) => l.epis.map((e) => e.epiId)),
        ),
      ),
    ];
    const epis = epiIds.length
      ? await this.prisma.epi.findMany({
          where: { id: { in: epiIds } },
          select: { id: true, custoUnitario: true },
        })
      : [];
    this.conferirExistencias(
      'EPI',
      epiIds,
      epis,
      'remova o item da linha ou troque por um EPI existente',
    );
    // precedência: preço do cadastro > preço enviado no dto > 0
    const custoEpi = (epiId: number, enviado?: number | null): number => {
      const e = epis.find((x) => x.id === epiId);
      if (e?.custoUnitario != null) return Number(e.custoUnitario);
      return enviado ?? 0;
    };

    let ordem = 0;
    const linhasTotais: number[] = [];
    const despesas = (dto.despesas ?? []).map((d, i) => ({
      categoria: d.categoria,
      descricao: d.descricao,
      quantidade: d.quantidade,
      valorUnitario: d.valorUnitario,
      valorTotal: despesaValorTotal(d),
      ordem: i,
    }));
    const linhas = dto.atividades.flatMap((a) =>
      a.linhas.map((l) => {
        const mo = moValorTotal(l);
        const matsComCusto = l.materiais.map((m) => ({
          materialId: m.materialId,
          quantidade: m.quantidade,
          custoUnitario: custo(m.materialId),
        }));
        const episComCusto = l.epis.map((e) => ({
          epiId: e.epiId,
          quantidade: e.quantidade,
          custoUnitario: custoEpi(e.epiId, e.custoUnitario),
        }));
        const matsValor = valorComDesconto(
          materiaisValor(matsComCusto),
          l.materiaisDescontoPct,
        );
        const episVal = valorComDesconto(
          episValor(episComCusto),
          l.episDescontoPct,
        );
        const totalLinha = round2(mo + matsValor + episVal);
        linhasTotais.push(totalLinha);
        return {
          etapaId: a.etapaId,
          subServicoId: a.subServicoId,
          titulo: l.titulo ?? null,
          descricao: l.descricao,
          verboId: l.verboId,
          objetoId: l.objetoId,
          localId: l.localId ?? null,
          caracteristicaId: l.caracteristicaId ?? null,
          unidadeId: l.unidadeId ?? null,
          quantidade: l.quantidade ?? null,
          areaM2: l.areaM2 ?? null,
          areaUnidade: l.areaUnidade ?? null,
          moValorHora: l.moValorHora ?? null,
          moPessoas: l.moPessoas ?? null,
          moHoras: l.moHoras ?? null,
          moValorTotal: mo,
          // desconto % do bloco (null = 0); valores abaixo são líquidos
          materiaisDescontoPct: l.materiaisDescontoPct ?? null,
          episDescontoPct: l.episDescontoPct ?? null,
          materiaisValor: matsValor,
          episValor: episVal,
          linhaValorTotal: totalLinha,
          ordem: ordem++,
          materiais: { create: matsComCusto },
          epis: { create: episComCusto },
        };
      }),
    );

    const total = valorTotalOrcamento({
      areaM2: dto.areaM2,
      valorM2: dto.valorM2,
      linhas: linhasTotais,
      despesas: despesas.map((d) => d.valorTotal),
    });

    return { linhas, despesas, total };
  }

  async enviar(id: number) {
    const orcamento = await this.prisma.orcamento.findUnique({
      where: { id },
    });
    if (!orcamento) throw new AppError(404, 'Orçamento não encontrado');
    if (orcamento.status !== 'RASCUNHO')
      throw new AppError(
        409,
        'Apenas orçamentos em rascunho podem ser enviados',
      );

    return this.prisma.orcamento.update({
      where: { id },
      data: { status: 'ENVIADO' },
      include: includeResumo,
    });
  }

  async recusar(id: number, motivo?: string | null) {
    const orcamento = await this.prisma.orcamento.findUnique({
      where: { id },
    });
    if (!orcamento) throw new AppError(404, 'Orçamento não encontrado');
    if (orcamento.status !== 'RASCUNHO' && orcamento.status !== 'ENVIADO')
      throw new AppError(
        409,
        `Orçamento não pode ser recusado (status: ${orcamento.status})`,
      );

    const motivoNormalizado = motivo?.trim() || null;

    return this.prisma.$transaction(async (tx) => {
      const reservado = await tx.orcamento.updateMany({
        where: {
          id,
          status: { in: ['RASCUNHO', 'ENVIADO'] },
        },
        data: { status: 'RECUSADO', motivoRejeicao: motivoNormalizado },
      });
      if (reservado.count !== 1) {
        throw new AppError(409, 'Orçamento já foi processado');
      }
      return tx.orcamento.findUnique({
        where: { id },
        include: includeResumo,
      });
    });
  }

  async aprovar(
    id: number,
    userId: number,
    pagamento?: PagamentoAprovacaoInput,
  ) {
    // Defesa em profundidade: reusa o mesmo schema do controller/Zod
    // (fonte única das regras) e rejeita antes de qualquer escrita.
    let pagamentoEfetivo: PagamentoAprovacaoInput | undefined;
    if (pagamento) {
      const parsed = aprovarOrcamentoSchema.safeParse(pagamento);
      if (!parsed.success || !parsed.data)
        throw new AppError(400, 'Dados de pagamento inválidos');
      pagamentoEfetivo = parsed.data;
    }
    const dataPrimeiraParcela = pagamentoEfetivo
      ? new Date(`${pagamentoEfetivo.dataPrimeiraParcela}T00:00:00.000Z`)
      : null;
    if (
      pagamentoEfetivo &&
      (!dataPrimeiraParcela || Number.isNaN(dataPrimeiraParcela.getTime()))
    ) {
      throw new AppError(400, 'Data da primeira parcela inválida');
    }

    const orcamento = await this.prisma.orcamento.findUnique({
      where: { id },
      include: {
        ficha: true,
        obra: { select: { id: true } },
        imagens: { orderBy: { ordem: 'asc' } },
        atividades: { orderBy: { ordem: 'asc' }, include: { materiais: true } },
      },
    });
    if (!orcamento) throw new AppError(404, 'Orçamento não encontrado');
    if (orcamento.status === 'APROVADO' || orcamento.obra)
      throw new AppError(409, 'Orçamento já aprovado');
    if (orcamento.status !== 'RASCUNHO' && orcamento.status !== 'ENVIADO')
      throw new AppError(409, 'Orçamento não está pendente de aprovação');

    const pendencias: string[] = [];
    if (orcamento.ficha) {
      const f = orcamento.ficha;
      if (
        (f.risco1 && !f.acao1) ||
        (f.risco2 && !f.acao2) ||
        (f.risco3 && !f.acao3) ||
        (!f.risco1 && f.acao1) ||
        (!f.risco2 && f.acao2) ||
        (!f.risco3 && f.acao3)
      ) {
        pendencias.push('analise-critica-incompleta');
      }
    }
    if (pendencias.length > 0)
      throw new HttpException(
        { codigo: 'ANALISE_CRITICA', pendencias },
        HttpStatus.CONFLICT,
      );

    return this.prisma.$transaction(async (tx) => {
      const reservado = await tx.orcamento.updateMany({
        where: {
          id,
          status: { in: ['RASCUNHO', 'ENVIADO'] },
          obra: { is: null },
        },
        data: {
          status: 'APROVADO',
          aprovadoPorId: userId,
          aprovadoEm: new Date(),
          motivoRejeicao: null,
          formaPagamento: pagamentoEfetivo?.formaPagamento ?? null,
          numeroParcelas: pagamentoEfetivo?.numeroParcelas ?? null,
          dataPrimeiraParcela,
        },
      });
      if (reservado.count !== 1) {
        throw new AppError(409, 'Orçamento já foi aprovado ou processado');
      }

      const obra = await this.criarObraComRetry(tx, {
        orcamentoId: orcamento.id,
        userId: orcamento.userId,
        atendimentoId: orcamento.atendimentoId,
        enderecoId: orcamento.enderecoId,
        urgencia: orcamento.urgencia,
        valorContratado: orcamento.valorTotal,
        observacoes: orcamento.observacoes,
        formaPagamento: pagamentoEfetivo?.formaPagamento ?? null,
        aprovadoPorId: userId,
        aprovadoEm: new Date(),
      });

      if (pagamentoEfetivo && dataPrimeiraParcela) {
        const parcelas = gerarCronogramaParcelas(
          Number(orcamento.valorTotal),
          pagamentoEfetivo.numeroParcelas,
          dataPrimeiraParcela,
        );
        await tx.obraParcela.createMany({
          data: parcelas.map((p) => ({
            obraId: obra.id,
            numero: p.numero,
            vencimento: p.vencimento,
            valor: p.valor,
            formaPagamento: pagamentoEfetivo.formaPagamento,
          })),
        });
      }

      const etapasCanonicas = await tx.etapa.findMany({
        orderBy: { ordem: 'asc' },
      });
      const obraEtapaIdPorEtapaId = new Map<number, number>();
      for (const etapa of etapasCanonicas) {
        const obraEtapa = await tx.obraEtapa.create({
          data: {
            obraId: obra.id,
            etapaId: etapa.id,
            nome: etapa.nome,
            ordem: etapa.ordem,
          },
        });
        obraEtapaIdPorEtapaId.set(etapa.id, obraEtapa.id);
      }

      for (const atividade of orcamento.atividades) {
        const obraEtapaId = obraEtapaIdPorEtapaId.get(atividade.etapaId);
        if (obraEtapaId === undefined) continue;
        const criada = await tx.obraAtividade.create({
          data: {
            obraEtapaId,
            subServicoId: atividade.subServicoId,
            descricao: atividade.descricao,
            verboId: atividade.verboId,
            objetoId: atividade.objetoId,
            localId: atividade.localId ?? null,
            caracteristicaId: atividade.caracteristicaId ?? null,
            unidadeId: atividade.unidadeId ?? null,
            quantidade: atividade.quantidade ?? null,
            areaM2: atividade.areaM2 ?? null,
            areaUnidade: atividade.areaUnidade ?? null,
            moValorHora: atividade.moValorHora ?? null,
            moPessoas: atividade.moPessoas ?? null,
            moHoras: atividade.moHoras ?? null,
            moValorTotal: atividade.moValorTotal ?? 0,
            materiaisValor: atividade.materiaisValor ?? 0,
            linhaValorTotal: atividade.linhaValorTotal ?? 0,
            ordem: atividade.ordem,
            aditivoId: null,
            cancelada: false,
          },
        });
        for (const material of atividade.materiais ?? []) {
          await tx.obraAtividadeMaterial.create({
            data: {
              obraAtividadeId: criada.id,
              materialId: material.materialId,
              quantidade: material.quantidade,
              custoUnitario: material.custoUnitario ?? 0,
            },
          });
        }
      }

      // Copia as fotos de referência do orçamento para a obra (arquivos
      // independentes, para não dependerem do ciclo de vida do orçamento).
      for (const [ordem, imagem] of (orcamento.imagens ?? []).entries()) {
        let url = imagem.url;
        try {
          const origem = path.join(
            process.cwd(),
            imagem.url.replace(/^\//, ''),
          );
          const dir = path.join(process.cwd(), 'uploads', 'obras');
          await fs.mkdir(dir, { recursive: true });
          const nome = `${obra.id}_${Date.now()}_${ordem}.webp`;
          await fs.copyFile(origem, path.join(dir, nome));
          url = `/uploads/obras/${nome}`;
        } catch {
          // Mantém a URL original se a cópia falhar.
        }
        await tx.obraImagem.create({
          data: { obraId: obra.id, url, ordem },
        });
      }

      const orcamentoAtualizado = await tx.orcamento.findUnique({
        where: { id },
        select: { id: true, status: true },
      });
      const obraFinal = await tx.obra.findUnique({
        where: { id: obra.id },
        include: { parcelas: { orderBy: { numero: 'asc' } } },
      });
      return { orcamento: orcamentoAtualizado, obra: obraFinal };
    });
  }

  private async criarObraComRetry(
    tx: Prisma.TransactionClient,
    dados: Omit<Prisma.ObraUncheckedCreateInput, 'codigo'>,
  ) {
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      const codigo = await this.gerarCodigoObra(tx);
      try {
        return await tx.obra.create({
          data: { ...dados, codigo },
        });
      } catch (e) {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === 'P2002'
        ) {
          const rawTarget = (e.meta as { target?: unknown } | undefined)
            ?.target;
          const target = Array.isArray(rawTarget)
            ? rawTarget.join(',')
            : String(rawTarget ?? '');
          if (target.includes('orcamentoId'))
            throw new AppError(409, 'Orçamento já aprovado');
          continue;
        }
        throw e;
      }
    }
    throw new AppError(409, 'Não foi possível gerar o código da obra');
  }

  private async gerarCodigoObra(tx: Prisma.TransactionClient) {
    const existentes = await tx.obra.findMany({
      where: { codigo: { startsWith: 'OBR-' } },
      orderBy: { codigo: 'desc' },
      select: { codigo: true },
    });
    let max = 0;
    for (const { codigo } of existentes) {
      const m = codigo.match(/^OBR-(\d+)$/);
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `OBR-${String(max + 1).padStart(3, '0')}`;
  }
}
