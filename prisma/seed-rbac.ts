/**
 * Seed RBAC completo — papéis, permissões e atribuição aos usuários dev.
 * Idempotente: pode ser rodado múltiplas vezes sem duplicar registros.
 *
 * Reconciliação: para os papéis definidos em PAPEL_PERMISSOES, os vínculos
 * papel↔permissão são sincronizados (adiciona os do seed e remove sobras);
 * papéis criados pela UI `/rbac` não são tocados. Para os usuários dev, o
 * papel do seed é adicionado sem remover outros papéis já atribuídos.
 *
 * Uso: npx tsx prisma/seed-rbac.ts
 */
import { PrismaClient } from '@prisma/client';

const p = new PrismaClient();

// ── Permissões do sistema ───────────────────────────────────────────────────
const PERMISSOES = [
  // Atendimento
  {
    chave: 'criar_atendimento',
    descricao: 'Criar atendimento',
    categoria: 'atendimento',
  },
  {
    chave: 'editar_atendimento',
    descricao: 'Editar atendimento',
    categoria: 'atendimento',
  },
  // Orçamentos / financeiro
  {
    chave: 'ver_financeiro',
    descricao: 'Ver dados financeiros',
    categoria: 'financeiro',
  },
  {
    chave: 'aprovar_orcamento',
    descricao: 'Aprovar/recusar orçamento',
    categoria: 'financeiro',
  },
  // Serviços
  {
    chave: 'criar_servico',
    descricao: 'Criar serviço',
    categoria: 'configuracoes',
  },
  {
    chave: 'editar_servico',
    descricao: 'Editar serviço',
    categoria: 'configuracoes',
  },
  // Execução de atividades (substitui a antiga camada de Ordens de Serviço)
  {
    chave: 'criar_execucao',
    descricao: 'Criar execução de atividades',
    categoria: 'execucao',
  },
  {
    chave: 'editar_execucao',
    descricao: 'Editar execução de atividades',
    categoria: 'execucao',
  },
  {
    chave: 'iniciar_execucao',
    descricao: 'Iniciar execução',
    categoria: 'execucao',
  },
  {
    chave: 'concluir_execucao',
    descricao: 'Concluir execução',
    categoria: 'execucao',
  },
  {
    chave: 'gerenciar_execucao',
    descricao: 'Gerenciar execuções (visão completa)',
    categoria: 'execucao',
  },
  // Obras
  { chave: 'ver_obras', descricao: 'Ver obras e painel', categoria: 'obras' },
  {
    chave: 'editar_obra',
    descricao: 'Editar mestre da obra',
    categoria: 'obras',
  },
  {
    chave: 'criar_aditivo',
    descricao: 'Criar aditivo de obra',
    categoria: 'obras',
  },
  {
    chave: 'aprovar_aditivo',
    descricao: 'Aprovar/recusar aditivo',
    categoria: 'obras',
  },
  // Estoque / insumos
  {
    chave: 'gerenciar_estoque',
    descricao: 'Gerenciar estoque e materiais',
    categoria: 'estoque',
  },
  {
    chave: 'entrada_estoque',
    descricao: 'Registrar entradas de estoque',
    categoria: 'estoque',
  },
  {
    chave: 'criar_material',
    descricao: 'Criar material',
    categoria: 'estoque',
  },
  {
    chave: 'separar_item',
    descricao: 'Separar itens para execução',
    categoria: 'estoque',
  },
  {
    chave: 'gerenciar_equipamentos',
    descricao: 'Gerenciar equipamentos',
    categoria: 'estoque',
  },
  {
    chave: 'gerenciar_epis',
    descricao: 'Gerenciar EPIs',
    categoria: 'estoque',
  },
  {
    chave: 'criar_lista_compras',
    descricao: 'Criar/editar/enviar lista de compras',
    categoria: 'estoque',
  },
  {
    chave: 'aprovar_lista_compras',
    descricao: 'Aprovar, recusar e registrar compras de lista',
    categoria: 'estoque',
  },
  // Usuários / RBAC
  { chave: 'criar_usuario', descricao: 'Criar usuário', categoria: 'usuarios' },
  {
    chave: 'editar_usuario',
    descricao: 'Editar usuário',
    categoria: 'usuarios',
  },
  {
    chave: 'excluir_usuario',
    descricao: 'Excluir usuário',
    categoria: 'usuarios',
  },
  {
    chave: 'ativar_usuario',
    descricao: 'Ativar usuário (definir ativo = true)',
    categoria: 'usuarios',
  },
  {
    chave: 'definir_perfil',
    descricao: 'Definir perfil/papel do usuário',
    categoria: 'usuarios',
  },
  {
    chave: 'resetar_senha_usuario',
    descricao: 'Resetar senha de usuário',
    categoria: 'usuarios',
  },
  {
    chave: 'gerenciar_papeis',
    descricao: 'Gerenciar papéis e permissões',
    categoria: 'usuarios',
  },
  // Catálogo
  {
    chave: 'gerenciar_catalogo',
    descricao: 'Gerenciar catálogos e vocabulários',
    categoria: 'configuracoes',
  },
  // Frota
  {
    chave: 'visualizar_frota',
    descricao: 'Visualizar veículos e relatórios da frota',
    categoria: 'frota',
  },
  {
    chave: 'registrar_km_frota',
    descricao: 'Registrar quilometragem diária',
    categoria: 'frota',
  },
  {
    chave: 'gerenciar_frota',
    descricao: 'Gerenciar veículos, abastecimentos e manutenções',
    categoria: 'frota',
  },
  {
    chave: 'aprovar_manutencao_frota',
    descricao: 'Aprovar/recusar manutenção de frota',
    categoria: 'frota',
  },
  {
    chave: 'aprovar_manutencao_equipamento',
    descricao: 'Aprovar/recusar manutenção de equipamentos',
    categoria: 'estoque',
  },
];

// ── Mapeamento papel → permissões concedidas ────────────────────────────────
// SUPERVISOR e SUPERVISOR OBRAS são papéis-espelho (mesmo conjunto de
// permissões), mantidos por compatibilidade com usuários/dados existentes.
// A lista é definida uma única vez para garantir que não divirjam.
const PERMISSOES_SUPERVISOR = [
  // Obras & Execução
  'ver_obras',
  'editar_obra',
  'criar_aditivo',
  'criar_execucao',
  'editar_execucao',
  'iniciar_execucao',
  'concluir_execucao',
  'gerenciar_execucao',
  // Insumos & Materiais
  'separar_item',
  'gerenciar_equipamentos',
  'gerenciar_epis',
  // Atendimentos (vistorias técnicas em campo)
  'criar_atendimento',
  'editar_atendimento',
  // Frota
  'visualizar_frota',
  'registrar_km_frota',
  // Catálogo
  'gerenciar_catalogo',
];

const PAPEL_PERMISSOES: Record<string, string[]> = {
  ADMINISTRATIVO: PERMISSOES.map((p) => p.chave),

  'SUPERVISOR OBRAS': PERMISSOES_SUPERVISOR,
  SUPERVISOR: PERMISSOES_SUPERVISOR,

  FINANCEIRO: [
    'ver_financeiro',
    'aprovar_orcamento',
    'criar_lista_compras',
    'aprovar_lista_compras',
    'ver_obras',
    'criar_aditivo',
    'aprovar_aditivo',
    'visualizar_frota',
    'ativar_usuario',
    'aprovar_manutencao_frota',
    'aprovar_manutencao_equipamento',
  ],

  CONTABIL: [
    'ver_financeiro',
    'aprovar_lista_compras',
    'ver_obras',
    'visualizar_frota',
    'ativar_usuario',
    'aprovar_manutencao_frota',
    'aprovar_manutencao_equipamento',
  ],

  VENDAS: [
    'criar_atendimento',
    'editar_atendimento',
    'ver_financeiro',
    'ver_obras',
    'visualizar_frota',
  ],

  ATENDIMENTO: [
    'criar_atendimento',
    'editar_atendimento',
    'ver_financeiro',
    'criar_execucao',
    'editar_execucao',
    'ver_obras',
    'ativar_usuario',
  ],

  ALMOXARIFE: [
    'gerenciar_estoque',
    'entrada_estoque',
    'criar_material',
    'separar_item',
    'gerenciar_equipamentos',
    'gerenciar_epis',
    'gerenciar_catalogo',
    'ver_obras',
    'visualizar_frota',
    'registrar_km_frota',
    'gerenciar_frota',
    'criar_lista_compras',
    'aprovar_lista_compras',
  ],

  COLABORADOR: [
    'editar_execucao',
    'iniciar_execucao',
    'concluir_execucao',
    'gerenciar_execucao',
    'ver_obras',
    'visualizar_frota',
    'registrar_km_frota',
  ],

  CLIENTE: ['aprovar_aditivo'], // aprova aditivos pelo portal
};

// ── Usuários dev e seus papéis ──────────────────────────────────────────────
const DEV_USERS: Record<string, string> = {
  'admin@imper.local': 'ADMINISTRATIVO',
  'supervisor@imper.local': 'SUPERVISOR OBRAS',
  'tecnico@imper.local': 'COLABORADOR',
  'almoxarife@imper.local': 'ALMOXARIFE',
  'atendente@imper.local': 'ATENDIMENTO',
};

// Rótulo exibido na descrição do papel (mantém "Perfil X" em todos)
const ROTULO_PAPEL: Record<string, string> = {
  ADMINISTRATIVO: 'Administrativo',
  'SUPERVISOR OBRAS': 'Supervisor de Obras',
  SUPERVISOR: 'Supervisor de Obras',
  FINANCEIRO: 'Financeiro',
  CONTABIL: 'Contábil',
  VENDAS: 'Vendas',
  ATENDIMENTO: 'Atendimento',
  ALMOXARIFE: 'Almoxarife',
  COLABORADOR: 'Colaborador',
  CLIENTE: 'Cliente',
};

async function main() {
  await p.permissao.deleteMany({ where: { chave: 'aprovar_compra' } });

  console.log('=== Seed RBAC completo ===\n');

  // 1. Upsert permissões
  console.log('1/3 Upsertando permissões...');
  const permMap: Record<string, number> = {};
  for (const perm of PERMISSOES) {
    const reg = await p.permissao.upsert({
      where: { chave: perm.chave },
      update: { descricao: perm.descricao, categoria: perm.categoria },
      create: perm,
    });
    permMap[perm.chave] = reg.id;
    process.stdout.write('.');
  }
  console.log(`\n  ✅ ${PERMISSOES.length} permissões`);

  // 2. Upsert papéis e vincular permissões
  console.log('2/3 Upsertando papéis e permissões...');
  const papelMap: Record<string, number> = {};
  for (const [nomePapel, permChaves] of Object.entries(PAPEL_PERMISSOES)) {
    const papel = await p.papelRbac.upsert({
      where: { nome: nomePapel },
      update: { descricao: `Perfil ${ROTULO_PAPEL[nomePapel] ?? nomePapel}` },
      create: {
        nome: nomePapel,
        descricao: `Perfil ${ROTULO_PAPEL[nomePapel] ?? nomePapel}`,
      },
    });
    papelMap[nomePapel] = papel.id;

    // Reconcilia permissões do papel: adiciona as do seed e remove sobras
    const desejadas = new Set<number>();
    for (const chave of permChaves) {
      const permissaoId = permMap[chave];
      if (!permissaoId) {
        throw new Error(
          `Permissão desconhecida no seed: ${chave} (papel ${nomePapel})`,
        );
      }
      desejadas.add(permissaoId);
      await p.papelPermissao.upsert({
        where: { papelId_permissaoId: { papelId: papel.id, permissaoId } },
        create: { papelId: papel.id, permissaoId },
        update: {},
      });
    }
    const removidas = await p.papelPermissao.deleteMany({
      where: {
        papelId: papel.id,
        ...(desejadas.size > 0
          ? { permissaoId: { notIn: [...desejadas] } }
          : {}),
      },
    });
    console.log(
      `  ${nomePapel}: ${permChaves.length} permissões` +
        (removidas.count > 0 ? ` (${removidas.count} removidas)` : ''),
    );
  }

  // 3. Atribuir papéis aos usuários dev
  console.log('3/3 Atribuindo papéis aos usuários dev...');
  let atribuidos = 0;
  for (const [email, nomePapel] of Object.entries(DEV_USERS)) {
    const user = await p.user.findUnique({ where: { email } });
    if (!user) {
      console.log(`  ⚠️  Usuário ${email} não encontrado, pulando.`);
      continue;
    }
    const papelId = papelMap[nomePapel];
    if (!papelId) {
      console.log(`  ⚠️  Papel ${nomePapel} não encontrado, pulando ${email}.`);
      continue;
    }
    // Adiciona o papel do seed preservando outros papéis já atribuídos
    await p.usuarioPapel.upsert({
      where: { userId_papelId: { userId: user.id, papelId } },
      create: { userId: user.id, papelId },
      update: {},
    });
    console.log(`  ✅ ${email} → ${nomePapel}`);
    atribuidos++;
  }

  console.log(
    `\n=== Concluído: ${PERMISSOES.length} permissões, ${Object.keys(PAPEL_PERMISSOES).length} papéis, ${atribuidos} usuários configurados ===`,
  );
}

main()
  .catch((e) => {
    console.error('Erro:', e);
    process.exit(1);
  })
  .finally(() => p.$disconnect());
