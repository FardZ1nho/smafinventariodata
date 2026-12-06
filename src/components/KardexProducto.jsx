import { useEffect, useState } from 'react'
import { useVentana } from '../lib/useVentana'
import { cargarKardex, calcularKardex } from '../lib/kardex'
import { modeloKardex, opcionesDescarga } from '../lib/reportes'
import { nombresUsuarios } from '../lib/usuarios'
import { useAuth } from '../context/AuthContext'
import BotonDescarga from './BotonDescarga'
import Paginador from './Paginador'

const POR_PAGINA = 20

// Historial de un producto con el saldo que quedó después de cada movimiento
export default function KardexProducto({ producto, onClose }) {
  const ventanaRef = useVentana(onClose)
  const { perfil } = useAuth()
  const [datos, setDatos] = useState(null)
  const [nombres, setNombres] = useState({})
  const [error, setError] = useState('')
  const [almacenId, setAlmacenId] = useState('')
  const [pagina, setPagina] = useState(1)

  useEffect(() => {
    cargarKardex(producto.id)
      .then(async (d) => {
        setNombres(await nombresUsuarios(d.movimientos.map((m) => m.recibido_por ?? m.usuario_id)))
        setDatos(d)
      })
      .catch((e) => setError(`No se pudo cargar el kardex: ${e.message}`))
  }, [producto.id])

  const kardex = datos && calcularKardex(datos, almacenId)
  const totalPaginas = kardex ? Math.max(1, Math.ceil(kardex.filas.length / POR_PAGINA)) : 1
  const nombreAlmacen = datos?.stock.find((s) => s.almacen_id === almacenId)?.almacenes?.nombre ?? 'Todos los almacenes'

  return (
    <div className="fixed inset-0 bg-black/40 flex items-end md:items-center justify-center z-50 p-0 md:p-4">
      <div role="dialog" aria-modal="true" ref={ventanaRef} aria-labelledby="kardex-titulo" className="bg-white w-full md:max-w-2xl md:rounded-lg rounded-t-2xl max-h-[90vh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-line flex items-start justify-between gap-3 sticky top-0 bg-white z-10">
          <div className="min-w-0">
            <h3 id="kardex-titulo" className="font-semibold text-ink">Kardex</h3>
            <p className="text-xs text-ink-muted break-words">{producto.nombre}</p>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="text-ink-muted hover:text-ink text-2xl leading-none w-10 h-10 -my-2 -mr-2 flex items-center justify-center shrink-0">×</button>
        </div>

        <div className="p-5 space-y-4">
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          {!kardex && !error && <p className="text-sm text-ink-muted">Cargando...</p>}

          {kardex && (
            <>
              <div className="flex items-center justify-between gap-3">
                <select
                  aria-label="Almacén"
                  value={almacenId}
                  onChange={(e) => { setAlmacenId(e.target.value); setPagina(1) }}
                  className="campo px-3 py-1.5 text-xs min-w-0"
                >
                  <option value="">Todos los almacenes</option>
                  {datos.stock.map((s) => <option key={s.almacen_id} value={s.almacen_id}>{s.almacenes?.nombre ?? 'Almacén'}</option>)}
                </select>
                <BotonDescarga
                  opciones={opcionesDescarga([{
                    etiqueta: 'Kardex del producto',
                    modelo: async () => modeloKardex({ producto, kardex, nombres, nombreAlmacen }),
                  }], perfil?.nombre)}
                />
              </div>

              <div className="border border-line rounded-md divide-y divide-line">
                <div className="flex items-center justify-between px-3 py-2 bg-stone-100">
                  <span className="text-sm font-medium text-ink">Stock actual</span>
                  <span className="font-mono text-sm font-semibold text-ink">{kardex.stockActual} {producto.unidad}</span>
                </div>
                {kardex.filas.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map(({ movimiento: m, fecha, cambio, saldo, porKit }) => (
                  <div key={m.id} className={`flex items-center justify-between gap-3 px-3 py-2 ${m.anulado_at ? 'opacity-60' : ''}`}>
                    <div className="min-w-0">
                      <p className="text-sm text-ink break-words">
                        {m.tipo === 'transferencia'
                          ? `${m.origen?.nombre ?? '?'} → ${m.destino?.nombre ?? '?'}`
                          : `${m.tipo === 'entrada' ? 'Entrada' : 'Salida'} · ${m.almacenes?.nombre ?? '?'}`}
                        {m.anulado_at && <span className="ml-1.5 text-[11px] font-mono uppercase text-danger">anulado</span>}
                      </p>
                      <p className="text-[11px] text-ink-muted break-words">
                        {new Date(fecha).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' })}
                        {porKit && <> · en el kit {m.productos?.nombre}</>}
                        {m.motivo && <> · {m.motivo}</>}
                        {m.numero_comprobante && <> · <span className="font-mono">{m.numero_comprobante}</span></>}
                        {m.importaciones?.codigo && <> · <span className="font-mono">{m.importaciones.codigo}</span></>}
                        {nombres[m.recibido_por ?? m.usuario_id] && <> · {nombres[m.recibido_por ?? m.usuario_id]}</>}
                      </p>
                    </div>
                    <div className="text-right shrink-0 font-mono">
                      <p className={`text-sm font-medium ${cambio > 0 ? 'text-success' : cambio < 0 ? 'text-danger' : 'text-ink-muted'}`}>
                        {cambio > 0 ? `+${cambio}` : cambio}
                      </p>
                      <p className="text-[11px] text-ink-muted">quedan {saldo}</p>
                    </div>
                  </div>
                ))}
                {pagina === totalPaginas && (
                  <div className="flex items-center justify-between gap-3 px-3 py-2 bg-stone-100">
                    <span className="text-sm text-ink">Saldo inicial</span>
                    <span className="font-mono text-sm text-ink">{kardex.saldoInicial}</span>
                  </div>
                )}
              </div>
              <Paginador pagina={pagina} totalPaginas={totalPaginas} onCambiar={setPagina} />
              {kardex.saldoInicial !== 0 && (
                <p className="text-xs text-signal-ink">
                  Hay una diferencia de {kardex.saldoInicial} {producto.unidad} que no se explica con los movimientos registrados.
                  Puede ser stock cargado sin movimiento o un kit cuya receta cambió.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
