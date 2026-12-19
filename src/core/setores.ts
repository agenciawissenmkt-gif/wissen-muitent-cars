/**
 * Assuntos da loja que não são venda: quem recebe cada um, pelo cargo.
 *
 * Cópia da regra que a Júlia usa no n8n (painel empresarial,
 * server/services/julia-setor.js, pessoaDoSetor). Aqui ela só mostra ao lojista
 * para quem a Júlia passa cada assunto -- quem decide no atendimento é o fluxo.
 *
 *   financeiro (Pix, pagamento, conta, nota fiscal) -> Financeiro; senão Outra função
 *              "financeiro/cobrança/caixa..."; senão o dono
 *   oficina    (mecânico, conserto, pós-venda)      -> Outra função "oficina/mecânica/
 *              pós-venda..."; senão o Gerente; senão o dono
 *   documentos (transferência, despachante, IPVA)   -> Outra função "documentos/
 *              despachante..."; senão o Gerente; senão o dono
 *   rh         (vaga, currículo)                    -> RH; senão Outra função "RH"; senão o dono
 *   dono       (recado pessoal, fornecedor...)      -> o dono
 *
 * A conversa fica 15 minutos com essa pessoa; sem resposta, entra no rodízio, 5
 * minutos por pessoa. Só recebe quem tem acesso à central.
 */
import type { FuncaoNaLoja, Salesperson } from './types'

export type SetorDaLoja = 'financeiro' | 'oficina' | 'documentos' | 'rh' | 'dono'
export type ComoAchou = 'financeiro' | 'rh' | 'gerente' | 'outra funcao' | 'dono'

export const JANELA_DO_SETOR_MIN = 15
export const JANELA_DO_RODIZIO_MIN = 5

export const SETORES_DA_LOJA: { setor: SetorDaLoja; titulo: string; exemplos: string }[] = [
  { setor: 'financeiro', titulo: 'Financeiro', exemplos: 'Pix, pagamento, conta, cobrança, nota fiscal' },
  { setor: 'oficina', titulo: 'Oficina e pós-venda', exemplos: 'mecânico, funilaria, carro pronto, defeito de quem já comprou' },
  { setor: 'documentos', titulo: 'Documentos', exemplos: 'transferência, recibo, despachante, IPVA de carro já vendido' },
  { setor: 'rh', titulo: 'RH', exemplos: 'vaga de emprego, currículo, entrevista' },
  { setor: 'dono', titulo: 'Recados e outros', exemplos: 'recado pessoal, fornecedor, banco, contador, parceria' },
]

const limpa = (t: string | null | undefined) =>
  String(t ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Mesma ordem do tenant_context.equipe: dono, gerente, vendedor, o resto; depois a ordem de cadastro. */
const ORDEM: Record<FuncaoNaLoja, number> = { dono: 0, gerente: 1, vendedor: 2, financeiro: 3, rh: 3, outro: 3 }

/**
 * Quem recebe cada assunto. `comAcesso`: só quem já tem acesso à central (como a
 * Júlia faz); antes de criar a central, passe false para ver como vai ficar.
 * `salespeople` vem na ordem de cadastro (created_at), como no tenant.
 */
export function quemRecebeOsAssuntos(
  salespeople: Salesperson[],
  { comAcesso = true }: { comAcesso?: boolean } = {},
): Record<SetorDaLoja, { pessoa: Salesperson | null; como: ComoAchou | null }> {
  const pode = (p: Salesperson) => Boolean(p.name?.trim()) && (!comAcesso || Number(p.chatwoot_user_id) > 0)
  const equipe = salespeople
    .map((p, i) => ({ p, i }))
    .sort((a, b) => (ORDEM[a.p.funcao ?? 'vendedor'] ?? 3) - (ORDEM[b.p.funcao ?? 'vendedor'] ?? 3) || a.i - b.i)
    .map(({ p }) => p)
  const lista = equipe.filter(pode)
  const comFuncao = (f: FuncaoNaLoja) => lista.filter((p) => (p.funcao ?? 'vendedor') === f)
  const outraFuncao = (rx: RegExp) => lista.filter((p) => p.funcao === 'outro' && rx.test(limpa(p.funcao_detalhe)))

  // Dono: o primeiro dono com acesso (por cadastro); senão o primeiro administrador.
  const porCadastro = salespeople.filter(pode)
  const dono = porCadastro.find((p) => p.funcao === 'dono') ?? porCadastro.find((p) => p.role === 'administrator') ?? null

  const CAMINHO: Record<SetorDaLoja, [ComoAchou, () => Salesperson[]][]> = {
    financeiro: [
      ['financeiro', () => comFuncao('financeiro')],
      ['outra funcao', () => outraFuncao(/financ|cobranc|contas|tesour|fatur|caixa|administrativ/)],
    ],
    oficina: [
      ['outra funcao', () => outraFuncao(/oficina|mecan|manuten|pos venda|posvenda|preparad|funilar|garantia/)],
      ['gerente', () => comFuncao('gerente')],
    ],
    documentos: [
      ['outra funcao', () => outraFuncao(/document|despach|transfer|administrativ|escritorio|secretar/)],
      ['gerente', () => comFuncao('gerente')],
    ],
    rh: [
      ['rh', () => comFuncao('rh')],
      ['outra funcao', () => outraFuncao(/(^| )rh( |$)|recursos humanos|recrut/)],
    ],
    dono: [],
  }

  const resultado = {} as Record<SetorDaLoja, { pessoa: Salesperson | null; como: ComoAchou | null }>
  for (const { setor } of SETORES_DA_LOJA) {
    let achado: { pessoa: Salesperson | null; como: ComoAchou | null } = { pessoa: null, como: null }
    for (const [como, busca] of CAMINHO[setor]) {
      const gente = busca()
      if (gente.length) {
        achado = { pessoa: gente[0], como }
        break
      }
    }
    if (!achado.pessoa) {
      const doDono = dono ?? comFuncao('dono')[0] ?? null
      achado = doDono ? { pessoa: doDono, como: 'dono' } : { pessoa: null, como: null }
    }
    resultado[setor] = achado
  }
  return resultado
}
