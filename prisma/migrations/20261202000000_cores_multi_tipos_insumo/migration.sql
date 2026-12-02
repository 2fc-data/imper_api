-- Atribuicao multipla de tipos de insumo para cores.
-- Uma cor passa a poder ser atribuida a Materiais e/ou Equipamentos e/ou EPIs
-- e/ou Despesas extras: a coluna escalar `cores.tipoInsumo` vira a tabela de
-- juncao `cores_tipos_insumo`.
-- Tudo em uma unica transacao atomica.

-- ---------------------------------------------------------------------------
-- 1. Tabela de juncao
-- ---------------------------------------------------------------------------
CREATE TABLE `cores_tipos_insumo` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `corId` INTEGER NOT NULL,
    `tipoInsumo` ENUM('EQUIPAMENTO', 'EPI', 'MATERIAL', 'DESPESAS_EXTRAS', 'VEICULO', 'SERVICO') NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `cores_tipos_insumo_tipoInsumo_idx`(`tipoInsumo`),
    UNIQUE INDEX `cores_tipos_insumo_corId_tipoInsumo_key`(`corId`, `tipoInsumo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `cores_tipos_insumo` ADD CONSTRAINT `cores_tipos_insumo_corId_fkey` FOREIGN KEY (`corId`) REFERENCES `cores`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- 2. Migrar a atribuicao existente (uma linha por cor)
-- ---------------------------------------------------------------------------
INSERT INTO `cores_tipos_insumo` (`corId`, `tipoInsumo`)
SELECT `id`, `tipoInsumo` FROM `cores`;

-- ---------------------------------------------------------------------------
-- 3. Fechar schema: remover a coluna escalar
-- ---------------------------------------------------------------------------
ALTER TABLE `cores` DROP COLUMN `tipoInsumo`;
