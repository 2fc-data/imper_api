const CALENDARIO = /^(\d{4}-\d{2}-\d{2})(?:T|$)/;

/**
 * Formata uma data como `dd/mm/aaaa` (ex.: `18/12/2026`).
 *
 * Aceita `Date` ou string ISO. Datas *date-only* (meia-noite UTC — a
 * serialização do Prisma para `@db.Date`) são lidas como calendário para não
 * deslocar um dia em fuso negativo. Retorna `—` para valores inválidos.
 */
export function formatarDataBR(valor: Date | string): string {
  const texto = typeof valor === 'string' ? valor.trim() : '';
  const calendario = texto ? CALENDARIO.exec(texto) : null;
  let ano: number;
  let mes: number;
  let dia: number;

  if (calendario) {
    [ano, mes, dia] = calendario[1].split('-').map(Number);
  } else {
    const data = typeof valor === 'string' ? new Date(valor) : valor;
    if (Number.isNaN(data.getTime())) return '—';
    // Meia-noite UTC ⇒ valor é uma data pura; fora disso, usa o fuso local.
    const utc =
      data.getUTCHours() === 0 &&
      data.getUTCMinutes() === 0 &&
      data.getUTCSeconds() === 0 &&
      data.getUTCMilliseconds() === 0;
    ano = utc ? data.getUTCFullYear() : data.getFullYear();
    mes = (utc ? data.getUTCMonth() : data.getMonth()) + 1;
    dia = utc ? data.getUTCDate() : data.getDate();
  }

  return `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}`;
}

export function normalize(str: string) {
  return str
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
