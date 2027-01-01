import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ChecklistService } from './checklist.service.js';

interface RequestWithUser extends Request {
  user: { id: number };
}

@Controller('checklist')
@UseGuards(JwtAuthGuard)
export class ChecklistController {
  constructor(private readonly service: ChecklistService) {}

  @Get('execucao/:executucaoAtividadeId')
  @Permissions(
    'gerenciar_execucao',
    'criar_execucao',
    'iniciar_execucao',
    'editar_execucao',
    'concluir_execucao',
  )
  async listarPorExecucao(
    @Param('executucaoAtividadeId') executucaoAtividadeId: string,
  ) {
    return this.service.listarPorExecucao(executucaoAtividadeId);
  }

  @Put(':id/concluir')
  @Permissions('concluir_execucao')
  async concluir(@Param('id') id: string, @Req() req: RequestWithUser) {
    return this.service.concluir(id, req.user.id);
  }

  @Put(':id/bloquear')
  @Permissions('editar_execucao')
  async bloquear(@Param('id') id: string, @Body('motivo') motivo: string) {
    return this.service.bloquear(id, motivo);
  }
}
