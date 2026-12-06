import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useVentana } from '../lib/useVentana'
import Novedades from './Novedades'

// principal: va directo en la barra inferior del celular; el resto queda dentro de "Más".
// corto: nombre que entra en la barra del celular.
const linksBase = [
  { to: '/', label: 'Resumen', icon: IconHome, principal: true },
  { to: '/productos', label: 'Productos', icon: IconBox, principal: true },
  { to: '/movimientos', label: 'Movimientos', corto: 'Movim.', icon: IconArrows, principal: true },
  { to: '/importaciones', label: 'Importaciones', corto: 'Import.', icon: IconShip, principal: true },
  { to: '/reposicion', label: 'Reposición', icon: IconCarrito },
  { to: '/conteo', label: 'Conteo físico', icon: IconConteo },
  { to: '/almacenes', label: 'Almacenes', icon: IconWarehouse },
  { to: '/categorias', label: 'Categorías', icon: IconTag },
  { to: '/calidad', label: 'Calidad de datos', icon: IconLista },
]

export default function Layout() {
  const { user, signOut, esAdmin } = useAuth()
  const { pathname } = useLocation()
  const [masAbierto, setMasAbierto] = useState(false)
  const links = esAdmin
    ? [...linksBase, { to: '/auditoria', label: 'Auditoría', icon: IconShield }]
    : linksBase
  const principales = links.filter((l) => l.principal)
  const secundarios = links.filter((l) => !l.principal)
  const enSecundario = secundarios.some((l) => pathname.startsWith(l.to))

  // Al cambiar de página se cierra el menú "Más"
  useEffect(() => { setMasAbierto(false) }, [pathname])

  return (
    <div className="min-h-screen bg-stone md:flex">
      {/* Sidebar - solo desktop */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:border-r md:border-line md:bg-white md:h-screen md:sticky md:top-0">
        <div className="px-5 py-6">
          <div className="inline-flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm bg-signal" />
            <span className="font-mono text-[11px] tracking-widest uppercase text-ink-muted">Control de stock</span>
          </div>
          <h1 className="text-xl font-semibold text-ink mt-1">Inventario</h1>
        </div>
        <nav className="flex-1 px-3 space-y-1">
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition ${
                  isActive ? 'bg-ink text-white' : 'text-ink-muted hover:bg-stone-100 hover:text-ink'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="px-5 py-4 border-t border-line">
          <p className="text-xs text-ink-muted truncate mb-2">{user?.email}</p>
          <button
            onClick={signOut}
            className="text-sm font-medium text-danger hover:underline"
          >
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Contenido */}
      <div className="flex-1 flex flex-col">
        <header className="md:hidden flex items-center justify-between px-4 py-4 bg-white border-b border-line sticky top-0 z-10">
          <div className="inline-flex items-center gap-2">
            <span className="w-2 h-2 rounded-sm bg-signal" />
            <span className="font-semibold text-ink">Inventario</span>
          </div>
          <button onClick={signOut} className="text-xs font-medium text-danger">
            Salir
          </button>
        </header>

        <main className="flex-1 px-4 py-5 md:px-8 md:py-8 pb-24 md:pb-8">
          <Outlet />
        </main>
        <Novedades />
      </div>

      {/* Barra inferior - solo celular */}
      <nav aria-label="Menú principal" className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-line flex z-10 pb-[env(safe-area-inset-bottom)]">
        {principales.map(({ to, label, corto, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex-1 min-w-0 flex flex-col items-center gap-1 pt-2.5 pb-2 text-xs font-medium ${
                isActive ? 'text-signal-ink' : 'text-ink-muted'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span className={`h-0.5 w-6 -mt-2.5 mb-1 rounded-full ${isActive ? 'bg-signal' : 'bg-transparent'}`} />
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-full px-0.5">{corto ?? label}</span>
              </>
            )}
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => setMasAbierto(true)}
          aria-haspopup="dialog"
          aria-expanded={masAbierto}
          className={`flex-1 min-w-0 flex flex-col items-center gap-1 pt-2.5 pb-2 text-xs font-medium ${
            enSecundario ? 'text-signal-ink' : 'text-ink-muted'
          }`}
        >
          <span className={`h-0.5 w-6 -mt-2.5 mb-1 rounded-full ${enSecundario ? 'bg-signal' : 'bg-transparent'}`} />
          <IconMas className="w-5 h-5" />
          Más
        </button>
      </nav>

      {masAbierto && (
        <MenuMas
          links={secundarios}
          email={user?.email}
          onSalir={signOut}
          onClose={() => setMasAbierto(false)}
        />
      )}
    </div>
  )
}

// Hoja que sube desde abajo con las secciones que no entran en la barra del celular
function MenuMas({ links, email, onSalir, onClose }) {
  const ventanaRef = useVentana(onClose)
  return (
    <div className="md:hidden fixed inset-0 bg-black/40 flex items-end z-50" onClick={onClose}>
      <div
        ref={ventanaRef}
        role="dialog"
        aria-modal="true"
        aria-label="Más secciones"
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full rounded-t-2xl pb-[env(safe-area-inset-bottom)] outline-none"
      >
        <div className="flex justify-center pt-2.5 pb-1">
          <span className="h-1 w-10 rounded-full bg-line" />
        </div>
        <div className="flex items-center justify-between px-5 pb-2">
          <p className="text-xs font-mono uppercase tracking-widest text-ink-muted">Más secciones</p>
          <button onClick={onClose} aria-label="Cerrar" className="text-ink-muted hover:text-ink text-2xl leading-none w-10 h-10 -mr-2">×</button>
        </div>
        <nav className="px-3 pb-2">
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-3.5 rounded-md text-base font-medium ${
                  isActive ? 'bg-ink text-white' : 'text-ink hover:bg-stone-100'
                }`
              }
            >
              <Icon className="w-5 h-5 shrink-0" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="px-5 py-4 border-t border-line flex items-center justify-between gap-3">
          <p className="text-xs text-ink-muted truncate">{email}</p>
          <button onClick={onSalir} className="text-sm font-medium text-danger shrink-0 py-1">Cerrar sesión</button>
        </div>
      </div>
    </div>
  )
}

function IconMas(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  )
}

function IconHome(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M3 11.5 12 4l9 7.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 10v9a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1v-9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
function IconBox(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M21 8 12 3 3 8l9 5 9-5Z" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 8v8l9 5 9-5V8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 13v8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
function IconArrows(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M7 7h11l-3-3M17 17H6l3 3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
function IconShip(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M3 14h18l-2 6H5l-2-6Z" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 14V6h8l3 4M9 6V3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
function IconWarehouse(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M3 21V10l9-6 9 6v11" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 21h18M7 21v-6h4v6M15 12h3M15 15h3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
function IconShield(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M12 3 4 6v6c0 4.4 3.4 8.4 8 9 4.6-.6 8-4.6 8-9V6l-8-3Z" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m9 12 2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
function IconTag(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M20.6 12.6 12.7 20.5a2 2 0 0 1-2.8 0l-6.4-6.4a2 2 0 0 1 0-2.8L11.4 3.4A2 2 0 0 1 12.8 3H19a2 2 0 0 1 2 2v6.2a2 2 0 0 1-.4 1.4Z" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="15" cy="8" r="1.5" />
    </svg>
  )
}
function IconCarrito(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M3 4h2l2.5 11h10L20 7H6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="9" cy="19" r="1.5" />
      <circle cx="16" cy="19" r="1.5" />
    </svg>
  )
}
function IconConteo(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M9 4H6a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3M9 3h6v4H9zM9 14l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
function IconLista(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="m4 6 1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M11 6h9M11 12h9M11 18h9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
