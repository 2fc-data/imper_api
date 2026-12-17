import { PrismaClient } from '@prisma/client';

const p = new PrismaClient();

const MONTADORAS_VEICULOS = [
  'Fiat',
  'Volkswagen',
  'Chevrolet',
  'Ford',
  'Toyota',
  'Renault',
  'Hyundai',
  'Honda',
  'Nissan',
  'Jeep',
  'Mitsubishi',
  'Peugeot',
  'Citroën',
  'Mercedes-Benz',
  'Iveco',
  'Scania',
  'Volvo',
  'BYD',
  'Caoa Chery',
  'RAM',
  'BMW',
  'Audi',
  'Kia',
];

async function main() {
  console.log('--- Sincronizando Fabricante de Veículos ---');

  // 1. Reativar Volkswagen se existir
  await p.fabricante.updateMany({
    where: { nome: { in: ['VOLKSWAGEN', 'Volkswagen'] }, tipoInsumo: 'VEICULO' },
    data: { ativo: true },
  });

  // 2. Upsert/create montadoras
  let adicionadas = 0;
  for (const nome of MONTADORAS_VEICULOS) {
    const existing = await p.fabricante.findFirst({
      where: {
        nome: { equals: nome },
        tipoInsumo: 'VEICULO',
      },
    });

    if (!existing) {
      // Checa case-insensitive
      const existingCase = await p.fabricante.findFirst({
        where: {
          tipoInsumo: 'VEICULO',
          nome: { equals: nome.toUpperCase() },
        },
      });
      if (existingCase) {
        await p.fabricante.update({
          where: { id: existingCase.id },
          data: { ativo: true },
        });
        console.log(`  = Fabricante existente reativada: ${existingCase.nome} (id=${existingCase.id})`);
        continue;
      }

      const rec = await p.fabricante.create({
        data: { nome, tipoInsumo: 'VEICULO', ativo: true },
      });
      adicionadas++;
      console.log(`  + Fabricante de veículo criada: ${rec.nome} (id=${rec.id})`);
    } else {
      if (!existing.ativo) {
        await p.fabricante.update({ where: { id: existing.id }, data: { ativo: true } });
        console.log(`  = Fabricante existente reativada: ${existing.nome} (id=${existing.id})`);
      } else {
        console.log(`  = Fabricante já existente e ativa: ${existing.nome} (id=${existing.id})`);
      }
    }
  }

  console.log(`\n✅ Concluído: ${adicionadas} novas fabricantes de veículos cadastradas.`);
}

main()
  .catch((e) => {
    console.error('Erro:', e);
    process.exit(1);
  })
  .finally(() => p.$disconnect());
