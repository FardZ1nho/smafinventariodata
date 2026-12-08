import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import Paginador from '../components/Paginador'
import ImportacionDetalle from '../components/ImportacionDetalle'
import ImportacionForm from '../components/ImportacionForm'
import BotonDescarga from '../components/BotonDescarga'
import { modeloListadoImportaciones, opcionesDescarga } from '../lib/reportes'
import { useAuth } from '../context/AuthContext'
import { tiempoDeLlegada } from '../lib/formato'
import Cargando from '../components/Cargando'

const POR_PAGINA = 10

const ETIQUETA_ESTADO = {
  en_transito: { texto: 'En tránsito', color: 'text-signal-ink bg-signal/10' },
  parcial: { texto: 'Parcial', color: 'text-signal-ink bg-signal/10' },
  confirmado: { texto: 'Confirmado', color: 'text-success bg-success/10' },
  sin_movimientos: { texto: 'Sin productos', color: 'text-ink-muted bg-stone-100' },
}

export default function Importaciones() {
  const { perfil } = useAuth()
  const [importaciones, setImportaciones] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [filtroEstado, setFiltroEstado] = useState('todas')
  const [pagina, setPagina] = useState(1)
  const [detalle, setDetalle] = useState(null)
  const [creando, setCreando] = useState(false)
  const [ok, setOk] = useState('')

  async function cargar() {
    setCargando(true)
    const { data, error } = await supabase
      .from('importaciones_resumen')
      .select('*')
      .order('fecha_llegada_estimada', { ascending: true, nullsFirst: false })
    if (error) setError(error.message)
    setImportaciones(data ?? [])
    setCargando(false)
  }

  useEffect(() => { cargar() }, [])

  function actualizarFiltro(setter, valor) {
    setter(valor)
    setPagina(1)
  }

  const filtradas = importaciones.filter((i) => {
    const coincideTexto =
      i.codigo.toLowerCase().includes(busqueda.toLowerCase()) ||
      (i.codigo_referencia ?? '').toLowerCase().includes(busqueda.toLowerCase()) ||
      (i.proveedor ?? '').toLowerCase().includes(busqueda.toLowerCase())
    const coincideEstado = filtroEstado === 'todas' || i.estado === filtroEstado
    return coincideTexto && coincideEstado
  })

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA))
  const paginadas = filtradas.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-6">
        <div>
          <h2 className="text-2xl font-semibold text-ink mb-1">Importaciones</h2>
          <p className="text-sm text-ink-muted">Lotes de productos agrupados por código de importación.</p>
        </div>
        <div className="flex flex-row-reverse sm:flex-row items-center gap-2">
          <BotonDescarga
            opciones={opcionesDescarga([{
              etiqueta: 'Listado de importaciones',
              modelo: async () => modeloListadoImportaciones({
                importaciones: filtradas,
                filtros: [
                  filtroEstado === 'todas' ? 'Todos los estados' : `Estado: ${ETIQUETA_ESTADO[filtroEstado].texto}`,
                  busqueda && `Búsqueda: "${busqueda}"`,
                  `${filtradas.length} de ${importaciones.length} importaciones`,
                ].filter(Boolean).join(' · '),
              }),
            }], perfil?.nombre)}
          />
          <button
            onClick={() => { setOk(''); setCreando(true) }}
            className="flex-1 sm:flex-none boton-principal px-4 py-2.5 whitespace-nowrap"
          >
            + Nueva importación
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <input
          value={busqueda}
          onChange={(e) => actualizarFiltro(setBusqueda, e.target.value)}
          placeholder="Buscar por código, referencia o proveedor..."
          className="flex-1 campo px-3 py-2 text-sm"
        />
        <div className="flex rounded-md bg-stone-100 p-1 w-fit flex-wrap">
          {['todas', 'en_transito', 'parcial', 'confirmado'].map((e) => (
            <button
              key={e}
              onClick={() => actualizarFiltro(setFiltroEstado, e)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition ${filtroEstado === e ? 'bg-white shadow-sm text-ink' : 'text-ink-muted'}`}
            >
              {e === 'todas' ? 'Todas' : ETIQUETA_ESTADO[e].texto}
            </button>
          ))}
        </div>
      </div>

      {ok && <p role="status" className="text-sm text-success mb-4">{ok}</p>}
      {error && <p className="text-sm text-danger mb-4">{error}</p>}

      {cargando ? (
        <Cargando />
      ) : paginadas.length === 0 ? (
        <p className="text-sm text-ink-muted">No hay importaciones con esos filtros.</p>
      ) : (
        <>
          <div className="bg-white border border-line rounded-lg divide-y divide-line">
            {paginadas.map((i) => {
              const llegada = i.estado === 'confirmado' ? null : tiempoDeLlegada(i.fecha_llegada_estimada)
              return (
                <button
                  key={i.id}
                  onClick={() => setDetalle(i)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-stone-100/60 transition"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-mono font-medium text-ink">{i.codigo}</span>
                      <span className={`text-[11px] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded ${ETIQUETA_ESTADO[i.estado].color}`}>
                        {ETIQUETA_ESTADO[i.estado].texto}
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted mt-0.5">
                      {i.codigo_referencia && <>Ref. <span className="font-mono">{i.codigo_referencia}</span> · </>}
                      {i.proveedor && <>{i.proveedor} · </>}
                      {i.total_lineas} producto{i.total_lineas === 1 ? '' : 's'} · {i.total_unidades} unidades
                      {i.unidades_esperadas != null && i.unidades_esperadas !== i.total_unidades && (
                        <span className="text-signal-ink"> de {i.unidades_esperadas} pedidas</span>
                      )}
                      {i.estado === 'confirmado' && i.ultima_recepcion ? (
                        <> · recibido {new Date(i.ultima_recepcion).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })}</>
                      ) : i.fecha_llegada_estimada && (
                        <> · llega {new Date(i.fecha_llegada_estimada + 'T00:00:00').toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })}</>
                      )}
                    </p>
                  </div>
                  {llegada && (
                    <span className={`text-xs font-mono shrink-0 ${llegada.urgente ? 'text-danger' : 'text-ink-muted'}`}>
                      {llegada.texto}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          <Paginador pagina={pagina} totalPaginas={totalPaginas} onCambiar={setPagina} />
        </>
      )}

      {creando && (
        <ImportacionForm
          onClose={() => { setCreando(false); cargar() }}
          onSaved={(mensaje) => { setCreando(false); setOk(mensaje); cargar() }}
        />
      )}

      {detalle && (
        <ImportacionDetalle
          importacion={detalle}
          onClose={() => setDetalle(null)}
          onCambio={cargar}
        />
      )}
    </div>
  )
}