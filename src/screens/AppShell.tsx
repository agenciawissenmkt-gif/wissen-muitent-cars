import { useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { useAuth } from '../core/auth'
import { useTenant } from '../core/tenant'
import { isDemo } from '../demo/demo'
import { Logo } from '../ui/Logo'
import { Spinner } from '../ui/Button'
import { CarIcon, ChartIcon, KeyIcon, LockIcon, LogoutIcon, MenuIcon, PlugIcon, ReportIcon, SettingsIcon } from '../ui/icons'

interface NavItem {
  to: string
  label: string
  icon: ReactNode
}

/** Ordem fixa do menu: Estoque, Carros oferecidos, Visão Geral, Relatórios, Integrações e Implementação por último. */
const NAV: NavItem[] = [
  { to: '/estoque', label: 'Estoque de Veículos', icon: <CarIcon /> },
  { to: '/carros-oferecidos', label: 'Carros oferecidos', icon: <KeyIcon /> },
  { to: '/visao-geral', label: 'Visão Geral', icon: <ChartIcon /> },
  { to: '/relatorios', label: 'Relatórios', icon: <ReportIcon /> },
  { to: '/integracoes', label: 'Integrações', icon: <PlugIcon /> },
  { to: '/implementacao', label: 'Implementação', icon: <SettingsIcon /> },
]

function NavItems({ onNavigate }: { onNavigate?: () => void }) {
  const { store } = useTenant()
  const pendingOnboarding = store ? store.onboarding_step !== 'concluido' : false

  return (
    <nav className="flex flex-col gap-1">
      {NAV.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          onClick={onNavigate}
          className={({ isActive }) =>
            `group relative flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition-all ${
              isActive ? 'bg-brand-600 text-white shadow-lg shadow-brand-600/25' : 'text-ink-500 hover:bg-ink-100 hover:text-ink-900'
            }`
          }
        >
          {item.icon}
          <span className="flex-1">{item.label}</span>
          {item.to === '/implementacao' && pendingOnboarding && (
            <span className="size-2 rounded-full bg-amber-400 ring-4 ring-amber-400/20" title="Implementação pendente" />
          )}
        </NavLink>
      ))}
    </nav>
  )
}

function UserCard() {
  const { user, signOut } = useAuth()
  const { store, agencia } = useTenant()
  const name = (user?.user_metadata?.full_name as string | undefined) ?? user?.email ?? ''
  const avatar = user?.user_metadata?.avatar_url as string | undefined

  return (
    <div className="rounded-2xl border border-ink-100 bg-ink-50/70 p-3">
      <div className="flex items-center gap-3">
        {avatar ? (
          <img src={avatar} alt="" className="size-9 rounded-full object-cover" referrerPolicy="no-referrer" />
        ) : (
          <span className="grid size-9 place-items-center rounded-full bg-brand-100 text-sm font-bold text-brand-700">
            {name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-ink-900">{store?.name?.trim() || 'Minha loja'}</span>
          <span className="block truncate text-xs text-ink-500">{agencia ? 'Acesso da agência Wissen' : user?.email}</span>
        </span>
        <button
          type="button"
          onClick={() => void signOut()}
          title="Sair"
          aria-label="Sair"
          className="grid size-8 shrink-0 place-items-center rounded-xl text-ink-400 transition-colors hover:bg-white hover:text-red-600"
        >
          <LogoutIcon className="size-4" />
        </button>
      </div>
    </div>
  )
}

/**
 * Loja bloqueada no Painel Empresarial: nada de estoque nem configurações até a
 * equipe Wissen Cars desbloquear. Os dados continuam guardados.
 */
function SuspendedNotice({ reason }: { reason: string }) {
  const { signOut } = useAuth()
  return (
    <div className="mx-auto grid min-h-[70vh] max-w-lg place-items-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full rounded-3xl border border-ink-100 bg-white p-8 text-center shadow-xl shadow-brand-900/5"
      >
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-amber-50 text-amber-600">
          <LockIcon className="size-7" />
        </span>
        <h1 className="mt-5 text-xl font-extrabold text-ink-900">Sua conta está suspensa</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-500">
          O acesso ao painel e o atendimento automático estão pausados. Nenhum dado da sua loja foi apagado.
        </p>
        <p className="mt-4 rounded-2xl bg-ink-50 px-4 py-3 text-sm text-ink-700">
          <span className="block text-xs font-bold uppercase tracking-wider text-ink-400">Motivo</span>
          {reason}
        </p>
        <p className="mt-4 text-sm text-ink-500">Fale com a equipe Wissen Cars para regularizar e reativar.</p>
        <button
          type="button"
          onClick={() => void signOut()}
          className="mt-6 inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold text-ink-600 hover:bg-ink-100"
        >
          <LogoutIcon className="size-4" /> Sair
        </button>
      </motion.div>
    </div>
  )
}

/** Faixa fixa da demonstração: deixa claro que nada aqui é gravado de verdade. */
function DemoBanner() {
  const { signOut } = useAuth()
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-gradient-to-r from-[#3a0d62] via-brand-700 to-[#5b1a96] px-4 py-2 text-center text-xs text-white">
      <span className="rounded-full bg-white/15 px-2 py-0.5 font-bold uppercase tracking-wider">Demonstração</span>
      <span className="text-brand-100">
        Painel de exemplo com a loja modelo. Pode testar à vontade: nada aqui é gravado e nada é enviado.
      </span>
      <button type="button" onClick={() => void signOut()} className="font-bold underline underline-offset-2 hover:text-brand-200">
        Sair da demonstração
      </button>
    </div>
  )
}

/**
 * Faixa de quem entrou pelo "Abrir painel da loja" do Painel Empresarial: deixa
 * claro que é a agência mexendo na loja do cliente (e em qual loja).
 */
function AgencyBanner() {
  const { signOut } = useAuth()
  const { store, agencia, trocarLoja } = useTenant()
  if (!agencia) return null
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 bg-gradient-to-r from-ink-900 via-brand-800 to-ink-900 px-4 py-2 text-center text-xs text-white">
      <span className="rounded-full bg-white/15 px-2 py-0.5 font-bold uppercase tracking-wider">Agência</span>
      {agencia.lojas.length > 1 ? (
        <label className="flex items-center gap-2">
          <span className="text-brand-100">Você está no painel da loja</span>
          <select
            value={store?.tenant_id ?? ''}
            onChange={(e) => void trocarLoja(e.target.value)}
            className="max-w-[12rem] rounded-lg border border-white/25 bg-white/10 px-2 py-1 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-white/40"
          >
            {agencia.lojas.map((l) => (
              <option key={l.tenant_id} value={l.tenant_id} className="text-ink-900">
                {l.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <span className="text-brand-100">
          Você está no painel da loja <strong className="text-white">{store?.name}</strong>
        </span>
      )}
      {agencia.bloqueio && (
        <span className="rounded-full bg-amber-400/90 px-2 py-0.5 font-bold text-ink-900">Loja bloqueada: {agencia.bloqueio.reason}</span>
      )}
      <button type="button" onClick={() => void signOut()} className="font-bold underline underline-offset-2 hover:text-brand-200">
        Sair
      </button>
    </div>
  )
}

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false)
  const { loading, error, block } = useTenant()
  const location = useLocation()

  return (
    <div className="flex min-h-full bg-ink-50/60">
      {/* Sidebar desktop */}
      <aside className="sticky top-0 hidden h-screen w-72 shrink-0 flex-col justify-between border-r border-ink-100 bg-white px-5 py-6 lg:flex">
        <div>
          <div className="px-1">
            <Logo />
          </div>
          <div className="mt-8">
            <NavItems />
          </div>
        </div>
        <UserCard />
      </aside>

      {/* Topo mobile */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-ink-100 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
          <Logo />
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Abrir menu"
            className="grid size-10 place-items-center rounded-2xl border border-ink-200 text-ink-700"
          >
            <MenuIcon />
          </button>
        </header>

        <AnimatePresence>
          {menuOpen && (
            <div className="fixed inset-0 z-50 lg:hidden">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setMenuOpen(false)}
                className="absolute inset-0 bg-ink-900/40 backdrop-blur-sm"
              />
              <motion.aside
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ type: 'spring', duration: 0.4, bounce: 0 }}
                className="relative flex h-full w-72 flex-col justify-between bg-white px-5 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
              >
                <div>
                  <Logo />
                  <div className="mt-8">
                    <NavItems onNavigate={() => setMenuOpen(false)} />
                  </div>
                </div>
                <UserCard />
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {isDemo() && <DemoBanner />}
        <AgencyBanner />

        <main className="flex-1">
          {loading ? (
            <div className="grid h-[60vh] place-items-center text-brand-600">
              <Spinner className="size-8" />
            </div>
          ) : block ? (
            <SuspendedNotice reason={block.reason} />
          ) : error ? (
            <div className="mx-auto max-w-2xl p-6">
              <div className="rounded-3xl border border-red-200 bg-red-50 p-6">
                <h2 className="text-base font-bold text-red-800">Não foi possível carregar sua loja</h2>
                <p className="mt-2 text-sm text-red-700">{error}</p>
                <p className="mt-3 text-xs text-red-600">
                  Verifique se a migração <code className="font-mono">supabase/migrations/0002_app_layer.sql</code> foi
                  aplicada no seu projeto Supabase.
                </p>
              </div>
            </div>
          ) : (
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
            >
              <Outlet />
            </motion.div>
          )}
        </main>
      </div>
    </div>
  )
}
