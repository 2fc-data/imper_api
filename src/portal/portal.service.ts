import { Injectable } from '@nestjs/common';
import { AgendamentoService } from '../agendamentos/agendamento.service.js';
import { AtendimentoService } from '../atendimentos/atendimento.service.js';
import { decorarAtividades, janelaEtapa } from '../lib/cronograma.js';
import { AppError } from '../lib/errors.js';
import { notificarPermissoes } from '../lib/notificacao.js';
import { parseSugestoesPagamento } from '../orcamentos/dto/orcamentos.dto.js';
import { OrcamentosService } from '../orcamentos/orcamentos.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { PagamentoAprovacaoInput } from '../schemas/orcamentos.js';
import type {
  AprovarAditivoPortalInput,
  AtualizarPerfilInput,
  AvaliarAtividadePortalInput,
} from '../schemas/portal.js';

const ROTULOS_FORMA: Record<PagamentoAprovacaoInput['formaPagamento'], string> =
  {
    DINHEIRO: 'Dinheiro',
    PIX: 'Pix',
    BOLETO: 'Boleto',
    CARTAO_CREDITO: 'Cartão de crédito',
    CARTAO_DEBITO: 'Cartão de débito',
    TRANSFERENCIA: 'Transferência',
  };

function resumoPagamento(pagamento: PagamentoAprovacaoInput): string {
  const [ano, mes, dia] = pagamento.dataPrimeiraParcela.split('-');
  return `${ROTULOS_FORMA[pagamento.formaPagamento]}, ${pagamento.numeroParcelas}x, 1ª parcela em ${dia}/${mes}/${ano}`;
}

@Injectable()
export class PortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly atendimentos: AtendimentoService,
    private readonly agendamentos: AgendamentoService,
    private readonly orcamentos: OrcamentosService,
  ) {}

  listarAtendimentos(userId: number) {
    return this.atendimentos.listarDoUsuario(userId);
  }

  async detalharAtendimento(userId: number, id: number) {
    const item = await this.atendimentos.detalharParaUsuario(userId, id);
    const logs = await this.atendimentos.listarLogs(id);
    return { ...item, logs };
  }

  listarAgendamentos(userId: number) {
    return this.agendamentos.listarDoUsuario(userId);
  }

  listarOrcamentos(userId: number) {
    return this.orcamentos.listarDoUsuario(userId);
  }

  detalharOrcamento(userId: number, id: number) {
    return this.orcamentos.detalharParaUsuario(userId, id);
  }

  async aprovarOrcamento(
    userId: number,
    id: number,
    pagamento?: PagamentoAprovacaoInput,
  ) {
    const orcamento = await this.orcamentos.detalharParaUsuario(userId, id);
    if (orcamento.status !== 'ENVIADO') {
      throw new AppError(
        409,
        'Somente orçamentos enviados podem ser aprovados pelo cliente',
      );
    }
    // Restrição do portal (spec 3.6): havendo sugestões, o cliente só aprova
    // escolhendo entre elas. A rota admin não passa por aqui (permanece livre).
    const sugestoes = parseSugestoesPagamento(orcamento.sugestoesPagamento);
    if (sugestoes.length > 0) {
      const combina =
        pagamento != null &&
        sugestoes.some(
          (s) =>
            s.forma === pagamento.formaPagamento &&
            s.parcelas === pagamento.numeroParcelas,
        );
      if (!combina) {
        throw new AppError(
          400,
          'Escolha uma das formas de pagamento sugeridas',
        );
      }
    }
    const resultado = await this.orcamentos.aprovar(id, userId, pagamento);
    const pagamentoResumo = pagamento ? resumoPagamento(pagamento) : undefined;
    await this.notificarDecisaoOrcamento(
      orcamento.codigo,
      'APROVADO',
      id,
      resultado.obra?.id,
      undefined,
      pagamentoResumo,
    );
    return resultado;
  }

  async recusarOrcamento(userId: number, id: number, motivo?: string) {
    const orcamento = await this.orcamentos.detalharParaUsuario(userId, id);
    if (orcamento.status !== 'ENVIADO') {
      throw new AppError(
        409,
        'Somente orçamentos enviados podem ser recusados pelo cliente',
      );
    }
    const resultado = await this.orcamentos.recusar(id, motivo);
    await this.notificarDecisaoOrcamento(
      orcamento.codigo,
      'RECUSADO',
      id,
      undefined,
      motivo,
    );
    return resultado;
  }

  private async notificarDecisaoOrcamento(
    codigo: string,
    decisao: 'APROVADO' | 'RECUSADO',
    orcamentoId: number,
    obraId?: number,
    motivo?: string,
    pagamentoResumo?: string,
  ) {
    const titulo =
      decisao === 'APROVADO'
        ? `Orçamento ${codigo} aprovado pelo cliente`
        : `Orçamento ${codigo} recusado pelo cliente`;
    const motivoLimpo = motivo?.trim();
    const mensagem =
      decisao === 'APROVADO'
        ? `O cliente aprovou o orçamento ${codigo}${obraId ? ` e a obra #${obraId} foi gerada` : ''}.${pagamentoResumo ? ` Pagamento: ${pagamentoResumo}.` : ''}`
        : motivoLimpo
          ? `O cliente recusou o orçamento ${codigo}. Motivo: ${motivoLimpo}`
          : `O cliente recusou o orçamento ${codigo} sem informar motivo.`;
    const link =
      decisao === 'APROVADO' && obraId
        ? `/obras/${obraId}`
        : `/orcamentos?abrir=${orcamentoId}`;

    await notificarPermissoes(this.prisma, ['aprovar_orcamento'], {
      titulo,
      mensagem,
      link,
    });
  }

  listarObras(userId: number) {
    return this.prisma.obra.findMany({
      where: {
        OR: [{ userId }, { acessos: { some: { userId, ativo: true } } }],
      },
      include: {
        endereco: true,
        etapas: {
          include: {
            atividades: {
              include: { execucoes: { select: { status: true } } },
            },
          },
        },
      },
    });
  }

  async detalharObra(userId: number, id: number) {
    const obra = await this.prisma.obra.findFirst({
      where: {
        id,
        OR: [{ userId }, { acessos: { some: { userId, ativo: true } } }],
      },
      include: {
        endereco: true,
        etapas: {
          include: {
            atividades: {
              include: {
                execucoes: { include: { checklist: true, separacoes: true } },
                avaliacoesColaborador: {
                  where: { criadoPorId: userId },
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

    const agora = new Date();
    const etapas = obra.etapas.map((etapa) => {
      const atividades = decorarAtividades(etapa.atividades, agora);
      return { ...etapa, janela: janelaEtapa(atividades), atividades };
    });

    return { ...obra, etapas };
  }

  async aprovarAditivoPortal(
    userId: number,
    aditivoId: number,
    body: AprovarAditivoPortalInput,
  ) {
    const aditivo = await this.prisma.aditivoObra.findUnique({
      where: { id: aditivoId },
      include: { obra: true },
    });
    if (!aditivo) throw new AppError(404, 'Aditivo não encontrado');
    await this.obraAcessivel(userId, aditivo.obraId);
    if (aditivo.status !== 'PENDENTE') {
      throw new AppError(409, 'Aditivo já foi processado');
    }

    return this.prisma.$transaction(async (tx) => {
      const reservado = await tx.aditivoObra.updateMany({
        where: { id: aditivoId, status: 'PENDENTE' },
        data: {
          status: 'APROVADO',
          motivoDecisao: body.motivo?.trim() || null,
          aprovadoPorId: userId,
          aprovadoEm: new Date(),
        },
      });
      if (reservado.count !== 1) {
        throw new AppError(409, 'Aditivo já foi processado');
      }

      const aprovado = await tx.aditivoObra.findUnique({
        where: { id: aditivoId },
      });
      if (!aprovado) throw new AppError(404, 'Aditivo não encontrado');

      await tx.obra.update({
        where: { id: aditivo.obraId },
        data: { valorContratado: { increment: aprovado.valor } },
      });

      return { aditivo: aprovado };
    });
  }

  async recusarAditivoPortal(
    userId: number,
    aditivoId: number,
    motivo?: string,
  ) {
    const aditivo = await this.prisma.aditivoObra.findUnique({
      where: { id: aditivoId },
    });
    if (!aditivo) throw new AppError(404, 'Aditivo não encontrado');
    await this.obraAcessivel(userId, aditivo.obraId);
    if (aditivo.status !== 'PENDENTE') {
      throw new AppError(409, 'Aditivo já foi processado');
    }
    const reservado = await this.prisma.aditivoObra.updateMany({
      where: { id: aditivoId, status: 'PENDENTE' },
      data: {
        status: 'RECUSADO',
        motivoDecisao: motivo?.trim() || null,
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

  private async obraAcessivel(userId: number, obraId: number) {
    const obra = await this.prisma.obra.findFirst({
      where: {
        id: obraId,
        OR: [{ userId }, { acessos: { some: { userId, ativo: true } } }],
      },
      select: {
        id: true,
        codigo: true,
        userId: true,
        user: { select: { nome: true } },
      },
    });
    if (!obra) throw new AppError(404, 'Obra não encontrada');
    return obra;
  }

  async avaliarAtividade(
    userId: number,
    obraId: number,
    atividadeId: string,
    data: AvaliarAtividadePortalInput,
  ) {
    const obra = await this.prisma.obra.findFirst({
      where: {
        id: obraId,
        OR: [{ userId }, { acessos: { some: { userId, ativo: true } } }],
      },
      select: {
        id: true,
        codigo: true,
        user: { select: { nome: true } },
      },
    });
    if (!obra) throw new AppError(404, 'Obra não encontrada');

    const atividade = await this.prisma.obraAtividade.findFirst({
      where: {
        id: atividadeId,
        obraEtapa: { obraId },
      },
      include: {
        execucoes: true,
        obraEtapa: true,
      },
    });
    if (!atividade) throw new AppError(404, 'Atividade não encontrada na obra');

    // Valida se está concluída ou se tem execução
    const estaConcluida = atividade.execucoes.some(
      (e) => e.status === 'CONCLUIDA',
    );
    if (!estaConcluida) {
      throw new AppError(
        400,
        'Apenas atividades concluídas podem ser avaliadas pelo cliente',
      );
    }

    const agora = new Date();
    const precisaRefazer = data.nota <= 3;
    let execucoesRevertidas = 0;

    // Atualiza a atividade
    const atividadeAtualizada = await this.prisma.$transaction(async (tx) => {
      const ativ = await tx.obraAtividade.update({
        where: { id: atividadeId },
        data: {
          avaliacaoCliente: data.nota,
          comentarioAvaliacao: data.comentario?.trim() || null,
          avaliadoEm: agora,
        },
      });

      // Se a nota for <= 3, atualiza a execução para REFAZER
      if (precisaRefazer) {
        await tx.execucaoAtividade.updateMany({
          where: { atividadeId },
          data: { status: 'REFAZER' },
        });
      } else {
        // Reavaliação com nota >= 4 dispensa o retrabalho
        const revertidas = await tx.execucaoAtividade.updateMany({
          where: { atividadeId, status: 'REFAZER' },
          data: { status: 'CONCLUIDA' },
        });
        execucoesRevertidas = revertidas.count;
      }

      return ativ;
    });

    const nomeCliente = obra.user?.nome || 'Cliente';

    // Se nota <= 3, dispara notificação para Admin e Supervisor de Obras
    if (precisaRefazer) {
      const motivoTxt = data.comentario?.trim()
        ? ` Motivo: "${data.comentario.trim()}"`
        : '';
      await notificarPermissoes(this.prisma, ['gerenciar_execucao'], {
        titulo: `Atividade precisa ser refeita (Nota ${data.nota}/5) — Obra ${obra.codigo}`,
        mensagem: `${nomeCliente} avaliou a atividade "${atividade.descricao}" com nota ${data.nota}/5.${motivoTxt} Verifique a obra e oriente o retrabalho.`,
        link: `/obras/${obra.id}`,
        obraId: obra.id,
      });
    } else if (execucoesRevertidas > 0) {
      // Reavaliação positiva: informa que o retrabalho foi dispensado
      const motivoTxt = data.comentario?.trim()
        ? ` Comentário: "${data.comentario.trim()}"`
        : '';
      await notificarPermissoes(this.prisma, ['gerenciar_execucao'], {
        titulo: `Retrabalho dispensado (Nota ${data.nota}/5) — Obra ${obra.codigo}`,
        mensagem: `${nomeCliente} reavaliou a atividade "${atividade.descricao}" com nota ${data.nota}/5. A atividade voltou para CONCLUIDA.${motivoTxt}`,
        link: `/obras/${obra.id}`,
        obraId: obra.id,
      });
    }

    return atividadeAtualizada;
  }

  async listarColaboradoresAtividade(
    userId: number,
    obraId: number,
    atividadeId: string,
  ) {
    await this.obraAcessivel(userId, obraId);

    const atividade = await this.prisma.obraAtividade.findFirst({
      where: { id: atividadeId, obraEtapa: { obraId } },
      include: {
        execucoes: {
          select: {
            status: true,
            atribuidoAId: true,
            atribuidoA: { select: { id: true, nome: true } },
          },
        },
        avaliacoesColaborador: {
          where: { criadoPorId: userId },
          select: { colaboradorId: true, nota: true, atualizadoEm: true },
        },
      },
    });
    if (!atividade) throw new AppError(404, 'Atividade não encontrada na obra');

    if (!atividade.execucoes.some((e) => e.status === 'CONCLUIDA')) {
      throw new AppError(
        400,
        'Apenas atividades concluídas podem ter a equipe avaliada',
      );
    }

    const colaboradores = new Map<
      number,
      {
        colaboradorId: number;
        nome: string;
        nota: number | null;
        avaliadoEm: Date | null;
      }
    >();

    for (const execucao of atividade.execucoes) {
      if (!execucao.atribuidoAId || !execucao.atribuidoA) continue;
      const avaliacao = atividade.avaliacoesColaborador.find(
        (a) => a.colaboradorId === execucao.atribuidoAId,
      );
      colaboradores.set(execucao.atribuidoAId, {
        colaboradorId: execucao.atribuidoAId,
        nome: execucao.atribuidoA.nome,
        nota: avaliacao?.nota ?? null,
        avaliadoEm: avaliacao?.atualizadoEm ?? null,
      });
    }

    return { colaboradores: [...colaboradores.values()] };
  }

  async avaliarColaborador(
    userId: number,
    obraId: number,
    atividadeId: string,
    colaboradorId: number,
    nota: number,
  ) {
    await this.obraAcessivel(userId, obraId);

    const atividade = await this.prisma.obraAtividade.findFirst({
      where: { id: atividadeId, obraEtapa: { obraId } },
      select: {
        id: true,
        execucoes: { select: { status: true, atribuidoAId: true } },
      },
    });
    if (!atividade) throw new AppError(404, 'Atividade não encontrada na obra');

    if (!atividade.execucoes.some((e) => e.status === 'CONCLUIDA')) {
      throw new AppError(
        400,
        'Apenas atividades concluídas podem ter a equipe avaliada',
      );
    }

    const elegivel = atividade.execucoes.some(
      (e) => e.atribuidoAId === colaboradorId,
    );
    if (!elegivel) {
      throw new AppError(
        400,
        'Colaborador não está vinculado a esta atividade',
      );
    }

    return this.prisma.avaliacaoColaborador.upsert({
      where: {
        atividadeId_colaboradorId: {
          atividadeId,
          colaboradorId,
        },
      },
      create: {
        atividadeId,
        colaboradorId,
        nota,
        criadoPorId: userId,
      },
      update: {
        nota,
        criadoPorId: userId,
      },
    });
  }

  async solicitarRevisao(
    userId: number,
    obraId: number,
    atividadeId: string,
    motivo: string,
  ) {
    const obra = await this.obraAcessivel(userId, obraId);

    const atividade = await this.prisma.obraAtividade.findFirst({
      where: { id: atividadeId, obraEtapa: { obraId } },
      include: { execucoes: { select: { status: true } } },
    });
    if (!atividade) throw new AppError(404, 'Atividade não encontrada na obra');

    if (!atividade.execucoes.some((e) => e.status === 'CONCLUIDA')) {
      throw new AppError(
        400,
        'Apenas atividades concluídas podem ter revisão solicitada',
      );
    }

    if (atividade.revisaoSolicitada) {
      throw new AppError(409, 'Revisão já solicitada e aguardando resposta');
    }

    const agora = new Date();
    const atualizada = await this.prisma.obraAtividade.update({
      where: { id: atividadeId },
      data: {
        revisaoSolicitada: true,
        revisaoMotivo: motivo.trim(),
        revisaoSolicitadaEm: agora,
        revisaoSolicitadaPorId: userId,
      },
    });

    const nomeCliente = obra.user?.nome || 'Cliente';
    await notificarPermissoes(this.prisma, ['gerenciar_execucao'], {
      titulo: `Revisão solicitada — Obra ${obra.codigo}`,
      mensagem: `${nomeCliente} solicitou revisão da atividade "${atividade.descricao}". Motivo: "${motivo.trim()}"`,
      link: `/obras/${obra.id}`,
      obraId: obra.id,
    });

    return atualizada;
  }

  async atualizarPerfil(userId: number, data: AtualizarPerfilInput) {
    const usuario = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!usuario) throw new AppError(404, 'Usuário não encontrado');

    const dados: Record<string, string | null> = {};

    if (data.nome !== undefined) {
      const dup = await this.prisma.user.findFirst({
        where: { nome: data.nome, id: { not: userId } },
      });
      if (dup && dup.id !== userId) {
        throw new AppError(409, 'Nome já cadastrado por outro usuário');
      }
      dados.nome = data.nome;
    }

    if (data.email !== undefined) {
      const email = data.email.trim() || null;
      if (email) {
        const dup = await this.prisma.user.findFirst({
          where: { email, id: { not: userId } },
        });
        if (dup && dup.id !== userId) {
          throw new AppError(409, 'E-mail já cadastrado por outro usuário');
        }
      }
      dados.email = email;
    }

    if (data.telefone !== undefined) {
      const digitos = data.telefone.replace(/\D/g, '');
      if (digitos) {
        const dup = await this.prisma.user.findFirst({
          where: {
            OR: [
              { telefone: data.telefone },
              { telefone: digitos },
              { telefone: { contains: digitos } },
            ],
            id: { not: userId },
          },
        });
        if (dup && dup.id !== userId) {
          throw new AppError(409, 'Telefone já cadastrado por outro usuário');
        }
        dados.telefone = digitos;
      } else {
        dados.telefone = null;
      }
    }

    if (data.cpfCnpj !== undefined) {
      const digitos = data.cpfCnpj.replace(/\D/g, '');
      if (digitos) {
        const dup = await this.prisma.user.findUnique({
          where: { cpfCnpj: digitos },
        });
        if (dup && dup.id !== userId) {
          throw new AppError(409, 'CPF/CNPJ já cadastrado');
        }
        dados.cpfCnpj = digitos;
      } else {
        dados.cpfCnpj = null;
      }
    }

    return this.prisma.user.update({
      where: { id: userId },
      data: dados,
      select: {
        id: true,
        nome: true,
        email: true,
        telefone: true,
        cpfCnpj: true,
      },
    });
  }
}
