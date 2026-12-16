import { supabase } from './supabase'

/**
 * Acesso da agência ("Abrir painel da loja" no Painel Empresarial).
 *
 * O Painel Empresarial abre esta página com `?agencia=<token>&loja=<tenant_id>`.
 * O token é um link de login de uso único do usuário "Wissen (agência)" -- nunca
 * o login Google do dono. Aqui o token vira sessão, a loja escolhida fica
 * guardada e a URL é limpa (o token não pode ficar no histórico).
 *
 * Quais lojas a agência abre é o banco que decide (store_agency_access + RLS).
 */

const CHAVE_LOJA = 'wissen_agencia_loja'

export function lojaDaAgencia(): string | null {
  try {
    return window.localStorage.getItem(CHAVE_LOJA)
  } catch {
    return null
  }
}

export function guardarLojaDaAgencia(tenantId: string) {
  try {
    window.localStorage.setItem(CHAVE_LOJA, tenantId)
  } catch {
    // sem localStorage (aba anônima bloqueada): a loja vale só até recarregar
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Lê e tira o token da URL na hora em que o módulo carrega, antes de qualquer tela. */
function lerDaUrl(): { token: string; loja: string | null } | null {
  if (typeof window === 'undefined') return null
  const url = new URL(window.location.href)
  const token = url.searchParams.get('agencia')
  if (!token) return null
  const loja = url.searchParams.get('loja')
  url.searchParams.delete('agencia')
  url.searchParams.delete('loja')
  window.history.replaceState(null, '', url.pathname + url.search + url.hash)
  return { token, loja: loja && UUID.test(loja) ? loja : null }
}

const pedido = lerDaUrl()

/** A página abriu com um link da agência (o login espera ele ser trocado por sessão). */
export const chegouComLinkDaAgencia = Boolean(pedido)

/** Aviso para a tela de login quando o link não serviu (já usado ou vencido). */
export let avisoDaAgencia: string | null = null

let entrada: Promise<void> | null = null

/**
 * Troca o token do link por uma sessão. Chamado uma vez pelo AuthProvider antes
 * de ler a sessão; sem token na URL não faz nada.
 */
export function entrarComLinkDaAgencia(): Promise<void> {
  if (!pedido) return Promise.resolve()
  entrada ??= (async () => {
    if (pedido.loja) guardarLojaDaAgencia(pedido.loja)
    const { error } = await supabase.auth.verifyOtp({ token_hash: pedido.token, type: 'magiclink' })
    if (error) {
      avisoDaAgencia =
        'Este link de acesso da agência já foi usado ou venceu. Volte ao Painel Empresarial e clique em "Abrir painel da loja" de novo.'
    }
  })()
  return entrada
}
