// saborconecta_frontend/src/reducers/uiReducer.js

export const initialUiState = {
  commentsModal: { isOpen: false, item: null },
  postDetailModal: { isOpen: false, item: null },
  searchTerm: '',
  searchResults: [],
  loadingSearch: false,
  searchError: null,
  unreadMessageCount: 0,
  notifications: [],
  unreadNotificationCount: 0,
  currentMode: 'personal',
  activeBusinessId: null,
  toast: null,
};

export const uiStateReducer = (state, action) => {
  switch (action.type) {
    case 'SHOW_COMMENTS_MODAL':
      return {
        ...state,
        commentsModal: { isOpen: true, item: action.payload.item },
        postDetailModal: { isOpen: false, item: null },
      };
    case 'HIDE_COMMENTS_MODAL':
      return { ...state, commentsModal: { isOpen: false, item: null } };
    case 'SHOW_POST_DETAIL_MODAL':
      return {
        ...state,
        postDetailModal: { isOpen: true, item: action.payload.item },
        commentsModal: { isOpen: false, item: null },
      };
    case 'HIDE_POST_DETAIL_MODAL':
      return { ...state, postDetailModal: { isOpen: false, item: null } };
    case 'SHOW_TOAST':
      return { ...state, toast: action.payload };
    case 'HIDE_TOAST':
      return { ...state, toast: null };
    case 'SET_SEARCH':
      return {
        ...state,
        searchTerm: action.payload.searchTerm,
        searchResults: action.payload.searchResults,
        loadingSearch: action.payload.loadingSearch,
        searchError: action.payload.searchError,
      };
    case 'SET_SEARCH_LOADING':
      return { ...state, loadingSearch: action.payload.loading };
    case 'SET_SEARCH_ERROR':
      return { ...state, searchError: action.payload.error, loadingSearch: false };
    case 'CLEAR_SEARCH':
      return { ...state, searchTerm: '', searchResults: [], loadingSearch: false, searchError: null };
    case 'SET_UNREAD_MESSAGES':
      return { ...state, unreadMessageCount: action.payload.count };
    case 'SET_NOTIFICATIONS':
      return {
        ...state,
        notifications: action.payload.notifications,
        unreadNotificationCount: action.payload.unreadCount,
      };
    case 'MARK_ALL_NOTIFICATIONS_READ':
      return {
        ...state,
        notifications: state.notifications.map((n) => ({ ...n, read: true })),
        unreadNotificationCount: 0,
      };
    case 'SET_APP_MODE':
      return {
        ...state,
        currentMode: action.payload.mode,
        activeBusinessId: action.payload.businessId,
      };
    default:
      return state;
  }
};
