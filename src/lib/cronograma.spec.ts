import {
  calcularCronograma,
  decorarAtividades,
  diferencaEmDias,
  janelaEtapa,
} from './cronograma.js';

function execucao(
  status: string,
  dataInicio: string | null = null,
  dataConclusao: string | null = null,
) {
  return {
    status,
    dataInicio: dataInicio ? new Date(dataInicio) : null,
    dataConclusao: dataConclusao ? new Date(dataConclusao) : null,
  };
}

describe('cronograma', () => {
  describe('diferencaEmDias', () => {
    it('conta dias de calendário ignorando horas', () => {
      expect(
        diferencaEmDias(
          new Date('2026-12-03T23:00:00Z'),
          new Date('2026-12-01T01:00:00Z'),
        ),
      ).toBe(2);
    });
  });

  describe('calcularCronograma', () => {
    it('sem previsão retorna SEM_PREVISAO', () => {
      const res = calcularCronograma(null, []);
      expect(res.situacao).toBe('SEM_PREVISAO');
      expect(res.diasAtraso).toBeNull();
      expect(res.diasAdiantamento).toBeNull();
    });

    it('conclusão no prazo retorna CONCLUIDA_NO_PRAZO', () => {
      const res = calcularCronograma(
        new Date('2026-12-01'),
        [execucao('CONCLUIDA', '2026-11-20', '2026-12-01')],
      );
      expect(res.situacao).toBe('CONCLUIDA_NO_PRAZO');
      expect(res.dataConclusao).toEqual(new Date('2026-12-01'));
    });

    it('conclusão depois do prazo calcula atraso', () => {
      const res = calcularCronograma(
        new Date('2026-12-01'),
        [execucao('CONCLUIDA', '2026-11-20', '2026-12-04')],
      );
      expect(res.situacao).toBe('CONCLUIDA_ATRASADA');
      expect(res.diasAtraso).toBe(3);
      expect(res.diasAdiantamento).toBeNull();
    });

    it('conclusão antes do prazo calcula adiantamento', () => {
      const res = calcularCronograma(
        new Date('2026-12-10'),
        [execucao('CONCLUIDA', '2026-11-20', '2026-12-07')],
      );
      expect(res.situacao).toBe('CONCLUIDA_ADIANTADA');
      expect(res.diasAdiantamento).toBe(3);
      expect(res.diasAtraso).toBeNull();
    });

    it('considera a última conclusão entre várias execuções', () => {
      const res = calcularCronograma(new Date('2026-12-01'), [
        execucao('CONCLUIDA', '2026-11-20', '2026-11-28'),
        execucao('CONCLUIDA', '2026-11-25', '2026-12-05'),
      ]);
      expect(res.situacao).toBe('CONCLUIDA_ATRASADA');
      expect(res.diasAtraso).toBe(4);
    });

    it('não concluída após o prazo fica ATRASADA', () => {
      const res = calcularCronograma(
        new Date('2026-12-01'),
        [execucao('EM_ANDAMENTO', '2026-11-25')],
        new Date('2026-12-04T12:00:00Z'),
      );
      expect(res.situacao).toBe('ATRASADA');
      expect(res.diasAtraso).toBe(3);
    });

    it('não concluída dentro do prazo fica EM_DIA', () => {
      const res = calcularCronograma(
        new Date('2026-12-10'),
        [execucao('EM_ANDAMENTO', '2026-11-25')],
        new Date('2026-12-04T12:00:00Z'),
      );
      expect(res.situacao).toBe('EM_DIA');
    });
  });

  describe('janelaEtapa', () => {
    it('retorna null quando não há datas', () => {
      expect(janelaEtapa([{ dataPrevista: null }])).toEqual({
        inicio: null,
        fim: null,
      });
    });

    it('retorna menor e maior data', () => {
      const res = janelaEtapa([
        { dataPrevista: new Date('2026-12-05') },
        { dataPrevista: null },
        { dataPrevista: new Date('2026-11-30') },
      ]);
      expect(res.inicio).toEqual(new Date('2026-11-30'));
      expect(res.fim).toEqual(new Date('2026-12-05'));
    });
  });

  describe('decorarAtividades', () => {
    it('acrescenta o bloco cronograma a cada atividade', () => {
      const res = decorarAtividades(
        [
          {
            id: 'a1',
            dataPrevista: new Date('2026-12-01'),
            execucoes: [execucao('CONCLUIDA', null, '2026-12-03')],
          },
        ],
        new Date('2026-12-05'),
      );
      expect(res[0].cronograma.situacao).toBe('CONCLUIDA_ATRASADA');
      expect(res[0].cronograma.diasAtraso).toBe(2);
    });
  });
});
