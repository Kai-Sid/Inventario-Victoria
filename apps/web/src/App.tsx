import { Navigate, Route, Routes } from "react-router-dom";
import { Shell } from "./components/shell";
import { Spinner } from "./components/ui";
import { useAuth } from "./lib/auth";
import { AssetDetailPage } from "./pages/asset-detail";
import { AssetsPage } from "./pages/assets";
import { AuditPage } from "./pages/audit";
import { CategoriesPage } from "./pages/categories";
import { DashboardPage } from "./pages/dashboard";
import { DispatchDetailPage } from "./pages/dispatch-detail";
import { DispatchNewPage } from "./pages/dispatch-new";
import { DispatchesPage } from "./pages/dispatches";
import { DishesPage } from "./pages/dishes";
import { EventDetailPage } from "./pages/event-detail";
import { EventsPage } from "./pages/events";
import { IngredientsPage } from "./pages/ingredients";
import { LoginPage } from "./pages/login";
import { LogisticsPage } from "./pages/logistics";
import { MovementsPage } from "./pages/movements";
import { ReportsPage } from "./pages/reports";
import { UsersPage } from "./pages/users";

export function App() {
  const { user, ready } = useAuth();
  if (!ready) return <Spinner />;
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route element={user ? <Shell /> : <Navigate to="/login" replace />}>
        <Route index element={<DashboardPage />} />
        <Route path="insumos" element={<IngredientsPage />} />
        <Route path="categorias" element={<CategoriesPage />} />
        <Route path="platos" element={<DishesPage />} />
        <Route path="eventos" element={<EventsPage />} />
        <Route path="eventos/:id" element={<EventDetailPage />} />
        <Route path="menajeria" element={<AssetsPage />} />
        <Route path="menajeria/:id" element={<AssetDetailPage />} />
        <Route path="despachos" element={<DispatchesPage />} />
        <Route path="despachos/nuevo" element={<DispatchNewPage />} />
        <Route path="despachos/:id" element={<DispatchDetailPage />} />
        <Route path="logistica" element={<LogisticsPage />} />
        <Route path="movimientos" element={<MovementsPage />} />
        <Route path="reportes" element={<ReportsPage />} />
        <Route path="usuarios" element={user?.role === "admin" ? <UsersPage /> : <Navigate to="/" replace />} />
        <Route
          path="auditoria"
          element={user?.role === "admin" || user?.role === "almacen" ? <AuditPage /> : <Navigate to="/" replace />}
        />
      </Route>
      <Route path="*" element={<Navigate to={user ? "/" : "/login"} replace />} />
    </Routes>
  );
}
