import { AppError } from '../lib/errors.js';
import { RbacService } from './rbac.service.js';

function criarMockPrisma() {
  const prisma: any = {
    papelRbac: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    permissao: { findUnique: vi.fn() },
    usuarioPapel: { findFirst: vi.fn() },
    papelPermissao: { deleteMany: vi.fn(), createMany: vi.fn() },
  };
  prisma.$transaction = vi.fn(async (fn: (tx: typeof prisma) => unknown) =>
    fn(prisma),
  );
  return prisma;
}

async function esperarAppError(
  promessa: Promise<unknown>,
  status: number,
  mensagem: string,
) {
  try {
    await promessa;
    expect.unreachable();
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    expect((e as AppError).getStatus()).toBe(status);
    expect((e as AppError).message).toBe(mensagem);
  }
}

describe('RbacService', () => {
  let prisma: ReturnType<typeof criarMockPrisma>;
  let service: RbacService;

  beforeEach(() => {
    prisma = criarMockPrisma();
    service = new RbacService(prisma as any);
  });

  describe('atualizarPapel — proteção de papéis críticos', () => {
    it('bloqueia renomear ADMINISTRATIVO', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue({
        id: 1,
        nome: 'ADMINISTRATIVO',
      });

      await esperarAppError(
        service.atualizarPapel(1, { nome: 'GESTOR' }),
        409,
        'Papéis críticos não podem ser renomeados',
      );
      expect(prisma.papelRbac.update).not.toHaveBeenCalled();
    });

    it('bloqueia renomear CLIENTE (variação de caixa/acentos é normalizada)', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue({
        id: 2,
        nome: 'cliente',
      });

      await esperarAppError(
        service.atualizarPapel(2, { nome: 'Usuário Externo' }),
        409,
        'Papéis críticos não podem ser renomeados',
      );
      expect(prisma.papelRbac.update).not.toHaveBeenCalled();
    });

    it('bloqueia renomear papel comum para o nome de um papel crítico', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue({
        id: 3,
        nome: 'OPERADOR',
      });

      await esperarAppError(
        service.atualizarPapel(3, { nome: 'Administrativo' }),
        409,
        'Papéis críticos não podem ser renomeados',
      );
      expect(prisma.papelRbac.update).not.toHaveBeenCalled();
    });

    it('permite atualizar apenas a descrição de papel crítico', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue({
        id: 1,
        nome: 'ADMINISTRATIVO',
      });
      prisma.papelRbac.update.mockResolvedValue({
        id: 1,
        nome: 'ADMINISTRATIVO',
        descricao: 'Nova descrição',
      });

      await service.atualizarPapel(1, { descricao: 'Nova descrição' });

      expect(prisma.papelRbac.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { nome: undefined, descricao: 'Nova descrição' },
      });
    });

    it('permite renomear papel comum quando não há duplicidade', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue({
        id: 3,
        nome: 'OPERADOR',
      });
      prisma.papelRbac.findFirst.mockResolvedValue(null);
      prisma.papelRbac.update.mockResolvedValue({
        id: 3,
        nome: 'TECNICO CAMPO',
      });

      await service.atualizarPapel(3, { nome: 'Técnico Campo' });

      expect(prisma.papelRbac.update).toHaveBeenCalledWith({
        where: { id: 3 },
        data: { nome: 'TECNICO CAMPO', descricao: undefined },
      });
    });

    it('lança 404 quando o papel não existe', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue(null);

      await esperarAppError(
        service.atualizarPapel(99, { nome: 'OUTRO' }),
        404,
        'Papel não encontrado',
      );
    });
  });

  describe('excluirPapel — proteção de papéis críticos', () => {
    it('bloqueia excluir ADMINISTRATIVO', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue({
        id: 1,
        nome: 'ADMINISTRATIVO',
      });

      await esperarAppError(
        service.excluirPapel(1),
        409,
        'Papéis críticos não podem ser excluídos',
      );
      expect(prisma.papelRbac.delete).not.toHaveBeenCalled();
    });

    it('bloqueia excluir CLIENTE', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue({
        id: 2,
        nome: 'CLIENTE',
      });

      await esperarAppError(
        service.excluirPapel(2),
        409,
        'Papéis críticos não podem ser excluídos',
      );
      expect(prisma.papelRbac.delete).not.toHaveBeenCalled();
    });

    it('lança 404 quando o papel não existe', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue(null);

      await esperarAppError(
        service.excluirPapel(99),
        404,
        'Papel não encontrado',
      );
    });

    it('bloqueia excluir papel vinculado a usuários', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue({
        id: 3,
        nome: 'OPERADOR',
      });
      prisma.usuarioPapel.findFirst.mockResolvedValue({
        userId: 7,
        papelId: 3,
      });

      await esperarAppError(
        service.excluirPapel(3),
        409,
        'Papel vinculado a usuários — remova-os antes',
      );
      expect(prisma.papelRbac.delete).not.toHaveBeenCalled();
    });

    it('exclui papel comum sem vínculos', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue({
        id: 3,
        nome: 'OPERADOR',
      });
      prisma.usuarioPapel.findFirst.mockResolvedValue(null);
      prisma.papelRbac.delete.mockResolvedValue({ id: 3 });

      const res = await service.excluirPapel(3);

      expect(prisma.papelPermissao.deleteMany).toHaveBeenCalledWith({
        where: { papelId: 3 },
      });
      expect(prisma.papelRbac.delete).toHaveBeenCalledWith({
        where: { id: 3 },
      });
      expect(res).toEqual({ id: 3 });
    });
  });

  describe('definirPermissoes — proteções', () => {
    it('lança 404 quando o papel não existe', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue(null);

      await esperarAppError(
        service.definirPermissoes(99, [1], 7),
        404,
        'Papel não encontrado',
      );
    });

    it('bloqueia papel crítico ficar sem permissões', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue({
        id: 1,
        nome: 'ADMINISTRATIVO',
      });

      await esperarAppError(
        service.definirPermissoes(1, [], 7),
        409,
        'Papéis críticos não podem ficar sem permissões',
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('permite papel comum ficar sem permissões', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue({
        id: 3,
        nome: 'OPERADOR',
      });

      const res = await service.definirPermissoes(3, [1, 1, 2], undefined);

      expect(res).toEqual({ ok: true });
      expect(prisma.papelPermissao.deleteMany).toHaveBeenCalledWith({
        where: { papelId: 3 },
      });
      expect(prisma.papelPermissao.createMany).toHaveBeenCalledWith({
        data: [
          { papelId: 3, permissaoId: 1 },
          { papelId: 3, permissaoId: 2 },
        ],
      });
    });

    it('bloqueia ator de remover a própria permissão gerenciar_papeis quando não tem outro papel com ela', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue({
        id: 1,
        nome: 'ADMINISTRATIVO',
      });
      prisma.permissao.findUnique.mockResolvedValue({ id: 99 });
      prisma.usuarioPapel.findFirst.mockResolvedValue(null);

      await esperarAppError(
        service.definirPermissoes(1, [1, 2], 7),
        409,
        'Não é possível remover sua própria permissão de gerenciar papéis',
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();

      expect(prisma.usuarioPapel.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: 7,
            papelId: { not: 1 },
            papel: {
              permissoes: {
                some: {
                  permissao: { chave: 'gerenciar_papeis' },
                },
              },
            },
          },
        }),
      );
    });

    it('permite ator remover gerenciar_papeis de um papel se outro papel dele mantém a permissão', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue({
        id: 1,
        nome: 'ADMINISTRATIVO',
      });
      prisma.permissao.findUnique.mockResolvedValue({ id: 99 });
      prisma.usuarioPapel.findFirst.mockResolvedValue({ papelId: 2 });

      const res = await service.definirPermissoes(1, [1, 2], 7);

      expect(res).toEqual({ ok: true });
      expect(prisma.papelPermissao.createMany).toHaveBeenCalledWith({
        data: [
          { papelId: 1, permissaoId: 1 },
          { papelId: 1, permissaoId: 2 },
        ],
      });
    });

    it('permite ator manter gerenciar_papeis no próprio papel editado', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue({
        id: 1,
        nome: 'ADMINISTRATIVO',
      });
      prisma.permissao.findUnique.mockResolvedValue({ id: 99 });

      const res = await service.definirPermissoes(1, [1, 99], 7);

      expect(res).toEqual({ ok: true });
      expect(prisma.usuarioPapel.findFirst).not.toHaveBeenCalled();
      expect(prisma.papelPermissao.createMany).toHaveBeenCalledWith({
        data: [
          { papelId: 1, permissaoId: 1 },
          { papelId: 1, permissaoId: 99 },
        ],
      });
    });

    it('não verifica self-lockout quando atorId não é informado', async () => {
      prisma.papelRbac.findUnique.mockResolvedValue({
        id: 1,
        nome: 'ADMINISTRATIVO',
      });
      prisma.permissao.findUnique.mockResolvedValue({ id: 99 });

      const res = await service.definirPermissoes(1, [1]);

      expect(res).toEqual({ ok: true });
      expect(prisma.usuarioPapel.findFirst).not.toHaveBeenCalled();
    });
  });
});
