/**
 * Simulação completa do fluxo operacional (pipeline real da API):
 *
 *   atendimento → orçamento (3 atividades + 4 despesas) → enviar → aprovar
 *   → obra → planejamento de execução (execuções + separações)
 *
 * Uso (dentro de imper_api, com a API em :3000):
 *   npx tsx prisma/sim-fluxo.ts            # executa a simulação
 *   npx tsx prisma/sim-fluxo.ts --rollback # apaga tudo o que a simulação criou
 *
 * Os IDs criados ficam em prisma/sim-fluxo.ids.json (gerado na execução).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const BASE = 'http://localhost:3000/api';
const IDS_FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  'sim-fluxo.ids.json',
);

const prisma = new PrismaClient();

type Ids = {
  token?: string;
  atendimentoId?: number;
  clienteUserId?: number;
  orcamentoId?: number;
  obraId?: number;
};

async function api<T>(
  method: string,
  path: string,
  body?: unknown,
  token?: string,
): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: unknown = text;
  try {
    json = JSON.parse(text);
  } catch {
    /* resposta não-JSON */
  }
  if (!res.ok) {
    throw new Error(
      `${method} ${path} → ${res.status}: ${
        typeof json === 'string' ? json : JSON.stringify(json)
      }`,
    );
  }
  return json as T;
}

async function login(): Promise<string> {
  const r = await api<{ token: string }>('POST', '/auth/login', {
    email: 'admin@imper.local',
    senha: 'admin123',
  });
  return r.token;
}

// ---------------------------------------------------------------------------
// ROLLBACK
// ---------------------------------------------------------------------------
async function rollback() {
  let ids: Ids;
  try {
    ids = JSON.parse(readFileSync(IDS_FILE, 'utf8')) as Ids;
  } catch {
    console.log(
      'Nenhum arquivo de IDs da simulação encontrado; nada a apagar.',
    );
    return;
  }
  const { obraId, orcamentoId, atendimentoId, clienteUserId } = ids;
  console.log('↩ Rollback da simulação...');

  if (obraId) {
    const obra = await prisma.obra.findUnique({
      where: { id: obraId },
      include: {
        etapas: { include: { atividades: { select: { id: true } } } },
      },
    });
    if (obra) {
      const atividadeIds = obra.etapas.flatMap((e) =>
        e.atividades.map((a) => a.id),
      );
      const execucoes = await prisma.execucaoAtividade.findMany({
        where: { atividadeId: { in: atividadeIds } },
        select: { id: true },
      });
      const execucaoIds = execucoes.map((e) => e.id);
      await prisma.separacaoItem.deleteMany({
        where: { separacao: { executucaoAtividadeId: { in: execucaoIds } } },
      });
      await prisma.separacao.deleteMany({
        where: { executucaoAtividadeId: { in: execucaoIds } },
      });
      await prisma.execucaoAtividade.deleteMany({
        where: { atividadeId: { in: atividadeIds } },
      });
      await prisma.obraAtividadeMaterial.deleteMany({
        where: { obraAtividade: { obraEtapa: { obraId } } },
      });
      await prisma.obraAtividade.deleteMany({
        where: { obraEtapa: { obraId } },
      });
      await prisma.obraEtapa.deleteMany({ where: { obraId } });
      await prisma.obra.delete({ where: { id: obraId } });
      console.log(
        `  ✓ obra ${obraId} (etapas, atividades, execuções, separações) removida`,
      );
    }
  }

  if (orcamentoId) {
    // ficha, atividades (+materiais/epis) e despesas caem em cascata
    await prisma.orcamento.delete({ where: { id: orcamentoId } });
    console.log(`  ✓ orçamento ${orcamentoId} removido (cascata)`);
  }

  if (atendimentoId) {
    await prisma.atendimento.delete({ where: { id: atendimentoId } });
    console.log(
      `  ✓ atendimento ${atendimentoId} removido (logs/itens em cascata)`,
    );
  }

  if (clienteUserId) {
    await prisma.usuarioPapel.deleteMany({ where: { userId: clienteUserId } });
    await prisma.user.delete({ where: { id: clienteUserId } });
    console.log(`  ✓ cliente ${clienteUserId} removido`);
  }

  writeFileSync(IDS_FILE, '{}');
  console.log('Rollback concluído.');
}

// ---------------------------------------------------------------------------
// SIMULAÇÃO
// ---------------------------------------------------------------------------
async function simular() {
  const ids: Ids = {};
  const passo = (n: string) => console.log(`\n=== ${n} ===`);

  passo('1. Login');
  const token = await login();
  ids.token = token;
  console.log('  ✓ token obtido (admin@imper.local)');

  passo('2. Atendimento (cliente criado inline)');
  const at = await api<{
    id: number;
    status: string;
    user: { id: number; nome: string };
  }>(
    'POST',
    '/atendimentos',
    {
      canal: 'WHATSAPP',
      urgencia: 'NORMAL',
      visitaSolicitada: false,
      descricao:
        'Simulação: impermeabilização de laje + acabamento — cliente quer orçamento completo.',
      userName: 'Cliente Simulação Fluxo',
      userTelefone: '11999990001',
      userEmail: 'sim.fluxo@exemplo.com',
    },
    token,
  );
  ids.atendimentoId = at.id;
  ids.clienteUserId = at.user.id;
  console.log(
    `  ✓ atendimento #${at.id} criado (status ${at.status}) p/ ${at.user.nome} (user ${at.user.id})`,
  );

  console.log('  → transições de status');
  for (const status of ['EM_ANDAMENTO', 'ORCAMENTAMENTO']) {
    const r = await api<{ status: string }>(
      'PATCH',
      `/atendimentos/${at.id}/status`,
      { status },
      token,
    );
    console.log(`    ✓ ${status}`);
    if (status === 'ORCAMENTAMENTO' && r.status !== 'ORCAMENTAMENTO') {
      throw new Error(`Esperava ORCAMENTAMENTO, veio ${r.status}`);
    }
  }

  passo('3. Orçamento (3 atividades / 3 etapas + 4 despesas)');
  const dto = {
    atendimentoId: at.id,
    urgencia: 'URGENTE' as const,
    observacoes:
      'Simulação de fluxo completo — despesas adicionais somadas no total.',
    areaM2: 120,
    valorM2: 85,
    ficha: {
      areaPisoM2: 80,
      areaParedeM2: 40,
      perimetroM: 36,
      acabamentoPiso: 'CERAMICA' as const,
      acabamentoParede: 'PINTURA' as const,
      tipoForro: 'GESSO' as const,
      padraoAcabamento: 'STANDARD' as const,
      caixasLuz: 4,
      cuidados: ['Proteger piso existente', 'Não molhar área técnica'],
      risco1: 'Queda de material da laje',
      acao1: 'Barreira perimetral e capacete',
      risco2: 'Contato com produto químico',
      acao2: 'Luvas e óculos de proteção',
      risco3: 'Escorregamento em piso molhado',
      acao3: 'Sinalização e botina com biqueira',
    },
    atividades: [
      {
        // 1) Etapa Início — preparação da laje
        etapaId: 1,
        subServicoId: 2, // Preparação
        linhas: [
          {
            titulo: 'Remoção de revestimento da laje',
            descricao: 'Remover revestimento solto e regularizar o substrato',
            verboId: 2, // remover
            objetoId: 2, // revestimento
            localId: 1, // sala
            caracteristicaId: 3, // nova
            unidadeId: 1, // UNIDADE
            quantidade: 10,
            areaM2: 10,
            areaUnidade: 'm2' as const,
            moValorHora: 55,
            moPessoas: 2,
            moHoras: 4,
            materiais: [{ materialId: 6, quantidade: 3 }], // APLICADOR DE MASSA
            epis: [{ epiId: 63, quantidade: 2 }], // BOTINA DE SEGURANÇA
          },
        ],
      },
      {
        // 2) Etapa Em andamento — impermeabilização
        etapaId: 2,
        subServicoId: 7, // Impermeabilização
        linhas: [
          {
            titulo: 'Aplicação de sistema impermeabilizante',
            descricao: 'Primer + manta em duas demãos com sobreposição',
            verboId: 1, // aplicar
            objetoId: 2, // revestimento
            localId: 1,
            caracteristicaId: 1, // branca
            unidadeId: 3, // BALDE 18L
            quantidade: 4,
            areaM2: 80,
            areaUnidade: 'm2' as const,
            moValorHora: 60,
            moPessoas: 2,
            moHoras: 6,
            materiais: [
              { materialId: 88, quantidade: 4 }, // DENVER MANTA PRIMER
              { materialId: 12, quantidade: 5 }, // ARGAMASSA ACIII
            ],
            epis: [{ epiId: 76, quantidade: 4 }], // FILTRO PARA RESPIRADOR
          },
        ],
      },
      {
        // 3) Etapa Acabamento — pintura
        etapaId: 3,
        subServicoId: 15, // Pintura
        linhas: [
          {
            titulo: 'Pintura de acabamento',
            descricao: 'Duas demães de tinta acrílica fosca nas paredes',
            verboId: 4, // pintar
            objetoId: 1, // tinta
            localId: 2, // cozinha
            caracteristicaId: 2, // fosca
            unidadeId: 3, // BALDE 18L
            quantidade: 2,
            areaM2: 40,
            areaUnidade: 'm2' as const,
            moValorHora: 50,
            moPessoas: 1,
            moHoras: 8,
            materiais: [{ materialId: 51, quantidade: 2 }], // DENVER ANTIMOFO
            epis: [{ epiId: 78, quantidade: 2 }], // JOELHEIRA DE PROTEÇÃO
          },
        ],
      },
    ],
    despesas: [
      {
        categoria: 'HOSPEDAGEM' as const,
        descricao: 'Diária em hotel próximo à obra',
        quantidade: 2,
        valorUnitario: 180,
      },
      {
        // descrição vazia de propósito: regressão da correção (qtd × valor)
        categoria: 'ALIMENTACAO' as const,
        descricao: '',
        quantidade: 6,
        valorUnitario: 25,
      },
      {
        categoria: 'COMBUSTIVEL' as const,
        descricao: 'Gasolina da KOMBI (deslocamentos)',
        quantidade: 40,
        valorUnitario: 5.89,
      },
      {
        categoria: 'LOCACAO_VEICULO' as const,
        descricao: 'Diária da betoneira',
        quantidade: 3,
        valorUnitario: 150,
      },
    ],
  };

  const orc = await api<{
    id: number;
    codigo: string;
    status: string;
    valorTotal: number;
  }>('POST', '/orcamentos', dto, token);
  ids.orcamentoId = orc.id;
  const despesasTotal = dto.despesas.reduce(
    (s, d) => s + d.quantidade * d.valorUnitario,
    0,
  );
  console.log(
    `  ✓ orçamento ${orc.codigo} (#${orc.id}) status=${orc.status} valorTotal=R$ ${Number(orc.valorTotal).toFixed(2)} (despesas previstas R$ ${despesasTotal.toFixed(2)})`,
  );

  passo('4. Enviar → Aprovar (gera obra)');
  const enviado = await api<{ status: string }>(
    'POST',
    `/orcamentos/${orc.id}/enviar`,
    undefined,
    token,
  );
  console.log(`  ✓ enviar → status ${enviado.status}`);

  const aprov = await api<{
    orcamento: { id: number; status: string };
    obra: { id: number; codigo: string; status: string };
  }>('POST', `/orcamentos/${orc.id}/aprovar`, undefined, token);
  ids.obraId = aprov.obra.id;
  console.log(
    `  ✓ aprovar → orçamento ${aprov.orcamento.status}, obra ${aprov.obra.codigo} (#${aprov.obra.id}) status=${aprov.obra.status}`,
  );

  passo('5. Planejamento de execução');
  const plan0 = await api<{
    obra: {
      etapas: Array<{
        nome: string;
        atividades: Array<{ id: string; descricao: string }>;
      }>;
    };
    catalogos: {
      colaboradores: Array<{ id: number; nome: string }>;
      veiculos: Array<{ id: number; nome: string; placa: string }>;
      epis: Array<{ id: number; nome: string }>;
      equipamentos: Array<{ id: number; codigo: string; descricao: string }>;
    };
  }>('GET', `/obras/${aprov.obra.id}/planejamento`, undefined, token);

  const todasAtiv = plan0.obra.etapas.flatMap((e) => e.atividades);
  const colabs = plan0.catalogos.colaboradores;
  const veiculo = plan0.catalogos.veiculos[0];
  const epiIds = plan0.catalogos.epis.slice(0, 2).map((e) => e.id);
  const equipIds = plan0.catalogos.equipamentos.slice(0, 2).map((e) => e.id);
  console.log(
    `  ✓ obra tem ${plan0.obra.etapas.length} etapas e ${todasAtiv.length} atividades`,
  );
  console.log(
    `    colaboradores: ${colabs.map((c) => `${c.id}:${c.nome}`).join(', ') || 'nenhum'}`,
  );
  console.log(
    `    veículo: ${veiculo ? `${veiculo.nome} ${veiculo.placa}` : 'nenhum'}`,
  );

  if (colabs.length === 0)
    throw new Error('Nenhum colaborador com papel COLABORADOR no banco');
  if (todasAtiv.length === 0)
    throw new Error('Obra sem atividades para planejar');

  const dataBase = new Date();
  const dataPrevisao = (dias: number) => {
    const dt = new Date(dataBase);
    dt.setDate(dt.getDate() + dias);
    return dt.toISOString();
  };

  const payload = {
    dataInicioPrevista: dataPrevisao(3),
    dispararAgora: false,
    atividades: todasAtiv.map((ativ, i) => ({
      atividadeId: ativ.id,
      // divide os 2 primeiros colaboradores entre as atividades
      colaboradoresIds: [
        colabs[i % colabs.length].id,
        colabs[(i + 1) % colabs.length].id,
      ].filter((v, idx, arr) => arr.indexOf(v) === idx),
      dataPrevisao: dataPrevisao(i + 1),
      veiculoId: veiculo?.id,
      materiais: [
        { materialId: 88, quantidade: 4 },
        { materialId: 12, quantidade: 5 },
      ],
      epis: epiIds.map((epiId) => ({ epiId, quantidade: 2 })),
      equipamentos: equipIds.map((equipamentoId) => ({ equipamentoId })),
    })),
  };

  const plan1 = await api<{ obra: { statusWhatsapp: string } }>(
    'POST',
    `/obras/${aprov.obra.id}/planejamento`,
    payload,
    token,
  );
  console.log(
    `  ✓ planejamento salvo (statusWhatsapp=${plan1.obra.statusWhatsapp})`,
  );

  passo('6. Conferência final (leitura + banco)');
  const plan2 = await obterPlanejamentoCompleto(aprov.obra.id, token);

  let execucoes = 0;
  let separacoes = 0;
  let itensSep = 0;
  for (const etapa of plan2.obra.etapas) {
    for (const ativ of etapa.atividades) {
      const execs = ativ.execucoes ?? [];
      execucoes += execs.length;
      for (const e of execs) {
        separacoes += e.separacoes?.length ?? 0;
        for (const s of e.separacoes ?? []) itensSep += s.itens?.length ?? 0;
      }
      console.log(
        `    • [${etapa.nome}] ${ativ.descricao.slice(0, 48)} — execuções=${execs.length}` +
          ` (${execs.map((e) => `${e.atribuidoA?.nome ?? 's/colab'}@${e.dataPrevisao ? e.dataPrevisao.slice(0, 10) : 's/data'}`).join(' | ')})`,
      );
    }
  }

  // conferência direta no banco
  const { orcamentoId, obraId } = ids;
  if (orcamentoId === undefined || obraId === undefined) {
    throw new Error('IDs da simulação não foram gravados');
  }
  const orcFinal = await prisma.orcamento.findUniqueOrThrow({
    where: { id: orcamentoId },
    include: { atividades: true, despesas: true, ficha: true },
  });
  const somaLinhas = orcFinal.atividades.reduce(
    (s, a) => s + Number(a.linhaValorTotal),
    0,
  );
  const somaDespesas = orcFinal.despesas.reduce(
    (s, d) => s + Number(d.quantidade) * Number(d.valorUnitario),
    0,
  );
  const somaSnapshot = orcFinal.despesas.reduce(
    (s, d) => s + Number(d.valorTotal),
    0,
  );

  const obraDb = await prisma.obra.findUniqueOrThrow({
    where: { id: obraId },
    include: { etapas: { include: { atividades: true } } },
  });
  const execDb = await prisma.execucaoAtividade.count({
    where: { atividade: { obraEtapa: { obraId: obraId } } },
  });
  const sepDb = await prisma.separacao.count({
    where: {
      executucaoAtividade: {
        atividade: { obraEtapa: { obraId: obraId } },
      },
    },
  });
  const sepItensDb = await prisma.separacaoItem.count({
    where: {
      separacao: {
        executucaoAtividade: {
          atividade: { obraEtapa: { obraId: obraId } },
        },
      },
    },
  });

  console.log('\n  — Orçamento —');
  console.log(
    `    código................ ${orcFinal.codigo}  (status ${orcFinal.status})`,
  );
  console.log(
    `    atividades............ ${orcFinal.atividades.length} linhas (3 etapas)`,
  );
  console.log(`    soma das linhas....... R$ ${somaLinhas.toFixed(2)}`);
  console.log(
    `    despesas adicionais... ${orcFinal.despesas.length} → R$ ${somaDespesas.toFixed(2)} (snapshot R$ ${somaSnapshot.toFixed(2)})`,
  );
  for (const d of orcFinal.despesas) {
    console.log(
      `      · ${d.categoria.padEnd(16)} ${String(Number(d.quantidade)).padStart(4)} × ${String(Number(d.valorUnitario).toFixed(2)).padStart(7)} = R$ ${Number(d.valorTotal).toFixed(2)}  ${d.descricao ? `— ${d.descricao}` : '— (sem descrição)'}`,
    );
  }
  const base = Number(orcFinal.areaM2 ?? 0) * Number(orcFinal.valorM2 ?? 0);
  const esperado = Math.round((base + somaLinhas + somaDespesas) * 100) / 100;
  console.log(
    `    base areaM2×valorM2.. R$ ${base.toFixed(2)} (${Number(orcFinal.areaM2)} m² × R$ ${Number(orcFinal.valorM2)})`,
  );
  console.log(
    `    linhas + despesas..... R$ ${(somaLinhas + somaDespesas).toFixed(2)}`,
  );
  console.log(
    `    valorTotal gravado.... R$ ${Number(orcFinal.valorTotal).toFixed(2)}`,
  );
  console.log(
    `    ficha + análise crítica ${orcFinal.ficha ? 'preenchida (6 pares risco/ação)' : 'AUSENTE'}`,
  );

  console.log('\n  — Obra / Planejamento —');
  console.log(
    `    obra.................. ${obraDb.codigo} (status ${obraDb.status}, contratado R$ ${Number(obraDb.valorContratado).toFixed(2)})`,
  );
  console.log(
    `    dataInicioPrevista.... ${obraDb.dataInicioPrevista?.toISOString().slice(0, 10) ?? '—'}`,
  );
  console.log(
    `    etapas/atividades..... ${obraDb.etapas.length} / ${obraDb.etapas.reduce((s, e) => s + e.atividades.length, 0)}`,
  );
  console.log(`    execuções (API)....... ${execucoes}  |  banco: ${execDb}`);
  console.log(`    separações (API)...... ${separacoes}  |  banco: ${sepDb}`);
  console.log(
    `    itens de separação.... ${itensSep}  |  banco: ${sepItensDb}`,
  );

  const ok =
    orcFinal.status === 'APROVADO' &&
    execucoes === execDb &&
    execDb > 0 &&
    sepDb > 0 &&
    Math.abs(Number(orcFinal.valorTotal) - esperado) < 0.011;
  console.log(
    `\n${ok ? '✅ SIMULAÇÃO OK' : '⚠ SIMULAÇÃO COM DIVERGÊNCIAS — conferir acima'}`,
  );

  writeFileSync(IDS_FILE, JSON.stringify(ids, null, 2));
  console.log(`IDs salvos em ${IDS_FILE} (use --rollback para desfazer).`);
}

async function obterPlanejamentoCompleto(obraId: number, token: string) {
  return api<{
    obra: {
      etapas: Array<{
        nome: string;
        atividades: Array<{
          id: string;
          descricao: string;
          execucoes?: Array<{
            id: string;
            atribuidoA?: { nome: string } | null;
            dataPrevisao?: string | null;
            separacoes?: Array<{ itens: unknown[] }>;
          }>;
        }>;
      }>;
    };
  }>('GET', `/obras/${obraId}/planejamento`, undefined, token);
}

async function main() {
  if (process.argv.includes('--rollback')) {
    await rollback();
    return;
  }
  await simular();
}

main()
  .catch((e) => {
    console.error(
      '\n❌ Falha na simulação:',
      e instanceof Error ? e.message : e,
    );
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
