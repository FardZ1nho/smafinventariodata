import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import MovimientoForm from '../components/MovimientoForm'
import MovimientoDetalle from '../components/MovimientoDetalle'
import SelectorProducto from '../components/SelectorProducto'
import Paginador from '../components/Paginador'
import BotonDescarga from '../components/BotonDescarga'
import { modeloMovimientos, opcionesDescarga } from '../lib/reportes'
import { recibirParcial, traducirError } from '../lib/recepcion'
import { fechaCorta } from '../lib/pdf'
import Cargando from '../components/Cargando'

const SELECT_MOVIMIENTO = '*, productos(nombre, unidad, tipo, sku), almacenes:almacen_id(nombre), origen:almacen_origen_id(nombre), destino:almacen_destino_id(nombre), importaciones(codigo)'
const POR_PAGINA = 15

export default function Movimientos() {
  const { perfil, esAdmin } = useAuth()
  const [movimientos, setMovimientos] = useState([])
  const [totalMovimientos, setTotalMovimientos] = useState(0)
  const [productos, setProductos] = useState([])
  const [almacenes, setAlmacenes] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [movimientoDetalle, setMovimientoDetalle] = useState(null)

  // Filtros del historial
  const [filtroTipo, setFiltroTipo] = useState('todos')
  const [filtroProducto, setFiltroProducto] = useState('')
  const [fechaDesde, setFechaDesde] = useState('')
  const [fechaHasta, setFechaHasta] = useState('')
  const [pagina, setPagina] = useState(1)

  // En celular el formulario y el historial van en pestañas; en computadora se ven juntos
  const [vista, setVista] = useState('registrar')
  const [importacionesExistentes, setImportacionesExistentes] = useState([]) // para autocompletar código

  async function cargarListasBase() {
    const [{ data: prods }, { data: alms }, { data: imps }] = await Promise.all([
      supabase.from('productos').select('id, nombre, tipo, unidad, sku').eq('activo', true).order('nombre'),
      supabase.from('almacenes').select('id, nombre').eq('activo', true).order('nombre'),
      supabase.from('importaciones').select('id, codigo, codigo_referencia, proveedor, fecha_llegada_estimada').order('created_at', { ascending: false }),
    ])
    setProductos(prods ?? [])
    setAlmacenes(alms ?? [])
    setImportacionesExistentes(imps ?? [])
  }

  // Consulta del historial con los filtros actuales. La usan la lista paginada y el PDF.
  function consultaHistorial(opciones) {
    let query = supabase
      .from('movimientos')
      .select(SELECT_MOVIMIENTO, opciones)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })

    if (filtroTipo !== 'todos') query = query.eq('tipo', filtroTipo)
    if (filtroProducto) query = query.eq('producto_id', filtroProducto)
    // Las fechas del filtro son días en hora local (Lima); se convierten a instantes UTC
    if (fechaDesde) query = query.gte('created_at', new Date(`${fechaDesde}T00:00:00`).toISOString())
    if (fechaHasta) {
      const diaSiguiente = new Date(`${fechaHasta}T00:00:00`)
      diaSiguiente.setDate(diaSiguiente.getDate() + 1)
      query = query.lt('created_at', diaSiguiente.toISOString())
    }
    return query
  }

  async function cargarMovimientos() {
    setCargando(true)
    const desde = (pagina - 1) * POR_PAGINA
    const { data, error, count } = await consultaHistorial({ count: 'exact' }).range(desde, desde + POR_PAGINA - 1)
    if (error) setError(error.message)
    setMovimientos(data ?? [])
    setTotalMovimientos(count ?? 0)
    setCargando(false)
  }

  useEffect(() => { cargarListasBase() }, [])
  useEffect(() => { cargarMovimientos() }, [filtroTipo, filtroProducto, fechaDesde, fechaHasta, pagina]) // eslint-disable-line react-hooks/exhaustive-deps

  function actualizarFiltro(setter, valor) {
    setter(valor)
    setPagina(1)
  }
  function limpiarFiltros() {
    setFiltroTipo('todos')
    setFiltroProducto('')
    setFechaDesde('')
    setFechaHasta('')
    setPagina(1)
  }

  // dejarPendiente: lo que no llegó queda en tránsito, en vez de cerrarse como faltante
  async function confirmarLlegada(id, cantidadRecibida, dejarPendiente) {
    if (dejarPendiente) {
      const fallo = await recibirParcial(id, cantidadRecibida)
      if (fallo) return fallo
      setMovimientoDetalle(null)
      cargarMovimientos()
      return
    }
    // Solo si sigue en tránsito: evita cambiar la cantidad de algo ya recibido (doble clic, dos usuarios)
    const { error } = await supabase
      .from('movimientos')
      .update({ estado: 'confirmado', cantidad: cantidadRecibida })
      .eq('id', id)
      .eq('estado', 'en_transito')
      .is('anulado_at', null)
    if (error) return traducirError(error.message)
    setMovimientoDetalle(null)
    cargarMovimientos()
    cargarListasBase()
  }

  async function anularMovimiento(id, motivo) {
    const { error } = await supabase.rpc('anular_movimiento', { p_movimiento_id: id, p_motivo: motivo })
    if (error) return traducirError(error.message)
    setMovimientoDetalle(null)
    cargarMovimientos()
    cargarListasBase()
  }

  const totalPaginas = Math.max(1, Math.ceil(totalMovimientos / POR_PAGINA))

  return (
    <div>
      <h2 className="text-2xl font-semibold text-ink mb-1">Movimientos</h2>
      <p className="text-sm text-ink-muted mb-6">Registra entradas, salidas y transferencias entre almacenes.</p>

      <div className="md:hidden flex rounded-md bg-stone-100 p-1 mb-4">
        {[['registrar', 'Registrar'], ['historial', 'Historial']].map(([valor, etiqueta]) => (
          <button
            key={valor}
            type="button"
            aria-pressed={vista === valor}
            onClick={() => setVista(valor)}
            className={`flex-1 py-2 text-sm font-medium rounded transition ${vista === valor ? 'bg-white shadow-sm text-ink' : 'text-ink-muted'}`}
          >
            {etiqueta}
          </button>
        ))}
      </div>

      <div className="grid md:grid-cols-[380px_1fr] gap-6">
        {/* Formulario */}
        <div className={`bg-white border border-line rounded-lg p-5 h-fit min-w-0 ${vista === 'registrar' ? '' : 'hidden md:block'}`}>
          {error && <p role="alert" className="text-sm text-danger mb-4">{error}</p>}
          <MovimientoForm
            productos={productos}
            almacenes={almacenes}
            importaciones={importacionesExistentes}
            onRegistrado={() => { cargarListasBase(); cargarMovimientos() }}
          />
        </div>

        {/* Historial */}
        <div className={`min-w-0 ${vista === 'historial' ? '' : 'hidden md:block'}`}>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium text-ink-muted uppercase tracking-wide">Historial</h3>
            <div className="flex items-center gap-3">
              {(filtroTipo !== 'todos' || filtroProducto || fechaDesde || fechaHasta) && (
                <button onClick={limpiarFiltros} className="text-xs font-medium text-signal-ink hover:underline">
                  Limpiar filtros
                </button>
              )}
              <BotonDescarga
                opciones={opcionesDescarga([{
                  etiqueta: 'Historial de movimientos',
                  modelo: () => modeloMovimientos({
                    construirConsulta: () => consultaHistorial(),
                    filtros: [
                      filtroTipo === 'todos' ? 'Todos los tipos' : `Tipo: ${filtroTipo}`,
                      filtroProducto && `Producto: ${productos.find((p) => p.id === filtroProducto)?.nombre ?? ''}`,
                      fechaDesde && `Desde ${fechaCorta(fechaDesde)}`,
                      fechaHasta && `Hasta ${fechaCorta(fechaHasta)}`,
                      `${totalMovimientos} movimientos`,
                    ].filter(Boolean).join(' · '),
                  }),
                }], perfil?.nombre)}
              />
            </div>
          </div>

          {/* Filtros */}
          <div className="flex flex-wrap gap-2 mb-4">
            <div className="w-full sm:w-64">
              <SelectorProducto
                productos={productos}
                value={filtroProducto}
                onChange={(id) => actualizarFiltro(setFiltroProducto, id)}
                placeholder="Buscar movimientos de un producto..."
              />
            </div>
            <div className="flex rounded-md bg-stone-100 p-1">
              {['todos', 'entrada', 'salida', 'transferencia'].map((t) => (
                <button
                  key={t}
                  onClick={() => actualizarFiltro(setFiltroTipo, t)}
                  className={`px-3 py-1.5 text-xs font-medium rounded capitalize transition ${filtroTipo === t ? 'bg-white shadow-sm text-ink' : 'text-ink-muted'}`}
                >
                  {t}
                </button>
              ))}
            </div>
            <input
              type="date"
              value={fechaDesde}
              onChange={(e) => actualizarFiltro(setFechaDesde, e.target.value)}
              className="campo px-2.5 py-1.5 text-xs"
              title="Desde"
            />
            <input
              type="date"
              value={fechaHasta}
              onChange={(e) => actualizarFiltro(setFechaHasta, e.target.value)}
              className="campo px-2.5 py-1.5 text-xs"
              title="Hasta"
            />
          </div>

          {cargando ? (
            <Cargando />
          ) : movimientos.length === 0 ? (
            <p className="text-sm text-ink-muted">No hay movimientos con esos filtros.</p>
          ) : (
            <>
              <div className="bg-white border border-line rounded-lg divide-y divide-line">
                {movimientos.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setMovimientoDetalle(m)}
                    className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-stone-100/60 transition ${m.anulado_at ? 'opacity-60' : ''}`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className={`text-sm font-medium text-ink break-words min-w-0 ${m.anulado_at ? 'line-through' : ''}`}>{m.productos?.nombre ?? 'Producto eliminado'}</p>
                        {m.anulado_at && (
                          <span className="text-[11px] font-mono uppercase tracking-wide bg-danger/10 text-danger px-1.5 py-0.5 rounded">anulado</span>
                        )}
                        {!m.anulado_at && m.estado === 'en_transito' && (
                          <span className="text-[11px] font-mono uppercase tracking-wide bg-signal/10 text-signal-ink px-1.5 py-0.5 rounded">tránsito</span>
                        )}
                      </div>
                      <p className="text-xs text-ink-muted">
                        {m.tipo === 'transferencia'
                          ? `${m.origen?.nombre ?? '?'} → ${m.destino?.nombre ?? '?'}`
                          : m.almacenes?.nombre ?? '—'}
                        {m.motivo && <> · {m.motivo}</>}
                        {m.numero_comprobante && <> · <span className="font-mono">{m.numero_comprobante}</span></>}
                        {m.importaciones?.codigo && <> · <span className="font-mono">{m.importaciones.codigo}</span></>}
                        {m.estado === 'en_transito' && m.fecha_llegada_estimada && (
                          <> · llega {new Date(m.fecha_llegada_estimada + 'T00:00:00').toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })}</>
                        )}
                        {!(m.estado === 'en_transito' && m.fecha_llegada_estimada) && (
                          <> · {new Date(m.created_at).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })}</>
                        )}
                      </p>
                    </div>
                    <span className={`font-mono text-sm font-medium shrink-0 ${
                      m.tipo === 'entrada' ? 'text-success' : m.tipo === 'salida' ? 'text-danger' : 'text-ink'
                    }`}>
                      {m.tipo === 'entrada' ? '+' : m.tipo === 'salida' ? '-' : '⇄'}{m.cantidad}
                    </span>
                  </button>
                ))}
              </div>
              <Paginador pagina={pagina} totalPaginas={totalPaginas} onCambiar={setPagina} />
            </>
          )}
        </div>
      </div>

      {movimientoDetalle && (
        <MovimientoDetalle
          movimiento={movimientoDetalle}
          onClose={() => setMovimientoDetalle(null)}
          onConfirmarLlegada={confirmarLlegada}
          onAnular={esAdmin ? anularMovimiento : null}
        />
      )}
    </div>
  )
}