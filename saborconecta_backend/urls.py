# saborconecta_backend/urls.py

from django.contrib import admin
from django.urls import path, include
from rest_framework import routers
from django.conf import settings
from django.conf.urls.static import static

# Importes dos viewsets
from receitas.views import LocalVendorViewSet, VendorProductViewSet, ChatViewSet

# Cria o roteador do DRF
router = routers.DefaultRouter()
router.register(r'local-vendors', LocalVendorViewSet, basename='local-vendor')
router.register(r'local-vendors/(?P<vendor_pk>[^/.]+)/products', VendorProductViewSet, basename='vendor-products')
router.register(r'chat', ChatViewSet, basename='chat')

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('receitas.urls')),
    path('api/', include('gerador_receitas.urls')),
    path('api/marketplace/', include(router.urls)),
]

# Adiciona suporte a /media/ no DEV
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)