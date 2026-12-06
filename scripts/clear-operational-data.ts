import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Starting deletion of operational data (Atendimentos, Visitas, Agendamentos, Orçamentos, Obras, Execução, etc)...');

  // Disable foreign key checks to allow clean deletion across circular/complex foreign keys
  await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0;');

  const tablesToClear = [
    // Execution chain (filhos → pais)
    'checklist_atividade',
    'separacao_itens',
    'separacoes',
    'retiradas_equipamentos',
    'entregas_epi',
    'execucoes_atividade',
    'avaliacoes_colaborador',

    // Stock, Access & Notifications vinculados à obra/execução
    'movimentos_estoque',
    'acessos_cliente',
    'notificacoes',

    // Aditivos & Items
    'aditivo_obra_itens',
    'aditivos_obra',

    // Obra (child → parent)
    'obras_atividades_materiais',
    'obras_atividades',
    'obras_etapas',
    'obras',

    // Orçamentos, Fichas, Activities & Despesas
    'orcamento_atividade_materiais',
    'orcamento_atividade_epis',
    'orcamento_atividades',
    'orcamento_despesas_adicionais',
    'orcamento_obra_fichas',
    'orcamentos',

    // Visitas & Itens
    'visita_itens',
    'visitas_tecnicas',

    // Agendamentos
    'agendamentos',

    // Atendimentos, Itens & Logs
    'atendimento_itens',
    'atendimento_logs',
    'atendimentos',
  ];

  for (const table of tablesToClear) {
    try {
      await prisma.$executeRawUnsafe(`TRUNCATE TABLE \`${table}\`;`);
      console.log(`Cleared table: ${table}`);
    } catch (err: any) {
      try {
        await prisma.$executeRawUnsafe(`DELETE FROM \`${table}\`;`);
        console.log(`Deleted rows from table: ${table}`);
      } catch (deleteErr: any) {
        console.error(`Error clearing ${table}:`, deleteErr.message);
      }
    }
  }

  // Re-enable foreign key checks
  await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1;');

  console.log('✅ Operational data successfully cleared!');
}

main()
  .catch((e) => {
    console.error('Error during cleanup script:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
