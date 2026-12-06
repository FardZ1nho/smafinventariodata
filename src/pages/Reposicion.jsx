import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { modeloReposicion, opcionesDescarga, traerTodo } from '../lib/reportes'
import { useAuth } from '../context/AuthContext'
import BotonDescarga from '../components/BotonDescarga'
import Cargando from '../components/Cargando'
import Paginador from '../components/Paginador'

const POR_PAGINA = 20

// Qué productos conviene pedir: los que están en su mínimo o por debajo, contando lo que ya viene en camino
export default function Reposicion() {
  const { perfil } = useAuth()
  const [productos, setProductos] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [incluirSinMinimo, setIncluirSinMinimo] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [pagina, setPagina] = useState(1)

  useEffect(() => {
    async function cargar() {
      const [prods, totales, transito] = await Promise.all([
        traerTodo(() => supabase.from('productos').select('id, nombre, sku, unidad, stock_minimo').eq('activo', true).eq('tipo', 'simple').order('nombre').order('id')),
        traerTodo(() => supabase.from('stock_total_producto').select('producto_id, stock_total').order('producto_id')),
        traerTodo(() => supabase.from('movimientos').select('producto_id, cantidad').eq('estado', 'en_transito').is('anulado_at', null).order('id')),
      ])
      const stock = Object.fromEntries(totales.map((t) => [t.producto_id, t.stock_total]))
      const camino = {}
      transito.forEach((m) => { camino[m.producto_id] = (camino[m.producto_id] ?? 0) + m.cantidad })
      setProductos(prods.map((p) => {
        const minimo = Number(p.stock_minimo ?? 0)
        const hay = stock[p.id] ?? 0
        const enCamino = camino[p.id] ?? 0
        // La alerta de stock bajo se apaga al superar el mínimo: por eso se suma 1
        return { ...p, minimo, hay, enCamino, pedir: minimo + 1 - hay - enCamino }
      }).filter((p) => p.pedir > 0))
    }
    cargar().catch((e) => setError(`No se pudo cargar la lista: ${e.message}`)).finally(() => setCargando(false))
  }, [])

  const conMinimo = productos.filter((p) => p.minimo > 0)
  const sinMinimo = productos.length - conMinimo.length
  const texto = busqueda.trim().toLowerCase()
  const visibles = (incluirSinMinimo ? productos : conMinimo)
    .filter((p) => p.nombre.toLowerCase().includes(texto) || (p.sku ?? '').toLowerCase().includes(texto))
  const totalPaginas = Math.max(1, Math.ceil(visibles.length / POR_PAGINA))

  return (
    <div className="max-w-3xl">
      <div className="flex items-start justify-between gap-3 mb-6">
        <div>
          <h2 className="text-2xl font-semibold text-ink mb-1">Reposición</h2>
          <p className="text-sm text-ink-muted">Productos por pedir, descontando lo que ya viene en camino.</p>
        </div>
        {!cargando && !error && (
          <BotonDescarga
            opciones={opcionesDescarga([{ etiqueta: 'Lista de reposición', modelo: async () => modeloReposicion({ productos: visibles }) }], perfil?.nombre)}
          />
        )}
      </div>

      {error && <p role="alert" className="text-sm text-danger mb-4">{error}</p>}

      {cargando ? <Cargando /> : !error && (
        <>
          <input
            value={busqueda}
            onChange={(e) => { setBusqueda(e.target.value); setPagina(1) }}
            placeholder="Buscar por nombre o SKU..."
            aria-label="Buscar producto"
            className="w-full campo px-3 py-2 text-sm mb-3"
          />
          {sinMinimo > 0 && (
            <label className="flex items-center gap-2 text-sm text-ink mb-4 cursor-pointer">
              <input type="checkbox" checked={incluirSinMinimo} onChange={(e) => { setIncluirSinMinimo(e.target.checked); setPagina(1) }} />
              Incluir {sinMinimo} agotado{sinMinimo === 1 ? '' : 's'} sin stock mínimo definido
            </label>
          )}

          {visibles.length === 0 ? (
            <p className="text-sm text-ink-muted">No hay productos por pedir con estos filtros.</p>
          ) : (
            <div className="bg-white border border-line rounded-lg divide-y divide-line">
              {visibles.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map((p) => (
                <Link key={p.id} to={`/productos?ver=${p.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-stone-100/60 transition">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink break-words">{p.nombre}</p>
                    <p className="text-xs text-ink-muted">
                      {p.sku && <span className="font-mono">{p.sku} · </span>}
                      <span className={p.hay <= 0 ? 'text-danger' : ''}>hay {p.hay}</span>
                      {p.enCamino > 0 && <span className="text-signal-ink"> · {p.enCamino} en camino</span>}
                      {' '}· mínimo {p.minimo}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[11px] text-ink-muted">pedir al menos</p>
                    <p className="font-mono text-sm font-semibold text-ink">{p.pedir} <span className="font-sans font-normal text-ink-muted">{p.unidad}</span></p>
                  </div>
                </Link>
              ))}
            </div>
          )}
          <Paginador pagina={pagina} totalPaginas={totalPaginas} onCambiar={setPagina} />
          <p className="text-xs text-ink-muted mt-4">
            "Pedir al menos" es lo justo para superar el stock mínimo de cada producto. El mínimo se cambia en Productos → Editar.
          </p>
        </>
      )}
    </div>
  )
}
