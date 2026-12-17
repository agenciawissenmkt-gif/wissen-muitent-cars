import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useTenant } from '../../core/tenant'
import { maskCnpj, maskPhone, onlyDigits } from '../../core/format'
import {
  AGENT_HINT,
  AGENT_LABEL,
  INSPECTION_LABEL,
  PARTNER_BANKS,
  type AgentType,
  type HorarioDaIA,
  type InspectionType,
  type JanelaDaIA,
} from '../../core/types'
import {
  DIAS_DA_SEMANA,
  HORARIO_PADRAO,
  descreveHorario,
  normalizaHorario,
  temHorarioEscolhido,
  validaHorario,
  type DiaDeFuncionamento,
} from '../../core/business-hours'
import { Button } from '../../ui/Button'
import { CheckPill, Field, Input, Select, Textarea, Toggle } from '../../ui/Field'
import { useToast } from '../../ui/Feedback'
import { InfoNote, StepCard } from './StepCard'

const AGENT_TYPES: AgentType[] = ['descoberta', 'encantamento', 'fechamento']

const PAYMENT_METHODS = ['À vista', 'Financiamento', 'Consórcio', 'Cartão de crédito', 'Pix', 'Troca'] as const
// "Moto": a loja tambem vende motos (a Julia passa a oferecer moto para quem procura moto).
const VEHICLE_CATEGORIES = ['Hatch', 'Sedã', 'SUV', 'Picape', 'Utilitário', 'Esportivo', 'Van', 'Moto'] as const
const VEHICLE_CONDITIONS = ['Seminovo', 'Usado', 'Zero km', 'Leilão'] as const
const UFS = [
  'AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO',
] as const

const INSPECTION_OPTIONS = ['nenhum', 'historico'] as const

/** Cada bloco da etapa 1. O título deixa claro o que aquele grupo alimenta na IA. */
function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-ink-100 pt-6 first:border-0 first:pt-0">
      <div>
        <h3 className="text-sm font-bold text-ink-900">{title}</h3>
        {hint && <p className="mt-1 text-xs leading-relaxed text-ink-500">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

/** "Consórcio" e "Consorcio" são a mesma forma de pagamento (há lojas gravadas sem acento). */
function semAcento(text: string) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}

/** Alterna um item dentro de uma lista de seleção múltipla. */
function toggleIn(list: string[], value: string, checked: boolean) {
  return checked ? [...new Set([...list, value])] : list.filter((item) => item !== value)
}

export function StepRules({ onNext }: { onNext: () => void }) {
  const { store, tenant, settings, agents, salespeople, updateStore, updateTenant, updateSettings, refresh } =
    useTenant()
  const { toast } = useToast()

  // --- Identificação
  const [name, setName] = useState('')
  const [legalName, setLegalName] = useState('')
  const [cnpj, setCnpj] = useState('')
  const [phone, setPhone] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [email, setEmail] = useState('')
  const [website, setWebsite] = useState('')
  const [instagram, setInstagram] = useState('')

  // --- Endereço
  const [street, setStreet] = useState('')
  const [number, setNumber] = useState('')
  const [complement, setComplement] = useState('')
  const [district, setDistrict] = useState('')
  const [city, setCity] = useState('')
  const [uf, setUf] = useState('')
  const [zip, setZip] = useState('')
  const [mapsUrl, setMapsUrl] = useState('')

  // --- Horário de funcionamento da loja (a porta aberta, não a Júlia)
  const [semana, setSemana] = useState<DiaDeFuncionamento[]>(HORARIO_PADRAO)
  const [horarioConferido, setHorarioConferido] = useState(false)

  // --- Horário em que a Júlia pode falar (não confundir com a porta da loja)
  const [iaModo, setIaModo] = useState<HorarioDaIA['modo']>('24h')
  const [iaSemana, setIaSemana] = useState<JanelaDaIA>({ ativo: true, abre: '08:00', fecha: '18:00' })
  const [iaFds, setIaFds] = useState<JanelaDaIA>({ ativo: true, abre: '09:00', fecha: '13:00' })

  // --- Regras comerciais
  const [trade, setTrade] = useState(true)
  const [financing, setFinancing] = useState(true)
  const [consignment, setConsignment] = useState(false)
  const [auction, setAuction] = useState(false)
  const [testDrive, setTestDrive] = useState(true)
  const [delivery, setDelivery] = useState(false)
  const [documentation, setDocumentation] = useState(false)
  const [inspection, setInspection] = useState<InspectionType>('nenhum')
  const [warrantyMonths, setWarrantyMonths] = useState('')
  const [warrantyDetails, setWarrantyDetails] = useState('')

  // --- Ficha da loja: o que a Júlia responde em vez de "o consultor confirma"
  const [deliveryDetails, setDeliveryDetails] = useState('')
  const [documentationDetails, setDocumentationDetails] = useState('')
  const [ownInspection, setOwnInspection] = useState(false)
  const [discountPolicy, setDiscountPolicy] = useState('')
  const [consortiumDetails, setConsortiumDetails] = useState('')

  // --- Compra e consignação do carro do cliente (agente de Captação)
  const [buysCars, setBuysCars] = useState(false)
  const [purchaseDetails, setPurchaseDetails] = useState('')
  const [consignmentTerms, setConsignmentTerms] = useState('')
  const [intakeRules, setIntakeRules] = useState('')

  // --- Listas
  const [banks, setBanks] = useState<string[]>([])
  const [payments, setPayments] = useState<string[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [conditions, setConditions] = useState<string[]>([])

  // --- Texto livre
  const [differentials, setDifferentials] = useState('')
  const [serviceNotes, setServiceNotes] = useState('')

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!store) return
    setName(store.name?.trim() ?? '')
    setLegalName(store.legal_name ?? '')
    setCnpj(store.cnpj ? maskCnpj(store.cnpj) : '')
    setPhone(store.phone ? maskPhone(store.phone) : '')
    setWhatsapp(store.whatsapp ? maskPhone(store.whatsapp) : '')
    setEmail(store.email ?? '')
    setWebsite(store.website ?? '')
    setInstagram(store.instagram ?? '')

    setStreet(store.address_street ?? '')
    setNumber(store.address_number ?? '')
    setComplement(store.address_complement ?? '')
    setDistrict(store.address_district ?? '')
    setCity(store.address_city ?? '')
    setUf(store.address_state ?? '')
    setZip(store.address_zip ?? '')
    setMapsUrl(store.maps_url ?? '')

    setTrade(store.accepts_trade)
    setFinancing(store.offers_financing)
    setConsignment(store.offers_consignment)
    setAuction(store.works_with_auction)
    setTestDrive(store.offers_test_drive)
    setDelivery(store.offers_delivery)
    setDocumentation(store.offers_documentation)
    setInspection(store.has_inspection ? 'historico' : 'nenhum')
    setWarrantyMonths(store.warranty_months ? String(store.warranty_months) : '')
    setWarrantyDetails(store.warranty_details ?? '')
    setDeliveryDetails(store.delivery_details ?? '')
    setDocumentationDetails(store.documentation_details ?? '')
    setOwnInspection(Boolean(store.accepts_own_inspection))
    setDiscountPolicy(store.discount_policy ?? '')
    setConsortiumDetails(store.consortium_details ?? '')
    setBuysCars(Boolean(store.buys_cars))
    setPurchaseDetails(store.purchase_details ?? '')
    setConsignmentTerms(store.consignment_terms ?? '')
    setIntakeRules(store.intake_rules ?? '')

    setBanks(store.partner_banks ?? [])
    setPayments(store.payment_methods ?? [])
    setCategories(store.vehicle_categories ?? [])
    setConditions(store.vehicle_conditions ?? [])

    setDifferentials(store.differentials ?? '')
    setServiceNotes(store.service_notes ?? '')

    setSemana(normalizaHorario(store.business_hours))
    // Loja que ja escolheu o horario nao precisa confirmar de novo. Loja nova
    // esta olhando o HORARIO_PADRAO, que e um chute -- e chute nao pode virar a
    // frase que a Julia repete para todo cliente sem alguem ter olhado.
    setHorarioConferido(temHorarioEscolhido(store.business_hours))
  }, [store?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const salvo = settings?.ai_hours
    if (salvo && salvo.modo) {
      setIaModo(salvo.modo)
      if (salvo.semana) setIaSemana(salvo.semana)
      if (salvo.fds) setIaFds(salvo.fds)
      return
    }

    // Loja que ainda não tem a estrutura nova: aproveita o que estava no campo
    // antigo em vez de jogar a configuração dela fora.
    const horario = settings?.horario_atendimento?.trim()
    if (horario && horario !== '24h' && horario.includes('-')) {
      const [de, ate] = horario.split('-')
      const janela = { ativo: true, abre: de.trim().slice(0, 5), fecha: ate.trim().slice(0, 5) }
      setIaModo('janela')
      setIaSemana(janela)
      setIaFds(janela)
    } else {
      setIaModo('24h')
    }
  }, [settings?.tenant_id]) // eslint-disable-line react-hooks/exhaustive-deps

  function mudaDia(dia: number, patch: Partial<DiaDeFuncionamento>) {
    setSemana((atual) => atual.map((d) => (d.dia === dia ? { ...d, ...patch } : d)))
  }

  /**
   * A maioria das lojas repete o mesmo horário de segunda a sexta. Sem isto,
   * preencher a semana é abrir e fechar dez campos de hora na mão.
   */
  function repetirNaSemana() {
    setSemana((atual) =>
      atual.map((d) => (d.dia >= 1 && d.dia <= 4 ? { ...d, aberto: atual[0].aberto, abre: atual[0].abre, fecha: atual[0].fecha } : d)),
    )
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError('Informe o nome da concessionária.')
      return
    }

    const erroDeHorario = validaHorario(semana)
    if (erroDeHorario) {
      setError(erroDeHorario)
      return
    }

    if (!horarioConferido) {
      setError('Confira o horário de funcionamento e marque que ele está certo antes de salvar.')
      return
    }

    setSaving(true)
    setError(null)

    try {
      // Tudo gravado na linha da própria loja (stores.id) — nenhum dado cruza tenants.
      await updateStore({
        name: name.trim(),
        legal_name: legalName.trim() || null,
        cnpj: onlyDigits(cnpj) || null,
        phone: onlyDigits(phone) || null,
        whatsapp: onlyDigits(whatsapp) || null,
        email: email.trim() || null,
        website: website.trim() || null,
        instagram: instagram.trim().replace(/^@/, '') || null,

        address_street: street.trim() || null,
        address_number: number.trim() || null,
        address_complement: complement.trim() || null,
        address_district: district.trim() || null,
        address_city: city.trim() || null,
        address_state: uf || null,
        address_zip: onlyDigits(zip) || null,
        maps_url: mapsUrl.trim() || null,

        accepts_trade: trade,
        offers_financing: financing,
        offers_consignment: consignment,
        works_with_auction: auction,
        offers_test_drive: testDrive,
        offers_delivery: delivery,
        offers_documentation: documentation,
        has_inspection: inspection !== 'nenhum',
        inspection_type: inspection,
        warranty_months: Number(warrantyMonths) || 0,
        warranty_details: warrantyDetails.trim() || null,
        // Detalhe de algo desligado não vai para a IA: ela não pode explicar o que a loja não faz.
        delivery_details: (delivery && deliveryDetails.trim()) || null,
        documentation_details: (documentation && documentationDetails.trim()) || null,
        accepts_own_inspection: ownInspection,
        discount_policy: discountPolicy.trim() || null,
        consortium_details: consortiumDetails.trim() || null,
        buys_cars: buysCars,
        purchase_details: (buysCars && purchaseDetails.trim()) || null,
        consignment_terms: (consignment && consignmentTerms.trim()) || null,
        intake_rules: ((buysCars || consignment) && intakeRules.trim()) || null,

        partner_banks: banks,
        payment_methods: payments,
        vehicle_categories: categories,
        vehicle_conditions: conditions,

        differentials: differentials.trim() || null,
        service_notes: serviceNotes.trim() || null,

        // A frase vai junto do JSON: é ela que o prompt e a base de
        // conhecimento leem, sem precisar remontar português no Postgres.
        business_hours: semana,
        business_hours_text: descreveHorario(semana),
      })

      if (tenant && tenant.nome !== name.trim()) {
        await updateTenant({ nome: name.trim() })
      }

      // O campo antigo continua sendo gravado: o painel e os prompts ainda o
      // leem em alguns lugares, e loja nenhuma pode ficar sem horário no meio
      // da troca.
      await updateSettings({
        ai_hours: { modo: iaModo, semana: iaSemana, fds: iaFds },
        horario_atendimento:
          iaModo === '24h' ? '24h' : iaModo === 'desligado' ? 'desligado' : `${iaSemana.abre}-${iaSemana.fecha}`,
      })

      // Os prompts se remontam sozinhos no banco a partir destes dados.
      await refresh()
      toast('Dados da concessionária salvos. Os prompts da IA foram atualizados.')
      onNext()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar os dados.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <StepCard
        title="A concessionária"
        description="Estes dados alimentam automaticamente o atendimento da IA. O texto base da Júlia é o mesmo para toda a plataforma — o que muda de loja para loja é só o que você preenche aqui."
        footer={
          <Button type="submit" loading={saving}>
            Salvar e continuar
          </Button>
        }
      >
        <div className="space-y-6">
          <Section
            title="Identificação"
            hint="Como a loja se apresenta ao cliente e por onde ele consegue falar com vocês fora do WhatsApp."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Nome da concessionária"
                required
                className="sm:col-span-2"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Wissen Multimarcas"
                hint="É este nome que a IA usa ao se apresentar."
              />
              <Input
                label="Razão social"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="Wissen Comércio de Veículos Ltda"
              />
              <Input
                label="CNPJ"
                value={cnpj}
                onChange={(e) => setCnpj(maskCnpj(e.target.value))}
                placeholder="00.000.000/0001-00"
              />
              <Input
                label="Telefone de contato"
                value={phone}
                onChange={(e) => setPhone(maskPhone(e.target.value))}
                placeholder="(41) 99999-9999"
                hint="Telefone da loja para o cliente falar com um humano."
              />
              <Input
                label="WhatsApp comercial"
                value={whatsapp}
                onChange={(e) => setWhatsapp(maskPhone(e.target.value))}
                placeholder="(41) 99999-9999"
              />
              <Input
                label="E-mail"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="contato@sualoja.com.br"
              />
              <Input
                label="Site"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="www.sualoja.com.br"
              />
              <Input
                label="Instagram"
                prefix="@"
                className="sm:col-span-2"
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                placeholder="sualoja"
              />
            </div>
          </Section>

          <Section
            title="Endereço"
            hint="Usado quando a IA agenda uma visita ou um test-drive e precisa dizer onde o cliente deve ir."
          >
            <div className="grid gap-4 sm:grid-cols-6">
              <Input
                label="Rua"
                className="sm:col-span-4"
                value={street}
                onChange={(e) => setStreet(e.target.value)}
                placeholder="Av. do Batel"
              />
              <Input
                label="Número"
                className="sm:col-span-2"
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                placeholder="344"
              />
              <Input
                label="Complemento"
                className="sm:col-span-3"
                value={complement}
                onChange={(e) => setComplement(e.target.value)}
                placeholder="Loja 2"
              />
              <Input
                label="Bairro"
                className="sm:col-span-3"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="Batel"
              />
              <Input
                label="Cidade"
                className="sm:col-span-3"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Curitiba"
              />
              <Select
                label="UF"
                className="sm:col-span-1"
                options={UFS}
                placeholder="—"
                value={uf}
                onChange={(e) => setUf(e.target.value)}
              />
              <Input
                label="CEP"
                className="sm:col-span-2"
                value={zip}
                onChange={(e) => setZip(e.target.value)}
                placeholder="80420-090"
              />
              <Input
                label="Link do Google Maps"
                className="sm:col-span-6"
                value={mapsUrl}
                onChange={(e) => setMapsUrl(e.target.value)}
                placeholder="https://maps.app.goo.gl/..."
                hint="A IA envia este link para o cliente que perguntar como chegar."
              />
            </div>
          </Section>

          <Section
            title="Horário de funcionamento da loja"
            hint="Quando a loja está aberta de verdade. É o que a IA responde para quem pergunta “que horas vocês abrem?” ou “vocês abrem sábado?” — e é com base nisto que ela marca visita e test-drive."
          >
            <div className="divide-y divide-ink-100 rounded-2xl border border-ink-100">
              {semana.map((d) => (
                <div
                  key={d.dia}
                  className="grid items-center gap-3 px-4 py-3 sm:grid-cols-[10rem_7rem_1fr]"
                >
                  <span className="text-sm font-semibold text-ink-900">{DIAS_DA_SEMANA[d.dia]}</span>
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink-500">
                    <input
                      type="checkbox"
                      checked={d.aberto}
                      onChange={(e) => mudaDia(d.dia, { aberto: e.target.checked })}
                      className="size-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
                    />
                    {d.aberto ? 'Aberto' : 'Fechado'}
                  </label>
                  {d.aberto ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        value={d.abre}
                        onChange={(e) => mudaDia(d.dia, { abre: e.target.value })}
                        aria-label={`Abre ${DIAS_DA_SEMANA[d.dia]}`}
                        className="rounded-2xl border border-ink-200 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10"
                      />
                      <span className="text-xs text-ink-400">às</span>
                      <input
                        type="time"
                        value={d.fecha}
                        onChange={(e) => mudaDia(d.dia, { fecha: e.target.value })}
                        aria-label={`Fecha ${DIAS_DA_SEMANA[d.dia]}`}
                        className="rounded-2xl border border-ink-200 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10"
                      />
                    </div>
                  ) : (
                    <span className="text-xs text-ink-400">A loja não abre neste dia.</span>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="ghost" onClick={repetirNaSemana}>
                Repetir a segunda até sexta
              </Button>
              <p className="text-xs text-ink-500">
                A IA vai dizer assim: <span className="font-semibold text-ink-900">{descreveHorario(semana)}.</span>
              </p>
            </div>

            <label className="mt-1 flex cursor-pointer items-start gap-3 rounded-2xl border border-ink-200 bg-ink-50/60 p-4">
              <input
                type="checkbox"
                checked={horarioConferido}
                onChange={(e) => setHorarioConferido(e.target.checked)}
                className="mt-0.5 size-4 shrink-0 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
              />
              <span className="text-sm leading-relaxed text-ink-700">
                Confiro que esse é o horário real da minha loja.
                <span className="mt-0.5 block text-xs text-ink-500">
                  É exatamente essa frase que a Júlia responde quando o cliente pergunta que horas vocês abrem — e é
                  ela que decide se uma visita pode ser marcada.
                </span>
              </span>
            </label>

            <Link
              to="/implementacao?aba=calendario"
              className="flex items-center gap-3 rounded-2xl border border-brand-200 bg-gradient-to-r from-brand-50 to-white p-4 transition-colors hover:border-brand-300"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-2xl shadow-sm ring-1 ring-brand-100">🎄</span>
              <span className="min-w-0 flex-1 text-sm leading-relaxed text-ink-700">
                <strong className="text-ink-900">Feriados, férias e dias fechados</strong> ficam no Calendário Wissen. Os
                feriados nacionais já vêm marcados como fechados — confira antes do Natal.
              </span>
              <span className="shrink-0 text-sm font-bold text-brand-700">Abrir →</span>
            </Link>
          </Section>

          <Section
            title="Horário de atendimento da Júlia"
            hint="Quando a IA pode responder. Fora dessa janela ela não manda nada — a conversa entra e fica reservada para a equipe assumir quando abrir. Não confunda com o horário da loja lá em cima: aquele é a porta aberta, este é a boca da Júlia."
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <Toggle
                checked={iaModo === '24h'}
                onChange={(value) => value && setIaModo('24h')}
                label="24 horas"
                description="Responde a qualquer hora, todos os dias."
              />
              <Toggle
                checked={iaModo === 'janela'}
                onChange={(value) => value && setIaModo('janela')}
                label="Só em certos horários"
                description="Você escolhe a faixa da semana e a do fim de semana."
              />
              <Toggle
                checked={iaModo === 'desligado'}
                onChange={(value) => value && setIaModo('desligado')}
                label="Desligada"
                description="A IA não responde nunca. Todo cliente vai direto para a equipe."
              />
            </div>

            {iaModo === 'desligado' && (
              <InfoNote>
                Com a IA desligada, nenhum cliente recebe resposta automática. Quem escrever fica esperando um humano
                — inclusive de madrugada e no fim de semana.
              </InfoNote>
            )}

            {iaModo === 'janela' && (
              <div className="space-y-5">
                <FaixaDaIA
                  titulo="De segunda a sexta"
                  janela={iaSemana}
                  onChange={setIaSemana}
                  textoDesligado="A IA não atende em dia de semana."
                />
                <FaixaDaIA
                  titulo="Sábado e domingo"
                  janela={iaFds}
                  onChange={setIaFds}
                  textoDesligado="A IA não atende no fim de semana."
                />
                <p className="text-xs text-ink-500">
                  A faixa pode virar o dia: <span className="font-semibold text-ink-900">das 18:00 às 08:00</span> faz
                  a Júlia atender só depois que a loja fecha.
                </p>
              </div>
            )}
          </Section>

          <Section
            title="Regras comerciais"
            hint="A IA só promete o que estiver marcado aqui. O que estiver desligado ela nunca oferece."
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Toggle
                checked={trade}
                onChange={setTrade}
                label="Aceita troca"
                description="O carro usado do cliente pode entrar como parte do pagamento."
              />
              <Toggle
                checked={financing}
                onChange={setFinancing}
                label="Trabalha com financiamento"
                description="A IA pode falar de entrada, parcelas e simulação."
              />
              <Toggle
                checked={auction}
                onChange={setAuction}
                label="Trabalha com leilão"
                description="A origem de leilão é sempre informada ao cliente."
              />
              <Toggle
                checked={testDrive}
                onChange={setTestDrive}
                label="Oferece test-drive"
                description="A IA pode convidar o cliente para dirigir o carro."
              />
              <Toggle
                checked={delivery}
                onChange={setDelivery}
                label="Entrega o veículo"
                description="A loja leva o carro até a casa do cliente."
              />
              <Toggle
                checked={documentation}
                onChange={setDocumentation}
                label="Cuida da documentação"
                description="A transferência fica por conta da loja."
              />
              <Toggle
                checked={ownInspection}
                onChange={setOwnInspection}
                label="Aceita vistoria de confiança"
                description="O cliente pode levar o carro a um mecânico ou laudo de confiança antes de fechar."
              />
            </div>

            {(delivery || documentation) && (
              <div className="grid gap-4 sm:grid-cols-2">
                {delivery && (
                  <Input
                    label="Como funciona a entrega"
                    className={documentation ? '' : 'sm:col-span-2'}
                    value={deliveryDetails}
                    onChange={(e) => setDeliveryDetails(e.target.value)}
                    placeholder="Grátis em Curitiba e região; outras cidades do PR com frete. Prazo de 2 a 5 dias úteis."
                    hint="Cidades atendidas, custo e prazo. Vazio: a IA diz que o consultor confirma."
                  />
                )}
                {documentation && (
                  <Input
                    label="Como funciona a documentação"
                    className={delivery ? '' : 'sm:col-span-2'}
                    value={documentationDetails}
                    onChange={(e) => setDocumentationDetails(e.target.value)}
                    placeholder="Transferência inclusa no preço; a loja faz tudo no Detran."
                    hint="Quem paga a transferência e o que está incluso."
                  />
                )}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Histórico veicular dos veículos"
                options={INSPECTION_OPTIONS.map((option) => INSPECTION_LABEL[option])}
                value={INSPECTION_LABEL[inspection]}
                onChange={(e) => {
                  const found = INSPECTION_OPTIONS.find((option) => INSPECTION_LABEL[option] === e.target.value)
                  setInspection(found ?? 'nenhum')
                }}
                hint="A IA usa isso como argumento de segurança na negociação."
              />
              <Input
                label="Garantia (meses)"
                type="number"
                min={0}
                value={warrantyMonths}
                onChange={(e) => setWarrantyMonths(e.target.value)}
                placeholder="3"
                hint="Deixe vazio ou 0 se a loja não dá garantia própria."
              />
              <Input
                label="Detalhes da garantia"
                className="sm:col-span-2"
                value={warrantyDetails}
                onChange={(e) => setWarrantyDetails(e.target.value)}
                placeholder="Motor e câmbio, sem limite de quilometragem"
              />
              <Input
                label="Política de desconto"
                className="sm:col-span-2"
                value={discountPolicy}
                onChange={(e) => setDiscountPolicy(e.target.value)}
                placeholder="O preço anunciado já é o final; condição especial só à vista, aprovada pelo gerente."
                hint="A IA explica a regra, mas nunca fecha um valor de desconto: quem fecha é o consultor."
              />
            </div>
          </Section>

          <Section
            title="Compra e consignação de carro de cliente"
            hint="Quando o cliente quer vender o carro dele ou deixar na loja para vender, a Júlia tira as dúvidas com estas regras, levanta os dados e as fotos do carro e passa para o consultor. Ela nunca dá valor nem fecha negócio — os carros oferecidos aparecem em “Carros oferecidos”."
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Toggle
                checked={buysCars}
                onChange={setBuysCars}
                label="Compra carro de cliente"
                description="A loja compra o carro do cliente (fora da troca)."
              />
              <Toggle
                checked={consignment}
                onChange={setConsignment}
                label="Aceita consignação"
                description="O cliente deixa o carro na loja e recebe quando vender."
              />
            </div>
            {buysCars && (
              <Textarea
                label="Como a loja compra"
                value={purchaseDetails}
                onChange={(e) => setPurchaseDetails(e.target.value)}
                placeholder="Avaliação presencial, gratuita e sem compromisso. Pagamento à vista por transferência em até 2 dias úteis. Quitamos o financiamento direto com o banco e pagamos a diferença."
                hint="Como é a avaliação, como e quando o cliente recebe, se a loja quita financiamento."
              />
            )}
            {consignment && (
              <Textarea
                label="Condições da consignação"
                value={consignmentTerms}
                onChange={(e) => setConsignmentTerms(e.target.value)}
                placeholder="Comissão de 8% sobre a venda (mínimo R$ 1.500). Contrato mínimo de 60 dias. O carro fica no nosso pátio, com seguro. Fazemos fotos, anúncio e higienização. O dono recebe em até 3 dias úteis após a venda."
                hint="Comissão, prazo do contrato, onde o carro fica, quem faz fotos e anúncio, seguro e quando o dono recebe."
              />
            )}
            {(buysCars || consignment) && (
              <Textarea
                label="Regras para receber o carro"
                value={intakeRules}
                onChange={(e) => setIntakeRules(e.target.value)}
                placeholder="A partir de 2012 e até 150 mil km. Não recebemos carro de leilão nem com sinistro de média ou grande monta. Documento em nome do proprietário."
                hint="Ano mínimo, km máximo, o que a loja não aceita e documentos. A Júlia só recusa pelo que estiver escrito aqui."
              />
            )}
          </Section>

          <Section
            title="Bancos parceiros e formas de pagamento"
            hint="A IA cita estes bancos quando o cliente pergunta sobre financiamento e nunca inventa outros."
          >
            <Field label="Bancos parceiros">
              <div className="flex flex-wrap gap-2">
                {PARTNER_BANKS.map((bank) => (
                  <CheckPill
                    key={bank}
                    checked={banks.includes(bank)}
                    onChange={(checked) => setBanks(toggleIn(banks, bank, checked))}
                  >
                    {bank}
                  </CheckPill>
                ))}
              </div>
            </Field>
            <Field label="Formas de pagamento aceitas">
              <div className="flex flex-wrap gap-2">
                {PAYMENT_METHODS.map((method) => (
                  <CheckPill
                    key={method}
                    checked={payments.includes(method)}
                    onChange={(checked) => setPayments(toggleIn(payments, method, checked))}
                  >
                    {method}
                  </CheckPill>
                ))}
              </div>
            </Field>
            {payments.some((method) => semAcento(method) === 'consorcio') && (
              <Input
                label="Como a loja trabalha com consórcio"
                value={consortiumDetails}
                onChange={(e) => setConsortiumDetails(e.target.value)}
                placeholder="Carta contemplada de qualquer administradora; a diferença pode ser à vista ou com troca."
                hint="Administradoras aceitas, como cobrir a diferença, prazo para liberar a carta."
              />
            )}
          </Section>

          <Section
            title="Perfil do estoque"
            hint="Ajuda a IA a sugerir a alternativa mais próxima quando o cliente pede algo que a loja não tem."
          >
            <Field label="Categorias que a loja trabalha">
              <div className="flex flex-wrap gap-2">
                {VEHICLE_CATEGORIES.map((category) => (
                  <CheckPill
                    key={category}
                    checked={categories.includes(category)}
                    onChange={(checked) => setCategories(toggleIn(categories, category, checked))}
                  >
                    {category}
                  </CheckPill>
                ))}
              </div>
            </Field>
            <Field label="Condição dos veículos">
              <div className="flex flex-wrap gap-2">
                {VEHICLE_CONDITIONS.map((condition) => (
                  <CheckPill
                    key={condition}
                    checked={conditions.includes(condition)}
                    onChange={(checked) => setConditions(toggleIn(conditions, condition, checked))}
                  >
                    {condition}
                  </CheckPill>
                ))}
              </div>
            </Field>
          </Section>

          <Section
            title="Sobre a concessionária"
            hint="O que torna a loja diferente. A IA usa na fase de encantamento, com as suas palavras."
          >
            <Textarea
              value={differentials}
              onChange={(e) => setDifferentials(e.target.value)}
              placeholder="Há 12 anos no Batel, especializada em seminovos de baixa quilometragem. Todo carro sai revisado e com garantia."
              hint={`${differentials.length.toLocaleString('pt-BR')} caracteres.`}
            />
          </Section>

          <Section
            title="Regras importantes da loja"
            hint="O que a IA nunca pode fazer ou prometer, e o que ela deve sempre avisar. Estas instruções entram no atendimento sem alterar o texto base."
          >
            <Textarea
              value={serviceNotes}
              onChange={(e) => setServiceNotes(e.target.value)}
              placeholder="Nunca prometer desconto sem falar com o vendedor. Não negociamos por telefone. Aos domingos só atendemos com hora marcada."
              hint={`${serviceNotes.length.toLocaleString('pt-BR')} caracteres.`}
            />
          </Section>

          <Section
            title="Equipe"
            hint="Quem assume a conversa quando a IA transfere. O cadastro fica na etapa 3, “Central & vendedores”."
          >
            {salespeople.length === 0 ? (
              <InfoNote>
                Nenhum vendedor cadastrado ainda. Você faz isso na etapa 3 — sem pelo menos um, a IA não tem para quem
                transferir a conversa.
              </InfoNote>
            ) : (
              <ul className="divide-y divide-ink-100 overflow-hidden rounded-2xl border border-ink-100">
                {salespeople.map((person) => (
                  <li key={person.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="text-sm font-semibold text-ink-900">{person.name}</span>
                    <span className="text-xs text-ink-500">
                      {person.role === 'administrator' ? 'Administrador' : 'Vendedor'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section
            title="Prompts da IA"
            hint="As três fases da conversa, lidas pelo fluxo do N8N. O texto base é o mesmo para toda a plataforma e não é editável aqui — ele se personaliza sozinho com os dados que você preencheu acima."
          >
            <div className="space-y-4">
              {AGENT_TYPES.map((type) => {
                const value = agents.find((agent) => agent.agent_type === type)?.system_prompt ?? ''
                return (
                  <Textarea
                    key={type}
                    label={AGENT_LABEL[type]}
                    readOnly
                    value={value}
                    className="bg-ink-50 text-ink-500"
                    hint={`${AGENT_HINT[type]} ${value.length.toLocaleString('pt-BR')} caracteres.`}
                  />
                )
              })}
            </div>
          </Section>

          {error && <InfoNote tone="red">{error}</InfoNote>}
        </div>
      </StepCard>
    </form>
  )
}

/**
 * Uma faixa de horário da IA. Existe separada porque a semana e o fim de semana
 * são a mesma coisa duas vezes — e porque desligar o fim de semana inteiro é o
 * caso mais comum de todos.
 */
function FaixaDaIA({
  titulo,
  janela,
  onChange,
  textoDesligado,
}: {
  titulo: string
  janela: JanelaDaIA
  onChange: (janela: JanelaDaIA) => void
  textoDesligado: string
}) {
  return (
    <div className="rounded-2xl border border-ink-200 bg-ink-50/40 p-4">
      <Toggle
        checked={janela.ativo}
        onChange={(ativo) => onChange({ ...janela, ativo })}
        label={titulo}
        description={janela.ativo ? 'A Júlia responde nesses dias.' : textoDesligado}
      />
      {janela.ativo && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Começa">
            <input
              type="time"
              value={janela.abre}
              onChange={(e) => onChange({ ...janela, abre: e.target.value })}
              className="w-full rounded-2xl border border-ink-200 bg-white px-4 py-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10"
            />
          </Field>
          <Field label="Termina">
            <input
              type="time"
              value={janela.fecha}
              onChange={(e) => onChange({ ...janela, fecha: e.target.value })}
              className="w-full rounded-2xl border border-ink-200 bg-white px-4 py-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10"
            />
          </Field>
        </div>
      )}
    </div>
  )
}
