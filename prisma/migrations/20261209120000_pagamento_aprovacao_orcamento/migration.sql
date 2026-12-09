-- Pagamento na aprovação de orçamento: preferência no orçamento + parcelas da obra
ALTER TABLE `orcamentos`
  ADD COLUMN `numeroParcelas` INT NULL,
  ADD COLUMN `dataPrimeiraParcela` DATETIME(3) NULL;

CREATE TABLE `obras_parcelas` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `obraId` INTEGER NOT NULL,
  `numero` INTEGER NOT NULL,
  `vencimento` DATETIME(3) NOT NULL,
  `valor` DECIMAL(12, 2) NOT NULL,
  `formaPagamento` ENUM('DINHEIRO', 'PIX', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'BOLETO', 'TRANSFERENCIA') NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `obras_parcelas_obraId_idx` (`obraId`),
  UNIQUE INDEX `obras_parcelas_obraId_numero_key` (`obraId`, `numero`),
  CONSTRAINT `obras_parcelas_obraId_fkey` FOREIGN KEY (`obraId`) REFERENCES `obras` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
