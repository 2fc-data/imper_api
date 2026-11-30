-- AlterTable: cronograma + revisão em obras_atividades
ALTER TABLE `obras_atividades`
    ADD COLUMN `dataPrevista` DATETIME(3) NULL,
    ADD COLUMN `revisaoSolicitada` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `revisaoMotivo` VARCHAR(1000) NULL,
    ADD COLUMN `revisaoSolicitadaEm` DATETIME(3) NULL,
    ADD COLUMN `revisaoSolicitadaPorId` INTEGER NULL,
    ADD COLUMN `revisaoRespondidaPorId` INTEGER NULL,
    ADD COLUMN `revisaoRespondidaEm` DATETIME(3) NULL,
    ADD COLUMN `revisaoResposta` VARCHAR(1000) NULL;

-- CreateTable: avaliações de colaborador por atividade
CREATE TABLE `avaliacoes_colaborador` (
    `id` VARCHAR(191) NOT NULL,
    `atividadeId` VARCHAR(191) NOT NULL,
    `colaboradorId` INTEGER NOT NULL,
    `nota` INTEGER NOT NULL,
    `criadoPorId` INTEGER NOT NULL,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizadoEm` DATETIME(3) NOT NULL,

    UNIQUE INDEX `avaliacoes_colaborador_atividadeId_colaboradorId_key`(`atividadeId`, `colaboradorId`),
    INDEX `avaliacoes_colaborador_colaboradorId_idx`(`colaboradorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `avaliacoes_colaborador`
    ADD CONSTRAINT `avaliacoes_colaborador_atividadeId_fkey`
    FOREIGN KEY (`atividadeId`) REFERENCES `obras_atividades`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `avaliacoes_colaborador`
    ADD CONSTRAINT `avaliacoes_colaborador_colaboradorId_fkey`
    FOREIGN KEY (`colaboradorId`) REFERENCES `users`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `avaliacoes_colaborador`
    ADD CONSTRAINT `avaliacoes_colaborador_criadoPorId_fkey`
    FOREIGN KEY (`criadoPorId`) REFERENCES `users`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;
