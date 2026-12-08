-- CreateTable
CREATE TABLE `orcamento_imagens` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `orcamentoId` INTEGER NOT NULL,
    `url` VARCHAR(500) NOT NULL,
    `ordem` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `orcamento_imagens_orcamentoId_idx`(`orcamentoId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `obra_imagens` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `obraId` INTEGER NOT NULL,
    `url` VARCHAR(500) NOT NULL,
    `ordem` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `obra_imagens_obraId_idx`(`obraId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `orcamento_imagens` ADD CONSTRAINT `orcamento_imagens_orcamentoId_fkey` FOREIGN KEY (`orcamentoId`) REFERENCES `orcamentos`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `obra_imagens` ADD CONSTRAINT `obra_imagens_obraId_fkey` FOREIGN KEY (`obraId`) REFERENCES `obras`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
