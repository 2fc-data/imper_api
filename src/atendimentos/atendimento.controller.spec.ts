import { Test, type TestingModule } from '@nestjs/testing';
import { AtendimentoController } from './atendimento.controller.js';
import { AtendimentoService } from './atendimento.service.js';

const mockService = {
  listar: vi.fn(),
  detalhar: vi.fn(),
  criar: vi.fn(),
  atualizar: vi.fn(),
  atualizarStatus: vi.fn(),
  encaminharParaOrcamento: vi.fn(),
  listarLogs: vi.fn(),
  criarLog: vi.fn(),
};

describe('AtendimentoController', () => {
  let controller: AtendimentoController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AtendimentoController],
      providers: [{ provide: AtendimentoService, useValue: mockService }],
    }).compile();

    controller = module.get<AtendimentoController>(AtendimentoController);
    vi.clearAllMocks();
  });

  describe('listar', () => {
    it('should return paginated atendimentos', async () => {
      const result = { itens: [{ id: 1 }], count: 1 };
      mockService.listar.mockResolvedValue(result);
      const response = await controller.listar();
      expect(response).toEqual(result);
      expect(mockService.listar).toHaveBeenCalledWith({
        q: undefined,
        status: undefined,
        criadoDe: undefined,
        criadoAte: undefined,
        atualizadoDe: undefined,
        atualizadoAte: undefined,
      });
    });

    it('should pass filters to service', async () => {
      mockService.listar.mockResolvedValue({ itens: [], count: 0 });
      await controller.listar(
        'teste',
        'NOVO',
        '2026-01-01',
        '2026-12-31',
        undefined,
        undefined,
      );
      expect(mockService.listar).toHaveBeenCalledWith({
        q: 'teste',
        status: 'NOVO',
        criadoDe: '2026-01-01',
        criadoAte: '2026-12-31',
        atualizadoDe: undefined,
        atualizadoAte: undefined,
      });
    });
  });

  describe('detalhar', () => {
    it('should return atendimento by id', async () => {
      const item = { id: 1, canal: 'LOJA' };
      mockService.detalhar.mockResolvedValue(item);
      const result = await controller.detalhar('1');
      expect(result).toEqual(item);
      expect(mockService.detalhar).toHaveBeenCalledWith(1);
    });
  });

  describe('criar', () => {
    it('should create a new atendimento and set atendenteId from authenticated user', async () => {
      const dto = { canal: 'LOJA' as const };
      const created = { id: 1, ...dto, status: 'NOVO', atendenteId: 7 };
      mockService.criar.mockResolvedValue(created);
      const req = { user: { id: 7 } } as any;
      const result = await controller.criar(dto, req);
      expect(result).toEqual(created);
      expect(mockService.criar).toHaveBeenCalledWith({
        ...dto,
        atendenteId: 7,
      });
    });

    it('should keep explicit atendenteId from body when provided', async () => {
      const dto = { canal: 'LOJA' as const, atendenteId: 9 };
      mockService.criar.mockResolvedValue({ id: 1, ...dto });
      const req = { user: { id: 7 } } as any;
      await controller.criar(dto, req);
      expect(mockService.criar).toHaveBeenCalledWith({
        ...dto,
        atendenteId: 9,
      });
    });

    it('should pass visitaSolicitada to service', async () => {
      const dto = { canal: 'LOJA' as const, visitaSolicitada: true };
      mockService.criar.mockResolvedValue({ id: 1, ...dto });
      const req = { user: { id: 7 } } as any;
      await controller.criar(dto, req);
      expect(mockService.criar).toHaveBeenCalledWith({
        ...dto,
        atendenteId: 7,
      });
    });
  });

  describe('atualizarStatus', () => {
    it('should update status of an atendimento', async () => {
      mockService.atualizarStatus.mockResolvedValue({
        id: 1,
        status: 'EM_ANDAMENTO',
      });
      const req = { user: { id: 7 } } as any;
      const result = await controller.atualizarStatus('1', 'EM_ANDAMENTO', req);
      expect(result).toEqual({ id: 1, status: 'EM_ANDAMENTO' });
      expect(mockService.atualizarStatus).toHaveBeenCalledWith(
        1,
        'EM_ANDAMENTO',
        7,
        { ehAdmin: false },
      );
    });

    it('papel ADMINISTRATIVO em papeis ⇒ ehAdmin true', async () => {
      mockService.atualizarStatus.mockResolvedValue({ id: 1 });
      const req = { user: { id: 7, papeis: ['ADMINISTRATIVO'] } } as any;
      await controller.atualizarStatus('1', 'NOVO', req);
      expect(mockService.atualizarStatus).toHaveBeenCalledWith(1, 'NOVO', 7, {
        ehAdmin: true,
      });
    });

    it('papel legado ADMIN ⇒ ehAdmin true', async () => {
      mockService.atualizarStatus.mockResolvedValue({ id: 1 });
      const req = { user: { id: 7, papel: 'ADMIN' } } as any;
      await controller.atualizarStatus('1', 'NOVO', req);
      expect(mockService.atualizarStatus).toHaveBeenCalledWith(1, 'NOVO', 7, {
        ehAdmin: true,
      });
    });
  });

  describe('listarLogs', () => {
    it('should return logs for an atendimento', async () => {
      const logs = [{ id: 1, atendimentoId: 1, tipo: 'TEXTO' }];
      mockService.listarLogs.mockResolvedValue(logs);
      const result = await controller.listarLogs('1');
      expect(result).toEqual(logs);
      expect(mockService.listarLogs).toHaveBeenCalledWith(1);
    });
  });

  describe('criarLog', () => {
    it('should create a log with atendente id', async () => {
      const dto = { descricao: 'Cliente ligou' };
      const created = { id: 1, atendimentoId: 1, ...dto, tipo: 'TEXTO' };
      mockService.criarLog.mockResolvedValue(created);
      const req = { user: { id: 9 } } as any;
      const result = await controller.criarLog('1', dto, req);
      expect(result).toEqual(created);
      expect(mockService.criarLog).toHaveBeenCalledWith(1, dto, 9);
    });
  });

  describe('atualizar', () => {
    it('should pass Number(id) and dto to service', async () => {
      const dto = { visitaSolicitada: true };
      const item = { id: 1, ...dto, proximasAcoes: [] };
      mockService.atualizar.mockResolvedValue(item);
      const result = await controller.atualizar('1', dto);
      expect(result).toEqual(item);
      expect(mockService.atualizar).toHaveBeenCalledWith(1, dto);
    });
  });

  describe('encaminhar-orcamento', () => {
    it('should pass Number(id) and req.user.id to service', async () => {
      const item = { id: 1, status: 'ORCAMENTAMENTO', proximasAcoes: [] };
      mockService.encaminharParaOrcamento.mockResolvedValue(item);
      const req = { user: { id: 7 } } as any;
      const result = await controller.encaminharParaOrcamento('1', req);
      expect(result).toEqual(item);
      expect(mockService.encaminharParaOrcamento).toHaveBeenCalledWith(1, 7);
    });
  });
});
