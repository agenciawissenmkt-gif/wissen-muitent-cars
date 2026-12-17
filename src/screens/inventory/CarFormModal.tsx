import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Modal } from '../../ui/Modal'
import { Button } from '../../ui/Button'
import { CheckPill, Field, Input, Select, Textarea, Toggle } from '../../ui/Field'
import {
  ALIMENTACOES_MOTO,
  ARES,
  BODY_TYPES,
  CAR_STATUS_LABEL,
  CARPLAY_OPTIONS,
  CILINDRADA_MAX,
  CILINDRADA_MIN,
  COMBUSTIVEIS_MOTO,
  DIRECOES,
  ESTILOS_MOTO,
  LAUDO_RESULTADO_LABEL,
  FREIOS_DIANTEIROS,
  FREIOS_TRASEIROS,
  FUELS,
  MARCHAS_MAX,
  MOTORES_MOTO,
  MULTIMIDIAS,
  NIVEIS_CONSUMO,
  PARKING_SENSORS,
  PARTIDAS_MOTO,
  REFRIGERACOES_MOTO,
  SUNROOFS,
  TRACTIONS,
  TRANSMISSIONS,
  TRANSMISSOES_MOTO,
  VIDROS,
  YES_NO,
  ZONAS_AR,
  type Car,
  type CarStatus,
  type LaudoResultado,
  type SinistroTipo,
  type TipoVeiculo,
} from '../../core/types'
import { PhotoPicker } from './PhotoPicker'
import { subirLaudoPdf, type CarDraft, type LaudoPdf, type PhotoItem } from './useCars'
import { lerLaudo } from '../../core/api'
import { useTenant } from '../../core/tenant'
import { BotaoFichaIA } from './BotaoFichaIA'
import { useOlx } from '../../core/olx'
import { olxAtualizar } from '../../core/api'
import { OLX_VAZIO, OlxSecao, type OlxCampos } from './OlxSecao'
import { useWebmotors } from '../../core/webmotors'
import { webmotorsAtualizar } from '../../core/api'
import { WEBMOTORS_VAZIO, WebmotorsSecao, type WebmotorsCampos } from './WebmotorsSecao'
import { DestinosDialog, type Destinos, type Plataforma } from './DestinosDialog'

interface Props {
  open: boolean
  car: Car | null
  onClose: () => void
  onSave: (draft: CarDraft, photos: PhotoItem[], carId?: string, laudoPdf?: LaudoPdf) => Promise<unknown>
  /** Excluir de vez (cadastro errado). Venda usa o botão Vendido do cartão. */
  onDelete?: (car: Car) => void
}

type FormState = Record<string, string> & { status: CarStatus }

// O cadastro pede so o ano do modelo; ao salvar, o mesmo valor vai para `year`,
// que e o ano que a busca e a Julia usam.
const TEXT_FIELDS = [
  'brand', 'model', 'version', 'model_year', 'color', 'doors', 'transmission', 'body_type',
  'fuel', 'mileage_km', 'price_brl', 'engine', 'cylinders', 'horsepower', 'torque',
  'acceleration_0_100', 'aspiration', 'traction', 'air_conditioning', 'steering', 'electric_windows',
  'sunroof', 'carplay_android_auto', 'trunk_liters', 'leather_seats', 'keyless_entry', 'parking_sensor',
  'rear_camera', 'consumo_cidade', 'consumo_estrada', 'nivel_consumo', 'description', 'laudo_resultado', 'laudo_empresa', 'laudo_data', 'laudo_obs',
  'placa', 'situacao_financeira', 'sinistro_tipo',
  'tipo_veiculo', 'cilindrada_cc', 'estilo_moto', 'freio_abs', 'partida_eletrica',
  // 0060: opcionais do carro e ficha completa da moto.
  'ar_zonas', 'central_multimidia', 'comandos_volante', 'trava_eletrica', 'rodas_liga_leve',
  'marchas', 'motor_tipo', 'refrigeracao', 'alimentacao', 'tipo_partida', 'freio_dianteiro', 'freio_traseiro',
] as const

const BOOL_FIELDS = [
  'ipva_paid', 'licensed', 'single_owner', 'dealer_revisions', 'accepts_trade',
  'chave_reserva', 'manual_proprietario', 'blindado', 'de_leilao', 'com_multas',
  'wm_garantia_fabrica', 'wm_adaptado_pcd',
] as const

const EMPTY_TEXT = Object.fromEntries(TEXT_FIELDS.map((field) => [field, ''])) as Record<string, string>

// soCarro: não aparece no cadastro de moto (e vai como false ao salvar a moto).
// Garantia de fábrica e PcD são campos que só a Webmotors pede, e moto não vai para lá.
const PROVENANCE: { key: (typeof BOOL_FIELDS)[number]; label: string; soCarro?: boolean }[] = [
  { key: 'single_owner', label: 'Único dono' },
  { key: 'dealer_revisions', label: 'Revisões em concessionária' },
  { key: 'ipva_paid', label: 'IPVA pago' },
  { key: 'licensed', label: 'Licenciado' },
  { key: 'chave_reserva', label: 'Chave reserva' },
  { key: 'manual_proprietario', label: 'Manual do proprietário' },
  { key: 'blindado', label: 'Blindado', soCarro: true },
  { key: 'de_leilao', label: 'De leilão' },
  { key: 'com_multas', label: 'Com multas' },
  { key: 'wm_garantia_fabrica', label: 'Garantia de fábrica', soCarro: true },
  { key: 'wm_adaptado_pcd', label: 'Adaptado para PcD', soCarro: true },
]

const TIPOS: { id: TipoVeiculo; label: string }[] = [
  { id: 'carro', label: 'Carro' },
  { id: 'moto', label: 'Moto' },
]

/** Lista do select com o valor salvo junto, se ele não estiver nela (cadastro antigo ou importado). */
const opcoesCom = (lista: readonly string[], atual: string) => (atual && !lista.includes(atual) ? [...lista, atual] : lista)

const cilindradaOk = (valor: string) => {
  if (!valor.trim()) return true
  const n = Number(valor)
  return Number.isInteger(n) && n >= CILINDRADA_MIN && n <= CILINDRADA_MAX
}

const marchasOk = (valor: string) => {
  if (!valor.trim()) return true
  const n = Number(valor)
  return Number.isInteger(n) && n >= 1 && n <= MARCHAS_MAX
}

/**
 * partida_eletrica (Sim/Não) continua existindo para quem ja le ela. Com o tipo de
 * partida escolhido, ela sai dele; sem tipo (cadastro antigo), fica como estava.
 */
const partidaEletricaDe = (tipo: string, antiga: string) =>
  tipo ? (tipo.startsWith('Elétrica') ? 'Sim' : 'Não') : text(antiga)

const SITUACOES_FINANCEIRAS = { quitado: 'Quitado', financiado: 'Financiado' } as const

/** Uma opção só (ou nenhuma = sem sinistro). A Júlia responde o cliente por aqui. */
const SINISTROS = {
  possui: 'Possui sinistro',
  indicio: 'Indício de sinistro',
  recuperado: 'Recuperado de sinistro (R/S)',
} as const
const ehSinistro = (valor: string): valor is SinistroTipo => valor in SINISTROS

/** Placa como a OLX valida: ABC1234 ou ABC1D23 (maiúscula, sem traço). */
const limpaPlaca = (valor: string) => valor.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7)
const placaOk = (valor: string) => !valor || /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(valor)

const LAUDO_RESULTADOS = Object.keys(LAUDO_RESULTADO_LABEL) as LaudoResultado[]
const LAUDO_MAX_BYTES = 10 * 1024 * 1024

const num = (value: string) => (value.trim() === '' ? null : Number(value.replace(/\./g, '').replace(',', '.')))
const text = (value: string) => (value.trim() === '' ? null : value.trim())

export function CarFormModal({ open, car, onClose, onSave, onDelete }: Props) {
  const [form, setForm] = useState<FormState>({ ...EMPTY_TEXT, status: 'ativo' } as FormState)
  const [flags, setFlags] = useState<Record<string, boolean>>({ accepts_trade: true })
  const [photos, setPhotos] = useState<PhotoItem[]>([])
  const [laudoPdf, setLaudoPdf] = useState<LaudoPdf>({ kind: 'keep' })
  // Leitura do PDF do laudo pela IA (preenche empresa, data, resultado e apontamentos).
  const [lendoLaudo, setLendoLaudo] = useState(false)
  const [avisoLaudo, setAvisoLaudo] = useState<{ tom: 'ok' | 'erro'; texto: string } | null>(null)
  const leituraAtual = useRef(0)
  const formRef = useRef<Record<string, string>>({})
  // Câmbio e combustível de antes da troca carro <-> moto, para voltar se a loja desfizer.
  const antesDaTroca = useRef<{ transmission: string; fuel: string } | null>(null)
  const { store } = useTenant()
  const tenantId = store?.tenant_id ?? null
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // OLX: só aparece e só grava quando a loja conectou em Integrações.
  const olx = useOlx(tenantId)
  const [olxCampos, setOlxCampos] = useState<OlxCampos>(OLX_VAZIO)
  // Cada abertura do cadastro monta a parte da OLX de novo, ja com os dados do carro.
  const [abertura, setAbertura] = useState(0)
  const recarregarOlx = olx.recarregar
  const olxConectada = Boolean(olx.conexao)
  // Webmotors: mesmo esquema. Sem a loja conectada, nada disso aparece nem grava.
  const webmotors = useWebmotors(tenantId)
  const [wmCampos, setWmCampos] = useState<WebmotorsCampos>(WEBMOTORS_VAZIO)
  const recarregarWebmotors = webmotors.recarregar
  const webmotorsConectada = Boolean(webmotors.conexao)
  // Onde anunciar: a loja escolhe ao salvar (so aparece com plataforma conectada).
  const [escolhendoDestinos, setEscolhendoDestinos] = useState(false)
  // Ajuste fino de marca/modelo/versao por plataforma: fica fechado; o servidor acha sozinho.
  const [ajustesAbertos, setAjustesAbertos] = useState(false)
  const plataformas: Plataforma[] = [
    ...(olxConectada ? [{ id: 'olx' as const, nome: 'OLX' }] : []),
    ...(webmotorsConectada ? [{ id: 'webmotors' as const, nome: 'Webmotors' }] : []),
  ]
  // Carro novo: todas as conectadas marcadas. Carro existente: como esta hoje.
  const destinosIniciais: Destinos = {
    olx: car ? olxCampos.olx_publicar : true,
    webmotors: car ? wmCampos.wm_publicar : true,
  }

  useEffect(() => {
    if (!open || !tenantId) return
    // Atualiza a situação dos anúncios na OLX ao abrir (em segundo plano).
    void recarregarOlx().then(async (conexao) => {
      if (!conexao) return
      try {
        const { atualizados } = await olxAtualizar(tenantId)
        if (atualizados) await recarregarOlx()
      } catch {
        // Sem OLX conectada ou OLX fora do ar: o cadastro segue normal.
      }
    })
  }, [open, tenantId, recarregarOlx])

  useEffect(() => {
    if (!open || !tenantId) return
    // Termina em segundo plano fotos que ficaram pela metade na Webmotors.
    void recarregarWebmotors().then(async (conexao) => {
      if (!conexao) return
      try {
        const { atualizados } = await webmotorsAtualizar(tenantId)
        if (atualizados) await recarregarWebmotors()
      } catch {
        // Sem Webmotors conectada ou fora do ar: o cadastro segue normal.
      }
    })
  }, [open, tenantId, recarregarWebmotors])

  useEffect(() => {
    if (!open) return
    setError(null)
    setLaudoPdf({ kind: 'keep' })
    setAvisoLaudo(null)
    setLendoLaudo(false)
    setAbertura((n) => n + 1)
    setAjustesAbertos(false)
    setEscolhendoDestinos(false)
    leituraAtual.current++
    antesDaTroca.current = null

    if (car) {
      const next: Record<string, string> = {}
      for (const field of TEXT_FIELDS) {
        const value = car[field as keyof Car]
        next[field] = value === null || value === undefined ? '' : String(value)
      }
      // Cadastro antigo com so o ano de fabricacao: mostra ele como ano do modelo.
      if (!next.model_year && car.year) next.model_year = String(car.year)
      if (next.tipo_veiculo !== 'moto') next.tipo_veiculo = 'carro'
      setForm({ ...next, status: car.status } as FormState)
      setFlags(Object.fromEntries(BOOL_FIELDS.map((field) => [field, Boolean(car[field])])))
      setOlxCampos({
        olx_marca_id: car.olx_marca_id ?? null,
        olx_marca: car.olx_marca ?? null,
        olx_modelo_id: car.olx_modelo_id ?? null,
        olx_modelo: car.olx_modelo ?? null,
        olx_versao_id: car.olx_versao_id ?? null,
        olx_versao: car.olx_versao ?? null,
        olx_publicar: car.olx_publicar !== false,
      })
      setWmCampos({
        wm_marca_cod: car.wm_marca_cod ?? null,
        wm_marca: car.wm_marca ?? null,
        wm_modelo_cod: car.wm_modelo_cod ?? null,
        wm_modelo: car.wm_modelo ?? null,
        wm_versao_cod: car.wm_versao_cod ?? null,
        wm_versao: car.wm_versao ?? null,
        wm_publicar: car.wm_publicar !== false,
      })
      setPhotos(
        car.car_photos.map((photo) => ({
          kind: 'existing' as const,
          id: photo.id,
          url: photo.url,
          storage_path: photo.storage_path,
        })),
      )
    } else {
      setForm({ ...EMPTY_TEXT, tipo_veiculo: 'carro', doors: '4', status: 'ativo' } as FormState)
      setFlags({ accepts_trade: true })
      setOlxCampos(OLX_VAZIO)
      setWmCampos(WEBMOTORS_VAZIO)
      setPhotos([])
    }
  }, [open, car])

  const set = (key: string, value: string) => setForm((prev) => ({ ...prev, [key]: value }))
  formRef.current = form

  // Moto: ficha técnica própria, sem os campos que só existem em carro, e fora da OLX/Webmotors.
  const moto = form.tipo_veiculo === 'moto'

  /**
   * Troca carro <-> moto. Câmbio e combustível que não existem no outro tipo ficam em
   * branco, e voltam se a loja desfizer a troca. Os campos escondidos (portas, opcionais...)
   * continuam no formulário; só vão como vazios se salvar como moto.
   */
  function trocaTipo(tipo: TipoVeiculo) {
    if (form.tipo_veiculo === tipo) return
    const cambios: readonly string[] = tipo === 'moto' ? TRANSMISSOES_MOTO : TRANSMISSIONS
    const combustiveis: readonly string[] = tipo === 'moto' ? COMBUSTIVEIS_MOTO : FUELS
    const antes = antesDaTroca.current
    antesDaTroca.current = { transmission: form.transmission, fuel: form.fuel }
    const escolhe = (lista: readonly string[], atual: string, guardado?: string) =>
      lista.includes(atual) ? atual : guardado && lista.includes(guardado) ? guardado : ''
    setForm((prev) => ({
      ...prev,
      tipo_veiculo: tipo,
      transmission: escolhe(cambios, prev.transmission, antes?.transmission),
      fuel: escolhe(combustiveis, prev.fuel, antes?.fuel),
    }))
  }

  /** PDF que vale agora: o novo escolhido, o que já estava salvo ou nenhum. */
  const pdfAtual =
    laudoPdf.kind === 'new'
      ? { nome: laudoPdf.file.name, url: null as string | null }
      : laudoPdf.kind === 'keep' && car?.laudo_pdf_url
        ? { nome: 'PDF do histórico', url: car.laudo_pdf_url }
        : null

  function escolheLaudo(file: File | undefined) {
    if (!file) return
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('O histórico veicular precisa ser um arquivo PDF.')
      return
    }
    if (file.size > LAUDO_MAX_BYTES) {
      setError('O PDF do histórico veicular passa de 10 MB. Gere um arquivo menor e tente de novo.')
      return
    }
    setError(null)
    setLaudoPdf({ kind: 'new', file })
    void lerPdfDoLaudo(file)
  }

  /**
   * Sobe o PDF na hora e pede para a IA ler. So preenche o campo que ainda esta
   * vazio -- o que a loja ja digitou fica como esta. Resultado so vem quando o
   * documento traz o parecer; consulta veicular sem parecer fica para a loja escolher.
   */
  async function lerPdfDoLaudo(file: File) {
    if (!tenantId) return
    const minha = ++leituraAtual.current
    setLendoLaudo(true)
    setAvisoLaudo(null)
    try {
      const enviado = await subirLaudoPdf(tenantId, file)
      if (leituraAtual.current !== minha) return
      setLaudoPdf({ kind: 'new', file, enviado })

      const { leitura } = await lerLaudo({ tenant_id: tenantId, pdf_url: enviado.url })
      if (leituraAtual.current !== minha) return

      const atual = formRef.current
      const novos: Record<string, string> = {}
      const preenchidos: string[] = []
      const mantidos: string[] = []
      const tenta = (campo: string, valor: string | null, nome: string) => {
        if (!valor) return
        if ((atual[campo] ?? '').trim()) {
          // "Rede cred auto" e "Rede Cred Auto" sao a mesma coisa: so avisa se mudar de verdade.
          const igual = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
          if (igual(atual[campo] ?? '') !== igual(valor)) mantidos.push(nome)
          return
        }
        novos[campo] = valor
        preenchidos.push(nome)
      }
      tenta('laudo_resultado', leitura.resultado, 'resultado')
      tenta('laudo_empresa', leitura.empresa, 'empresa')
      tenta('laudo_data', leitura.data, 'data')
      tenta('laudo_obs', leitura.apontamentos, 'apontamentos')
      if (Object.keys(novos).length) setForm((prev) => ({ ...prev, ...novos }))

      const partes: string[] = []
      if (preenchidos.length) partes.push(`Preenchi pelo PDF: ${preenchidos.join(', ')}.`)
      if (!leitura.resultado && !(atual.laudo_resultado ?? '').trim()) {
        partes.push(
          leitura.tipo_documento === 'consulta_veicular'
            ? 'É uma consulta veicular, sem parecer final: escolha o resultado você.'
            : 'O PDF não traz o resultado: escolha você.',
        )
      }
      if (mantidos.length) partes.push(`Mantive o que você já tinha preenchido em: ${mantidos.join(', ')}.`)
      if (!preenchidos.length && !partes.length) partes.push('Não achei empresa, data nem resultado escritos no PDF. Preencha à mão.')
      partes.push('Confira antes de salvar.')
      setAvisoLaudo({ tom: 'ok', texto: partes.join(' ') })
    } catch (e) {
      if (leituraAtual.current !== minha) return
      const motivo = e instanceof Error ? e.message : ''
      setAvisoLaudo({
        tom: 'erro',
        texto: `${motivo || 'Não consegui ler o PDF agora.'} O PDF continua anexado; preencha os campos à mão se precisar.`,
      })
    } finally {
      if (leituraAtual.current === minha) setLendoLaudo(false)
    }
  }
  const flag = (key: string) => Boolean(flags[key])
  const setFlag = (key: string, value: boolean) => setFlags((prev) => ({ ...prev, [key]: value }))

  async function handleSubmit(event?: FormEvent, destinos?: Destinos) {
    event?.preventDefault()
    if (!form.model.trim()) {
      setError('Informe pelo menos o modelo do veículo.')
      return
    }
    const placa = limpaPlaca(form.placa ?? '')
    if (!placaOk(placa)) {
      setError('A placa precisa ter 7 caracteres, no formato ABC1234 ou ABC1D23.')
      return
    }
    if (moto && !marchasOk(form.marchas ?? '')) {
      setError(`O número de marchas precisa ser um número inteiro de 1 a ${MARCHAS_MAX}.`)
      return
    }
    if (moto && !cilindradaOk(form.cilindrada_cc ?? '')) {
      setError(`A cilindrada precisa ser um número inteiro entre ${CILINDRADA_MIN} e ${CILINDRADA_MAX} cc.`)
      return
    }

    // Com OLX/Webmotors conectada, pergunta antes onde anunciar. Moto ainda não vai para elas.
    if (!destinos && plataformas.length && !moto) {
      setError(null)
      setEscolhendoDestinos(true)
      return
    }

    setSaving(true)
    setError(null)

    // Moto: os campos que só existem em carro vão vazios (a Julia e a busca leem o tipo).
    const soCarro = <T,>(valor: T): T | null => (moto ? null : valor)
    const soMoto = <T,>(valor: T): T | null => (moto ? valor : null)

    const draft: CarDraft = {
      tipo_veiculo: moto ? 'moto' : 'carro',
      cilindrada_cc: soMoto(num(form.cilindrada_cc ?? '')),
      estilo_moto: soMoto(text(form.estilo_moto ?? '')),
      freio_abs: soMoto(text(form.freio_abs ?? '')),
      partida_eletrica: soMoto(partidaEletricaDe(form.tipo_partida ?? '', form.partida_eletrica ?? '')),
      marchas: soMoto(num(form.marchas ?? '')),
      motor_tipo: soMoto(text(form.motor_tipo ?? '')),
      refrigeracao: soMoto(text(form.refrigeracao ?? '')),
      alimentacao: soMoto(text(form.alimentacao ?? '')),
      tipo_partida: soMoto(text(form.tipo_partida ?? '')),
      freio_dianteiro: soMoto(text(form.freio_dianteiro ?? '')),
      freio_traseiro: soMoto(text(form.freio_traseiro ?? '')),
      brand: text(form.brand),
      model: form.model.trim(),
      version: text(form.version),
      year: num(form.model_year),
      model_year: num(form.model_year),
      color: text(form.color),
      doors: soCarro(num(form.doors)),
      transmission: text(form.transmission),
      body_type: soCarro(text(form.body_type)),
      fuel: text(form.fuel),
      mileage_km: num(form.mileage_km),
      price_brl: num(form.price_brl),
      engine: text(form.engine),
      cylinders: text(form.cylinders),
      horsepower: text(form.horsepower),
      torque: text(form.torque),
      acceleration_0_100: soCarro(text(form.acceleration_0_100)),
      aspiration: soCarro(text(form.aspiration)),
      traction: soCarro(text(form.traction)),
      air_conditioning: soCarro(text(form.air_conditioning)),
      steering: soCarro(text(form.steering)),
      electric_windows: soCarro(text(form.electric_windows)),
      sunroof: soCarro(text(form.sunroof)),
      carplay_android_auto: soCarro(text(form.carplay_android_auto)),
      trunk_liters: soCarro(num(form.trunk_liters)),
      leather_seats: soCarro(text(form.leather_seats)),
      keyless_entry: soCarro(text(form.keyless_entry)),
      parking_sensor: soCarro(text(form.parking_sensor)),
      rear_camera: soCarro(text(form.rear_camera)),
      // Sem ar-condicionado nao existe zona.
      ar_zonas: soCarro(form.air_conditioning === 'Não possui' ? null : text(form.ar_zonas ?? '')),
      central_multimidia: soCarro(text(form.central_multimidia ?? '')),
      comandos_volante: soCarro(text(form.comandos_volante ?? '')),
      trava_eletrica: soCarro(text(form.trava_eletrica ?? '')),
      rodas_liga_leve: soCarro(text(form.rodas_liga_leve ?? '')),
      consumo_cidade: text(form.consumo_cidade),
      consumo_estrada: text(form.consumo_estrada),
      nivel_consumo: text(form.nivel_consumo),
      ipva_paid: flag('ipva_paid'),
      licensed: flag('licensed'),
      single_owner: flag('single_owner'),
      dealer_revisions: flag('dealer_revisions'),
      accepts_trade: flag('accepts_trade'),
      description: text(form.description),
      status: form.status,
      laudo_resultado: (LAUDO_RESULTADOS as string[]).includes(form.laudo_resultado)
        ? (form.laudo_resultado as LaudoResultado)
        : null,
      laudo_empresa: text(form.laudo_empresa),
      laudo_data: text(form.laudo_data),
      laudo_obs: text(form.laudo_obs),
      placa: placa || null,
      situacao_financeira:
        form.situacao_financeira === 'quitado' || form.situacao_financeira === 'financiado' ? form.situacao_financeira : null,
      sinistro_tipo: ehSinistro(form.sinistro_tipo) ? form.sinistro_tipo : null,
      chave_reserva: flag('chave_reserva'),
      manual_proprietario: flag('manual_proprietario'),
      blindado: !moto && flag('blindado'),
      de_leilao: flag('de_leilao'),
      com_multas: flag('com_multas'),
      wm_garantia_fabrica: !moto && flag('wm_garantia_fabrica'),
      wm_adaptado_pcd: !moto && flag('wm_adaptado_pcd'),
      ...(moto
        ? // Moto fica fora da OLX e da Webmotors (o anúncio de lá é de carro). Se já estava lá, sai.
          { olx_publicar: false, wm_publicar: false }
        : {
            // Sem OLX conectada estes campos nem vão no salvamento.
            ...(olxConectada ? { ...olxCampos, olx_publicar: destinos?.olx ?? olxCampos.olx_publicar } : {}),
            // Idem para a Webmotors: sem conexão, as colunas de anúncio dela nem entram no salvamento.
            ...(webmotorsConectada ? { ...wmCampos, wm_publicar: destinos?.webmotors ?? wmCampos.wm_publicar } : {}),
          }),
    }

    try {
      await onSave(draft, photos, car?.id, laudoPdf)
      setEscolhendoDestinos(false)
      onClose()
    } catch (err) {
      setEscolhendoDestinos(false)
      setError(err instanceof Error ? err.message : 'Não foi possível salvar o veículo.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={car ? 'Editar anúncio' : 'Cadastrar veículo'}
      subtitle={
        car
          ? 'As alterações ficam disponíveis para a IA imediatamente.'
          : 'Os dados preenchidos aqui alimentam o agente de IA no WhatsApp.'
      }
      footer={
        <>
          {car && onDelete && (
            <button type="button" onClick={() => onDelete(car)} disabled={saving} className="mr-auto text-sm font-semibold text-red-600 hover:underline">
              Excluir anúncio
            </button>
          )}
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form="car-form" loading={saving}>
            {car ? 'Salvar alterações' : 'Cadastrar veículo'}
          </Button>
        </>
      }
    >
      <form id="car-form" onSubmit={handleSubmit} className="space-y-8">
        <section>
          <h3 className="mb-3 text-sm font-bold text-ink-900">Fotos do veículo</h3>
          <PhotoPicker photos={photos} onChange={setPhotos} />
        </section>

        <section>
          <h3 className="mb-1 text-sm font-bold text-ink-900">Identificação</h3>
          <p className="mb-3 text-xs text-ink-500">
            Dados {moto ? 'desta moto' : 'deste carro'}. Preenchidos por você, a IA não mexe aqui.
          </p>
          <Field label="Tipo de veículo" className="mb-4">
            <div className="flex flex-wrap gap-2">
              {TIPOS.map((tipo) => (
                <button
                  key={tipo.id}
                  type="button"
                  onClick={() => trocaTipo(tipo.id)}
                  aria-pressed={form.tipo_veiculo === tipo.id}
                  className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition-all ${
                    form.tipo_veiculo === tipo.id
                      ? 'border-brand-600 bg-brand-600 text-white'
                      : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300'
                  }`}
                >
                  {tipo.label}
                </button>
              ))}
            </div>
            {moto && plataformas.length > 0 && (
              <p className="mt-2 text-xs text-ink-500">
                Motos ainda não vão para a OLX nem para a Webmotors. A Júlia oferece normalmente no WhatsApp.
              </p>
            )}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Marca" value={form.brand} onChange={(e) => set('brand', e.target.value)} placeholder={moto ? 'Honda' : 'Toyota'} />
            <Input label="Modelo" required value={form.model} onChange={(e) => set('model', e.target.value)} placeholder={moto ? 'CG 160' : 'Corolla'} />
            <Input
              label="Versão"
              className="sm:col-span-2"
              value={form.version}
              onChange={(e) => set('version', e.target.value)}
              placeholder={moto ? 'Titan' : 'XEi 2.0 Flex 16V Aut.'}
            />
            <Input label="Ano do modelo" inputMode="numeric" value={form.model_year} onChange={(e) => set('model_year', e.target.value)} placeholder="2023" />
            <Input label="Cor" value={form.color} onChange={(e) => set('color', e.target.value)} placeholder={moto ? 'Vermelha' : 'Prata'} />
            <Input label="Quilometragem" inputMode="numeric" value={form.mileage_km} onChange={(e) => set('mileage_km', e.target.value)} placeholder={moto ? '12000' : '45000'} hint="Somente números" />
            <Input
              label="Placa"
              value={form.placa}
              onChange={(e) => set('placa', limpaPlaca(e.target.value))}
              placeholder="ABC1D23"
              autoCapitalize="characters"
              hint="Não aparece no anúncio nem para os clientes."
              error={placaOk(form.placa ?? '') ? undefined : 'Formato ABC1234 ou ABC1D23'}
            />
            <Input
              label="Preço"
              prefix="R$"
              inputMode="decimal"
              value={form.price_brl}
              onChange={(e) => set('price_brl', e.target.value)}
              placeholder={moto ? '18900' : '129900'}
            />
          </div>
        </section>

        <section>
          <BotaoFichaIA
            tipo={moto ? 'moto' : 'carro'}
            brand={form.brand}
            model={form.model}
            modelYear={form.model_year}
            version={form.version}
            onPreencher={(ficha) =>
              setForm((atual) => ({
                ...atual,
                ...Object.fromEntries(Object.entries(ficha).map(([campo, valor]) => [campo, String(valor)])),
              }))
            }
          />
          <h3 className="mb-3 text-sm font-bold text-ink-900">Ficha técnica</h3>
          {moto ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Input
                label="Cilindrada"
                inputMode="numeric"
                value={form.cilindrada_cc}
                onChange={(e) => set('cilindrada_cc', e.target.value.replace(/\D/g, ''))}
                placeholder="160"
                hint="Em cc"
                error={cilindradaOk(form.cilindrada_cc ?? '') ? undefined : `Entre ${CILINDRADA_MIN} e ${CILINDRADA_MAX} cc`}
              />
              <Select label="Estilo" options={opcoesCom(ESTILOS_MOTO, form.estilo_moto)} placeholder="Selecione" value={form.estilo_moto} onChange={(e) => set('estilo_moto', e.target.value)} />
              <Input label="Motor" value={form.engine} onChange={(e) => set('engine', e.target.value)} placeholder="160 cc, monocilíndrico" />
              <Select label="Tipo de motor" options={opcoesCom(MOTORES_MOTO, form.motor_tipo)} placeholder="Selecione" value={form.motor_tipo} onChange={(e) => set('motor_tipo', e.target.value)} />
              <Input label="Potência" value={form.horsepower} onChange={(e) => set('horsepower', e.target.value)} placeholder="14,9 cv" />
              <Input label="Torque" value={form.torque} onChange={(e) => set('torque', e.target.value)} placeholder="1,4 kgfm" />
              <Select label="Câmbio" options={opcoesCom(TRANSMISSOES_MOTO, form.transmission)} placeholder="Selecione" value={form.transmission} onChange={(e) => set('transmission', e.target.value)} />
              <Input
                label="Número de marchas"
                inputMode="numeric"
                value={form.marchas}
                onChange={(e) => set('marchas', e.target.value.replace(/\D/g, '').slice(0, 1))}
                placeholder="5"
                hint="Vazio na automática (CVT)"
                error={marchasOk(form.marchas ?? '') ? undefined : `De 1 a ${MARCHAS_MAX}`}
              />
              <Select label="Combustível" options={opcoesCom(COMBUSTIVEIS_MOTO, form.fuel)} placeholder="Selecione" value={form.fuel} onChange={(e) => set('fuel', e.target.value)} />
              <Select label="Alimentação" options={opcoesCom(ALIMENTACOES_MOTO, form.alimentacao)} placeholder="Selecione" value={form.alimentacao} onChange={(e) => set('alimentacao', e.target.value)} />
              <Select label="Refrigeração" options={opcoesCom(REFRIGERACOES_MOTO, form.refrigeracao)} placeholder="Selecione" value={form.refrigeracao} onChange={(e) => set('refrigeracao', e.target.value)} />
              <Select label="Partida" options={opcoesCom(PARTIDAS_MOTO, form.tipo_partida)} placeholder="Selecione" value={form.tipo_partida} onChange={(e) => set('tipo_partida', e.target.value)} />
              <Select label="Freio dianteiro" options={opcoesCom(FREIOS_DIANTEIROS, form.freio_dianteiro)} placeholder="Selecione" value={form.freio_dianteiro} onChange={(e) => set('freio_dianteiro', e.target.value)} />
              <Select label="Freio traseiro" options={opcoesCom(FREIOS_TRASEIROS, form.freio_traseiro)} placeholder="Selecione" value={form.freio_traseiro} onChange={(e) => set('freio_traseiro', e.target.value)} />
              <Select label="Freio ABS" options={opcoesCom(YES_NO, form.freio_abs)} placeholder="Selecione" value={form.freio_abs} onChange={(e) => set('freio_abs', e.target.value)} />
              <Input label="Consumo na cidade" value={form.consumo_cidade} onChange={(e) => set('consumo_cidade', e.target.value)} placeholder="40 km/l" hint="No flex, com gasolina" />
              <Input label="Consumo na estrada" value={form.consumo_estrada} onChange={(e) => set('consumo_estrada', e.target.value)} placeholder="45 km/l" hint="No flex, com gasolina" />
              <Select label="Nível de consumo" options={NIVEIS_CONSUMO} placeholder="Selecione" value={form.nivel_consumo} onChange={(e) => set('nivel_consumo', e.target.value)} />
            </div>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Input label="Motor" value={form.engine} onChange={(e) => set('engine', e.target.value)} placeholder="2.0 16V" />
                <Input label="Potência" value={form.horsepower} onChange={(e) => set('horsepower', e.target.value)} placeholder="177 cv" />
                <Input label="Torque" value={form.torque} onChange={(e) => set('torque', e.target.value)} placeholder="21,4 kgfm" />
                <Input label="0 a 100 km/h" value={form.acceleration_0_100} onChange={(e) => set('acceleration_0_100', e.target.value)} placeholder="9,3 s" />
                <Select label="Câmbio" options={TRANSMISSIONS} placeholder="Selecione" value={form.transmission} onChange={(e) => set('transmission', e.target.value)} />
                <Select label="Combustível" options={FUELS} placeholder="Selecione" value={form.fuel} onChange={(e) => set('fuel', e.target.value)} />
                <Select label="Carroceria" options={BODY_TYPES} placeholder="Selecione" value={form.body_type} onChange={(e) => set('body_type', e.target.value)} />
                <Select label="Tração" options={TRACTIONS} placeholder="Selecione" value={form.traction} onChange={(e) => set('traction', e.target.value)} />
                <Input label="Portas" inputMode="numeric" value={form.doors} onChange={(e) => set('doors', e.target.value)} placeholder="4" />
                <Input label="Porta-malas" inputMode="numeric" value={form.trunk_liters} onChange={(e) => set('trunk_liters', e.target.value)} placeholder="470" hint="Em litros" />
                <Input label="Consumo na cidade" value={form.consumo_cidade} onChange={(e) => set('consumo_cidade', e.target.value)} placeholder="11,8 km/l" hint="No flex, com gasolina" />
                <Input label="Consumo na estrada" value={form.consumo_estrada} onChange={(e) => set('consumo_estrada', e.target.value)} placeholder="14,2 km/l" hint="No flex, com gasolina" />
                <Select label="Nível de consumo" options={NIVEIS_CONSUMO} placeholder="Selecione" value={form.nivel_consumo} onChange={(e) => set('nivel_consumo', e.target.value)} />
              </div>

              <h3 className="mb-3 mt-6 text-sm font-bold text-ink-900">Conforto e tecnologia</h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Select label="Ar-condicionado" options={opcoesCom(ARES, form.air_conditioning)} placeholder="Selecione" value={form.air_conditioning} onChange={(e) => set('air_conditioning', e.target.value)} hint="Manual (botões) ou digital" />
                <Select
                  label="Zonas do ar"
                  options={opcoesCom(ZONAS_AR, form.ar_zonas)}
                  placeholder={form.air_conditioning === 'Não possui' ? 'Sem ar-condicionado' : 'Selecione'}
                  value={form.air_conditioning === 'Não possui' ? '' : form.ar_zonas}
                  onChange={(e) => set('ar_zonas', e.target.value)}
                  disabled={form.air_conditioning === 'Não possui'}
                  hint="Dual zone: motorista e passageiro regulam separado"
                />
                <Select label="Direção" options={opcoesCom(DIRECOES, form.steering)} placeholder="Selecione" value={form.steering} onChange={(e) => set('steering', e.target.value)} />
                <Select label="Vidros elétricos" options={opcoesCom(VIDROS, form.electric_windows)} placeholder="Selecione" value={form.electric_windows} onChange={(e) => set('electric_windows', e.target.value)} />
                <Select label="Trava elétrica" options={opcoesCom(YES_NO, form.trava_eletrica)} placeholder="Selecione" value={form.trava_eletrica} onChange={(e) => set('trava_eletrica', e.target.value)} />
                <Select label="Central multimídia" options={opcoesCom(MULTIMIDIAS, form.central_multimidia)} placeholder="Selecione" value={form.central_multimidia} onChange={(e) => set('central_multimidia', e.target.value)} />
                <Select label="CarPlay / Android Auto" options={CARPLAY_OPTIONS} placeholder="Selecione" value={form.carplay_android_auto} onChange={(e) => set('carplay_android_auto', e.target.value)} />
                <Select label="Comandos no volante" options={opcoesCom(YES_NO, form.comandos_volante)} placeholder="Selecione" value={form.comandos_volante} onChange={(e) => set('comandos_volante', e.target.value)} />
                <Select label="Rodas de liga leve" options={opcoesCom(YES_NO, form.rodas_liga_leve)} placeholder="Selecione" value={form.rodas_liga_leve} onChange={(e) => set('rodas_liga_leve', e.target.value)} />
                <Select label="Teto solar" options={SUNROOFS} placeholder="Selecione" value={form.sunroof} onChange={(e) => set('sunroof', e.target.value)} />
                <Select label="Banco de couro" options={YES_NO} placeholder="Selecione" value={form.leather_seats} onChange={(e) => set('leather_seats', e.target.value)} />
                <Select label="Chave presencial" options={YES_NO} placeholder="Selecione" value={form.keyless_entry} onChange={(e) => set('keyless_entry', e.target.value)} />
                <Select label="Sensor de estacionamento" options={PARKING_SENSORS} placeholder="Selecione" value={form.parking_sensor} onChange={(e) => set('parking_sensor', e.target.value)} />
                <Select label="Câmera de ré" options={YES_NO} placeholder="Selecione" value={form.rear_camera} onChange={(e) => set('rear_camera', e.target.value)} />
              </div>
            </>
          )}

          <details className="group mt-4 rounded-2xl border border-ink-200 bg-ink-50/50 p-4">
            <summary className="cursor-pointer list-none text-sm font-semibold text-ink-700 marker:hidden">
              <span className="inline-flex items-center gap-2">
                <svg viewBox="0 0 20 20" className="size-4 transition-transform group-open:rotate-90" fill="none" aria-hidden="true">
                  <path d="m7.5 5 5 5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Mais detalhes do motor
              </span>
            </summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Input label="Cilindros" value={form.cylinders} onChange={(e) => set('cylinders', e.target.value)} placeholder={moto ? '1 cilindro' : '4 cilindros'} />
              {!moto && (
                <Input label="Aspiração" value={form.aspiration} onChange={(e) => set('aspiration', e.target.value)} placeholder="Turbo" />
              )}
            </div>
          </details>
        </section>

        <section>
          <h3 className="mb-3 text-sm font-bold text-ink-900">Procedência</h3>
          <div className="flex flex-wrap gap-2">
            {PROVENANCE.filter((item) => !(moto && item.soCarro)).map((item) => (
              <CheckPill key={item.key} checked={flag(item.key)} onChange={(value) => setFlag(item.key, value)}>
                {item.label}
              </CheckPill>
            ))}
          </div>
          <Field
            label="Sinistro"
            hint="Deixe sem marcar se não tem sinistro. A Júlia usa isso para responder o cliente."
            className="mt-4"
          >
            <div className="flex flex-wrap gap-2">
              {(Object.keys(SINISTROS) as SinistroTipo[]).map((chave) => (
                <button
                  key={chave}
                  type="button"
                  aria-pressed={form.sinistro_tipo === chave}
                  onClick={() => set('sinistro_tipo', form.sinistro_tipo === chave ? '' : chave)}
                  className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition-all ${
                    form.sinistro_tipo === chave
                      ? 'border-brand-600 bg-brand-600 text-white'
                      : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300'
                  }`}
                >
                  {SINISTROS[chave]}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Situação financeira" className="mt-4">
            <div className="flex flex-wrap gap-2">
              {(Object.keys(SITUACOES_FINANCEIRAS) as (keyof typeof SITUACOES_FINANCEIRAS)[]).map((chave) => (
                <button
                  key={chave}
                  type="button"
                  onClick={() => set('situacao_financeira', form.situacao_financeira === chave ? '' : chave)}
                  className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition-all ${
                    form.situacao_financeira === chave
                      ? 'border-brand-600 bg-brand-600 text-white'
                      : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300'
                  }`}
                >
                  {SITUACOES_FINANCEIRAS[chave]}
                </button>
              ))}
            </div>
          </Field>
        </section>

        {!moto && plataformas.length > 0 && tenantId && abertura > 0 && (
          <section className="rounded-3xl border border-ink-200 bg-ink-50/50 p-4">
            <button
              type="button"
              onClick={() => setAjustesAbertos((v) => !v)}
              className="flex w-full items-center justify-between text-left"
            >
              <span>
                <span className="block text-sm font-bold text-ink-900">Ajustes por plataforma</span>
                <span className="block text-xs text-ink-500">
                  Marca, modelo e versão como cada site chama. O painel acha sozinho; abra só se precisar corrigir.
                </span>
              </span>
              <span className="text-xs font-semibold text-brand-700">{ajustesAbertos ? 'Fechar' : 'Abrir'}</span>
            </button>
            {ajustesAbertos && (
              <div className="mt-4 space-y-4">
                {olx.conexao && (
                  <OlxSecao
                    key={abertura}
                    tenantId={tenantId}
                    carId={car?.id ?? null}
                    conexao={olx.conexao}
                    anuncio={car ? (olx.anuncios[car.id] ?? null) : null}
                    carro={form}
                    valor={olxCampos}
                    onChange={setOlxCampos}
                    semPublicacao
                  />
                )}
                {webmotors.conexao && (
                  <WebmotorsSecao
                    key={`wm-${abertura}`}
                    tenantId={tenantId}
                    carId={car?.id ?? null}
                    conexao={webmotors.conexao}
                    anuncio={car ? (webmotors.anuncios[car.id] ?? null) : null}
                    carro={form}
                    valor={wmCampos}
                    onChange={setWmCampos}
                    semPublicacao
                  />
                )}
              </div>
            )}
          </section>
        )}

        <section>
          <h3 className="mb-1 text-sm font-bold text-ink-900">Histórico veicular {moto ? 'desta moto' : 'deste carro'}</h3>
          <p className="mb-3 text-xs text-ink-500">
            A Júlia fala do histórico veicular {moto ? 'desta moto' : 'deste carro'} e envia o PDF quando o cliente pedir. Sem histórico aqui, ela usa a regra
            geral da loja. Ao enviar o PDF, a IA lê o documento e preenche os campos vazios para você conferir.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Resultado"
              options={LAUDO_RESULTADOS.map((resultado) => LAUDO_RESULTADO_LABEL[resultado])}
              placeholder="Sem histórico cadastrado"
              value={
                (LAUDO_RESULTADOS as string[]).includes(form.laudo_resultado)
                  ? LAUDO_RESULTADO_LABEL[form.laudo_resultado as LaudoResultado]
                  : ''
              }
              onChange={(e) =>
                set('laudo_resultado', LAUDO_RESULTADOS.find((r) => LAUDO_RESULTADO_LABEL[r] === e.target.value) ?? '')
              }
            />
            <Input
              label="Empresa do histórico"
              value={form.laudo_empresa}
              onChange={(e) => set('laudo_empresa', e.target.value)}
              placeholder="Dekra, Supervisão, Tüv..."
            />
            <Input label="Data do histórico" type="date" value={form.laudo_data} onChange={(e) => set('laudo_data', e.target.value)} />
            <Field label="PDF do histórico veicular">
              <div className="flex flex-wrap items-center gap-2">
                {pdfAtual ? (
                  pdfAtual.url ? (
                    <a
                      href={pdfAtual.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm font-semibold text-brand-700 hover:underline"
                    >
                      {pdfAtual.nome}
                    </a>
                  ) : (
                    <span className="max-w-[14rem] truncate text-sm font-semibold text-ink-900">{pdfAtual.nome}</span>
                  )
                ) : (
                  <span className="text-sm text-ink-400">Nenhum PDF</span>
                )}
                <label className="cursor-pointer rounded-xl border border-ink-200 bg-white px-3 py-2 text-xs font-semibold text-ink-700 hover:border-brand-300">
                  {pdfAtual ? 'Trocar' : 'Enviar PDF'}
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      escolheLaudo(e.target.files?.[0])
                      e.target.value = ''
                    }}
                  />
                </label>
                {pdfAtual && (
                  <button
                    type="button"
                    onClick={() => {
                      leituraAtual.current++
                      setLendoLaudo(false)
                      setAvisoLaudo(null)
                      setLaudoPdf(car?.laudo_pdf_url ? { kind: 'remove' } : { kind: 'keep' })
                    }}
                    className="text-xs font-semibold text-red-600 hover:underline"
                  >
                    Remover
                  </button>
                )}
              </div>
            </Field>
            {(lendoLaudo || avisoLaudo) && (
              <p
                className={`sm:col-span-2 rounded-2xl px-4 py-3 text-xs ${
                  lendoLaudo
                    ? 'bg-brand-50 text-brand-700'
                    : avisoLaudo?.tom === 'erro'
                      ? 'bg-red-50 text-red-700'
                      : 'bg-emerald-50 text-emerald-800'
                }`}
              >
                {lendoLaudo ? 'Lendo o PDF do histórico veicular para preencher os campos...' : avisoLaudo?.texto}
              </p>
            )}
            <div className="sm:col-span-2">
              <Textarea
                label="Apontamentos"
                value={form.laudo_obs}
                onChange={(e) => set('laudo_obs', e.target.value)}
                placeholder={
                  moto ? 'Ex.: carenagem lateral riscada, sem dano no quadro.' : 'Ex.: reparo no para-choque traseiro, sem dano estrutural.'
                }
                hint="O que o histórico veicular apontou. A Júlia fala disso com honestidade e passa os detalhes ao consultor."
              />
            </div>
          </div>
        </section>

        <section>
          <h3 className="mb-3 text-sm font-bold text-ink-900">Comercial</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Status do anúncio" className="sm:col-span-2">
              <div className="flex flex-wrap gap-2">
                {(Object.keys(CAR_STATUS_LABEL) as CarStatus[]).filter((status) => status !== 'vendido').map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, status }))}
                    className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition-all ${
                      form.status === status
                        ? 'border-brand-600 bg-brand-600 text-white'
                        : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300'
                    }`}
                  >
                    {CAR_STATUS_LABEL[status]}
                  </button>
                ))}
              </div>
            </Field>
            <div className="sm:col-span-2">
              <Toggle
                checked={flag('accepts_trade')}
                onChange={(value) => setFlag('accepts_trade', value)}
                label="Aceita troca neste veículo"
                description="A IA vai oferecer avaliação do carro usado do cliente."
              />
            </div>
            <Textarea
              label="Descrição e opcionais"
              className="sm:col-span-2"
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
              rows={8}
              placeholder={
                moto
                  ? 'Baú, protetor de motor, pneus novos, revisões em dia...'
                  : 'Multimídia, câmera de ré, sensor de estacionamento, bancos em couro...'
              }
              hint="Quanto mais detalhes, melhor o agente de IA apresenta o veículo. Este texto também vai para os sites de anúncio; os apontamentos do histórico veicular ficam só para a IA."
            />
          </div>
        </section>

        {error && <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      </form>
      <DestinosDialog
        open={escolhendoDestinos}
        plataformas={plataformas}
        inicial={destinosIniciais}
        salvando={saving}
        onCancelar={() => setEscolhendoDestinos(false)}
        onConfirmar={(destinos) => void handleSubmit(undefined, destinos)}
      />
    </Modal>
  )
}
