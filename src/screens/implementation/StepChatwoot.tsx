import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { supabase } from '../../core/supabase'
import { useTenant } from '../../core/tenant'
import { useAuth } from '../../core/auth'
import { ApiError, chatwootTeam, provisionChatwoot, type ChatwootAgent } from '../../core/api'
import { FUNCOES_NA_LOJA, rotuloDaFuncao, type FuncaoNaLoja, type Salesperson, type SalespersonRole } from '../../core/types'
import { Button } from '../../ui/Button'
import { Input } from '../../ui/Field'
import { useToast } from '../../ui/Feedback'
import { CheckIcon, ChatIcon, PlusIcon, TrashIcon } from '../../ui/icons'
import { InfoNote, StepCard } from './StepCard'
import { JANELA_DO_RODIZIO_MIN, JANELA_DO_SETOR_MIN, SETORES_DA_LOJA, quemRecebeOsAssuntos } from '../../core/setores'

/** Dono e gerente administram a central; o resto da equipe entra como agente. */
function papelDaFuncao(funcao: FuncaoNaLoja): SalespersonRole {
  return funcao === 'dono' || funcao === 'gerente' ? 'administrator' : 'agent'
}

export function StepChatwoot({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const { store, settings, channel, salespeople, refresh, agencia, ownerEmail } = useTenant()
  const { user } = useAuth()
  const tenantId = store?.tenant_id ?? null
  const { toast } = useToast()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [telefone, setTelefone] = useState('')
  const [funcao, setFuncao] = useState<FuncaoNaLoja>('vendedor')
  const [funcaoDetalhe, setFuncaoDetalhe] = useState('')
  const [adding, setAdding] = useState(false)
  const [sincronizando, setSincronizando] = useState(false)
  const [reenviando, setReenviando] = useState(false)
  const [error, setError] = useState<{ message: string; hint?: string } | null>(null)
  const [avisos, setAvisos] = useState<string[]>([])
  const [agentesDaCentral, setAgentesDaCentral] = useState<ChatwootAgent[]>([])

  const provisioned = Boolean(channel?.chatwoot_account_id)

  // O administrador é o dono da conta. Enquanto ele não existir, o formulário
  // fica travado nesse papel: é o token dele que abre a central para tudo que
  // vem depois, então cadastrar vendedor antes só produz uma central meio-feita.
  const admin = salespeople.find((p) => p.role === 'administrator') ?? null
  const faltaAdmin = !admin
  const vendedores = salespeople.filter((p) => (p.funcao ?? 'vendedor') === 'vendedor')
  const funcaoEscolhida: FuncaoNaLoja = faltaAdmin && funcao === 'vendedor' ? 'dono' : funcao

  // Pré-preenche o administrador com quem está logado — é o dono da loja.
  // Se quem está logado é a agência, o dono continua sendo o da loja (não a agência).
  const prefilled = useRef(false)
  useEffect(() => {
    if (prefilled.current || !faltaAdmin || !user) return
    prefilled.current = true
    if (agencia) {
      setName(store?.name ?? '')
      setEmail(ownerEmail ?? '')
      return
    }
    setName((user.user_metadata?.full_name as string | undefined) ?? store?.name ?? '')
    setEmail(user.email ?? '')
  }, [faltaAdmin, user, store?.name, agencia, ownerEmail])

  const carregarAgentes = useCallback(async () => {
    if (!tenantId || !provisioned) return
    try {
      const { agents } = await chatwootTeam(tenantId)
      setAgentesDaCentral(agents)
    } catch {
      /* a checagem de e-mail repetido é um conforto, não pode travar a etapa */
    }
  }, [tenantId, provisioned])

  useEffect(() => {
    void carregarAgentes()
  }, [carregarAgentes])

  async function addPerson(event: FormEvent) {
    event.preventDefault()
    if (!tenantId || !name.trim() || !email.trim()) return
    if (funcaoEscolhida === 'outro' && !funcaoDetalhe.trim()) {
      setError({ message: 'Escreva qual é a função dessa pessoa (ex.: despachante, recepção).' })
      return
    }

    // O primeiro cadastro administra a central, seja qual for a função.
    const papel: SalespersonRole = faltaAdmin ? 'administrator' : papelDaFuncao(funcaoEscolhida)
    const emailLimpo = email.trim().toLowerCase()

    // Avisar antes de gravar, e não depois de o Chatwoot recusar lá na frente.
    const naEquipe = salespeople.find((p) => p.email.toLowerCase() === emailLimpo)
    if (naEquipe) {
      setError({
        message: `${emailLimpo} já está na equipe desta loja, como ${rotuloDaFuncao(naEquipe.funcao, naEquipe.funcao_detalhe).toLowerCase()}.`,
        hint: 'Use outro e-mail ou remova a pessoa da lista antes de cadastrar de novo.',
      })
      return
    }

    // Já ser agente da central NÃO é impedimento: é o caso de quem foi criado
    // direto no Chatwoot e agora está sendo trazido para o cadastro da loja. O
    // provisionamento reaproveita o acesso em vez de tentar convidar de novo.
    // Bloquear aqui seria travar exatamente esse cadastro.
    const naCentral = agentesDaCentral.find((a) => a.email === emailLimpo)

    setAdding(true)
    setError(null)
    setAvisos([])
    const { error: insertError } = await supabase.from('salespeople').insert({
      tenant_id: tenantId,
      name: name.trim(),
      email: emailLimpo,
      role: papel,
      telefone: telefone.trim() || null,
      funcao: funcaoEscolhida,
      funcao_detalhe: funcaoEscolhida === 'outro' ? funcaoDetalhe.trim() : null,
    })

    if (insertError) {
      setError({
        message:
          insertError.code === '23505'
            ? 'Esse e-mail já está cadastrado na equipe.'
            : insertError.message,
      })
    } else {
      if (naCentral) {
        setAvisos([
          `${naCentral.name} já tem acesso a esta central. Vamos reaproveitar o acesso dela, sem mandar convite novo.`,
        ])
      }
      setName('')
      setEmail('')
      setTelefone('')
      setFuncao('vendedor')
      setFuncaoDetalhe('')
      await refresh()
    }
    setAdding(false)
  }

  async function removePerson(id: string) {
    await supabase.from('salespeople').delete().eq('id', id)
    await refresh()
  }

  // A funcao muda sem mexer no acesso a central: trocar o papel no Chatwoot e
  // outra conversa (e e o Continuar que sincroniza a central).
  async function salvarFuncao(id: string, nova: FuncaoNaLoja, detalhe: string | null) {
    const { error: updateError } = await supabase
      .from('salespeople')
      .update({ funcao: nova, funcao_detalhe: nova === 'outro' ? detalhe?.trim() || null : null })
      .eq('id', id)
    if (updateError) {
      setError({ message: `Nao consegui salvar a funcao: ${updateError.message}` })
      return
    }
    await refresh()
  }

  // O telefone tambem precisa ser editavel depois, porque quase sempre a pessoa
  // e cadastrada primeiro e so depois alguem pergunta o numero dela.
  async function salvarTelefone(id: string, valor: string) {
    const limpo = valor.trim()
    const { error: updateError } = await supabase
      .from('salespeople')
      .update({ telefone: limpo || null })
      .eq('id', id)
    if (updateError) {
      setError({ message: `Nao consegui salvar o WhatsApp: ${updateError.message}` })
      return
    }
    await refresh()
  }

  /**
   * Não existe mais botão de sincronizar: quem sincroniza é o Continuar. A
   * central precisa existir antes da etapa 4 (é a Evolution que cria a inbox
   * dentro dela), então este é o último momento possível. Ao concluir a
   * implantação a equipe é sincronizada de novo, aí já com a inbox no lugar.
   */
  async function continuar() {
    if (!tenantId) return

    if (faltaAdmin) {
      setError({ message: 'Cadastre o administrador da loja antes de seguir.' })
      return
    }

    setSincronizando(true)
    setError(null)
    setAvisos([])

    try {
      const result = await provisionChatwoot(tenantId)
      await refresh()
      await carregarAgentes()

      const falharam = (result.convites ?? []).filter((c) => !c.enviado && c.motivo !== 'ja recebeu antes')
      if (falharam.length) {
        setAvisos(falharam.map((c) => `Não consegui enviar o e-mail de acesso para ${c.email}: ${c.motivo}`))
      }

      if (result.conflitos?.length) {
        // O e-mail existe em outra conta do mesmo Chatwoot. Não dá para seguir
        // fingindo que a pessoa entrou: ela não receberia conversa nenhuma.
        setAvisos(result.conflitos.map((c) => `${c.nome} (${c.email}): ${c.motivo}`))
        setError({
          message: 'Alguns e-mails não puderam ser cadastrados na central.',
          hint: 'Troque o e-mail dessas pessoas na lista acima e clique em Continuar de novo.',
        })
        return
      }

      if (result.warning) {
        setError({ message: result.warning })
        toast('Central já existente — veja o aviso abaixo.', 'info')
        return
      }

      const enviados = (result.convites ?? []).filter((c) => c.enviado).length
      toast(
        enviados
          ? `Central sincronizada. E-mail de acesso enviado para ${enviados} pessoa(s).`
          : `Central sincronizada com ${result.users.length} pessoa(s).`,
      )
      onNext()
    } catch (err) {
      setError(
        err instanceof ApiError
          ? { message: err.message, hint: err.hint }
          : { message: err instanceof Error ? err.message : 'Falha ao sincronizar a central.' },
      )
    } finally {
      setSincronizando(false)
    }
  }

  /**
   * O e-mail sai uma vez por pessoa. Quando alguem diz que nao recebeu (ou o
   * e-mail caiu no spam e foi apagado), este botao manda de novo para todo
   * mundo — e o unico jeito de a pessoa definir a propria senha e entrar na
   * central pelo celular dela, fora do painel.
   */
  async function reenviarConvites() {
    if (!tenantId) return

    setReenviando(true)
    setError(null)
    setAvisos([])

    try {
      const result = await provisionChatwoot(tenantId, true)
      const enviados = (result.convites ?? []).filter((c) => c.enviado)
      const falharam = (result.convites ?? []).filter((c) => !c.enviado)

      if (falharam.length) {
        setAvisos(falharam.map((c) => `${c.email}: ${c.motivo ?? 'não enviado'}`))
      }

      toast(
        enviados.length
          ? `E-mail de acesso reenviado para ${enviados.length} pessoa(s).`
          : 'Ninguém da equipe tem conta na central ainda.',
        enviados.length ? 'success' : 'info',
      )
    } catch (err) {
      setError(
        err instanceof ApiError
          ? { message: err.message, hint: err.hint }
          : { message: err instanceof Error ? err.message : 'Falha ao reenviar os e-mails.' },
      )
    } finally {
      setReenviando(false)
    }
  }

  return (
    <StepCard
      title="Central de atendimento & vendedores"
      description="Criamos a conta da sua loja no Chatwoot e damos acesso à sua equipe. É lá que os vendedores assumem a conversa quando a IA transfere."
      footer={
        <>
          <Button variant="ghost" onClick={onBack} disabled={sincronizando}>
            Voltar
          </Button>
          <Button onClick={() => void continuar()} loading={sincronizando} disabled={faltaAdmin}>
            Continuar
          </Button>
        </>
      }
    >
      <div className="space-y-8">
        {provisioned ? (
          <div className="flex items-center gap-4 rounded-3xl border border-emerald-200 bg-emerald-50 p-5">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-emerald-500 text-white">
              <CheckIcon />
            </span>
            <div>
              <h3 className="text-sm font-bold text-emerald-900">Central provisionada</h3>
              <p className="text-sm text-emerald-800">
                Conta #{channel?.chatwoot_account_id} criada em {settings?.chatwoot_base_url ?? 'seu Chatwoot'}.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-4 rounded-3xl border border-ink-200 bg-ink-50/60 p-5">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white text-brand-600 shadow-sm">
              <ChatIcon />
            </span>
            <div>
              <h3 className="text-sm font-bold text-ink-900">Sua central ainda não foi criada</h3>
              <p className="text-sm text-ink-500">
                Cadastre o administrador e a equipe. Ao clicar em Continuar, criamos tudo no Chatwoot.
              </p>
            </div>
          </div>
        )}

        <section>
          <h3 className="text-sm font-bold text-ink-900">
            {faltaAdmin ? 'Administrador da loja' : 'Equipe da loja'}
          </h3>
          <p className="mt-1 text-xs text-ink-500">
            {faltaAdmin
              ? 'Comece pelo dono da loja: é a conta que administra a central. Depois de cadastrá-lo, o resto da equipe é liberado.'
              : 'Ao clicar em Continuar, cada pessoa da lista recebe um e-mail para definir a própria senha e entrar na central.'}
          </p>
          <p className="mt-1 text-xs text-ink-500">
            Cadastre <strong>todo mundo que trabalha na loja</strong>, com a função de cada um. Quando um cliente pede
            alguém pelo nome, a Júlia só chama quem está nesta lista. Se pedirem alguém que não está aqui, ela diz que
            não conhece e passa a conversa para o dono. Só quem é <strong>Vendedor</strong> entra no rodízio de vendas.
            Assuntos que não são venda (Pix, conta, oficina, documento, currículo) vão para quem cuida deles pela
            função — veja abaixo da lista.
          </p>
          <p className="mt-1 text-xs text-ink-500">
            O WhatsApp é por onde a pessoa é avisada quando uma conversa cai para ela. Sem ele, o aviso não sai — dá
            para preencher agora ou depois, na própria lista.
          </p>

          <form onSubmit={addPerson} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
            <Input
              placeholder={faltaAdmin ? 'Nome do administrador' : 'Nome da pessoa'}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input
              type="email"
              placeholder="email@loja.com.br"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Input
              type="tel"
              inputMode="tel"
              placeholder="WhatsApp (41) 99999-9999"
              value={telefone}
              onChange={(e) => setTelefone(e.target.value)}
            />
            <div className="flex gap-2">
              <select
                value={funcaoEscolhida}
                onChange={(e) => setFuncao(e.target.value as FuncaoNaLoja)}
                aria-label="Função na loja"
                className="rounded-2xl border border-ink-200 bg-white px-3 text-sm focus:border-brand-500 focus:outline-none"
              >
                {FUNCOES_NA_LOJA.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
              <Button type="submit" loading={adding} icon={<PlusIcon className="size-4" />} aria-label="Adicionar" />
            </div>
            {funcaoEscolhida === 'outro' && (
              <div className="sm:col-span-4">
                <Input
                  placeholder="Qual função? (ex.: oficina, despachante, cobrança)"
                  value={funcaoDetalhe}
                  onChange={(e) => setFuncaoDetalhe(e.target.value)}
                />
              </div>
            )}
          </form>

          {salespeople.length > 0 && (
            <ul className="mt-4 divide-y divide-ink-100 rounded-2xl border border-ink-100">
              {salespeople.map((person) => (
                <li key={person.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-100 text-sm font-bold text-brand-700">
                    {person.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink-900">{person.name}</span>
                    <span className="block truncate text-xs text-ink-500">{person.email}</span>
                    <TelefoneDoVendedor
                      pessoa={person}
                      onSalvar={(valor) => void salvarTelefone(person.id, valor)}
                    />
                  </span>
                  <FuncaoDaPessoa
                    pessoa={person}
                    onSalvar={(nova, detalhe) => void salvarFuncao(person.id, nova, detalhe)}
                  />
                  <button
                    type="button"
                    onClick={() => void removePerson(person.id)}
                    aria-label={`Remover ${person.name}`}
                    className="grid size-8 place-items-center rounded-xl text-ink-400 transition-colors hover:bg-red-50 hover:text-red-600"
                  >
                    <TrashIcon className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {!faltaAdmin && salespeople.length > 0 && <AssuntosDaLoja salespeople={salespeople} provisioned={provisioned} />}

          {!faltaAdmin && vendedores.length === 0 && (
            <p className="mt-3 text-xs text-ink-500">
              Administrador cadastrado. Agora inclua o resto da equipe — os vendedores são os que a Júlia escolhe
              quando passa uma venda adiante.
            </p>
          )}

          {provisioned && salespeople.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                variant="ghost"
                onClick={() => void reenviarConvites()}
                loading={reenviando}
                disabled={sincronizando}
              >
                Reenviar e-mail de acesso
              </Button>
              <span className="text-xs text-ink-400">
                Não chegou? Peça para conferir o spam — o remetente é o e-mail da sua central.
              </span>
            </div>
          )}
        </section>

        {avisos.length > 0 && (
          <ul className="space-y-2">
            {avisos.map((aviso) => (
              <li key={aviso}>
                <InfoNote tone="amber">{aviso}</InfoNote>
              </li>
            ))}
          </ul>
        )}

        {error && (
          <div className="space-y-2">
            <InfoNote tone="red">{error.message}</InfoNote>
            {error.hint && <InfoNote tone="amber">{error.hint}</InfoNote>}
          </div>
        )}

        <p className="text-xs text-ink-400">
          A sincronização com o Chatwoot acontece sozinha ao clicar em Continuar, e outra vez quando você conclui a
          implantação. Usa a chave Super Admin do Chatwoot, guardada apenas no servidor. O e-mail de acesso sai uma vez
          por pessoa — quem já recebeu não recebe de novo, a não ser que você reenvie.
        </p>
      </div>
    </StepCard>
  )
}


/**
 * Para quem a Júlia passa cada assunto que não é venda, pela função cadastrada
 * (mesma regra do fluxo da Júlia). Antes de criar a central ninguém tem acesso
 * ainda, então mostra como vai ficar.
 */
function AssuntosDaLoja({ salespeople, provisioned }: { salespeople: Salesperson[]; provisioned: boolean }) {
  const quem = quemRecebeOsAssuntos(salespeople, { comAcesso: provisioned })
  return (
    <div className="mt-4 rounded-2xl border border-ink-100 bg-ink-50/60 p-4">
      <h4 className="text-xs font-bold text-ink-900">Assuntos que não são venda</h4>
      <p className="mt-1 text-xs text-ink-500">
        Quando alguém escreve sobre Pix, conta, oficina, documento ou currículo, a Júlia não tenta resolver: avisa que
        vai chamar quem cuida e passa a conversa. Ela fica {JANELA_DO_SETOR_MIN} minutos com essa pessoa; se ninguém
        responder, entra no rodízio, {JANELA_DO_RODIZIO_MIN} minutos por pessoa. Venda continua no rodízio de sempre.
      </p>
      <ul className="mt-3 divide-y divide-ink-100">
        {SETORES_DA_LOJA.map(({ setor, titulo, exemplos }) => {
          const { pessoa } = quem[setor]
          return (
            <li key={setor} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-ink-900">{titulo}</span>
                <span className="block text-[11px] text-ink-400">{exemplos}</span>
              </span>
              <span className="text-xs font-semibold text-ink-900">
                {pessoa ? (
                  <>
                    {pessoa.name}
                    <span className="font-normal text-ink-500"> · {rotuloDaFuncao(pessoa.funcao, pessoa.funcao_detalhe)}</span>
                  </>
                ) : (
                  <span className="font-normal text-ink-500">ninguém com acesso à central ainda</span>
                )}
              </span>
            </li>
          )
        })}
      </ul>
      <p className="mt-2 text-[11px] text-ink-500">
        Para mudar quem recebe, troque a função na lista: Financeiro, Gerente, RH ou Outra função com o setor (ex.:
        Oficina, Despachante, Cobrança). Sem ninguém na função, vai para o dono.
        {!provisioned && ' Vale quando a central estiver criada e a pessoa tiver acesso.'}
      </p>
    </div>
  )
}

/**
 * O WhatsApp de quem atende, editavel direto na lista.
 *
 * Guarda o que foi digitado num estado proprio e so grava quando a pessoa sai
 * do campo: salvar a cada tecla dispararia um update por letra. O valor volta
 * a acompanhar o cadastro sempre que ele muda por fora, para o campo nao ficar
 * mostrando um numero antigo depois de um refresh.
 */
function TelefoneDoVendedor({
  pessoa,
  onSalvar,
}: {
  pessoa: Salesperson
  onSalvar: (valor: string) => void
}) {
  const gravado = pessoa.telefone ?? ''
  const [valor, setValor] = useState(gravado)

  useEffect(() => {
    setValor(gravado)
  }, [gravado])

  return (
    <input
      type="tel"
      inputMode="tel"
      value={valor}
      onChange={(e) => setValor(e.target.value)}
      onBlur={() => {
        if (valor.trim() !== gravado.trim()) onSalvar(valor)
      }}
      placeholder="WhatsApp para aviso"
      aria-label={`WhatsApp de ${pessoa.name}`}
      className="mt-0.5 w-full max-w-[14rem] rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-xs text-ink-600 transition-colors placeholder:text-ink-300 hover:border-ink-200 focus:border-brand-500 focus:bg-white focus:text-ink-900 focus:outline-none"
    />
  )
}

/**
 * Função da pessoa na loja, editável direto na lista. "Outra função" abre um
 * campo para escrever qual; ele grava quando a pessoa sai do campo.
 */
function FuncaoDaPessoa({
  pessoa,
  onSalvar,
}: {
  pessoa: Salesperson
  onSalvar: (funcao: FuncaoNaLoja, detalhe: string | null) => void
}) {
  const atual: FuncaoNaLoja = pessoa.funcao ?? 'vendedor'
  const [escolha, setEscolha] = useState<FuncaoNaLoja>(atual)
  const [detalhe, setDetalhe] = useState(pessoa.funcao_detalhe ?? '')

  useEffect(() => {
    setEscolha(atual)
    setDetalhe(pessoa.funcao_detalhe ?? '')
  }, [atual, pessoa.funcao_detalhe])

  return (
    <span className="flex shrink-0 flex-col items-end gap-1">
      <select
        value={escolha}
        onChange={(e) => {
          const nova = e.target.value as FuncaoNaLoja
          setEscolha(nova)
          if (nova !== 'outro') onSalvar(nova, null)
        }}
        aria-label={`Função de ${pessoa.name}`}
        className={`rounded-full border-0 px-2.5 py-1 text-[0.7rem] font-bold focus:outline-none focus:ring-2 focus:ring-brand-500 ${
          escolha === 'dono' || escolha === 'gerente' ? 'bg-brand-100 text-brand-700' : 'bg-ink-100 text-ink-600'
        }`}
      >
        {FUNCOES_NA_LOJA.map((f) => (
          <option key={f.value} value={f.value}>
            {f.label}
          </option>
        ))}
      </select>
      {escolha === 'outro' && (
        <input
          value={detalhe}
          onChange={(e) => setDetalhe(e.target.value)}
          onBlur={() => {
            if (detalhe.trim() && (atual !== 'outro' || detalhe.trim() !== (pessoa.funcao_detalhe ?? ''))) {
              onSalvar('outro', detalhe)
            }
          }}
          placeholder="Qual função?"
          aria-label={`Qual a função de ${pessoa.name}`}
          className="w-32 rounded-lg border border-ink-200 px-2 py-0.5 text-right text-xs focus:border-brand-500 focus:outline-none"
        />
      )}
    </span>
  )
}
