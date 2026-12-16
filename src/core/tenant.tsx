import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { supabase } from './supabase'
import { useAuth } from './auth'
import { guardarLojaDaAgencia, lojaDaAgencia } from './agencia'
import type {
  AgentPrompt,
  AgentType,
  GoogleCredentials,
  Salesperson,
  Store,
  Tenant,
  TenantChannel,
  TenantSettings,
} from './types'

interface TenantValue {
  store: Store | null
  tenant: Tenant | null
  settings: TenantSettings | null
  channel: TenantChannel | null
  agents: AgentPrompt[]
  salespeople: Salesperson[]
  google: GoogleCredentials | null
  /** Loja bloqueada pelo Painel Empresarial (inadimplência, manutenção…). */
  block: StoreBlock | null
  /**
   * Quem está logado é a agência (usuário "Wissen (agência)"), não o dono.
   * Vem do "Abrir painel da loja" do Painel Empresarial.
   */
  agencia: AcessoDaAgencia | null
  /** E-mail do dono da loja (o da sessão quando é o dono; o do dono quando é a agência). */
  ownerEmail: string | null
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
  updateStore: (patch: Partial<Store>) => Promise<void>
  updateTenant: (patch: Partial<Tenant>) => Promise<void>
  updateSettings: (patch: Partial<TenantSettings>) => Promise<void>
  updateAgent: (type: AgentType, systemPrompt: string) => Promise<void>
  /** Só para a agência: troca a loja aberta. */
  trocarLoja: (tenantId: string) => Promise<void>
}

export interface AcessoDaAgencia {
  lojas: { tenant_id: string; name: string }[]
  /** A loja está bloqueada no Painel Empresarial (a agência entra mesmo assim). */
  bloqueio: StoreBlock | null
}

export interface StoreBlock {
  reason: string
  blocked_at: string
}

const TenantContext = createContext<TenantValue | null>(null)

export function TenantProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [store, setStore] = useState<Store | null>(null)
  const [tenant, setTenant] = useState<Tenant | null>(null)
  const [settings, setSettings] = useState<TenantSettings | null>(null)
  const [channel, setChannel] = useState<TenantChannel | null>(null)
  const [agents, setAgents] = useState<AgentPrompt[]>([])
  const [salespeople, setSalespeople] = useState<Salesperson[]>([])
  const [google, setGoogle] = useState<GoogleCredentials | null>(null)
  const [block, setBlock] = useState<StoreBlock | null>(null)
  const [agencia, setAgencia] = useState<AcessoDaAgencia | null>(null)
  const [ownerEmail, setOwnerEmail] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  /**
   * Só a PRIMEIRA carga pode ligar `loading`.
   *
   * O AppShell troca a rota inteira por um spinner enquanto `loading` está
   * ligado. Como o refresh() religava essa bandeira, todo salvamento — cadastrar
   * um vendedor, por exemplo — desmontava a tela e a montava de novo: o estado
   * local morria junto, e a Implementação voltava para a etapa gravada em
   * `onboarding_step`. Era isso que jogava o lojista para a etapa 4 a cada
   * vendedor cadastrado, no meio do cadastro.
   *
   * Depois da primeira carga, um refresh() apenas atualiza os dados em silêncio.
   */
  const jaCarregou = useRef(false)

  /**
   * Carrega a loja do usuário logado. Se ela ainda não existe — ou existe sem
   * tenant vinculado — a função bootstrap_store() no banco cria loja, tenant,
   * settings e os três agentes de uma vez só.
   */
  const load = useCallback(async () => {
    if (!user) {
      setStore(null)
      setTenant(null)
      setSettings(null)
      setChannel(null)
      setAgents([])
      setSalespeople([])
      setGoogle(null)
      setBlock(null)
      setAgencia(null)
      setOwnerEmail(null)
      jaCarregou.current = false
      setLoading(false)
      return
    }

    if (!jaCarregou.current) setLoading(true)
    setError(null)

    try {
      const selectStore = () =>
        supabase.from('stores').select('*').eq('owner_id', user.id).order('created_at').limit(1).maybeSingle()

      let { data: found, error: findError } = await selectStore()
      if (findError) throw findError

      let current = found as Store | null
      let acessoDaAgencia: AcessoDaAgencia | null = null

      // Sem loja própria: pode ser o usuário da agência, aberto pelo Painel
      // Empresarial. Ele nunca ganha loja nova (bootstrap_store recusa).
      if (!current) {
        const acessos = await supabase.from('store_agency_access').select('tenant_id').eq('user_id', user.id)
        const ids = acessos.error ? [] : ((acessos.data ?? []) as { tenant_id: string }[]).map((a) => a.tenant_id)
        if (ids.length) {
          const { data: lojas, error: lojasError } = await supabase.from('stores').select('*').in('tenant_id', ids).order('name')
          if (lojasError) throw lojasError
          const todas = (lojas ?? []) as Store[]
          const escolhida = lojaDaAgencia()
          current = todas.find((l) => l.tenant_id === escolhida) ?? todas[0] ?? null
          if (!current) throw new Error('Nenhuma loja liberada para a agência. Abra pelo Painel Empresarial.')
          acessoDaAgencia = {
            lojas: todas.filter((l) => l.tenant_id).map((l) => ({ tenant_id: l.tenant_id as string, name: l.name })),
            bloqueio: null,
          }
        }
      }

      if (!acessoDaAgencia && (!current || !current.tenant_id)) {
        const fallbackName =
          current?.name || (user.user_metadata?.full_name as string | undefined) || 'Minha Loja'

        const { error: rpcError } = await supabase.rpc('bootstrap_store', { p_nome: fallbackName })
        if (rpcError) throw rpcError

        const retry = await selectStore()
        if (retry.error) throw retry.error
        current = retry.data as Store | null
      }

      if (!current?.tenant_id) throw new Error('Não foi possível vincular a loja a um tenant.')

      const tenantId = current.tenant_id

      // Bloqueio feito no Painel Empresarial. Com a loja bloqueada, o RLS já nega
      // o resto dos dados; aqui só lemos o motivo para mostrar ao lojista. Se a
      // migração 0039 ainda não foi aplicada, a tabela não existe e seguimos normal.
      const blockRes = await supabase.from('store_access_blocks').select('reason,blocked_at').eq('tenant_id', tenantId).maybeSingle()
      const bloqueio = blockRes.error ? null : ((blockRes.data as StoreBlock | null) ?? null)
      // A agência entra mesmo com a loja bloqueada: o aviso vai para a faixa da agência.
      setBlock(acessoDaAgencia ? null : bloqueio)
      setAgencia(acessoDaAgencia ? { ...acessoDaAgencia, bloqueio } : null)
      if (acessoDaAgencia) {
        const dono = await supabase.rpc('store_owner_email', { p_tenant: tenantId })
        setOwnerEmail(dono.error ? null : ((dono.data as string | null) ?? null))
      } else {
        setOwnerEmail(user.email?.toLowerCase() ?? null)
      }

      const [tenantRes, settingsRes, channelRes, agentsRes, peopleRes, googleRes] = await Promise.all([
        supabase.from('tenants').select('*').eq('id', tenantId).maybeSingle(),
        supabase.from('tenant_settings').select('*').eq('tenant_id', tenantId).maybeSingle(),
        supabase.from('tenant_channels').select('*').eq('tenant_id', tenantId).order('created_at').limit(1).maybeSingle(),
        supabase.from('tenant_agents').select('*').eq('tenant_id', tenantId),
        supabase.from('salespeople').select('*').eq('tenant_id', tenantId).order('created_at'),
        supabase
          .from('tenant_google_credentials')
          .select('tenant_id,email,calendar_id,expires_at')
          .eq('tenant_id', tenantId)
          .maybeSingle(),
      ])

      setStore(current)
      setTenant((tenantRes.data as Tenant | null) ?? null)
      setSettings((settingsRes.data as TenantSettings | null) ?? null)
      setChannel((channelRes.data as TenantChannel | null) ?? null)
      setAgents((agentsRes.data as AgentPrompt[] | null) ?? [])
      setSalespeople((peopleRes.data as Salesperson[] | null) ?? [])
      setGoogle((googleRes.data as GoogleCredentials | null) ?? null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível carregar os dados da loja.')
    } finally {
      jaCarregou.current = true
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    void load()
  }, [load])

  const updateStore = useCallback(
    async (patch: Partial<Store>) => {
      if (!store) return
      const { data, error: updateError } = await supabase
        .from('stores')
        .update(patch)
        .eq('id', store.id)
        .select('*')
        .single()
      if (updateError) throw updateError
      setStore(data as Store)
    },
    [store],
  )

  const updateTenant = useCallback(
    async (patch: Partial<Tenant>) => {
      if (!tenant) return
      const { data, error: updateError } = await supabase
        .from('tenants')
        .update(patch)
        .eq('id', tenant.id)
        .select('*')
        .single()
      if (updateError) throw updateError
      setTenant(data as Tenant)
    },
    [tenant],
  )

  const updateSettings = useCallback(
    async (patch: Partial<TenantSettings>) => {
      if (!store?.tenant_id) return
      const { data, error: updateError } = await supabase
        .from('tenant_settings')
        .upsert({ tenant_id: store.tenant_id, ...patch }, { onConflict: 'tenant_id' })
        .select('*')
        .single()
      if (updateError) throw updateError
      setSettings(data as TenantSettings)
    },
    [store],
  )

  const updateAgent = useCallback(
    async (type: AgentType, systemPrompt: string) => {
      if (!store?.tenant_id) return
      const existing = agents.find((agent) => agent.agent_type === type)

      const { data, error: updateError } = existing
        ? await supabase
            .from('tenant_agents')
            .update({ system_prompt: systemPrompt, updated_at: new Date().toISOString() })
            .eq('id', existing.id)
            .select('*')
            .single()
        : await supabase
            .from('tenant_agents')
            .insert({ tenant_id: store.tenant_id, agent_type: type, system_prompt: systemPrompt })
            .select('*')
            .single()

      if (updateError) throw updateError

      const saved = data as AgentPrompt
      setAgents((prev) => {
        const rest = prev.filter((agent) => agent.id !== saved.id)
        return [...rest, saved]
      })
    },
    [store, agents],
  )

  const trocarLoja = useCallback(
    async (tenantId: string) => {
      guardarLojaDaAgencia(tenantId)
      jaCarregou.current = false
      await load()
    },
    [load],
  )

  const value = useMemo<TenantValue>(
    () => ({
      store,
      tenant,
      settings,
      channel,
      agents,
      salespeople,
      google,
      block,
      agencia,
      ownerEmail,
      loading,
      error,
      refresh: load,
      updateStore,
      updateTenant,
      updateSettings,
      updateAgent,
      trocarLoja,
    }),
    [store, tenant, settings, channel, agents, salespeople, google, block, agencia, ownerEmail, loading, error, load, updateStore, updateTenant, updateSettings, updateAgent, trocarLoja],
  )

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>
}

export function useTenant(): TenantValue {
  const ctx = useContext(TenantContext)
  if (!ctx) throw new Error('useTenant precisa estar dentro de <TenantProvider>')
  return ctx
}
