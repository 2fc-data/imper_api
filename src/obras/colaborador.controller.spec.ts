import 'reflect-metadata';
import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator.js';
import { ColaboradorController } from './colaborador.controller.js';

describe('ColaboradorController @Public', () => {
  it('obterTarefas é público (acesso por token)', () => {
    expect(
      Reflect.getMetadata(
        IS_PUBLIC_KEY,
        ColaboradorController.prototype.obterTarefas,
      ),
    ).toBe(true);
  });

  it('concluirTarefa é público (acesso por token)', () => {
    expect(
      Reflect.getMetadata(
        IS_PUBLIC_KEY,
        ColaboradorController.prototype.concluirTarefa,
      ),
    ).toBe(true);
  });
});
