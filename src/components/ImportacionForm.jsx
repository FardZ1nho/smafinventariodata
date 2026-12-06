import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { useVentana } from '../lib/useVentana'
import SelectorProducto from './SelectorProducto'

const normalizar = (texto) => texto.trim().toLowerCase()

// Registra una importación completa: los datos generales una sola vez y todos sus productos en una lista.
// Los productos quedan "en tránsito": el stock sube recién al confirmar la llegada.
export default function ImportacionForm({ onClose, onSaved }) {
  const { user } = useAuth()
  const ventanaRef = useVentana(intentarCerrar)
  const [productos, setProductos] = useState([])
  const [almacenes, setAlmacenes] = useState([])
  const [existentes, setExistentes] = useState([])
  const [cargando, setCargando] = useState(true)
  const [form, setForm] = useState({ codigo: '', proveedor: '', fecha: '', almacen_id: '' })
  const [lineas, setLineas] = useState([]) // [{ producto, cantidad }], la última agregada va primero
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  // Si se creó la importación pero fallaron sus productos, al reintentar se usa la misma
  const importacionCreada = useRef(null)

  const hoy = new Date().toLocaleDateString('en-CA') // AAAA-MM-DD en hora local

  useEffect(() => {
    async function cargar() {
      const [prods, alms, imps] = await Promise.all([
        supabase.from('productos').select('id, nombre, tipo, unidad, sku').eq('activo', true).eq('tipo', 'simple').order('nombre'),
        supabase.from('almacenes').select('id, nombre').eq('activo', true).order('nombre'),
        supabase.from('importaciones').select('id, codigo'),
      ])
      const fallo = prods.error ?? alms.error ?? imps.error
      if (fallo) setError(`No se pudieron cargar los datos: ${fallo.message}`)
      setProductos(prods.data ?? [])
      setAlmacenes(alms.data ?? [])
      setExistentes(imps.data ?? [])
      setCargando(false)
    }
    cargar()
  }, [])

  function actualizar(campo, valor) {
    setForm((f) => ({ ...f, [campo]: valor }))
  }

  function agregar(id) {
    const producto = productos.find((p) => p.id === id)
    if (producto) setLineas((l) => [{ producto, cantidad: '' }, ...l])
  }
  function cambiarCantidad(id, cantidad) {
    setLineas((l) => l.map((x) => (x.producto.id === id ? { ...x, cantidad } : x)))
  }
  function quitar(id) {
    setLineas((l) => l.filter((x) => x.producto.id !== id))
  }

  function intentarCerrar() {
    if (guardando) return
    const hayDatos = lineas.length > 0 || form.codigo.trim() || form.proveedor.trim()
    if (hayDatos && !confirm('¿Salir sin guardar? Se perderá lo que escribiste.')) return
    onClose()
  }

  // Enter no guarda a medias: desde una cantidad, pasa a buscar el siguiente producto
  function alPulsarTecla(e) {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return
    e.preventDefault()
    if (e.target.dataset.cantidad) document.getElementById('imp-producto')?.focus()
  }

  const codigoRepetido = existentes.some((i) => normalizar(i.codigo) === normalizar(form.codigo))
  const totalUnidades = lineas.reduce((suma, l) => suma + (Number(l.cantidad) || 0), 0)

  function validar() {
    if (!form.codigo.trim()) return 'Indica el código de importación.'
    if (codigoRepetido) return 'Ya existe una importación con ese código.'
    if (!form.fecha) return 'Indica la fecha estimada de llegada.'
    if (form.fecha < hoy) return 'La fecha estimada de llegada ya pasó.'
    if (!form.almacen_id) return 'Elige el almacén al que llega.'
    if (lineas.length === 0) return 'Agrega al menos un producto.'
    const mala = lineas.find((l) => !Number.isInteger(Number(l.cantidad)) || Number(l.cantidad) < 1)
    if (mala) return `Indica una cantidad entera, desde 1, para "${mala.producto.nombre}".`
    return ''
  }

  async function guardar(e) {
    e.preventDefault()
    const problema = validar()
    setError(problema)
    if (problema) return
    setGuardando(true)
    const fallo = await registrar()
    setGuardando(false)
    if (fallo) { setError(fallo); return }
    onSaved(`Importación ${form.codigo.trim()} registrada con ${lineas.length} producto${lineas.length === 1 ? '' : 's'}. El stock subirá cuando confirmes la llegada.`)
  }

  // Devuelve el mensaje de error, o null si todo se guardó
  async function registrar() {
    const cabecera = {
      codigo: form.codigo.trim(),
      proveedor: form.proveedor.trim() || null,
      fecha_llegada_estimada: form.fecha,
    }
    const mensaje = (error) => (error.message.includes('duplicate') ? 'Ya existe una importación con ese código.' : error.message)

    if (!importacionCreada.current) {
      const { data, error } = await supabase
        .from('importaciones')
        .insert({ ...cabecera, usuario_id: user.id })
        .select('id')
        .single()
      if (error) return mensaje(error)
      importacionCreada.current = data.id
    } else {
      // Reintento: si la conexión se cortó después de guardar, los productos ya están y no se duplican
      const { data: yaGuardados, error: errorConsulta } = await supabase
        .from('movimientos').select('id').eq('importacion_id', importacionCreada.current).limit(1)
      if (errorConsulta) return errorConsulta.message
      if (yaGuardados.length > 0) {
        return 'Los productos de esta importación ya se habían guardado en el intento anterior. Cierra esta ventana y revísala en la lista.'
      }
      const { error } = await supabase.from('importaciones').update(cabecera).eq('id', importacionCreada.current)
      if (error) return mensaje(error)
    }

    // Todos los productos van en un solo envío: o se guardan todos o ninguno
    const { error } = await supabase.from('movimientos').insert(
      [...lineas].reverse().map((l) => ({
        producto_id: l.producto.id,
        tipo: 'entrada',
        estado: 'en_transito',
        cantidad: Number(l.cantidad),
        almacen_id: form.almacen_id,
        importacion_id: importacionCreada.current,
        fecha_llegada_estimada: form.fecha,
        usuario_id: user.id,
      }))
    )
    if (error) return `No se pudo confirmar que los productos se guardaran. Pulsa Guardar otra vez. (${error.message})`
    return null
  }

  const idsAgregados = new Set(lineas.map((l) => l.producto.id))

  return (
    <div className="fixed inset-0 bg-black/40 flex items-end md:items-center justify-center z-50 p-0 md:p-4">
      <div role="dialog" aria-modal="true" ref={ventanaRef} aria-labelledby="importacion-form-titulo" className="bg-white w-full md:max-w-2xl md:rounded-lg rounded-t-2xl max-h-[90vh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-line flex items-center justify-between sticky top-0 bg-white z-30">
          <h3 id="importacion-form-titulo" className="font-semibold text-ink">Nueva importación</h3>
          <button type="button" onClick={intentarCerrar} aria-label="Cerrar" className="text-ink-muted hover:text-ink text-2xl leading-none w-10 h-10 -my-2 -mr-2 flex items-center justify-center shrink-0">×</button>
        </div>

        <form onSubmit={guardar} onKeyDown={alPulsarTecla} noValidate className="p-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="imp-codigo" className="block text-sm font-medium text-ink mb-1.5">Código de importación</label>
              <input
                id="imp-codigo"
                value={form.codigo}
                onChange={(e) => actualizar('codigo', e.target.value)}
                placeholder="ej. IMP-2026-014"
                className="w-full campo px-3 py-2 text-sm font-mono"
              />
              {codigoRepetido && (
                <p className="text-xs text-danger mt-1">Ese código ya existe. Para sumarle un producto, usa Movimientos → Entrada.</p>
              )}
            </div>
            <div>
              <label htmlFor="imp-proveedor" className="block text-sm font-medium text-ink mb-1.5">Proveedor (opcional)</label>
              <input
                id="imp-proveedor"
                value={form.proveedor}
                onChange={(e) => actualizar('proveedor', e.target.value)}
                className="w-full campo px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="imp-fecha" className="block text-sm font-medium text-ink mb-1.5">Fecha estimada de llegada</label>
              <input
                id="imp-fecha"
                type="date"
                min={hoy}
                value={form.fecha}
                onChange={(e) => actualizar('fecha', e.target.value)}
                className="w-full campo px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="imp-almacen" className="block text-sm font-medium text-ink mb-1.5">Llega al almacén</label>
              <select
                id="imp-almacen"
                value={form.almacen_id}
                onChange={(e) => actualizar('almacen_id', e.target.value)}
                className="w-full campo px-3 py-2 text-sm"
              >
                <option value="">Elige un almacén...</option>
                {almacenes.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
              </select>
            </div>
          </div>

          <div className="border-t border-line pt-4">
            <label htmlFor="imp-producto" className="block text-sm font-medium text-ink mb-1.5">Agregar productos</label>
            {/* key: al agregar o quitar un producto, la casilla de búsqueda vuelve a quedar vacía */}
            <SelectorProducto
              key={lineas.length}
              id="imp-producto"
              productos={productos.filter((p) => !idsAgregados.has(p.id))}
              value=""
              onChange={agregar}
              placeholder={cargando ? 'Cargando productos...' : 'Buscar por nombre o SKU...'}
            />

            {lineas.length === 0 ? (
              <p className="text-xs text-ink-muted mt-2">Aún no hay productos. Si alguno no aparece, créalo primero en Productos.</p>
            ) : (
              <>
                <ul className="mt-3 border border-line rounded-md divide-y divide-line">
                  {lineas.map(({ producto, cantidad }) => (
                    <li key={producto.id} className="flex items-center gap-2 pl-3 pr-1 py-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-ink break-words leading-snug">{producto.nombre}</p>
                        <p className="text-xs text-ink-muted">
                          {producto.sku && <span className="font-mono">{producto.sku} · </span>}{producto.unidad}
                        </p>
                      </div>
                      <input
                        type="number" min="1" step="1" inputMode="numeric"
                        autoFocus
                        data-cantidad="1"
                        aria-label={`Cantidad de ${producto.nombre}`}
                        placeholder="Cant."
                        value={cantidad}
                        onChange={(e) => cambiarCantidad(producto.id, e.target.value)}
                        className="w-20 campo px-2 py-2 text-sm font-mono text-center shrink-0"
                      />
                      <button type="button" onClick={() => quitar(producto.id)} aria-label={`Quitar ${producto.nombre}`} className="text-danger text-xl leading-none w-10 h-10 shrink-0">×</button>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-ink-muted mt-2">
                  {lineas.length} producto{lineas.length === 1 ? '' : 's'} · {totalUnidades} unidades en total
                </p>
              </>
            )}
          </div>

          {error && <p role="alert" className="text-sm text-danger">{error}</p>}

          <div className="flex gap-2 pt-2">
            <button type="button" onClick={intentarCerrar} disabled={guardando} className="flex-1 border border-line rounded-md py-2.5 text-sm font-medium text-ink hover:bg-stone-100 transition">
              Cancelar
            </button>
            <button type="submit" disabled={guardando || cargando} className="flex-1 boton-principal py-2.5">
              {guardando ? 'Guardando...' : 'Guardar importación'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
