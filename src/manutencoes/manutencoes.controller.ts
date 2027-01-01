import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { StatusManutencao } from '@prisma/client';
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import {
  type ManutencaoAtualizarInput,
  type ManutencaoCriarInput,
  ManutencoesService,
} from './manutencoes.service.js';

@Controller('manutencoes')
@UseGuards(JwtAuthGuard)
@Permissions('gerenciar_equipamentos', 'aprovar_manutencao_equipamento')
export class ManutencoesController {
  constructor(private readonly manutencoesService: ManutencoesService) {}

  @Get()
  async listar(
    @Query('equipamentoId') equipamentoId?: string,
    @Query('status') status?: StatusManutencao,
  ) {
    return this.manutencoesService.listar({
      equipamentoId: equipamentoId ? Number(equipamentoId) : undefined,
      status,
    });
  }

  @Get('pendentes-aprovacao')
  @Permissions('aprovar_manutencao_equipamento')
  async pendentesAprovacao(@CurrentUser() user: { id: number }) {
    return this.manutencoesService.listarPendentesAprovacao(user.id);
  }

  @Get('lookups')
  async lookups() {
    return this.manutencoesService.lookups();
  }

  @Get(':id')
  async detalhar(@Param('id') id: string) {
    return this.manutencoesService.detalhar(Number(id));
  }

  @Post()
  @Permissions('gerenciar_equipamentos')
  async criar(
    @Body() dto: ManutencaoCriarInput,
    @CurrentUser() user: { id: number },
  ) {
    return this.manutencoesService.criar(dto, user.id);
  }

  @Post(':id/aprovar')
  @Permissions('aprovar_manutencao_equipamento')
  async aprovar(@Param('id') id: string, @CurrentUser() user: { id: number }) {
    return this.manutencoesService.aprovar(Number(id), user.id);
  }

  @Post(':id/recusar')
  @Permissions('aprovar_manutencao_equipamento')
  async recusar(
    @Param('id') id: string,
    @Body('motivo') motivo: string,
    @CurrentUser() user: { id: number },
  ) {
    return this.manutencoesService.recusar(Number(id), motivo, user.id);
  }

  @Put(':id')
  @Permissions('gerenciar_equipamentos')
  async atualizar(
    @Param('id') id: string,
    @Body() dto: ManutencaoAtualizarInput,
  ) {
    return this.manutencoesService.atualizar(Number(id), dto);
  }

  @Delete(':id')
  @Permissions('gerenciar_equipamentos')
  async excluir(@Param('id') id: string) {
    return this.manutencoesService.excluir(Number(id));
  }
}
