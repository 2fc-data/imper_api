-- Adiciona `descricao` à unidade de medida (exibida como "Nome - descrição" nos selects).
ALTER TABLE `unidade_medida` ADD COLUMN `descricao` VARCHAR(255) NULL;
