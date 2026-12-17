/**
 * Tipos espelhados do schema real do projeto Supabase (wissen-cars-multitenant).
 *
 * O modelo tem dois lados:
 *   - `stores`  — a loja do dono, ligada ao usuário do Google por `owner_id`;
 *   - `tenants` — o lado consumido pelo agente no N8N, ligado à loja por `stores.tenant_id`.
 * Veículos, fotos, configurações e prompts penduram no `tenant_id`.
 */

export type CarStatus = 'ativo' | 'reservado' | 'vendido'

/** Carro ou moto (migracao 0059). Cadastro antigo, sem o campo, e carro. */
export type TipoVeiculo = 'carro' | 'moto'

export type OnboardingStep = 'perfil' | 'chatwoot' | 'calendar' | 'evolution' | 'concluido'

/** 'pesquisa' e 'completo' sao os valores antigos: hoje tudo e 'historico' (historico veicular). */
export type InspectionType = 'nenhum' | 'historico' | 'pesquisa' | 'completo'

export type AgentType = 'descoberta' | 'encantamento' | 'fechamento'

export type LaudoResultado = 'aprovado' | 'com_apontamento' | 'reprovado'

/** Sinistro marcado na Procedência: possui, indício ou recuperado de sinistro (R/S). */
export type SinistroTipo = 'possui' | 'indicio' | 'recuperado'

export type SalespersonRole = 'administrator' | 'agent'

/** Função da pessoa na loja. A Júlia usa para saber quem trabalha ali e para quem passar a conversa. */
export type FuncaoNaLoja = 'dono' | 'gerente' | 'vendedor' | 'financeiro' | 'rh' | 'outro'

export const FUNCOES_NA_LOJA: { value: FuncaoNaLoja; label: string }[] = [
  { value: 'dono', label: 'Dono' },
  { value: 'gerente', label: 'Gerente' },
  { value: 'vendedor', label: 'Vendedor' },
  { value: 'financeiro', label: 'Financeiro' },
  { value: 'rh', label: 'RH' },
  { value: 'outro', label: 'Outra função' },
]

export function rotuloDaFuncao(funcao: FuncaoNaLoja | null | undefined, detalhe?: string | null): string {
  if (funcao === 'outro' && detalhe?.trim()) return detalhe.trim()
  return FUNCOES_NA_LOJA.find((f) => f.value === funcao)?.label ?? 'Vendedor'
}

export interface Store {
  id: string
  owner_id: string
  tenant_id: string | null
  slug: string | null
  name: string
  legal_name: string | null
  cnpj: string | null
  phone: string | null
  whatsapp: string | null
  email: string | null
  website: string | null
  instagram: string | null
  logo_url: string | null
  address_street: string | null
  address_number: string | null
  address_complement: string | null
  address_district: string | null
  address_city: string | null
  address_state: string | null
  address_zip: string | null
  maps_url: string | null
  has_inspection: boolean
  inspection_type: InspectionType
  warranty_months: number
  warranty_details: string | null
  vehicle_conditions: string[]
  vehicle_categories: string[]
  accepts_trade: boolean
  offers_financing: boolean
  offers_consignment: boolean
  offers_test_drive: boolean
  offers_delivery: boolean
  offers_documentation: boolean
  /** Ficha da loja (01/10): o que a Julia diz em vez de "o consultor confirma". */
  delivery_details?: string | null
  documentation_details?: string | null
  accepts_own_inspection?: boolean
  discount_policy?: string | null
  consortium_details?: string | null
  /** Compra e consignação do carro do cliente (agente de Captação). */
  buys_cars?: boolean
  purchase_details?: string | null
  consignment_terms?: string | null
  intake_rules?: string | null
  works_with_auction: boolean
  partner_banks: string[]
  payment_methods: string[]
  differentials: string | null
  service_notes: string | null
  /** A semana da loja. Use `normalizaHorario` de `core/business-hours` para ler. */
  business_hours: unknown
  /** A mesma semana em português, pronta para o prompt e para a base de conhecimento. */
  business_hours_text: string | null
  timezone: string
  /** Quando o lojista confirmou o checklist de risco do número, na etapa do WhatsApp. */
  whatsapp_checklist_em: string | null
  onboarding_step: OnboardingStep
  created_at: string
}

export interface Tenant {
  id: string
  nome: string
  slug: string
  ativo: boolean
  timezone: string
}

/** Uma faixa de horário da IA. `ativo: false` significa que nesses dias ela não atende. */
export interface JanelaDaIA {
  ativo: boolean
  abre: string
  fecha: string
}

/**
 * `modo` decide tudo: `24h` ignora as janelas, `desligado` cala a IA sempre, e
 * `janela` usa `semana` de segunda a sexta e `fds` no sábado e domingo.
 * A janela pode virar o dia — das 18:00 às 08:00 é válido.
 */
export interface HorarioDaIA {
  modo: '24h' | 'janela' | 'desligado'
  semana: JanelaDaIA
  fds: JanelaDaIA
}

export interface TenantSettings {
  tenant_id: string
  chatwoot_base_url: string | null
  chatwoot_token: string | null
  evolution_base_url: string | null
  evolution_instance: string | null
  bot_phone: string | null
  google_calendar_id: string | null
  horario_atendimento: string | null
  /**
   * Janela em que a Júlia pode responder. Diferente de `stores.business_hours`,
   * que é a porta da loja aberta: este aqui manda a IA falar ou ficar muda.
   * Fora da janela ela não responde e a conversa é reservada para o time.
   */
  ai_hours: HorarioDaIA | null
  endereco_loja: string | null
  followup_ativo: boolean
  team_atendimento_id: number | null
  team_descoberta_id: number | null
  team_fechamento_id: number | null
  team_encantamento_id: number | null
  extra: Record<string, unknown>
}

export interface TenantChannel {
  id: string
  tenant_id: string
  chatwoot_account_id: number | null
  chatwoot_inbox_id: number | null
  evolution_instance: string | null
  whatsapp_number: string | null
  ativo: boolean
}

export interface AgentPrompt {
  id: string
  tenant_id: string
  agent_type: AgentType
  nome_agente: string
  model: string
  temperature: number
  system_prompt: string
  ativo: boolean
}

export interface GoogleCredentials {
  tenant_id: string
  email: string | null
  calendar_id: string
  expires_at: string | null
}

export interface Salesperson {
  id: string
  tenant_id: string
  name: string
  email: string
  role: SalespersonRole
  chatwoot_user_id: number | null
  /** WhatsApp de quem atende. E por aqui que ele recebe o aviso de conversa nova. */
  telefone: string | null
  /** Função na loja (dono, vendedor, RH...). Só quem tem função vendedor entra no rodízio de vendas. */
  funcao: FuncaoNaLoja
  /** Quando funcao = 'outro': qual (ex.: despachante). */
  funcao_detalhe: string | null
}

export interface CarPhoto {
  id: string
  tenant_id: string
  car_id: string
  url: string
  ordem: number
  is_cover: boolean
  storage_path: string | null
}

export interface Car {
  id: string
  tenant_id: string
  store_id: string | null
  external_id: string | null
  /** 'moto' liga os campos de moto no cadastro e na Julia. Padrao 'carro'. */
  tipo_veiculo?: TipoVeiculo | null
  /** So moto: cilindrada em cc, estilo (ESTILOS_MOTO), freio ABS e partida eletrica (Sim/Não). */
  cilindrada_cc?: number | null
  estilo_moto?: string | null
  freio_abs?: string | null
  partida_eletrica?: string | null
  /** So moto (0060): marchas, tipo de motor, refrigeracao, alimentacao, partida e freios. */
  marchas?: number | null
  motor_tipo?: string | null
  refrigeracao?: string | null
  alimentacao?: string | null
  tipo_partida?: string | null
  freio_dianteiro?: string | null
  freio_traseiro?: string | null
  brand: string | null
  model: string
  version: string | null
  year: number | null
  model_year: number | null
  color: string | null
  doors: number | null
  transmission: string | null
  body_type: string | null
  fuel: string | null
  mileage_km: number | null
  price_brl: number | null
  engine: string | null
  cylinders: string | null
  horsepower: string | null
  torque: string | null
  acceleration_0_100: string | null
  aspiration: string | null
  traction: string | null
  air_conditioning: string | null
  steering: string | null
  electric_windows: string | null
  sunroof: string | null
  carplay_android_auto: string | null
  trunk_liters: number | null
  /** Consumo da versao, gerado pela IA da ficha: '11,8 km/l' (gasolina no flex). */
  consumo_cidade?: string | null
  consumo_estrada?: string | null
  /** Econômico, Médio ou Alto, comparado a carros da mesma categoria. */
  nivel_consumo?: string | null
  leather_seats: string | null
  keyless_entry: string | null
  parking_sensor: string | null
  rear_camera: string | null
  /** So carro (0060): zonas do ar, multimidia, comandos no volante, trava eletrica e rodas de liga leve. */
  ar_zonas?: string | null
  central_multimidia?: string | null
  comandos_volante?: string | null
  trava_eletrica?: string | null
  rodas_liga_leve?: string | null
  ipva_paid: boolean | null
  licensed: boolean | null
  single_owner: boolean | null
  dealer_revisions: boolean | null
  accepts_trade: boolean | null
  description: string | null
  cover_url: string | null
  status: CarStatus
  created_at: string
  car_photos: CarPhoto[]
  /** Pedido de reserva feito pelo cliente no WhatsApp (via Julia). Vale até reserva_expira_em. */
  reserva_solicitada_em?: string | null
  reserva_expira_em?: string | null
  reserva_cliente?: string | null
  reserva_telefone?: string | null
  reserva_conversa_url?: string | null
  reserva_obs?: string | null
  /** Historico veicular deste carro. A Julia fala dele e envia o PDF pelo WhatsApp. */
  laudo_resultado?: LaudoResultado | null
  laudo_empresa?: string | null
  laudo_data?: string | null
  laudo_obs?: string | null
  laudo_pdf_path?: string | null
  laudo_pdf_url?: string | null
  /** Placa (maiúscula, sem traço). Exigida pela OLX; não aparece no anúncio nem para a Júlia. */
  placa?: string | null
  situacao_financeira?: 'quitado' | 'financiado' | null
  /** Sinistro marcado pela loja (null = sem sinistro). O banco mantém `sinistro` (true/false) junto. */
  sinistro_tipo?: SinistroTipo | null
  chave_reserva?: boolean | null
  manual_proprietario?: boolean | null
  blindado?: boolean | null
  de_leilao?: boolean | null
  com_multas?: boolean | null
  /** Marca, modelo e versão no catálogo da OLX (código + nome), ao lado do texto da loja. */
  olx_marca_id?: number | null
  olx_modelo_id?: number | null
  olx_versao_id?: number | null
  olx_marca?: string | null
  olx_modelo?: string | null
  olx_versao?: string | null
  /** false quando a loja tirou este carro da OLX. */
  olx_publicar?: boolean | null
  /** Webmotors (migracao 0058): codigos do catalogo dela e campos que so ela pede. */
  wm_marca_cod?: number | null
  wm_modelo_cod?: number | null
  wm_versao_cod?: number | null
  wm_marca?: string | null
  wm_modelo?: string | null
  wm_versao?: string | null
  wm_publicar?: boolean | null
  wm_garantia_fabrica?: boolean | null
  wm_adaptado_pcd?: boolean | null
}

/** O cliente pediu para segurar o carro pelo WhatsApp e o pedido ainda vale (o carro continua à venda). */
export function hasPendingReservation(car: Pick<Car, 'status' | 'reserva_expira_em'>, now = Date.now()): boolean {
  return car.status === 'ativo' && Boolean(car.reserva_expira_em) && new Date(car.reserva_expira_em as string).getTime() > now
}

export const CAR_STATUS_LABEL: Record<CarStatus, string> = {
  ativo: 'Disponível',
  reservado: 'Sinal recebido',
  vendido: 'Vendido',
}

export const AGENT_LABEL: Record<AgentType, string> = {
  descoberta: 'Descoberta',
  encantamento: 'Encantamento',
  fechamento: 'Fechamento',
}

export const AGENT_HINT: Record<AgentType, string> = {
  descoberta: 'Como a IA entende a necessidade do cliente.',
  encantamento: 'Como a IA apresenta o veículo e envia as fotos.',
  fechamento: 'Como a IA conduz para a visita, o test-drive e o financiamento.',
}

export const INSPECTION_LABEL: Record<InspectionType, string> = {
  nenhum: 'Não trabalhamos com histórico veicular',
  historico: 'Histórico veicular',
  pesquisa: 'Histórico veicular',
  completo: 'Histórico veicular',
}

export type CarOfferTipo = 'venda' | 'consignacao' | 'indefinido'
export type CarOfferStatus = 'novo' | 'em_avaliacao' | 'comprado' | 'consignado' | 'recusado' | 'desistiu'

/** Carro que um cliente quer vender para a loja ou deixar em consignação (registrado pela Júlia). */
export interface CarOffer {
  id: string
  tenant_id: string
  tipo: CarOfferTipo
  status: CarOfferStatus
  cliente_nome: string | null
  cliente_telefone: string | null
  conversa_url: string | null
  marca: string | null
  modelo: string | null
  versao: string | null
  ano: number | null
  km: number | null
  cor: string | null
  estado: string | null
  quitado: boolean | null
  financiamento_detalhes: string | null
  historico: string | null
  documentacao: string | null
  preco_pedido: number | string | null
  cidade: string | null
  urgencia: string | null
  observacoes: string | null
  fotos: string[]
  created_at: string
  updated_at: string
}

export const CAR_OFFER_TIPO_LABEL: Record<CarOfferTipo, string> = {
  venda: 'Venda para a loja',
  consignacao: 'Consignação',
  indefinido: 'A definir',
}

export const CAR_OFFER_STATUS_LABEL: Record<CarOfferStatus, string> = {
  novo: 'Novo',
  em_avaliacao: 'Em avaliação',
  comprado: 'Comprado',
  consignado: 'Consignado',
  recusado: 'Recusado',
  desistiu: 'Cliente desistiu',
}

export const LAUDO_RESULTADO_LABEL: Record<LaudoResultado, string> = {
  aprovado: 'Aprovado',
  com_apontamento: 'Aprovado com apontamento',
  reprovado: 'Reprovado',
}

/** Ordem das etapas na tela × valor gravado em stores.onboarding_step. */
export const STEP_TO_ONBOARDING: Record<number, OnboardingStep> = {
  1: 'perfil',
  2: 'calendar',
  3: 'chatwoot',
  4: 'evolution',
}

export const ONBOARDING_TO_STEP: Record<OnboardingStep, number> = {
  perfil: 1,
  calendar: 2,
  chatwoot: 3,
  evolution: 4,
  concluido: 4,
}

export const TRANSMISSIONS = ['Manual', 'Automático', 'Automatizado', 'CVT'] as const
/** Moto: as mesmas listas que a ficha da IA usa (server/routes/ficha.js, OPCOES_MOTO). */
export const ESTILOS_MOTO = ['Street', 'Naked', 'Esportiva', 'Trail', 'Big Trail', 'Scooter', 'Motoneta', 'Custom', 'Touring', 'Off Road'] as const
export const TRANSMISSOES_MOTO = ['Manual', 'Automático', 'Semiautomático'] as const
export const COMBUSTIVEIS_MOTO = ['Gasolina', 'Flex', 'Elétrico'] as const
export const MOTORES_MOTO = ['Monocilíndrico', 'Bicilíndrico em linha', 'Bicilíndrico em V', 'Bicilíndrico boxer', 'Tricilíndrico', 'Quatro cilindros', 'Elétrico'] as const
export const REFRIGERACOES_MOTO = ['Ar', 'Ar e óleo', 'Líquida'] as const
export const ALIMENTACOES_MOTO = ['Injeção eletrônica', 'Carburador'] as const
export const PARTIDAS_MOTO = ['Elétrica', 'Elétrica e pedal', 'Pedal'] as const
export const FREIOS_DIANTEIROS = ['Disco', 'Disco duplo', 'Tambor'] as const
export const FREIOS_TRASEIROS = ['Disco', 'Tambor'] as const
/** Marchas aceitas no banco (constraint cars_marchas_check). */
export const MARCHAS_MAX = 8
/** Cilindrada aceita no banco (constraint cars_cilindrada_cc_check). */
export const CILINDRADA_MIN = 30
export const CILINDRADA_MAX = 3000
export const FUELS = ['Flex', 'Gasolina', 'Etanol', 'Diesel', 'Híbrido', 'Elétrico', 'GNV'] as const
export const BODY_TYPES = ['Hatch', 'Sedã', 'SUV', 'Picape', 'Utilitário', 'Coupé', 'Conversível', 'Minivan'] as const
export const TRACTIONS = ['Dianteira', 'Traseira', '4x4', 'AWD'] as const
export const SUNROOFS = ['Não possui', 'Teto solar', 'Panorâmico'] as const
export const CARPLAY_OPTIONS = ['Sem fio', 'Com fio', 'Não possui'] as const
export const PARKING_SENSORS = ['Traseiro', 'Dianteiro e traseiro', 'Não possui'] as const
export const YES_NO = ['Sim', 'Não'] as const
/** Carro: as mesmas listas que a ficha da IA usa (server/routes/ficha.js, OPCOES). */
export const ARES = ['Manual', 'Digital', 'Não possui'] as const
export const ZONAS_AR = ['Uma zona', 'Dual zone', 'Três zonas', 'Quatro zonas'] as const
export const DIRECOES = ['Mecânica', 'Hidráulica', 'Eletro-hidráulica', 'Elétrica'] as const
export const VIDROS = ['4 portas', 'Dianteiros', 'Não possui'] as const
export const MULTIMIDIAS = ['Sim', 'Sim, com GPS', 'Não possui'] as const
export const NIVEIS_CONSUMO = ['Econômico', 'Médio', 'Alto'] as const
export const PARTNER_BANKS = ['BV', 'Santander', 'Itaú', 'Bradesco', 'Pan'] as const
