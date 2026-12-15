-- Permissão excluir_usuario (concedida ao perfil ADMINISTRATIVO)
-- Referência (o seed prisma/seed-rbac.ts é idempotente e faz o mesmo)
-- 2026-12-14

INSERT INTO permissoes (chave, descricao, categoria)
SELECT 'excluir_usuario', 'Excluir usuário', 'usuarios'
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM permissoes WHERE chave = 'excluir_usuario'
);

INSERT INTO papel_permissao (papelId, permissaoId)
SELECT p.id, m.id
FROM papeis p
CROSS JOIN permissoes m
WHERE p.nome = 'ADMINISTRATIVO'
  AND m.chave = 'excluir_usuario'
  AND NOT EXISTS (
    SELECT 1 FROM papel_permissao pp
    WHERE pp.papelId = p.id AND pp.permissaoId = m.id
  );
