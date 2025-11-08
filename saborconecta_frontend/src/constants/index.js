import {
    faUsers, faBuilding, faUtensils, faNewspaper, faVideo, faSearch,
    faHashtag, faTrophy, faCalendarDays, faShoppingCart, faStar, faMapMarkedAlt,
    faKitchenSet, faHeart, faCheckCircle, faLightbulb
} from '@fortawesome/free-solid-svg-icons';

// Tipos de busca para a API
export const SEARCH_CATEGORIES = {
    ALL: 'all',
    PEOPLE: 'user',
    ESTABLISHMENTS: 'estabelecimento',
    RECIPES: 'receita',
    PUBLICATIONS: 'publicacao',
    GROUPS: 'grupo',
    CONTESTS: 'contest',
    MEAL_PLANS: 'meal_plan',
    SHOPPING_LISTS: 'shopping_list',
    HASHTAGS: 'hashtag',
};

// Mapeamento de categorias de busca para exibição na UI
export const CATEGORY_DISPLAY_MAP = {
    [SEARCH_CATEGORIES.ALL]: { text: 'Tudo', icon: faSearch },
    [SEARCH_CATEGORIES.PEOPLE]: { text: 'Pessoas', icon: faUsers },
    [SEARCH_CATEGORIES.ESTABLISHMENTS]: { text: 'Estabelecimentos', icon: faBuilding },
    [SEARCH_CATEGORIES.RECIPES]: { text: 'Receitas', icon: faUtensils },
    [SEARCH_CATEGORIES.PUBLICATIONS]: { text: 'Publicações', icon: faNewspaper },
    [SEARCH_CATEGORIES.GROUPS]: { text: 'Grupos', icon: faUsers },
    [SEARCH_CATEGORIES.HASHTAGS]: { text: 'Hashtags', icon: faHashtag },
    [SEARCH_CATEGORIES.CONTESTS]: { text: 'Concursos', icon: faTrophy },
    [SEARCH_CATEGORIES.MEAL_PLANS]: { text: 'Planos de Refeição', icon: faCalendarDays },
    [SEARCH_CATEGORIES.SHOPPING_LISTS]: { text: 'Listas de Compras', icon: faShoppingCart },
    [SEARCH_CATEGORIES.FAVORITES]: { text: 'Favoritos', icon: faStar },
};

// Tipos de reação para a API
export const REACTION_TYPES = [
    { type: 'ADOREI', display: 'Adorei', icon: faHeart },
    { type: 'FIZ', display: 'Fiz', icon: faCheckCircle },
    { type: 'QUERO', display: 'Quero', icon: faUtensils },
    { type: 'APRENDI', display: 'Aprendi', icon: faLightbulb },
];