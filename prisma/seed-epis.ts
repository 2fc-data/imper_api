import { PrismaClient } from '@prisma/client';

const p = new PrismaClient();

// ── Dados de entrada ──────────────────────────────────────────────
type Row = {
  nome: string;
  unidade: string;
  revendedor: string | null;
  numeroPatrimonio: string | null;
  numeroCa: string | null;
};

const ROWS: Row[] = [
  {
    nome: 'ACRÍLICO PARA PROTETOR FACIAL',
    unidade: 'UN',
    revendedor: 'FERUNI',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'BONÉ ARABE',
    unidade: 'UN',
    revendedor: 'FERUNI',
    numeroPatrimonio: null,
    numeroCa: '39856',
  },
  {
    nome: 'BOTA DE PVC',
    unidade: 'UN',
    revendedor: 'FERUNI',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'BOTINA DE SEGURANÇA C/ BIQUEIRA',
    unidade: 'UN',
    revendedor: 'FERUNI',
    numeroPatrimonio: null,
    numeroCa: '28511',
  },
  {
    nome: 'CALÇA EM PVC FORRADA',
    unidade: 'UN',
    revendedor: 'FERUNI',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'CALÇA JEANS',
    unidade: 'UN',
    revendedor: 'ATACADÃO DO JEANS',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'CAMISA',
    unidade: 'UN',
    revendedor: 'CAMISARIA ITALIANA',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'CAMISETA (DRYFIT – MANGA CURTA)',
    unidade: 'UN',
    revendedor: 'HODA D',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'CAMISETA (DRYFIT – MANGA LONGA)',
    unidade: 'UN',
    revendedor: 'HODA D',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'CAMISETA MALHA (MANGA CURTA)',
    unidade: 'UN',
    revendedor: 'HODA D',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'CAMISETA MALHA (MANGA LONGA)',
    unidade: 'UN',
    revendedor: 'HODA D',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'CAPA DE CHUVA PVC FORRADA',
    unidade: 'UN',
    revendedor: 'FERUNI',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'CAPACETE (PLASTICOR – MOD. ELT)',
    unidade: 'UN',
    revendedor: 'FERUNI',
    numeroPatrimonio: null,
    numeroCa: '25883',
  },
  {
    nome: 'CAPACETE (PLASTICOR – MOD. PLT)',
    unidade: 'UN',
    revendedor: 'FERUNI',
    numeroPatrimonio: null,
    numeroCa: '31469',
  },
  {
    nome: 'CARNEIRA',
    unidade: 'UN',
    revendedor: 'FERUNI',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'COLETE REFLETIVO',
    unidade: 'UN',
    revendedor: 'FERUNI',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'FILTRO PARA RESPIRADOR MIG',
    unidade: 'UN',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'JALECO',
    unidade: 'UN',
    revendedor: 'FERUNI',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'JOELHEIRA DE PROTEÇÃO',
    unidade: 'PAR',
    revendedor: 'FERUNI',
    numeroPatrimonio: '60538',
    numeroCa: null,
  },
  {
    nome: 'LUVA NITRÍLICA',
    unidade: 'PAR',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: '32069',
  },
  {
    nome: 'LUVA PRETA (MULTITÁTIL – VOLK)',
    unidade: 'PAR',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: '30916',
  },
  {
    nome: 'LUVA PRETA (PU – MULTITÁTIL – IMBAT)',
    unidade: 'PAR',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: '41761',
  },
  {
    nome: 'LUVA PRETA (PU – MULTITÁTIL – KALIPSO)',
    unidade: 'PAR',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: '15272',
  },
  {
    nome: 'LUVA VAQUETA',
    unidade: 'PAR',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: '17074',
  },
  {
    nome: 'LUVA VAQUETA LONGA',
    unidade: 'PAR',
    revendedor: 'FERUNI',
    numeroPatrimonio: null,
    numeroCa: '36845',
  },
  {
    nome: 'MÁSCARA PFFII',
    unidade: 'UN',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: '38503',
  },
  {
    nome: 'MÁSCARA PFFIII',
    unidade: 'UN',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'ÓCULOS DE PROTEÇÃO ESCURO (MEDIX)',
    unidade: 'UN',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: '48553',
  },
  {
    nome: 'ÓCULOS DE PROTEÇÃO ESCURO (VVISION 100 - VOLK)',
    unidade: 'UN',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: '42716, 50610',
  },
  {
    nome: 'ÓCULOS DE PROTEÇÃO TRANSPARENTE (MEDIX)',
    unidade: 'UN',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: '48553',
  },
  {
    nome: 'ÓCULOS DE PROTEÇÃO TRANSPARENTE (VVISION 100 - VOLK)',
    unidade: 'UN',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: '42716, 51536',
  },
  {
    nome: 'PROTETOR AUDITIVO',
    unidade: 'UN',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: '14470',
  },
  {
    nome: 'PROTETOR AURICULAR TIPO CONCHA (ABAFADOR – KALIPSO – K40)',
    unidade: 'UN',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: '16050',
  },
  {
    nome: 'PROTETOR FACIAL INCOLOR',
    unidade: 'UN',
    revendedor: 'FERUNI',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'PROTETOR LOMBAR',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'PROTETOR SOLAR',
    unidade: 'UN',
    revendedor: 'FERUNI',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'RESPIRADOR PURIFICADOR (MIG 11 VO – DESTRA)',
    unidade: 'UN',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: '37393',
  },
  {
    nome: 'RESPIRADOR PURIFICADOR (MIG 12 VO – DESTRA)',
    unidade: 'UN',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: '27999',
  },
  {
    nome: 'RESPIRADOR/PURIFICADOR (MIG – MASTT - ALLTEC)',
    unidade: 'UN',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: '33596',
  },
  {
    nome: 'TRAVA-QUEDAS',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: '175',
    numeroCa: null,
  },
  {
    nome: 'TRAVA-QUEDAS',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: '410',
    numeroCa: null,
  },
  {
    nome: 'TRAVA-QUEDAS (PARA CABO DE AÇO)',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: '25',
    numeroCa: null,
  },
  {
    nome: 'TRAVA-QUEDAS (PARA CABO DE AÇO)',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: '26',
    numeroCa: null,
  },
  {
    nome: 'TRAVA-QUEDAS (PARA CABO DE AÇO)',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: '260',
    numeroCa: null,
  },
  {
    nome: 'TRAVA-QUEDAS (PARA CABO DE AÇO)',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: '261',
    numeroCa: null,
  },
  {
    nome: 'TRAVA-QUEDAS (PARA CORDA - BRANCO)',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: '6',
    numeroCa: null,
  },
  {
    nome: 'TRAVA-QUEDAS (PARA CORDA - RETRÁTIL)',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: '259',
    numeroCa: null,
  },
  {
    nome: 'TRAVA-QUEDAS (PARA CORDA - RETRÁTIL)',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: '387',
    numeroCa: null,
  },
  {
    nome: 'TRAVA-QUEDAS (PARA CORDA - RETRÁTIL)',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: '490',
    numeroCa: null,
  },
  {
    nome: 'TRAVA-QUEDAS (PARA CORDA)',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: '177',
    numeroCa: null,
  },
  {
    nome: 'TRAVA-QUEDAS (PARA CORDA)',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: '262',
    numeroCa: null,
  },
  {
    nome: 'TRAVA-QUEDAS (PARA CORDA)',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: '264',
    numeroCa: null,
  },
  {
    nome: 'TRAVA-QUEDAS (PARA CORDA)',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: '265',
    numeroCa: null,
  },
  {
    nome: 'TRAVA-QUEDAS (PARA CORDA)',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: '268',
    numeroCa: null,
  },
  {
    nome: 'TRAVA-QUEDAS (PARA CORDA)',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: '491',
    numeroCa: null,
  },
  {
    nome: 'MÁSCARA PFFI',
    unidade: 'UN',
    revendedor: 'MERCANTIL',
    numeroPatrimonio: null,
    numeroCa: null,
  },
  {
    nome: 'CINTO DE SEGURANÇA (COMPLETO)',
    unidade: 'UN',
    revendedor: null,
    numeroPatrimonio: null,
    numeroCa: null,
  },
];

// ── Lookups auxiliares ────────────────────────────────────────────
const UNIDADES = [...new Set(ROWS.map((r) => r.unidade))];
const REVENDORES = [
  ...new Set(
    ROWS.filter((r) => r.revendedor !== null).map((r) => r.revendedor!),
  ),
];

// ── Main ──────────────────────────────────────────────────────────
async function main() {
  const rollback = process.argv.includes('--rollback');

  if (rollback) {
    console.log('Rollback: removendo dados do seed-epis...');
    const epi = await p.epi.deleteMany({
      where: { codigo: { startsWith: 'EPI-' } },
    });
    const um = await p.unidadeMedida.deleteMany({
      where: { nome: { in: UNIDADES }, tipoInsumo: 'EPI' },
    });
    console.log(`Removidos: epis=${epi.count} unidade_medida=${um.count}`);
    return;
  }

  // 1. Unidades de medida
  console.log('--- Unidades de medida ---');
  const umMap: Record<string, number> = {};
  for (const nome of UNIDADES) {
    const rec = await p.unidadeMedida.upsert({
      where: { nome_tipoInsumo: { nome, tipoInsumo: 'EPI' } },
      create: { nome, tipoInsumo: 'EPI' },
      update: {},
    });
    umMap[nome] = rec.id;
    console.log(`  ${rec.nome} (id=${rec.id})`);
  }

  // 2. Revendedores (apenas os que já existem ou são reais)
  console.log('--- Revendedores ---');
  const revMap: Record<string, number> = {};
  for (const nome of REVENDORES) {
    const existing = await p.revendedor.findFirst({
      where: { nome, tipoInsumo: 'EPI' },
    });
    if (existing) {
      revMap[nome] = existing.id;
      console.log(`  ${existing.nome} (id=${existing.id}) [existente]`);
    } else {
      const rec = await p.revendedor.create({
        data: { nome, tipoInsumo: 'EPI' },
      });
      revMap[nome] = rec.id;
      console.log(`  ${rec.nome} (id=${rec.id}) [criado]`);
    }
  }

  // 3. Limpar EPIs antigos
  console.log('--- Limpando EPIs antigos ---');
  const deleted = await p.epi.deleteMany({
    where: { codigo: { startsWith: 'EPI-' } },
  });
  console.log(`  Deletados: ${deleted.count}`);

  // 4. Inserir novos EPIs
  console.log('--- Inserindo EPIs ---');
  let criados = 0;
  for (let i = 0; i < ROWS.length; i++) {
    const r = ROWS[i];
    const codigo = `EPI-${String(i + 1).padStart(3, '0')}`;
    await p.epi.create({
      data: {
        codigo,
        nome: r.nome,
        numeroCa: r.numeroCa,
        numeroPatrimonio: r.numeroPatrimonio,
        unidadeMedidaId: umMap[r.unidade],
        revendedorId: r.revendedor ? (revMap[r.revendedor] ?? null) : null,
      },
    });
    criados++;
    const pat = r.numeroPatrimonio ? ` [PAT: ${r.numeroPatrimonio}]` : '';
    const ca = r.numeroCa ? ` [CA: ${r.numeroCa}]` : '';
    console.log(`  ${codigo} - ${r.nome}${pat}${ca}`);
  }

  console.log(`\n✅ Seed concluído: ${criados} EPIs criados.`);
}

main()
  .catch((e) => {
    console.error('Erro:', e);
    process.exit(1);
  })
  .finally(() => p.$disconnect());
