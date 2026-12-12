import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Button } from '../../ui/Button'
import { CameraIcon, ChevronLeftIcon, ChevronRightIcon, GripIcon, StarIcon, TrashIcon, UploadIcon } from '../../ui/icons'
import { CameraCapture } from './CameraCapture'
import type { PhotoItem } from './useCars'

interface Props {
  photos: PhotoItem[]
  onChange: (photos: PhotoItem[]) => void
}

const MAX_PHOTOS = 20

/** Tira a foto da posição `de` e coloca na posição `para`, empurrando as outras. */
function mover(lista: PhotoItem[], de: number, para: number): PhotoItem[] {
  const nova = lista.slice()
  const [item] = nova.splice(de, 1)
  nova.splice(para, 0, item)
  return nova
}

/** Lugar de cada casa da grade, medido a partir do canto da própria grade. */
interface Casa {
  left: number
  top: number
  right: number
  bottom: number
}

export function PhotoPicker({ photos, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const gradeRef = useRef<HTMLUListElement>(null)
  const itensRef = useRef(new Map<string, HTMLLIElement>())
  const casasRef = useRef<Casa[]>([])
  const [dragging, setDragging] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [arrastando, setArrastando] = useState<string | null>(null)

  // Os ouvintes do arrasto ficam na janela. Sem esta referencia eles enxergariam
  // a lista de quando o arrasto comecou, e cada troca desfaria a anterior.
  const atual = useRef({ photos, onChange })
  atual.current = { photos, onChange }

  function addFiles(files: FileList | File[]) {
    const images = Array.from(files).filter((file) => file.type.startsWith('image/'))
    const room = MAX_PHOTOS - photos.length
    const next: PhotoItem[] = images.slice(0, Math.max(room, 0)).map((file) => ({
      kind: 'new',
      id: crypto.randomUUID(),
      url: URL.createObjectURL(file),
      file,
    }))
    if (next.length) onChange([...photos, ...next])
  }

  function remove(id: string) {
    const target = photos.find((photo) => photo.id === id)
    if (target?.kind === 'new') URL.revokeObjectURL(target.url)
    onChange(photos.filter((photo) => photo.id !== id))
  }

  function moverPara(id: string, para: number) {
    const de = photos.findIndex((photo) => photo.id === id)
    if (de === -1 || para < 0 || para >= photos.length || para === de) return
    onChange(mover(photos, de, para))
  }

  function comecarArrasto(event: ReactPointerEvent, id: string) {
    if (event.button !== 0) return
    const grade = gradeRef.current
    if (!grade) return
    event.preventDefault()
    event.stopPropagation()

    // As casas da grade nao mudam de lugar enquanto as fotos trocam entre si: a
    // casa 3 e sempre a casa 3. Medir agora, relativo a grade (para valer mesmo
    // se o cadastro rolar), evita medir fotos no meio da animacao de troca.
    const origem = grade.getBoundingClientRect()
    casasRef.current = photos.map((photo) => {
      const rect = itensRef.current.get(photo.id)?.getBoundingClientRect()
      if (!rect) return { left: 0, top: 0, right: 0, bottom: 0 }
      return {
        left: rect.left - origem.left,
        top: rect.top - origem.top,
        right: rect.right - origem.left,
        bottom: rect.bottom - origem.top,
      }
    })
    setArrastando(id)
  }

  useEffect(() => {
    if (!arrastando) return
    const id = arrastando

    function aoMover(event: PointerEvent) {
      const grade = gradeRef.current
      if (!grade) return
      const origem = grade.getBoundingClientRect()
      const x = event.clientX - origem.left
      const y = event.clientY - origem.top
      const alvo = casasRef.current.findIndex(
        (casa) => x >= casa.left && x <= casa.right && y >= casa.top && y <= casa.bottom,
      )
      if (alvo === -1) return
      const { photos: lista, onChange: mudar } = atual.current
      const de = lista.findIndex((photo) => photo.id === id)
      if (de !== -1 && alvo !== de) mudar(mover(lista, de, alvo))
    }

    function aoSoltar() {
      setArrastando(null)
    }

    // Enquanto arrasta, nada de selecionar texto da pagina sem querer.
    const selecaoAntes = document.body.style.userSelect
    document.body.style.userSelect = 'none'
    window.addEventListener('pointermove', aoMover)
    window.addEventListener('pointerup', aoSoltar)
    window.addEventListener('pointercancel', aoSoltar)
    return () => {
      document.body.style.userSelect = selecaoAntes
      window.removeEventListener('pointermove', aoMover)
      window.removeEventListener('pointerup', aoSoltar)
      window.removeEventListener('pointercancel', aoSoltar)
    }
  }, [arrastando])

  // No celular nao existe hover: os controles ficam sempre a vista. Quem tem
  // mouse ve ao passar por cima da foto (ou ao chegar nela pelo teclado).
  const aoPassar =
    'transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100'
  const botaoFoto =
    'grid size-7 place-items-center rounded-full bg-white/95 text-ink-700 shadow hover:text-brand-700 disabled:pointer-events-none disabled:opacity-40'

  return (
    <div className="space-y-3">
      <div
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          addFiles(event.dataTransfer.files)
        }}
        className={`rounded-3xl border-2 border-dashed p-6 text-center transition-colors ${
          dragging ? 'border-brand-500 bg-brand-50' : 'border-ink-200 bg-ink-50/50'
        }`}
      >
        <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-white text-brand-600 shadow-sm">
          <UploadIcon />
        </div>
        <p className="mt-3 text-sm font-semibold text-ink-900">
          <span className="sm:hidden">Adicione as fotos do veículo</span>
          <span className="hidden sm:inline">Arraste as fotos do veículo aqui</span>
        </p>
        <p className="mt-1 text-xs text-ink-500">
          JPG ou PNG, até {MAX_PHOTOS} fotos. A primeira foto é usada como capa do anúncio.
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <Button type="button" variant="secondary" size="sm" onClick={() => inputRef.current?.click()} icon={<UploadIcon className="size-4" />}>
            Escolher arquivos
          </Button>
          <Button type="button" size="sm" onClick={() => setCameraOpen(true)} icon={<CameraIcon className="size-4" />}>
            Tirar foto
          </Button>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(event) => {
            if (event.target.files) addFiles(event.target.files)
            event.target.value = ''
          }}
        />
      </div>

      {photos.length > 1 && (
        <p className="text-xs text-ink-500">
          <span className="hidden [@media(hover:hover)]:inline">Arraste as fotos para mudar a ordem</span>
          <span className="[@media(hover:hover)]:hidden">Segure o botão do meio e arraste para mudar a ordem</span>
          , ou use as setas. A estrela coloca a foto como capa.
        </p>
      )}

      {photos.length > 0 && (
        <ul ref={gradeRef} className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          <AnimatePresence initial={false}>
            {photos.map((photo, index) => {
              const esta = arrastando === photo.id
              return (
                <motion.li
                  key={photo.id}
                  ref={(el: HTMLLIElement | null) => {
                    if (el) itensRef.current.set(photo.id, el)
                    else itensRef.current.delete(photo.id)
                  }}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: esta ? 1.06 : 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  onPointerDown={(event) => {
                    // Com mouse a foto inteira e a alca. Com o dedo nao: passar o
                    // dedo pela foto tem que continuar rolando a tela.
                    if (event.pointerType !== 'mouse') return
                    if ((event.target as HTMLElement).closest('button')) return
                    comecarArrasto(event, photo.id)
                  }}
                  className={`group relative aspect-square overflow-hidden rounded-2xl border bg-ink-100 [@media(hover:hover)]:cursor-grab ${
                    esta ? 'z-10 cursor-grabbing border-brand-500 shadow-xl ring-2 ring-brand-500' : 'border-ink-200'
                  }`}
                >
                  <img src={photo.url} alt={`Foto ${index + 1}`} draggable={false} className="pointer-events-none size-full object-cover" />

                  <span
                    className={`absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide text-white ${
                      index === 0 ? 'bg-brand-600' : 'bg-ink-900/70'
                    }`}
                  >
                    {index === 0 ? 'Capa' : `${index + 1}ª`}
                  </span>

                  <div className={`absolute right-1.5 top-1.5 flex gap-1 ${aoPassar}`}>
                    {index > 0 && (
                      <button
                        type="button"
                        onClick={() => moverPara(photo.id, 0)}
                        aria-label="Usar como capa"
                        title="Usar como capa"
                        className={botaoFoto}
                      >
                        <StarIcon className="!size-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => remove(photo.id)}
                      aria-label="Remover foto"
                      title="Remover foto"
                      className={`${botaoFoto} hover:!text-red-600`}
                    >
                      <TrashIcon className="!size-4" />
                    </button>
                  </div>

                  {photos.length > 1 && (
                    <div
                      className={`absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/55 to-transparent px-1.5 pb-1.5 pt-5 ${
                        esta ? 'opacity-100' : aoPassar
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => moverPara(photo.id, index - 1)}
                        disabled={index === 0}
                        aria-label="Mover para trás"
                        title="Mover para trás"
                        className={botaoFoto}
                      >
                        <ChevronLeftIcon className="!size-4" />
                      </button>
                      <span
                        onPointerDown={(event) => comecarArrasto(event, photo.id)}
                        aria-hidden
                        title="Segure e arraste para mudar a posição"
                        className="grid size-7 cursor-grab touch-none place-items-center rounded-full bg-white/95 text-ink-700 shadow active:cursor-grabbing"
                      >
                        <GripIcon className="!size-4" />
                      </span>
                      <button
                        type="button"
                        onClick={() => moverPara(photo.id, index + 1)}
                        disabled={index === photos.length - 1}
                        aria-label="Mover para frente"
                        title="Mover para frente"
                        className={botaoFoto}
                      >
                        <ChevronRightIcon className="!size-4" />
                      </button>
                    </div>
                  )}
                </motion.li>
              )
            })}
          </AnimatePresence>
        </ul>
      )}

      <CameraCapture
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => addFiles([file])}
      />
    </div>
  )
}
