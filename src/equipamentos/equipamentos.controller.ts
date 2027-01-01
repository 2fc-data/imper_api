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
import {
  type EquipamentoAtualizarInput,
  type EquipamentoCriarInput,
  EquipamentosService,
} from './equipamentos.service.js';

@Controller('equipamentos')
@UseGuards(JwtAuthGuard)
@Permissions(
  'gerenciar_estoque',
  'gerenciar_equipamentos',
  'criar_lista_compras',
)
export class EquipamentosController {
  constructor(private readonly equipamentosService: EquipamentosService) {}

  @Get()
  async listar(
    @Query('q') q?: string,
    @Query('statusId') statusId?: string,
    @Query('categoriaId') categoriaId?: string,
    @Query('podeComporKit') podeComporKit?: string,
  ) {
    return this.equipamentosService.listar({
      q,
      statusId: statusId ? Number(statusId) : undefined,
      categoriaId: categoriaId ? Number(categoriaId) : undefined,
      podeComporKit:
        podeComporKit === 'true'
          ? true
          : podeComporKit === 'false'
            ? false
            : undefined,
    });
  }

  @Get('lookups')
  async lookups() {
    return this.equipamentosService.lookups();
  }

  // --- Sub-rotas de Lookups ---

  @Get('lookups/categorias')
  async listarCategorias() {
    return this.equipamentosService.listarCategorias();
  }
  @Post('lookups/categorias')
  @Permissions('gerenciar_catalogo')
  async criarCategoria(
    @Body() dto: { nome: string; descricao?: string; ordem?: number },
  ) {
    return this.equipamentosService.criarCategoria(dto);
  }
  @Put('lookups/categorias/:id')
  @Permissions('gerenciar_catalogo')
  async atualizarCategoria(
    @Param('id') id: string,
    @Body() dto: {
      nome?: string;
      descricao?: string;
      ordem?: number;
      ativo?: boolean;
    },
  ) {
    return this.equipamentosService.atualizarCategoria(Number(id), dto);
  }
  @Delete('lookups/categorias/:id')
  @Permissions('gerenciar_catalogo')
  async desativarCategoria(@Param('id') id: string) {
    return this.equipamentosService.desativarCategoria(Number(id));
  }

  @Get('lookups/subcategorias')
  async listarSubcategorias() {
    return this.equipamentosService.listarSubcategorias();
  }
  @Post('lookups/subcategorias')
  @Permissions('gerenciar_catalogo')
  async criarSubcategoria(
    @Body() dto: {
      nome: string;
      categoriaId: number;
      descricao?: string;
      ordem?: number;
    },
  ) {
    return this.equipamentosService.criarSubcategoria(dto);
  }
  @Put('lookups/subcategorias/:id')
  @Permissions('gerenciar_catalogo')
  async atualizarSubcategoria(
    @Param('id') id: string,
    @Body() dto: {
      nome?: string;
      descricao?: string;
      ordem?: number;
      ativo?: boolean;
    },
  ) {
    return this.equipamentosService.atualizarSubcategoria(Number(id), dto);
  }
  @Delete('lookups/subcategorias/:id')
  @Permissions('gerenciar_catalogo')
  async desativarSubcategoria(@Param('id') id: string) {
    return this.equipamentosService.desativarSubcategoria(Number(id));
  }

  @Get('lookups/fabricantes')
  async listarFabricante() {
    return this.equipamentosService.listarFabricante();
  }
  @Post('lookups/fabricantes')
  @Permissions('gerenciar_catalogo')
  async criarMarca(@Body() dto: { nome: string; ordem?: number }) {
    return this.equipamentosService.criarMarca(dto);
  }
  @Put('lookups/fabricantes/:id')
  @Permissions('gerenciar_catalogo')
  async atualizarMarca(
    @Param('id') id: string,
    @Body() dto: { nome?: string; ordem?: number; ativo?: boolean },
  ) {
    return this.equipamentosService.atualizarMarca(Number(id), dto);
  }
  @Delete('lookups/fabricantes/:id')
  @Permissions('gerenciar_catalogo')
  async desativarMarca(@Param('id') id: string) {
    return this.equipamentosService.desativarMarca(Number(id));
  }

  @Get('lookups/revendedores')
  async listarRevendedores() {
    return this.equipamentosService.listarRevendedores();
  }
  @Post('lookups/revendedores')
  @Permissions('gerenciar_catalogo')
  async criarRevendedor(
    @Body() dto: {
      nome: string;
      cnpj?: string;
      telefone?: string;
      email?: string;
    },
  ) {
    return this.equipamentosService.criarRevendedor(dto);
  }
  @Put('lookups/revendedores/:id')
  @Permissions('gerenciar_catalogo')
  async atualizarRevendedor(
    @Param('id') id: string,
    @Body() dto: {
      nome?: string;
      cnpj?: string;
      telefone?: string;
      email?: string;
      ativo?: boolean;
    },
  ) {
    return this.equipamentosService.atualizarRevendedor(Number(id), dto);
  }
  @Delete('lookups/revendedores/:id')
  @Permissions('gerenciar_catalogo')
  async desativarRevendedor(@Param('id') id: string) {
    return this.equipamentosService.desativarRevendedor(Number(id));
  }

  @Get('lookups/status')
  async listarStatus() {
    return this.equipamentosService.listarStatus();
  }
  @Post('lookups/status')
  @Permissions('gerenciar_catalogo')
  async criarStatus(@Body() dto: { nome: string; ordem?: number }) {
    return this.equipamentosService.criarStatus(dto);
  }
  @Put('lookups/status/:id')
  @Permissions('gerenciar_catalogo')
  async atualizarStatus(
    @Param('id') id: string,
    @Body() dto: { nome?: string; ordem?: number; ativo?: boolean },
  ) {
    return this.equipamentosService.atualizarStatus(Number(id), dto);
  }
  @Delete('lookups/status/:id')
  @Permissions('gerenciar_catalogo')
  async desativarStatus(@Param('id') id: string) {
    return this.equipamentosService.desativarStatus(Number(id));
  }

  @Get('lookups/estados-conservacao')
  async listarEstadosConservacao() {
    return this.equipamentosService.listarEstadosConservacao();
  }
  @Post('lookups/estados-conservacao')
  @Permissions('gerenciar_catalogo')
  async criarEstadoConservacao(@Body() dto: { nome: string; ordem?: number }) {
    return this.equipamentosService.criarEstadoConservacao(dto);
  }
  @Put('lookups/estados-conservacao/:id')
  @Permissions('gerenciar_catalogo')
  async atualizarEstadoConservacao(
    @Param('id') id: string,
    @Body() dto: { nome?: string; ordem?: number; ativo?: boolean },
  ) {
    return this.equipamentosService.atualizarEstadoConservacao(Number(id), dto);
  }
  @Delete('lookups/estados-conservacao/:id')
  @Permissions('gerenciar_catalogo')
  async desativarEstadoConservacao(@Param('id') id: string) {
    return this.equipamentosService.desativarEstadoConservacao(Number(id));
  }

  @Get('lookups/tipos-manutencao')
  async listarTiposManutencao() {
    return this.equipamentosService.listarTiposManutencao();
  }
  @Post('lookups/tipos-manutencao')
  @Permissions('gerenciar_catalogo')
  async criarTipoManutencao(@Body() dto: { nome: string; ordem?: number }) {
    return this.equipamentosService.criarTipoManutencao(dto);
  }
  @Put('lookups/tipos-manutencao/:id')
  @Permissions('gerenciar_catalogo')
  async atualizarTipoManutencao(
    @Param('id') id: string,
    @Body() dto: { nome?: string; ordem?: number; ativo?: boolean },
  ) {
    return this.equipamentosService.atualizarTipoManutencao(Number(id), dto);
  }
  @Delete('lookups/tipos-manutencao/:id')
  @Permissions('gerenciar_catalogo')
  async desativarTipoManutencao(@Param('id') id: string) {
    return this.equipamentosService.desativarTipoManutencao(Number(id));
  }

  // --- Unidades de Medida ---

  @Get('lookups/unidades-medida')
  async listarUnidadesMedida() {
    return this.equipamentosService.listarUnidadesMedida();
  }
  @Post('lookups/unidades-medida')
  @Permissions('gerenciar_catalogo')
  async criarUnidadeMedida(@Body() dto: { nome: string; ordem?: number }) {
    return this.equipamentosService.criarUnidadeMedida(dto);
  }
  @Put('lookups/unidades-medida/:id')
  @Permissions('gerenciar_catalogo')
  async atualizarUnidadeMedida(
    @Param('id') id: string,
    @Body() dto: { nome?: string; ativo?: boolean; ordem?: number },
  ) {
    return this.equipamentosService.atualizarUnidadeMedida(Number(id), dto);
  }
  @Delete('lookups/unidades-medida/:id')
  @Permissions('gerenciar_catalogo')
  async desativarUnidadeMedida(@Param('id') id: string) {
    return this.equipamentosService.desativarUnidadeMedida(Number(id));
  }

  // --- Rotas Principais ---

  @Get('proximo-codigo')
  @Permissions('gerenciar_equipamentos')
  proximoCodigo() {
    return this.equipamentosService.proximoCodigo();
  }

  @Get('patrimonios-disponiveis')
  @Permissions('gerenciar_equipamentos')
  patrimoniosDisponiveis() {
    return this.equipamentosService.patrimoniosDisponiveis();
  }

  @Get(':id')
  async detalhar(@Param('id') id: string) {
    return this.equipamentosService.detalhar(Number(id));
  }

  @Post()
  @Permissions('gerenciar_equipamentos')
  async criar(@Body() dto: EquipamentoCriarInput) {
    return this.equipamentosService.criar(dto);
  }

  @Put(':id')
  @Permissions('gerenciar_equipamentos')
  async atualizar(
    @Param('id') id: string,
    @Body() dto: EquipamentoAtualizarInput,
  ) {
    return this.equipamentosService.atualizar(Number(id), dto);
  }

  @Delete(':id')
  @Permissions('gerenciar_equipamentos')
  async excluir(@Param('id') id: string) {
    return this.equipamentosService.excluir(Number(id));
  }
}
