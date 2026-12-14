import { useState, type ComponentType } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  IconBox,
  IconBuilding,
  IconCalendar,
  IconChart,
  IconLayers,
  IconMenu,
  IconPanel,
  IconPlate,
  IconRoute,
  IconShield,
  IconSwap,
  IconTag,
  IconTruck,
  IconUser,
} from "./icons";
import { ROLE_LABEL, useAuth } from "../lib/auth";

interface NavItem {
  to: string;
  label: string;
  end?: boolean;
  icon: ComponentType<{ className?: string }>;
}

const links: NavItem[] = [
  { to: "/", label: "Panel", end: true, icon: IconPanel },
  { to: "/insumos", label: "Insumos", icon: IconBox },
  { to: "/categorias", label: "Categorías", icon: IconTag },
  { to: "/platos", label: "Platos", icon: IconPlate },
  { to: "/eventos", label: "Eventos", icon: IconCalendar },
  { to: "/menajeria", label: "Menajería", icon: IconLayers },
  { to: "/despachos", label: "Despachos", icon: IconTruck },
  { to: "/logistica", label: "Logística", icon: IconRoute },
  { to: "/movimientos", label: "Movimientos", icon: IconSwap },
  { to: "/reportes", label: "Reportes", icon: IconChart },
];

const later = [{ label: "Proveedores", icon: IconBuilding }];

export function Shell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  if (!user) return null;

  const adminLinks: NavItem[] = [
    ...(user.role === "admin" ? [{ to: "/usuarios", label: "Usuarios", icon: IconUser }] : []),
    ...(user.role === "admin" || user.role === "almacen" ? [{ to: "/auditoria", label: "Auditoría", icon: IconShield }] : []),
  ];
  const initial = user.name.trim().charAt(0).toUpperCase() || "V";

  return (
    <div className="min-h-screen bg-paper text-copy lg:grid lg:grid-cols-[272px_1fr]">
      {open ? (
        <button className="fixed inset-0 z-30 bg-ink/50 lg:hidden" aria-label="Cerrar menú" onClick={() => setOpen(false)} type="button" />
      ) : null}
      <aside
        className={`${open ? "fixed inset-y-0 left-0 z-40 flex w-[min(100%,18rem)]" : "hidden"} flex-col overflow-y-auto border-r border-white/10 bg-ink text-white lg:sticky lg:top-0 lg:z-auto lg:flex lg:h-screen lg:w-auto`}
      >
        <div className="px-5 pb-4 pt-6">
          <img
            src="/logo-victoria.png"
            alt="Victoria Catering & Eventos"
            width={500}
            height={499}
            decoding="async"
            className="mx-auto h-auto w-28 max-w-full object-contain"
          />
          <p className="mt-3 text-center font-serif text-2xl leading-none">Victoria</p>
          <p className="mt-1 text-center text-[11px] uppercase tracking-[0.28em] text-goldsoft">Inventario</p>
        </div>
        <nav className="flex-1 space-y-1 px-3 pb-4">
          {[...links, ...adminLinks].map((link) => {
            const Icon = link.icon;
            return (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end ?? false}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl border-l-2 px-3 py-2 text-sm ${
                    isActive
                      ? "border-gold bg-white/10 text-goldsoft"
                      : "border-transparent text-white/75 hover:bg-white/5 hover:text-white"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {link.label}
              </NavLink>
            );
          })}
          <div className="mx-2 my-4 h-px bg-white/10" />
          <p className="px-3 pb-1 text-[11px] uppercase tracking-[0.2em] text-white/35">Más adelante</p>
          {later.map((item) => {
            const Icon = item.icon;
            return (
              <span key={item.label} className="flex cursor-not-allowed items-center gap-3 px-3 py-2 text-sm text-white/30">
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </span>
            );
          })}
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-card/95 px-4 py-3 shadow-[inset_0_2px_0_0_#C49A3A] backdrop-blur lg:px-8">
          <button
            className="inline-flex items-center gap-2 rounded-xl border border-line bg-card px-3 py-2 text-sm lg:hidden"
            onClick={() => setOpen((value) => !value)}
            type="button"
          >
            <IconMenu className="h-4 w-4" />
            {open ? "Cerrar" : "Menú"}
          </button>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <div className="text-right">
              <p className="font-medium text-ink">{user.name}</p>
              <p className="text-xs text-muted">{ROLE_LABEL[user.role]}</p>
            </div>
            <span className="grid h-9 w-9 place-items-center rounded-full border border-gold/40 bg-paper font-serif text-lg text-ink">{initial}</span>
            <button
              className="rounded-xl border border-line bg-card px-3 py-2 hover:border-gold/50"
              type="button"
              onClick={() => {
                logout();
                navigate("/login");
              }}
            >
              Salir
            </button>
          </div>
        </header>
        <main className="px-4 py-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
