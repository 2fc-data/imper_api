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
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import type {
  AtualizarUsuarioDto,
  CriarUsuarioDto,
  DefinirPerfisDto,
  ResetarSenhaDto,
} from './dto/usuarios.dto.js';
import {
  atualizarUsuarioSchema,
  criarUsuarioSchema,
  definirPerfisSchema,
  resetarSenhaSchema,
} from './dto/usuarios.dto.js';
import { UsuariosService } from './usuarios.service.js';

@Controller('usuarios')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Get()
  @Permissions('criar_usuario', 'editar_usuario', 'definir_perfil')
  async listar() {
    return this.usuariosService.listar();
  }

  @Get('buscar')
  @Permissions('criar_usuario', 'editar_usuario', 'definir_perfil')
  async buscar(@Query('q') q: string) {
    return this.usuariosService.buscar(q ?? '');
  }

  @Get('papeis')
  @Permissions('criar_usuario', 'editar_usuario', 'definir_perfil')
  async listarPapeis() {
    return this.usuariosService.listarPapeis();
  }

  @Post()
  @Permissions('criar_usuario')
  async criar(
    @Body(new ZodValidationPipe(criarUsuarioSchema)) dto: CriarUsuarioDto,
    @Req() req: { user: { permissoes: string[] } },
  ) {
    return this.usuariosService.criar(dto, req.user);
  }

  @Put(':id')
  @Permissions('editar_usuario')
  async atualizar(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(atualizarUsuarioSchema))
    dto: AtualizarUsuarioDto,
    @Req() req: { user: { permissoes: string[] } },
  ) {
    return this.usuariosService.atualizar(Number(id), dto, req.user);
  }

  @Get('cargos')
  @Permissions('criar_usuario', 'editar_usuario', 'definir_perfil')
  async listarCargos() {
    return this.usuariosService.listarCargos();
  }

  @Post('cargos')
  @Permissions('editar_usuario')
  async criarCargo(@Body() body: { nome: string; descricao?: string }) {
    return this.usuariosService.criarCargo(body);
  }

  @Put('cargos/:id')
  @Permissions('editar_usuario')
  async atualizarCargo(
    @Param('id') id: string,
    @Body() body: { nome?: string; descricao?: string; ativo?: boolean },
  ) {
    return this.usuariosService.atualizarCargo(Number(id), body);
  }

  @Patch(':id/perfil')
  @Permissions('definir_perfil')
  async definirPerfil(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(definirPerfisSchema))
    body: DefinirPerfisDto,
  ) {
    return this.usuariosService.atualizar(Number(id), {
      papelIds: body.papelIds,
    });
  }

  @Post(':id/resetar-senha')
  @Permissions('resetar_senha_usuario')
  async resetarSenha(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(resetarSenhaSchema)) dto: ResetarSenhaDto,
  ) {
    return this.usuariosService.resetarSenha(Number(id), dto.novaSenha);
  }

  @Delete(':id')
  @Permissions('excluir_usuario')
  async excluir(
    @Param('id') id: string,
    @Req() req: { user: { id: number; permissoes: string[] } },
  ) {
    return this.usuariosService.excluir(Number(id), req.user);
  }
}
