import { Module } from '@nestjs/common';
import { ListasComprasModule } from '../listas-compras/listas-compras.module.js';
import { RetiradasKitController } from './retiradas-kit.controller.js';
import { RetiradasKitService } from './retiradas-kit.service.js';

@Module({
  imports: [ListasComprasModule],
  controllers: [RetiradasKitController],
  providers: [RetiradasKitService],
  exports: [RetiradasKitService],
})
export class RetiradasKitModule {}
