import {
  Controller,
  Get,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { NotificacoesService } from './notificacoes.service.js';

@Controller('notificacoes')
@UseGuards(JwtAuthGuard)
export class NotificacoesController {
  constructor(private readonly service: NotificacoesService) {}

  @Get()
  listar(
    @CurrentUser() user: { id: number },
    @Query('status') status?: 'LIDA' | 'NAO_LIDA',
    @Query('limit') limit?: string,
  ) {
    return this.service.listar(user.id, {
      status,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('nao-lidas/count')
  naoLidasCount(@CurrentUser() user: { id: number }) {
    return this.service.naoLidasCount(user.id);
  }

  @Patch(':id/lida')
  marcarLida(@Param('id') id: string, @CurrentUser() user: { id: number }) {
    return this.service.marcarLida(user.id, Number(id));
  }

  @Patch('lidas')
  marcarTodasLidas(@CurrentUser() user: { id: number }) {
    return this.service.marcarTodasLidas(user.id);
  }
}
