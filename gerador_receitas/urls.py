# saborconecta_project/saborconecta_backend/gerador_receitas/urls.py

from rest_framework.routers import DefaultRouter
from .views import GeradorReceitasIAViewSet

router = DefaultRouter()
router.register(r'gerador', GeradorReceitasIAViewSet, basename='gerador-receitas-ia')

urlpatterns = router.urls