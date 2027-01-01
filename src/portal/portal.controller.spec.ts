import 'reflect-metadata';
import { PERMISSIONS_KEY } from '../auth/decorators/permissions.decorator.js';
import { PortalController } from './portal.controller.js';

describe('PortalController @Permissions', () => {
  it('aprovarAditivoPortal exige aprovar_aditivo', () => {
    const perms = Reflect.getMetadata(
      PERMISSIONS_KEY,
      PortalController.prototype.aprovarAditivoPortal,
    );
    expect(perms).toEqual(['aprovar_aditivo']);
  });

  it('recusarAditivoPortal exige aprovar_aditivo', () => {
    const perms = Reflect.getMetadata(
      PERMISSIONS_KEY,
      PortalController.prototype.recusarAditivoPortal,
    );
    expect(perms).toEqual(['aprovar_aditivo']);
  });
});
