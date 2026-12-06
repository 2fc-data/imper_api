/**
 * Simulações em lote (4 variações) do fluxo completo:
 *   atendimento → orçamento → enviar → aprovar → obra → planejamento
 *
 * Uso:
 *   npx tsx prisma/sim-fluxo-variacoes.ts            # executa as 4 variações
 *   npx tsx prisma/sim-fluxo-variacoes.ts --rollback # apaga todas as 4
 *
 * Cada variação cria seu próprio cliente/atendimento/orçamento/obra.
 * Os IDs ficam em prisma/sim-fluxo-variacoes.ids.json (array de 4 objetos).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PrismaClient } from '@prisma/client';

const BASE = 'http://localhost:3000/api';
const IDS_FILE = join(dirname(fileURLToPath(import.meta.url)), 'sim-fluxo-variacoes.ids.json');

const prisma = new PrismaClient();

type SimIds = {
  token?: string;
  atendimentoId: number;
  clienteUserId: number;
  orcamentoId: number;
  obraId: number;
  label: string;
};

type Variacao = {
  label: string;
  cliente: { nome: string; telefone: string; email: string; descricao: string };
  orcamento: {
    urgencia: 'NORMAL' | 'URGENTE' | 'URGENTISSIMO';
    areaM2: number;
    valorM2: number;
    observacoes: string;
    ficha: any;
    atividades: any[];
    despesas: any[];
  };
  planejamento: {
    dataInicioOffset: number;
    colaboradoresPorAtividade: number;
  };
};

// ---------------------------------------------------------------------------
// 4 VARIAÇÕES
// ---------------------------------------------------------------------------
const VARIACOES: Variacao[] = [
  // -------------------------------------------------
  // 1) IMPERMEABILIZAÇÃO SIMPLES — 1 atividade, SEM despesas
  // -------------------------------------------------
  {
    label: 'V1 - Impermeabilização simples (sem despesas)',
    cliente: {
      nome: 'Simulação V1 - Simples',
      telefone: '11999990002',
      email: 'sim.v1@exemplo.com',
      descricao: 'Impermeabilização de laje descoberta — apenas aplicação de manta',
    },
    orcamento: {
      urgencia: 'NORMAL',
      areaM2: 60,
      valorM2: 70,
      observacoes: 'V1 - Obra simples, apenas impermeabilização, sem despesas adicionais.',
      ficha: {
        areaPisoM2: 60,
        areaParedeM2: null,
        perimetroM: 32,
        acabamentoPiso: 'CERAMICA' as const,
        acabamentoParede: 'PINTURA' as const,
        tipoForro: 'NENHUM' as const,
        padraoAcabamento: 'BASICO' as const,
        caixasLuz: 0,
        cuidados: ['Proteger ralos e pontos de drenagem'],
        risco1: 'Queda em altura',
        acao1: 'Cinto de segurança e linha de vida',
      },
      atividades: [
        {
          etapaId: 2,
          subServicoId: 7,
          linhas: [
            {
              titulo: 'Aplicação de manta asfáltica',
              descricao: 'Primer + manta em duas demãos',
              verboId: 1,
              objetoId: 2,
              localId: 1,
              caracteristicaId: 1,
              unidadeId: 3,
              quantidade: 3,
              areaM2: 60,
              areaUnidade: 'm2' as const,
              moValorHora: 60,
              moPessoas: 2,
              moHoras: 5,
              materiais: [{ materialId: 88, quantidade: 3 }],
              epis: [{ epiId: 63, quantidade: 2 }],
            },
          ],
        },
      ],
      despesas: [],
    },
    planejamento: { dataInicioOffset: 2, colaboradoresPorAtividade: 1 },
  },

  // -------------------------------------------------
  // 2) REFORMA DE BANHEIRO — 2 atividades, COM despesas (hospedagem + alimentação)
  // -------------------------------------------------
  {
    label: 'V2 - Reforma banheiro (com hospedagem/alimentação)',
    cliente: {
      nome: 'Simulação V2 - Banheiro',
      telefone: '11999990003',
      email: 'sim.v2@exemplo.com',
      descricao: 'Reforma completa de banheiro — impermeabilização + revestimento + pintura',
    },
    orcamento: {
      urgencia: 'URGENTE',
      areaM2: 25,
      valorM2: 180,
      observacoes: 'V2 - Banheiro pequeno, equipe pernoita no local por 3 noites.',
      ficha: {
        areaPisoM2: 8,
        areaParedeM2: 30,
        perimetroM: 12,
        acabamentoPiso: 'PORCELANATO' as const,
        acabamentoParede: 'REVESTIMENTO_CERAMICO' as const,
        tipoForro: 'PVC' as const,
        padraoAcabamento: 'STANDARD' as const,
        caixasLuz: 2,
        cuidados: ['Não danificar tubulações existentes', 'Testar estanqueidade antes de fechar'],
        risco1: 'Contato com cimento/cola',
        acao1: 'Luva nitrílica e óculos',
        risco2: 'Corte em ferramenta de corte',
        acao2: 'Luva anti-corte e protetor facial',
      },
      atividades: [
        {
          etapaId: 2,
          subServicoId: 7,
          linhas: [
            {
              titulo: 'Impermeabilização de caixa de banho',
              descricao: 'Sistema cimentício flexível em paredes e piso',
              verboId: 1,
              objetoId: 2,
              localId: 3,
              caracteristicaId: 3,
              unidadeId: 3,
              quantidade: 2,
              areaM2: 15,
              areaUnidade: 'm2' as const,
              moValorHora: 65,
              moPessoas: 1,
              moHoras: 4,
              materiais: [{ materialId: 12, quantidade: 3 }],
              epis: [{ epiId: 74, quantidade: 1 }, { epiId: 76, quantidade: 1 }],
            },
          ],
        },
        {
          etapaId: 3,
          subServicoId: 12,
          linhas: [
            {
              titulo: 'Instalação de porcelanato',
              descricao: 'Piso e paredes até 2,10m com rejunte epóxi',
              verboId: 3,
              objetoId: 2,
              localId: 3,
              caracteristicaId: 3,
              unidadeId: 2,
              quantidade: 35,
              areaM2: 20,
              areaUnidade: 'm2' as const,
              moValorHora: 70,
              moPessoas: 1,
              moHoras: 8,
              materiais: [{ materialId: 51, quantidade: 2 }],
              epis: [{ epiId: 78, quantidade: 1 }],
            },
          ],
        },
      ],
      despesas: [
        { categoria: 'HOSPEDAGEM' as const, descricao: 'Hotel próximo 3 noites (equipe)', quantidade: 3, valorUnitario: 200 },
        { categoria: 'ALIMENTACAO' as const, descricao: 'Refeições equipe (3 dias × 2 pessoas)', quantidade: 6, valorUnitario: 35 },
        { categoria: 'COMBUSTIVEL' as const, descricao: 'Deslocamento diário (ida/volta 30km × 3)', quantidade: 90, valorUnitario: 5.85 },
      ],
    },
    planejamento: { dataInicioOffset: 1, colaboradoresPorAtividade: 2 },
  },

  // -------------------------------------------------
  // 3) LAJE GRANDE + PINTURA — 3 atividades, COM 4 despesas (inclui locação)
  // -------------------------------------------------
  {
    label: 'V3 - Laje grande + pintura (4 despesas com locação)',
    cliente: {
      nome: 'Simulação V3 - Laje + Pintura',
      telefone: '11999990004',
      email: 'sim.v3@exemplo.com',
      descricao: 'Impermeabilização de laje 200m² + pintura de acabamento — obra de porte médio',
    },
    orcamento: {
      urgencia: 'URGENTISSIMO',
      areaM2: 200,
      valorM2: 95,
      observacoes: 'V3 - Prazo apertado, aluguel de equipamentos, equipe 3 pessoas.',
      ficha: {
        areaPisoM2: 150,
        areaParedeM2: 50,
        perimetroM: 60,
        acabamentoPiso: 'CIMENTO' as const,
        acabamentoParede: 'PINTURA' as const,
        tipoForro: 'GESSO' as const,
        padraoAcabamento: 'PREMIUM' as const,
        caixasLuz: 6,
        cuidados: ['Cronograma apertado — turnos de 10h', 'Entrega de materiais just-in-time'],
        risco1: 'Queda de altura (laje)',
        acao1: 'Guarda-corpo + cinto + linha de vida',
        risco2: 'Manuseio de solvente tinta',
        acao2: 'Respirador com filtro químico + luva nitrílica',
        risco3: 'Ruído excessivo (betoneira/lixadeira)',
        acao3: 'Protetor auricular + rodízio de operadores',
      },
      atividades: [
        {
          etapaId: 1,
          subServicoId: 2,
          linhas: [
            {
              titulo: 'Preparação e limpeza da laje',
              descricao: 'Remoção de partes soltas, lavagem e secagem',
              verboId: 2,
              objetoId: 2,
              localId: 1,
              caracteristicaId: 3,
              unidadeId: 1,
              quantidade: 1,
              areaM2: 200,
              areaUnidade: 'm2' as const,
              moValorHora: 50,
              moPessoas: 3,
              moHoras: 6,
              materiais: [{ materialId: 6, quantidade: 5 }],
              epis: [{ epiId: 63, quantidade: 3 }, { epiId: 74, quantidade: 3 }],
            },
          ],
        },
        {
          etapaId: 2,
          subServicoId: 7,
          linhas: [
            {
              titulo: 'Sistema impermeabilizante bicomponente',
              descricao: 'Primer + 2 demãos de manta líquida elastomérica',
              verboId: 1,
              objetoId: 2,
              localId: 1,
              caracteristicaId: 1,
              unidadeId: 3,
              quantidade: 12,
              areaM2: 200,
              areaUnidade: 'm2' as const,
              moValorHora: 75,
              moPessoas: 3,
              moHoras: 8,
              materiais: [{ materialId: 88, quantidade: 12 }, { materialId: 12, quantidade: 10 }],
              epis: [{ epiId: 76, quantidade: 3 }, { epiId: 61, quantidade: 3 }],
            },
          ],
        },
        {
          etapaId: 3,
          subServicoId: 15,
          linhas: [
            {
              titulo: 'Pintura epóxi de alto tráfego',
              descricao: 'Duas demãos em toda a área impermeabilizada',
              verboId: 4,
              objetoId: 1,
              localId: 1,
              caracteristicaId: 1,
              unidadeId: 3,
              quantidade: 8,
              areaM2: 200,
              areaUnidade: 'm2' as const,
              moValorHora: 80,
              moPessoas: 2,
              moHoras: 6,
              materiais: [{ materialId: 51, quantidade: 8 }],
              epis: [{ epiId: 74, quantidade: 2 }, { epiId: 61, quantidade: 2 }],
            },
          ],
        },
      ],
      despesas: [
        { categoria: 'HOSPEDAGEM' as const, descricao: 'Hotel 5 noites (equipe 3 pessoas)', quantidade: 15, valorUnitario: 180 },
        { categoria: 'ALIMENTACAO' as const, descricao: '', quantidade: 30, valorUnitario: 40 },
        { categoria: 'COMBUSTIVEL' as const, descricao: 'Veículos obra + deslocamentos', quantidade: 200, valorUnitario: 5.9 },
        { categoria: 'LOCACAO_VEICULO' as const, descricao: 'Betoneira + compressor + gerador (5 dias)', quantidade: 5, valorUnitario: 350 },
      ],
    },
    planejamento: { dataInicioOffset: 0, colaboradoresPorAtividade: 3 },
  },

  // -------------------------------------------------
  // 4) REPARO LOCALIZADO — 1 atividade + ficha, SEM despesas, área pequena
  // -------------------------------------------------
  {
    label: 'V4 - Reparo localizado (sem despesas, área pequena)',
    cliente: {
      nome: 'Simulação V4 - Reparo',
      telefone: '11999990005',
      email: 'sim.v4@exemplo.com',
      descricao: 'Reparo pontual de infiltração em laje — área 12m²',
    },
    orcamento: {
      urgencia: 'NORMAL',
      areaM2: 12,
      valorM2: 220,
      observacoes: 'V4 - Reparo rápido, 1 dia de execução, sem pernoite.',
      ficha: {
        areaPisoM2: 12,
        areaParedeM2: null,
        perimetroM: 14,
        acabamentoPiso: 'OUTRO' as const,
        acabamentoParede: 'OUTRO' as const,
        tipoForro: 'NENHUM' as const,
        padraoAcabamento: 'BASICO' as const,
        caixasLuz: 0,
        cuidados: ['Teste de estanqueidade 24h após cura'],
        risco1: 'Produto químico em espaço confinado',
        acao1: 'Ventilação forçada + respirador + monitoramento',
      },
      atividades: [
        {
          etapaId: 2,
          subServicoId: 11,
          linhas: [
            {
              titulo: 'Injeção de resina poliuretano + regularização',
              descricao: 'Furo + injeção sob pressão + acabamento cimentício',
              verboId: 1,
              objetoId: 2,
              localId: 1,
              caracteristicaId: 3,
              unidadeId: 1,
              quantidade: 1,
              areaM2: 12,
              areaUnidade: 'm2' as const,
              moValorHora: 90,
              moPessoas: 1,
              moHoras: 4,
              materiais: [{ materialId: 88, quantidade: 2 }, { materialId: 12, quantidade: 1 }],
              epis: [{ epiId: 76, quantidade: 1 }, { epiId: 61, quantidade: 1 }],
            },
          ],
        },
      ],
      despesas: [],
    },
    planejamento: { dataInicioOffset: 5, colaboradoresPorAtividade: 1 },
  },
];

// ---------------------------------------------------------------------------
// HTTP + ROLLBACK
// ---------------------------------------------------------------------------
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
    /* não-JSON */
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

async function rollbackTudo() {
  let todas: SimIds[];
  try {
    todas = JSON.parse(readFileSync(IDS_FILE, 'utf8')) as SimIds[];
  } catch {
    console.log('Nenhum arquivo de IDs; nada a apagar.');
    return;
  }
  console.log(`\n↩ Rollback de ${todas.length} simulações...`);

  for (const ids of todas) {
    await rollbackUma(ids);
  }
  writeFileSync(IDS_FILE, '[]');
  console.log('Rollback completo.\n');
}

async function rollbackUma(ids: SimIds) {
  const { obraId, orcamentoId, atendimentoId, clienteUserId, label } = ids;
  console.log(`  ↩ ${label}`);

  if (obraId) {
    const obra = await prisma.obra.findUnique({
      where: { id: obraId },
      include: { etapas: { include: { atividades: { select: { id: true } } } } },
    });
    if (obra) {
      const atividadeIds = obra.etapas.flatMap((e) => e.atividades.map((a) => a.id));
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
    }
  }
  if (orcamentoId) await prisma.orcamento.delete({ where: { id: orcamentoId } });
  if (atendimentoId) await prisma.atendimento.delete({ where: { id: atendimentoId } });
  if (clienteUserId) {
    await prisma.usuarioPapel.deleteMany({ where: { userId: clienteUserId } });
    await prisma.user.delete({ where: { id: clienteUserId } });
  }
}

// ---------------------------------------------------------------------------
// SIMULAÇÃO INDIVIDUAL
// ---------------------------------------------------------------------------
async function simularUma(v: Variacao, idx: number, token: string): Promise<SimIds> {
  const ids: SimIds = { label: v.label, atendimentoId: 0, clienteUserId: 0, orcamentoId: 0, obraId: 0 };
  const p = (n: string) => console.log(`    ${n}`);

  p(`Atendimento`);
  const at = await api<{ id: number; status: string; user: { id: number; nome: string } }>(
    'POST',
    '/atendimentos',
    {
      canal: 'WHATSAPP',
      urgencia: 'NORMAL',
      visitaSolicitada: false,
      descricao: v.cliente.descricao,
      userName: v.cliente.nome,
      userTelefone: v.cliente.telefone,
      userEmail: v.cliente.email,
    },
    token,
  );
  ids.atendimentoId = at.id;
  ids.clienteUserId = at.user.id;

  for (const status of ['EM_ANDAMENTO', 'ORCAMENTAMENTO']) {
    await api('PATCH', `/atendimentos/${at.id}/status`, { status }, token);
  }

  p(`Orçamento (${v.orcamento.atividades.length} ativ, ${v.orcamento.despesas.length} despesas)`);
  const orc = await api<{ id: number; codigo: string; status: string; valorTotal: number }>(
    'POST',
    '/orcamentos',
    {
      atendimentoId: at.id,
      urgencia: v.orcamento.urgencia,
      observacoes: v.orcamento.observacoes,
      areaM2: v.orcamento.areaM2,
      valorM2: v.orcamento.valorM2,
      ficha: v.orcamento.ficha,
      atividades: v.orcamento.atividades,
      despesas: v.orcamento.despesas,
    },
    token,
  );
  ids.orcamentoId = orc.id;

  await api('POST', `/orcamentos/${orc.id}/enviar`, undefined, token);
  const aprov = await api<{ obra: { id: number; codigo: string } }>(
    'POST',
    `/orcamentos/${orc.id}/aprovar`,
    undefined,
    token,
  );
  ids.obraId = aprov.obra.id;

  p(`Planejamento`);
  const plan0 = await api<{
    obra: { etapas: Array<{ nome: string; atividades: Array<{ id: string; descricao: string }> }> };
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

  const dataBase = new Date();
  const dataPrevisao = (dias: number) => {
    const dt = new Date(dataBase);
    dt.setDate(dt.getDate() + v.planejamento.dataInicioOffset + dias);
    return dt.toISOString();
  };

  const payload = {
    dataInicioPrevista: dataPrevisao(0),
    dispararAgora: false,
    atividades: todasAtiv.map((ativ, i) => ({
      atividadeId: ativ.id,
      colaboradoresIds: Array.from(
        { length: v.planejamento.colaboradoresPorAtividade },
        (_, k) => colabs[(i + k) % colabs.length].id,
      ),
      dataPrevisao: dataPrevisao(i),
      veiculoId: veiculo?.id,
      materiais: [{ materialId: 88, quantidade: 2 }, { materialId: 12, quantidade: 2 }],
      epis: epiIds.map((epiId) => ({ epiId, quantidade: 1 })),
      equipamentos: equipIds.map((equipamentoId) => ({ equipamentoId })),
    })),
  };

  await api('POST', `/obras/${aprov.obra.id}/planejamento`, payload, token);

  p(`✓ ${orc.codigo} → ${aprov.obra.codigo} (valor R$ ${Number(orc.valorTotal).toFixed(2)})`);
  return ids;
}

async function conferirTudo(todas: SimIds[], token: string) {
  console.log('\n=== CONFERÊNCIA FINAL ===');
  let totalObras = 0;
  let totalExec = 0;
  let totalSep = 0;
  let totalItens = 0;

  for (const ids of todas) {
    const orc = await prisma.orcamento.findUniqueOrThrow({
      where: { id: ids.orcamentoId },
      include: { atividades: true, despesas: true, ficha: true },
    });
    const obra = await prisma.obra.findUniqueOrThrow({
      where: { id: ids.obraId },
      include: { etapas: { include: { atividades: true } } },
    });
    const execDb = await prisma.execucaoAtividade.count({
      where: { atividade: { obraEtapa: { obraId: ids.obraId } } },
    });
    const sepDb = await prisma.separacao.count({
      where: { executucaoAtividade: { atividade: { obraEtapa: { obraId: ids.obraId } } } },
    });
    const sepItensDb = await prisma.separacaoItem.count({
      where: { separacao: { executucaoAtividade: { atividade: { obraEtapa: { obraId: ids.obraId } } } } },
    });

    const somaLinhas = orc.atividades.reduce((s, a) => s + Number(a.linhaValorTotal), 0);
    const somaDesp = orc.despesas.reduce((s, d) => s + Number(d.quantidade) * Number(d.valorUnitario), 0);
    const base = Number(orc.areaM2 ?? 0) * Number(orc.valorM2 ?? 0);
    const esperado = Math.round((base + somaLinhas + somaDesp) * 100) / 100;
    const ok = Math.abs(Number(orc.valorTotal) - esperado) < 0.011 && orc.status === 'APROVADO';

    console.log(`\n${ids.label}`);
    console.log(`  Orçamento ${orc.codigo} (${orc.status}) — R$ ${Number(orc.valorTotal).toFixed(2)} ${ok ? '✓' : '✗'}`);
    console.log(`    base ${Number(orc.areaM2)}m²×R$${Number(orc.valorM2)} = R$ ${base.toFixed(2)}`);
    console.log(`    linhas: ${orc.atividades.length} = R$ ${somaLinhas.toFixed(2)}`);
    console.log(`    despesas: ${orc.despesas.length} = R$ ${somaDesp.toFixed(2)}`);
    for (const d of orc.despesas) {
      console.log(`      · ${d.categoria.padEnd(16)} ${String(Number(d.quantidade)).padStart(3)} × ${String(Number(d.valorUnitario).toFixed(2)).padStart(7)} = R$ ${Number(d.valorTotal).toFixed(2)}  ${d.descricao ? '— ' + d.descricao : '— (sem desc)'}`);
    }
    console.log(`  Obra ${obra.codigo} (${obra.status}) — ${obra.etapas.length} etap / ${obra.etapas.reduce((s, e) => s + e.atividades.length, 0)} ativ`);
    console.log(`  Execuções: ${execDb} | Separações: ${sepDb} | Itens: ${sepItensDb}`);

    totalObras++;
    totalExec += execDb;
    totalSep += sepDb;
    totalItens += sepItensDb;
  }

  console.log(`\n=== RESUMO GERAL ===`);
  console.log(`Obras criadas:     ${totalObras}`);
  console.log(`Execuções total:   ${totalExec}`);
  console.log(`Separações total:  ${totalSep}`);
  console.log(`Itens separação:   ${totalItens}`);
}

// ---------------------------------------------------------------------------
// MAIN
// ---------------------------------------------------------------------------
async function main() {
  if (process.argv.includes('--rollback')) {
    await rollbackTudo();
    return;
  }

  const token = await login();
  console.log('Token obtido (admin@imper.local)\n');

  const todas: SimIds[] = [];
  for (let i = 0; i < VARIACOES.length; i++) {
    console.log(`\n=== ${VARIACOES[i].label} (${i + 1}/${VARIACOES.length}) ===`);
    const ids = await simularUma(VARIACOES[i], i, token);
    todas.push(ids);
  }

  await conferirTudo(todas, token);
  writeFileSync(IDS_FILE, JSON.stringify(todas, null, 2));
  console.log(`\nIDs salvos em ${IDS_FILE} (use --rollback para desfazer tudo).`);
}

main()
  .catch((e) => {
    console.error('\n❌ Falha:', e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());