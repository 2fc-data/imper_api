-- Sugestões de formas de pagamento sugeridas pelo vendedor no passo 2.
-- Array JSON de { forma, parcelas, observacao }; NULL = nenhuma sugestão.
ALTER TABLE `orcamentos` ADD COLUMN `sugestoesPagamento` JSON NULL;
