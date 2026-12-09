-- Estoque mínimo -> lista de compras automática + pagamento da compra
ALTER TABLE `equipamentos`
  ADD COLUMN `quantidadeMinima` DECIMAL(12, 3) NULL;

ALTER TABLE `listas_compras_itens`
  ADD COLUMN `formaPagamento` ENUM('DINHEIRO', 'PIX', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'BOLETO', 'TRANSFERENCIA') NULL,
  ADD COLUMN `metodoPagamento` ENUM('AVISTA', 'APRAZO', 'PARCELADO') NULL,
  ADD COLUMN `automatico` BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN `saldoNoDisparo` DECIMAL(12, 3) NULL,
  ADD COLUMN `quantidadeMinimaNoDisparo` DECIMAL(12, 3) NULL;
