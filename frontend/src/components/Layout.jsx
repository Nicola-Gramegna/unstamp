// Cornice delle pagine riservate: barra laterale e contenuto.
import { Link, Outlet, useNavigate } from "react-router";
import { useAuth } from "../lib/auth.jsx";
import { useNotifications } from "../lib/notifications.jsx";

export default function Layout() {
  const { user, logout } = useAuth();
  const { unread } = useNotifications();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate("/login");
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <Link to="/">
            <h1 className="text-xl font-semibold">Unstamp</h1>
            <p className="text-sm text-slate-500">Firma insieme, senza timbri.</p>
          </Link>
          <nav className="flex flex-wrap items-center gap-4 text-sm">
            <Link to="/verifica" className="underline">
              Verifica un documento
            </Link>
            {user ? (
              <>
                <Link to="/sessioni" className="underline">
                  I miei documenti
                </Link>
                <Link to="/notifiche" className="underline">
                  Notifiche
                  {unread > 0 && (
                    <span className="ml-1 rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-medium text-white no-underline">
                      {unread}
                    </span>
                  )}
                </Link>
                <Link to="/profilo" className="underline">
                  {user.name}
                  {user.verified && <span className="ml-1 text-emerald-700 no-underline">✓</span>}
                </Link>
                <button type="button" onClick={handleLogout} className="underline">
                  Esci
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="underline">
                  Accedi
                </Link>
                <Link to="/registrazione" className="underline">
                  Registrati
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
