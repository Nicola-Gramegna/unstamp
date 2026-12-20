// Rotte del client web.
import SignDemoPage from "./pages/SignDemoPage.jsx";

export default function App() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-3xl px-4 py-4">
          <h1 className="text-xl font-semibold">Unstamp</h1>
          <p className="text-sm text-slate-500">Firma insieme, senza timbri.</p>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8">
        <SignDemoPage />
      </main>
    </div>
  );
}
