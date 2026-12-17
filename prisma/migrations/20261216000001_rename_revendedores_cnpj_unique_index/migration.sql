-- Renomeia o índice único legado de `fornecedores` após o RENAME TABLE para `revendedores`.
ALTER TABLE `revendedores` RENAME INDEX `fornecedores_cnpj_tipoInsumo_key` TO `revendedores_cnpj_tipoInsumo_key`;
