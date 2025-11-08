// saborconecta_frontend/src/AppRoutes.js

import React from 'react';
import { Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import PropTypes from 'prop-types';

// Páginas
import AuthPage from './AuthPage';
import HomeLoggedIn from './HomeLoggedIn';
import ProfilePage from './ProfilePage';
import MessagingPage from './MessagingPage';
import FavoritesPage from './FavoritesPage';
import ReelsPage from './ReelsPage';
import RegisterEstablishmentPage from './RegisterEstablishmentPage';
import EstablishmentDetailPage from './pages/EstablishmentDetailPage';
import EstablishmentDashboard from './EstablishmentDashboard';
import UserListPage from './UserListPage';
import GroupDetailPage from './GroupDetailPage';
import GroupsPage from './pages/GroupsPage';
import ContestsPage from './pages/ContestsPage';
import ContestDetailPage from './pages/ContestDetailPage';
import MealPlansPage from './pages/MealPlansPage';
import MealPlanDetailPage from './pages/MealPlanDetailPage';
import ShoppingListsPage from './pages/ShoppingListsPage';
import ShoppingListDetailPage from './pages/ShoppingListDetailPage';
import PantryPage from './pages/PantryPage';
import MapSearchPage from './pages/MapSearchPage';
import LeaderboardPage from './pages/LeaderboardPage';
import CulinaryMapPage from './pages/CulinaryMapPage';
import GeneratorPage from './pages/GeneratorPage';
import MarketplacePage from './pages/MarketplacePage';
import WalletPage from './pages/WalletPage';
import LoadingSpinner from './components/LoadingSpinner';

// imports
import CartPage from './pages/CartPage';
import CheckoutPage from './pages/CheckoutPage';
import OrdersPage from './pages/OrdersPage';
import VendorDetailPage from './pages/VendorDetailPage';
import OrderDetailPage from './pages/OrderDetailPage';
import CreateContestPage from './pages/CreateContestPage';

/* ===============================
 * Rota Protegida
 * =============================== */
function ProtectedRoute({ children, authUser, loadingAuth, showToast }) {
  const location = useLocation();

  if (loadingAuth) {
    return (
      <div className="main-middle">
        <LoadingSpinner text="Verificando autenticação..." />
      </div>
    );
  }

  if (!authUser) {
    if (!['/login', '/register'].includes(location.pathname)) {
      if (typeof showToast === 'function') {
        showToast('Você precisa estar logado para acessar esta página.', 'info');
      }
    }
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}

ProtectedRoute.propTypes = {
  children: PropTypes.node.isRequired,
  authUser: PropTypes.object,
  loadingAuth: PropTypes.bool.isRequired,
  showToast: PropTypes.any,
};

/* ===============================
 * Redirect legado /group/:groupId -> /groups/:groupId
 * =============================== */
function LegacyGroupRedirect() {
  const { groupId } = useParams();
  return <Navigate to={`/groups/${groupId}`} replace />;
}

/* ===============================
 * Rotas principais
 * =============================== */
function AppRoutes({
  currentUser,
  loadingAuth,
  activeBusinessId,
  handleLogin,
  handleRegister,
  updateUserProfile,
  showToast,
}) {
  return (
    <Routes>
      {/* Auth */}
      <Route
        path="/login"
        element={<AuthPage onLogin={handleLogin} onRegister={handleRegister} showToast={showToast} />}
      />
       <Route
           path="/register"
            element={<AuthPage mode="register" onLogin={handleLogin} onRegister={handleRegister} showToast={showToast} />}
       />
      <Route
        path="/wallet"
       element={
        <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
          <WalletPage currentUser={currentUser} />
        </ProtectedRoute>
        }
      />
      {/* Home (Feed) agora é sempre o HomeLoggedIn */}
      <Route
        path="/"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            {/* --- INÍCIO DA CORREÇÃO --- */}
            {/* Removida a lógica condicional. A rota principal agora sempre mostra o feed principal. */}
            <HomeLoggedIn currentUser={currentUser} loadingAuth={loadingAuth} />
            {/* --- FIM DA CORREÇÃO --- */}
          </ProtectedRoute>
        }
      />
      <Route path="/feed" element={<Navigate to="/" replace />} />
      <Route path="/cart" element={<CartPage />} />
      <Route path="/checkout" element={<CheckoutPage />} />
      <Route path="/orders" element={<OrdersPage />} />
      <Route path="/orders/:id" element={<OrderDetailPage />} />
      <Route path="/vendors/:id" element={<VendorDetailPage />} />
      <Route path="/marketplace/vendors/:id" element={<VendorDetailPage />} />
      
      {/* Outras rotas protegidas */}
      <Route
        path="/marketplace"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <MarketplacePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/gerador"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <GeneratorPage currentUser={currentUser} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/messages/:conversationId?"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <MessagingPage currentUser={currentUser} />
          </ProtectedRoute>
        }
      />
      
      <Route
        path="/profile/:userId?"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <ProfilePage onStartConversation={() => {}} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/favorites"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <FavoritesPage currentUser={currentUser} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/reels"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <ReelsPage currentUser={currentUser} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/register-establishment"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <RegisterEstablishmentPage currentUser={currentUser} onUpdateUser={updateUserProfile} showToast={showToast} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/establishment/:establishmentId"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <EstablishmentDetailPage currentUser={currentUser} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/establishment-dashboard"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <EstablishmentDashboard currentUser={currentUser} activeBusinessId={activeBusinessId} />
          </ProtectedRoute>
        }
      />
     <Route
        path="/users"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <UserListPage currentUser={currentUser} />
          </ProtectedRoute>
        }
       />

      {/* Grupos */}
      <Route
        path="/groups"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <GroupsPage currentUser={currentUser} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/groups/:groupId"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <GroupDetailPage currentUser={currentUser} />
          </ProtectedRoute>
        }
      />
      <Route path="/group/:groupId" element={<LegacyGroupRedirect />} />

      <Route
        path="/map-search"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <MapSearchPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/leaderboards/exploradores"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <LeaderboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/culinary-map"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <CulinaryMapPage />
          </ProtectedRoute>
        }
      />

      {/* Concursos */}
      <Route
        path="/contests"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <ContestsPage currentUser={currentUser} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/contests/:contestId"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <ContestDetailPage currentUser={currentUser} />
          </ProtectedRoute>
        }
      />

      

      <Route
        path="/contests/new"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <CreateContestPage currentUser={currentUser} />
          </ProtectedRoute>
        }
      />

<Route
  path="/contests"
  element={
    <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
      <ContestsPage currentUser={currentUser} />
    </ProtectedRoute>
  }
/>
<Route
  path="/contests/create"
  element={
    <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
      <CreateContestPage currentUser={currentUser} />
    </ProtectedRoute>
  }
/>

      <Route
        path="/concursos/novo"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <CreateContestPage currentUser={currentUser} />
          </ProtectedRoute>
        }
      />


      {/* Planos de refeição */}
      <Route
        path="/meal-plans"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <MealPlansPage currentUser={currentUser} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/meal-plans/:planId"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <MealPlanDetailPage currentUser={currentUser} />
          </ProtectedRoute>
        }
      />

      {/* Listas de compras */}
      <Route
        path="/shopping-lists"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <ShoppingListsPage currentUser={currentUser} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/shopping-lists/:listId"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <ShoppingListDetailPage currentUser={currentUser} />
          </ProtectedRoute>
        }
      />

      {/* Despensa */}
      <Route
        path="/pantry"
        element={
          <ProtectedRoute authUser={currentUser} loadingAuth={loadingAuth} showToast={showToast}>
            <PantryPage currentUser={currentUser} />
          </ProtectedRoute>
        }
      />

      {/* Catch all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

AppRoutes.propTypes = {
  currentUser: PropTypes.object,
  loadingAuth: PropTypes.bool.isRequired,
  activeBusinessId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  handleLogin: PropTypes.func.isRequired,
  handleRegister: PropTypes.func.isRequired,
  updateUserProfile: PropTypes.func.isRequired,
  showToast: PropTypes.any,
  // A prop currentMode já não é necessária aqui, mas não causa problemas se for mantida
};

export default AppRoutes;