// Rota interna: IA do relatório semanal do Painel Empresarial.
//
// A chave da OpenAI mora só aqui (a mesma da ficha técnica). O Painel Empresarial
// manda o pedido já montado, com o segredo compartilhado INTERNAL_API_SECRET no
// cabeçalho, e recebe a resposta da OpenAI. A chave nunca sai deste servidor.
//
// Travas: segredo em comparação de tempo constante, só os modelos permitidos,
// no máximo 2 mensagens e 60 mil caracteres, e resposta obrigatoriamente em JSON.

import crypto from 'node:crypto'
import { Router } from 'express'

const router = Router()

const MODELOS = new Set(
  String(process.env.INTERNAL_AI_MODELS || 'gpt-6-luna,gpt-5.6-luna,gpt-5-mini,gpt-5-nano')
    .split(',')
    .map((m) => m.trim().toLowerCase())
    .filter(Boolean),
)

function autorizado(req) {
  const esperado = process.env.INTERNAL_API_SECRET || ''
  const recebido = String(req.headers['x-wissen-interno'] || '')
  if (esperado.length < 32 || recebido.length !== esperado.length) return false
  return crypto.timingSafeEqual(Buffer.from(recebido), Buffer.from(esperado))
}

router.post('/ia-relatorio', async (req, res) => {
  if (!autorizado(req)) return res.status(401).json({ error: 'Não autorizado.' })
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: 'IA não configurada.' })

  const { model, messages, response_format: formato, reasoning_effort: esforco } = req.body || {}
  const texto = JSON.stringify(messages || [])
  if (!MODELOS.has(String(model || '').toLowerCase())) return res.status(400).json({ error: 'Modelo não permitido.' })
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 2 || texto.length > 60000) {
    return res.status(400).json({ error: 'Pedido fora do limite.' })
  }
  if (formato?.type !== 'json_schema') return res.status(400).json({ error: 'Formato não permitido.' })

  const corpo = {
    model,
    messages: messages.map((m) => ({ role: m.role === 'system' ? 'system' : 'user', content: String(m.content ?? '') })),
    response_format: formato,
    ...(['minimal', 'low', 'medium'].includes(esforco) ? { reasoning_effort: esforco } : {}),
  }

  try {
    const resposta = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(30000),
    })
    const texto = await resposta.text()
    res.status(resposta.status).type('application/json').send(texto)
  } catch (erro) {
    res.status(504).json({ error: erro?.name === 'TimeoutError' ? 'A IA demorou demais.' : 'IA inacessível.' })
  }
})

// Simulador da Júlia (Painel Empresarial): UMA chamada de chat com ferramentas,
// com o prompt inteiro da Júlia (passa de 100 mil caracteres). O Painel executa
// as ferramentas (só leitura de estoque e da loja) e chama de novo. Mesmas
// travas: segredo, modelos permitidos e limite de tamanho.
const PAPEIS = new Set(['system', 'user', 'assistant', 'tool'])

function mensagemLimpa(m) {
  const papel = PAPEIS.has(m?.role) ? m.role : 'user'
  const limpa = { role: papel, content: m?.content == null ? null : String(m.content) }
  if (papel === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length) {
    limpa.tool_calls = m.tool_calls.slice(0, 8).map((c) => ({
      id: String(c?.id ?? ''),
      type: 'function',
      function: { name: String(c?.function?.name ?? ''), arguments: String(c?.function?.arguments ?? '{}') },
    }))
  }
  if (papel === 'tool') limpa.tool_call_id = String(m?.tool_call_id ?? '')
  if (limpa.content === null && !limpa.tool_calls) limpa.content = ''
  return limpa
}

function ferramentaLimpa(f) {
  return {
    type: 'function',
    function: {
      name: String(f?.function?.name ?? '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
      description: String(f?.function?.description ?? '').slice(0, 4000),
      parameters: f?.function?.parameters && typeof f.function.parameters === 'object' ? f.function.parameters : { type: 'object', properties: {} },
    },
  }
}

router.post('/ia-julia', async (req, res) => {
  if (!autorizado(req)) return res.status(401).json({ error: 'Não autorizado.' })
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: 'IA não configurada.' })

  const { model, messages, tools, temperature, reasoning_effort: esforco } = req.body || {}
  if (!MODELOS.has(String(model || '').toLowerCase())) return res.status(400).json({ error: 'Modelo não permitido.' })
  const tamanho = JSON.stringify(messages || []).length + JSON.stringify(tools || []).length
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 80 || tamanho > 600000) {
    return res.status(400).json({ error: 'Pedido fora do limite.' })
  }
  if (tools !== undefined && (!Array.isArray(tools) || tools.length > 20)) return res.status(400).json({ error: 'Ferramentas fora do limite.' })

  const corpo = {
    model,
    messages: messages.map(mensagemLimpa),
    ...(Array.isArray(tools) && tools.length ? { tools: tools.map(ferramentaLimpa) } : {}),
    ...(typeof temperature === 'number' && temperature >= 0 && temperature <= 2 ? { temperature } : {}),
    ...(['minimal', 'low', 'medium', 'high'].includes(esforco) ? { reasoning_effort: esforco } : {}),
  }

  try {
    const resposta = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(52000),
    })
    const texto = await resposta.text()
    res.status(resposta.status).type('application/json').send(texto)
  } catch (erro) {
    res.status(504).json({ error: erro?.name === 'TimeoutError' ? 'A IA demorou demais.' : 'IA inacessível.' })
  }
})

export default router
