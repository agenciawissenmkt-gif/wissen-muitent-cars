import { useCallback, useEffect, useState } from 'react'
import { CAR_LAUDOS_BUCKET, CAR_PHOTOS_BUCKET, supabase } from '../../core/supabase'
import type { Car, LaudoResultado, SinistroTipo } from '../../core/types'
import { olxDepoisDeMudar } from '../../core/olx'
import { webmotorsDepoisDeMudar } from '../../core/webmotors'

/** Campos editáveis pelo painel — espelham as colunas de `cars`. */
export interface CarDraft {
  /** Carro ou moto. Na moto, os campos que so existem em carro vao como null. */
  tipo_veiculo: 'carro' | 'moto'
  cilindrada_cc: number | null
  estilo_moto: string | null
  freio_abs: string | null
  partida_eletrica: string | null
  marchas: number | null
  motor_tipo: string | null
  refrigeracao: string | null
  alimentacao: string | null
  tipo_partida: string | null
  freio_dianteiro: string | null
  freio_traseiro: string | null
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
  consumo_cidade: string | null
  consumo_estrada: string | null
  nivel_consumo: string | null
  leather_seats: string | null
  keyless_entry: string | null
  parking_sensor: string | null
  rear_camera: string | null
  ar_zonas: string | null
  central_multimidia: string | null
  comandos_volante: string | null
  trava_eletrica: string | null
  rodas_liga_leve: string | null
  ipva_paid: boolean
  licensed: boolean
  single_owner: boolean
  dealer_revisions: boolean
  accepts_trade: boolean
  description: string | null
  status: Car['status']
  laudo_resultado: LaudoResultado | null
  laudo_empresa: string | null
  laudo_data: string | null
  laudo_obs: string | null
  placa: string | null
  situacao_financeira: 'quitado' | 'financiado' | null
  sinistro_tipo: SinistroTipo | null
  chave_reserva: boolean
  manual_proprietario: boolean
  blindado: boolean
  de_leilao: boolean
  com_multas: boolean
  /** Só vão no salvamento quando a loja tem OLX conectada (senão ficam como estão). */
  olx_marca_id?: number | null
  olx_modelo_id?: number | null
  olx_versao_id?: number | null
  olx_marca?: string | null
  olx_modelo?: string | null
  olx_versao?: string | null
  olx_publicar?: boolean
  wm_marca_cod?: number | null
  wm_modelo_cod?: number | null
  wm_versao_cod?: number | null
  wm_marca?: string | null
  wm_modelo?: string | null
  wm_versao?: string | null
  wm_publicar?: boolean
  wm_garantia_fabrica?: boolean
  wm_adaptado_pcd?: boolean
}

/** O que fazer com o PDF do laudo ao salvar: manter o atual, subir um novo ou tirar. */
export type LaudoPdf =
  | { kind: 'keep' }
  | { kind: 'new'; file: File; enviado?: LaudoEnviado }
  | { kind: 'remove' }

/** PDF que ja subiu para o storage assim que foi escolhido (para a IA ler o laudo). */
export type LaudoEnviado = { path: string; url: string }

/**
 * Sobe o PDF do laudo na hora em que a loja escolhe o arquivo, para a IA ler e
 * preencher empresa, data e resultado antes de salvar. Ao salvar, o cadastro usa
 * este mesmo arquivo (nao sobe de novo).
 */
export async function subirLaudoPdf(tenantId: string, file: File): Promise<LaudoEnviado> {
  const path = `${tenantId}/rascunho/laudo-${crypto.randomUUID()}.pdf`
  const { error } = await supabase.storage
    .from(CAR_LAUDOS_BUCKET)
    .upload(path, file, { contentType: 'application/pdf', upsert: false })
  if (error) throw new Error(`Falha ao enviar o PDF do laudo: ${error.message}`)
  const { data } = supabase.storage.from(CAR_LAUDOS_BUCKET).getPublicUrl(path)
  return { path, url: data.publicUrl }
}

/** Foto já salva no banco ou arquivo novo ainda não enviado. */
export type PhotoItem =
  | { kind: 'existing'; id: string; url: string; storage_path: string | null }
  | { kind: 'new'; id: string; url: string; file: File }

interface Options {
  tenantId: string | undefined
  storeId: string | undefined
}

function sortPhotos(car: Car): Car {
  return {
    ...car,
    car_photos: [...(car.car_photos ?? [])].sort(
      (a, b) => Number(b.is_cover) - Number(a.is_cover) || a.ordem - b.ordem,
    ),
  }
}

export function useCars({ tenantId, storeId }: Options) {
  const [cars, setCars] = useState<Car[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!tenantId) return
    setLoading(true)

    const { data, error: queryError } = await supabase
      .from('cars')
      .select('*, car_photos(*)')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      // Desempate fixo: carros importados juntos têm o mesmo created_at e, sem isso,
      // o banco devolvia os empatados em outra ordem depois de cada alteração.
      .order('id', { ascending: true })

    if (queryError) {
      setError(queryError.message)
    } else {
      setError(null)
      setCars((data as Car[]).map(sortPhotos))
    }
    setLoading(false)
  }, [tenantId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  /** Cria ou atualiza o veículo e sincroniza as fotos (upload, ordem e remoções). */
  const saveCar = useCallback(
    async (draft: CarDraft, photos: PhotoItem[], carId?: string, laudoPdf: LaudoPdf = { kind: 'keep' }) => {
      if (!tenantId) throw new Error('Loja não identificada.')

      const { data: saved, error: saveError } = carId
        ? await supabase
            .from('cars')
            .update({ ...draft, updated_at: new Date().toISOString() })
            .eq('id', carId)
            .select('id')
            .single()
        : await supabase
            .from('cars')
            .insert({ ...draft, tenant_id: tenantId, ...(storeId ? { store_id: storeId } : {}) })
            .select('id')
            .single()

      if (saveError) throw saveError
      const id = (saved as { id: string }).id

      // Fotos que o usuário tirou do anúncio
      if (carId) {
        const kept = new Set(photos.filter((photo) => photo.kind === 'existing').map((photo) => photo.id))
        const { data: current } = await supabase.from('car_photos').select('id,storage_path').eq('car_id', carId)
        const removed = (current ?? []).filter((photo) => !kept.has(photo.id as string))

        if (removed.length) {
          await supabase
            .from('car_photos')
            .delete()
            .in(
              'id',
              removed.map((photo) => photo.id as string),
            )

          const paths = removed
            .map((photo) => photo.storage_path as string | null)
            .filter((path): path is string => Boolean(path))
          if (paths.length) await supabase.storage.from(CAR_PHOTOS_BUCKET).remove(paths)
        }
      }

      // Sobe as novas e regrava ordem/capa de todas
      const rows: {
        tenant_id: string
        car_id: string
        url: string
        storage_path: string | null
        ordem: number
        is_cover: boolean
      }[] = []

      let coverUrl: string | null = null

      for (const [index, photo] of photos.entries()) {
        if (photo.kind === 'existing') {
          await supabase.from('car_photos').update({ ordem: index, is_cover: index === 0 }).eq('id', photo.id)
          if (index === 0) coverUrl = photo.url
          continue
        }

        const extension = (photo.file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')
        const path = `${tenantId}/${id}/${crypto.randomUUID()}.${extension || 'jpg'}`

        const { error: uploadError } = await supabase.storage
          .from(CAR_PHOTOS_BUCKET)
          .upload(path, photo.file, { contentType: photo.file.type || 'image/jpeg', upsert: false })

        if (uploadError) throw new Error(`Falha ao enviar a foto: ${uploadError.message}`)

        const { data: publicUrl } = supabase.storage.from(CAR_PHOTOS_BUCKET).getPublicUrl(path)
        if (index === 0) coverUrl = publicUrl.publicUrl

        rows.push({
          tenant_id: tenantId,
          car_id: id,
          url: publicUrl.publicUrl,
          storage_path: path,
          ordem: index,
          is_cover: index === 0,
        })
      }

      if (rows.length) {
        const { error: photosError } = await supabase.from('car_photos').insert(rows)
        if (photosError) throw photosError
      }

      // cover_url é o que o agente usa como foto principal no WhatsApp
      await supabase.from('cars').update({ cover_url: coverUrl }).eq('id', id)

      // PDF do laudo: a Julia envia este arquivo quando o cliente pede o laudo.
      if (laudoPdf.kind !== 'keep') {
        const { data: atual } = await supabase.from('cars').select('laudo_pdf_path').eq('id', id).single()
        const antigo = (atual as { laudo_pdf_path: string | null } | null)?.laudo_pdf_path ?? null

        if (laudoPdf.kind === 'new') {
          // Ja subiu quando foi escolhido (para a IA ler)? Usa o mesmo arquivo.
          let enviado = laudoPdf.enviado ?? null
          if (!enviado) {
            const path = `${tenantId}/${id}/laudo-${crypto.randomUUID()}.pdf`
            const { error: uploadError } = await supabase.storage
              .from(CAR_LAUDOS_BUCKET)
              .upload(path, laudoPdf.file, { contentType: 'application/pdf', upsert: false })
            if (uploadError) throw new Error(`Falha ao enviar o PDF do laudo: ${uploadError.message}`)
            const { data: publicUrl } = supabase.storage.from(CAR_LAUDOS_BUCKET).getPublicUrl(path)
            enviado = { path, url: publicUrl.publicUrl }
          }

          const { error: laudoError } = await supabase
            .from('cars')
            .update({ laudo_pdf_path: enviado.path, laudo_pdf_url: enviado.url })
            .eq('id', id)
          if (laudoError) throw laudoError
        } else {
          const { error: laudoError } = await supabase
            .from('cars')
            .update({ laudo_pdf_path: null, laudo_pdf_url: null })
            .eq('id', id)
          if (laudoError) throw laudoError
        }

        const novo = laudoPdf.kind === 'new' ? laudoPdf.enviado?.path : null
        if (antigo && antigo !== novo) await supabase.storage.from(CAR_LAUDOS_BUCKET).remove([antigo])
      }

      await refresh()
      // OLX: so faz algo se a loja conectou (em Integracoes). Em segundo plano.
      olxDepoisDeMudar(tenantId, id)
      webmotorsDepoisDeMudar(tenantId, id)
      return id
    },
    [tenantId, storeId, refresh],
  )

  const deleteCar = useCallback(
    async (car: Car) => {
      const paths = car.car_photos.map((photo) => photo.storage_path).filter((path): path is string => Boolean(path))

      // car_photos não tem cascade no banco: apaga as fotos antes do veículo.
      await supabase.from('car_photos').delete().eq('car_id', car.id)

      const { error: deleteError } = await supabase.from('cars').delete().eq('id', car.id)
      if (deleteError) throw deleteError

      if (paths.length) await supabase.storage.from(CAR_PHOTOS_BUCKET).remove(paths)
      if (car.laudo_pdf_path) await supabase.storage.from(CAR_LAUDOS_BUCKET).remove([car.laudo_pdf_path])
      olxDepoisDeMudar(car.tenant_id, car.id)
      webmotorsDepoisDeMudar(car.tenant_id, car.id)
      await refresh()
    },
    [refresh],
  )

  /**
   * Vendido: o carro sai do painel e da IA. A linha fica no banco com status
   * 'vendido' (e sold_at) só para os relatórios de vendas; as fotos são apagadas.
   */
  const markSold = useCallback(
    async (car: Car) => {
      const { error: updateError } = await supabase.from('cars').update({ status: 'vendido', cover_url: null }).eq('id', car.id)
      if (updateError) throw updateError

      const paths = car.car_photos.map((photo) => photo.storage_path).filter((path): path is string => Boolean(path))
      await supabase.from('car_photos').delete().eq('car_id', car.id)
      if (paths.length) await supabase.storage.from(CAR_PHOTOS_BUCKET).remove(paths)
      olxDepoisDeMudar(car.tenant_id, car.id)
      webmotorsDepoisDeMudar(car.tenant_id, car.id)
      await refresh()
    },
    [refresh],
  )

  /** Cliente deu sinal: tira da IA sem apagar. Clicar de novo devolve para Disponível. */
  const toggleDeposit = useCallback(
    async (car: Car) => {
      const next = car.status === 'reservado' ? 'ativo' : 'reservado'
      const { data: updated, error: updateError } = await supabase
        .from('cars')
        .update({ status: next })
        .eq('id', car.id)
        .select('*, car_photos(*)')
        .single()
      if (updateError) throw updateError
      // Troca só aquele carro, no mesmo lugar -- sem recarregar a lista. Usa a linha que o
      // banco devolveu: ao mudar o status, o banco também fecha o pedido de reserva do WhatsApp.
      setCars((current) =>
        current.map((item) => (item.id === car.id ? sortPhotos((updated as Car | null) ?? { ...item, status: next }) : item)),
      )
      // Sinal recebido tira da OLX; voltar para Disponivel publica de novo.
      olxDepoisDeMudar(car.tenant_id, car.id)
      webmotorsDepoisDeMudar(car.tenant_id, car.id)
      return next
    },
    [],
  )

  /** Cancela o pedido de reserva que a Julia registrou (o cliente desistiu ou foi engano). */
  const cancelReservationRequest = useCallback(
    async (car: Car) => {
      const { error: updateError } = await supabase
        .from('cars')
        .update({
          reserva_solicitada_em: null,
          reserva_expira_em: null,
          reserva_cliente: null,
          reserva_telefone: null,
          reserva_conversa_url: null,
          reserva_obs: null,
        })
        .eq('id', car.id)
      if (updateError) throw updateError
      // Atualiza só aquele carro, no mesmo lugar.
      setCars((current) =>
        current.map((item) =>
          item.id === car.id
            ? {
                ...item,
                reserva_solicitada_em: null,
                reserva_expira_em: null,
                reserva_cliente: null,
                reserva_telefone: null,
                reserva_conversa_url: null,
                reserva_obs: null,
              }
            : item,
        ),
      )
    },
    [],
  )

  return { cars, loading, error, refresh, saveCar, deleteCar, markSold, toggleDeposit, cancelReservationRequest }
}
