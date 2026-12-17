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

// Simulador da Júlia (Painel Empresarial): UMA chamada do modelo com
// ferramentas, com o prompt inteiro da Júlia (passa de 100 mil caracteres). O
// Painel executa as ferramentas (só leitura de estoque e da loja) e chama de
// novo. Usa a Responses API da OpenAI, como o nó do n8n (OpenAI Chat Model 1.3);
// entra e sai no formato de chat (messages / tool_calls), convertido aqui.
// Mesmas travas: segredo, modelos permitidos e limite de tamanho.
const PAPEIS = new Set(['system', 'user', 'assistant', 'tool'])

/** messages (formato chat) -> input da Responses API. */
export function paraEntradaDaResponses(messages) {
  const entrada = []
  for (const m of messages) {
    const papel = PAPEIS.has(m?.role) ? m.role : 'user'
    if (papel === 'tool') {
      entrada.push({ type: 'function_call_output', call_id: String(m?.tool_call_id ?? ''), output: String(m?.content ?? '') })
      continue
    }
    const texto = m?.content == null ? '' : String(m.content)
    if (texto) entrada.push({ role: papel, content: texto })
    if (papel === 'assistant' && Array.isArray(m.tool_calls)) {
      for (const c of m.tool_calls.slice(0, 8)) {
        entrada.push({
          type: 'function_call',
          call_id: String(c?.id ?? ''),
          name: String(c?.function?.name ?? ''),
          arguments: String(c?.function?.arguments ?? '{}'),
        })
      }
    }
  }
  return entrada
}

function ferramentaLimpa(f) {
  return {
    type: 'function',
    name: String(f?.function?.name ?? '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
    description: String(f?.function?.description ?? '').slice(0, 4000),
    parameters: f?.function?.parameters && typeof f.function.parameters === 'object' ? f.function.parameters : { type: 'object', properties: {} },
    strict: false,
  }
}

/** Resposta da Responses API -> formato chat (choices[0].message com tool_calls). */
export function paraRespostaDeChat(json) {
  const saida = Array.isArray(json?.output) ? json.output : []
  const textos = []
  const chamadas = []
  for (const item of saida) {
    if (item?.type === 'message') {
      for (const parte of item.content ?? []) if (parte?.type === 'output_text' && parte.text) textos.push(parte.text)
    } else if (item?.type === 'function_call') {
      chamadas.push({ id: item.call_id, type: 'function', function: { name: item.name, arguments: item.arguments ?? '{}' } })
    }
  }
  return {
    choices: [{ message: { role: 'assistant', content: textos.length ? textos.join('\n\n') : null, ...(chamadas.length ? { tool_calls: chamadas } : {}) } }],
    usage: json?.usage ?? null,
  }
}

router.post('/ia-julia', async (req, res) => {
  if (!autorizado(req)) return res.status(401).json({ error: 'Não autorizado.' })
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: 'IA não configurada.' })

  const { model, messages, tools, reasoning_effort: esforco } = req.body || {}
  if (!MODELOS.has(String(model || '').toLowerCase())) return res.status(400).json({ error: 'Modelo não permitido.' })
  const tamanho = JSON.stringify(messages || []).length + JSON.stringify(tools || []).length
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 80 || tamanho > 600000) {
    return res.status(400).json({ error: 'Pedido fora do limite.' })
  }
  if (tools !== undefined && (!Array.isArray(tools) || tools.length > 20)) return res.status(400).json({ error: 'Ferramentas fora do limite.' })

  const corpo = {
    model,
    input: paraEntradaDaResponses(messages),
    store: false,
    ...(Array.isArray(tools) && tools.length ? { tools: tools.map(ferramentaLimpa) } : {}),
    ...(['minimal', 'low', 'medium', 'high'].includes(esforco) ? { reasoning: { effort: esforco } } : {}),
  }

  try {
    const resposta = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(52000),
    })
    const texto = await resposta.text()
    if (!resposta.ok) return res.status(resposta.status).type('application/json').send(texto)
    let json = null
    try {
      json = JSON.parse(texto)
    } catch {
      return res.status(502).json({ error: 'Resposta da IA fora do formato.' })
    }
    res.json(paraRespostaDeChat(json))
  } catch (erro) {
    res.status(504).json({ error: erro?.name === 'TimeoutError' ? 'A IA demorou demais.' : 'IA inacessível.' })
  }
})

export default router
