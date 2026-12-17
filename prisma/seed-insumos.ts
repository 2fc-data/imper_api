import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const p = new PrismaClient();

// ── Helper: parse Brazilian decimal (41,21 → 41.21) ─────────────────
function parseDecimal(value: string): number | null {
  if (!value || value.trim() === '') return null;
  const normalized = value.replace(/\./g, '').replace(',', '.');
  const num = parseFloat(normalized);
  return isNaN(num) ? null : num;
}

// ── Helper: Titlecase ────────────────────────────────────────────────
function toTitleCase(str: string): string {
  return str
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .replace(/\s+/g, ' ')
    .trim();
}

// ── Helper: normaliza unidade para MAIÚSCULAS (ex.: M² → M2) ────────
const UNIT_MAP: Record<string, string> = { 'M²': 'M2' };
function normUnit(raw: string): string {
  const trimmed = raw.trim();
  return (UNIT_MAP[trimmed] ?? trimmed).toUpperCase();
}

async function main() {
  console.log('--- Sincronizando Insumos (Fabricantes, Categorias, Unidades, Materiais) ---');

  // ── Read data file ────────────────────────────────────────────────
  const dataPath = join(__dirname, 'insumos-data.txt');
  const rawData = readFileSync(dataPath, 'utf-8');
  const lines = rawData.split('\n').filter((line) => line.trim() !== '');

  // ── Skip header rows (lines starting with "Fabricante\tCategoria") ─
  const dataLines = lines.filter((line) => !line.startsWith('Fabricante\tCategoria'));

  // ── Collect unique entities ──────────────────────────────────────
  const fabricantesSet = new Set<string>();
  const categoriasSet = new Set<string>();
  const unidadesSet = new Set<string>();
  const materiais: Array<{
    nome: string;
    fabricante: string;
    categoria: string | null;
    unidade: string;
    preco: string;
  }> = [];

  // ── Parse robusto ──────────────────────────────────────────────────
  // Padrões encontrados no arquivo:
  //  • 5+ colunas normais, mas com abas extras vazias no meio (material
  //    partido) → material = junção das colunas do meio;
  //  • 4 colunas com a unidade embutida no fim do material
  //    ("HYDRO 100 18 KG                 Sc") → separada por 2+ espaços;
  //  • linha sem fabricante → repete o fabricante da linha anterior.
  let lastFabricante = '';
  let ignoradas = 0;

  for (const line of dataLines) {
    const parts = line.split('\t').map((s) => s.trim());
    if (parts.length < 4) {
      console.warn(`Linha inválida (<4 colunas): "${line}"`);
      ignoradas++;
      continue;
    }

    let fabricante = parts[0];
    const categoria = parts[1];
    const preco = parts[parts.length - 1];
    let material: string;
    let unidade: string;

    if (parts.length >= 5) {
      unidade = parts[parts.length - 2];
      material = parts.slice(2, parts.length - 2).filter(Boolean).join(' ');
    } else {
      // 4 colunas: unidade embutida no fim do material (2+ espaços)
      const m = parts[2].match(/^(.+?)\s{2,}([A-Za-z]{1,4})$/);
      if (!m) {
        console.warn(`Não foi possível separar material/unidade: "${line}"`);
        ignoradas++;
        continue;
      }
      material = m[1];
      unidade = m[2];
    }

    if (!fabricante) fabricante = lastFabricante;
    if (!fabricante) {
      console.warn(`Linha sem fabricante: "${line}"`);
      ignoradas++;
      continue;
    }
    lastFabricante = fabricante;

    if (!material || !unidade || !preco) {
      console.warn(`Linha com campos obrigatórios vazios: "${line}"`);
      ignoradas++;
      continue;
    }

    fabricantesSet.add(fabricante);
    if (categoria) categoriasSet.add(categoria);
    const unidadeNorm = normUnit(unidade);
    unidadesSet.add(unidadeNorm);

    materiais.push({
      nome: material,
      fabricante,
      categoria: categoria || null,
      unidade: unidadeNorm,
      preco,
    });
  }

  if (ignoradas) console.warn(`⚠️  ${ignoradas} linha(s) ignoradas`);

  console.log(
    `Encontrados: ${fabricantesSet.size} fabricantes, ${categoriasSet.size} categorias, ${unidadesSet.size} unidades, ${materiais.length} materiais`,
  );

  // ── Upsert Fabricantes (Fabricante) ───────────────────────────────────
  const fabricanteMap = new Map<string, number>();
  let fabricantesCriadas = 0;
  for (const nome of fabricantesSet) {
    const existing = await p.fabricante.findFirst({
      where: { nome, tipoInsumo: 'MATERIAL' },
    });
    if (existing) {
      fabricanteMap.set(nome, existing.id);
    } else {
      const created = await p.fabricante.create({
        data: { nome, tipoInsumo: 'MATERIAL', ativo: true },
      });
      fabricanteMap.set(nome, created.id);
      fabricantesCriadas++;
    }
  }
  console.log(`Fabricantes: ${fabricantesCriadas} criadas, ${fabricantesSet.size - fabricantesCriadas} já existiam`);

  // ── Upsert Categorias ────────────────────────────────────────────
  const categoriaMap = new Map<string, number>();
  let categoriasCriadas = 0;
  for (const nome of categoriasSet) {
    const existing = await p.categoria.findFirst({
      where: { nome, tipoInsumo: 'MATERIAL' },
    });
    if (existing) {
      categoriaMap.set(nome, existing.id);
    } else {
      const created = await p.categoria.create({
        data: { nome, tipoInsumo: 'MATERIAL', ativo: true },
      });
      categoriaMap.set(nome, created.id);
      categoriasCriadas++;
    }
  }
  console.log(`Categorias: ${categoriasCriadas} criadas, ${categoriasSet.size - categoriasCriadas} já existiam`);

  // ── Upsert Unidades de Medida ────────────────────────────────────
  // Primeiro normaliza unidades existentes para MAIÚSCULAS (ex.: "Bd" → "BD")
  const existingUnits = await p.unidadeMedida.findMany({
    where: { tipoInsumo: 'MATERIAL' },
  });
  let unidadesRenomeadas = 0;
  for (const u of existingUnits) {
    const upper = normUnit(u.nome);
    if (upper === u.nome) continue;
    const collision = existingUnits.find(
      (x) => x.id !== u.id && normUnit(x.nome) === upper,
    );
    if (collision) {
      console.warn(
        `Unidade "${u.nome}" não renomeada para "${upper}": colisão com "${collision.nome}"`,
      );
      continue;
    }
    await p.unidadeMedida.update({
      where: { id: u.id },
      data: { nome: upper },
    });
    unidadesRenomeadas++;
  }
  if (unidadesRenomeadas)
    console.log(`Unidades normalizadas para maiúsculas: ${unidadesRenomeadas}`);

  const unidadeMap = new Map<string, number>();
  let unidadesCriadas = 0;
  for (const nome of unidadesSet) {
    const existing = await p.unidadeMedida.findFirst({
      where: { nome, tipoInsumo: 'MATERIAL' },
    });
    if (existing) {
      unidadeMap.set(nome, existing.id);
    } else {
      const created = await p.unidadeMedida.create({
        data: { nome, tipoInsumo: 'MATERIAL', ativo: true },
      });
      unidadeMap.set(nome, created.id);
      unidadesCriadas++;
    }
  }
  console.log(`Unidades: ${unidadesCriadas} criadas, ${unidadesSet.size - unidadesCriadas} já existiam`);

  // ── Upsert Materiais ─────────────────────────────────────────────
  let materiaisCriados = 0;
  let materiaisAtualizados = 0;
  for (const item of materiais) {
    const nome = toTitleCase(item.nome);
    const fabricanteId = fabricanteMap.get(item.fabricante);
    const categoriaId = item.categoria ? categoriaMap.get(item.categoria) : undefined;
    const unidadeId = unidadeMap.get(item.unidade);
    const custoUnitario = parseDecimal(item.preco);

    if (!fabricanteId || !unidadeId) {
      console.warn(`Material "${item.nome}": fabricante ou unidade não encontrada`);
      continue;
    }

    // Try to find existing material by nome + fabricanteId + unidadeId (to avoid duplicates)
    const existing = await p.material.findFirst({
      where: {
        nome,
        fabricanteId,
        unidadeId,
        ...(categoriaId ? { categoriaId } : {}),
      },
    });

    if (existing) {
      await p.material.update({
        where: { id: existing.id },
        data: {
          custoUnitario,
          ...(categoriaId ? { categoriaId } : {}),
        },
      });
      materiaisAtualizados++;
    } else {
      await p.material.create({
        data: {
          nome,
          tipo: 'MATERIAL',
          status: 'ATIVO',
          custoUnitario,
          fabricanteId,
          unidadeId,
          ...(categoriaId ? { categoriaId } : {}),
        },
      });
      materiaisCriados++;
    }
  }
  console.log(`Materiais: ${materiaisCriados} criados, ${materiaisAtualizados} atualizados`);

  console.log('\n✅ Insumos sincronizados com sucesso!');
}

main()
  .catch((e) => {
    console.error('Erro:', e);
    process.exit(1);
  })
  .finally(() => p.$disconnect());
