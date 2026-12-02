-- CreateTable
CREATE TABLE `orcamento_despesas_adicionais` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `orcamentoId` INTEGER NOT NULL,
    `categoria` ENUM('HOSPEDAGEM', 'ALIMENTACAO', 'COMBUSTIVEL', 'LOCACAO_VEICULO') NOT NULL,
    `descricao` VARCHAR(200) NOT NULL,
    `quantidade` DECIMAL(10, 3) NOT NULL,
    `valorUnitario` DECIMAL(12, 2) NOT NULL,
    `valorTotal` DECIMAL(12, 2) NOT NULL,
    `ordem` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `orcamento_despesas_adicionais_orcamentoId_idx`(`orcamentoId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `orcamento_despesas_adicionais` ADD CONSTRAINT `orcamento_despesas_adicionais_orcamentoId_fkey` FOREIGN KEY (`orcamentoId`) REFERENCES `orcamentos`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
