// Cornice delle pagine riservate: barra laterale e contenuto.
import { Bell, FolderOpen, LogOut, Plus, ScanLine, UserRound } from "lucide-react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { useAuth } from "../lib/auth.jsx";
import { useNotifications } from "../lib/notifications.jsx";
import Logo, { Seal } from "./Logo.jsx";
import { Avatar, buttonClass } from "./ui.jsx";

export default function Layout() {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Seal spin className="h-14 w-14 text-timbro" />
      </div>
    );
  }

  if (!user || pathname === "/") return <PublicShell fullWidth={pathname === "/"} />;
  return <AppShell />;
}

function PublicShell({ fullWidth }) {
  const { user } = useAuth();
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-riga/70 bg-carta/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3.5">
          <Link to="/" aria-label="Unstamp, pagina iniziale">
            <Logo />
          </Link>
          <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-medium">
            <NavLink to="/verifica" className={publicLinkClass}>
              Verifica un documento
            </NavLink>
            {user ? (
              <Link to="/sessioni" className={buttonClass("primary")}>
                I miei documenti
              </Link>
            ) : (
              <>
                <NavLink to="/login" className={publicLinkClass}>
                  Accedi
                </NavLink>
                <Link to="/registrazione" className={buttonClass("primary")}>
                  Registrati
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className={fullWidth ? "flex-1" : "mx-auto w-full max-w-5xl flex-1 px-5 py-10 sm:py-14"}>
        <Outlet />
      </main>

      <footer className="border-t border-riga">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-inchiostro-3">
          <p>
            Unstamp · progetto didattico · Software Architecture and Pattern Design, Politecnico di Bari
          </p>
          <p className="font-mono">Gruppo 26 · A.A. 2026/2027</p>
        </div>
      </footer>
    </div>
  );
}

function publicLinkClass({ isActive }) {
  return `underline-offset-8 transition hover:text-timbro ${isActive ? "text-timbro underline" : "text-inchiostro-2"}`;
}

function AppShell() {
  const { user, logout } = useAuth();
  const { unread } = useNotifications();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate("/login");
  }

  const items = [
    { to: "/sessioni", label: "I miei documenti", short: "Documenti", icon: FolderOpen },
    { to: "/notifiche", label: "Notifiche", short: "Notifiche", icon: Bell, badge: unread },
    { to: "/verifica", label: "Verifica un documento", short: "Verifica", icon: ScanLine },
    { to: "/profilo", label: "Profilo", short: "Profilo", icon: UserRound },
  ];

  return (
    <div className="min-h-screen lg:pl-72">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 flex-col bg-inchiostro text-foglio lg:flex">
        <Link to="/sessioni" className="px-6 pt-7 pb-6" aria-label="Unstamp, i miei documenti">
          <Logo light />
          <span className="mt-2 block text-xs text-foglio/50">Firma insieme, senza timbri.</span>
        </Link>

        <div className="px-4">
          <Link to="/sessioni/nuova" className={buttonClass("confirm", "w-full")}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nuova sessione
          </Link>
        </div>

        <nav className="mt-6 flex-1 space-y-1 px-4">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  isActive ? "bg-foglio/10 text-foglio" : "text-foglio/60 hover:bg-foglio/5 hover:text-foglio"
                }`
              }
            >
              <item.icon className="h-[1.1rem] w-[1.1rem]" aria-hidden="true" />
              <span className="flex-1">{item.label}</span>
              {item.badge > 0 && <UnreadBadge count={item.badge} />}
            </NavLink>
          ))}
        </nav>

        <div className="m-4 rounded-2xl border border-foglio/10 bg-foglio/5 p-3">
          <Link to="/profilo" className="flex items-center gap-3">
            <Avatar name={user.name} className="h-9 w-9 !bg-timbro text-sm" />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 truncate text-sm font-semibold">
                <span className="truncate">{user.name}</span>
                {user.verified && (
                  <span title="Profilo verificato" className="text-timbro-chiaro">
                    ✓
                  </span>
                )}
              </span>
              <span className="block truncate text-xs text-foglio/50">{user.email}</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-foglio/15 py-1.5 text-xs font-medium text-foglio/70 transition hover:border-foglio/40 hover:text-foglio"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Esci
          </button>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-riga/70 bg-carta/90 px-4 py-3 backdrop-blur lg:hidden">
        <Link to="/sessioni" aria-label="Unstamp, i miei documenti">
          <Logo />
        </Link>
        <div className="flex items-center gap-2">
          <Link to="/profilo" className="flex items-center gap-1.5 text-sm font-medium">
            <Avatar name={user.name} className="h-8 w-8 text-xs" />
            {user.verified && (
              <span title="Profilo verificato" className="text-timbro">
                ✓
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-full border border-riga px-3 py-1.5 text-xs font-semibold text-inchiostro-2"
          >
            Esci
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-4 pt-8 pb-28 sm:px-8 lg:py-12">
        <Outlet />
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex items-stretch justify-around border-t border-foglio/10 bg-inchiostro px-2 py-1.5 text-foglio lg:hidden">
        {[items[0], { to: "/sessioni/nuova", label: "Nuova sessione", short: "Nuova", icon: Plus }, ...items.slice(1)].map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end
            aria-label={item.label}
            className={({ isActive }) =>
              `relative flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[0.65rem] font-medium transition ${
                isActive ? "bg-foglio/10 text-foglio" : "text-foglio/55"
              }`
            }
          >
            <item.icon className="h-5 w-5" aria-hidden="true" />
            {item.short}
            {item.badge > 0 && (
              <span className="absolute top-0.5 right-1/4">
                <UnreadBadge count={item.badge} />
              </span>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function UnreadBadge({ count }) {
  return (
    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-timbro px-1.5 font-mono text-[0.65rem] font-semibold text-foglio">
      {count}
    </span>
  );
}
