-- AlterTable orcamento_atividades: desconto % por bloco (Materiais / EPIs)
-- NULL = sem desconto (0). Decimal(5,2) comporta até 100.00.
ALTER TABLE `orcamento_atividades` ADD COLUMN `materiaisDescontoPct` DECIMAL(5, 2) NULL,
 ADD COLUMN `episDescontoPct` DECIMAL(5, 2) NULL;
