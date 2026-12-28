// Elenco delle notifiche.
import { Bell, BellOff, CheckCheck, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Alert, Button, EmptyState, PageHeader, SkeletonList } from "../components/ui.jsx";
import * as api from "../lib/api.js";
import { formatDateTime } from "../lib/labels.js";
import { useNotifications } from "../lib/notifications.jsx";

export default function NotificationsPage() {
  const navigate = useNavigate();
  const { refresh } = useNotifications();
  const [notifications, setNotifications] = useState(null);
  const [error, setError] = useState("");

  async function load() {
    const data = await api.listNotifications();
    setNotifications(data.notifications);
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  async function handleOpen(notification) {
    try {
      if (!notification.read) {
        await api.markNotificationRead(notification.id);
        await refresh();
      }
      navigate(`/sessioni/${notification.sessionId}`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleReadAll() {
    try {
      await api.markAllNotificationsRead();
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setError(err.message);
    }
  }

  const hasUnread = notifications?.some((notification) => !notification.read);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Novità"
        title="Notifiche"
        description="Inviti, firme, scadenze, registrazioni e revoche delle tue sessioni."
        actions={
          hasUnread && (
            <Button variant="secondary" icon={CheckCheck} onClick={handleReadAll}>
              Segna tutte come lette
            </Button>
          )
        }
      />

      {error && <Alert>{error}</Alert>}
      {notifications === null && !error && <SkeletonList rows={4} />}
      {notifications?.length === 0 && (
        <EmptyState icon={BellOff} title="Tutto tranquillo">
          Non hai ancora notifiche.
        </EmptyState>
      )}

      <ul className="space-y-2.5">
        {notifications?.map((notification) => (
          <li key={notification.id}>
            <button
              type="button"
              onClick={() => handleOpen(notification)}
              className={`group flex w-full animate-entra items-center gap-4 rounded-2xl border p-4 text-left transition duration-200 hover:-translate-y-0.5 hover:border-timbro ${
                notification.read ? "border-riga bg-foglio/60" : "border-timbro/40 bg-foglio shadow-[0_14px_28px_-22px_var(--color-timbro)]"
              }`}
            >
              <span
                className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${
                  notification.read ? "bg-carta-scura text-inchiostro-3" : "bg-timbro text-foglio"
                }`}
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-sm ${notification.read ? "text-inchiostro-2" : "font-semibold"}`}>
                  {!notification.read && (
                    <span className="mr-2 rounded-full bg-timbro-chiaro px-2 py-0.5 text-xs font-semibold text-timbro-scuro">
                      ● nuova
                    </span>
                  )}
                  {notification.text}
                </span>
                <span className="mt-1 block font-mono text-xs text-inchiostro-3">
                  {formatDateTime(notification.createdAt)}
                </span>
              </span>
              <ChevronRight
                className="h-5 w-5 shrink-0 text-inchiostro-3 transition group-hover:translate-x-1 group-hover:text-timbro"
                aria-hidden="true"
              />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
