import 'reflect-metadata';
import { PERMISSIONS_KEY } from '../auth/decorators/permissions.decorator.js';
import { ListasComprasController } from './listas-compras.controller.js';

describe('ListasComprasController @Permissions', () => {
  it('conferirItem exige aprovar_lista_compras', () => {
    const perms = Reflect.getMetadata(
      PERMISSIONS_KEY,
      ListasComprasController.prototype.conferirItem,
    );
    expect(perms).toEqual(['aprovar_lista_compras']);
  });

  it('desfazerConferenciaItem exige aprovar_lista_compras', () => {
    const perms = Reflect.getMetadata(
      PERMISSIONS_KEY,
      ListasComprasController.prototype.desfazerConferenciaItem,
    );
    expect(perms).toEqual(['aprovar_lista_compras']);
  });
});
