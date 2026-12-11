import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import './index.css';
import RaffleList from './pages/RaffleList';
import RafflePage from './pages/RafflePage';
import OrderPage from './pages/OrderPage';
import VerifyPage from './pages/VerifyPage';
import ResultsPage from './pages/ResultsPage';
import { AdminLayout, AdminLogin } from './admin/AdminLayout';
import RafflesAdmin from './admin/RafflesAdmin';
import RaffleEdit from './admin/RaffleEdit';
import PaymentsAdmin from './admin/PaymentsAdmin';
import DrawsAdmin from './admin/DrawsAdmin';
import StatsAdmin from './admin/StatsAdmin';
import AdminsAdmin from './admin/AdminsAdmin';
import { Navigate } from 'react-router-dom';

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="bg-ink text-white" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <nav className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link to="/" className="font-display text-xl font-bold">Tombola</Link>
          <Link to="/commande" className="text-sm underline-offset-4 hover:underline">Mes billets</Link>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <Shell>
        <Routes>
          <Route path="/" element={<RaffleList />} />
          <Route path="/t/:slug" element={<RafflePage />} />
          <Route path="/commande" element={<OrderPage />} />
          <Route path="/verifier/:code" element={<VerifyPage />} />
          <Route path="/t/:slug/resultats" element={<ResultsPage />} />
          <Route path="/admin/connexion" element={<AdminLogin />} />
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="paiements" replace />} />
            <Route path="paiements" element={<PaymentsAdmin />} />
            <Route path="tombolas" element={<RafflesAdmin />} />
            <Route path="tombolas/:id" element={<RaffleEdit />} />
            <Route path="tombolas/:id/tirages" element={<DrawsAdmin />} />
            <Route path="statistiques" element={<StatsAdmin />} />
            <Route path="comptes" element={<AdminsAdmin />} />
          </Route>
          <Route path="*" element={<p>Page introuvable.</p>} />
        </Routes>
      </Shell>
    </BrowserRouter>
  </React.StrictMode>,
);
