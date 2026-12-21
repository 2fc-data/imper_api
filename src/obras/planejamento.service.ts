import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { config } from '../config.js';
import { formatarDataBR } from '../lib/utils.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { WhatsAppService } from '../whatsapp/whatsapp.service.js';
import type {
  ConcluirTarefaColaboradorInput,
  SalvarPlanejamentoInput,
} from './dto/planejamento.dto.js';

/** Termos do vocabulário que compõem o rótulo de uma atividade. */
type TermosAtividade = {
  descricao?: string | null;
  verbo?: { nome?: string | null } | null;
  objeto?: { nome?: string | null } | null;
  local?: { nome?: string | null } | null;
  caracteristica?: { nome?: string | null } | null;
};

/**
 * Monta o texto da atividade para mensagens (WhatsApp, portal do colaborador),
 * espelhando `montarDescricaoAtividade` do web: verbo + objeto, depois local,
 * depois característica, anexando a descrição livre quando existir.
 *
 * A coluna `descricao` nasce vazia em várias origens (linha de orçamento sem
 * descrição, atividade criada em branco), então sem este compositor a mensagem
 * sairia como "1. Início - " sem nada depois do hífen. Retorna '' quando não
 * há nada a exibir.
 */
export function montarRotuloAtividade(ativ: TermosAtividade): string {
  const termos = [ativ.verbo?.nome, ativ.objeto?.nome]
    .filter((nome): nome is string => Boolean(nome?.trim()))
    .join(' ');
  if (!termos) return ativ.descricao?.trim() ?? '';

  let texto = termos;
  const local = ativ.local?.nome?.trim();
  if (local) texto += ` ${local}`;
  const caracteristica = ativ.caracteristica?.nome?.trim();
  if (caracteristica) texto += ` — ${caracteristica}`;
  const descricao = ativ.descricao?.trim();
  if (descricao) texto += ` · ${descricao}`;
  return texto;
}

/** Status de manutenção que mantém o veículo indisponível para alocação. */
const STATUS_MANUTENCAO_BLOQUEANTES: ReadonlySet<string> = new Set([
  'PENDENTE',
  'EM_ANDAMENTO',
  'AGUARDANDO_APROVACAO',
]);

/** Normaliza data (string ISO ou Date) para `YYYY-MM-DD` em UTC. */
function diaISO(valor: Date | string | null | undefined): string | null {
  if (!valor) return null;
  const data = typeof valor === 'string' ? new Date(valor) : valor;
  if (Number.isNaN(data.getTime())) return null;
  return data.toISOString().slice(0, 10);
}

@Injectable()
export class PlanejamentoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsappService: WhatsAppService,
  ) {}

  async obterPlanejamento(obraId: number) {
    const obra = await this.prisma.obra.findUnique({
      where: { id: obraId },
      include: {
        endereco: true,
        user: { select: { id: true, nome: true, email: true, telefone: true } },
        orcamento: { select: { id: true, codigo: true, validade: true } },
        imagens: {
          orderBy: { ordem: 'asc' },
          select: { id: true, url: true, ordem: true },
        },
        etapas: {
          where: { inativo: false },
          orderBy: { ordem: 'asc' },
          include: {
            atividades: {
              where: { cancelada: false },
              orderBy: { ordem: 'asc' },
              include: {
                verbo: { select: { id: true, nome: true } },
                objeto: { select: { id: true, nome: true } },
                local: { select: { id: true, nome: true } },
                caracteristica: { select: { id: true, nome: true } },
                materiais: {
                  include: {
                    material: {
                      select: {
                        id: true,
                        nome: true,
                        unidade: { select: { nome: true } },
                      },
                    },
                  },
                },
                execucoes: {
                  where: { status: { not: 'CANCELADA' } },
                  include: {
                    atribuidoA: {
                      select: {
                        id: true,
                        nome: true,
                        cargo: { select: { nome: true } },
                        telefone: true,
                      },
                    },
                    veiculo: {
                      select: {
                        id: true,
                        nome: true,
                        placa: true,
                        modelo: true,
                      },
                    },
                    separacoes: {
                      include: {
                        itens: {
                          include: {
                            material: {
                              select: {
                                id: true,
                                nome: true,
                                unidade: { select: { nome: true } },
                              },
                            },
                            epi: {
                              select: { id: true, nome: true, numeroCa: true },
                            },
                            equipamento: {
                              select: {
                                id: true,
                                descricao: true,
                                codigo: true,
                                modelo: true,
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!obra) {
      throw new NotFoundException(`Obra ${obraId} não encontrada`);
    }

    // Listas auxiliares para seleção
    const [colaboradores, veiculos, epis, equipamentos, materiais] =
      await Promise.all([
        this.prisma.user.findMany({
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
          select: {
            id: true,
            nome: true,
            telefone: true,
            cargo: { select: { id: true, nome: true } },
            papeis: {
              select: {
                papel: {
                  select: { id: true, nome: true },
                },
              },
            },
          },
          orderBy: { nome: 'asc' },
        }),
        this.prisma.veiculo.findMany({
          where: { ativo: true },
          select: {
            id: true,
            nome: true,
            placa: true,
            modelo: true,
            // Janelas de manutenção em aberto (usadas para esconder o veículo
            // do "Veículo Designado" nas datas em que estiver na oficina)
            manutencoes: {
              where: {
                status: { notIn: ['CONCLUIDA', 'CANCELADA'] },
              },
              select: {
                data: true,
                dataSaida: true,
                status: true,
              },
            },
          },
          orderBy: { nome: 'asc' },
        }),
        this.prisma.epi.findMany({
          where: { ativo: true },
          select: {
            id: true,
            nome: true,
            codigo: true,
            numeroCa: true,
            numeroPatrimonio: true,
          },
          orderBy: { nome: 'asc' },
        }),
        this.prisma.equipamento.findMany({
          where: { ativo: true },
          select: {
            id: true,
            descricao: true,
            codigo: true,
            modelo: true,
            numeroPatrimonio: true,
          },
          orderBy: { descricao: 'asc' },
        }),
        this.prisma.material.findMany({
          where: { status: 'ATIVO' },
          select: {
            id: true,
            nome: true,
            unidade: { select: { nome: true } },
          },
          orderBy: { nome: 'asc' },
        }),
      ]);

    return {
      obra: {
        id: obra.id,
        codigo: obra.codigo,
        status: obra.status,
        dataInicioPrevista: obra.dataInicioPrevista,
        dataDisparoWhatsapp: obra.dataDisparoWhatsapp,
        statusWhatsapp: obra.statusWhatsapp,
        cliente: obra.user?.nome ?? 'Cliente',
        enderecoCompleto: obra.endereco
          ? `${obra.endereco.logradouro}, ${obra.endereco.numero ?? 'S/N'} - ${obra.endereco.bairro ?? ''}, ${obra.endereco.cidade ?? ''} - ${obra.endereco.estado ?? ''}`
          : 'Endereço não cadastrado',
        etapas: obra.etapas,
        imagens: obra.imagens,
      },
      catalogos: {
        colaboradores,
        veiculos,
        epis,
        equipamentos,
        materiais,
      },
    };
  }

  async salvarPlanejamento(
    obraId: number,
    dto: SalvarPlanejamentoInput,
    userId: number,
  ) {
    const obra = await this.prisma.obra.findUnique({
      where: { id: obraId },
      include: {
        endereco: true,
        user: { select: { nome: true } },
      },
    });

    if (!obra) {
      throw new NotFoundException(`Obra ${obraId} não encontrada`);
    }

    await this.validarVeiculosSemManutencao(dto.atividades);

    await this.prisma.$transaction(async (tx) => {
      // 1. Atualizar dados gerais da obra
      await tx.obra.update({
        where: { id: obraId },
        data: {
          dataInicioPrevista: dto.dataInicioPrevista
            ? new Date(dto.dataInicioPrevista)
            : null,
          statusWhatsapp: dto.dispararAgora
            ? 'ENVIADO'
            : (obra.statusWhatsapp ?? 'PENDENTE'),
        },
      });

      // 2. Processar cada atividade informada
      for (const ativInput of dto.atividades) {
        const atividadeData: {
          dataDisparoWhatsapp?: Date | null;
          statusWhatsapp?: string;
          imagemId?: string | null;
        } = {};

        if (ativInput.dataDisparoWhatsapp !== undefined) {
          const novaData = ativInput.dataDisparoWhatsapp
            ? new Date(ativInput.dataDisparoWhatsapp)
            : null;
          const atual = await tx.obraAtividade.findUnique({
            where: { id: ativInput.atividadeId },
            select: { dataDisparoWhatsapp: true },
          });
          const mudou =
            (atual?.dataDisparoWhatsapp?.getTime() ?? null) !==
            (novaData?.getTime() ?? null);
          atividadeData.dataDisparoWhatsapp = novaData;
          // Reagendar invalida o envio anterior da atividade
          if (mudou) atividadeData.statusWhatsapp = 'PENDENTE';
        }

        // Imagem opcional vinculada à atividade (independe do agendamento)
        if (ativInput.imagemId !== undefined) {
          atividadeData.imagemId = ativInput.imagemId;
        }

        if (Object.keys(atividadeData).length > 0) {
          await tx.obraAtividade.update({
            where: { id: ativInput.atividadeId },
            data: atividadeData,
          });
        }

        // Normaliza a lista de colaboradores selecionados (múltiplos ou único)
        const targetColabIds: number[] = Array.from(
          new Set(
            ativInput.colaboradoresIds && ativInput.colaboradoresIds.length > 0
              ? ativInput.colaboradoresIds
              : ativInput.colaboradorId
                ? [ativInput.colaboradorId]
                : [],
          ),
        );

        // Busca todas as execuções ativas para esta atividade
        const existentes = await tx.execucaoAtividade.findMany({
          where: {
            atividadeId: ativInput.atividadeId,
            status: { not: 'CANCELADA' },
          },
        });

        const dataPrevisaoDate = ativInput.dataPrevisao
          ? new Date(ativInput.dataPrevisao)
          : null;

        let primaryExecucaoId: string | null = null;

        if (targetColabIds.length === 0) {
          // Nenhum colaborador selecionado
          if (existentes.length > 0) {
            const primeira = existentes[0];
            primaryExecucaoId = primeira.id;
            await tx.execucaoAtividade.update({
              where: { id: primeira.id },
              data: {
                atribuidoAId: null,
                veiculoId: ativInput.veiculoId ?? null,
                dataPrevisao: dataPrevisaoDate,
              },
            });

            // Cancela as excedentes
            for (let i = 1; i < existentes.length; i++) {
              await tx.execucaoAtividade.update({
                where: { id: existentes[i].id },
                data: { status: 'CANCELADA' },
              });
            }
          } else {
            const nova = await tx.execucaoAtividade.create({
              data: {
                atividadeId: ativInput.atividadeId,
                atribuidoAId: null,
                veiculoId: ativInput.veiculoId ?? null,
                dataPrevisao: dataPrevisaoDate,
                criadoPorId: userId,
                status: 'PENDENTE',
                tokenAcesso: crypto.randomBytes(24).toString('hex'),
              },
            });
            primaryExecucaoId = nova.id;
          }
        } else {
          // Um ou mais colaboradores selecionados
          const idsExistentesNaoUsados = [...existentes];

          for (let i = 0; i < targetColabIds.length; i++) {
            const colabId = targetColabIds[i];

            const idxMatch = idsExistentesNaoUsados.findIndex(
              (e) => e.atribuidoAId === colabId,
            );

            let execId: string;
            if (idxMatch >= 0) {
              const execItem = idsExistentesNaoUsados.splice(idxMatch, 1)[0];
              execId = execItem.id;
              await tx.execucaoAtividade.update({
                where: { id: execItem.id },
                data: {
                  veiculoId: ativInput.veiculoId ?? null,
                  dataPrevisao: dataPrevisaoDate,
                },
              });
            } else {
              const execItem = idsExistentesNaoUsados.shift();
              if (execItem) {
                execId = execItem.id;
                await tx.execucaoAtividade.update({
                  where: { id: execItem.id },
                  data: {
                    atribuidoAId: colabId,
                    veiculoId: ativInput.veiculoId ?? null,
                    dataPrevisao: dataPrevisaoDate,
                  },
                });
              } else {
                const nova = await tx.execucaoAtividade.create({
                  data: {
                    atividadeId: ativInput.atividadeId,
                    atribuidoAId: colabId,
                    veiculoId: ativInput.veiculoId ?? null,
                    dataPrevisao: dataPrevisaoDate,
                    criadoPorId: userId,
                    status: 'PENDENTE',
                    tokenAcesso: crypto.randomBytes(24).toString('hex'),
                  },
                });
                execId = nova.id;
              }
            }

            if (i === 0) {
              primaryExecucaoId = execId;
            }
          }

          // Cancela quaisquer execuções restantes não aproveitadas
          for (const sobrou of idsExistentesNaoUsados) {
            await tx.execucaoAtividade.update({
              where: { id: sobrou.id },
              data: { status: 'CANCELADA' },
            });
          }
        }

        // 3. Atualizar ou criar Separação de Insumos da Execução Primária
        if (primaryExecucaoId) {
          let separacao = await tx.separacao.findFirst({
            where: {
              executucaoAtividade: { atividadeId: ativInput.atividadeId },
            },
          });

          if (
            separacao &&
            separacao.executucaoAtividadeId !== primaryExecucaoId
          ) {
            separacao = await tx.separacao.update({
              where: { id: separacao.id },
              data: { executucaoAtividadeId: primaryExecucaoId },
            });
          } else if (!separacao) {
            const total = await tx.separacao.count();
            separacao = await tx.separacao.create({
              data: {
                codigo: `SEP-${String(total + 1).padStart(6, '0')}`,
                executucaoAtividadeId: primaryExecucaoId,
                dataNecessidade: dataPrevisaoDate ?? new Date(),
                status: 'PENDENTE',
                statusNovo: 'SEPARACAO_PENDENTE',
                criadoPorId: userId,
              },
            });
          }

          // Remove itens existentes da separação para regravar conforme configurado no planejamento
          await tx.separacaoItem.deleteMany({
            where: { separacaoId: separacao.id },
          });

          const itensParaCriar: Prisma.SeparacaoItemCreateManyInput[] = [];

          // Materiais
          for (const mat of ativInput.materiais ?? []) {
            if (mat.quantidade > 0) {
              itensParaCriar.push({
                separacaoId: separacao.id,
                materialId: mat.materialId,
                quantidadeNecessaria: new Prisma.Decimal(mat.quantidade),
              });
            }
          }

          // EPIs
          for (const epi of ativInput.epis ?? []) {
            if (epi.quantidade > 0) {
              itensParaCriar.push({
                separacaoId: separacao.id,
                epiId: epi.epiId,
                quantidadeNecessaria: new Prisma.Decimal(epi.quantidade),
              });
            }
          }

          // Ferramentas / Equipamentos
          for (const eq of ativInput.equipamentos ?? []) {
            itensParaCriar.push({
              separacaoId: separacao.id,
              equipamentoId: eq.equipamentoId,
              quantidadeNecessaria: new Prisma.Decimal(1),
            });
          }

          if (itensParaCriar.length > 0) {
            await tx.separacaoItem.createMany({
              data: itensParaCriar,
            });
          }
        }
      }
    });

    if (dto.dispararAgora) {
      await this.dispararWhatsapp(obraId);
    }

    return this.obterPlanejamento(obraId);
  }

  /**
   * Recusa o salvamento quando um veículo designado está em manutenção
   * na data prevista da atividade — mesma regra do dropdown "Veículo
   * Designado" no frontend (veiculos-disponiveis.ts).
   */
  private async validarVeiculosSemManutencao(
    atividades: SalvarPlanejamentoInput['atividades'],
  ) {
    const alocacoes = atividades.filter(
      (
        atividade,
      ): atividade is typeof atividade & {
        veiculoId: number;
        dataPrevisao: string;
      } => Boolean(atividade.veiculoId && atividade.dataPrevisao),
    );
    if (alocacoes.length === 0) return;

    const veiculoIds = Array.from(
      new Set(alocacoes.map((atividade) => atividade.veiculoId)),
    );
    const veiculos = await this.prisma.veiculo.findMany({
      where: { id: { in: veiculoIds } },
      select: {
        id: true,
        nome: true,
        manutencoes: {
          where: { status: { notIn: ['CONCLUIDA', 'CANCELADA'] } },
          select: { data: true, dataSaida: true, status: true },
        },
      },
    });

    for (const alocacao of alocacoes) {
      const veiculo = veiculos.find((v) => v.id === alocacao.veiculoId);
      if (!veiculo) continue;

      const alvo = diaISO(alocacao.dataPrevisao);
      if (!alvo) continue;

      const emManutencao = veiculo.manutencoes.some((manutencao) => {
        if (!STATUS_MANUTENCAO_BLOQUEANTES.has(manutencao.status)) {
          return false;
        }
        const inicio = diaISO(manutencao.data);
        if (!inicio) return false;
        // Sem data de saída: só o dia da manutenção — exceto manutenção em
        // andamento, que segue até a conclusão (data de saída preenchida).
        const fim = diaISO(manutencao.dataSaida) ?? inicio;
        if (manutencao.status === 'EM_ANDAMENTO' && !manutencao.dataSaida) {
          return alvo >= inicio;
        }
        return alvo >= inicio && alvo <= fim;
      });

      if (emManutencao) {
        throw new BadRequestException(
          `O veículo "${veiculo.nome}" está em manutenção na data prevista ${formatarDataBR(alvo)}. ` +
            'Escolha outro veículo ou altere a Data Prevista da atividade.',
        );
      }
    }
  }

  async dispararWhatsapp(obraId: number) {
    const dados = await this.obterPlanejamento(obraId);
    const obra = dados.obra;

    // Agrupa tarefas por colaborador
    const tarefasPorColab = new Map<
      number,
      {
        colaborador: { id: number; nome: string; telefone: string | null };
        veiculo?: { nome: string; placa: string };
        tokenAcesso?: string;
        tarefas: Array<{
          atividadeId: string;
          descricao: string;
          etapa: string;
          dataPrevisao?: string | null;
          materiais: string[];
          epis: string[];
          equipamentos: string[];
          imagemId?: string | null;
        }>;
      }
    >();

    for (const etapa of obra.etapas) {
      for (const ativ of etapa.atividades) {
        // Encontra itens de separação da atividade (seja da execução primária ou qualquer outra)
        const separacaoItens =
          ativ.execucoes?.find((e) => e.separacoes?.length)?.separacoes[0]
            ?.itens ?? [];
        const materiais = separacaoItens
          .filter((i) => i.material)
          .map(
            (i) =>
              `${i.material?.nome} (${Number(i.quantidadeNecessaria)} ${i.material?.unidade?.nome ?? 'un'})`,
          );
        const epis = separacaoItens
          .filter((i) => i.epi)
          .map(
            (i) => `${i.epi?.nome} (Qtd: ${Number(i.quantidadeNecessaria)})`,
          );
        const equipamentos = separacaoItens
          .filter((i) => i.equipamento)
          .map((i) => `${i.equipamento?.descricao} [${i.equipamento?.codigo}]`);

        for (const exec of ativ.execucoes ?? []) {
          if (!exec?.atribuidoA) continue;

          const colabId = exec.atribuidoA.id;
          let registro = tarefasPorColab.get(colabId);
          if (!registro) {
            registro = {
              colaborador: {
                id: colabId,
                nome: exec.atribuidoA.nome,
                telefone: exec.atribuidoA.telefone,
              },
              veiculo: exec.veiculo
                ? { nome: exec.veiculo.nome, placa: exec.veiculo.placa }
                : undefined,
              tokenAcesso: exec.tokenAcesso ?? undefined,
              tarefas: [],
            };
            tarefasPorColab.set(colabId, registro);
          }

          registro.tarefas.push({
            atividadeId: ativ.id,
            descricao: montarRotuloAtividade(ativ),
            etapa: etapa.nome,
            dataPrevisao: exec.dataPrevisao
              ? formatarDataBR(exec.dataPrevisao)
              : null,
            materiais,
            epis,
            equipamentos,
            imagemId: ativ.imagemId,
          });
        }
      }
    }

    const appUrl = process.env.APP_URL || 'http://localhost:5173';
    // Converte caminho relativo de upload em URL acessível fora do app
    const urlAbsoluta = (caminho: string): string => {
      if (/^(?:https?:)?\/\//.test(caminho)) return caminho;
      return `${config.publicBaseUrl.replace(/\/$/, '')}${caminho}`;
    };
    let enviosSucesso = 0;
    const atividadesEnviadas = new Set<string>();

    for (const [, item] of tarefasPorColab) {
      if (!item.colaborador.telefone) continue;

      const tarefasTexto = item.tarefas
        .map((t, idx) => {
          const linhas = [`*${idx + 1}. ${t.etapa}*`];
          if (t.descricao) linhas.push(`   Descrição: ${t.descricao}`);
          if (t.dataPrevisao)
            linhas.push(`   Data prevista: ${t.dataPrevisao}`);
          if (t.materiais.length) {
            linhas.push(`   Materiais: ${t.materiais.join(', ')}`);
          }
          if (t.epis.length) linhas.push(`   EPIs: ${t.epis.join(', ')}`);
          if (t.equipamentos.length) {
            linhas.push(`   Equipamentos: ${t.equipamentos.join(', ')}`);
          }
          if (t.imagemId) linhas.push(`   Imagem: ${urlAbsoluta(t.imagemId)}`);
          return linhas.join('\n');
        })
        .join('\n\n');

      const veiculoTexto = item.veiculo
        ? `*Veículo designado:* ${item.veiculo.nome} (${item.veiculo.placa})\n`
        : '';

      const linkPortal = `${appUrl}/colaborador/tarefas?token=${item.tokenAcesso}`;

      const mensagem =
        `Olá, *${item.colaborador.nome}*!\n\n` +
        `Você foi escalado para a obra *${obra.codigo}*.\n` +
        `*Local:* ${obra.enderecoCompleto}\n` +
        veiculoTexto +
        `\n*Suas Atividades Programadas:*\n\n${tarefasTexto}\n\n` +
        `*Acesse o link abaixo para marcar as atividades concluídas:*\n` +
        `${linkPortal}`;

      const enviado = await this.whatsappService.enviarMensagem(
        item.colaborador.telefone,
        mensagem,
      );
      if (enviado) {
        enviosSucesso++;
        for (const t of item.tarefas) atividadesEnviadas.add(t.atividadeId);
      }
    }

    if (atividadesEnviadas.size > 0) {
      await this.prisma.obraAtividade.updateMany({
        where: { id: { in: [...atividadesEnviadas] } },
        data: { statusWhatsapp: 'ENVIADO' },
      });
    }

    await this.prisma.obra.update({
      where: { id: obraId },
      data: { statusWhatsapp: 'ENVIADO' },
    });

    return {
      totalColaboradores: tarefasPorColab.size,
      enviosSucesso,
    };
  }

  async obterTarefasColaboradorPorToken(token: string) {
    if (!token) {
      throw new BadRequestException('Token de acesso não informado');
    }

    const execucao = await this.prisma.execucaoAtividade.findUnique({
      where: { tokenAcesso: token },
      include: {
        atribuidoA: {
          select: { id: true, nome: true, cargo: { select: { nome: true } } },
        },
        atividade: {
          include: {
            obraEtapa: {
              include: {
                obra: {
                  include: {
                    endereco: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!execucao) {
      throw new NotFoundException('Link de tarefas inválido ou expirado');
    }

    const obraId = execucao.atividade.obraEtapa.obra.id;
    const colaboradorId = execucao.atribuidoAId;

    // Busca todas as tarefas atribuídas a este colaborador nesta mesma obra
    const todasExecucoes = await this.prisma.execucaoAtividade.findMany({
      where: {
        atribuidoAId: colaboradorId,
        atividade: {
          obraEtapa: { obraId },
        },
        status: { not: 'CANCELADA' },
      },
      include: {
        veiculo: {
          select: { id: true, nome: true, placa: true, modelo: true },
        },
        atividade: {
          include: {
            obraEtapa: true,
            verbo: { select: { id: true, nome: true } },
            objeto: { select: { id: true, nome: true } },
            local: { select: { id: true, nome: true } },
            caracteristica: { select: { id: true, nome: true } },
            execucoes: {
              include: {
                separacoes: {
                  include: {
                    itens: {
                      include: {
                        material: {
                          select: {
                            id: true,
                            nome: true,
                            unidade: { select: { nome: true } },
                          },
                        },
                        epi: {
                          select: { id: true, nome: true, numeroCa: true },
                        },
                        equipamento: {
                          select: {
                            id: true,
                            descricao: true,
                            codigo: true,
                            modelo: true,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        separacoes: {
          include: {
            itens: {
              include: {
                material: {
                  select: {
                    id: true,
                    nome: true,
                    unidade: { select: { nome: true } },
                  },
                },
                epi: { select: { id: true, nome: true, numeroCa: true } },
                equipamento: {
                  select: {
                    id: true,
                    descricao: true,
                    codigo: true,
                    modelo: true,
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { dataPrevisao: 'asc' },
    });

    const obra = execucao.atividade.obraEtapa.obra;
    const endereco = obra.endereco
      ? `${obra.endereco.logradouro}, ${obra.endereco.numero ?? 'S/N'} - ${obra.endereco.bairro ?? ''}, ${obra.endereco.cidade ?? ''} - ${obra.endereco.estado ?? ''}`
      : 'Endereço não cadastrado';

    return {
      colaborador: execucao.atribuidoA,
      obra: {
        id: obra.id,
        codigo: obra.codigo,
        endereco,
      },
      veiculo: todasExecucoes[0]?.veiculo,
      tarefas: todasExecucoes.map((ex) => {
        const itens =
          ex.separacoes?.[0]?.itens ??
          ex.atividade.execucoes.find((e) => e.separacoes.length)?.separacoes[0]
            ?.itens ??
          [];
        return {
          id: ex.id,
          descricao: montarRotuloAtividade(ex.atividade),
          etapa: ex.atividade.obraEtapa.nome,
          dataPrevisao: ex.dataPrevisao,
          status: ex.status,
          concluido: ex.status === 'CONCLUIDA',
          dataConclusao: ex.dataConclusao,
          fotoConclusaoUrl: ex.fotoConclusaoUrl,
          observacaoConclusao: ex.observacaoConclusao,
          materiais: itens
            .filter((i) => i.material)
            .map(
              (i) =>
                `${i.material?.nome} (${Number(i.quantidadeNecessaria)} ${i.material?.unidade?.nome ?? 'un'})`,
            ),
          epis: itens
            .filter((i) => i.epi)
            .map(
              (i) => `${i.epi?.nome} (Qtd: ${Number(i.quantidadeNecessaria)})`,
            ),
          equipamentos: itens
            .filter((i) => i.equipamento)
            .map(
              (i) => `${i.equipamento?.descricao} [${i.equipamento?.codigo}]`,
            ),
        };
      }),
    };
  }

  async concluirTarefa(
    execucaoId: string,
    dto: ConcluirTarefaColaboradorInput,
  ) {
    const exec = await this.prisma.execucaoAtividade.findUnique({
      where: { id: execucaoId },
    });

    if (!exec) {
      throw new NotFoundException('Atividade não encontrada');
    }

    if (exec.tokenAcesso !== dto.token) {
      throw new BadRequestException('Token inválido para esta atividade');
    }

    let fotoUrl = exec.fotoConclusaoUrl;

    if (dto.fotoWebpBase64) {
      try {
        const base64Data = dto.fotoWebpBase64.replace(
          /^data:image\/\w+;base64,/,
          '',
        );
        const buffer = Buffer.from(base64Data, 'base64');
        const uploadDir = path.join(process.cwd(), 'uploads', 'conclusoes');
        await fs.mkdir(uploadDir, { recursive: true });

        const fileName = `${execucaoId}_${Date.now()}.webp`;
        const filePath = path.join(uploadDir, fileName);
        await fs.writeFile(filePath, buffer);

        fotoUrl = `/uploads/conclusoes/${fileName}`;
      } catch {
        // Falha no salvamento da imagem não impede a conclusão da tarefa
      }
    }

    const statusNovo = dto.concluido ? 'CONCLUIDA' : 'PENDENTE';

    // Atualiza a execução do colaborador solicitante
    const atualizada = await this.prisma.execucaoAtividade.update({
      where: { id: execucaoId },
      data: {
        status: statusNovo,
        dataConclusao: dto.concluido ? new Date() : null,
        fotoConclusaoUrl: fotoUrl,
        observacaoConclusao: dto.observacao ?? exec.observacaoConclusao,
      },
    });

    // Sincroniza também as demais execuções ativas da mesma atividade nesta obra
    await this.prisma.execucaoAtividade.updateMany({
      where: {
        atividadeId: exec.atividadeId,
        id: { not: execucaoId },
        status: { not: 'CANCELADA' },
      },
      data: {
        status: statusNovo,
        dataConclusao: dto.concluido ? new Date() : null,
        fotoConclusaoUrl: fotoUrl,
        observacaoConclusao: dto.observacao ?? exec.observacaoConclusao,
      },
    });

    return atualizada;
  }
}
