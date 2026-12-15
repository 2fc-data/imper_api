import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import type {
  CanalAtendimento,
  StatusAtendimento,
  TipoAtendimento,
  Urgencia,
} from '../schemas/enums.js';
import { AtendimentoService } from './atendimento.service.js';

interface RequestWithUser extends Request {
  user?: { id: number; papel?: string; papeis?: string[] };
}

/** Admin = papel `ADMINISTRATIVO` (legado `ADMIN`), mesmo critério de listas-compras. */
function usuarioEhAdmin(user?: { papel?: string; papeis?: string[] }): boolean {
  if (!user) return false;
  const lista = [...(user.papeis ?? []), ...(user.papel ? [user.papel] : [])];
  return lista.some((p) => {
    const n = p.trim().toUpperCase();
    return n === 'ADMIN' || n === 'ADMINISTRATIVO';
  });
}

@Controller('atendimentos')
@UseGuards(JwtAuthGuard)
export class AtendimentoController {
  constructor(private readonly atendimentoService: AtendimentoService) {}

  @Get()
  async listar(
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('criadoDe') criadoDe?: string,
    @Query('criadoAte') criadoAte?: string,
    @Query('atualizadoDe') atualizadoDe?: string,
    @Query('atualizadoAte') atualizadoAte?: string,
  ) {
    return this.atendimentoService.listar({
      q,
      status: status as StatusAtendimento,
      criadoDe,
      criadoAte,
      atualizadoDe,
      atualizadoAte,
    });
  }

  @Get(':id')
  async detalhar(@Param('id') id: string) {
    return this.atendimentoService.detalhar(Number(id));
  }

  @Get(':id/atendimentos')
  async listarLogs(@Param('id') id: string) {
    return this.atendimentoService.listarLogs(Number(id));
  }

  @Post(':id/atendimentos')
  @Permissions('editar_atendimento')
  async criarLog(
    @Param('id') id: string,
    @Body() dto: {
      descricao?: string;
      tipo?: TipoAtendimento;
      statusDe?: StatusAtendimento;
      statusPara?: StatusAtendimento;
    },
    @Req() req: RequestWithUser,
  ) {
    return this.atendimentoService.criarLog(Number(id), dto, req.user?.id);
  }

  @Post()
  @Permissions('criar_atendimento')
  async criar(
    @Body() dto: {
      canal: CanalAtendimento;
      urgencia?: Urgencia;
      descricao?: string;
      visitaSolicitada?: boolean;
      servicoMarketingId?: number | null;
      userId?: number;
      atendenteId?: number;
      userName?: string;
      userTelefone?: string;
      userEmail?: string;
      userCpfCnpj?: string;
    },
    @Req() req: RequestWithUser,
  ) {
    return this.atendimentoService.criar({
      ...dto,
      atendenteId: dto.atendenteId ?? req.user?.id,
    });
  }

  @Patch(':id/status')
  @Permissions('editar_atendimento')
  async atualizarStatus(
    @Param('id') id: string,
    @Body('status') status: StatusAtendimento,
    @Req() req: RequestWithUser,
  ) {
    return this.atendimentoService.atualizarStatus(
      Number(id),
      status,
      req.user?.id,
      { ehAdmin: usuarioEhAdmin(req.user) },
    );
  }

  @Patch(':id')
  @Permissions('editar_atendimento')
  async atualizar(
    @Param('id') id: string,
    @Body() dto: { visitaSolicitada?: boolean },
  ) {
    return this.atendimentoService.atualizar(Number(id), dto);
  }

  @Post(':id/encaminhar-orcamento')
  @Permissions('editar_atendimento')
  async encaminharParaOrcamento(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
  ) {
    return this.atendimentoService.encaminharParaOrcamento(
      Number(id),
      req.user?.id,
    );
  }

  @Post(':id/itens')
  @Permissions('editar_atendimento')
  async adicionarItem(
    @Param('id') id: string,
    @Body()
    dto: import('./dto/atendimento-itens.dto.js').CriarAtendimentoItemDto,
  ) {
    return this.atendimentoService.adicionarItem(Number(id), dto);
  }

  @Delete(':id/itens/:itemId')
  @Permissions('editar_atendimento')
  async removerItem(@Param('id') id: string, @Param('itemId') itemId: string) {
    return this.atendimentoService.removerItem(Number(id), Number(itemId));
  }
}
