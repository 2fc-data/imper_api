-- Pagamento da compra inteira passa a registrar parcelas e a data da 1a
-- parcela (mesmos campos do Orcamento), derivados do formulario do front.
ALTER TABLE `listas_compras`
  ADD COLUMN `numeroParcelas` INT NULL,
  ADD COLUMN `dataPrimeiraParcela` DATETIME(3) NULL;
