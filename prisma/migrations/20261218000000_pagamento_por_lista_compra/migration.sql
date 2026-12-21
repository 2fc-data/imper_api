-- Forma de pagamento e método passam a valer para a compra inteira
-- (lista), e não mais item a item.
ALTER TABLE `listas_compras`
  ADD COLUMN `formaPagamento` ENUM('DINHEIRO', 'PIX', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'BOLETO', 'TRANSFERENCIA') NULL,
  ADD COLUMN `metodoPagamento` ENUM('AVISTA', 'APRAZO', 'PARCELADO') NULL;

-- Backfill: herda o valor já informado nos itens. Quando os itens divergem,
-- prevalece o de maior ordinal no enum (MAX é determinístico).
UPDATE `listas_compras` lc
JOIN (
  SELECT `listaId`,
         MAX(`formaPagamento`)  AS `formaPagamento`,
         MAX(`metodoPagamento`) AS `metodoPagamento`
  FROM `listas_compras_itens`
  WHERE `formaPagamento` IS NOT NULL OR `metodoPagamento` IS NOT NULL
  GROUP BY `listaId`
) origem ON origem.`listaId` = lc.`id`
SET lc.`formaPagamento`  = origem.`formaPagamento`,
    lc.`metodoPagamento` = origem.`metodoPagamento`;

ALTER TABLE `listas_compras_itens`
  DROP COLUMN `formaPagamento`,
  DROP COLUMN `metodoPagamento`;
