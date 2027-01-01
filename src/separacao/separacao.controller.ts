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
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { SeparacaoService } from './separacao.service.js';

type UsuarioReq = { id: number };

@Controller('separacao')
@UseGuards(JwtAuthGuard)
@Permissions('separar_item', 'gerenciar_estoque')
export class SeparacaoController {
  constructor(private readonly service: SeparacaoService) {}

  @Get()
  async listar(
    @Query('obraId') obraId?: string,
    @Query('status') status?: string,
  ) {
    return this.service.listar({
      obraId: obraId ? Number(obraId) : undefined,
      status,
    });
  }

  @Get(':id')
  async detalhar(@Param('id') id: string) {
    return this.service.detalhar(Number(id));
  }

  @Put(':id/confirmar')
  @Permissions('separar_item')
  async confirmarSeparacao(
    @Param('id') id: string,
    @CurrentUser() user: UsuarioReq,
  ) {
    return this.service.confirmarSeparacao(Number(id), user.id);
  }

  @Put(':id/retirada')
  @Permissions('separar_item')
  async registrarRetirada(@Param('id') id: string) {
    return this.service.registrarRetirada(Number(id));
  }

  @Put(':id/devolucao')
  @Permissions('separar_item')
  async registrarDevolucao(@Param('id') id: string) {
    return this.service.registrarDevolucao(Number(id));
  }

  @Post(':id/itens')
  @Permissions('separar_item')
  async adicionarItem(
    @Param('id') id: string,
    @Body()
    body: {
      materialId?: number;
      epiId?: number;
      equipamentoId?: number;
      quantidade: number;
      colaboradorId?: number;
      observacao?: string;
    },
    @CurrentUser() user: UsuarioReq,
  ) {
    return this.service.adicionarItem(Number(id), {
      ...body,
      registradoPorId: user.id,
    });
  }

  @Put(':id/itens/:itemId/retirar')
  @Permissions('separar_item')
  async registrarRetiradaItem(
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() body: { colaboradorId: number; observacao?: string },
    @CurrentUser() user: UsuarioReq,
  ) {
    return this.service.registrarRetiradaItem(Number(id), Number(itemId), {
      ...body,
      registradoPorId: user.id,
    });
  }

  @Put(':id/itens/:itemId/devolver')
  @Permissions('separar_item')
  async registrarDevolucaoItem(
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() body: { observacao?: string; status?: 'DEVOLVIDO' | 'PERDIDO' },
    @CurrentUser() user: UsuarioReq,
  ) {
    return this.service.registrarDevolucaoItem(Number(id), Number(itemId), {
      ...body,
      registradoPorId: user.id,
    });
  }

  @Delete(':id/itens/:itemId')
  @Permissions('separar_item')
  async removerItem(@Param('id') id: string, @Param('itemId') itemId: string) {
    return this.service.removerItem(Number(id), Number(itemId));
  }

  @Delete(':id')
  @Permissions('gerenciar_estoque')
  async excluir(@Param('id') id: string) {
    return this.service.excluir(Number(id));
  }
}
