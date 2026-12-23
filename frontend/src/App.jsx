// Rotte del client web.
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import Layout from "./components/Layout.jsx";
import RequireAuth from "./components/RequireAuth.jsx";
import { AuthProvider } from "./lib/auth.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import NewSessionPage from "./pages/NewSessionPage.jsx";
import RegisterPage from "./pages/RegisterPage.jsx";
import SessionPage from "./pages/SessionPage.jsx";
import SessionsPage from "./pages/SessionsPage.jsx";
import SignDemoPage from "./pages/SignDemoPage.jsx";
import VerifyPage from "./pages/VerifyPage.jsx";
import WalletPage from "./pages/WalletPage.jsx";

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/registrazione" element={<RegisterPage />} />
            <Route path="/verifica" element={<VerifyPage />} />
            <Route path="/prova-firma" element={<SignDemoPage />} />

            <Route element={<RequireAuth />}>
              <Route path="/wallet" element={<WalletPage />} />
              <Route path="/sessioni" element={<SessionsPage />} />
              <Route path="/sessioni/nuova" element={<NewSessionPage />} />
              <Route path="/sessioni/:id" element={<SessionPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/sessioni" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
