/**
 * Calendário Wissen: feriados, férias e dias em que a loja não abre.
 *
 * Quem decide é o banco. `calendario_da_loja` devolve um dia por linha (abre?
 * por que não?) e `situacao_da_loja` é exatamente o que a Júlia lê no
 * atendimento. A tela só desenha o que os dois devolvem -- assim o lojista vê
 * no calendário o mesmo que a Júlia vai usar com o cliente.
 *
 * Aqui ficam só:
 *  - os tipos das linhas;
 *  - contas de data em 'AAAA-MM-DD' (sem fuso: um dia é um dia);
 *  - ícones e textos da tela;
 *  - a conferência antes de gravar (o banco confere de novo);
 *  - uma cópia dos feriados e do cálculo de cada dia, usada SÓ na demonstração
 *    do painel, onde não existe banco. Na loja de verdade ela não decide nada.
 *
 * Regra de ouro (igual à do banco): o calendário só FECHA dias. Ele nunca abre
 * um dia em que o horário da semana já não abre -- a loja que não abre sábado
 * continua sem abrir sábado.
 */

export type TipoDaRegra = 'ferias' | 'feriado' | 'feriado_estendido' | 'fechado' | 'aberto'
export type TipoDoFeriado = 'feriado' | 'facultativo' | 'comemorativa'
export type MotivoDoDia = 'ferias' | 'feriado' | 'feriado_estendido' | 'fechado' | 'semanal'

/** Uma linha de `loja_calendario`: o que a loja marcou. */
export interface RegraDoCalendario {
  id: string
  tenant_id: string
  tipo: TipoDaRegra
  data_inicio: string
  data_fim: string
  nome: string | null
  criado_em?: string
}

/** Uma linha de `calendario_da_loja`: como fica cada dia. */
export interface DiaDoCalendario {
  data: string
  /** 0 = segunda ... 6 = domingo (igual ao horário da semana). */
  dia_semana: number
  semanal_aberto: boolean
  abre: string | null
  fecha: string | null
  feriado_codigo: string | null
  feriado_nome: string | null
  feriado_tipo: TipoDoFeriado | null
  /** Feriado nacional: vem fechado se a loja não marcar que abre. */
  feriado_fecha: boolean
  regra_id: string | null
  regra_tipo: Exclude<TipoDaRegra, 'aberto'> | null
  regra_nome: string | null
  regra_inicio: string | null
  regra_fim: string | null
  aberto_no_feriado: boolean
  atende: boolean
  motivo: MotivoDoDia | null
  motivo_nome: string | null
}

/** O que `situacao_da_loja` devolve (só os campos que a tela usa). */
export interface SituacaoDaLoja {
  hoje?: string
  aberta_agora?: boolean
  aberta_pelo_horario_semanal?: boolean
  fechada_pelo_calendario?: boolean
  motivo?: MotivoDoDia | null
  motivo_nome?: string | null
  fecha_hoje_as?: string | null
  volta_em?: string | null
  volta_texto?: string | null
  frase_cliente?: string | null
  erro?: string
  sem_loja?: boolean
}

export interface NovaRegra {
  tipo: TipoDaRegra
  data_inicio: string
  data_fim: string
  nome: string | null
}

// --- Datas ------------------------------------------------------------------

const UM_DIA = 86_400_000

export const FUSO_PADRAO = 'America/Sao_Paulo'

export function montaDia(ano: number, mes: number, dia: number): string {
  return `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

/** 'AAAA-MM-DD' de um dia que existe (31/02 não passa). */
export function ehDia(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false
  const [a, m, d] = valor.split('-').map(Number)
  const data = new Date(Date.UTC(a, m - 1, d))
  return data.getUTCFullYear() === a && data.getUTCMonth() === m - 1 && data.getUTCDate() === d
}

function emMs(dia: string) {
  const [a, m, d] = dia.split('-').map(Number)
  return Date.UTC(a, m - 1, d)
}

function deMs(ms: number) {
  const data = new Date(ms)
  return montaDia(data.getUTCFullYear(), data.getUTCMonth() + 1, data.getUTCDate())
}

export const somaDias = (dia: string, n: number) => deMs(emMs(dia) + n * UM_DIA)
export const diasEntre = (de: string, ate: string) => Math.round((emMs(ate) - emMs(de)) / UM_DIA)
/** 0 = segunda ... 6 = domingo, igual ao banco e ao horário da semana. */
export const diaDaSemana = (dia: string) => (new Date(emMs(dia)).getUTCDay() + 6) % 7
export const anoDe = (dia: string) => Number(dia.slice(0, 4))
export const mesDe = (dia: string) => Number(dia.slice(5, 7))
export const diasNoMes = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate()

function partesNoFuso(fuso: string, agora: Date) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: fuso,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(agora)
  const v = (tipo: string) => Number(partes.find((p) => p.type === tipo)?.value)
  return { dia: montaDia(v('year'), v('month'), v('day')), hora: `${String(v('hour') % 24).padStart(2, '0')}:${String(v('minute')).padStart(2, '0')}` }
}

/** O dia e a hora de agora no fuso da loja -- o mesmo fuso que o banco usa. */
export function agoraNoFuso(fuso: string | null | undefined, agora = new Date()): { dia: string; hora: string } {
  for (const tz of [fuso, FUSO_PADRAO]) {
    if (!tz) continue
    try {
      const p = partesNoFuso(tz, agora)
      if (ehDia(p.dia)) return p
    } catch {
      /* fuso inválido: tenta o próximo */
    }
  }
  return {
    dia: montaDia(agora.getFullYear(), agora.getMonth() + 1, agora.getDate()),
    hora: `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`,
  }
}

/** O deslocamento do fuso naquele dia ('-03:00'), para perguntar ao banco sobre um instante. */
export function deslocamentoDoFuso(fuso: string | null | undefined, dia: string): string {
  try {
    const partes = new Intl.DateTimeFormat('en-US', {
      timeZone: fuso || FUSO_PADRAO,
      timeZoneName: 'longOffset',
    }).formatToParts(new Date(`${dia}T15:00:00Z`))
    const nome = partes.find((p) => p.type === 'timeZoneName')?.value ?? ''
    if (nome === 'GMT') return '+00:00'
    const m = /GMT([+-])(\d{1,2})(?::?(\d{2}))?/.exec(nome)
    if (m) return `${m[1]}${m[2].padStart(2, '0')}:${m[3] ?? '00'}`
  } catch {
    /* navegador sem longOffset: fica o de Brasília */
  }
  return '-03:00'
}

// --- Textos -----------------------------------------------------------------

export const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
] as const
export const DIAS_CURTOS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'] as const
export const DIAS_LONGOS = [
  'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo',
] as const
/** No plural, para "a loja não abre aos domingos". */
export const DIAS_NO_PLURAL = [
  'às segundas', 'às terças', 'às quartas', 'às quintas', 'às sextas', 'aos sábados', 'aos domingos',
] as const

export const ddmm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
export const diaCurto = (dia: string) => `${DIAS_CURTOS[diaDaSemana(dia)]}, ${ddmm(dia)}`

export function diaPorExtenso(dia: string, comAno = false) {
  const texto = `${DIAS_LONGOS[diaDaSemana(dia)]}, ${Number(dia.slice(8, 10))} de ${MESES[mesDe(dia) - 1]}`
  return comAno ? `${texto} de ${anoDe(dia)}` : texto
}

export function periodo(de: string, ate: string) {
  return de === ate ? diaCurto(de) : `${diaCurto(de)} a ${diaCurto(ate)}`
}

export function quantosDias(de: string, ate: string) {
  const n = diasEntre(de, ate) + 1
  return n === 1 ? '1 dia' : `${n} dias`
}

/** '09:00' vira '9h' e '09:30' vira '9h30' -- como se fala no WhatsApp. */
export function hora(valor: string | null | undefined) {
  if (!valor || !/^\d{1,2}:\d{2}/.test(valor)) return ''
  const [h, m] = valor.split(':')
  return m.slice(0, 2) === '00' ? `${Number(h)}h` : `${Number(h)}h${m.slice(0, 2)}`
}

export function horario(d: Pick<DiaDoCalendario, 'abre' | 'fecha'>) {
  return d.abre && d.fecha ? `das ${hora(d.abre)} às ${hora(d.fecha)}` : 'no horário normal'
}

// --- Ícones -----------------------------------------------------------------

export const ICONE_DO_FERIADO: Record<string, string> = {
  ano_novo: '🎆',
  carnaval: '🎭',
  sexta_santa: '✝️',
  pascoa: '🐣',
  tiradentes: '📜',
  trabalho: '🛠️',
  corpus_christi: '⛪',
  independencia: '🎖️',
  aparecida: '🙏',
  finados: '🕯️',
  republica: '🏛️',
  consciencia_negra: '✊🏾',
  vespera_natal: '✨',
  natal: '🎄',
  vespera_ano_novo: '🥂',
}

export const ICONE_DA_REGRA: Record<TipoDaRegra, string> = {
  ferias: '🏖️',
  feriado_estendido: '🎉',
  feriado: '📍',
  fechado: '🔒',
  aberto: '🔓',
}

export const iconeDoFeriado = (codigo: string | null | undefined) => (codigo ? ICONE_DO_FERIADO[codigo] ?? '📅' : null)

export function rotuloDaRegra(r: Pick<RegraDoCalendario, 'tipo' | 'nome'>, nomeDoBanco?: string | null): string {
  const nome = (r.nome ?? '').trim() || (nomeDoBanco ?? '').trim()
  switch (r.tipo) {
    case 'ferias':
      return 'Férias'
    case 'feriado_estendido':
      return nome ? `${nome} (prolongado)` : 'Feriado prolongado'
    case 'feriado':
      return nome || 'Feriado'
    case 'fechado':
      return 'Loja fechada'
    case 'aberto':
      return 'Abre no feriado'
  }
}

// --- Conferência antes de gravar ------------------------------------------

/** Igual ao banco (loja_calendario_periodo): a reserva do vendedor no n8n vale 62 dias. */
export const MAX_DIAS_POR_PERIODO = 60
/** Dias seguidos sem abrir (regras emendadas + fins de semana e feriados colados). */
const MAX_SEGUIDOS_SEM_ABRIR = MAX_DIAS_POR_PERIODO + 1

/**
 * Confere uma regra antes de gravar. Devolve a frase do problema, ou null.
 *
 * `fechadoSemRegra(dia)` diz se um dia já fica fechado sem nenhuma regra da
 * loja (horário da semana ou feriado nacional). Com ele, dois períodos que se
 * emendam por um fim de semana fechado contam como um fechamento só -- e um
 * fechamento seguido de mais de 61 dias passaria da reserva de 62 dias do
 * vendedor no n8n (o cliente ficaria sem consultor na volta).
 */
export function confereRegra(
  nova: NovaRegra,
  regras: RegraDoCalendario[],
  hoje: string,
  editandoId: string | null,
  fechadoSemRegra: (dia: string) => boolean,
): string | null {
  if (!['ferias', 'feriado', 'feriado_estendido', 'fechado', 'aberto'].includes(nova.tipo)) return 'Escolha o tipo.'
  if (!ehDia(nova.data_inicio) || !ehDia(nova.data_fim)) return 'Escolha as datas.'
  if (nova.data_fim < nova.data_inicio) return 'A data final precisa ser igual ou depois da inicial.'
  if (nova.data_fim < hoje) return 'Esse período já passou. Escolha datas de hoje em diante.'
  if (diasEntre(nova.data_inicio, nova.data_fim) + 1 > MAX_DIAS_POR_PERIODO) {
    return `Cada período pode ter no máximo ${MAX_DIAS_POR_PERIODO} dias.`
  }
  if (nova.tipo === 'aberto' && nova.data_fim !== nova.data_inicio) return 'Abrir no feriado vale para um dia só.'

  const nome = (nova.nome ?? '').trim()
  if (nome.length > 60) return 'O nome pode ter até 60 letras.'
  if (nova.tipo === 'feriado' && !nome) {
    return 'Dê um nome ao feriado (ex.: Aniversário da cidade). É o nome que aparece no calendário.'
  }
  if (nova.tipo === 'aberto') return null

  const outras = regras.filter((r) => r.tipo !== 'aberto' && r.id !== editandoId)
  const cruza = outras.find((r) => r.data_inicio <= nova.data_fim && r.data_fim >= nova.data_inicio)
  if (cruza) {
    return `Esse período cruza com “${rotuloDaRegra(cruza)}” (${periodo(cruza.data_inicio, cruza.data_fim)}). Ajuste as datas ou remova o outro antes.`
  }

  // Emenda com os vizinhos quando o vão entre eles é todo de dias que já ficam fechados.
  const vaoFechado = (de: string, ate: string) => {
    if (ate < de) return true
    if (diasEntre(de, ate) > 14) return false
    for (let dia = de; dia <= ate; dia = somaDias(dia, 1)) if (!fechadoSemRegra(dia)) return false
    return true
  }
  let ini = nova.data_inicio
  let fim = nova.data_fim
  for (let mudou = true; mudou; ) {
    mudou = false
    for (const r of outras) {
      if (r.data_fim < ini && r.data_inicio < ini && vaoFechado(somaDias(r.data_fim, 1), somaDias(ini, -1))) {
        ini = r.data_inicio
        mudou = true
      }
      if (r.data_inicio > fim && r.data_fim > fim && vaoFechado(somaDias(fim, 1), somaDias(r.data_inicio, -1))) {
        fim = r.data_fim
        mudou = true
      }
    }
  }
  // Os dias fechados sem regra colados nas pontas também entram na conta.
  for (let i = 0; i < 14 && fechadoSemRegra(somaDias(ini, -1)); i++) ini = somaDias(ini, -1)
  for (let i = 0; i < 14 && fechadoSemRegra(somaDias(fim, 1)); i++) fim = somaDias(fim, 1)
  // 61 dias seguidos ainda cabem na reserva de 62 dias, mesmo que o cliente
  // chame logo depois de a loja fechar na véspera (ex.: 60 dias de férias
  // começando na segunda, com o domingo antes já fechado).
  const seguidos = diasEntre(ini, fim) + 1
  if (seguidos > MAX_SEGUIDOS_SEM_ABRIR) {
    return `Contando os dias em que a loja já não abre (fim de semana, feriado) e os outros fechamentos colados, a loja ficaria ${seguidos} dias seguidos sem abrir (${ddmm(ini)} a ${ddmm(fim)}). O limite é de ${MAX_SEGUIDOS_SEM_ABRIR} dias seguidos, para a Júlia conseguir segurar o cliente até a volta. Encurte o período ou fale com a equipe Wissen.`
  }
  return null
}

/** O erro do banco em português de gente. */
export function traduzErroDoCalendario(mensagem: string | undefined | null): string {
  const m = mensagem ?? ''
  if (/loja_calendario_periodo/.test(m)) return `Cada período pode ter no máximo ${MAX_DIAS_POR_PERIODO} dias, e a data final não pode ser antes da inicial.`
  if (/loja_calendario_nome/.test(m)) return 'O nome pode ter de 1 a 60 letras.'
  if (/loja_calendario_aberto_um_dia/.test(m)) return 'Abrir no feriado vale para um dia só.'
  if (/row-level security|permission denied/i.test(m)) return 'Sem permissão para mudar o calendário desta loja.'
  return 'Não foi possível salvar agora. Confira a internet e tente de novo.'
}

// --- Fechamentos (blocos de dias sem atendimento) ----------------------------

export interface Fechamento {
  inicio: string
  fim: string
  motivo: Exclude<MotivoDoDia, 'semanal'>
  nome: string | null
  regraId: string | null
  icone: string
  /** O primeiro dia em que a loja abre depois do bloco. */
  volta: { dia: string; abre: string | null } | null
}

/** O dia fecha por causa do calendário (e não só pelo horário da semana)? */
export const fechadoPeloCalendario = (d: DiaDoCalendario) => !d.atende && d.motivo !== null && d.motivo !== 'semanal'

/**
 * Junta os dias seguidos fechados pelo calendário em blocos ("Natal",
 * "Férias de 24/12 a 06/01") e acha o dia da volta de cada um.
 * `dias` precisa estar em ordem e sem buracos.
 */
export function fechamentosDe(dias: DiaDoCalendario[], de: string, ate: string): Fechamento[] {
  const lista: Fechamento[] = []
  let atual: Fechamento | null = null
  const chave = (d: DiaDoCalendario) => `${d.motivo}|${d.regra_id ?? ''}|${d.regra_id ? '' : d.motivo_nome ?? ''}`
  let chaveAtual = ''

  for (let i = 0; i < dias.length; i++) {
    const d = dias[i]
    if (d.data < de) continue
    if (fechadoPeloCalendario(d)) {
      if (atual && chave(d) === chaveAtual && somaDias(atual.fim, 1) === d.data) {
        atual.fim = d.data
        continue
      }
      if (atual) lista.push(atual)
      if (d.data > ate) {
        atual = null
        break
      }
      chaveAtual = chave(d)
      atual = {
        inicio: d.regra_inicio && d.regra_inicio < d.data ? d.regra_inicio : d.data,
        fim: d.data,
        motivo: d.motivo as Fechamento['motivo'],
        nome: d.regra_tipo === 'ferias' ? null : d.motivo_nome ?? d.feriado_nome,
        regraId: d.regra_id,
        icone:
          d.regra_tipo === 'ferias'
            ? ICONE_DA_REGRA.ferias
            : d.regra_tipo === 'feriado_estendido'
              ? ICONE_DA_REGRA.feriado_estendido
              : d.regra_tipo === 'fechado'
                ? ICONE_DA_REGRA.fechado
                : iconeDoFeriado(d.feriado_codigo) ?? ICONE_DA_REGRA.feriado,
        volta: null,
      }
    } else if (atual) {
      lista.push(atual)
      atual = null
    } else if (d.data > ate) {
      break
    }
  }
  if (atual) lista.push(atual)

  for (const f of lista) {
    const depois = dias.find((d) => d.data > f.fim && d.atende)
    f.volta = depois ? { dia: depois.data, abre: depois.abre } : null
  }
  return lista
}

// --- Cópia do banco, só para a demonstração --------------------------------

export interface FeriadoNacional {
  data: string
  codigo: string
  nome: string
  tipo: TipoDoFeriado
  fecha_por_padrao: boolean
}

/** Páscoa pelo algoritmo de Meeus/Butcher -- o mesmo de feriados_do_ano no banco. */
export function pascoa(ano: number): string {
  const a = ano % 19
  const b = Math.floor(ano / 100)
  const c = ano % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const l = (32 + 2 * e + 2 * Math.floor(c / 4) - h - (c % 4)) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  return montaDia(ano, Math.floor((h + l - 7 * m + 114) / 31), ((h + l - 7 * m + 114) % 31) + 1)
}

/** A mesma lista de public.feriados_do_ano (nacionais fecham; facultativos não). */
export function feriadosDoAno(ano: number): FeriadoNacional[] {
  if (ano < 2000 || ano > 2200) return []
  const p = pascoa(ano)
  const lista: FeriadoNacional[] = [
    { data: montaDia(ano, 1, 1), codigo: 'ano_novo', nome: 'Ano Novo', tipo: 'feriado', fecha_por_padrao: true },
    { data: somaDias(p, -48), codigo: 'carnaval', nome: 'Carnaval', tipo: 'facultativo', fecha_por_padrao: false },
    { data: somaDias(p, -47), codigo: 'carnaval', nome: 'Carnaval', tipo: 'facultativo', fecha_por_padrao: false },
    { data: somaDias(p, -2), codigo: 'sexta_santa', nome: 'Sexta-feira Santa', tipo: 'feriado', fecha_por_padrao: true },
    { data: p, codigo: 'pascoa', nome: 'Páscoa', tipo: 'comemorativa', fecha_por_padrao: false },
    { data: montaDia(ano, 4, 21), codigo: 'tiradentes', nome: 'Tiradentes', tipo: 'feriado', fecha_por_padrao: true },
    { data: montaDia(ano, 5, 1), codigo: 'trabalho', nome: 'Dia do Trabalho', tipo: 'feriado', fecha_por_padrao: true },
    { data: somaDias(p, 60), codigo: 'corpus_christi', nome: 'Corpus Christi', tipo: 'facultativo', fecha_por_padrao: false },
    { data: montaDia(ano, 9, 7), codigo: 'independencia', nome: 'Independência do Brasil', tipo: 'feriado', fecha_por_padrao: true },
    { data: montaDia(ano, 10, 12), codigo: 'aparecida', nome: 'Nossa Senhora Aparecida', tipo: 'feriado', fecha_por_padrao: true },
    { data: montaDia(ano, 11, 2), codigo: 'finados', nome: 'Finados', tipo: 'feriado', fecha_por_padrao: true },
    { data: montaDia(ano, 11, 15), codigo: 'republica', nome: 'Proclamação da República', tipo: 'feriado', fecha_por_padrao: true },
    { data: montaDia(ano, 11, 20), codigo: 'consciencia_negra', nome: 'Dia da Consciência Negra', tipo: 'feriado', fecha_por_padrao: true },
    { data: montaDia(ano, 12, 24), codigo: 'vespera_natal', nome: 'Véspera de Natal', tipo: 'facultativo', fecha_por_padrao: false },
    { data: montaDia(ano, 12, 25), codigo: 'natal', nome: 'Natal', tipo: 'feriado', fecha_por_padrao: true },
    { data: montaDia(ano, 12, 31), codigo: 'vespera_ano_novo', nome: 'Véspera de Ano Novo', tipo: 'facultativo', fecha_por_padrao: false },
  ]
  // Consciência Negra é feriado nacional desde 2024 (Lei 14.759/2023).
  return lista.filter((f) => f.codigo !== 'consciencia_negra' || ano >= 2024).sort((x, y) => (x.data < y.data ? -1 : 1))
}

interface DiaDaSemanaBruto {
  aberto: boolean
  abre: string | null
  fecha: string | null
}

/** Lê stores.business_hours como o banco lê (sem semana cadastrada = aberto todo dia). */
export function semanaDoBanco(businessHours: unknown): (dow: number) => DiaDaSemanaBruto {
  const lista = Array.isArray(businessHours) ? (businessHours as unknown[]) : []
  if (!lista.length) return () => ({ aberto: true, abre: null, fecha: null })
  return (dow) => {
    const item = lista.find(
      (e) => e && typeof e === 'object' && /^\d+$/.test(String((e as { dia?: unknown }).dia)) && Number((e as { dia?: unknown }).dia) === dow,
    ) as { aberto?: unknown; abre?: unknown; fecha?: unknown } | undefined
    const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
    return {
      aberto: item ? item.aberto === true || item.aberto === 'true' : false,
      abre: item ? texto(item.abre) : null,
      fecha: item ? texto(item.fecha) : null,
    }
  }
}

const PRIORIDADE: Record<string, number> = { ferias: 1, feriado_estendido: 2, feriado: 3, fechado: 4 }

/** A mesma conta de public.calendario_da_loja, para a demonstração (sem banco). */
export function calendarioLocal(businessHours: unknown, regras: RegraDoCalendario[], de: string, ate: string): DiaDoCalendario[] {
  if (!ehDia(de) || !ehDia(ate) || ate < de) return []
  const fim = diasEntre(de, ate) > 400 ? somaDias(de, 400) : ate
  const semana = semanaDoBanco(businessHours)
  const feriados = new Map<string, FeriadoNacional>()
  const anos = new Map<number, FeriadoNacional[]>()
  const doAno = (ano: number) => {
    if (!anos.has(ano)) anos.set(ano, feriadosDoAno(ano))
    return anos.get(ano) as FeriadoNacional[]
  }
  for (let ano = anoDe(de); ano <= anoDe(fim); ano++) {
    for (const f of doAno(ano)) {
      const atual = feriados.get(f.data)
      const melhor =
        !atual ||
        (f.fecha_por_padrao && !atual.fecha_por_padrao) ||
        (f.fecha_por_padrao === atual.fecha_por_padrao && f.tipo === 'feriado' && atual.tipo !== 'feriado')
      if (melhor) feriados.set(f.data, f)
    }
  }
  const criado = (r: RegraDoCalendario) => r.criado_em ?? (r as { created_at?: string }).created_at ?? ''
  const fechamentos = regras
    .filter((r) => r.tipo !== 'aberto')
    .sort((a, b) => (PRIORIDADE[a.tipo] ?? 9) - (PRIORIDADE[b.tipo] ?? 9) || (criado(a) < criado(b) ? 1 : -1))
  const aberturas = regras.filter((r) => r.tipo === 'aberto')

  const nomeEfetivo = (r: RegraDoCalendario, dia: string) => {
    const proprio = (r.nome ?? '').trim()
    if (proprio) return proprio
    if (r.tipo === 'ferias' || r.tipo === 'fechado') return null
    const dentro = [...doAno(anoDe(r.data_inicio)), ...(anoDe(r.data_fim) !== anoDe(r.data_inicio) ? doAno(anoDe(r.data_fim)) : [])]
      .filter((f) => f.data >= r.data_inicio && f.data <= r.data_fim && f.tipo !== 'comemorativa')
      .sort(
        (x, y) =>
          Number(y.fecha_por_padrao) - Number(x.fecha_por_padrao) ||
          Number(y.data === dia) - Number(x.data === dia) ||
          (x.data < y.data ? -1 : 1),
      )
    return dentro[0]?.nome ?? null
  }

  const dias: DiaDoCalendario[] = []
  for (let dia = de; dia <= fim; dia = somaDias(dia, 1)) {
    const dow = diaDaSemana(dia)
    const sem = semana(dow)
    const fer = feriados.get(dia) ?? null
    const reg = fechamentos.find((r) => dia >= r.data_inicio && dia <= r.data_fim) ?? null
    const abr = aberturas.find((r) => dia >= r.data_inicio && dia <= r.data_fim) ?? null
    const cal = Boolean(reg) || (Boolean(fer?.fecha_por_padrao) && !abr)
    const nomeReg = reg ? nomeEfetivo(reg, dia) : null
    dias.push({
      data: dia,
      dia_semana: dow,
      semanal_aberto: sem.aberto,
      abre: sem.abre,
      fecha: sem.fecha,
      feriado_codigo: fer?.codigo ?? null,
      feriado_nome: fer?.nome ?? null,
      feriado_tipo: fer?.tipo ?? null,
      feriado_fecha: Boolean(fer?.fecha_por_padrao),
      regra_id: reg?.id ?? null,
      regra_tipo: (reg?.tipo as DiaDoCalendario['regra_tipo']) ?? null,
      regra_nome: nomeReg,
      regra_inicio: reg?.data_inicio ?? null,
      regra_fim: reg?.data_fim ?? null,
      aberto_no_feriado: Boolean(abr),
      atende: sem.aberto && !cal,
      motivo: reg ? (reg.tipo as MotivoDoDia) : cal ? 'feriado' : !sem.aberto ? 'semanal' : null,
      motivo_nome: reg ? nomeReg : cal ? fer?.nome ?? null : null,
    })
  }
  return dias
}

/** Um resumo da situação de agora, para a demonstração (na loja de verdade quem responde é o banco). */
export function situacaoLocal(dias: DiaDoCalendario[], agora: { dia: string; hora: string }): SituacaoDaLoja {
  const hoje = dias.find((d) => d.data === agora.dia)
  if (!hoje) return { erro: 'sem dados' }
  const dentroDoHorario = hoje.atende && (!hoje.abre || !hoje.fecha || (agora.hora >= hoje.abre && agora.hora < hoje.fecha))
  const fechadaCal = fechadoPeloCalendario(hoje)
  let volta: DiaDoCalendario | undefined
  if (!dentroDoHorario) {
    volta = hoje.atende && hoje.abre && agora.hora < hoje.abre ? hoje : dias.find((d) => d.data > agora.dia && d.atende)
  }
  const voltaTexto = volta
    ? `${volta.data === agora.dia ? 'hoje, ' : volta.data === somaDias(agora.dia, 1) ? 'amanhã, ' : ''}${DIAS_LONGOS[volta.dia_semana]} (${ddmm(volta.data)})${volta.abre ? `, às ${hora(volta.abre)}` : ''}`
    : null
  const motivoTexto =
    hoje.motivo === 'ferias'
      ? 'A loja está de férias'
      : hoje.motivo === 'feriado_estendido'
        ? 'A loja está fechada por causa do feriado prolongado'
        : hoje.motivo === 'feriado' && (hoje.motivo_nome === 'Natal' || hoje.motivo_nome === 'Ano Novo' || hoje.motivo_nome === 'Carnaval')
          ? `Hoje a loja não abre por causa do ${hoje.motivo_nome}`
          : hoje.motivo === 'feriado'
            ? 'Hoje a loja não abre por causa do feriado'
            : 'Hoje a loja não abre'
  return {
    hoje: agora.dia,
    aberta_agora: dentroDoHorario,
    aberta_pelo_horario_semanal: hoje.semanal_aberto,
    fechada_pelo_calendario: fechadaCal,
    motivo: fechadaCal ? hoje.motivo : null,
    motivo_nome: fechadaCal && hoje.motivo !== 'ferias' && hoje.motivo !== 'fechado' ? hoje.motivo_nome : null,
    fecha_hoje_as: dentroDoHorario ? hora(hoje.fecha) || null : null,
    volta_em: volta ? `${volta.data}T${volta.abre ?? '00:00'}` : null,
    volta_texto: voltaTexto,
    frase_cliente: fechadaCal
      ? `${motivoTexto}, mas um especialista assume a sua conversa assim que voltarmos${voltaTexto ? `, ${voltaTexto}` : ''}.`
      : null,
  }
}
