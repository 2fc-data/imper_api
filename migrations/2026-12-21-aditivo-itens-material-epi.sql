-- Itens de aditivo passam a aceitar MATERIAL, EPI e referências de catálogo
-- (materialId / epiId); unidade deixa de ser obrigatória (nem todo item tem
-- unidade cadastrada). Espelha o Prisma (prisma/schema.prisma).
-- 2026-12-21

-- 1) Enum do tipo do item: inclui EPI
ALTER TABLE aditivo_obra_itens
  MODIFY COLUMN tipo ENUM('SERVICO','MATERIAL','EQUIPAMENTO','EPI') NOT NULL;

-- 2) unidadeId opcional (era NOT NULL)
ALTER TABLE aditivo_obra_itens
  MODIFY COLUMN unidadeId INT NULL;

-- 3) Referências de catálogo para material e EPI
ALTER TABLE aditivo_obra_itens
  ADD COLUMN materialId INT NULL,
  ADD COLUMN epiId INT NULL;

ALTER TABLE aditivo_obra_itens
  ADD CONSTRAINT aditivo_obra_itens_materialId_fkey
  FOREIGN KEY (materialId) REFERENCES materiais (id)
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE aditivo_obra_itens
  ADD CONSTRAINT aditivo_obra_itens_epiId_fkey
  FOREIGN KEY (epiId) REFERENCES epis (id)
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX aditivo_obra_itens_materialId_fkey
  ON aditivo_obra_itens (materialId);

CREATE INDEX aditivo_obra_itens_epiId_fkey
  ON aditivo_obra_itens (epiId);

-- 4) Permissão aprovar_aditivo concedida ao perfil CLIENTE
--    (o cliente autoriza aditivos pelo portal; referência: prisma/seed-rbac.ts)
INSERT INTO permissoes (chave, descricao, categoria)
SELECT 'aprovar_aditivo', 'Aprovar aditivo de obra', 'obras'
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM permissoes WHERE chave = 'aprovar_aditivo'
);

INSERT INTO papel_permissao (papelId, permissaoId)
SELECT p.id, m.id
FROM papeis p
CROSS JOIN permissoes m
WHERE p.nome = 'CLIENTE'
  AND m.chave = 'aprovar_aditivo'
  AND NOT EXISTS (
    SELECT 1 FROM papel_permissao pp
    WHERE pp.papelId = p.id AND pp.permissaoId = m.id
  );
