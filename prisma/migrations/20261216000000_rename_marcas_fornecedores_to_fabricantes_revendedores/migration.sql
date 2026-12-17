-- Renomeia "Marcas" -> "Fabricante" e "Fornecedores" -> "Revendedores" preservando dados.
-- 1) Tabelas
RENAME TABLE `marcas` TO `fabricantes`, `fornecedores` TO `revendedores`;

-- 2) abastecimentos_veiculo.fornecedorId -> revendedorId
ALTER TABLE `abastecimentos_veiculo` DROP FOREIGN KEY `abastecimentos_veiculo_fornecedorId_fkey`;
ALTER TABLE `abastecimentos_veiculo` RENAME COLUMN `fornecedorId` TO `revendedorId`;
ALTER TABLE `abastecimentos_veiculo` RENAME INDEX `abastecimentos_veiculo_fornecedorId_fkey` TO `abastecimentos_veiculo_revendedorId_fkey`;
ALTER TABLE `abastecimentos_veiculo` ADD CONSTRAINT `abastecimentos_veiculo_revendedorId_fkey` FOREIGN KEY (`revendedorId`) REFERENCES `revendedores`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- 3) epis: fornecedorId -> revendedorId, marcaId -> fabricanteId
ALTER TABLE `epis` DROP FOREIGN KEY `epis_fornecedorId_fkey`;
ALTER TABLE `epis` DROP FOREIGN KEY `epis_marcaId_fkey`;
ALTER TABLE `epis` RENAME COLUMN `fornecedorId` TO `revendedorId`;
ALTER TABLE `epis` RENAME COLUMN `marcaId` TO `fabricanteId`;
ALTER TABLE `epis` RENAME INDEX `epis_fornecedorId_fkey` TO `epis_revendedorId_fkey`;
ALTER TABLE `epis` RENAME INDEX `epis_marcaId_fkey` TO `epis_fabricanteId_fkey`;
ALTER TABLE `epis` ADD CONSTRAINT `epis_revendedorId_fkey` FOREIGN KEY (`revendedorId`) REFERENCES `revendedores`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `epis` ADD CONSTRAINT `epis_fabricanteId_fkey` FOREIGN KEY (`fabricanteId`) REFERENCES `fabricantes`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- 4) equipamentos: fornecedorId -> revendedorId, marcaId -> fabricanteId
ALTER TABLE `equipamentos` DROP FOREIGN KEY `equipamentos_fornecedorId_fkey`;
ALTER TABLE `equipamentos` DROP FOREIGN KEY `equipamentos_marcaId_fkey`;
ALTER TABLE `equipamentos` RENAME COLUMN `fornecedorId` TO `revendedorId`;
ALTER TABLE `equipamentos` RENAME COLUMN `marcaId` TO `fabricanteId`;
ALTER TABLE `equipamentos` RENAME INDEX `equipamentos_fornecedorId_fkey` TO `equipamentos_revendedorId_fkey`;
ALTER TABLE `equipamentos` RENAME INDEX `equipamentos_marcaId_fkey` TO `equipamentos_fabricanteId_fkey`;
ALTER TABLE `equipamentos` ADD CONSTRAINT `equipamentos_revendedorId_fkey` FOREIGN KEY (`revendedorId`) REFERENCES `revendedores`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `equipamentos` ADD CONSTRAINT `equipamentos_fabricanteId_fkey` FOREIGN KEY (`fabricanteId`) REFERENCES `fabricantes`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- 5) listas_compras_itens.fornecedorId -> revendedorId
ALTER TABLE `listas_compras_itens` DROP FOREIGN KEY `listas_compras_itens_fornecedorId_fkey`;
ALTER TABLE `listas_compras_itens` RENAME COLUMN `fornecedorId` TO `revendedorId`;
ALTER TABLE `listas_compras_itens` RENAME INDEX `listas_compras_itens_fornecedorId_idx` TO `listas_compras_itens_revendedorId_idx`;
ALTER TABLE `listas_compras_itens` ADD CONSTRAINT `listas_compras_itens_revendedorId_fkey` FOREIGN KEY (`revendedorId`) REFERENCES `revendedores`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- 6) materiais: fornecedorId -> revendedorId, marcaId -> fabricanteId
ALTER TABLE `materiais` DROP FOREIGN KEY `materiais_fornecedorId_fkey`;
ALTER TABLE `materiais` DROP FOREIGN KEY `materiais_marcaId_fkey`;
ALTER TABLE `materiais` RENAME COLUMN `fornecedorId` TO `revendedorId`;
ALTER TABLE `materiais` RENAME COLUMN `marcaId` TO `fabricanteId`;
ALTER TABLE `materiais` RENAME INDEX `materiais_fornecedorId_idx` TO `materiais_revendedorId_idx`;
ALTER TABLE `materiais` RENAME INDEX `materiais_marcaId_idx` TO `materiais_fabricanteId_idx`;
ALTER TABLE `materiais` ADD CONSTRAINT `materiais_revendedorId_fkey` FOREIGN KEY (`revendedorId`) REFERENCES `revendedores`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `materiais` ADD CONSTRAINT `materiais_fabricanteId_fkey` FOREIGN KEY (`fabricanteId`) REFERENCES `fabricantes`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- 7) veiculos: remove coluna legada marcaId (nenhum registro populado);
--    fabricanteId já existe e passa a referenciar `fabricantes` pelo RENAME TABLE acima.
ALTER TABLE `veiculos` DROP FOREIGN KEY `veiculos_marcaId_fkey`;
ALTER TABLE `veiculos` DROP COLUMN `marcaId`;
