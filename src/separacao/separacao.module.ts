import { Module } from '@nestjs/common';
import { ListasComprasModule } from '../listas-compras/listas-compras.module.js';
import { SeparacaoController } from './separacao.controller.js';
import { SeparacaoService } from './separacao.service.js';

@Module({
  imports: [ListasComprasModule],
  controllers: [SeparacaoController],
  providers: [SeparacaoService],
  exports: [SeparacaoService],
})
export class SeparacaoModule {}
