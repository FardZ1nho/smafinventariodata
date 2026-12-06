import SelectorProducto from './SelectorProducto'
import { nuevoId } from '../lib/ids'

/**
 * Buscador que va sumando productos a una lista con su cantidad.
 * lineas: [{ id, producto, cantidad }], la última agregada va primero.
 * disponible(producto): stock que se puede sacar, o null si no aplica.
 */
export default function ListaProductos({ id, productos, lineas, onCambiar, cargando, disponible = () => null }) {
  const agregados = new Set(lineas.map((l) => l.producto.id))
  const total = lineas.reduce((suma, l) => suma + (Number(l.cantidad) || 0), 0)

  function agregar(productoId) {
    const producto = productos.find((p) => p.id === productoId)
    if (producto) onCambiar([{ id: nuevoId(), producto, cantidad: '' }, ...lineas])
  }

  // Enter no envía el formulario a medias: desde una cantidad, pasa a buscar el siguiente producto
  function alPulsarTecla(e) {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return
    e.preventDefault()
    if (e.target.dataset.cantidad) document.getElementById(id)?.focus()
  }

  return (
    <div onKeyDown={alPulsarTecla}>
      <label htmlFor={id} className="block text-sm font-medium text-ink mb-1.5">Agregar productos</label>
      {/* key: al agregar o quitar un producto, la casilla de búsqueda vuelve a quedar vacía */}
      <SelectorProducto
        key={lineas.length}
        id={id}
        productos={productos.filter((p) => !agregados.has(p.id))}
        value=""
        onChange={agregar}
        placeholder={cargando ? 'Cargando productos...' : 'Buscar por nombre o SKU...'}
      />

      {lineas.length === 0 ? (
        <p className="text-xs text-ink-muted mt-2">Aún no hay productos. Puedes agregar todos los que necesites.</p>
      ) : (
        <>
          <ul className="mt-3 border border-line rounded-md divide-y divide-line">
            {lineas.map((l) => {
              const hay = disponible(l.producto)
              const excede = hay !== null && Number(l.cantidad) > hay
              return (
                <li key={l.id} className="flex items-center gap-2 pl-3 pr-1 py-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-ink break-words leading-snug">
                      {l.producto.nombre}{l.producto.tipo === 'kit' && <span className="text-ink-muted"> (kit)</span>}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {l.producto.sku && <span className="font-mono">{l.producto.sku} · </span>}
                      {hay === null
                        ? l.producto.unidad
                        : <span className={excede || hay <= 0 ? 'text-danger' : ''}>Disponible: {hay} {l.producto.unidad}</span>}
                    </p>
                  </div>
                  <input
                    type="number" min="1" step="1" inputMode="numeric"
                    autoFocus
                    data-cantidad="1"
                    aria-label={`Cantidad de ${l.producto.nombre}`}
                    placeholder="Cant."
                    value={l.cantidad}
                    onChange={(e) => onCambiar(lineas.map((x) => (x.id === l.id ? { ...x, cantidad: e.target.value } : x)))}
                    className="w-20 campo px-2 py-2 text-sm font-mono text-center shrink-0"
                  />
                  <button
                    type="button"
                    onClick={() => onCambiar(lineas.filter((x) => x.id !== l.id))}
                    aria-label={`Quitar ${l.producto.nombre}`}
                    className="text-danger text-xl leading-none w-10 h-10 shrink-0"
                  >
                    ×
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="text-xs text-ink-muted mt-2">
            {lineas.length} producto{lineas.length === 1 ? '' : 's'} · {total} unidades en total
          </p>
        </>
      )}
    </div>
  )
}
