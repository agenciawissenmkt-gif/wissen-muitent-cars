import { db, getUserById, getUserFromToken, HttpError } from './db.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Toda rota exige o access token do Supabase e a posse da loja: o usuário só
 * provisiona integrações do tenant vinculado à própria `stores.owner_id` --
 * ou, no caso do usuário da agência, de uma loja que o Painel Empresarial
 * liberou para ela (store_agency_access, "Abrir painel da loja").
 * Devolve a loja, o tenant, as configurações e o e-mail do dono.
 */
export async function requireTenant(req) {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null

  if (!token) throw new HttpError(401, 'Sessão não informada. Faça login novamente.')

  const user = await getUserFromToken(token)
  if (!user?.id) throw new HttpError(401, 'Sessão inválida ou expirada. Faça login novamente.')

  const tenantId = req.body?.tenant_id || req.query?.tenant_id
  if (!tenantId) throw new HttpError(400, 'tenant_id é obrigatório.')
  if (typeof tenantId !== 'string' || !UUID.test(tenantId)) throw new HttpError(400, 'tenant_id inválido.')

  let store = await db.selectOne('stores', `tenant_id=eq.${tenantId}&owner_id=eq.${user.id}&select=*`)
  let agencia = false
  if (!store) {
    const acesso = await db.selectOne('store_agency_access', `tenant_id=eq.${tenantId}&user_id=eq.${user.id}&select=tenant_id`)
    if (acesso) {
      store = await db.selectOne('stores', `tenant_id=eq.${tenantId}&select=*&order=created_at`)
      agencia = Boolean(store)
    }
  }
  if (!store) throw new HttpError(403, 'Loja não encontrada para este usuário.')

  // Quem fala pelo dono (ex.: owner_email no fluxo da Júlia) é sempre o dono, nunca a agência.
  const ownerEmail = agencia ? ((await getUserById(store.owner_id))?.email ?? null) : (user.email ?? null)

  const [tenant, settings] = await Promise.all([
    db.selectOne('tenants', `id=eq.${tenantId}&select=*`),
    db.selectOne('tenant_settings', `tenant_id=eq.${tenantId}&select=*`),
  ])

  if (!tenant) throw new HttpError(404, 'Tenant não encontrado.')

  return { user, store, tenant, settings: settings ?? {}, agencia, ownerEmail }
}

/** Envolve o handler async e transforma HttpError em resposta JSON. */
export function route(handler) {
  return async (req, res) => {
    try {
      await handler(req, res)
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500
      if (status >= 500) console.error('[wissen-cars]', error)
      res.status(status).json({
        error: error.message || 'Erro interno.',
        ...(error.hint ? { hint: error.hint } : {}),
      })
    }
  }
}
