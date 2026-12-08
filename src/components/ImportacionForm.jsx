import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { useVentana } from '../lib/useVentana'
import { yaRegistrado } from '../lib/ids'
import ListaProductos from './ListaProductos'

const normalizar = (texto) => texto.trim().toLowerCase()

// Registra una importación completa: los datos generales una sola vez y todos sus productos en una lista.
// Con `importacion`, agrega productos a una que ya existe.
// Los productos quedan "en tránsito": el stock sube recién al confirmar la llegada.
export default function ImportacionForm({ importacion = null, onClose, onSaved }) {
  const { user } = useAuth()
  const ventanaRef = useVentana(intentarCerrar)
  const [productos, setProductos] = useState([])
  const [almacenes, setAlmacenes] = useState([])
  const [existentes, setExistentes] = useState([])
  const [cargando, setCargando] = useState(true)
  const [form, setForm] = useState({ codigo: '', referencia: '', proveedor: '', fecha: '', almacen_id: '' })
  const [lineas, setLineas] = useState([])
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

  function intentarCerrar() {
    if (guardando) return
    const hayDatos = lineas.length > 0 || form.codigo.trim() || form.referencia.trim() || form.proveedor.trim()
    if (hayDatos && !confirm('¿Salir sin guardar? Se perderá lo que escribiste.')) return
    onClose()
  }

  const codigoRepetido = !importacion && existentes.some((i) => normalizar(i.codigo) === normalizar(form.codigo))

  function validar() {
    if (!importacion) {
      if (!form.codigo.trim()) return 'Indica el código de importación.'
      if (codigoRepetido) return 'Ya existe una importación con ese código.'
      if (!form.fecha) return 'Indica la fecha estimada de llegada.'
      if (form.fecha < hoy) return 'La fecha estimada de llegada ya pasó.'
    }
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
    onSaved(`Importación ${importacion?.codigo ?? form.codigo.trim()} registrada con ${lineas.length} producto${lineas.length === 1 ? '' : 's'}. El stock subirá cuando confirmes la llegada.`)
  }

  // Crea la importación, o la actualiza si ya se creó en un intento anterior
  async function guardarCabecera() {
    const cabecera = {
      codigo: form.codigo.trim(),
      codigo_referencia: form.referencia.trim() || null,
      proveedor: form.proveedor.trim() || null,
      fecha_llegada_estimada: form.fecha,
    }
    const { data, error } = importacionCreada.current
      ? await supabase.from('importaciones').update(cabecera).eq('id', importacionCreada.current)
      : await supabase.from('importaciones').insert({ ...cabecera, usuario_id: user.id }).select('id').single()
    if (error) return error.message.includes('duplicate') ? 'Ya existe una importación con ese código.' : error.message
    if (data) importacionCreada.current = data.id
    return null
  }

  // Devuelve el mensaje de error, o null si todo se guardó
  async function registrar() {
    if (!importacion) {
      const fallo = await guardarCabecera()
      if (fallo) return fallo
    }
    // Todos los productos van en un solo envío: o se guardan todos o ninguno
    const { error } = await supabase.from('movimientos').insert(
      [...lineas].reverse().map((l) => ({
        id: l.id,
        producto_id: l.producto.id,
        tipo: 'entrada',
        estado: 'en_transito',
        cantidad: Number(l.cantidad),
        almacen_id: form.almacen_id,
        importacion_id: importacion?.id ?? importacionCreada.current,
        fecha_llegada_estimada: importacion ? importacion.fecha_llegada_estimada : form.fecha,
        usuario_id: user.id,
      }))
    )
    if (yaRegistrado(error)) {
      return 'Los productos ya se habían guardado en el intento anterior. Cierra esta ventana y revisa la importación.'
    }
    if (error) return `No se pudo confirmar que los productos se guardaran. Pulsa Guardar otra vez. (${error.message})`
    return null
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-end md:items-center justify-center z-50 p-0 md:p-4">
      <div role="dialog" aria-modal="true" ref={ventanaRef} aria-labelledby="importacion-form-titulo" className="bg-white w-full md:max-w-2xl md:rounded-lg rounded-t-2xl max-h-[90vh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-line flex items-center justify-between sticky top-0 bg-white z-30">
          <h3 id="importacion-form-titulo" className="font-semibold text-ink">
            {importacion ? <>Agregar productos a <span className="font-mono">{importacion.codigo}</span></> : 'Nueva importación'}
          </h3>
          <button type="button" onClick={intentarCerrar} aria-label="Cerrar" className="text-ink-muted hover:text-ink text-2xl leading-none w-10 h-10 -my-2 -mr-2 flex items-center justify-center shrink-0">×</button>
        </div>

        <form
          onSubmit={guardar}
          onKeyDown={(e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault() }}
          noValidate
          className="p-5 space-y-4"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            {!importacion && (
              <>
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
                    <p className="text-xs text-danger mt-1">Ese código ya existe. Para sumarle productos, ábrela en la lista y usa "Agregar productos".</p>
                  )}
                </div>
                <div>
                  <label htmlFor="imp-referencia" className="block text-sm font-medium text-ink mb-1.5">Código de referencia (opcional)</label>
                  <input
                    id="imp-referencia"
                    value={form.referencia}
                    onChange={(e) => actualizar('referencia', e.target.value)}
                    placeholder="ej. MK 26449"
                    className="w-full campo px-3 py-2 text-sm font-mono"
                  />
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
              </>
            )}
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
            <ListaProductos id="imp-producto" productos={productos} lineas={lineas} onCambiar={setLineas} cargando={cargando} />
          </div>

          {error && <p role="alert" className="text-sm text-danger">{error}</p>}

          <div className="flex gap-2 pt-2">
            <button type="button" onClick={intentarCerrar} disabled={guardando} className="flex-1 border border-line rounded-md py-2.5 text-sm font-medium text-ink hover:bg-stone-100 transition">
              Cancelar
            </button>
            <button type="submit" disabled={guardando || cargando} className="flex-1 boton-principal py-2.5">
              {guardando ? 'Guardando...' : importacion ? 'Agregar' : 'Guardar importación'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
