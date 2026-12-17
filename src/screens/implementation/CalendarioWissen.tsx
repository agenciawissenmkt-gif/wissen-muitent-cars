import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTenant } from '../../core/tenant'
import {
  DIAS_LONGOS,
  DIAS_NO_PLURAL,
  ICONE_DA_REGRA,
  MAX_DIAS_POR_PERIODO,
  MESES,
  anoDe,
  confereRegra,
  ddmm,
  diaCurto,
  diaDaSemana,
  diaPorExtenso,
  diasEntre,
  diasNoMes,
  fechadoPeloCalendario,
  fechamentosDe,
  feriadosDoAno,
  hora,
  horario,
  iconeDoFeriado,
  mesDe,
  montaDia,
  periodo,
  quantosDias,
  rotuloDaRegra,
  semanaDoBanco,
  somaDias,
  type DiaDoCalendario,
  type Fechamento,
  type NovaRegra,
  type RegraDoCalendario,
  type SituacaoDaLoja,
  type TipoDaRegra,
} from '../../core/calendario'
import { Button, Spinner } from '../../ui/Button'
import { Modal } from '../../ui/Modal'
import { useToast } from '../../ui/Feedback'
import { WissenMark } from '../../ui/brand'
import { ChevronLeftIcon, ChevronRightIcon, PencilIcon, TrashIcon } from '../../ui/icons'
import { useCalendario } from './useCalendario'

// --- Como cada dia aparece -------------------------------------------------

type Tom = 'aberto' | 'facultativo' | 'semanal' | 'feriado' | 'ferias' | 'prolongado' | 'fechado' | 'abre'

interface Visual {
  tom: Tom
  icone: string | null
  rotulo: string | null
}

function visualDoDia(d: DiaDoCalendario): Visual {
  const iconeFeriado = iconeDoFeriado(d.feriado_codigo)
  switch (d.regra_tipo) {
    case 'ferias':
      return { tom: 'ferias', icone: iconeFeriado ?? ICONE_DA_REGRA.ferias, rotulo: 'Férias' }
    case 'feriado_estendido':
      return { tom: 'prolongado', icone: iconeFeriado ?? ICONE_DA_REGRA.feriado_estendido, rotulo: 'Prolongado' }
    case 'feriado':
      return { tom: 'feriado', icone: iconeFeriado ?? ICONE_DA_REGRA.feriado, rotulo: d.regra_nome ?? 'Feriado' }
    case 'fechado':
      return { tom: 'fechado', icone: ICONE_DA_REGRA.fechado, rotulo: 'Fechado' }
  }
  if (d.feriado_fecha && d.semanal_aberto) {
    return d.aberto_no_feriado
      ? { tom: 'abre', icone: iconeFeriado, rotulo: 'Abre' }
      : { tom: 'feriado', icone: iconeFeriado, rotulo: d.feriado_nome }
  }
  if (!d.semanal_aberto) return { tom: 'semanal', icone: iconeFeriado, rotulo: d.feriado_nome }
  if (d.feriado_tipo === 'facultativo') return { tom: 'facultativo', icone: iconeFeriado, rotulo: d.feriado_nome }
  return { tom: 'aberto', icone: iconeFeriado, rotulo: d.feriado_nome }
}

const TOM: Record<Tom, string> = {
  aberto: 'border-ink-100 bg-white text-ink-900 hover:border-brand-300 hover:bg-brand-50/50',
  facultativo: 'border-amber-200 bg-amber-50/50 text-ink-900 hover:border-amber-300',
  semanal: 'border-ink-100 bg-ink-100/70 text-ink-400 hover:border-ink-200',
  feriado: 'border-rose-200 bg-rose-50 text-rose-900 hover:border-rose-300',
  ferias: 'border-sky-200 bg-sky-50 text-sky-900 hover:border-sky-300',
  prolongado: 'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-900 hover:border-fuchsia-300',
  fechado: 'border-slate-300 bg-slate-100 text-slate-700 hover:border-slate-400',
  abre: 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:border-emerald-300',
}

/** O mesmo tom, parado (sem hover), para o quadro da folha do dia. */
const BLOCO: Record<Tom, string> = {
  aberto: 'border-ink-100 bg-white text-ink-900',
  facultativo: 'border-amber-200 bg-amber-50/60 text-ink-900',
  semanal: 'border-ink-200 bg-ink-100/70 text-ink-600',
  feriado: 'border-rose-200 bg-rose-50 text-rose-900',
  ferias: 'border-sky-200 bg-sky-50 text-sky-900',
  prolongado: 'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-900',
  fechado: 'border-slate-300 bg-slate-100 text-slate-700',
  abre: 'border-emerald-200 bg-emerald-50 text-emerald-900',
}

const CHIP: Record<Tom, string> = {
  aberto: 'border-ink-200 bg-white',
  facultativo: 'border-amber-200 bg-amber-50',
  semanal: 'border-ink-200 bg-ink-100',
  feriado: 'border-rose-200 bg-rose-50',
  ferias: 'border-sky-200 bg-sky-50',
  prolongado: 'border-fuchsia-200 bg-fuchsia-50',
  fechado: 'border-slate-300 bg-slate-100',
  abre: 'border-emerald-200 bg-emerald-50',
}

/** Riscado leve para o dia em que a loja já não abre pelo horário da semana. */
const RISCADO = { backgroundImage: 'repeating-linear-gradient(135deg, transparent 0 7px, rgba(148,163,184,.16) 7px 8px)' }

const LEGENDA: { tom: Tom; icone: string; texto: string }[] = [
  { tom: 'aberto', icone: '', texto: 'Aberta no horário normal' },
  { tom: 'semanal', icone: '', texto: 'Já não abre pelo horário da semana' },
  { tom: 'feriado', icone: '🎄', texto: 'Feriado: loja fechada' },
  { tom: 'feriado', icone: '📍', texto: 'Feriado da cidade' },
  { tom: 'abre', icone: '✅', texto: 'Vai abrir no feriado' },
  { tom: 'facultativo', icone: '🎭', texto: 'Ponto facultativo: aberta' },
  { tom: 'ferias', icone: '🏖️', texto: 'Férias' },
  { tom: 'prolongado', icone: '🎉', texto: 'Feriado prolongado' },
  { tom: 'fechado', icone: '🔒', texto: 'Dia fechado' },
]

const SEMANA_DA_GRADE = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const

const maiuscula = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t)

// --- Rascunho de regra (formulário) ---------------------------------------

type TipoDoFormulario = Exclude<TipoDaRegra, 'aberto'>

interface Rascunho {
  id: string | null
  tipo: TipoDoFormulario
  data_inicio: string
  data_fim: string
  nome: string
}

const OPCOES_DO_FORMULARIO: { tipo: TipoDoFormulario; icone: string; titulo: string; texto: string }[] = [
  { tipo: 'ferias', icone: '🏖️', titulo: 'Férias', texto: 'Vários dias seguidos' },
  { tipo: 'feriado_estendido', icone: '🎉', titulo: 'Feriado prolongado', texto: 'Emenda o feriado' },
  { tipo: 'feriado', icone: '📍', titulo: 'Feriado da cidade', texto: 'Municipal ou estadual' },
  { tipo: 'fechado', icone: '🔒', titulo: 'Fechar dias', texto: 'Inventário, evento, imprevisto' },
]

const O_QUE_A_JULIA_DIZ: Record<TipoDoFormulario, string> = {
  ferias: 'A Júlia diz que a loja está de férias e em que dia volta — e que um consultor chama o cliente assim que a loja abrir.',
  feriado_estendido: 'A Júlia diz que a loja está fechada por causa do feriado prolongado e em que dia volta.',
  feriado: 'A Júlia diz que a loja não abre por causa do feriado e em que dia volta.',
  fechado: 'A Júlia diz só que a loja está fechada e em que dia volta, sem dar motivo. A anotação fica só para você.',
}

// --- Tela -----------------------------------------------------------------

export function CalendarioWissen({ visivel = true }: { visivel?: boolean }) {
  const { store, tenant } = useTenant()
  const { toast } = useToast()
  const fuso = store?.timezone?.trim() || tenant?.timezone?.trim() || 'America/Sao_Paulo'
  const cal = useCalendario({ tenantId: store?.tenant_id, businessHours: store?.business_hours, fuso })
  const { hoje, dias, regras } = cal

  const [mes, setMes] = useState(() => ({ ano: anoDe(hoje), mes: mesDe(hoje) }))
  const [diaAberto, setDiaAberto] = useState<string | null>(null)
  const [rascunho, setRascunho] = useState<Rascunho | null>(null)
  const [removendo, setRemovendo] = useState<RegraDoCalendario | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const garanteAno = cal.garanteAno
  useEffect(() => {
    void garanteAno(mes.ano)
  }, [mes.ano, garanteAno])

  // Voltou para a aba: relê (o horário da semana pode ter mudado na etapa 1).
  const recarrega = cal.recarrega
  const eraVisivel = useRef(visivel)
  useEffect(() => {
    if (visivel && !eraVisivel.current) void recarrega()
    eraVisivel.current = visivel
  }, [visivel, recarrega])

  const semana = useMemo(() => semanaDoBanco(store?.business_hours), [store?.business_hours])

  /** O dia já fica fechado sem nenhuma regra da loja (horário da semana ou feriado nacional)? */
  const fechadoSemRegra = (dia: string) => {
    const d = dias.get(dia)
    if (d) return !d.semanal_aberto || (d.feriado_fecha && !d.aberto_no_feriado)
    return !semana(diaDaSemana(dia)).aberto
  }

  const ordenados = useMemo(() => [...dias.values()].sort((a, b) => (a.data < b.data ? -1 : 1)), [dias])
  const proximos = useMemo(() => fechamentosDe(ordenados, hoje, somaDias(hoje, 120)), [ordenados, hoje])
  const feriadosDoProximoAno = useMemo(
    () =>
      ordenados.filter(
        (d) => d.data >= hoje && d.data <= somaDias(hoje, 365) && d.feriado_codigo && d.feriado_tipo !== 'comemorativa',
      ),
    [ordenados, hoje],
  )

  const limiteAntes = { ano: anoDe(hoje), mes: mesDe(hoje) }
  const limiteDepois = { ano: anoDe(somaDias(hoje, 730)), mes: mesDe(somaDias(hoje, 730)) }
  const indice = (m: { ano: number; mes: number }) => m.ano * 12 + m.mes
  const podeVoltar = indice(mes) > indice(limiteAntes)
  const podeAvancar = indice(mes) < indice(limiteDepois)
  const muda = (delta: number) =>
    setMes((m) => {
      const i = indice(m) - 1 + delta
      return { ano: Math.floor(i / 12), mes: (i % 12) + 1 }
    })

  async function executa(acao: () => Promise<void>, sucesso: string) {
    setOcupado(true)
    try {
      await acao()
      toast(sucesso, 'success')
      return true
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Não foi possível salvar agora.', 'error')
      return false
    } finally {
      setOcupado(false)
    }
  }

  function abreFormulario(tipo: TipoDoFormulario, inicio: string, fim?: string, nome = '') {
    const de = inicio < hoje ? hoje : inicio
    setDiaAberto(null)
    setRascunho({ id: null, tipo, data_inicio: de, data_fim: fim && fim >= de ? fim : de, nome })
  }

  function editaRegra(r: RegraDoCalendario) {
    if (r.tipo === 'aberto') return
    setDiaAberto(null)
    setRascunho({ id: r.id, tipo: r.tipo, data_inicio: r.data_inicio, data_fim: r.data_fim, nome: r.nome ?? '' })
  }

  async function salvaRascunho(r: Rascunho) {
    const nova: NovaRegra = { tipo: r.tipo, data_inicio: r.data_inicio, data_fim: r.data_fim, nome: r.tipo === 'ferias' ? null : r.nome }
    const rotulo = r.tipo === 'ferias' ? 'Férias marcadas' : r.tipo === 'feriado_estendido' ? 'Feriado prolongado marcado' : r.tipo === 'feriado' ? 'Feriado marcado' : 'Dia fechado marcado'
    const ok = await executa(() => cal.salva(nova, r.id), `${rotulo}: ${periodo(r.data_inicio, r.data_fim)}. A Júlia já está sabendo.`)
    if (ok) setRascunho(null)
  }

  async function abreNoFeriado(d: DiaDoCalendario) {
    const ok = await executa(
      () => cal.salva({ tipo: 'aberto', data_inicio: d.data, data_fim: d.data, nome: null }),
      `Combinado: a loja abre em ${d.feriado_nome ?? 'feriado'} (${diaCurto(d.data)}). A Júlia marca visita normalmente.`,
    )
    if (ok) setDiaAberto(null)
  }

  async function fechaDeNovo(d: DiaDoCalendario) {
    const abertura = regras.find((r) => r.tipo === 'aberto' && r.data_inicio <= d.data && r.data_fim >= d.data)
    if (!abertura) return
    const ok = await executa(() => cal.remove(abertura.id), `Feito: em ${d.feriado_nome ?? 'feriado'} (${diaCurto(d.data)}) a loja fica fechada.`)
    if (ok) setDiaAberto(null)
  }

  async function fechaNoFacultativo(d: DiaDoCalendario) {
    const nome = d.feriado_nome ?? 'Feriado'
    const ok = await executa(
      () => cal.salva({ tipo: 'feriado', data_inicio: d.data, data_fim: d.data, nome }),
      `Feito: em ${nome} (${diaCurto(d.data)}) a loja fica fechada.`,
    )
    if (ok) setDiaAberto(null)
  }

  async function confirmaRemocao(r: RegraDoCalendario) {
    const ok = await executa(() => cal.remove(r.id), `${rotuloDaRegra(r)} removido. Esses dias voltam ao horário normal.`)
    if (ok) {
      setRemovendo(null)
      setDiaAberto(null)
    }
  }

  const diaSelecionado = diaAberto ? dias.get(diaAberto) ?? null : null

  return (
    <div className="space-y-6">
      <Cabecalho situacao={cal.situacao} proximo={proximos[0] ?? null} hoje={hoje} />

      <ComoFunciona />

      <AcoesRapidas
        onEscolher={(tipo) => abreFormulario(tipo, hoje, tipo === 'ferias' ? somaDias(hoje, 6) : undefined)}
      />

      {cal.erro && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>Não foi possível carregar o calendário agora.</span>
          <Button size="sm" variant="danger" onClick={() => void cal.recarrega()}>
            Tentar de novo
          </Button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="min-w-0 rounded-3xl border border-ink-100 bg-white p-3 shadow-sm sm:p-6 lg:self-start">
          <header className="flex items-center justify-between gap-3 px-1">
            <div className="min-w-0">
              <h3 className="text-lg font-extrabold text-ink-900 sm:text-xl">
                {maiuscula(MESES[mes.mes - 1])} <span className="font-bold text-ink-400">{mes.ano}</span>
              </h3>
              <p className="text-xs text-ink-500">Toque num dia para ver como fica e mudar.</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => muda(-1)}
                disabled={!podeVoltar}
                aria-label="Mês anterior"
                className="grid size-9 place-items-center rounded-xl text-ink-500 transition-colors hover:bg-ink-100 hover:text-ink-900 disabled:opacity-30 disabled:hover:bg-transparent"
              >
                <ChevronLeftIcon />
              </button>
              <button
                type="button"
                onClick={() => setMes({ ano: anoDe(hoje), mes: mesDe(hoje) })}
                className="rounded-xl px-2.5 py-1.5 text-xs font-bold text-brand-700 transition-colors hover:bg-brand-50"
              >
                Hoje
              </button>
              <button
                type="button"
                onClick={() => muda(1)}
                disabled={!podeAvancar}
                aria-label="Próximo mês"
                className="grid size-9 place-items-center rounded-xl text-ink-500 transition-colors hover:bg-ink-100 hover:text-ink-900 disabled:opacity-30 disabled:hover:bg-transparent"
              >
                <ChevronRightIcon />
              </button>
            </div>
          </header>

          <div className="mt-4 grid grid-cols-7 gap-1 sm:gap-2">
            {SEMANA_DA_GRADE.map((nome, i) => (
              <span
                key={nome}
                className={`pb-1 text-center text-[0.65rem] font-bold uppercase tracking-wider ${i === 0 ? 'text-rose-400' : 'text-ink-400'}`}
              >
                {nome}
              </span>
            ))}
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${mes.ano}-${mes.mes}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              <GradeDoMes ano={mes.ano} mes={mes.mes} dias={dias} hoje={hoje} onAbrir={setDiaAberto} />
            </motion.div>
          </AnimatePresence>

          <Legenda />
        </section>

        <div className="min-w-0 space-y-6">
          <ProximosFechamentos
            lista={proximos}
            carregando={cal.carregando && !dias.size}
            hoje={hoje}
            onAbrir={(dia) => {
              setMes({ ano: anoDe(dia), mes: mesDe(dia) })
              setDiaAberto(dia)
            }}
          />
          <ComoAJuliaFala />
        </div>
      </div>

      <FeriadosDoAno
        lista={feriadosDoProximoAno}
        carregando={cal.carregando && !dias.size}
        ocupado={ocupado}
        onAbrirDia={(dia) => {
          setMes({ ano: anoDe(dia), mes: mesDe(dia) })
          setDiaAberto(dia)
        }}
        onAbrirFeriado={(d) => void abreNoFeriado(d)}
        onFecharDeNovo={(d) => void fechaDeNovo(d)}
        onFecharFacultativo={(d) => void fechaNoFacultativo(d)}
        regras={regras}
        onRemoverRegra={(r) => setRemovendo(r)}
      />

      <FolhaDoDia
        d={diaSelecionado}
        hoje={hoje}
        regras={regras}
        ocupado={ocupado}
        previa={cal.previa}
        onFechar={() => setDiaAberto(null)}
        onAbrirNoFeriado={(d) => void abreNoFeriado(d)}
        onFecharDeNovo={(d) => void fechaDeNovo(d)}
        onFecharFacultativo={(d) => void fechaNoFacultativo(d)}
        onFormulario={abreFormulario}
        onEditar={editaRegra}
        onRemover={(r) => setRemovendo(r)}
      />

      <FormularioDeRegra
        rascunho={rascunho}
        hoje={hoje}
        regras={regras}
        dias={dias}
        semana={semana}
        ocupado={ocupado}
        fechadoSemRegra={fechadoSemRegra}
        onMudar={setRascunho}
        onFechar={() => setRascunho(null)}
        onSalvar={(r) => void salvaRascunho(r)}
      />

      <Modal
        open={Boolean(removendo)}
        onClose={() => setRemovendo(null)}
        title={removendo ? `Remover ${rotuloDaRegra(removendo).toLowerCase()}?` : ''}
        subtitle={removendo ? periodo(removendo.data_inicio, removendo.data_fim) : undefined}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRemovendo(null)} disabled={ocupado}>
              Cancelar
            </Button>
            <Button variant="danger" loading={ocupado} icon={<TrashIcon className="size-4" />} onClick={() => removendo && void confirmaRemocao(removendo)}>
              Remover
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-ink-700">
          Esses dias voltam a seguir o horário normal da loja. Os feriados nacionais que caem no período voltam a ficar
          fechados, como vêm marcados. A Júlia passa a usar o calendário novo na hora.
        </p>
      </Modal>
    </div>
  )
}

// --- Cabeçalho --------------------------------------------------------------

function Cabecalho({ situacao, proximo, hoje }: { situacao: SituacaoDaLoja | null; proximo: Fechamento | null; hoje: string }) {
  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#5b1a96] via-[#471174] to-[#2a0948] p-6 text-white shadow-xl shadow-[#471174]/20 sm:p-8">
      <div className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-fuchsia-400/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 left-10 size-56 rounded-full bg-brand-400/20 blur-3xl" />
      <WissenMark className="pointer-events-none absolute -bottom-10 -right-6 w-44 text-white/[0.06] sm:w-64" />

      <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur">
              <WissenMark className="w-7 text-white" />
            </span>
            <div>
              <p className="text-[0.62rem] font-bold uppercase tracking-[0.34em] text-brand-200">Wissen</p>
              <h2 className="text-2xl font-extrabold leading-tight sm:text-3xl">Calendário Wissen</h2>
            </div>
          </div>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-brand-100">
            Feriados, férias e dias em que a loja não abre. A Júlia continua atendendo, mandando fotos e tirando dúvidas —
            e só fala do fechamento na hora de marcar visita, de chamar um consultor ou se o cliente perguntar.
          </p>
        </div>

        <div className="w-full shrink-0 rounded-2xl bg-white/10 p-4 ring-1 ring-white/20 backdrop-blur md:w-72">
          <p className="text-[0.62rem] font-bold uppercase tracking-[0.25em] text-brand-200">Agora na loja</p>
          <StatusAgora situacao={situacao} />
          {proximo && (
            <p className="mt-3 border-t border-white/15 pt-3 text-xs text-brand-100">
              <span className="mr-1">{proximo.icone}</span>
              Próximo fechamento: <strong className="text-white">{tituloDoFechamento(proximo)}</strong>
              {proximo.inicio <= hoje ? ' (agora)' : ` · ${diaCurto(proximo.inicio)}`}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}

function StatusAgora({ situacao }: { situacao: SituacaoDaLoja | null }) {
  if (!situacao || situacao.erro || situacao.sem_loja) {
    return <p className="mt-2 text-sm text-brand-100">Carregando…</p>
  }
  if (situacao.aberta_agora) {
    return (
      <div className="mt-2">
        <p className="flex items-center gap-2 text-lg font-extrabold">
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-300 opacity-60" />
            <span className="relative inline-flex size-2.5 rounded-full bg-emerald-400" />
          </span>
          Aberta
        </p>
        {situacao.fecha_hoje_as && <p className="text-xs text-brand-100">Fecha hoje às {situacao.fecha_hoje_as}</p>}
      </div>
    )
  }
  const motivo = situacao.fechada_pelo_calendario ? motivoCurto(situacao) : null
  return (
    <div className="mt-2">
      <p className="flex items-center gap-2 text-lg font-extrabold">
        <span className={`inline-flex size-2.5 rounded-full ${situacao.fechada_pelo_calendario ? 'bg-rose-400' : 'bg-white/50'}`} />
        Fechada{motivo ? ` · ${motivo}` : ''}
      </p>
      {situacao.volta_texto && <p className="text-xs text-brand-100">Volta {situacao.volta_texto}</p>}
    </div>
  )
}

function motivoCurto(s: SituacaoDaLoja) {
  switch (s.motivo) {
    case 'ferias':
      return 'férias'
    case 'feriado_estendido':
      return 'feriado prolongado'
    case 'feriado':
      return s.motivo_nome || 'feriado'
    case 'fechado':
      return 'dia fechado'
    default:
      return null
  }
}

function tituloDoFechamento(f: Fechamento) {
  switch (f.motivo) {
    case 'ferias':
      return 'Férias'
    case 'feriado_estendido':
      return `${f.nome ?? 'Feriado'} (prolongado)`
    case 'feriado':
      return f.nome ?? 'Feriado'
    case 'fechado':
      return f.nome ? `Fechado · ${f.nome}` : 'Loja fechada'
  }
}

// --- Como funciona -----------------------------------------------------------

function ComoFunciona() {
  const itens = [
    {
      icone: '🗓️',
      titulo: 'Feriados já marcados',
      texto: 'Os feriados nacionais já vêm com a loja fechada. Vai abrir em algum? Toque no dia e escolha “Vamos abrir”.',
    },
    {
      icone: '💬',
      titulo: 'A Júlia continua atendendo',
      texto: 'Ela responde, manda fotos e fala dos carros. O motivo e o dia da volta só aparecem ao marcar visita, chamar um consultor ou se o cliente perguntar.',
    },
    {
      icone: '⏰',
      titulo: 'O horário da semana não muda',
      texto: 'O calendário só fecha dias. Se a loja já não abre aos sábados, continua igual: nada muda no dia a dia.',
    },
  ]
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {itens.map((item) => (
        <div key={item.titulo} className="flex gap-3 rounded-2xl border border-ink-100 bg-white p-4 shadow-sm sm:block">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-xl">{item.icone}</span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-ink-900 sm:mt-3">{item.titulo}</h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-500">{item.texto}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

function AcoesRapidas({ onEscolher }: { onEscolher: (tipo: TipoDoFormulario) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {OPCOES_DO_FORMULARIO.map((o) => (
        <button
          key={o.tipo}
          type="button"
          onClick={() => onEscolher(o.tipo)}
          className="group flex items-center gap-3 rounded-2xl border border-ink-100 bg-white p-3 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md sm:p-4"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-50 to-white text-2xl ring-1 ring-brand-100 transition-transform group-hover:scale-105">
            {o.icone}
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-bold leading-snug text-ink-900">{o.titulo}</span>
            <span className="mt-0.5 block text-xs leading-snug text-ink-500">{o.texto}</span>
          </span>
        </button>
      ))}
    </div>
  )
}

// --- Grade do mês -------------------------------------------------------------

function GradeDoMes({
  ano,
  mes,
  dias,
  hoje,
  onAbrir,
}: {
  ano: number
  mes: number
  dias: Map<string, DiaDoCalendario>
  hoje: string
  onAbrir: (dia: string) => void
}) {
  const primeiro = montaDia(ano, mes, 1)
  const vazios = (diaDaSemana(primeiro) + 1) % 7
  const total = diasNoMes(ano, mes)
  const celulas: ReactNode[] = []
  for (let i = 0; i < vazios; i++) celulas.push(<span key={`v${i}`} aria-hidden="true" />)
  for (let n = 1; n <= total; n++) {
    const dia = montaDia(ano, mes, n)
    celulas.push(<CelulaDoDia key={dia} dia={dia} d={dias.get(dia) ?? null} hoje={hoje} onAbrir={onAbrir} />)
  }
  return <div className="mt-1 grid grid-cols-7 gap-1 sm:gap-2">{celulas}</div>
}

function CelulaDoDia({
  dia,
  d,
  hoje,
  onAbrir,
}: {
  dia: string
  d: DiaDoCalendario | null
  hoje: string
  onAbrir: (dia: string) => void
}) {
  const numero = Number(dia.slice(8, 10))
  if (!d) {
    return (
      <span className="flex min-h-14 animate-pulse flex-col rounded-xl border border-ink-100 bg-ink-50 p-1.5 sm:min-h-24 sm:rounded-2xl sm:p-2">
        <span className="text-xs font-bold text-ink-300 sm:text-sm">{numero}</span>
      </span>
    )
  }
  const v = visualDoDia(d)
  const passado = dia < hoje
  const ehHoje = dia === hoje
  const descricao = descricaoCurta(d, v)
  return (
    <button
      type="button"
      disabled={passado}
      onClick={() => onAbrir(dia)}
      aria-label={`${diaPorExtenso(dia)}: ${descricao}`}
      title={`${diaCurto(dia)} — ${descricao}`}
      style={v.tom === 'semanal' ? RISCADO : undefined}
      className={`relative flex min-h-14 flex-col items-center rounded-xl border p-1 text-center transition-all sm:min-h-24 sm:items-stretch sm:rounded-2xl sm:p-2 sm:text-left ${TOM[v.tom]} ${
        ehHoje ? 'ring-2 ring-brand-500 ring-offset-1' : ''
      } ${passado ? 'cursor-default opacity-40' : 'cursor-pointer active:scale-[0.97]'}`}
    >
      <span className="flex w-full items-start justify-center sm:justify-between">
        <span className={`text-xs font-extrabold sm:text-sm ${ehHoje ? 'text-brand-700' : ''}`}>{numero}</span>
        {v.icone && <span className="hidden text-xl leading-none sm:inline">{v.icone}</span>}
      </span>
      {v.icone && <span className="mt-0.5 text-base leading-none sm:hidden">{v.icone}</span>}
      {v.rotulo && (
        <span className="mt-auto hidden w-full truncate text-[0.68rem] font-semibold leading-tight sm:block">{v.rotulo}</span>
      )}
      {ehHoje && !v.rotulo && (
        <span className="mt-auto hidden text-[0.6rem] font-bold uppercase tracking-wider text-brand-600 sm:block">Hoje</span>
      )}
    </button>
  )
}

function descricaoCurta(d: DiaDoCalendario, v: Visual) {
  switch (v.tom) {
    case 'ferias':
      return 'férias, loja fechada'
    case 'prolongado':
      return `feriado prolongado${d.regra_nome ? ` (${d.regra_nome})` : ''}, loja fechada`
    case 'feriado':
      return `${d.regra_nome ?? d.feriado_nome ?? 'feriado'}, loja fechada`
    case 'fechado':
      return 'dia fechado'
    case 'abre':
      return `${d.feriado_nome}, loja aberta ${horario(d)}`
    case 'semanal':
      return `${d.feriado_nome ? `${d.feriado_nome}, ` : ''}a loja não abre neste dia da semana`
    case 'facultativo':
      return `${d.feriado_nome}, ponto facultativo, loja aberta ${horario(d)}`
    default:
      return `${d.feriado_nome ? `${d.feriado_nome}, ` : ''}loja aberta ${horario(d)}`
  }
}

function Legenda() {
  return (
    <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 border-t border-ink-100 px-1 pt-4">
      {LEGENDA.map((item) => (
        <span key={`${item.tom}-${item.texto}`} className="flex items-center gap-1.5 text-[0.7rem] font-medium text-ink-500">
          <span
            className={`grid size-5 place-items-center rounded-md border text-[0.7rem] ${CHIP[item.tom]}`}
            style={item.tom === 'semanal' ? RISCADO : undefined}
          >
            {item.icone}
          </span>
          {item.texto}
        </span>
      ))}
    </div>
  )
}

// --- Próximos fechamentos ------------------------------------------------------

function ProximosFechamentos({
  lista,
  carregando,
  hoje,
  onAbrir,
}: {
  lista: Fechamento[]
  carregando: boolean
  hoje: string
  onAbrir: (dia: string) => void
}) {
  return (
    <section className="rounded-3xl border border-ink-100 bg-white p-5 shadow-sm">
      <h3 className="text-sm font-extrabold text-ink-900">Próximos fechamentos</h3>
      <p className="mt-0.5 text-xs text-ink-500">Os próximos 4 meses, já com o dia em que a loja volta.</p>
      {carregando ? (
        <div className="mt-6 flex justify-center text-brand-600">
          <Spinner className="size-6" />
        </div>
      ) : lista.length ? (
        <ul className="mt-4 space-y-2">
          {lista.map((f) => (
            <li key={`${f.inicio}-${f.motivo}-${f.regraId ?? f.nome ?? ''}`}>
              <button
                type="button"
                onClick={() => onAbrir(f.inicio < hoje ? hoje : f.inicio)}
                className="flex w-full items-start gap-3 rounded-2xl border border-ink-100 p-3 text-left transition-colors hover:border-brand-200 hover:bg-brand-50/40"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-ink-50 text-xl">{f.icone}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-ink-900">{tituloDoFechamento(f)}</span>
                  <span className="block text-xs text-ink-500">
                    {periodo(f.inicio, f.fim)} · {quantosDias(f.inicio, f.fim)}
                  </span>
                  <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[0.68rem] font-bold text-emerald-700">
                    ↩ Volta {f.volta ? `${diaCurto(f.volta.dia)}${f.volta.abre ? ` às ${hora(f.volta.abre)}` : ''}` : 'depois'}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 rounded-2xl bg-ink-50 px-4 py-3 text-xs leading-relaxed text-ink-500">
          Nenhum feriado ou fechamento nos próximos 4 meses. A loja segue o horário normal da semana.
        </p>
      )}
    </section>
  )
}

function ComoAJuliaFala() {
  return (
    <section className="rounded-3xl border border-brand-100 bg-gradient-to-b from-brand-50/70 to-white p-5 shadow-sm">
      <h3 className="flex items-center gap-2 text-sm font-extrabold text-ink-900">
        <span>💬</span> Como a Júlia avisa o cliente
      </h3>
      <ul className="mt-3 space-y-3 text-xs leading-relaxed text-ink-600">
        <li>
          <strong className="text-ink-900">No começo da conversa:</strong> atende normal, sem falar do fechamento.
        </li>
        <li>
          <strong className="text-ink-900">Ao marcar visita:</strong>
          <Balao>Sexta (25/12) a loja estará fechada pelo Natal. Sábado (26/12), às 9h, está livre. Posso deixar marcado?</Balao>
        </li>
        <li>
          <strong className="text-ink-900">Ao chamar um consultor:</strong>
          <Balao>Hoje a loja está fechada por causa do Natal. Um consultor fala com você amanhã, a partir das 9h.</Balao>
        </li>
        <li>
          <strong className="text-ink-900">Férias:</strong>
          <Balao>A loja está de férias e volta segunda-feira (19/07), às 9h.</Balao>
        </li>
        <li>
          <strong className="text-ink-900">Dia fechado:</strong> diz só que a loja está fechada e quando volta, sem dar motivo.
        </li>
      </ul>
    </section>
  )
}

function Balao({ children }: { children: ReactNode }) {
  return (
    <span className="mt-1.5 block rounded-2xl rounded-tl-md bg-white px-3 py-2 text-ink-700 shadow-sm ring-1 ring-ink-100">
      {children}
    </span>
  )
}

// --- Feriados dos próximos 12 meses --------------------------------------------

function FeriadosDoAno({
  lista,
  carregando,
  ocupado,
  regras,
  onAbrirDia,
  onAbrirFeriado,
  onFecharDeNovo,
  onFecharFacultativo,
  onRemoverRegra,
}: {
  lista: DiaDoCalendario[]
  carregando: boolean
  ocupado: boolean
  regras: RegraDoCalendario[]
  onAbrirDia: (dia: string) => void
  onAbrirFeriado: (d: DiaDoCalendario) => void
  onFecharDeNovo: (d: DiaDoCalendario) => void
  onFecharFacultativo: (d: DiaDoCalendario) => void
  onRemoverRegra: (r: RegraDoCalendario) => void
}) {
  return (
    <section className="rounded-3xl border border-ink-100 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-base font-extrabold text-ink-900">Feriados dos próximos 12 meses</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-500">
            Feriado nacional vem fechado. Ponto facultativo (Carnaval, Corpus Christi, vésperas) vem aberto. Mude com um
            toque.
          </p>
        </div>
      </div>

      {carregando ? (
        <div className="mt-6 flex justify-center text-brand-600">
          <Spinner className="size-6" />
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-ink-100">
          {lista.map((d) => {
            const regraPropria = d.regra_id ? regras.find((r) => r.id === d.regra_id) ?? null : null
            // "Fechar por causa do Carnaval" grava um feriado de um dia com o nome do facultativo.
            const fechamentoDoFacultativo =
              d.feriado_tipo === 'facultativo' &&
              regraPropria &&
              regraPropria.tipo === 'feriado' &&
              regraPropria.data_inicio === d.data &&
              regraPropria.data_fim === d.data
                ? regraPropria
                : null
            let estado: { texto: string; tom: Tom }
            let acao: ReactNode = null
            if (d.regra_tipo && !fechamentoDoFacultativo) {
              estado = {
                texto: d.regra_tipo === 'fechado' ? 'Dia fechado (você marcou)' : `Dentro de: ${rotuloDaRegra({ tipo: d.regra_tipo, nome: null }, d.regra_nome)}`,
                tom: visualDoDia(d).tom,
              }
              acao = (
                <Button size="sm" variant="ghost" onClick={() => onAbrirDia(d.data)}>
                  Ver
                </Button>
              )
            } else if (!d.semanal_aberto) {
              estado = { texto: `Já não abre ${DIAS_NO_PLURAL[d.dia_semana]}`, tom: 'semanal' }
            } else if (fechamentoDoFacultativo) {
              estado = { texto: 'Loja fechada (você marcou)', tom: 'feriado' }
              acao = (
                <Button size="sm" variant="secondary" disabled={ocupado} onClick={() => onRemoverRegra(fechamentoDoFacultativo)}>
                  Vamos abrir
                </Button>
              )
            } else if (d.feriado_fecha && d.aberto_no_feriado) {
              estado = { texto: `Loja abre ${horario(d)}`, tom: 'abre' }
              acao = (
                <Button size="sm" variant="secondary" disabled={ocupado} onClick={() => onFecharDeNovo(d)}>
                  Fechar de novo
                </Button>
              )
            } else if (d.feriado_fecha) {
              estado = { texto: 'Loja fechada', tom: 'feriado' }
              acao = (
                <Button size="sm" variant="secondary" disabled={ocupado} onClick={() => onAbrirFeriado(d)}>
                  Vamos abrir
                </Button>
              )
            } else {
              estado = { texto: 'Ponto facultativo: loja aberta', tom: 'facultativo' }
              acao = (
                <Button size="sm" variant="secondary" disabled={ocupado} onClick={() => onFecharFacultativo(d)}>
                  Vamos fechar
                </Button>
              )
            }
            return (
              <li key={d.data} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-3">
                <button type="button" onClick={() => onAbrirDia(d.data)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-ink-50 text-xl">{iconeDoFeriado(d.feriado_codigo)}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-ink-900">{d.feriado_nome}</span>
                    <span className="block text-xs text-ink-500">{maiuscula(diaPorExtenso(d.data))}</span>
                  </span>
                </button>
                <div className="flex items-center justify-between gap-2 pl-[3.25rem] sm:shrink-0 sm:justify-end sm:pl-0">
                  <span className={`rounded-full border px-2.5 py-1 text-[0.7rem] font-bold ${CHIP[estado.tom]} text-ink-700`}>
                    {estado.texto}
                  </span>
                  {acao && <span className="shrink-0">{acao}</span>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

// --- Folha do dia ----------------------------------------------------------------

function FolhaDoDia({
  d,
  hoje,
  regras,
  ocupado,
  previa,
  onFechar,
  onAbrirNoFeriado,
  onFecharDeNovo,
  onFecharFacultativo,
  onFormulario,
  onEditar,
  onRemover,
}: {
  d: DiaDoCalendario | null
  hoje: string
  regras: RegraDoCalendario[]
  ocupado: boolean
  previa: (dia: string) => Promise<SituacaoDaLoja | null>
  onFechar: () => void
  onAbrirNoFeriado: (d: DiaDoCalendario) => void
  onFecharDeNovo: (d: DiaDoCalendario) => void
  onFecharFacultativo: (d: DiaDoCalendario) => void
  onFormulario: (tipo: TipoDoFormulario, inicio: string, fim?: string, nome?: string) => void
  onEditar: (r: RegraDoCalendario) => void
  onRemover: (r: RegraDoCalendario) => void
}) {
  const [frase, setFrase] = useState<{ dia: string; texto: string | null } | null>(null)
  // Guarda o último dia para a janela sair com o conteúdo (animação de fechar).
  const ultimo = useRef(d)
  if (d) ultimo.current = d
  const atual = d ?? ultimo.current
  const fechadoCal = d ? fechadoPeloCalendario(d) : false
  const chaveDaPrevia = d ? `${d.data}|${d.regra_id ?? ''}|${d.aberto_no_feriado}|${fechadoCal}` : ''

  useEffect(() => {
    if (!d || !fechadoCal) return
    let vale = true
    setFrase(null)
    void previa(d.data).then((s) => {
      if (vale) setFrase({ dia: d.data, texto: s?.frase_cliente ?? null })
    })
    return () => {
      vale = false
    }
  }, [chaveDaPrevia]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!atual) return <Modal open={false} onClose={onFechar}>{null}</Modal>
  return (
    <ConteudoDoDia
      d={atual}
      aberto={Boolean(d)}
      hoje={hoje}
      regras={regras}
      ocupado={ocupado}
      frase={frase}
      fechadoCal={fechadoPeloCalendario(atual)}
      onFechar={onFechar}
      onAbrirNoFeriado={onAbrirNoFeriado}
      onFecharDeNovo={onFecharDeNovo}
      onFecharFacultativo={onFecharFacultativo}
      onFormulario={onFormulario}
      onEditar={onEditar}
      onRemover={onRemover}
    />
  )
}

function ConteudoDoDia({
  d,
  aberto,
  hoje,
  regras,
  ocupado,
  frase,
  fechadoCal,
  onFechar,
  onAbrirNoFeriado,
  onFecharDeNovo,
  onFecharFacultativo,
  onFormulario,
  onEditar,
  onRemover,
}: {
  d: DiaDoCalendario
  aberto: boolean
  hoje: string
  regras: RegraDoCalendario[]
  ocupado: boolean
  frase: { dia: string; texto: string | null } | null
  fechadoCal: boolean
  onFechar: () => void
  onAbrirNoFeriado: (d: DiaDoCalendario) => void
  onFecharDeNovo: (d: DiaDoCalendario) => void
  onFecharFacultativo: (d: DiaDoCalendario) => void
  onFormulario: (tipo: TipoDoFormulario, inicio: string, fim?: string, nome?: string) => void
  onEditar: (r: RegraDoCalendario) => void
  onRemover: (r: RegraDoCalendario) => void
}) {
  const v = visualDoDia(d)
  const regra = d.regra_id ? regras.find((r) => r.id === d.regra_id) ?? null : null
  const passado = d.data < hoje
  const tipoDoFeriado =
    d.feriado_tipo === 'feriado' ? 'Feriado nacional' : d.feriado_tipo === 'facultativo' ? 'Ponto facultativo' : d.feriado_tipo === 'comemorativa' ? 'Data comemorativa' : null

  return (
    <Modal
      open={aberto}
      onClose={onFechar}
      size="md"
      title={maiuscula(diaPorExtenso(d.data, true))}
      subtitle={d.feriado_nome ? `${d.feriado_nome}${tipoDoFeriado ? ` · ${tipoDoFeriado}` : ''}` : undefined}
    >
      <div className="space-y-5">
        <div className={`flex items-start gap-4 rounded-2xl border p-4 ${BLOCO[v.tom]}`} style={v.tom === 'semanal' ? RISCADO : undefined}>
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/80 text-2xl shadow-sm">
            {v.icone ?? (d.atende ? '🟢' : '⚪')}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-extrabold">{d.atende ? 'Loja aberta' : 'Loja fechada'}</p>
            <p className="mt-0.5 text-sm leading-relaxed opacity-90">{explicaDia(d, regra)}</p>
          </div>
        </div>

        {fechadoCal ? (
          <div className="rounded-2xl border border-brand-100 bg-brand-50/60 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-700">O que o cliente ouve neste dia</p>
            <p className="mt-1 text-xs text-ink-500">Na hora de marcar visita, de chamar um consultor ou se ele perguntar:</p>
            {frase?.dia === d.data ? (
              frase.texto ? (
                <Balao>{frase.texto}</Balao>
              ) : (
                <p className="mt-2 text-xs text-ink-500">A Júlia explica o motivo e o dia da volta.</p>
              )
            ) : (
              <div className="mt-3 flex items-center gap-2 text-xs text-ink-500">
                <Spinner /> Perguntando ao sistema da Júlia…
              </div>
            )}
            <p className="mt-3 text-xs text-ink-500">No começo da conversa ela atende normal: fotos, dúvidas, preços.</p>
          </div>
        ) : d.atende ? (
          <p className="rounded-2xl bg-ink-50 px-4 py-3 text-xs leading-relaxed text-ink-600">
            Dia normal: a Júlia marca visitas e chama consultor {horario(d)}.
          </p>
        ) : (
          <p className="rounded-2xl bg-ink-50 px-4 py-3 text-xs leading-relaxed text-ink-600">
            A Júlia não marca visita neste dia, exatamente como já faz hoje.
          </p>
        )}

        {passado ? (
          <p className="text-xs text-ink-400">Esse dia já passou.</p>
        ) : (
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-ink-400">O que você quer fazer?</p>
            <div className="grid gap-2">
              {regra && (
                <>
                  <AcaoDoDia icone={<PencilIcon className="size-4" />} titulo="Editar" texto={`${rotuloDaRegra(regra, d.regra_nome)} · ${periodo(regra.data_inicio, regra.data_fim)}`} onClick={() => onEditar(regra)} />
                  <AcaoDoDia icone={<TrashIcon className="size-4" />} titulo="Remover" texto="Os dias voltam ao horário normal" perigo onClick={() => onRemover(regra)} />
                </>
              )}
              {!regra && d.feriado_fecha && d.semanal_aberto && !d.aberto_no_feriado && (
                <>
                  <AcaoDoDia icone="🔓" titulo="Vamos abrir neste feriado" texto={`A loja abre ${horario(d)}`} disabled={ocupado} onClick={() => onAbrirNoFeriado(d)} />
                  <AcaoDoDia
                    icone="🎉"
                    titulo="Prolongar este feriado"
                    texto="Ex.: quinta a domingo"
                    onClick={() => onFormulario('feriado_estendido', d.data, proximoDomingo(d.data), '')}
                  />
                </>
              )}
              {!regra && d.feriado_fecha && d.aberto_no_feriado && (
                <AcaoDoDia icone="🔒" titulo="Fechar neste feriado" texto="Volta a ficar fechado, como vem marcado" disabled={ocupado} onClick={() => onFecharDeNovo(d)} />
              )}
              {!regra && !d.feriado_fecha && d.semanal_aberto && (
                <>
                  {d.feriado_tipo === 'facultativo' ? (
                    <AcaoDoDia
                      icone={iconeDoFeriado(d.feriado_codigo) ?? '🔒'}
                      titulo={`Fechar por causa do ${d.feriado_nome}`}
                      texto="Só este dia"
                      disabled={ocupado}
                      onClick={() => onFecharFacultativo(d)}
                    />
                  ) : (
                    <AcaoDoDia icone="🔒" titulo="Fechar só este dia" texto="Inventário, evento, imprevisto" onClick={() => onFormulario('fechado', d.data)} />
                  )}
                  <AcaoDoDia icone="📍" titulo="É feriado na cidade" texto="Municipal ou estadual" onClick={() => onFormulario('feriado', d.data)} />
                </>
              )}
              {!regra && (
                <>
                  <AcaoDoDia icone="🏖️" titulo="Férias a partir daqui" texto="Escolha até quando" onClick={() => onFormulario('ferias', d.data, somaDias(d.data, 6))} />
                  {!(d.feriado_fecha && d.semanal_aberto && !d.aberto_no_feriado) && (
                    <AcaoDoDia icone="🎉" titulo="Feriado prolongado a partir daqui" texto="Ex.: quinta a domingo" onClick={() => onFormulario('feriado_estendido', d.data, proximoDomingo(d.data))} />
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}

/** Feriado de quinta a domingo: sugere emendar até o domingo (o mais comum). Nos outros dias, o lojista escolhe. */
function proximoDomingo(dia: string) {
  const dow = diaDaSemana(dia)
  return dow >= 3 ? somaDias(dia, 6 - dow) : dia
}

function explicaDia(d: DiaDoCalendario, regra: RegraDoCalendario | null) {
  if (regra || d.regra_tipo) {
    const ini = regra?.data_inicio ?? d.regra_inicio ?? d.data
    const fim = regra?.data_fim ?? d.regra_fim ?? d.data
    switch (d.regra_tipo) {
      case 'ferias':
        return `Férias da loja: ${periodo(ini, fim)} (${quantosDias(ini, fim)}).`
      case 'feriado_estendido':
        return `Feriado prolongado${d.regra_nome ? ` (${d.regra_nome})` : ''}: ${periodo(ini, fim)}.`
      case 'feriado':
        return `Feriado marcado pela loja: ${d.regra_nome ?? 'feriado'}${ini !== fim ? `, ${periodo(ini, fim)}` : ''}.`
      case 'fechado':
        return `Dia marcado como fechado${ini !== fim ? ` (${periodo(ini, fim)})` : ''}.${regra?.nome ? ` Anotação (só você vê): ${regra.nome}.` : ''}`
    }
  }
  if (d.feriado_fecha && d.semanal_aberto) {
    return d.aberto_no_feriado
      ? `Você marcou que a loja abre neste feriado, ${horario(d)}.`
      : `${d.feriado_nome} é feriado nacional: a loja fica fechada. Vai abrir? Escolha “Vamos abrir neste feriado”.`
  }
  if (!d.semanal_aberto) {
    return `Pelo horário da semana, a loja não abre ${DIAS_NO_PLURAL[d.dia_semana]}. Isso continua igual: o calendário não mexe no horário da semana.`
  }
  if (d.feriado_tipo === 'facultativo') return `Ponto facultativo: a loja abre normalmente, ${horario(d)}.`
  return `Dia normal: a loja abre ${horario(d)}.`
}

function AcaoDoDia({
  icone,
  titulo,
  texto,
  onClick,
  disabled,
  perigo,
}: {
  icone: ReactNode
  titulo: string
  texto: string
  onClick: () => void
  disabled?: boolean
  perigo?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        perigo ? 'border-red-100 hover:border-red-200 hover:bg-red-50' : 'border-ink-100 hover:border-brand-200 hover:bg-brand-50/50'
      }`}
    >
      <span className={`grid size-9 shrink-0 place-items-center rounded-xl text-lg ${perigo ? 'bg-red-50 text-red-600' : 'bg-ink-50 text-ink-700'}`}>
        {icone}
      </span>
      <span className="min-w-0">
        <span className={`block text-sm font-bold ${perigo ? 'text-red-700' : 'text-ink-900'}`}>{titulo}</span>
        <span className="block text-xs leading-snug text-ink-500">{texto}</span>
      </span>
    </button>
  )
}

// --- Formulário de regra --------------------------------------------------------

function FormularioDeRegra({
  rascunho,
  hoje,
  regras,
  dias,
  semana,
  ocupado,
  fechadoSemRegra,
  onMudar,
  onFechar,
  onSalvar,
}: {
  rascunho: Rascunho | null
  hoje: string
  regras: RegraDoCalendario[]
  dias: Map<string, DiaDoCalendario>
  semana: ReturnType<typeof semanaDoBanco>
  ocupado: boolean
  fechadoSemRegra: (dia: string) => boolean
  onMudar: (r: Rascunho) => void
  onFechar: () => void
  onSalvar: (r: Rascunho) => void
}) {
  const [tentou, setTentou] = useState(false)
  const aberto = rascunho !== null
  useEffect(() => {
    if (aberto) setTentou(false)
  }, [aberto, rascunho?.id])
  // Guarda o último rascunho para a janela sair com o conteúdo (animação de fechar).
  const ultimo = useRef(rascunho)
  if (rascunho) ultimo.current = rascunho
  if (!ultimo.current) return <Modal open={false} onClose={onFechar}>{null}</Modal>
  const r = ultimo.current
  const muda = (patch: Partial<Rascunho>) => {
    if (rascunho) onMudar({ ...rascunho, ...patch })
  }

  const problema = confereRegra(
    { tipo: r.tipo, data_inicio: r.data_inicio, data_fim: r.data_fim, nome: r.tipo === 'ferias' ? null : r.nome },
    regras,
    hoje,
    r.id,
    fechadoSemRegra,
  )
  const datasOk = Boolean(r.data_inicio && r.data_fim && r.data_fim >= r.data_inicio)
  const volta = datasOk ? voltaDepois(r.data_fim, dias, semana, r.id) : null
  const feriadosDentro = datasOk && diasEntre(r.data_inicio, r.data_fim) < 70 ? feriadosNoPeriodo(r.data_inicio, r.data_fim) : []
  const nomeAutomatico = feriadosDentro.find((f) => f.fecha)?.nome ?? feriadosDentro[0]?.nome ?? null
  const opcao = OPCOES_DO_FORMULARIO.find((o) => o.tipo === r.tipo) ?? OPCOES_DO_FORMULARIO[0]

  const atalhos: { rotulo: string; fim: string }[] = !r.data_inicio
    ? []
    : r.tipo === 'ferias'
      ? [
          { rotulo: '1 semana', fim: somaDias(r.data_inicio, 6) },
          { rotulo: '15 dias', fim: somaDias(r.data_inicio, 14) },
          { rotulo: '30 dias', fim: somaDias(r.data_inicio, 29) },
        ]
      : r.tipo === 'feriado_estendido'
        ? [4, 5, 6, 0, 1, 2]
            .map((alvo) => {
              const faltam = (alvo - diaDaSemana(r.data_inicio) + 7) % 7 || 7
              return { rotulo: `até ${DIAS_LONGOS[alvo].replace('-feira', '')}`, fim: somaDias(r.data_inicio, faltam), faltam }
            })
            .filter((a) => a.faltam <= 6)
            .sort((a, b) => a.faltam - b.faltam)
            .map(({ rotulo, fim }) => ({ rotulo, fim }))
        : [
            { rotulo: 'Só este dia', fim: r.data_inicio },
            { rotulo: '2 dias', fim: somaDias(r.data_inicio, 1) },
          ]

  return (
    <Modal
      open={aberto}
      onClose={onFechar}
      size="md"
      title={r.id ? `Editar: ${opcao.titulo.toLowerCase()}` : `${opcao.icone} ${opcao.titulo}`}
      subtitle="O calendário só fecha dias. O horário da semana continua valendo."
      footer={
        <>
          <Button variant="ghost" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            loading={ocupado}
            onClick={() => {
              setTentou(true)
              if (!problema && rascunho) onSalvar(rascunho)
            }}
          >
            {r.id ? 'Salvar mudanças' : 'Marcar no calendário'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-2">
          {OPCOES_DO_FORMULARIO.map((o) => (
            <button
              key={o.tipo}
              type="button"
              onClick={() => muda({ tipo: o.tipo })}
              aria-pressed={r.tipo === o.tipo}
              className={`flex items-center gap-2 rounded-2xl border p-2.5 text-left transition-all ${
                r.tipo === o.tipo ? 'border-brand-400 bg-brand-50 ring-4 ring-brand-500/10' : 'border-ink-200 hover:border-ink-300'
              }`}
            >
              <span className="text-xl">{o.icone}</span>
              <span className="min-w-0">
                <span className="block text-xs font-bold leading-snug text-ink-900">{o.titulo}</span>
                <span className="block text-[0.68rem] leading-snug text-ink-500">{o.texto}</span>
              </span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 items-end gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-500">De</span>
            <input
              type="date"
              value={r.data_inicio}
              min={r.id ? undefined : hoje}
              onChange={(e) => {
                const de = e.target.value
                muda({ data_inicio: de, data_fim: r.data_fim && r.data_fim >= de ? r.data_fim : de })
              }}
              className="w-full rounded-2xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-500">Até (último dia fechado)</span>
            <input
              type="date"
              value={r.data_fim}
              min={r.data_inicio || hoje}
              max={r.data_inicio ? somaDias(r.data_inicio, MAX_DIAS_POR_PERIODO - 1) : undefined}
              onChange={(e) => muda({ data_fim: e.target.value })}
              className="w-full rounded-2xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10"
            />
          </label>
        </div>

        {atalhos.length > 0 && (
          <div className="-mt-2 flex flex-wrap gap-2">
            {atalhos.map((a) => (
              <button
                key={a.rotulo}
                type="button"
                onClick={() => muda({ data_fim: a.fim })}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  r.data_fim === a.fim ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 text-ink-600 hover:border-brand-200'
                }`}
              >
                {a.rotulo}
              </button>
            ))}
          </div>
        )}

        {r.tipo === 'feriado' && (
          <CampoDeTexto
            rotulo="Nome do feriado"
            valor={r.nome}
            exemplo="Ex.: Aniversário da cidade"
            dica="Aparece no seu calendário. Para o cliente, a Júlia fala “por causa do feriado”."
            onMudar={(nome) => muda({ nome })}
          />
        )}
        {r.tipo === 'feriado_estendido' && (
          <CampoDeTexto
            rotulo="Qual feriado? (opcional)"
            valor={r.nome}
            exemplo={nomeAutomatico ? `Em branco fica “${nomeAutomatico}”` : 'Ex.: Nossa Senhora Aparecida'}
            dica={nomeAutomatico ? `Se deixar em branco, usamos o feriado que cai no período: ${nomeAutomatico}.` : 'Se deixar em branco, aparece só “feriado prolongado”.'}
            onMudar={(nome) => muda({ nome })}
          />
        )}
        {r.tipo === 'fechado' && (
          <CampoDeTexto
            rotulo="Anotação (só você vê)"
            valor={r.nome}
            exemplo="Ex.: Inventário"
            dica="A Júlia não fala o motivo: diz só que a loja está fechada e quando volta."
            onMudar={(nome) => muda({ nome })}
          />
        )}

        {datasOk && (
          <div className="space-y-2 rounded-2xl border border-ink-100 bg-ink-50/60 p-4 text-sm">
            <p className="text-ink-800">
              <span className="mr-1">🗓️</span>
              A loja fica fechada <strong>{quantosDias(r.data_inicio, r.data_fim)}</strong>: {periodo(r.data_inicio, r.data_fim)}.
            </p>
            {volta && (
              <p className="text-ink-800">
                <span className="mr-1">↩️</span>
                Volta <strong>{DIAS_LONGOS[diaDaSemana(volta.dia)]} ({ddmm(volta.dia)})</strong>
                {volta.abre ? `, às ${hora(volta.abre)}` : ''}.
              </p>
            )}
            {feriadosDentro.length > 0 && (
              <p className="text-xs text-ink-500">
                Dentro do período: {feriadosDentro.map((f) => `${f.icone} ${f.nome}`).join(' · ')}
              </p>
            )}
            <p className="border-t border-ink-100 pt-2 text-xs leading-relaxed text-ink-500">
              <span className="mr-1">💬</span>
              {O_QUE_A_JULIA_DIZ[r.tipo]}
            </p>
          </div>
        )}

        {problema && (tentou || !(r.tipo === 'feriado' && !r.nome.trim())) && (
          <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{problema}</p>
        )}
      </div>
    </Modal>
  )
}

function CampoDeTexto({
  rotulo,
  valor,
  exemplo,
  dica,
  onMudar,
}: {
  rotulo: string
  valor: string
  exemplo: string
  dica: string
  onMudar: (v: string) => void
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold uppercase tracking-wide text-ink-500">{rotulo}</span>
      <input
        type="text"
        value={valor}
        maxLength={60}
        placeholder={exemplo}
        onChange={(e) => onMudar(e.target.value)}
        className="w-full rounded-2xl border border-ink-200 bg-white px-4 py-2.5 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10"
      />
      <span className="text-xs text-ink-400">{dica}</span>
    </label>
  )
}

/** O primeiro dia em que a loja abre depois do período (prévia do formulário; quem decide depois é o banco). */
function voltaDepois(
  fim: string,
  dias: Map<string, DiaDoCalendario>,
  semana: ReturnType<typeof semanaDoBanco>,
  ignorarRegra: string | null,
): { dia: string; abre: string | null } | null {
  for (let i = 1; i <= 75; i++) {
    const dia = somaDias(fim, i)
    const d = dias.get(dia)
    if (d) {
      const outraRegra = d.regra_id && d.regra_id !== ignorarRegra
      const feriadoFechado = d.feriado_fecha && !d.aberto_no_feriado
      if (d.semanal_aberto && !outraRegra && !feriadoFechado) return { dia, abre: d.abre }
    } else {
      const s = semana(diaDaSemana(dia))
      const feriado = feriadosDoAno(anoDe(dia)).find((f) => f.data === dia && f.fecha_por_padrao)
      if (s.aberto && !feriado) return { dia, abre: s.abre }
    }
  }
  return null
}

function feriadosNoPeriodo(de: string, ate: string) {
  const lista: { nome: string; icone: string; fecha: boolean }[] = []
  const vistos = new Set<string>()
  for (let ano = anoDe(de); ano <= anoDe(ate); ano++) {
    for (const f of feriadosDoAno(ano)) {
      if (f.data < de || f.data > ate || f.tipo === 'comemorativa' || vistos.has(f.nome)) continue
      vistos.add(f.nome)
      lista.push({ nome: f.nome, icone: iconeDoFeriado(f.codigo) ?? '📅', fecha: f.fecha_por_padrao })
    }
  }
  return lista
}
