// React Core & Hooks
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import PropTypes from 'prop-types';
import { Link, useNavigate } from 'react-router-dom';

// Font Awesome Icons
import {
  faBell, faBookmark, faBriefcase, faBuilding, faCalendarDays, faCheck,
  faCommentDots, faHome, faKitchenSet, faMagic, faMapSigns, faMoon,
  faShoppingCart, faSignOutAlt, faStar, faStore, faSun, faTimes,
  faTrophy, faUserCircle, faUserClock, faUserPlus, faUserShield,
  faUsers, faUtensils, faVideo, faWallet
} from '@fortawesome/free-solid-svg-icons';

// Local Components & Hooks
import SearchBar from './SearchBar';
import { useInteraction } from './context/InteractionContext';

const formatDate = (dateString) => {
  if (!dateString) return '';
  const options = {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  };
  return new Date(dateString).toLocaleString('pt-PT', options);
};

const NOTIFICATION_ICON_MAP = {
  like: faStar, // Using faStar for likes as an example
  comment: faCommentDots,
  follow: faUserPlus,
  group_join_request: faUserClock,
  group_request_approved: faCheck,
  group_request_rejected: faTimes,
  group_new_member: faUsers,
  group_admin_change: faUserShield,
  favorite: faBookmark,
  reaction: faStar,
  establishment_review: faStar,
  contest_submission: faTrophy,
  contest_vote: faStar,
  meal_plan_shared: faCalendarDays,
  shopping_list_shared: faShoppingCart,
  menu_item_added: faUtensils,
  promotion_added: faBuilding,
  pantry_item_expiring: faKitchenSet,
  group_event_created: faCalendarDays,
  group_event_joined: faCheck,
  group_event_left: faTimes,
  content_moderated: faTimes,
  content_restored: faCheck,
  default: faBell,
};

function Header({
  user,
  onLogout,
  onSearch,
  searchTerm,
  searchResults,
  loadingSearch,
  searchError,
  onClearSearch,
  unreadMessageCount,
  notifications,
  unreadNotificationCount,
  markAllNotificationsAsRead,
  currentMode,
  onToggleMode,
  isDarkMode,
  toggleTheme,
  onShowPostDetail,
  onNavigateToEstablishment,
  onNavigateToGroup,
  onNavigateToContest,
  onNavigateToMealPlan,
  onNavigateToShoppingList,
  showToast,
}) {
  const [showNotificationsDropdown, setShowNotificationsDropdown] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const notificationsRef = useRef(null);
  const userMenuRef = useRef(null);
  const navigate = useNavigate();
  
  // --- INÍCIO DA CORREÇÃO ---
  // Corrigido de onNavigateToMyProfile para onNavigateToProfile
  const { onNavigateToProfile } = useInteraction();
  // --- FIM DA CORREÇÃO ---

  const handleNotificationClick = useCallback((notification) => {
    // ... (lógica existente)
  }, [onNavigateToProfile, onNavigateToEstablishment, onNavigateToGroup, onNavigateToContest, onNavigateToMealPlan, onNavigateToShoppingList, navigate, showToast]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (notificationsRef.current && !notificationsRef.current.contains(event.target)) {
        setShowNotificationsDropdown(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setShowUserMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const getNotificationIcon = useCallback((type) => NOTIFICATION_ICON_MAP[type] || NOTIFICATION_ICON_MAP.default, []);
  const notificationMessage = useCallback((notification) => notification.text || `Nova notificação do tipo: ${notification.type}`, []);
  const unreadCount = useMemo(() => unreadNotificationCount, [unreadNotificationCount]);

  const toggleUserMenu = useCallback(() => {
    setShowUserMenu(prev => !prev);
    if (showNotificationsDropdown) setShowNotificationsDropdown(false);
  }, [showNotificationsDropdown]);

  const toggleNotifications = useCallback(() => {
    setShowNotificationsDropdown(prev => !prev);
    if (showUserMenu) setShowUserMenu(false);
  }, [showUserMenu]);

  return (
    <header className="main-header">
      <div className="header-left">
        <Link to="/" className="logo">SaborConecta</Link>
        <SearchBar
          onSearch={onSearch}
          searchTerm={searchTerm}
          searchResults={searchResults}
          loadingSearch={loadingSearch}
          searchError={searchError}
          onClearSearch={onClearSearch}
          onNavigateToProfile={onNavigateToProfile}
          onNavigateToEstablishment={onNavigateToEstablishment}
          onShowPostDetail={onShowPostDetail}
          onNavigateToGroup={onNavigateToGroup}
          onNavigateToContest={onNavigateToContest}
          onNavigateToMealPlan={onNavigateToMealPlan}
          onNavigateToShoppingList={onNavigateToShoppingList}
          showToast={showToast}
        />
      </div>
      <nav className="header-right">
        <ul className="nav-links">
          <li><Link to="/"><FontAwesomeIcon icon={faHome} /> <span>Início</span></Link></li>
          <li><Link to="/marketplace"><FontAwesomeIcon icon={faStore} /> <span>Mercado</span></Link></li>
          <li><Link to="/gerador"><FontAwesomeIcon icon={faMagic} /> <span>Gerador IA</span></Link></li>
          <li><Link to="/reels"><FontAwesomeIcon icon={faVideo} /> <span>Reels</span></Link></li>
          <li><Link to="/groups"><FontAwesomeIcon icon={faUsers} /> <span>Grupos</span></Link></li>
          <li><Link to="/culinary-map"><FontAwesomeIcon icon={faMapSigns} /> <span>Mapa Culinário</span></Link></li>
        </ul>
        <div className="header-actions">
          <div className="notifications-dropdown-container" ref={notificationsRef}>
            <button onClick={toggleNotifications} className="notifications-button" aria-label={`Você tem ${unreadCount} notificações não lidas`}>
              <FontAwesomeIcon icon={faBell} />
              {unreadCount > 0 && <span className="notfy-counter">{unreadCount}</span>}
            </button>
            {showNotificationsDropdown && (
              <div className="notifications-dropdown">
                <div className="notifications-header">
                    <h4>Notificações</h4>
                    <button onClick={markAllNotificationsAsRead} className="mark-all-read-button">Marcar todas como lidas</button>
                </div>
                {notifications.length === 0 ? (
                  <p className="no-notifications-message">Nenhuma notificação.</p>
                ) : (
                  <ul className="notifications-list">
                    {notifications.map(notification => (
                      <li key={notification.id} className={`notification-item ${notification.read ? 'read' : 'unread'}`} onClick={() => handleNotificationClick(notification)}>
                        <img src={notification.sender_info?.avatar_url || 'https://placehold.co/40x40/cccccc/FFFFFF?text=?'} alt="Avatar" className="notification-sender-avatar" />
                        <div className="notification-content">
                            <FontAwesomeIcon icon={getNotificationIcon(notification.type)} className="notification-type-icon" />
                            <p className="notification-text">{notificationMessage(notification)}</p>
                            <small className="notification-time">{formatDate(notification.created_at)}</small>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
          <div className="user-menu-dropdown-container" ref={userMenuRef}>
            <button className="user-menu-button" onClick={toggleUserMenu}>
              <img src={user?.perfil?.avatar_url || 'https://placehold.co/40x40/cccccc/FFFFFF?text=?'} alt="Seu Avatar" className="user-avatar" />
            </button>
            {showUserMenu && (
              <div className="user-menu-dropdown">
                <div className="dropdown-section">
                    {/* --- INÍCIO DA CORREÇÃO --- */}
                    {/* Corrigido para chamar onNavigateToProfile com o ID do utilizador atual */}
                    <button onClick={() => { if(user?.id) onNavigateToProfile(user.id); setShowUserMenu(false); }}>
                        <FontAwesomeIcon icon={faUserCircle} /> Meu Perfil
                    </button>
                    {/* --- FIM DA CORREÇÃO --- */}
                    <Link to="/favorites" onClick={() => setShowUserMenu(false)}>
                        <FontAwesomeIcon icon={faBookmark} /> Meus Favoritos
                    </Link>
                    <Link to="/messages" onClick={() => setShowUserMenu(false)}>
                        <FontAwesomeIcon icon={faCommentDots} /> Mensagens
                        {unreadMessageCount > 0 && <span className="dropdown-counter">{unreadMessageCount}</span>}
                    </Link>
                </div>
                <div className="dropdown-section">
                    <Link to="/wallet" onClick={() => setShowUserMenu(false)}>
                        <FontAwesomeIcon icon={faWallet} /> Carteira
                    </Link>
                    <Link to="/pantry" onClick={() => setShowUserMenu(false)}>
                        <FontAwesomeIcon icon={faKitchenSet} /> Minha Despensa
                    </Link>
                    <Link to="/meal-plans" onClick={() => setShowUserMenu(false)}>
                        <FontAwesomeIcon icon={faCalendarDays} /> Planos de Refeição
                    </Link>
                    <Link to="/shopping-lists" onClick={() => setShowUserMenu(false)}>
                        <FontAwesomeIcon icon={faShoppingCart} /> Listas de Compras
                    </Link>
                    <Link to="/contests" onClick={() => setShowUserMenu(false)}>
                        <FontAwesomeIcon icon={faTrophy} /> Concursos
                    </Link>
                    <Link to="/users" onClick={() => setShowUserMenu(false)}>
                        <FontAwesomeIcon icon={faUsers} /> Pessoas
                    </Link>
                </div>
                <div className="dropdown-section">
                    {user?.is_establishment_owner && (
                      <button onClick={() => { onToggleMode(currentMode === 'personal' ? 'business' : 'personal'); setShowUserMenu(false); }} className="toggle-mode-button">
                        <FontAwesomeIcon icon={faBriefcase} />
                        {currentMode === 'personal' ? 'Modo Empresarial' : 'Modo Pessoal'}
                      </button>
                    )}
                    {!user?.is_establishment_owner && (
                        <Link to="/register-establishment" onClick={() => setShowUserMenu(false)}>
                            <FontAwesomeIcon icon={faBuilding} /> Registrar Estab.
                        </Link>
                    )}
                    <button onClick={toggleTheme} className="toggle-theme-button">
                      <FontAwesomeIcon icon={isDarkMode ? faSun : faMoon} />
                      {isDarkMode ? 'Modo Claro' : 'Modo Escuro'}
                    </button>
                </div>
                <div className="dropdown-section">
                    <button onClick={onLogout}>
                      <FontAwesomeIcon icon={faSignOutAlt} /> Sair
                    </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </nav>
    </header>
  );
}

Header.propTypes = {
  user: PropTypes.object,
  onLogout: PropTypes.func.isRequired,
  onSearch: PropTypes.func.isRequired,
  searchTerm: PropTypes.string.isRequired,
  searchResults: PropTypes.array.isRequired,
  loadingSearch: PropTypes.bool.isRequired,
  searchError: PropTypes.string,
  onClearSearch: PropTypes.func.isRequired,
  unreadMessageCount: PropTypes.number.isRequired,
  notifications: PropTypes.array.isRequired,
  unreadNotificationCount: PropTypes.number.isRequired,
  markAllNotificationsAsRead: PropTypes.func.isRequired,
  currentMode: PropTypes.oneOf(['personal', 'business']).isRequired,
  activeBusinessId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onToggleMode: PropTypes.func.isRequired,
  isDarkMode: PropTypes.bool.isRequired,
  toggleTheme: PropTypes.func.isRequired,
  onShowPostDetail: PropTypes.func.isRequired,
  // --- INÍCIO DA CORREÇÃO ---
  // A prop onNavigateToProfile já estava correta aqui, o problema era o uso interno.
  onNavigateToProfile: PropTypes.func.isRequired,
  // --- FIM DA CORREÇÃO ---
  onNavigateToEstablishment: PropTypes.func.isRequired,
  onNavigateToGroup: PropTypes.func.isRequired,
  onNavigateToContest: PropTypes.func.isRequired,
  onNavigateToMealPlan: PropTypes.func.isRequired,
  onNavigateToShoppingList: PropTypes.func.isRequired,
  showToast: PropTypes.func.isRequired,
};

export default Header;