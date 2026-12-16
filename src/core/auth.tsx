import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase } from './supabase'
import { DEMO_SESSAO, DEMO_USUARIO, isDemo, sairDemo } from '../demo/demo'
import { chegouComLinkDaAgencia, entrarComLinkDaAgencia } from './agencia'

interface AuthValue {
  session: Session | null
  user: User | null
  loading: boolean
  signInWithGoogle: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(isSupabaseConfigured)
  // Link "Abrir painel da loja" do Painel Empresarial: nada de mostrar o login
  // (ou a loja de outra sessão) enquanto o link não vira sessão.
  const [entrandoComLink, setEntrandoComLink] = useState(isSupabaseConfigured && chegouComLinkDaAgencia)

  useEffect(() => {
    if (!isSupabaseConfigured) return

    void entrarComLinkDaAgencia()
      .then(() => supabase.auth.getSession())
      .then(({ data }) => {
        setSession(data.session)
        setLoading(false)
      })
      .finally(() => setEntrandoComLink(false))

    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      setLoading(false)
    })

    return () => sub.subscription.unsubscribe()
  }, [])

  const value = useMemo<AuthValue>(
    () =>
      // Demonstração do painel: usuário de mentira, sem sessão no Supabase.
      // "Sair" encerra a demonstração e volta para a tela de login.
      isDemo()
        ? {
            session: DEMO_SESSAO,
            user: DEMO_USUARIO,
            loading: false,
            async signInWithGoogle() {},
            async signOut() {
              sairDemo()
            },
          }
        : {
      session,
      user: session?.user ?? null,
      loading: loading || entrandoComLink,
      async signInWithGoogle() {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: window.location.origin,
            queryParams: { prompt: 'select_account' },
          },
        })
        if (error) throw error
      },
      async signOut() {
        await supabase.auth.signOut()
      },
    },
    [session, loading, entrandoComLink],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth precisa estar dentro de <AuthProvider>')
  return ctx
}
