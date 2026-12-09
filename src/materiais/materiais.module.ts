import { Module } from '@nestjs/common';
import { ListasComprasModule } from '../listas-compras/listas-compras.module.js';
import { MateriaisController } from './materiais.controller.js';
import { MateriaisService } from './materiais.service.js';

@Module({
  imports: [ListasComprasModule],
  controllers: [MateriaisController],
  providers: [MateriaisService],
  exports: [MateriaisService],
})
export class MateriaisModule {}
