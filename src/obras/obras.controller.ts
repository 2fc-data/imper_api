import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import {
  atualizarAtividadeObraSchema,
  atualizarEtapaSchema,
  atualizarObraSchema,
  criarAditivoSchema,
  criarAtividadeSchema,
  criarEtapaSchema,
  listarObrasQuerySchema,
  responderRevisaoSchema,
  salvarCronogramaSchema,
} from '../schemas/obras.js';
import type {
  AdicionarImagemObraInput,
  AtualizarAtividadeObraInput,
  AtualizarEtapaInput,
  AtualizarObraInput,
  CriarAditivoInput,
  CriarAtividadeInput,
  CriarEtapaInput,
  ListarObrasQueryInput,
  ResponderRevisaoInput,
  SalvarCronogramaInput,
} from './dto/obras.dto.js';
import { adicionarImagemObraSchema } from './dto/obras.dto.js';
import type { SalvarPlanejamentoInput } from './dto/planejamento.dto.js';
import { salvarPlanejamentoSchema } from './dto/planejamento.dto.js';
import { ObrasService } from './obras.service.js';
import { PlanejamentoService } from './planejamento.service.js';

interface RequestWithUser extends Request {
  user: { id: number; papeis?: string[]; papel?: string };
}

@Controller('obras')
@UseGuards(JwtAuthGuard)
export class ObrasController {
  constructor(
    private readonly obrasService: ObrasService,
    private readonly planejamentoService: PlanejamentoService,
  ) {}

  @Get()
  @Permissions('ver_obras')
  async listar(
    @Query(new ZodValidationPipe(listarObrasQuerySchema))
    query: ListarObrasQueryInput,
  ) {
    return this.obrasService.listar(query);
  }

  @Get('em-andamento')
  @Permissions('ver_obras')
  async listarEmAndamento() {
    return this.obrasService.listarEmAndamento();
  }

  @Get(':id')
  @Permissions('ver_obras')
  async detalhar(@Param('id') id: string, @Req() req: RequestWithUser) {
    return this.obrasService.detalhar(Number(id), {
      userId: req.user.id,
      papeis: req.user.papeis ?? (req.user.papel ? [req.user.papel] : []),
    });
  }

  @Get(':id/comparacao')
  @Permissions('ver_obras')
  async obterComparacao(@Param('id') id: string) {
    return this.obrasService.obterComparacao(Number(id));
  }

  @Patch(':id')
  @Permissions('editar_obra')
  async atualizar(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(atualizarObraSchema)) dto: AtualizarObraInput,
  ) {
    return this.obrasService.atualizar(Number(id), dto);
  }

  @Post(':id/concluir')
  @Permissions('editar_obra')
  async concluir(@Param('id') id: string, @Req() req: RequestWithUser) {
    return this.obrasService.concluir(Number(id), req.user.id);
  }

  @Post(':id/etapas')
  @Permissions('editar_obra')
  async criarEtapa(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(criarEtapaSchema)) dto: CriarEtapaInput,
  ) {
    return this.obrasService.criarEtapa(Number(id), dto);
  }

  @Patch(':id/etapas/:etapaId')
  @Permissions('editar_obra')
  async atualizarEtapa(
    @Param('id') id: string,
    @Param('etapaId') etapaId: string,
    @Body(new ZodValidationPipe(atualizarEtapaSchema)) dto: AtualizarEtapaInput,
  ) {
    return this.obrasService.atualizarEtapa(Number(id), Number(etapaId), dto);
  }

  @Delete(':id/etapas/:etapaId')
  @Permissions('editar_obra')
  async excluirEtapa(
    @Param('id') id: string,
    @Param('etapaId') etapaId: string,
  ) {
    return this.obrasService.excluirEtapa(Number(id), Number(etapaId));
  }

  @Post(':id/atividades')
  @Permissions('editar_obra')
  async criarAtividade(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(criarAtividadeSchema)) dto: CriarAtividadeInput,
  ) {
    return this.obrasService.criarAtividade(Number(id), dto);
  }

  @Patch(':id/atividades/:aid')
  @Permissions('editar_obra')
  async syncAtividadeObra(
    @Param('id') id: string,
    @Param('aid') aid: string,
    @Body(new ZodValidationPipe(atualizarAtividadeObraSchema))
    dto: AtualizarAtividadeObraInput,
  ) {
    return this.obrasService.syncAtividadeObra(Number(id), aid, dto);
  }

  @Post(':id/aditivos')
  @Permissions('criar_aditivo')
  async criarAditivo(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(criarAditivoSchema)) dto: CriarAditivoInput,
  ) {
    return this.obrasService.criarAditivo(Number(id), dto);
  }

  @Post('/aditivos/:id/aprovar')
  @Permissions('aprovar_aditivo')
  async aprovarAditivo(@Param('id') id: string, @Req() req: RequestWithUser) {
    return this.obrasService.aprovarAditivo(Number(id), req.user.id);
  }

  @Post('/aditivos/:id/recusar')
  @Permissions('aprovar_aditivo')
  async recusarAditivo(@Param('id') id: string, @Req() req: RequestWithUser) {
    return this.obrasService.recusarAditivo(Number(id), req.user.id);
  }

  @Put(':id/cronograma')
  @Permissions('editar_obra')
  async salvarCronograma(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(salvarCronogramaSchema))
    dto: SalvarCronogramaInput,
    @Req() req: RequestWithUser,
  ) {
    return this.obrasService.salvarCronograma(Number(id), dto, [
      ...(req.user.papeis ?? []),
      ...(req.user.papel ? [req.user.papel] : []),
    ]);
  }

  @Post('atividades/:id/revisao/responder')
  @Permissions('editar_obra')
  async responderRevisao(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(responderRevisaoSchema))
    dto: ResponderRevisaoInput,
    @Req() req: RequestWithUser,
  ) {
    return this.obrasService.responderRevisao(id, req.user.id, dto);
  }

  @Get(':id/planejamento')
  @Permissions('ver_obras')
  async obterPlanejamento(@Param('id') id: string) {
    return this.planejamentoService.obterPlanejamento(Number(id));
  }

  @Post(':id/planejamento')
  @Permissions('editar_obra')
  async salvarPlanejamento(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(salvarPlanejamentoSchema))
    dto: SalvarPlanejamentoInput,
    @Req() req: RequestWithUser,
  ) {
    return this.planejamentoService.salvarPlanejamento(
      Number(id),
      dto,
      req.user.id,
    );
  }

  @Post(':id/planejamento/disparar-whatsapp')
  @Permissions('editar_obra')
  async dispararWhatsapp(@Param('id') id: string) {
    return this.planejamentoService.dispararWhatsapp(Number(id));
  }

  @Post(':id/imagens')
  @Permissions('editar_obra')
  async adicionarImagem(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(adicionarImagemObraSchema))
    dto: AdicionarImagemObraInput,
  ) {
    return this.obrasService.adicionarImagem(Number(id), dto.dataUrl);
  }
}
