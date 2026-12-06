-- Unidade da área informada na linha do orçamento (m, m2, m3 ou un).
ALTER TABLE `orcamento_atividades` ADD COLUMN `areaUnidade` VARCHAR(10) NULL AFTER `areaM2`;
-- Copiada da linha do orçamento quando o orçamento é aprovado (vira obra).
ALTER TABLE `obras_atividades` ADD COLUMN `areaUnidade` VARCHAR(10) NULL AFTER `areaM2`;
