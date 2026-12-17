import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../core/supabase'
import { isDemo } from '../../demo/demo'
import {
  agoraNoFuso,
  anoDe,
  calendarioLocal,
  deslocamentoDoFuso,
  montaDia,
  situacaoLocal,
  somaDias,
  traduzErroDoCalendario,
  type DiaDoCalendario,
  type NovaRegra,
  type RegraDoCalendario,
  type SituacaoDaLoja,
} from '../../core/calendario'

interface Opcoes {
  tenantId: string | null | undefined
  /** stores.business_hours cru (só a demonstração usa; na loja de verdade quem lê é o banco). */
  businessHours: unknown
  fuso: string
}

/**
 * Os dados do Calendário Wissen.
 *
 * Na loja de verdade tudo vem do banco: as regras (loja_calendario, com RLS),
 * cada dia do ano (calendario_da_loja) e a situação de agora (situacao_da_loja,
 * a mesma que a Júlia lê). Na demonstração do painel não existe banco: as
 * regras ficam na memória da aba e os dias saem da cópia em core/calendario.
 */
export function useCalendario({ tenantId, businessHours, fuso }: Opcoes) {
  const demo = isDemo()
  const [regras, setRegras] = useState<RegraDoCalendario[]>([])
  const [anos, setAnos] = useState<Record<number, DiaDoCalendario[]>>({})
  const [situacao, setSituacao] = useState<SituacaoDaLoja | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  const agora = agoraNoFuso(fuso)
  const hoje = agora.dia
  const anosPedidos = useRef<Set<number>>(new Set([anoDe(hoje), anoDe(hoje) + 1]))
  // Só a resposta da carga mais nova vale (o lojista pode trocar de mês rápido).
  const geracao = useRef(0)
  const regrasRef = useRef<RegraDoCalendario[]>([])
  const horasRef = useRef<unknown>(businessHours)
  horasRef.current = businessHours

  const leRegras = useCallback(async (): Promise<RegraDoCalendario[]> => {
    const { data, error } = await supabase
      .from('loja_calendario')
      .select('*')
      .eq('tenant_id', tenantId as string)
      .order('data_inicio')
    if (error) throw new Error(error.message)
    return (data ?? []) as RegraDoCalendario[]
  }, [tenantId])

  const leAno = useCallback(
    async (ano: number, regrasAtuais: RegraDoCalendario[]): Promise<DiaDoCalendario[]> => {
      const de = montaDia(ano, 1, 1)
      const ate = montaDia(ano, 12, 31)
      if (demo) return calendarioLocal(horasRef.current, regrasAtuais, de, ate)
      const { data, error } = await supabase.rpc('calendario_da_loja', { p_tenant: tenantId, p_de: de, p_ate: ate })
      if (error) throw new Error(error.message)
      if (!Array.isArray(data)) throw new Error('O calendário não respondeu.')
      return data as DiaDoCalendario[]
    },
    [demo, tenantId],
  )

  const leSituacao = useCallback(
    async (regrasAtuais: RegraDoCalendario[], instante?: { dia: string; hora: string }): Promise<SituacaoDaLoja | null> => {
      const alvo = instante ?? agoraNoFuso(fuso)
      if (demo) {
        return situacaoLocal(calendarioLocal(horasRef.current, regrasAtuais, alvo.dia, somaDias(alvo.dia, 75)), alvo)
      }
      const p_agora = instante ? `${alvo.dia}T${alvo.hora}:00${deslocamentoDoFuso(fuso, alvo.dia)}` : new Date().toISOString()
      const { data, error } = await supabase.rpc('situacao_da_loja', { p_tenant: tenantId, p_agora })
      if (error || !data || typeof data !== 'object') return null
      return data as SituacaoDaLoja
    },
    [demo, fuso, tenantId],
  )

  /** Recarrega tudo: regras, os anos já abertos e a situação de agora. */
  const recarrega = useCallback(async () => {
    if (!tenantId) return
    const minha = ++geracao.current
    setCarregando(true)
    setErro(null)
    try {
      const novasRegras = await leRegras()
      const lista = [...anosPedidos.current].sort()
      const dias = await Promise.all(lista.map((ano) => leAno(ano, novasRegras)))
      const novaSituacao = await leSituacao(novasRegras)
      if (minha !== geracao.current) return
      regrasRef.current = novasRegras
      setRegras(novasRegras)
      setAnos(Object.fromEntries(lista.map((ano, i) => [ano, dias[i]])))
      setSituacao(novaSituacao)
    } catch (e) {
      if (minha !== geracao.current) return
      setErro(e instanceof Error && e.message ? e.message : 'Não foi possível carregar o calendário.')
    } finally {
      if (minha === geracao.current) setCarregando(false)
    }
  }, [leAno, leRegras, leSituacao, tenantId])

  /** Garante os dias de um ano (quando o lojista navega para outro ano). */
  const garanteAno = useCallback(
    async (ano: number) => {
      if (!tenantId || anosPedidos.current.has(ano)) return
      anosPedidos.current.add(ano)
      const minha = geracao.current
      try {
        const dias = await leAno(ano, regrasRef.current)
        if (minha !== geracao.current) return
        setAnos((atual) => ({ ...atual, [ano]: dias }))
      } catch {
        anosPedidos.current.delete(ano)
      }
    },
    [leAno, tenantId],
  )

  useEffect(() => {
    anosPedidos.current = new Set([anoDe(hoje), anoDe(hoje) + 1])
    void recarrega()
    // Troca de loja (agência) recomeça do zero; o dia de hoje entra só na primeira carga.
  }, [tenantId]) // eslint-disable-line react-hooks/exhaustive-deps

  const salva = useCallback(
    async (nova: NovaRegra, id?: string | null) => {
      if (!tenantId) throw new Error('Loja não encontrada.')
      const linha = {
        tenant_id: tenantId,
        tipo: nova.tipo,
        data_inicio: nova.data_inicio,
        data_fim: nova.data_fim,
        nome: (nova.nome ?? '').trim() || null,
      }
      const { error } = id
        ? await supabase.from('loja_calendario').update(linha).eq('id', id).eq('tenant_id', tenantId).select('id').single()
        : await supabase.from('loja_calendario').insert(linha).select('id').single()
      if (error) throw new Error(traduzErroDoCalendario(error.message))
      await recarrega()
    },
    [recarrega, tenantId],
  )

  const remove = useCallback(
    async (id: string) => {
      if (!tenantId) throw new Error('Loja não encontrada.')
      const { error } = await supabase.from('loja_calendario').delete().eq('id', id).eq('tenant_id', tenantId)
      if (error) throw new Error(traduzErroDoCalendario(error.message))
      await recarrega()
    },
    [recarrega, tenantId],
  )

  /** O que a Júlia teria em mãos naquele dia, ao meio-dia (para a prévia do dia). */
  const previa = useCallback((dia: string) => leSituacao(regrasRef.current, { dia, hora: '12:00' }), [leSituacao])

  const dias = useMemo(() => {
    const mapa = new Map<string, DiaDoCalendario>()
    for (const ano of Object.keys(anos).map(Number).sort()) for (const d of anos[ano]) mapa.set(d.data, d)
    return mapa
  }, [anos])

  return { hoje, regras, dias, situacao, carregando, erro, recarrega, garanteAno, salva, remove, previa }
}
