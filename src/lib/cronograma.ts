export type SituacaoCronograma =
  | 'SEM_PREVISAO'
  | 'CONCLUIDA_NO_PRAZO'
  | 'CONCLUIDA_ADIANTADA'
  | 'CONCLUIDA_ATRASADA'
  | 'EM_DIA'
  | 'ATRASADA';

export interface ExecucaoCronograma {
  status: string;
  dataInicio: Date | null;
  dataConclusao: Date | null;
}

export interface CronogramaAtividade {
  dataPrevista: Date | null;
  dataInicio: Date | null;
  dataConclusao: Date | null;
  diasAtraso: number | null;
  diasAdiantamento: number | null;
  situacao: SituacaoCronograma;
}

const MS_DIA = 24 * 60 * 60 * 1000;

function diaUtc(data: Date): number {
  return Date.UTC(
    data.getUTCFullYear(),
    data.getUTCMonth(),
    data.getUTCDate(),
  );
}

/** Diferença em dias de calendário (UTC) entre duas datas. */
export function diferencaEmDias(de: Date, para: Date): number {
  return Math.round((diaUtc(de) - diaUtc(para)) / MS_DIA);
}

/**
 * Calcula atraso/adiantamento de uma atividade a partir da data prevista
 * (cronograma) e das execuções reais.
 */
export function calcularCronograma(
  dataPrevista: Date | null,
  execucoes: ExecucaoCronograma[],
  agora: Date = new Date(),
): CronogramaAtividade {
  const datasInicio = execucoes
    .map((e) => e.dataInicio)
    .filter((d): d is Date => d instanceof Date);
  const datasConclusao = execucoes
    .filter((e) => e.status === 'CONCLUIDA')
    .map((e) => e.dataConclusao)
    .filter((d): d is Date => d instanceof Date);

  const dataInicio =
    datasInicio.length > 0
      ? new Date(Math.min(...datasInicio.map((d) => d.getTime())))
      : null;
  const dataConclusao =
    datasConclusao.length > 0
      ? new Date(Math.max(...datasConclusao.map((d) => d.getTime())))
      : null;

  const base: CronogramaAtividade = {
    dataPrevista,
    dataInicio,
    dataConclusao,
    diasAtraso: null,
    diasAdiantamento: null,
    situacao: 'SEM_PREVISAO',
  };

  if (!dataPrevista) return base;

  if (dataConclusao) {
    const diff = diferencaEmDias(dataConclusao, dataPrevista);
    if (diff > 0) {
      return {
        ...base,
        diasAtraso: diff,
        situacao: 'CONCLUIDA_ATRASADA',
      };
    }
    if (diff < 0) {
      return {
        ...base,
        diasAdiantamento: -diff,
        situacao: 'CONCLUIDA_ADIANTADA',
      };
    }
    return { ...base, situacao: 'CONCLUIDA_NO_PRAZO' };
  }

  const diff = diferencaEmDias(agora, dataPrevista);
  if (diff > 0) {
    return { ...base, diasAtraso: diff, situacao: 'ATRASADA' };
  }
  return { ...base, situacao: 'EM_DIA' };
}

export interface JanelaEtapa {
  inicio: Date | null;
  fim: Date | null;
}

/** Janela derivada de uma etapa: menor e maior dataPrevista das atividades. */
export function janelaEtapa(
  atividades: Array<{ dataPrevista: Date | null }>,
): JanelaEtapa {
  const datas = atividades
    .map((a) => a.dataPrevista)
    .filter((d): d is Date => d instanceof Date);
  if (!datas.length) return { inicio: null, fim: null };
  return {
    inicio: new Date(Math.min(...datas.map((d) => d.getTime()))),
    fim: new Date(Math.max(...datas.map((d) => d.getTime()))),
  };
}

/** Acrescenta o bloco `cronograma` calculado a cada atividade. */
export function decorarAtividades<
  T extends { dataPrevista: Date | null; execucoes: ExecucaoCronograma[] },
>(atividades: T[], agora: Date = new Date()): Array<T & { cronograma: CronogramaAtividade }> {
  return atividades.map((atividade) => ({
    ...atividade,
    cronograma: calcularCronograma(
      atividade.dataPrevista,
      atividade.execucoes,
      agora,
    ),
  }));
}
