import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import {
  type OrigemRetirada,
  type RegistrarRetiradaKitInput,
  RetiradasKitService,
  type StatusKit,
  type TipoItemKit,
} from './retiradas-kit.service.js';

type UsuarioReq = { id: number };

@Controller('retiradas-kit')
@UseGuards(JwtAuthGuard)
@Permissions('separar_item', 'gerenciar_estoque', 'gerenciar_equipamentos')
export class RetiradasKitController {
  constructor(private readonly service: RetiradasKitService) {}

  @Get()
  async listar(
    @Query('colaboradorId') colaboradorId?: string,
    @Query('tipo') tipo?: TipoItemKit,
    @Query('status') status?: StatusKit,
    @Query('origem') origem?: OrigemRetirada | 'TODAS',
    @Query('dataInicio') dataInicio?: string,
    @Query('dataFim') dataFim?: string,
  ) {
    return this.service.listar({
      colaboradorId: colaboradorId ? Number(colaboradorId) : undefined,
      tipo,
      status,
      origem,
      dataInicio,
      dataFim,
    });
  }

  @Get('resumo-colaboradores')
  async resumoColaboradores(
    @Query('origem') origem?: OrigemRetirada | 'TODAS',
  ) {
    return this.service.resumoColaboradores({ origem });
  }

  @Post()
  @Permissions('separar_item')
  async registrar(
    @Body() body: Omit<RegistrarRetiradaKitInput, 'registradoPorId'>,
    @CurrentUser() user: UsuarioReq,
  ) {
    return this.service.registrar({
      ...body,
      registradoPorId: user.id,
    });
  }

  @Put(':tipo/:id/devolver')
  @Permissions('separar_item')
  async devolver(
    @Param('tipo') tipo: 'equipamento' | 'epi',
    @Param('id') id: string,
    @Body()
    body: {
      status?: 'DEVOLVIDO' | 'PERDIDO';
      dataDevolucao?: string;
      observacao?: string;
    },
  ) {
    return this.service.registrarDevolucao(tipo, Number(id), body);
  }
}
