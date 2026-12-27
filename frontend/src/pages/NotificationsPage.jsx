// Elenco delle notifiche.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Alert, Button, Card } from "../components/ui.jsx";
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
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Notifiche</h2>
        {hasUnread && <Button onClick={handleReadAll}>Segna tutte come lette</Button>}
      </div>

      {error && <Alert>{error}</Alert>}
      {notifications === null && !error && <p className="text-sm text-slate-500">Caricamento…</p>}
      {notifications?.length === 0 && <Alert kind="info">Non hai ancora notifiche.</Alert>}

      {notifications?.map((notification) => (
        <Card key={notification.id}>
          <button type="button" onClick={() => handleOpen(notification)} className="block w-full text-left">
            <p className={`text-sm ${notification.read ? "text-slate-600" : "font-semibold"}`}>
              {!notification.read && <span className="mr-2 text-emerald-700">● nuova</span>}
              {notification.text}
            </p>
            <p className="text-xs text-slate-500">{formatDateTime(notification.createdAt)}</p>
          </button>
        </Card>
      ))}
    </div>
  );
}
