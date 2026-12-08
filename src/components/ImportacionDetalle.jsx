import { useVentana } from '../lib/useVentana'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { nombresUsuarios } from '../lib/usuarios'
import { modeloImportacion, opcionesDescarga } from '../lib/reportes'
import { useAuth } from '../context/AuthContext'
import BotonDescarga from './BotonDescarga'
import ImportacionForm from './ImportacionForm'
import { recibirParcial } from '../lib/recepcion'

const ETIQUETA_ESTADO = {
  en_transito: { texto: 'En tránsito', color: 'text-signal-ink bg-signal/10' },
  parcial: { texto: 'Parcial', color: 'text-signal-ink bg-signal/10' },
  confirmado: { texto: 'Confirmado', color: 'text-success bg-success/10' },
  sin_movimientos: { texto: 'Sin productos', color: 'text-ink-muted bg-stone-100' },
}

export default function ImportacionDetalle({ importacion, onClose, onCambio }) {
  const ventanaRef = useVentana(onClose)
  const { perfil, esAdmin } = useAuth()
  // Datos generales de la importación (se pueden editar)
  const [datos, setDatos] = useState(importacion)
  // Formulario de edición: { codigo, referencia, proveedor, fecha, soloFecha }. Los empleados solo cambian la fecha
  const [editando, setEditando] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [lineas, setLineas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [confirmando, setConfirmando] = useState(false)
  const [nombres, setNombres] = useState({})
  // Línea en edición para indicar la cantidad que llegó: { id, cantidad }
  const [recibiendo, setRecibiendo] = useState(null)
  const [agregando, setAgregando] = useState(false)

  async function cargar() {
    setCargando(true)
    const { data } = await supabase
      .from('movimientos')
      .select('*, productos(nombre, unidad, sku), almacenes:almacen_id(nombre)')
      .eq('importacion_id', importacion.id)
      .order('created_at', { ascending: false })
    setLineas(data ?? [])
    setNombres(await nombresUsuarios((data ?? []).map((l) => l.recibido_por)))
    setCargando(false)
  }

  useEffect(() => { cargar() }, [importacion.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Lo que no llegó queda en tránsito, en vez de cerrarse como faltante
  async function recibirYDejarPendiente(id, cantidad) {
    setConfirmando(true)
    const fallo = await recibirParcial(id, cantidad)
    setError(fallo ?? '')
    if (!fallo) {
      setRecibiendo(null)
      await cargar()
      onCambio()
    }
    setConfirmando(false)
  }

  async function confirmarLinea(id, cantidad) {
    // Solo si sigue en tránsito: evita cambiar la cantidad de algo ya recibido
    const { error } = await supabase
      .from('movimientos')
      .update({ estado: 'confirmado', cantidad })
      .eq('id', id)
      .eq('estado', 'en_transito')
    if (error) { setError(error.message); return }
    setRecibiendo(null)
    await cargar()
    onCambio()
  }

  async function confirmarTodo() {
    setConfirmando(true)
    const { error } = await supabase
      .from('movimientos')
      .update({ estado: 'confirmado' })
      .eq('importacion_id', importacion.id)
      .eq('estado', 'en_transito')
      .is('anulado_at', null)
    if (error) setError(error.message)
    await cargar()
    onCambio()
    setConfirmando(false)
  }

  function abrirEdicion(soloFecha) {
    setError('')
    setEditando({
      codigo: datos.codigo,
      referencia: datos.codigo_referencia ?? '',
      proveedor: datos.proveedor ?? '',
      fecha: datos.fecha_llegada_estimada ?? '',
      soloFecha,
    })
  }

  async function guardarEdicion() {
    const codigo = editando.codigo.trim()
    if (!codigo) { setError('El código no puede quedar vacío.'); return }
    if (!editando.fecha) { setError('Indica la fecha estimada de llegada.'); return }
    setGuardando(true)
    setError('')
    // "Cambiar fecha" no toca los demás datos
    const cambios = editando.soloFecha ? { fecha_llegada_estimada: editando.fecha } : {
      codigo,
      codigo_referencia: editando.referencia.trim() || null,
      proveedor: editando.proveedor.trim() || null,
      fecha_llegada_estimada: editando.fecha,
    }
    const { error } = await supabase.from('importaciones').update(cambios).eq('id', datos.id)
    if (error) {
      setError(error.message.includes('duplicate') ? 'Ya existe otra importación con ese código.' : error.message)
      setGuardando(false)
      return
    }
    // Las líneas que siguen en camino llevan su propia copia de la fecha: se actualiza también
    if (cambios.fecha_llegada_estimada !== datos.fecha_llegada_estimada) {
      const { error: errorLineas } = await supabase
        .from('movimientos')
        .update({ fecha_llegada_estimada: cambios.fecha_llegada_estimada })
        .eq('importacion_id', datos.id)
        .eq('estado', 'en_transito')
        .is('anulado_at', null)
      if (errorLineas) setError(`Se guardó la importación, pero no la fecha de sus productos: ${errorLineas.message}`)
    }
    setDatos({ ...datos, ...cambios })
    setEditando(null)
    setGuardando(false)
    await cargar()
    onCambio()
  }

  // Las líneas anuladas se muestran, pero no cuentan para el estado de la importación
  const vigentes = lineas.filter((l) => !l.anulado_at)
  const pendientes = vigentes.filter((l) => l.estado === 'en_transito').length
  const estado = vigentes.length === 0 ? 'sin_movimientos' : pendientes === 0 ? 'confirmado' : pendientes < vigentes.length ? 'parcial' : 'en_transito'

  return (
    <div className="fixed inset-0 bg-black/40 flex items-end md:items-center justify-center z-50 p-0 md:p-4">
      <div role="dialog" aria-modal="true" ref={ventanaRef} aria-labelledby="importacion-detalle-titulo" className="bg-white w-full md:max-w-lg md:rounded-lg rounded-t-2xl max-h-[90vh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-line flex items-start justify-between sticky top-0 bg-white">
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <h3 id="importacion-detalle-titulo" className="font-semibold text-ink font-mono">{datos.codigo}</h3>
              <span className={`text-[11px] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded ${ETIQUETA_ESTADO[estado].color}`}>
                {ETIQUETA_ESTADO[estado].texto}
              </span>
            </div>
            {datos.codigo_referencia && (
              <p className="text-xs text-ink-muted">Ref. <span className="font-mono text-ink">{datos.codigo_referencia}</span></p>
            )}
            <p className="text-xs text-ink-muted">
              {datos.proveedor && <>{datos.proveedor} · </>}
              {estado === 'confirmado' && datos.ultima_recepcion ? (
                <>recibido {new Date(datos.ultima_recepcion).toLocaleDateString('es-PE', { dateStyle: 'medium' })}</>
              ) : datos.fecha_llegada_estimada && (
                <>llegada prevista {new Date(datos.fecha_llegada_estimada + 'T00:00:00').toLocaleDateString('es-PE', { dateStyle: 'medium' })}</>
              )}
            </p>
            {!editando && !cargando && estado !== 'confirmado' && (
              <button onClick={() => abrirEdicion(true)} className="text-xs font-medium text-signal-ink hover:underline py-1">
                Cambiar fecha de llegada
              </button>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {esAdmin && !editando && (
              <button
                onClick={() => abrirEdicion(false)}
                className="text-xs font-medium text-signal-ink hover:underline"
              >
                Editar
              </button>
            )}
            <button onClick={onClose} aria-label="Cerrar" className="text-ink-muted hover:text-ink text-2xl leading-none w-10 h-10 -my-2 -mr-2 flex items-center justify-center shrink-0">×</button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {error && <p className="text-sm text-danger">{error}</p>}

          {editando && (
            <div className="border border-line rounded-md p-3 space-y-3 bg-stone-100/40">
              <p className="text-xs font-medium text-ink-muted uppercase tracking-wide">
                {editando.soloFecha ? 'Cambiar fecha de llegada' : 'Editar importación'}
              </p>
              {!editando.soloFecha && (<>
              <div>
                <label htmlFor="edit-codigo" className="block text-xs text-ink-muted mb-1">Código</label>
                <input
                  id="edit-codigo"
                  value={editando.codigo}
                  onChange={(e) => setEditando({ ...editando, codigo: e.target.value })}
                  className="w-full campo px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="edit-referencia" className="block text-xs text-ink-muted mb-1">Código de referencia (opcional)</label>
                <input
                  id="edit-referencia"
                  value={editando.referencia}
                  onChange={(e) => setEditando({ ...editando, referencia: e.target.value })}
                  placeholder="ej. MK 26449"
                  className="w-full campo px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="edit-proveedor" className="block text-xs text-ink-muted mb-1">Proveedor</label>
                <input
                  id="edit-proveedor"
                  value={editando.proveedor}
                  onChange={(e) => setEditando({ ...editando, proveedor: e.target.value })}
                  className="w-full campo px-3 py-2 text-sm"
                />
              </div>
              </>)}
              <div>
                <label htmlFor="edit-fecha" className="block text-xs text-ink-muted mb-1">Fecha estimada de llegada</label>
                <input
                  id="edit-fecha"
                  type="date"
                  value={editando.fecha}
                  onChange={(e) => setEditando({ ...editando, fecha: e.target.value })}
                  className="w-full campo px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button onClick={() => { setEditando(null); setError('') }} className="text-xs text-ink-muted hover:underline">
                  Cancelar
                </button>
                <button
                  onClick={guardarEdicion}
                  disabled={guardando}
                  className="text-xs font-medium bg-ink text-white rounded px-3 py-1.5 hover:bg-ink/90 disabled:opacity-50"
                >
                  {guardando ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </div>
          )}

          {!cargando && vigentes.length > 0 && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-ink-muted">
                {estado === 'confirmado' ? 'Constancia con lo recibido, fechas y responsables.'
                  : estado === 'parcial' ? 'Documento con lo recibido y lo pendiente.'
                  : 'Hoja para contar la mercadería cuando llegue.'}
              </p>
              <BotonDescarga
                opciones={opcionesDescarga([{
                  etiqueta: estado === 'confirmado' ? 'Constancia de recepción' : 'Hoja de recepción',
                  modelo: () => modeloImportacion({ importacion: datos, lineas, estado }),
                }], perfil?.nombre)}
              />
            </div>
          )}

          {pendientes > 0 && (
            <button
              onClick={confirmarTodo}
              disabled={confirmando}
              className="w-full boton-principal py-2.5"
            >
              {confirmando ? 'Confirmando...' : `Confirmar toda la importación (${pendientes} pendiente${pendientes === 1 ? '' : 's'})`}
            </button>
          )}

          <div>
            <div className="flex items-center justify-between gap-3 mb-2">
              <h4 className="text-xs font-medium text-ink-muted uppercase tracking-wide">
                Productos del lote ({lineas.length})
              </h4>
              <button onClick={() => setAgregando(true)} className="text-xs font-medium text-signal-ink hover:underline py-1 shrink-0">
                + Agregar productos
              </button>
            </div>
            {cargando ? (
              <p className="text-sm text-ink-muted">Cargando...</p>
            ) : lineas.length === 0 ? (
              <p className="text-sm text-ink-muted">Esta importación todavía no tiene productos.</p>
            ) : (
              <div className="border border-line rounded-md divide-y divide-line">
                {lineas.map((l) => {
                  const editando = recibiendo?.id === l.id
                  const cantidadValida = editando && Number.isInteger(Number(recibiendo.cantidad)) && Number(recibiendo.cantidad) >= 1
                  const faltan = cantidadValida ? l.cantidad - Number(recibiendo.cantidad) : 0
                  return (
                    <div key={l.id} className={`px-3 py-2.5 ${l.anulado_at ? 'opacity-60' : ''}`}>
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className={`text-sm text-ink break-words ${l.anulado_at ? 'line-through' : ''}`} title={l.productos?.nombre}>{l.productos?.nombre ?? 'Producto eliminado'}</p>
                          <p className="text-xs text-ink-muted">
                            {l.almacenes?.nombre} · <span className="font-mono">{l.cantidad} {l.productos?.unidad}</span>
                            {l.cantidad_esperada != null && (
                              <span className="text-signal-ink"> de {l.cantidad_esperada} pedidas</span>
                            )}
                          </p>
                          {l.estado === 'confirmado' && l.recibido_at && (
                            <p className="text-[11px] text-ink-muted">
                              Recibido {new Date(l.recibido_at).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' })}
                              {nombres[l.recibido_por] && <> · {nombres[l.recibido_por]}</>}
                            </p>
                          )}
                        </div>
                        {l.anulado_at ? (
                          <span className="text-[11px] font-mono uppercase tracking-wide bg-danger/10 text-danger px-1.5 py-0.5 rounded shrink-0">
                            anulado
                          </span>
                        ) : l.estado === 'en_transito' ? (
                          !editando && (
                            <button
                              onClick={() => setRecibiendo({ id: l.id, cantidad: l.cantidad })}
                              className="text-xs font-medium text-signal-ink hover:underline shrink-0"
                            >
                              Confirmar
                            </button>
                          )
                        ) : (
                          <span className="text-[11px] font-mono uppercase tracking-wide bg-success/10 text-success px-1.5 py-0.5 rounded shrink-0">
                            llegó
                          </span>
                        )}
                      </div>

                      {editando && (
                        <div className="mt-2 flex items-center gap-2">
                          <label htmlFor={`recibido-${l.id}`} className="text-xs text-ink-muted shrink-0">Llegaron</label>
                          <input
                            id={`recibido-${l.id}`}
                            type="number" min="1" step="1"
                            value={recibiendo.cantidad}
                            onChange={(e) => setRecibiendo({ ...recibiendo, cantidad: e.target.value })}
                            className="w-20 campo px-2 py-1 text-sm font-mono text-center"
                          />
                          <span className="text-xs text-ink-muted">de {l.cantidad}</span>
                          {faltan <= 0 && (
                            <button
                              onClick={() => confirmarLinea(l.id, Number(recibiendo.cantidad))}
                              disabled={!cantidadValida}
                              className="ml-auto text-xs font-medium bg-ink text-white rounded px-2.5 py-1 hover:bg-ink/90 disabled:opacity-50"
                            >
                              Recibir
                            </button>
                          )}
                          <button onClick={() => setRecibiendo(null)} className={`text-xs text-ink-muted hover:underline ${faltan > 0 ? 'ml-auto' : ''}`}>
                            Cancelar
                          </button>
                        </div>
                      )}
                      {editando && faltan > 0 && (
                        <div className="mt-2 space-y-2">
                          <p className="text-xs text-signal-ink">¿Qué pasa con lo que falta ({faltan})?</p>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <button
                              onClick={() => recibirYDejarPendiente(l.id, Number(recibiendo.cantidad))}
                              disabled={confirmando}
                              className="flex-1 text-xs font-medium bg-ink text-white rounded px-2.5 py-2 hover:bg-ink/90 disabled:opacity-50"
                            >
                              Llegará después: dejar pendiente
                            </button>
                            <button
                              onClick={() => confirmarLinea(l.id, Number(recibiendo.cantidad))}
                              disabled={confirmando}
                              className="flex-1 text-xs font-medium border border-line text-ink rounded px-2.5 py-2 hover:bg-stone-100 disabled:opacity-50"
                            >
                              No llegará: cerrar con faltante
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {agregando && (
        <ImportacionForm
          importacion={datos}
          onClose={() => { setAgregando(false); cargar(); onCambio() }}
          onSaved={() => { setAgregando(false); cargar(); onCambio() }}
        />
      )}
    </div>
  )
}
