# saborconecta_project/saborconecta_backend/receitas/urls.py

from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from rest_framework.routers import DefaultRouter
# ... (imports)
from rest_framework_nested import routers # Importe o router aninhado
from .views import UnreadCountView
from .views import (
    # Auth
    AuthViewSet,
    # Perfis e Social
    UserProfileViewSet,
    SeguirViewSet,
    NotificationViewSet,
    # ToggleFollowView, # Removido
    # Conteúdo
    ReceitaViewSet,
    PublicacaoViewSet,
    ComentarioViewSet,
    AdoroViewSet,
    FavoritoViewSet,
    ReacaoCulinariaViewSet,
    RecipeInteractionViewSet,
    # Conversas / Grupos / Estabelecimentos
    ConversaViewSet,
    GrupoViewSet,
    EstabelecimentoViewSet,
    # Planeamento / Gamificação
    ContestViewSet,
    MealPlanViewSet,
    ShoppingListViewSet,
    PantryItemViewSet,
    LeaderboardViewSet,
    SugestoesCulinariasViewSet,
    # Marketplace
    LocalVendorViewSet,
    VendorProductViewSet,
    # Util
    ContentTypeListAPIView,
    EstabelecimentoGeoSearchView,
    GroupEventGeoSearchView,CartViewSet,
    ContentSearchAPIView, WalletViewSet, CheckoutViewSet
)
from .views import CartView
# ========================
# ROTEADOR PRINCIPAL
# ========================
router = DefaultRouter()

# --- Autenticação ---
router.register(r'auth', AuthViewSet, basename='auth')

# --- Perfis e Social ---
router.register(r'users', UserProfileViewSet, basename='user')
router.register(r'follows', SeguirViewSet, basename='follow')
router.register(r'notifications', NotificationViewSet, basename='notification')

# --- Conteúdo Principal ---
router.register(r'receitas', ReceitaViewSet, basename='receita')
router.register(r'publicacoes', PublicacaoViewSet, basename='publicacao')

# --- Interações ---
router.register(r'likes', AdoroViewSet, basename='like')
router.register(r'favorites', FavoritoViewSet, basename='favorite')
router.register(r'favoritos', FavoritoViewSet, basename='favorite-pt')
router.register(r'reactions', ReacaoCulinariaViewSet, basename='reaction')
router.register(r'reacoes', ReacaoCulinariaViewSet, basename='reacoes')
router.register(r'comments', ComentarioViewSet, basename='comment')
router.register(r'comentarios', ComentarioViewSet, basename='comments-pt')
router.register(r'recipe-interactions', RecipeInteractionViewSet, basename='recipe-interaction')

# --- Grupos e Chat ---
router.register(r'conversas', ConversaViewSet, basename='conversas')
router.register(r'conversas', ConversaViewSet, basename='conversa')
router.register(r'groups', GrupoViewSet, basename='group')

# --- Estabelecimentos ---
router.register(r'establishments', EstabelecimentoViewSet, basename='establishment')

# --- Planeamento / Gamificação ---
router.register(r'contests', ContestViewSet, basename='contest')
router.register(r'meal-plans', MealPlanViewSet, basename='meal-plan')
router.register(r'shopping-lists', ShoppingListViewSet, basename='shopping-list')
router.register(r'pantry', PantryItemViewSet, basename='pantry-item')
router.register(r'leaderboards', LeaderboardViewSet, basename='leaderboard')
router.register(r'sugestoes', SugestoesCulinariasViewSet, basename='sugestao')

# --- Marketplace ---
# rotas atuais
router.register(r'local-vendors', LocalVendorViewSet, basename='local-vendor')
router.register(r'local-vendors/(?P<vendor_pk>[^/.]+)/products', VendorProductViewSet, basename='vendor-products')

# ✅ alias de compatibilidade para endpoints antigos do dashboard:
router.register(r'estabelecimentos', LocalVendorViewSet, basename='estabelecimento')




# Rotas aninhadas: /api/local-vendors/<vendor_pk>/products/
vendor_router = routers.NestedDefaultRouter(router, r'local-vendors', lookup='vendor')
vendor_router.register(r'products', VendorProductViewSet, basename='vendor-products')

# NOVO: Adicione estas duas linhas ao seu router
router.register(r'wallet', WalletViewSet, basename='wallet')
router.register(r'checkout', CheckoutViewSet, basename='checkout')
# ========================
# URLPATTERNS
# ========================
urlpatterns = [
    # Todas as rotas dos ViewSets registados acima
    path('', include(router.urls)),
    path('messages/unread-count/', UnreadCountView.as_view(), name='messages-unread-count'),

    # Endpoints que não usam ViewSets (APIViews)
    path('contenttypes/', ContentTypeListAPIView.as_view(), name='contenttype-list'),
    path('search/content/', ContentSearchAPIView.as_view(), name='content-search'),
    path('geo/establishments/', EstabelecimentoGeoSearchView.as_view(), name='geo-search-establishments'),
    path('geo/events/', GroupEventGeoSearchView.as_view(), name='geo-search-events'),
    path('', include(vendor_router.urls)),  # inclui as rotas aninhadas    
    path('cart/view/', CartView.as_view(), name='cart-view'),
    path('cart/', CartView.as_view(), name='cart'),
    
    path(
        'groups/<int:group_id>/posts/',
        PublicacaoViewSet.as_view({'get': 'list', 'post': 'create'}),
        name='group-posts',
    ),
    path(
        'groups/<int:group_id>/recipes/',
        ReceitaViewSet.as_view({'get': 'list', 'post': 'create'}),
        name='group-recipes',
    ),
]

# ========================
# SERVIR ARQUIVOS DE MÍDIA EM DEBUG
# ========================
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
