import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import type {
  AtribuirColaboradorDto,
  DelegarAtividadeDto,
  PlanificarAtividadeDto,
  StatusExecucaoDto,
} from './dto/execucao.dto.js';
import {
  atribuirColaboradorSchema,
  delegarAtividadeSchema,
  planificarAtividadeSchema,
  statusExecucaoSchema,
} from './dto/execucao.dto.js';
import { ExecucaoService } from './execucao.service.js';

type UsuarioReq = { id: number };

@Controller('execucao')
@UseGuards(JwtAuthGuard)
export class ExecucaoController {
  constructor(private readonly service: ExecucaoService) {}

  @Get()
  @Permissions(
    'gerenciar_execucao',
    'criar_execucao',
    'iniciar_execucao',
    'editar_execucao',
  )
  listar(@Query('obraId') obraId?: string) {
    return this.service.listar(obraId ? Number(obraId) : undefined);
  }

  @Get('colaboradores')
  @Permissions('editar_execucao')
  listarColaboradores() {
    return this.service.listarColaboradores();
  }

  @Get(':id')
  @Permissions(
    'gerenciar_execucao',
    'criar_execucao',
    'iniciar_execucao',
    'editar_execucao',
  )
  detalhar(@Param('id') id: string) {
    return this.service.detalhar(id);
  }

  @Post('planificar')
  @Permissions('criar_execucao')
  planificar(
    @Body(new ZodValidationPipe(planificarAtividadeSchema))
    dto: PlanificarAtividadeDto,
    @CurrentUser() user: UsuarioReq,
  ) {
    return this.service.planificar(dto.atividadeId, user.id);
  }

  @Patch(':id/status')
  @Permissions('editar_execucao')
  mudarStatus(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(statusExecucaoSchema)) dto: StatusExecucaoDto,
    @CurrentUser() user: UsuarioReq,
  ) {
    return this.service.mudarStatus(id, dto.status, user.id);
  }

  @Patch(':id/atribuir')
  @Permissions('editar_execucao')
  atribuirColaborador(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(atribuirColaboradorSchema))
    dto: AtribuirColaboradorDto,
  ) {
    return this.service.atribuirColaborador(id, dto.colaboradorId);
  }

  @Post('atividade/:atividadeId/delegar')
  @Permissions('editar_execucao')
  delegarAtividade(
    @Param('atividadeId') atividadeId: string,
    @Body(new ZodValidationPipe(delegarAtividadeSchema))
    dto: DelegarAtividadeDto,
    @CurrentUser() user: UsuarioReq,
  ) {
    return this.service.delegarAtividade(
      atividadeId,
      dto.colaboradoresIds,
      user.id,
    );
  }
}
