import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { traerTodo } from '../lib/reportes'
import { useAuth } from '../context/AuthContext'
import { useVentana } from '../lib/useVentana'
import Cargando from '../components/Cargando'
import Paginador from '../components/Paginador'

const POR_PAGINA = 20
const MOTIVO = 'Ajuste por conteo físico'

const esValido = (contado) => contado !== '' && Number.isInteger(Number(contado)) && Number(contado) >= 0

async function leerStock(almacenId) {
  const filas = await traerTodo(() => supabase.from('stock_almacen').select('producto_id, cantidad').eq('almacen_id', almacenId).order('producto_id'))
  return Object.fromEntries(filas.map((f) => [f.producto_id, f.cantidad]))
}

// El conteo se guarda en el dispositivo mientras se hace: se puede cerrar la página y continuar después
function leerBorrador(clave) {
  try { return JSON.parse(localStorage.getItem(clave)) ?? {} } catch { return {} }
}
function guardarBorrador(clave, conteos) {
  try {
    if (Object.keys(conteos).length > 0) localStorage.setItem(clave, JSON.stringify(conteos))
    else localStorage.removeItem(clave)
  } catch { /* sin almacenamiento: el conteo solo vive en pantalla */ }
}

export default function Conteo() {
  const { user } = useAuth()
  const [almacenes, setAlmacenes] = useState([])
  const [productos, setProductos] = useState([])
  const [almacenId, setAlmacenId] = useState('')
  const [stock, setStock] = useState(null)
  // producto_id -> { contado, sistema }: sistema es el stock que había en pantalla al contarlo
  const [conteos, setConteos] = useState({})
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState('todos') // todos | pendientes | diferencias
  const [pagina, setPagina] = useState(1)
  const [revisando, setRevisando] = useState(false)
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')

  const clave = `conteo:${user.id}:${almacenId}`

  useEffect(() => {
    Promise.all([
      traerTodo(() => supabase.from('almacenes').select('id, nombre').eq('activo', true).order('nombre').order('id')),
      traerTodo(() => supabase.from('productos').select('id, nombre, sku, unidad').eq('activo', true).eq('tipo', 'simple').order('nombre').order('id')),
    ])
      .then(([alms, prods]) => { setAlmacenes(alms); setProductos(prods) })
      .catch((e) => setError(`No se pudieron cargar los datos: ${e.message}`))
  }, [])

  useEffect(() => {
    setStock(null)
    if (!almacenId) return
    let vigente = true
    setConteos(leerBorrador(`conteo:${user.id}:${almacenId}`))
    leerStock(almacenId)
      .then((s) => { if (vigente) setStock(s) })
      .catch((e) => { if (vigente) setError(`No se pudo cargar el stock: ${e.message}`) })
    return () => { vigente = false }
  }, [almacenId, user.id])

  function cambiarConteos(nuevos) {
    setConteos(nuevos)
    guardarBorrador(clave, nuevos)
  }

  function contar(productoId, contado) {
    setOk('')
    const nuevos = { ...conteos }
    if (contado === '') delete nuevos[productoId]
    else nuevos[productoId] = { contado, sistema: stock[productoId] ?? 0 }
    cambiarConteos(nuevos)
  }

  function diferencia(id) {
    const c = conteos[id]
    return c && esValido(c.contado) ? Number(c.contado) - c.sistema : null
  }
  const contados = productos.filter((p) => conteos[p.id])
  const conDiferencia = contados.filter((p) => diferencia(p.id))

  const texto = busqueda.trim().toLowerCase()
  const visibles = productos.filter((p) =>
    (p.nombre.toLowerCase().includes(texto) || (p.sku ?? '').toLowerCase().includes(texto))
    && (filtro === 'todos' || (filtro === 'pendientes' ? !conteos[p.id] : Boolean(diferencia(p.id))))
  )
  const totalPaginas = Math.max(1, Math.ceil(visibles.length / POR_PAGINA))
  // Con el filtro "Por contar" la lista se acorta al avanzar: la página no puede quedar fuera de rango
  const paginaActual = Math.min(pagina, totalPaginas)

  // Si alguien movió stock después de contar, ese conteo ya no sirve: se borra y se pide contar otra vez.
  // Devuelve true si todo sigue igual.
  async function comprobarStock() {
    let actual
    try {
      actual = await leerStock(almacenId)
    } catch (e) {
      setError(`No se pudo comprobar el stock: ${e.message}`)
      return false
    }
    setStock(actual)
    const cambiados = contados.filter((p) => conteos[p.id].sistema !== (actual[p.id] ?? 0))
    if (cambiados.length === 0) return true
    const nuevos = { ...conteos }
    cambiados.forEach((p) => { delete nuevos[p.id] })
    cambiarConteos(nuevos)
    setError(`El stock cambió después de contar: ${cambiados.map((p) => p.nombre).join(', ')}. Vuelve a contar ${cambiados.length === 1 ? 'ese producto' : 'esos productos'}.`)
    return false
  }

  async function revisar() {
    setError('')
    setOk('')
    const malo = contados.find((p) => !esValido(conteos[p.id].contado))
    if (malo) { setError(`La cantidad de "${malo.nombre}" debe ser un número entero, desde 0.`); return }
    setProcesando(true)
    if (await comprobarStock()) setRevisando(true)
    setProcesando(false)
  }

  // Sobrantes entran y faltantes salen, en un solo envío: o se ajustan todos o ninguno
  async function registrarAjustes() {
    if (conDiferencia.length === 0) return null
    const { error: fallo } = await supabase.from('movimientos').insert(
      conDiferencia.map((p) => {
        const d = diferencia(p.id)
        return {
          producto_id: p.id,
          ...(d > 0 ? { tipo: 'entrada', estado: 'confirmado' } : { tipo: 'salida' }),
          cantidad: Math.abs(d),
          almacen_id: almacenId,
          motivo: MOTIVO,
          nota: `Sistema: ${conteos[p.id].sistema}. Contado: ${Number(conteos[p.id].contado)}.`,
          usuario_id: user.id,
        }
      }),
      { defaultToNull: false } // las salidas usan el estado por defecto de la tabla, como en Movimientos
    )
    return fallo
  }

  async function aplicar() {
    setError('')
    setProcesando(true)
    if (await comprobarStock()) {
      const fallo = await registrarAjustes()
      if (fallo) {
        setError(`No se pudo confirmar el ajuste. Pulsa "Revisar conteo" otra vez. (${fallo.message})`)
      } else {
        setOk(`Conteo terminado: ${contados.length} producto${contados.length === 1 ? '' : 's'} revisado${contados.length === 1 ? '' : 's'}, ${conDiferencia.length === 0 ? 'sin diferencias' : `${conDiferencia.length} con ajuste`}.`)
        cambiarConteos({})
        try {
          setStock(await leerStock(almacenId))
        } catch (e) {
          setStock(null)
          setError(`El conteo se guardó, pero no se pudo actualizar la lista. Recarga la página. (${e.message})`)
        }
      }
    }
    setRevisando(false)
    setProcesando(false)
  }

  return (
    <div className="max-w-3xl">
      <h2 className="text-2xl font-semibold text-ink mb-1">Conteo físico</h2>
      <p className="text-sm text-ink-muted mb-6">Escribe lo que contaste en el almacén. El sistema muestra las diferencias y las corrige.</p>

      <label htmlFor="conteo-almacen" className="block text-sm font-medium text-ink mb-1.5">Almacén que vas a contar</label>
      <select
        id="conteo-almacen"
        value={almacenId}
        onChange={(e) => { setAlmacenId(e.target.value); setConteos({}); setPagina(1); setError(''); setOk('') }}
        disabled={procesando}
        className="w-full sm:w-72 campo px-3 py-2 text-sm mb-5"
      >
        <option value="">Elige un almacén...</option>
        {almacenes.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
      </select>

      {error && <p role="alert" className="text-sm text-danger mb-4">{error}</p>}
      {ok && <p role="status" className="text-sm text-success mb-4">{ok}</p>}

      {almacenId && !stock && !error && <Cargando />}

      {almacenId && stock && (
        <>
          <div className="bg-white border border-line rounded-lg p-4 mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-ink">
              <strong>{contados.length}</strong> de {productos.length} contados · <strong className={conDiferencia.length ? 'text-danger' : ''}>{conDiferencia.length}</strong> con diferencia
            </p>
            <div className="flex items-center gap-4">
              {contados.length > 0 && (
                <button
                  type="button"
                  onClick={() => { if (confirm('¿Borrar todo lo contado en este almacén? El stock no cambia.')) cambiarConteos({}) }}
                  disabled={procesando}
                  className="text-xs font-medium text-danger hover:underline"
                >
                  Empezar de nuevo
                </button>
              )}
              <button type="button" onClick={revisar} disabled={contados.length === 0 || procesando} className="flex-1 sm:flex-none boton-principal px-4 py-2.5">
                {procesando ? 'Revisando...' : 'Revisar conteo'}
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <input
              value={busqueda}
              onChange={(e) => { setBusqueda(e.target.value); setPagina(1) }}
              placeholder="Buscar por nombre o SKU..."
              aria-label="Buscar producto"
              className="flex-1 min-w-0 campo px-3 py-2 text-sm"
            />
            <div className="flex rounded-md bg-stone-100 p-1 w-fit">
              {[['todos', 'Todos'], ['pendientes', 'Por contar'], ['diferencias', 'Diferencias']].map(([valor, etiqueta]) => (
                <button
                  key={valor}
                  type="button"
                  onClick={() => { setFiltro(valor); setPagina(1) }}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition ${filtro === valor ? 'bg-white shadow-sm text-ink' : 'text-ink-muted'}`}
                >
                  {etiqueta}
                </button>
              ))}
            </div>
          </div>

          {visibles.length === 0 ? (
            <p className="text-sm text-ink-muted">No hay productos con esos filtros.</p>
          ) : (
            <ul className="bg-white border border-line rounded-lg divide-y divide-line">
              {visibles.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA).map((p) => (
                <FilaConteo
                  key={p.id}
                  producto={p}
                  sistema={conteos[p.id]?.sistema ?? stock[p.id] ?? 0}
                  contado={conteos[p.id]?.contado ?? ''}
                  diferencia={diferencia(p.id)}
                  esperarSalida={filtro !== 'todos'}
                  onContar={(valor) => contar(p.id, valor)}
                />
              ))}
            </ul>
          )}
          <Paginador pagina={paginaActual} totalPaginas={totalPaginas} onCambiar={setPagina} />
          <p className="text-xs text-ink-muted mt-4">
            Lo que dejes vacío no se toca. Si un producto ya no está en el almacén, escribe 0.
            El avance se guarda en este dispositivo hasta que termines.
          </p>
        </>
      )}

      {revisando && (
        <Revision
          contados={contados.length}
          filas={conDiferencia.map((p) => ({ ...p, ...conteos[p.id], diferencia: diferencia(p.id) }))}
          procesando={procesando}
          onAplicar={aplicar}
          onClose={() => { if (!procesando) setRevisando(false) }}
        />
      )}
    </div>
  )
}

// esperarSalida: con un filtro activo, el número se registra al salir de la casilla.
// Si se registrara con cada tecla, el producto desaparecería de la lista a medio escribir.
function FilaConteo({ producto, sistema, contado, diferencia, esperarSalida, onContar }) {
  const [escrito, setEscrito] = useState(contado)
  useEffect(() => { setEscrito(contado) }, [contado])

  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <div className="flex-1 min-w-0">
        <p className="text-sm text-ink break-words leading-snug">{producto.nombre}</p>
        <p className="text-xs text-ink-muted">
          {producto.sku && <span className="font-mono">{producto.sku} · </span>}
          sistema: {sistema} {producto.unidad}
          {diferencia !== null && (
            diferencia === 0
              ? <span className="text-success"> · coincide</span>
              : <span className="text-danger"> · {diferencia > 0 ? `sobran ${diferencia}` : `faltan ${-diferencia}`}</span>
          )}
        </p>
      </div>
      <input
        type="number" min="0" step="1" inputMode="numeric"
        aria-label={`Contado de ${producto.nombre}`}
        placeholder="Contado"
        value={escrito}
        onChange={(e) => { setEscrito(e.target.value); if (!esperarSalida) onContar(e.target.value) }}
        onBlur={() => { if (esperarSalida && escrito !== contado) onContar(escrito) }}
        className="w-24 campo px-2 py-2 text-sm font-mono text-center shrink-0"
      />
    </li>
  )
}

function Revision({ contados, filas, procesando, onAplicar, onClose }) {
  const ventanaRef = useVentana(onClose)
  return (
    <div className="fixed inset-0 bg-black/40 flex items-end md:items-center justify-center z-50 p-0 md:p-4">
      <div role="dialog" aria-modal="true" ref={ventanaRef} aria-labelledby="revision-titulo" className="bg-white w-full md:max-w-lg md:rounded-lg rounded-t-2xl max-h-[90vh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-line flex items-center justify-between sticky top-0 bg-white">
          <h3 id="revision-titulo" className="font-semibold text-ink">Revisar conteo</h3>
          <button onClick={onClose} aria-label="Cerrar" className="text-ink-muted hover:text-ink text-2xl leading-none w-10 h-10 -my-2 -mr-2 flex items-center justify-center shrink-0">×</button>
        </div>
        <div className="p-5 space-y-4">
          {filas.length === 0 ? (
            <p className="text-sm text-ink">Todo lo contado ({contados}) coincide con el sistema. No hay nada que ajustar.</p>
          ) : (
            <>
              <p className="text-sm text-ink">
                Contados: {contados}. No coinciden: <strong>{filas.length}</strong>. Al confirmar, el stock quedará igual a lo que contaste.
              </p>
              <ul className="border border-line rounded-md divide-y divide-line">
                {filas.map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="text-sm text-ink break-words min-w-0">{f.nombre}</span>
                    <span className="text-right shrink-0 font-mono">
                      <span className="block text-sm text-ink">{f.sistema} → {Number(f.contado)}</span>
                      <span className={`block text-[11px] ${f.diferencia > 0 ? 'text-success' : 'text-danger'}`}>{f.diferencia > 0 ? `+${f.diferencia}` : f.diferencia}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-ink-muted">Cada ajuste queda en Movimientos con tu nombre y el motivo "{MOTIVO}".</p>
            </>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} disabled={procesando} className="flex-1 border border-line rounded-md py-2.5 text-sm font-medium text-ink hover:bg-stone-100 transition">
              Seguir contando
            </button>
            <button type="button" onClick={onAplicar} disabled={procesando} className="flex-1 boton-principal py-2.5">
              {procesando ? 'Guardando...' : filas.length === 0 ? 'Terminar' : 'Ajustar stock'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
