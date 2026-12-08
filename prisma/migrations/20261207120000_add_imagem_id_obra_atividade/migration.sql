-- Imagem opcional selecionada para a atividade da obra (exibida ao colaborador e no disparo de WhatsApp).
ALTER TABLE `obras_atividades` ADD COLUMN `imagemId` VARCHAR(255) NULL AFTER `revisaoResposta`;
