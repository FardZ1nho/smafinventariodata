import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { traerTodo } from '../lib/reportes'
import { yaRegistrado } from '../lib/ids'
import ListaProductos from './ListaProductos'

const VACIO = {
  almacen_id: '',
  almacen_origen_id: '',
  almacen_destino_id: '',
  en_transito: false,
  codigo_importacion: '',
  referencia_importacion: '',
  proveedor_importacion: '',
  fecha_llegada_estimada: '',
  motivo: '',
  numero_comprobante: '',
  nota: '',
}

// Registra una entrada, salida o transferencia con uno o varios productos.
// Los datos comunes (almacén, motivo, factura) se escriben una sola vez.
export default function MovimientoForm({ productos, almacenes, importaciones, onRegistrado }) {
  const { user } = useAuth()
  const [form, setForm] = useState({ tipo: 'salida', ...VACIO })
  const [lineas, setLineas] = useState([])
  const [stock, setStock] = useState(null) // producto_id -> cantidad en el almacén del que sale; null si no se sabe
  const [versionStock, setVersionStock] = useState(0)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [guardando, setGuardando] = useState(false)

  const esSalida = form.tipo === 'salida'
  const esTransferencia = form.tipo === 'transferencia'
  const esVenta = esSalida && form.motivo.trim().toLowerCase() === 'venta'
  const enTransito = form.tipo === 'entrada' && form.en_transito
  const almacenDeSalida = esSalida ? form.almacen_id : esTransferencia ? form.almacen_origen_id : ''

  // Se reconoce por su código o, si no hay duda, por el de referencia (ej. MK 26449)
  const codigoEscrito = form.codigo_importacion.trim().toLowerCase()
  const porReferencia = codigoEscrito
    ? importaciones.filter((i) => i.codigo_referencia?.trim().toLowerCase() === codigoEscrito)
    : []
  const importacionCoincidente = importaciones.find((i) => i.codigo.trim().toLowerCase() === codigoEscrito)
    ?? (porReferencia.length === 1 ? porReferencia[0] : undefined)

  // Stock del almacén del que salen los productos (en los kits, cuántos se pueden armar)
  useEffect(() => {
    setStock(null)
    if (!almacenDeSalida) return
    let vigente = true
    Promise.all([
      traerTodo(() => supabase.from('stock_almacen').select('producto_id, cantidad').eq('almacen_id', almacenDeSalida).order('producto_id')),
      traerTodo(() => supabase.from('kits_disponibilidad').select('kit_id, disponible').eq('almacen_id', almacenDeSalida).order('kit_id')),
    ]).then(([simples, kits]) => {
      if (!vigente) return
      setStock(Object.fromEntries([
        ...simples.map((s) => [s.producto_id, s.cantidad]),
        ...kits.map((k) => [k.kit_id, Number(k.disponible)]),
      ]))
    }).catch(() => { /* sin este dato el servidor igual impide sacar más de lo que hay */ })
    return () => { vigente = false }
  }, [almacenDeSalida, versionStock])

  function actualizar(campo, valor) {
    setForm((f) => ({ ...f, [campo]: valor }))
  }

  const disponible = (producto) => (stock ? stock[producto.id] ?? 0 : null)

  function validar() {
    if (esTransferencia) {
      if (!form.almacen_origen_id || !form.almacen_destino_id) return 'Selecciona almacén de origen y de destino.'
      if (form.almacen_origen_id === form.almacen_destino_id) return 'El almacén de origen y destino deben ser distintos.'
    } else if (!form.almacen_id) return 'Selecciona un almacén.'
    if (lineas.length === 0) return 'Agrega al menos un producto.'
    for (const { producto, cantidad } of lineas) {
      if (producto.tipo === 'kit' && !esSalida) {
        return `"${producto.nombre}" es un kit: ${esTransferencia ? 'no se transfiere; transfiere sus piezas' : 'no recibe entradas; ingresa sus piezas'}. Quítalo de la lista.`
      }
      if (!Number.isInteger(Number(cantidad)) || Number(cantidad) < 1) return `Indica una cantidad entera, desde 1, para "${producto.nombre}".`
      const hay = disponible(producto)
      if (hay !== null && Number(cantidad) > hay) {
        return producto.tipo === 'kit'
          ? `Solo se pueden armar ${hay} de "${producto.nombre}" con el stock de ese almacén.`
          : `Solo hay ${hay} ${producto.unidad ?? ''} de "${producto.nombre}" en ese almacén.`
      }
    }
    if (enTransito) {
      if (!form.codigo_importacion.trim()) return 'Indica el código de importación.'
      if (!importacionCoincidente && !form.fecha_llegada_estimada) return 'Es un código de importación nuevo: indica la fecha estimada de llegada.'
    }
    return ''
  }

  // Devuelve { importacion } o { fallo }
  async function obtenerImportacion() {
    if (importacionCoincidente) return { importacion: importacionCoincidente }
    const { data, error } = await supabase
      .from('importaciones')
      .insert({
        codigo: form.codigo_importacion.trim(),
        codigo_referencia: form.referencia_importacion.trim() || null,
        proveedor: form.proveedor_importacion.trim() || null,
        fecha_llegada_estimada: form.fecha_llegada_estimada,
        usuario_id: user.id,
      })
      .select()
      .single()
    if (error) return { fallo: error.message.includes('duplicate') ? 'Ya existe una importación con ese código.' : error.message }
    return { importacion: data }
  }

  // Devuelve el mensaje de error, o null si todo se guardó
  async function registrar() {
    const comun = {
      tipo: form.tipo,
      motivo: form.motivo.trim() || null,
      numero_comprobante: esVenta ? form.numero_comprobante.trim() || null : null,
      nota: form.nota.trim() || null,
      usuario_id: user.id,
    }
    if (esTransferencia) {
      comun.almacen_origen_id = form.almacen_origen_id
      comun.almacen_destino_id = form.almacen_destino_id
    } else {
      comun.almacen_id = form.almacen_id
      if (form.tipo === 'entrada') comun.estado = enTransito ? 'en_transito' : 'confirmado'
    }
    if (enTransito) {
      const { importacion, fallo } = await obtenerImportacion()
      if (fallo) return fallo
      comun.importacion_id = importacion.id
      comun.fecha_llegada_estimada = importacion.fecha_llegada_estimada
    }

    // Todos los productos van en un solo envío: o se registran todos o ninguno
    const { error } = await supabase.from('movimientos').insert(
      [...lineas].reverse().map((l) => ({ ...comun, id: l.id, producto_id: l.producto.id, cantidad: Number(l.cantidad) }))
    )
    if (yaRegistrado(error)) {
      return 'Estos productos ya se habían registrado en el intento anterior. Revisa el historial y vacía la lista antes de seguir.'
    }
    if (error?.message.includes('STOCK_INSUFICIENTE')) {
      return 'No se registró nada: no hay suficiente stock de alguno de los productos (o de las piezas de un kit) en ese almacén.'
    }
    return error ? `No se pudo confirmar el registro. Inténtalo otra vez. (${error.message})` : null
  }

  async function enviar(e) {
    e.preventDefault()
    setOk('')
    const problema = validar()
    setError(problema)
    if (problema) return
    setGuardando(true)
    const fallo = await registrar()
    setGuardando(false)
    setVersionStock((v) => v + 1)
    onRegistrado()
    if (fallo) { setError(fallo); return }
    setOk(lineas.length === 1 ? 'Movimiento registrado.' : `Se registraron ${lineas.length} productos.`)
    setLineas([])
    setForm((f) => ({ ...VACIO, tipo: f.tipo }))
  }

  const opcionesAlmacen = (lista) => lista.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)

  return (
    <form onSubmit={enviar} noValidate className="space-y-4">
      <div className="flex rounded-md bg-stone-100 p-1">
        {['entrada', 'salida', 'transferencia'].map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => { actualizar('tipo', t); setOk(''); setError('') }}
            className={`flex-1 py-2 text-xs font-medium rounded capitalize transition ${
              form.tipo === t
                ? `bg-white shadow-sm ${t === 'entrada' ? 'text-success' : t === 'salida' ? 'text-danger' : 'text-signal-ink'}`
                : 'text-ink-muted'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {esTransferencia ? (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="mov-desde" className="block text-sm font-medium text-ink mb-1.5">Desde</label>
            <select id="mov-desde"
              value={form.almacen_origen_id}
              onChange={(e) => {
                const origen = e.target.value
                // Origen y destino no pueden ser el mismo almacén
                setForm((f) => ({ ...f, almacen_origen_id: origen, almacen_destino_id: f.almacen_destino_id === origen ? '' : f.almacen_destino_id }))
              }}
              className="w-full campo px-3 py-2 text-sm"
            >
              <option value="">Elige...</option>
              {opcionesAlmacen(almacenes)}
            </select>
          </div>
          <div>
            <label htmlFor="mov-hacia" className="block text-sm font-medium text-ink mb-1.5">Hacia</label>
            <select id="mov-hacia"
              value={form.almacen_destino_id}
              onChange={(e) => actualizar('almacen_destino_id', e.target.value)}
              className="w-full campo px-3 py-2 text-sm"
            >
              <option value="">Elige...</option>
              {opcionesAlmacen(almacenes.filter((a) => a.id !== form.almacen_origen_id))}
            </select>
          </div>
        </div>
      ) : (
        <div>
          <label htmlFor="mov-almacen" className="block text-sm font-medium text-ink mb-1.5">Almacén</label>
          <select id="mov-almacen"
            value={form.almacen_id}
            onChange={(e) => actualizar('almacen_id', e.target.value)}
            className="w-full campo px-3 py-2 text-sm"
          >
            <option value="">Elige un almacén...</option>
            {opcionesAlmacen(almacenes)}
          </select>
        </div>
      )}

      <div>
        <ListaProductos
          id="mov-producto"
          productos={esSalida ? productos : productos.filter((p) => p.tipo !== 'kit')}
          lineas={lineas}
          onCambiar={setLineas}
          disponible={disponible}
        />
        {esSalida && lineas.some((l) => l.producto.tipo === 'kit') && (
          <p className="text-xs text-ink-muted mt-1">De los kits se descontará el stock de cada pieza, en el almacén elegido.</p>
        )}
      </div>

      {form.tipo === 'entrada' && (
        <div className="space-y-3">
          <label className="flex items-center gap-2 bg-stone rounded-md px-3 py-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={form.en_transito}
              onChange={(e) => actualizar('en_transito', e.target.checked)}
              className="rounded border-line"
            />
            <span className="text-sm text-ink">Está en tránsito (importación en camino, aún no llega al almacén)</span>
          </label>

          {form.en_transito && (
            <div className="space-y-3 border-l-2 border-signal/30 pl-3">
              <div>
                <label htmlFor="mov-codigo-imp" className="block text-sm font-medium text-ink mb-1.5">Código de importación</label>
                <input id="mov-codigo-imp"
                  list="codigos-importacion"
                  value={form.codigo_importacion}
                  onChange={(e) => actualizar('codigo_importacion', e.target.value)}
                  placeholder="ej. IMP-2026-014"
                  className="w-full campo px-3 py-2 text-sm font-mono"
                />
                <datalist id="codigos-importacion">
                  {importaciones.map((i) => <option key={i.id} value={i.codigo} />)}
                </datalist>
                {importacionCoincidente ? (
                  <p className="text-xs text-success mt-1.5">
                    Importación existente: <span className="font-mono">{importacionCoincidente.codigo}</span>
                    {importacionCoincidente.codigo_referencia && <> · Ref. {importacionCoincidente.codigo_referencia}</>}
                    {importacionCoincidente.proveedor && <> · {importacionCoincidente.proveedor}</>}
                    {importacionCoincidente.fecha_llegada_estimada && (
                      <> · llega {new Date(importacionCoincidente.fecha_llegada_estimada + 'T00:00:00').toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })}</>
                    )}
                  </p>
                ) : form.codigo_importacion.trim() ? (
                  <p className="text-xs text-ink-muted mt-1.5">Código nuevo: se creará una importación con estos datos.</p>
                ) : null}
              </div>

              {!importacionCoincidente && form.codigo_importacion.trim() && (
                <>
                  <div>
                    <label htmlFor="mov-referencia" className="block text-sm font-medium text-ink mb-1.5">Código de referencia (opcional)</label>
                    <input
                      id="mov-referencia"
                      value={form.referencia_importacion}
                      onChange={(e) => actualizar('referencia_importacion', e.target.value)}
                      placeholder="ej. MK 26449"
                      className="w-full campo px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="mov-proveedor" className="block text-sm font-medium text-ink mb-1.5">Proveedor (opcional)</label>
                    <input id="mov-proveedor"
                      value={form.proveedor_importacion}
                      onChange={(e) => actualizar('proveedor_importacion', e.target.value)}
                      className="w-full campo px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="mov-fecha-llegada" className="block text-sm font-medium text-ink mb-1.5">Fecha estimada de llegada</label>
                    <input id="mov-fecha-llegada"
                      type="date"
                      value={form.fecha_llegada_estimada}
                      onChange={(e) => actualizar('fecha_llegada_estimada', e.target.value)}
                      min={new Date().toLocaleDateString('en-CA')}
                      className="w-full campo px-3 py-2 text-sm"
                    />
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label htmlFor="mov-motivo" className="block text-sm font-medium text-ink">Motivo</label>
          {esSalida && (
            <button
              type="button"
              onClick={() => actualizar('motivo', esVenta ? '' : 'Venta')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium border transition ${
                esVenta ? 'bg-signal/10 border-signal/30 text-signal-ink' : 'border-line text-ink-muted hover:bg-stone-100'
              }`}
            >
              Venta
            </button>
          )}
        </div>
        <input id="mov-motivo"
          value={form.motivo}
          onChange={(e) => actualizar('motivo', e.target.value)}
          placeholder={form.tipo === 'entrada' ? 'Compra a proveedor' : esSalida ? 'Venta' : 'Reposición de stock'}
          className="w-full campo px-3 py-2 text-sm"
        />
      </div>

      {esVenta && (
        <div>
          <label htmlFor="mov-comprobante" className="block text-sm font-medium text-ink mb-1.5">N° de factura o comprobante</label>
          <input id="mov-comprobante"
            value={form.numero_comprobante}
            onChange={(e) => actualizar('numero_comprobante', e.target.value)}
            placeholder="ej. F001-00123"
            className="w-full campo px-3 py-2 text-sm font-mono"
          />
        </div>
      )}

      <div>
        <label htmlFor="mov-nota" className="block text-sm font-medium text-ink mb-1.5">Nota (opcional)</label>
        <textarea id="mov-nota"
          value={form.nota}
          onChange={(e) => actualizar('nota', e.target.value)}
          rows={2}
          className="w-full campo px-3 py-2 text-sm resize-none"
        />
      </div>

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {ok && <p role="status" className="text-sm text-success">{ok}</p>}

      <button type="submit" disabled={guardando} className="w-full boton-principal py-2.5">
        {guardando ? 'Registrando...' : lineas.length > 1 ? `Registrar ${lineas.length} productos` : 'Registrar movimiento'}
      </button>
    </form>
  )
}
