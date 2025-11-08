# saborconecta_project/saborconecta_backend/receitas/views.py

from django.contrib.auth import get_user_model
from rest_framework import viewsets, status, permissions, serializers, generics, filters
from rest_framework.response import Response
from rest_framework.decorators import action
from rest_framework.authtoken.models import Token
from django.contrib.contenttypes.models import ContentType
from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated, AllowAny, IsAuthenticatedOrReadOnly
from django.db.models import Q, Prefetch, Count, Avg, F # Adicionado Avg
from rest_framework.pagination import PageNumberPagination
from django.contrib.gis.geos import fromstr
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from django.contrib.gis.geos import Point
from django.contrib.gis.measure import D
from django.contrib.gis.db.models.functions import Distance
from .serializers import MensagemSerializer # Importe o serializer correto
# receitas/views.py (topo do arquivo)
from django.db.models import (
    Q, Count, Case, When, Value, IntegerField, BooleanField,
    Exists, OuterRef, Subquery,  # <-- adicionado
)
from django.db.models.functions import Coalesce  # se você usar Coalesce nas anotações

from django.contrib.gis.db.models.functions import Distance
from .models import (
    Receita, PerfilUsuario, Publicacao, Adoro, Comentario, Seguir,
    Conversa, Mensagem, Grupo, Estabelecimento, Favorito, ReacaoCulinaria,
    GroupMember, GroupMembershipRequest, Notificacao, RecipeCollection,
    Contest, ContestSubmission, MealPlan, ShoppingList, GroupEvent,
    LocalVendor, VendorProduct, RecipeInteraction, CustomUser, PantryItem,
    AvaliacaoEstabelecimento, MenuItem, Promotion,Publicacao, ImagemPost, Wallet, Transaction, Order, OrderItem, REACTION_TYPES_CHOICES
)
from django.db.models import Prefetch   # ✅ correção
from .models import Favorito, ReacaoCulinaria, REACTION_TYPES_CHOICES
from .serializers import (
    ReceitaSerializer, PerfilCompletoUsuarioSerializer, PublicacaoSerializer,
    AdoroSerializer, ComentarioSerializer, SeguirSerializer, ConversaSerializer,
    MensagemSerializer, GrupoSerializer, EstabelecimentoSerializer,
    FavoritoSerializer, ReacaoCulinariaSerializer, EmailAuthTokenSerializer,
    RegisterUserSerializer, GroupMemberSerializer, GroupMembershipRequestSerializer,
    NotificacaoSerializer, RecipeCollectionSerializer, ContestSerializer,
    ContestSubmissionSerializer, MealPlanSerializer, ShoppingListSerializer,
    GroupEventSerializer, LocalVendorSerializer, VendorProductSerializer,
    RecipeInteractionSerializer, BasicUserSerializer, PantryItemSerializer,
    AvaliacaoEstabelecimentoSerializer, MenuItemSerializer, PromotionSerializer, BasicGroupSerializer,
    AuthUserSerializer,
    WalletSerializer, TransactionSerializer, OrderSerializer, OrderItemSerializer,
    AvaliacaoProdutoSerializer,BadgeSerializer
)
from rest_framework.generics import ListAPIView
from .permissions import (
    IsAuthorOrReadOnly, IsOwnerOrAdmin, IsAuthorOrGroupAdmin, 
    IsOwnerOrReadOnlyForBusiness, IsMemberOrPublicReadOnly
)
from rest_framework.permissions import AllowAny, IsAuthenticatedOrReadOnly
from rest_framework import viewsets, filters
from rest_framework.exceptions import PermissionDenied, ValidationError, MethodNotAllowed
from django_filters.rest_framework import DjangoFilterBackend
from django.db import transaction
from django.shortcuts import get_object_or_404
from .models import Publicacao, Receita, Grupo
from .serializers import PublicacaoSerializer, ReceitaSerializer
from .permissions import IsAuthorOrReadOnly, IsAuthorOrGroupAdmin
from .models import (
    Wallet, Transaction, Order, OrderItem,
    Badge, UserBadge, FidelityProgram, UserFidelityPoints, CheckIn,
)
from .serializers import (
    WalletSerializer, TransactionSerializer, OrderSerializer
)
from rest_framework.pagination import PageNumberPagination

User = get_user_model()
# armazenamento volátil em memória só para dev (troque por modelo depois)
_USER_CARTS = {}

# Tente carregar ferramentas GIS; caia fora graciosamente se não houver suporte
try:
    from django.contrib.gis.geos import Point
    from django.contrib.gis.measure import D
    from django.contrib.gis.db.models.functions import Distance
    GIS_OK = True
except Exception:
    GIS_OK = False

def _to_float(val, default=None):
    try:
        return float(val)
    except (TypeError, ValueError):
        return default
# =============================================================================
# PAGINAÇÃO CUSTOMIZADA
# =============================================================================

class StandardResultsSetPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = 'page_size'
    max_page_size = 100


# =============================================================================
# MIXINS
# =============================================================================

class ToggleActionMixin:
    """
    Mixin genérico que fornece uma action 'toggle' para criar ou deletar
    um objeto de interação (como Adoro, Seguir, Favorito).
    """
    @action(detail=False, methods=['post'])
    def toggle(self, request):
        serializer = self.get_serializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)

        # Constrói o filtro para encontrar um objeto existente
        lookup_fields = {
            field_name: serializer.validated_data[field_name]
            for field_name in serializer.Meta.fields
            if field_name in serializer.validated_data
        }
        
        instance, created = self.get_queryset().get_or_create(defaults={}, **lookup_fields)

        if created:
            return Response({"status": "created"}, status=status.HTTP_201_CREATED)
        else:
            instance.delete()
            return Response({"status": "deleted"}, status=status.HTTP_200_OK)

class FeedFilteringMixin:
    """
    Centraliza filtros comuns do feed.
    - suporte a ?filter=all|following|personal_feed (no-op por padrão)
    - filtros por culinárias (culinarias=...) e restrições (restricoes=...)
    """
    def _apply_common_filters(self, queryset):
        request = self.request

        culinarias_str = request.query_params.get('culinarias')
        if culinarias_str:
            culinarias = [c.strip() for c in culinarias_str.split(',') if c.strip()]
            if hasattr(self.queryset.model, 'categoria'):
                field = 'categoria__icontains'
            elif hasattr(self.queryset.model, 'titulo'):
                field = 'titulo__icontains'
            else:
                field = 'texto__icontains'
            q = Q()
            for c in culinarias:
                q |= Q(**{field: c})
            queryset = queryset.filter(q)

        restricoes_str = request.query_params.get('restricoes')
        if restricoes_str:
            restricoes = [r.strip() for r in restricoes_str.split(',') if r.strip()]
            q = Q()
            if hasattr(self.queryset.model, 'ingredientes'):
                for r in restricoes:
                    q |= Q(descricao__icontains=r) | Q(ingredientes__icontains=r)
            else:
                for r in restricoes:
                    q |= Q(texto__icontains=r)
            queryset = queryset.filter(q)

        return queryset

    def get_queryset(self):
        qs = super().get_queryset()
        user = getattr(self.request, 'user', None)
        feed_filter = self.request.query_params.get('filter', 'all')

        if feed_filter == 'following' and getattr(user, 'is_authenticated', False):
            try:
                following_ids = user.following_relations.values_list('followed_id', flat=True)
                qs = qs.filter(autor_id__in=following_ids)
            except Exception:
                pass

        elif feed_filter == 'personal_feed' and getattr(user, 'is_authenticated', False):
            if hasattr(self, '_apply_personal_feed_filters'):
                qs = self._apply_personal_feed_filters(qs)

        return self._apply_common_filters(qs)


class GeoSearchBaseView(generics.ListAPIView):
    def get_user_location(self):
        request_user = self.request.user
        if request_user.is_authenticated and hasattr(request_user, 'perfilusuario') and request_user.perfilusuario.current_location:
            return request_user.perfilusuario.current_location
        return None

    def get_geo_filter_params(self):
        params = self.request.query_params
        filter_type = None
        geo_filter_data = {}

        bbox_str = params.get('bbox')
        if bbox_str:
            try:
                min_lon, min_lat, max_lon, max_lat = map(float, bbox_str.split(','))
                from django.contrib.gis.geos import Polygon
                bbox = Polygon.from_bbox((min_lon, min_lat, max_lon, max_lat))
                bbox.srid = 4326
                geo_filter_data['bbox'] = bbox
                filter_type = 'bbox'
            except ValueError:
                raise ValidationError({"bbox": "Formato de bbox inválido. Use 'min_lon,min_lat,max_lon,max_lat' (todos floats)."})
        else:
            lat = params.get('lat')
            lon = params.get('lon')
            radius = params.get('radius')

            if lat and lon:
                try:
                    lat = float(lat)
                    lon = float(lon)
                    geo_filter_data['point'] = GEOSGeometry(f'POINT({lon} {lat})', srid=4326)
                    geo_filter_data['radius'] = D(km=float(radius)) if radius else D(km=10)
                    filter_type = 'radius'
                except ValueError:
                    raise ValidationError({"location_params": "Latitude, longitude ou raio inválidos (devem ser números)."})

        return filter_type, geo_filter_data

    def filter_queryset_by_geo(self, queryset, filter_type, geo_filter_data, location_field_name='location'):
        from django.db.models import F
        if filter_type == 'bbox':
            queryset = queryset.filter(**{f'{location_field_name}__within': geo_filter_data['bbox']})
        elif filter_type == 'radius':
            queryset = queryset.filter(**{f'{location_field_name}__distance_lte': (geo_filter_data['point'], geo_filter_data['radius'])})
            queryset = queryset.annotate(
                distance_km=Distance(F(location_field_name), geo_filter_data['point'])
            ).order_by('distance_km')
        return queryset


# =============================================================================
# VIEWSETS DE AUTENTICAÇÃO E PERFIL
# =============================================================================

class AuthViewSet(viewsets.ViewSet):
    permission_classes = [permissions.AllowAny]

    def _get_user_auth_response(self, user, request, is_creation=False):
        token, _ = Token.objects.get_or_create(user=user)
        user_with_details = User.objects.with_full_details(user_instance=user).get(pk=user.pk)
        
        response_data = {
            'token': token.key,
            'user': PerfilCompletoUsuarioSerializer(user_with_details, context={'request': request}).data
        }
        
        status_code = status.HTTP_201_CREATED if is_creation else status.HTTP_200_OK
        return Response(response_data, status=status_code)

    @action(detail=False, methods=['post'])
    def register(self, request):
        serializer = RegisterUserSerializer(data=request.data)
        if serializer.is_valid():
            user = serializer.save()
            return self._get_user_auth_response(user, request, is_creation=True)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=False, methods=['post'])
    def login(self, request):
        serializer = EmailAuthTokenSerializer(data=request.data, context={'request': request})
        if serializer.is_valid():
            user = serializer.validated_data['user']
            return self._get_user_auth_response(user, request)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=False, methods=['get'], permission_classes=[permissions.IsAuthenticated])
    def me(self, request):
        try:
            user = User.objects.select_related('perfilusuario', 'estabelecimento_perfil').get(pk=request.user.pk)
            serializer = AuthUserSerializer(user, context={'request': request})
            return Response(serializer.data)
        except User.DoesNotExist:
            return Response({"detail": "Usuário não encontrado."}, status=status.HTTP_404_NOT_FOUND)


class UserProfileViewSet(viewsets.ModelViewSet):
    queryset = User.objects.all()
    serializer_class = PerfilCompletoUsuarioSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
         return User.objects.with_full_details(user_instance=self.request.user)

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context['request'] = self.request
        return context

    @action(detail=True, methods=['get'], url_path='owned-establishments')
    def get_owned_establishments(self, request, pk=None):
        user = self.get_object()
        queryset = Estabelecimento.objects.filter(user=user).with_full_details(user_instance=request.user)
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = EstabelecimentoSerializer(page, many=True, context={'request': request})
            return self.get_paginated_response(serializer.data)
        serializer = EstabelecimentoSerializer(queryset, many=True, context={'request': request})
        return Response(serializer.data)

    @action(detail=True, methods=['get'], url_path='managed-groups')
    def get_managed_groups(self, request, pk=None):
        user = self.get_object()
        managed_memberships = GroupMember.objects.filter(
            user=user,
            role__in=['creator', 'admin']
        ).select_related('group')
        groups = [membership.group for membership in managed_memberships]
        serializer = GrupoSerializer(groups, many=True, context={'request': request})
        return Response(serializer.data)
   
    @action(detail=True, methods=['get'], url_path='my-groups')
    def get_my_groups(self, request, pk=None):
        user = self.get_object()
        user_groups = Grupo.objects.filter(
            members=user,
            tipo_grupo='comunidade'
        ).with_full_details(user_instance=request.user)

        page = self.paginate_queryset(user_groups)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)

        serializer = self.get_serializer(user_groups, many=True)
        return Response(serializer.data)
           
    # NOVO: Action para listar os badges do usuário
    @action(detail=True, methods=['get'], url_path='badges')
    def badges(self, request, pk=None):
        user = self.get_object()
        # Assume que você tem um modelo Badge e UserBadge
        user_badges = user.badges.all() # Ou a relação que você usa para badges
        serializer = BadgeSerializer(user_badges, many=True, context={'request': request})
        return Response(serializer.data)

class NotificationViewSet(viewsets.ModelViewSet):
    queryset = Notificacao.objects.all()
    serializer_class = NotificacaoSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return self.queryset.filter(user=self.request.user).with_full_details(user_instance=self.request.user)
   
    def create(self, request, *args, **kwargs):
        raise permissions.MethodNotAllowed('POST')

    def update(self, request, *args, **kwargs):
        raise permissions.MethodNotAllowed('PUT')

    def partial_update(self, request, *args, **kwargs):
        raise permissions.MethodNotAllowed('PATCH')

    def destroy(self, request, *args, **kwargs):
        raise permissions.MethodNotAllowed('DELETE')

    @action(detail=False, methods=['post'], permission_classes=[permissions.IsAuthenticated], url_path='mark-all-as-read')
    def mark_all_as_read(self, request):
        Notificacao.objects.filter(user=request.user, read=False).update(read=True)
        return Response(status=status.HTTP_200_OK)

class SeguirViewSet(viewsets.GenericViewSet): # Alterado de ModelViewSet para GenericViewSet
    queryset = Seguir.objects.all()
    serializer_class = SeguirSerializer
    permission_classes = [permissions.IsAuthenticated]

    @action(detail=False, methods=['post'], url_path='toggle-follow')
    def toggle_follow(self, request):
        user = request.user
        
        # Quem está a seguir (o ator)
        actor_type_str = request.data.get('actor_type', 'user')
        actor_id = request.data.get('actor_id')
        
        # Quem está a ser seguido (o alvo)
        followed_type_str = request.data.get('followed_type')
        followed_id = request.data.get('followed_id')

        if not all([followed_type_str, followed_id]):
            raise ValidationError("É necessário fornecer 'followed_type' e 'followed_id'.")

        # Determina o ator
        if actor_type_str == 'establishment' and actor_id:
            follower_model = Estabelecimento
            follower_instance = get_object_or_404(follower_model, pk=actor_id)
            if follower_instance.user != user:
                raise PermissionDenied("Você não tem permissão para agir em nome deste estabelecimento.")
        else:
            follower_model = CustomUser
            follower_instance = user

        # Determina o alvo
        if followed_type_str == 'establishment':
            followed_model = Estabelecimento
        elif followed_type_str == 'user':
            followed_model = CustomUser
        else:
            raise ValidationError({"followed_type": "Tipo de entidade inválido para seguir."})
        
        followed_instance = get_object_or_404(followed_model, pk=followed_id)

        # Previne seguir a si mesmo
        if follower_instance == followed_instance:
            raise ValidationError({"detail": "Não é possível seguir a si mesmo."})

        follower_content_type = ContentType.objects.get_for_model(follower_model)
        followed_content_type = ContentType.objects.get_for_model(followed_model)

        follow_instance = Seguir.objects.filter(
            follower_content_type=follower_content_type,
            follower_object_id=follower_instance.pk,
            followed_content_type=followed_content_type,
            followed_object_id=followed_instance.pk
        ).first()

        if follow_instance:
            follow_instance.delete()
            return Response({"status": "unfollowed"}, status=status.HTTP_200_OK)
        else:
            Seguir.objects.create(
                follower=follower_instance,
                followed=followed_instance
            )
            return Response({"status": "followed"}, status=status.HTTP_201_CREATED)


# =========================================================================
#  PUBLICACAO
# =========================================================================

class PublicacaoViewSet(viewsets.ModelViewSet):
    serializer_class = PublicacaoSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = {
        'autor': ['exact'],
        'grupo': ['exact'],
        'data_publicacao': ['gte', 'lte'],
    }
    search_fields = ['texto', 'autor__username', 'grupo__name']
    ordering_fields = ['data_publicacao']

    def get_queryset(self):
        """
        Retorna um queryset de publicações, otimizado e filtrado.
        Garante que o conteúdo seja segregado corretamente entre perfil pessoal,
        de estabelecimento e feed principal.
        """
        qs = (Publicacao.objects
              .all()
              .select_related('autor', 'grupo', 'estabelecimento__user')
              .prefetch_related('imagens'))

        group_id = self.request.query_params.get('group_id')
        author_id = self.request.query_params.get('autor_id')
        establishment_id = self.request.query_params.get('establishment_id')

        if group_id:
            # Feed de um Grupo: Apenas posts deste grupo.
            qs = qs.filter(grupo_id=group_id)
        elif author_id:
            # Perfil Pessoal: Apenas posts do autor, excluindo posts de estabelecimento ou grupo.
            qs = qs.filter(autor_id=author_id, estabelecimento__isnull=True, grupo__isnull=True)
        elif establishment_id:
            # Painel do Estabelecimento: Apenas posts deste estabelecimento.
            qs = qs.filter(estabelecimento_id=establishment_id)
        else:
            # Feed Principal: Posts de usuários e estabelecimentos, mas não de grupos.
            qs = qs.filter(grupo__isnull=True)

        # Filtro por tipo de media (compatível com campos 'video'/'video_url')
        media_type = self.request.query_params.get('media_type')
        if media_type == 'video':
            qs = qs.filter(Q(video__isnull=False) | Q(video_url__isnull=False)) \
                   .exclude(Q(video='') & Q(video_url=''))
        elif media_type == 'image':
            qs = qs.filter(imagens__isnull=False).distinct()

        # =================== AGREGAÇÕES / ESTADO DO UTILIZADOR ===================
        # Contagem de comentários (apenas top-level). Ajuste o related_query_name se necessário.
        qs = qs.annotate(
            comentarios_count=Count(
                'comentarios_genericos',
                filter=Q(comentarios_genericos__parent_comment__isnull=True),
                distinct=True,
            ),
            # Se ainda usar um modelo de "likes" antigo, descomente e ajuste o related_query_name:
            # adoros_count=Count('adoros_genericos', distinct=True),
        )

        # Estado do utilizador: favoritado?
        user = getattr(self.request, 'user', None)
        if user and user.is_authenticated:
            ct_pub = ContentType.objects.get_for_model(Publicacao)
            qs = qs.annotate(
                has_current_user_favorited=Exists(
                    Favorito.objects.filter(
                        utilizador=user,
                        content_type=ct_pub,
                        object_id=OuterRef('pk'),
                    )
                ),
            )
        # =========================================================================

        return qs.order_by('-data_publicacao')

    def get_permissions(self):
        """
        Define permissões específicas por ação.
        """
        if self.action in ['update', 'partial_update', 'destroy']:
            return [IsAuthorOrGroupAdmin()]
        return super().get_permissions()

    def perform_create(self, serializer):
        user = self.request.user
        group_id = self.request.data.get('grupo_id') or self.request.data.get('grupo')
        establishment_id = self.request.data.get('estabelecimento_id') or self.request.data.get('estabelecimento')

        if establishment_id:
            # Post em nome do estabelecimento
            establishment = get_object_or_404(Estabelecimento, id=establishment_id)
            if establishment.user != user:
                raise permissions.PermissionDenied("Você não tem permissão para publicar em nome deste estabelecimento.")
            # CORRIGIDO: Passar 'autor=None' para garantir que a publicação pertence apenas ao estabelecimento.
            serializer.save(autor=None, estabelecimento=establishment, grupo=None)
        elif group_id:
            # Post em nome do grupo
            grupo = get_object_or_404(Grupo, id=group_id)
            # A validação de permissão de grupo já existe no serializer.
            # CORRIGIDO: Passar 'autor=user' é correto aqui, pois o post no grupo ainda tem um autor pessoal.
            serializer.save(autor=user, grupo=grupo, estabelecimento=None)
        else:
            # Post pessoal
            serializer.save(autor=user, grupo=None, estabelecimento=None)
# =========================================================================
#  RECEITA
# =========================================================================

class ReceitaViewSet(viewsets.ModelViewSet):
    serializer_class = ReceitaSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = {
        'autor': ['exact'],
        'grupo': ['exact'],
        'data_criacao': ['gte', 'lte'],
        'dificuldade': ['exact'],
        'categoria': ['icontains'],
    }
    search_fields = ['titulo', 'descricao', 'ingredientes']
    ordering_fields = ['data_criacao', 'data_atualizacao']

    def get_queryset(self):
            queryset = (
                Receita.objects
                .select_related('autor', 'grupo')
                .prefetch_related('passos')  # ✅ em vez de 'imagens'
            )

            group_id = self.request.query_params.get('group_id')
            author_id = self.request.query_params.get('autor_id')

            if group_id:
                queryset = queryset.filter(grupo_id=group_id)
            elif author_id:
                queryset = queryset.filter(autor_id=author_id, grupo__isnull=True)
            else:
                queryset = queryset.filter(grupo__isnull=True)

            media_type = self.request.query_params.get('media_type')
            if media_type == 'video':
                queryset = queryset.filter(video__isnull=False).exclude(video='')
            elif media_type == 'image':
                queryset = queryset.filter(imagem__isnull=False).exclude(imagem='')

            return queryset.order_by('-data_criacao')
        
    
    def get_permissions(self):
        """
        Define permissões específicas por ação.
        """
        if self.action in ['update', 'partial_update', 'destroy']:
            return [IsAuthorOrGroupAdmin()]
        return super().get_permissions()

    def perform_create(self, serializer):
        """
        Associa o autor (utilizador logado) e o grupo (opcional) ao criar uma receita.
        Procura por 'grupo', 'group_id' ou 'grupo_id' nos dados da requisição.
        """
        user = self.request.user
        group_id = self.request.data.get('grupo') or self.request.data.get('group_id') or self.request.data.get('grupo_id')

        grupo = None
        if group_id:
            grupo = get_object_or_404(Grupo, id=group_id)

        serializer.save(autor=user, grupo=grupo)

    @action(detail=False, methods=['get'], url_path='mapa-culinario', permission_classes=[permissions.AllowAny])
    def mapa_culinario(self, request):
        lat = request.query_params.get('lat')
        lon = request.query_params.get('lon')
        radius_km = float(request.query_params.get('radius_km', 50))
        q = request.query_params.get('q')
        category = request.query_params.get('category')

        qs = self.get_queryset().filter(location_point__isnull=False)

        if q:
            qs = qs.filter(
                Q(titulo__icontains=q) |
                Q(descricao__icontains=q) |
                Q(categoria__icontains=q)
            )
        if category:
            qs = qs.filter(categoria__iexact=category)

        # Filtro por raio (quando lat/lon vierem)
        if lat and lon:
            try:
                lat = float(lat); lon = float(lon)
                if GIS_OK:
                    p = Point(lon, lat, srid=4326)
                    qs = qs.filter(location_point__distance_lte=(p, D(km=radius_km)))
                else:
                    # fallback simples: bounding box ~1 deg ≈ 111km
                    delta = radius_km / 111.0
                    qs = qs.filter(
                        location_point__y__gte=lat - delta,
                        location_point__y__lte=lat + delta,
                        location_point__x__gte=lon - delta,
                        location_point__x__lte=lon + delta,
                    )
            except ValueError:
                pass

        qs = qs[:500]  # limite de segurança

        def abs_media(url_field):
            try:
                return request.build_absolute_uri(url_field.url) if url_field else None
            except Exception:
                return None

        data = [{
            'id': r.id,
            'title': r.titulo,
            'lat': r.location_point.y,
            'lon': r.location_point.x,
            'image_url': abs_media(getattr(r, 'imagem', None)),
            'category': r.categoria,
        } for r in qs]

        return Response({'results': data})






        
        
        
class ReacaoCulinariaViewSet(viewsets.ModelViewSet):
    queryset = ReacaoCulinaria.objects.all()
    serializer_class = ReacaoCulinariaSerializer
    permission_classes = [permissions.IsAuthenticated]

    @action(detail=False, methods=['post'], url_path=r'toggle-reaction')
    def toggle_reaction(self, request):
        content_type_id = request.data.get('content_type')
        object_id = request.data.get('object_id')
        new_reaction_type = request.data.get('tipo_reacao')

        if not content_type_id or object_id is None or not new_reaction_type:
            raise ValidationError({"detail": "content_type, object_id e tipo_reacao são obrigatórios."})

        try:
            content_type = ContentType.objects.get_for_id(content_type_id)
        except ContentType.DoesNotExist:
            raise ValidationError({"content_type": "Tipo de conteúdo inválido."})

        existing_reaction = ReacaoCulinaria.objects.filter(
            user=request.user,
            content_type=content_type,
            object_id=object_id
        ).first()

        if existing_reaction and existing_reaction.tipo_reacao == new_reaction_type:
            existing_reaction.delete()
            current = None
        elif existing_reaction:
            existing_reaction.tipo_reacao = new_reaction_type
            existing_reaction.save(update_fields=['tipo_reacao'])
            current = new_reaction_type
        else:
            ReacaoCulinaria.objects.create(
                user=request.user,
                content_type=content_type,
                object_id=object_id,
                tipo_reacao=new_reaction_type
            )
            current = new_reaction_type

        agg = (
            ReacaoCulinaria.objects
            .filter(content_type=content_type, object_id=object_id)
            .values('tipo_reacao').annotate(c=Count('id'))
        )
        counts = {k: 0 for k, _ in REACTION_TYPES_CHOICES}
        counts.update({row['tipo_reacao']: row['c'] for row in agg})

        return Response({
            "ok": True,
            "has_current_user_reacted": current,
            "reacoes_culinarias_counts": counts,
            "content_type": int(content_type_id),
            "object_id": int(object_id),
        }, status=status.HTTP_200_OK)


class AdoroViewSet(viewsets.ModelViewSet):
    queryset = Adoro.objects.all()
    serializer_class = AdoroSerializer
    permission_classes = [permissions.IsAuthenticated]

    @action(detail=False, methods=['post'], url_path=r'toggle')
    def toggle_like(self, request):
        content_type_id = request.data.get('content_type')
        object_id = request.data.get('object_id')
        actor_type_str = request.data.get('actor_type', 'user') # 'user' ou 'establishment'
        actor_id = request.data.get('actor_id')

        if not content_type_id or object_id is None:
            raise ValidationError({"detail": "content_type e object_id são obrigatórios."})

        try:
            content_type = ContentType.objects.get_for_id(content_type_id)
        except ContentType.DoesNotExist:
            raise ValidationError({"content_type": "Tipo de conteúdo inválido."})

        like_instance = Adoro.objects.filter(
            utilizador=request.user,
            content_type=content_type,
            object_id=object_id
        ).first()

        # Determinar o ator
        if actor_type_str == 'establishment' and actor_id:
            actor_model = Estabelecimento
            actor_instance = get_object_or_404(actor_model, pk=actor_id)
            if actor_instance.user != request.user:
                raise PermissionDenied("Você não tem permissão para agir em nome deste estabelecimento.")
        else:
            actor_model = get_user_model()
            actor_instance = request.user

        actor_content_type = ContentType.objects.get_for_model(actor_model)

        like_instance = Adoro.objects.filter(
            actor_content_type=actor_content_type,
            actor_object_id=actor_instance.pk,
            content_type=content_type,
            object_id=object_id
        ).first()

        if like_instance:
            like_instance.delete()
            return Response({"status": "like removido"}, status=status.HTTP_200_OK)
        else:
            Adoro.objects.create(
                actor_content_type=actor_content_type,
                actor_object_id=actor_instance.pk,
                content_type=content_type,
                object_id=object_id
            )
            return Response({"status": "like adicionado"}, status=status.HTTP_201_CREATED)



class ComentarioViewSet(viewsets.ModelViewSet):
    serializer_class = ComentarioSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]
    pagination_class = StandardResultsSetPagination


   
    def get_queryset(self):
        """
        CORRIGIDO: Otimiza a busca de comentários pré-carregando o 'actor' polimórfico
        e as respostas aninhadas de forma eficiente, sem usar o campo obsoleto 'utilizador'.
        """
        # Pré-busca as respostas, que também precisam do seu 'actor'
        replies_prefetch = Prefetch(
            'replies',
            queryset=Comentario.objects.all().prefetch_related('actor').order_by('data_criacao'),
            to_attr='nested_replies'
        )

        # Query base com as otimizações corretas
        base_queryset = (
            Comentario.objects
            .prefetch_related(
                'actor',          # Pré-busca o ator principal (User ou Estabelecimento)
                replies_prefetch  # Pré-busca as respostas aninhadas
            )
        )

        # Filtra pelos comentários do conteúdo específico (publicação, receita, etc.)
        content_type_id = self.request.query_params.get('content_type')
        object_id = self.request.query_params.get('object_id')

        if content_type_id and object_id:
            return (
                base_queryset.filter(
                    content_type_id=content_type_id,
                    object_id=object_id,
                    parent_comment__isnull=True  # Apenas comentários de nível superior
                ).order_by('data_criacao')
            )

        # Se os parâmetros não forem fornecidos, não retorna nada
        return Comentario.objects.none()

    def perform_create(self, serializer):
        user = self.request.user
        if not user or user.is_anonymous:
            raise PermissionDenied("É preciso autenticação para comentar.")

        actor_type_str = self.request.data.get('actor_type', 'user')
        actor_id = self.request.data.get('actor_id')

        actor_instance = user
        if actor_type_str == 'establishment' and actor_id:
            establishment = get_object_or_404(Estabelecimento, pk=actor_id)
            if establishment.user != user:
                raise PermissionDenied("Você não tem permissão para comentar em nome deste estabelecimento.")
            actor_instance = establishment
        
        serializer.save(actor=actor_instance)

    # Alias opcional para quem chama /comments/list/
    @action(detail=False, methods=['get'], url_path='list',
            permission_classes=[IsAuthenticatedOrReadOnly])
    def list_alias(self, request, *args, **kwargs):
        return self.list(request, *args, **kwargs)

    def perform_create(self, serializer):
        user = self.request.user
        if not user or user.is_anonymous:
            raise PermissionDenied("É preciso autenticação para comentar.")

        actor_type_str = self.request.data.get('actor_type', 'user')
        actor_id = self.request.data.get('actor_id')

        actor_instance = user
        if actor_type_str == 'establishment' and actor_id:
            establishment = get_object_or_404(Estabelecimento, pk=actor_id)
            if establishment.user != user:
                raise PermissionDenied("Você não tem permissão para comentar em nome deste estabelecimento.")
            actor_instance = establishment
        
        serializer.save(actor=actor_instance)

    # Alias opcional para quem chama /comments/list/
    @action(detail=False, methods=['get'], url_path='list',
            permission_classes=[IsAuthenticatedOrReadOnly])
    def list_alias(self, request, *args, **kwargs):
        return self.list(request, *args, **kwargs)
    
    
    
    def perform_create(self, serializer):
        user = self.request.user
        if not user or user.is_anonymous:
            raise PermissionDenied("É preciso autenticação para comentar.")

        actor_type_str = self.request.data.get('actor_type', 'user')
        actor_id = self.request.data.get('actor_id')

        actor_instance = user
        if actor_type_str == 'establishment' and actor_id:
            establishment = get_object_or_404(Estabelecimento, pk=actor_id)
            if establishment.user != user:
                raise PermissionDenied("Você não tem permissão para comentar em nome deste estabelecimento.")
            actor_instance = establishment
        
        serializer.save(actor=actor_instance)

    # Alias opcional para quem chama /comments/list/
    @action(detail=False, methods=['get'], url_path='list',
            permission_classes=[IsAuthenticatedOrReadOnly])
    def list_alias(self, request, *args, **kwargs):
        return self.list(request, *args, **kwargs)

class FavoritoViewSet(viewsets.ModelViewSet):
    queryset = Favorito.objects.all()
    serializer_class = FavoritoSerializer
    permission_classes = [permissions.IsAuthenticated]

    @action(detail=False, methods=['post'], url_path=r'toggle-favorite')
    def toggle_favorite(self, request):
        content_type_id = request.data.get('content_type')
        object_id = request.data.get('object_id')
        if not content_type_id or object_id is None:
            raise ValidationError({"detail": "content_type e object_id são obrigatórios."})

        try:
            content_type = ContentType.objects.get_for_id(content_type_id)
        except ContentType.DoesNotExist:
            raise ValidationError({"content_type": "Tipo de conteúdo inválido."})

        fav = Favorito.objects.filter(
            utilizador=request.user,
            content_type=content_type,
            object_id=object_id
        ).first()

        if fav:
            fav.delete()
            favorited = False
        else:
            Favorito.objects.create(
                utilizador=request.user,
                content_type=content_type,
                object_id=object_id
            )
            favorited = True

        total = Favorito.objects.filter(content_type=content_type, object_id=object_id).count()
        return Response({
            "ok": True,
            "action": "added" if favorited else "removed",
            "has_current_user_favorited": favorited,
            "favorites_count": total,
            "content_type": int(content_type_id),
            "object_id": int(object_id),
        }, status=status.HTTP_200_OK)


class RecipeInteractionViewSet(viewsets.ModelViewSet):
    queryset = RecipeInteraction.objects.all()
    serializer_class = RecipeInteractionSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        if self.request.user.is_superuser:
            return self.queryset
        return self.queryset.filter(user=self.request.user)
    
    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def perform_update(self, serializer):
        raise permissions.MethodNotAllowed('PUT', 'PATCH')

    def perform_destroy(self, instance):
        if instance.user != self.request.user:
            raise PermissionDenied("Você não tem permissão para deletar esta interação.")
        instance.delete()





class DefaultPageNumberPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100



class MessagesPagination(PageNumberPagination):
    page_size = 30
    page_size_query_param = 'page_size'
    max_page_size = 100

def _require_member(conversa: Conversa, user):
    if not conversa.participantes.filter(id=user.id).exists():
        raise ValidationError({'detail': 'Sem permissão para aceder a esta conversa.'})

class ConversaViewSet(viewsets.ModelViewSet):
    """
    Endpoints:
      GET    /conversas/                               -> lista conversas do utilizador
      POST   /conversas/                               -> cria chat em grupo (simples)
      POST   /conversas/start-private/                 -> inicia/retorna DM 1:1
      GET    /conversas/<id>/messages/                 -> histórico paginado
      POST   /conversas/<id>/mark-read/                -> marca mensagens como lidas
      GET    /conversas/unread-summary/                -> resumo p/ badge (total + por conversa)
      GET    /conversas/unread_count/  (compat)        -> só total (opcional)
    """
    serializer_class = ConversaSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None  # listagem de conversas: sem paginação por agora

    def get_queryset(self):
        user = self.request.user
        # anotações úteis: last_message + unread_count para o utilizador
        last_msg_sub = (Mensagem.objects
                        .filter(conversa=OuterRef('pk'))
                        .order_by('-data_envio')
                        .values('id')[:1])
        unread_sub = (Mensagem.objects
                      .filter(conversa=OuterRef('pk'), lida=False)
                      .exclude(remetente=self.request.user)
                      .values('conversa')
                      .annotate(c=Count('id'))
                      .values('c')[:1])

        qs = (Conversa.objects
              .filter(participantes=user)
              .distinct()
              .annotate(
                  last_message_id=Subquery(last_msg_sub),
                  unread_count_for_user=Subquery(unread_sub, output_field=IntegerField()),
              )
              .select_related('group_obj')  # se existir no seu modelo
              .prefetch_related('participantes'))
        return qs

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx['request'] = self.request
        return ctx

    def list(self, request, *args, **kwargs):
        # mantém compat com o front que lê `results`
        qs = self.get_queryset().order_by('-data_atualizacao', '-id')
        data = ConversaSerializer(qs, many=True, context=self.get_serializer_context()).data
        return Response({'results': data})

    def create(self, request, *args, **kwargs):
        """
        Criação simples de chat em grupo:
          body: { "is_group": true, "name": "Meu grupo", "participants": [id1, id2, ...] }
        O criador é forçosamente incluído.
        """
        is_group = bool(request.data.get('is_group', True))
        name = (request.data.get('name') or '').strip()
        part_ids = request.data.get('participants') or []

        if not is_group:
            raise ValidationError({'is_group': 'Para DM use /conversas/start-private/.'})
        if not name:
            raise ValidationError({'name': 'Obrigatório.'})

        # garante que o autor entra
        all_ids = set(int(x) for x in part_ids if x is not None)
        all_ids.add(request.user.id)

        convo = Conversa.objects.create(is_group=True, name=name, group_obj=None)
        convo.participantes.add(*User.objects.filter(id__in=all_ids))
        convo.save(update_fields=['name', 'is_group'])
        data = ConversaSerializer(convo, context=self.get_serializer_context()).data
        return Response(data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['post'], url_path='start-private')
    def start_private(self, request):
        other_user_id = request.data.get('other_user_id')
        if not other_user_id:
            raise ValidationError({"other_user_id": "Obrigatório."})
        if str(request.user.id) == str(other_user_id):
            raise ValidationError({"other_user_id": "Não pode iniciar conversa consigo mesmo."})

        try:
            other_user = User.objects.get(pk=other_user_id)
        except User.DoesNotExist:
            raise ValidationError({"other_user_id": "Utilizador inválido."})

        convo = (Conversa.objects
                 .filter(is_group=False, participantes=request.user)
                 .filter(participantes=other_user)
                 .distinct()
                 .first())
        created = False
        if not convo:
            # sua CHECK exige FK nula para DM
            convo = Conversa.objects.create(is_group=False, name='', group_obj=None)
            convo.participantes.add(request.user, other_user)
            created = True

        data = ConversaSerializer(convo, context=self.get_serializer_context()).data
        return Response(data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)

    @action(detail=True, methods=['get'], url_path='messages', pagination_class=MessagesPagination)
    def messages(self, request, pk=None):
        """
        Histórico paginado (ordenado crescente para render direto).
        Front chama: GET /conversas/<id>/messages/?page=N
        """
        try:
            conversa = Conversa.objects.get(pk=pk)
        except Conversa.DoesNotExist:
            raise ValidationError({'detail': 'Conversa não encontrada.'})
        _require_member(conversa, request.user)

        msgs = (Mensagem.objects
                .filter(conversa=conversa)
                .select_related('remetente')
                .order_by('data_envio', 'id'))

        paginator = MessagesPagination()
        page = paginator.paginate_queryset(msgs, request, view=self)
        ser = MensagemSerializer(
            page, many=True, context={'request': request},
            fields=['id', 'remetente', 'texto', 'tipo_mensagem', 'arquivo', 'legenda', 'data_envio', 'lida']
        )
        return paginator.get_paginated_response(ser.data)

    @action(detail=True, methods=['post'], url_path='mark-read')
    def mark_read(self, request, pk=None):
        """
        Marca todas como lidas para o utilizador atual nesta conversa.
        Front chama: POST /conversas/<id>/mark-read/
        """
        try:
            conversa = Conversa.objects.get(pk=pk)
        except Conversa.DoesNotExist:
            raise ValidationError({'detail': 'Conversa não encontrada.'})
        _require_member(conversa, request.user)

        updated = (Mensagem.objects
                   .filter(conversa=conversa, lida=False)
                   .exclude(remetente=request.user)
                   .update(lida=True, data_leitura=timezone.now()))
        # atualiza anotação “unread” no retorno simples
        return Response({'status': 'ok', 'updated': updated})

    @action(detail=False, methods=['get'], url_path='unread-summary')
    def unread_summary(self, request):
        """
        Resumo para badge: total e por conversa.
        GET /conversas/unread-summary/
        """
        user = request.user
        qs = (Mensagem.objects
              .filter(conversa__participantes=user, lida=False)
              .exclude(remetente=user)
              .values('conversa_id')
              .annotate(c=Count('id')))

        by_conversation = {row['conversa_id']: row['c'] for row in qs}
        total = sum(by_conversation.values())
        return Response({'total': total, 'by_conversation': by_conversation})

    @action(detail=False, methods=['get'], url_path='unread_count')
    def unread_count(self, request):
        """Compat/legado: apenas o total."""
        user = request.user
        total = (Mensagem.objects
                 .filter(conversa__participantes=user, lida=False)
                 .exclude(remetente=user)
                 .count())
        return Response({'count': total})

class ChatViewSet(viewsets.GenericViewSet):
    """
    Viewset para gerenciar funcionalidades de chat, como upload de mídia e chamadas.
    """
    permission_classes = [IsAuthenticated]

    @action(detail=False, methods=['post'], url_path='upload-media')
    def upload_media(self, request):
        """
        Recebe um arquivo de mídia e o armazena temporariamente ou permanentemente.
        Retorna a URL para ser usada na mensagem do chat.
        """
        conversa_id = request.data.get('conversa_id')
        media_file = request.data.get('file')
        
        if not conversa_id or not media_file:
            raise ValidationError({"detail": "conversa_id e file são obrigatórios."})
        
        try:
            conversa = Conversa.objects.get(id=conversa_id, participantes=request.user)
        except Conversa.DoesNotExist:
            raise PermissionDenied("Você não tem permissão para enviar arquivos para esta conversa.")

        # Lógica de upload do arquivo. O `MensagemSerializer` já lida com o campo 'arquivo' FileField.
        # Aqui, criamos e salvamos a mensagem diretamente.
        # Poderíamos usar um serializer para validar e criar, mas a lógica de viewset simplifica.
        
        with transaction.atomic():
            message = Mensagem.objects.create(
                conversa=conversa,
                remetente=request.user,
                tipo_mensagem=request.data.get('media_type', 'IMAGEM'),
                arquivo=media_file,
                legenda=request.data.get('caption', ''),
            )
        
        # O Django salvará o arquivo automaticamente.
        # Retornamos a URL para o frontend poder exibi-la.
        return Response({"status": "ok", "file_url": message.arquivo.url, "message_id": message.id}, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['post'], url_path='start-call')
    def start_call(self, request):
        """
        Endpoint para iniciar uma chamada.
        Apenas a sinalização é feita aqui, o WebRTC lida com o resto.
        """
        # Lógica para iniciar chamada...
        return Response({"status": "ok", "message": "Sinal de chamada enviado."})
    
    
class GrupoViewSet(viewsets.ModelViewSet):
    queryset = Grupo.objects.all().with_full_details()
    serializer_class = GrupoSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]
    pagination_class = StandardResultsSetPagination

    def get_permissions(self):
        if self.action in ['update', 'partial_update', 'destroy',
                           'add_member', 'remove_member', 'update_member_role',
                           'process_join_request', 'create_event', 'update_event',
                           'delete_event', 'join_leave_event', 'generate_invite_link',
                           'moderate_group_content']:
            return [permissions.IsAuthenticated(), IsAuthorOrGroupAdmin()]
        if self.action == 'retrieve':
            return [IsMemberOrPublicReadOnly()]
        return [permissions.IsAuthenticatedOrReadOnly()]

    def perform_create(self, serializer):
        try:
            group = serializer.save(creator=self.request.user)
        except IntegrityError as e:
            raise ValidationError({'detail': 'Falha ao criar o grupo.', 'db_error': str(e)})
        GroupMember.objects.get_or_create(
            group=group,
            user=self.request.user,
            defaults={'role': 'creator'},
        )

    @action(detail=True, methods=['get'], url_path='meal-plans')
    def meal_plans(self, request, pk=None):
        group = self.get_object()
        is_member = GroupMember.objects.filter(group=group, user=request.user).exists()
        if group.is_private and not is_member and not request.user.is_superuser:
            raise PermissionDenied("Você não é membro deste grupo privado.")
        qs = MealPlan.objects.filter(group=group).with_full_details(user_instance=request.user)
        page = self.paginate_queryset(qs)
        if page is not None:
            ser = MealPlanSerializer(page, many=True, context={'request': request})
            return self.get_paginated_response(ser.data)
        ser = MealPlanSerializer(qs, many=True, context={'request': request})
        return Response(ser.data)

    @action(detail=True, methods=['get'], url_path='shopping-lists')
    def shopping_lists(self, request, pk=None):
        group = self.get_object()
        is_member = GroupMember.objects.filter(group=group, user=request.user).exists()
        if group.is_private and not is_member and not request.user.is_superuser:
            raise PermissionDenied("Você não é membro deste grupo privado.")
        qs = ShoppingList.objects.filter(group=group).with_full_details(user_instance=request.user)
        page = self.paginate_queryset(qs)
        if page is not None:
            ser = ShoppingListSerializer(page, many=True, context={'request': request})
            return self.get_paginated_response(ser.data)
        ser = ShoppingListSerializer(qs, many=True, context={'request': request})
        return Response(ser.data)

    @action(detail=False, methods=['get'], url_path='eventos-proximos')
    def eventos_proximos(self, request):
        user = request.user
        try:
            user_location = user.perfilusuario.current_location
            if not user_location:
                return Response({"detail": "Localização do usuário não definida."},
                                status=status.HTTP_400_BAD_REQUEST)
        except PerfilUsuario.DoesNotExist:
            return Response({"detail": "Perfil do usuário não encontrado."},
                            status=status.HTTP_400_BAD_REQUEST)
        qs = (GroupEvent.objects
              .filter(end_time__gte=timezone.now(), event_point__isnull=False)
              .annotate(distance=Distance('event_point', user_location))
              .filter(distance__lte=D(km=25))
              .order_by('distance')
              .with_full_details(user_instance=request.user)[:10])
        ser = GroupEventSerializer(qs, many=True, context={'request': request})
        return Response(ser.data)

    @action(detail=True, methods=['post'], url_path='members/add')
    def add_member(self, request, pk=None):
        group = self.get_object()
        user_id = request.data.get('user_id')
        role = request.data.get('role', 'member')
        if not user_id:
            raise ValidationError({"user_id": "ID do usuário é obrigatório."})
        try:
            user_to_add = User.objects.get(pk=user_id)
        except User.DoesNotExist:
            raise ValidationError({"user_id": "Usuário não encontrado."})
        requester = GroupMember.objects.filter(group=group, user=request.user).first()
        is_requesting_admin = requester and requester.role in ['creator', 'admin']
        if group.is_private and not is_requesting_admin:
            raise PermissionDenied("Apenas administradores ou o criador podem adicionar membros a este grupo privado.")
        if not group.is_private and user_to_add != request.user and not is_requesting_admin:
            raise PermissionDenied("Apenas administradores ou o criador podem adicionar outros membros a este grupo público.")
        if GroupMember.objects.filter(group=group, user=user_to_add).exists():
            return Response({"detail": "Este usuário já é membro deste grupo."},
                            status=status.HTTP_409_CONFLICT)
        if role == 'creator' and user_to_add != group.creator:
            raise ValidationError({"role": "O papel 'creator' só pode ser atribuído ao criador do grupo."})
        if role == 'admin' and not is_requesting_admin:
            raise PermissionDenied("Você não tem permissão para adicionar outro administrador.")
        with transaction.atomic():
            GroupMember.objects.create(group=group, user=user_to_add, role=role)
            Notificacao.objects.create(
                user=user_to_add,
                sender=request.user,
                type='group_new_member',
                content_type=ContentType.objects.get_for_model(group),
                object_id=group.id,
                text=f"Você foi adicionado ao grupo '{group.name}' por {request.user.username}."
            )
        group.refresh_from_db()
        return Response(self.get_serializer(group).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='members/(?P<member_pk>[^/.]+)/remove')
    def remove_member(self, request, pk=None, member_pk=None):
        group = self.get_object()
        try:
            member_user = User.objects.get(pk=member_pk)
        except User.DoesNotExist:
            raise ValidationError({"member_pk": "Membro não encontrado."})
        is_self = (request.user == member_user)
        requester = GroupMember.objects.filter(group=group, user=request.user).first()
        is_requesting_admin = requester and requester.role in ['creator', 'admin']
        member_obj = GroupMember.objects.filter(group=group, user=member_user).first()
        if not member_obj:
            raise ValidationError({"member_pk": "Este usuário não é membro deste grupo."}, code='not_member')
        if not is_self:
            if not is_requesting_admin:
                raise PermissionDenied("Você não tem permissão para remover este membro.")
            if member_obj.role == 'creator':
                raise PermissionDenied("Não é possível remover o criador do grupo.")
            if member_obj.role == 'admin' and requester.role == 'admin' and group.creator != request.user:
                raise PermissionDenied("Apenas o criador pode remover outros administradores.")
        if is_self and member_obj.role == 'creator' and group.group_members.count() > 1:
            raise ValidationError({"detail": "O criador não pode sair se houver outros membros. "
                                             "Transfira a propriedade ou exclua o grupo."},
                                  code='creator_cannot_leave')
        with transaction.atomic():
            member_obj.delete()
            Notificacao.objects.create(
                user=member_user,
                sender=None if is_self else request.user,
                type='group_member_removed',
                content_type=ContentType.objects.get_for_model(group),
                object_id=group.id,
                text=("Você saiu do grupo '{0}'.".format(group.name) if is_self
                      else "Você foi removido(a) do grupo '{0}'.".format(group.name))
            )
        group.refresh_from_db()
        return Response(self.get_serializer(group).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='members/(?P<member_pk>[^/.]+)/role')
    def update_member_role(self, request, pk=None, member_pk=None):
        group = self.get_object()
        try:
            member_user = User.objects.get(pk=member_pk)
        except User.DoesNotExist:
            raise ValidationError({"member_pk": "Membro não encontrado."})
        new_role = request.data.get('role')
        if new_role not in ['member', 'admin']:
            raise ValidationError({"role": "Papel inválido. Escolha 'member' ou 'admin'."})
        requester = GroupMember.objects.filter(group=group, user=request.user).first()
        target = GroupMember.objects.filter(group=group, user=member_user).first()
        if not requester or not target:
            raise PermissionDenied("Você ou o usuário alvo não são membros deste grupo.")
        if requester.role not in ['creator', 'admin'] and new_role != 'member':
            raise PermissionDenied("Apenas administradores ou o criador podem alterar papéis.")
        if target.role == 'creator' and new_role != 'creator':
            raise PermissionDenied("O papel do criador não pode ser alterado por esta via.")
        if target.role == 'admin' and new_role == 'member' and requester.role == 'admin' and group.creator != request.user:
            raise PermissionDenied("Apenas o criador pode rebaixar outros administradores.")
        target.role = new_role
        target.save(update_fields=['role'])
        Notificacao.objects.create(
            user=member_user,
            sender=request.user,
            type='group_admin_change',
            content_type=ContentType.objects.get_for_model(group),
            object_id=group.id,
            text=f"Seu papel no grupo '{group.name}' foi alterado para '{new_role}'."
        )
        return Response(self.get_serializer(group).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='send-join-request')
    def send_join_request(self, request, pk=None):
        group = self.get_object()
        if not group.is_private:
            raise ValidationError({"detail": "Este grupo não é privado. Não é necessário enviar solicitação."},
                                  code='not_private_group')
        serializer = GroupMembershipRequestSerializer(data={'group': group.id, 'user': request.user.id},
                                              context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save(group=group, user=request.user)
        for m in GroupMember.objects.filter(group=group, role__in=['creator', 'admin']):
            if m.user != request.user:
                Notificacao.objects.create(
                    user=m.user,
                    sender=request.user,
                    type='group_join_request',
                    content_type=ContentType.objects.get_for_model(group),
                    object_id=group.id,
                    text=f"{request.user.username} solicitou adesão ao grupo '{group.name}'."
                )
        return Response({"status": "Solicitação de adesão enviada."}, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'], url_path='requests')
    def fetch_membership_requests(self, request, pk=None):
        group = self.get_object()
        requester = GroupMember.objects.filter(group=group, user=request.user).first()
        if not requester or requester.role not in ['creator', 'admin']:
            raise PermissionDenied("Você não tem permissão para ver as solicitações de adesão deste grupo.")
        qs = group.membership_requests.filter(is_approved=False, is_rejected=False)
        return Response(GroupMembershipRequestSerializer(qs, many=True, context={'request': request}).data)

    @action(detail=True, methods=['post'], url_path='requests/(?P<request_pk>[^/.]+)/process')
    def process_join_request(self, request, pk=None, request_pk=None):
        group = self.get_object()
        req_obj = get_object_or_404(group.membership_requests, pk=request_pk)
        action_type = request.data.get('action')
        if action_type not in ['approve', 'reject']:
            raise ValidationError({"action": "A ação deve ser 'approve' ou 'reject'."})
        requester = GroupMember.objects.filter(group=group, user=request.user).first()
        if not requester or requester.role not in ['creator', 'admin']:
            raise PermissionDenied("Você não tem permissão para processar solicitações de adesão.")
        if req_obj.is_approved or req_obj.is_rejected:
            return Response({"detail": "Esta solicitação já foi processada."}, status=status.HTTP_409_CONFLICT)
        with transaction.atomic():
            req_obj.processed_by = request.user
            req_obj.processed_at = timezone.now()
            if action_type == 'approve':
                req_obj.is_approved = True
                GroupMember.objects.get_or_create(group=group, user=req_obj.user, defaults={'role': 'member'})
                Notificacao.objects.create(
                    user=req_obj.user,
                    sender=request.user,
                    type='group_request_approved',
                    content_type=ContentType.objects.get_for_model(group),
                    object_id=group.id,
                    text=f"Sua solicitação para entrar no grupo '{group.name}' foi aprovada!"
                )
            else:
                req_obj.is_rejected = True
                Notificacao.objects.create(
                    user=req_obj.user,
                    sender=request.user,
                    type='group_request_rejected',
                    content_type=ContentType.objects.get_for_model(group),
                    object_id=group.id,
                    text=f"Sua solicitação para entrar no grupo '{group.name}' foi rejeitada."
                )
            req_obj.save()
        group.refresh_from_db()
        return Response(self.get_serializer(group).data, status=status.HTTP_200_OK)



class EstabelecimentoViewSet(viewsets.ModelViewSet):
    serializer_class = EstabelecimentoSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        queryset = Estabelecimento.objects.all().with_full_details(user_instance=self.request.user)
        establishment_type = self.request.query_params.get('establishment_type')
        if establishment_type:
            queryset = queryset.filter(establishment_type=establishment_type.upper())
        
        # A linha abaixo causou o erro. O modelo Estabelecimento não tem o campo 'is_hidden_by_moderator'.
        # Esta linha foi removida para corrigir o bug.
        # queryset = queryset.filter(is_hidden_by_moderator=False)
        return queryset.annotate(
            average_rating=Avg('avaliacoes__rating'),
            total_reviews=Count('avaliacoes', distinct=True)
        )

    def perform_create(self, serializer):
        serializer.save()

    def perform_update(self, serializer):
        serializer.save()

    @action(detail=True, methods=['post'], url_path='reviews/add')
    def add_review(self, request, pk=None):
        establishment = self.get_object()
        serializer = AvaliacaoEstabelecimentoSerializer(data=request.data, context={'request': request, 'view': self, 'establishment': establishment})
        serializer.is_valid(raise_exception=True)
        review = serializer.save(estabelecimento=establishment, user=request.user)
        return Response(AvaliacaoEstabelecimentoSerializer(review, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['get'], url_path='perto-de-mim')
    def perto_de_mim(self, request):
        user = request.user
        
        try:
            user_location = user.perfilusuario.current_location
            if not user_location:
                return Response({"detail": "Localização do usuário não definida."}, status=status.HTTP_400_BAD_REQUEST)
        except PerfilUsuario.DoesNotExist:
            return Response({"detail": "Perfil do usuário não encontrado."}, status=status.HTTP_400_BAD_REQUEST)

        queryset = Estabelecimento.objects.filter(
            location__isnull=False
        ).annotate(
            distance=Distance('location', user_location)
        ).order_by('distance')[:5]

        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)
    
    @action(detail=True, methods=['put', 'patch'], url_path='reviews/(?P<review_pk>[^/.]+)')
    def update_review(self, request, pk=None, review_pk=None):
        establishment = self.get_object()
        review = get_object_or_404(AvaliacaoEstabelecimento, pk=review_pk, estabelecimento=establishment)
        
        if review.user != request.user:
            raise PermissionDenied("Você não tem permissão para editar esta avaliação.")
        
        serializer = AvaliacaoEstabelecimentoSerializer(review, data=request.data, partial=True, context={'request': request, 'view': self, 'establishment': establishment})
        serializer.is_valid(raise_exception=True)
        updated_review = serializer.save()
        return Response(AvaliacaoEstabelecimentoSerializer(updated_review, context={'request':request}).data)

    @action(detail=True, methods=['delete'], url_path='reviews/(?P<review_pk>[^/.]+)')
    def delete_review(self, request, pk=None, review_pk=None):
        establishment = self.get_object()
        review = get_object_or_404(AvaliacaoEstabelecimento, pk=review_pk, estabelecimento=establishment)
        
        if review.user != request.user:
            raise PermissionDenied("Você não tem permissão para deletar esta avaliação.")
        
        review.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['get'], url_path='reviews')
    def reviews(self, request, pk=None):
        establishment = self.get_object()
        reviews = establishment.avaliacoes.all().with_full_details(user_instance=request.user)
        serializer = AvaliacaoEstabelecimentoSerializer(reviews, many=True, context={'request':request})
        return Response(serializer.data)

    @action(detail=True, methods=['post'], url_path='menu-items/add')
    def add_menu_item(self, request, pk=None):
        establishment = self.get_object()
        if establishment.user != request.user:
            raise PermissionDenied("Você não tem permissão para adicionar itens de menu a este estabelecimento.")
        
        serializer = MenuItemSerializer(data=request.data, context={'request': request, 'establishment': establishment})
        serializer.is_valid(raise_exception=True)
        menu_item = serializer.save(estabelecimento=establishment)
        return Response(MenuItemSerializer(menu_item, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['put', 'patch'], url_path='menu-items/(?P<menu_item_pk>[^/.]+)')
    def update_menu_item(self, request, pk=None, menu_item_pk=None):
        establishment = self.get_object()
        menu_item = get_object_or_404(MenuItem, pk=menu_item_pk, estabelecimento=establishment)
        
        if establishment.user != request.user:
            raise PermissionDenied("Você não tem permissão para editar itens de menu deste estabelecimento.")
        
        serializer = MenuItemSerializer(menu_item, data=request.data, partial=True, context={'request': request, 'establishment': establishment})
        serializer.is_valid(raise_exception=True)
        updated_menu_item = serializer.save()
        return Response(MenuItemSerializer(updated_menu_item, context={'request':request}).data)

    @action(detail=True, methods=['delete'], url_path='menu-items/(?P<menu_item_pk>[^/.]+)')
    def delete_menu_item(self, request, pk=None, menu_item_pk=None):
        establishment = self.get_object()
        menu_item = get_object_or_404(MenuItem, pk=menu_item_pk, estabelecimento=establishment)
        
        if establishment.user != request.user:
            raise PermissionDenied("Você não tem permissão para deletar itens de menu deste estabelecimento.")
        
        menu_item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['get'], url_path='menu-items')
    def menu_items(self, request, pk=None):
        establishment = self.get_object()
        menu_items = establishment.menu_items.all()
        serializer = MenuItemSerializer(menu_items, many=True, context={'request':request})
        return Response(serializer.data)


    @action(detail=True, methods=['post'], url_path='promotions/add')
    def add_promotion(self, request, pk=None):
        establishment = self.get_object()
        if establishment.user != request.user:
            raise PermissionDenied("Você não tem permissão para adicionar promoções a este estabelecimento.")
        
        serializer = PromotionSerializer(data=request.data, context={'request': request, 'establishment': establishment})
        serializer.is_valid(raise_exception=True)
        promotion = serializer.save(estabelecimento=establishment)
        return Response(PromotionSerializer(promotion, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['put', 'patch'], url_path='promotions/(?P<promotion_pk>[^/.]+)')
    def update_promotion(self, request, pk=None, promotion_pk=None):
        establishment = self.get_object()
        promotion = get_object_or_404(Promotion, pk=promotion_pk, estabelecimento=establishment)
        
        if establishment.user != request.user:
            raise PermissionDenied("Você não tem permissão para editar promoções deste estabelecimento.")
        
        serializer = PromotionSerializer(promotion, data=request.data, partial=True, context={'request': request, 'establishment': establishment})
        serializer.is_valid(raise_exception=True)
        updated_promotion = serializer.save()
        return Response(PromotionSerializer(updated_promotion, context={'request':request}).data)

    @action(detail=True, methods=['delete'], url_path='promotions/(?P<promotion_pk>[^/.]+)')
    def delete_promotion(self, request, pk=None, promotion_pk=None):
        establishment = self.get_object()
        promotion = get_object_or_404(Promotion, pk=promotion_pk, estabelecimento=establishment)
        
        if establishment.user != request.user:
            raise PermissionDenied("Você não tem permissão para deletar promoções deste estabelecimento.")
        
        promotion.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['get'], url_path='promotions')
    def promotions(self, request, pk=None):
        establishment = self.get_object()
        promotions = establishment.promotions.all()
        serializer = PromotionSerializer(promotions, many=True, context={'request':request})
        return Response(serializer.data)

class RecipeCollectionViewSet(viewsets.ModelViewSet):
    queryset = RecipeCollection.objects.all().with_full_details()
    serializer_class = RecipeCollectionSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            obj = self.get_object()
            if not obj.is_public:
                if not self.request.user.is_authenticated:
                    raise PermissionDenied("Coleção privada.")
                is_owner = obj.creator == self.request.user
                is_collaborator = obj.is_collaborative and obj.collaborators.filter(pk=self.request.user.pk).exists()
                is_group_member = False
                if obj.group:
                    is_group_member = GroupMember.objects.filter(group=obj.group, user=self.request.user).exists()
                if not (is_owner or is_collaborator or is_group_member):
                    raise PermissionDenied("Você não tem permissão para visualizar esta coleção privada.")
            self.permission_classes = [permissions.AllowAny]
        elif self.action == 'create':
            self.permission_classes = [permissions.IsAuthenticated]
        elif self.action in ['update', 'partial_update', 'destroy', 'add_recipe_to_collection', 'remove_recipe_from_collection', 'list_collection_items']:
            self.permission_classes = [IsContentOwnerOrCollaborator]
        return super().get_permissions()

    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)

    def perform_update(self, serializer):
        serializer.save()

    @action(detail=True, methods=['post'], url_path='items/add')
    def add_recipe_to_collection(self, request, pk=None):
        collection = self.get_object()
        recipe_id = request.data.get('recipe_id')
        if not recipe_id: raise ValidationError({"recipe_id": "ID da receita é obrigatório."})
        try: recipe = Receita.objects.get(pk=recipe_id)
        except Receita.DoesNotExist: raise ValidationError({"recipe_id": "Receita não encontrada."})
        serializer = RecipeCollectionItemSerializer(data={'collection': collection.id, 'recipe': recipe.id}, context={'request': request, 'collection': collection})
        serializer.is_valid(raise_exception=True)
        item = serializer.save(collection=collection, recipe=recipe, added_by=request.user)
        return Response(RecipeCollectionItemSerializer(item, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['delete'], url_path='items/(?P<item_pk>[^/.]+)/remove')
    def remove_recipe_from_collection(self, request, pk=None, item_pk=None):
        collection = self.get_object()
        item = get_object_or_404(RecipeCollectionItem, pk=item_pk, collection=collection)
        is_owner = collection.creator == request.user
        is_collaborator = collection.is_collaborative and collection.collaborators.filter(pk=request.user.pk).exists()
        is_group_admin = False
        if collection.group:
            member = GroupMember.objects.filter(group=collection.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True
        if not (is_owner or is_collaborator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para remover receitas desta coleção.")
        item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['get'], url_path='items')
    def list_collection_items(self, request, pk=None):
        collection = self.get_object()
        items = collection.items.all().select_related('recipe__autor')
        serializer = RecipeCollectionItemSerializer(items, many=True, context={'request':request})
        return Response(serializer.data)


class ContestViewSet(viewsets.ModelViewSet):
    queryset = Contest.objects.all().with_full_details()
    serializer_class = ContestSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_permissions(self):
        if self.action in ['list', 'retrieve', 'submissions', 'prizes']:
            self.permission_classes = [permissions.AllowAny]
        elif self.action in ['create']:
            self.permission_classes = [permissions.IsAuthenticated]
        elif self.action in ['update', 'partial_update', 'destroy', 'finalize_contest']:
            self.permission_classes = [IsAuthorOrGroupAdmin]
        elif self.action in ['add_submission', 'toggle_vote']:
            self.permission_classes = [permissions.IsAuthenticated]
        return super().get_permissions()

    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)

    @action(detail=True, methods=['get'])
    def ranking(self, request, pk=None):
        contest = self.get_object()
        qs = ContestSubmission.objects.filter(contest=contest).annotate(
            votes_count=Count('votes')
        ).order_by('-votes_count', '-submission_date')
        page = self.paginate_queryset(qs)
        ser = ContestSubmissionSerializer(page or qs, many=True, context={'request': request})
        return self.get_paginated_response(ser.data) if page is not None else Response({'results': ser.data})

    @action(detail=True, methods=['post'], url_path='submissions/add')
    def add_submission(self, request, pk=None):
        contest = self.get_object()
        serializer = ContestSubmissionSerializer(data=request.data, context={'request': request, 'contest': contest})
        serializer.is_valid(raise_exception=True)
        submission = serializer.save(contest=contest, user=request.user)
        return Response(ContestSubmissionSerializer(submission, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'], url_path='submissions')
    def list_submissions(self, request, pk=None):
        contest = self.get_object()
        submissions = contest.submissions.all().with_full_details(user_instance=request.user)
        serializer = ContestSubmissionSerializer(submissions, many=True, context={'request':request})
        return Response(serializer.data)

    @action(detail=True, methods=['post'], url_path='submissions/(?P<submission_pk>[^/.]+)/toggle-vote')
    def toggle_vote(self, request, pk=None, submission_pk=None):
        contest = self.get_object()
        submission = get_object_or_404(ContestSubmission, pk=submission_pk, contest=contest)
        vote_serializer = ContestVoteSerializer(data={'submission': submission.id}, context={'request': request, 'submission': submission})
        vote_serializer.is_valid(raise_exception=True)
        existing_vote = ContestVote.objects.filter(submission=submission, user=request.user).first()
        if existing_vote:
            existing_vote.delete()
            return Response({"status": "Voto removido."}, status=status.HTTP_200_OK)
        else:
            vote_serializer.save(user=request.user, submission=submission)
            return Response({"status": "Voto adicionado."}, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='finalize')
    def finalize_contest(self, request, pk=None):
        contest = self.get_object()
        is_creator = contest.creator == request.user
        is_group_admin = False
        if contest.group:
            member = GroupMember.objects.filter(group=contest.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True
        if not (is_creator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para finalizar este concurso.")
        if contest.status != 'active':
            raise ValidationError({"detail": f"O concurso não pode ser finalizado. Status atual: {contest.get_status_display()}."}, code='contest_not_active')
        submissions = contest.submissions.all().annotate(votes_count=Count('votes')).order_by('-votes_count')
        winning_submission = submissions.first() if submissions.exists() else None
        with transaction.atomic():
            contest.status = 'finished'
            contest.winning_submission = winning_submission
            contest.save()
            if winning_submission:
                Notificacao.objects.create(
                    user=winning_submission.user,
                    sender=request.user,
                    type='contest_won',
                    content_type=ContentType.objects.get_for_model(Contest),
                    object_id=contest.id,
                    text=f"Parabéns! Você venceu o concurso '{contest.title}'!"
                )
        serializer = ContestSerializer(contest, context={'request':request})
        return Response(serializer.data, status=status.HTTP_200_OK)





from rest_framework.permissions import BasePermission

class IsContentOwnerOrCollaborator(BasePermission):
    """
    Acesso a objetos de MealPlan:
    - criador
    - colaborador (quando is_collaborative=True)
    - membro do grupo (qualquer papel); o controle fino (admin/creator) é aplicado nas actions que modificam.
    """
    def has_permission(self, request, view):
        # Para actions detail, DRF chamará has_object_permission depois.
        # Aqui, só exigimos autenticação.
        return request.user and request.user.is_authenticated

    def has_object_permission(self, request, view, obj):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if obj.creator_id == user.id:
            return True
        if getattr(obj, 'is_collaborative', False) and obj.collaborators.filter(pk=user.pk).exists():
            return True
        if getattr(obj, 'group_id', None):
            return GroupMember.objects.filter(group=obj.group_id, user=user).exists()
        return False




class MealPlanViewSet(viewsets.ModelViewSet):
    serializer_class = MealPlanSerializer
    permission_classes = [permissions.IsAuthenticated]  # padrão

    def get_queryset(self):
        """
        Sem planos públicos. Apenas:
        - criados por mim
        - em que sou colaborador (se colaborativo)
        - de grupos nos quais sou membro
        """
        base = MealPlan.objects.all().with_full_details()
        user = self.request.user

        if not user.is_authenticated:
            return base.none()

        # Marca se o usuário é membro do grupo do plano
        member_exists = GroupMember.objects.filter(
            user=user,
            group_id=OuterRef('group_id')
        )

        qs = (
            base
            .annotate(_is_member=Exists(member_exists))
            .filter(
                Q(creator=user) |
                Q(is_collaborative=True, collaborators=user) |
                Q(_is_member=True)
            )
            .distinct()
        )
        return qs

    def get_permissions(self):
        # NUNCA chame self.get_object() aqui!
        if getattr(self, 'action', None) in ('list', 'retrieve'):
            permission_classes = [AllowAny]  # ou IsAuthenticatedOrReadOnly, conforme sua regra
        elif self.action in ('create',):
            permission_classes = [IsAuthenticated]
        else:  # update/partial_update/destroy ou ações customizadas
            permission_classes = [IsAuthenticated, IsOwnerOrGroupAdmin]  # sua permission por objeto
        return [p() for p in permission_classes]

    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)

    def perform_update(self, serializer):
        serializer.save()

    def retrieve(self, request, *args, **kwargs):
        """
        Recupera sem acionar o DRF get_object() (evita check_object_permissions -> get_permissions em loop).
        Faz checagem manual de acesso.
        """
        obj = get_object_or_404(
            MealPlan.objects.all().with_full_details(),
            pk=kwargs.get(self.lookup_field, kwargs.get('pk'))
        )
        user = request.user
        if not user.is_authenticated:
            raise PermissionDenied("É necessário autenticação.")
        allowed = (
            (obj.creator_id == user.id) or
            (getattr(obj, 'is_collaborative', False) and obj.collaborators.filter(pk=user.pk).exists()) or
            (obj.group_id and GroupMember.objects.filter(group=obj.group_id, user=user).exists())
        )
        if not allowed:
            raise PermissionDenied("Você não tem permissão para visualizar este plano de refeição.")
        serializer = self.get_serializer(obj)
        return Response(serializer.data)

    @action(detail=True, methods=['delete'], url_path='recipes/(?P<recipe_in_plan_pk>[^/.]+)/remove')
    def remove_recipe_from_plan(self, request, pk=None, recipe_in_plan_pk=None):
        meal_plan = self.get_object()  # aqui pode usar get_object normalmente; permission é segura
        recipe_in_plan = get_object_or_404(MealPlanRecipe, pk=recipe_in_plan_pk, meal_plan=meal_plan)

        is_owner = (meal_plan.creator_id == request.user.id)
        is_collaborator = meal_plan.is_collaborative and meal_plan.collaborators.filter(pk=request.user.pk).exists()

        is_group_admin = False
        if meal_plan.group_id:
            member = GroupMember.objects.filter(group=meal_plan.group_id, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True

        if not (is_owner or is_collaborator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para remover receitas deste plano.")

        recipe_in_plan.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['get'], url_path='recipes')
    def list_recipes_in_plan(self, request, pk=None):
        meal_plan = self.get_object()
        recipes_in_plan = meal_plan.recipes_in_plan.all().select_related('recipe__autor')
        serializer = MealPlanRecipeSerializer(recipes_in_plan, many=True, context={'request': request})
        return Response(serializer.data)

    @action(detail=True, methods=['post'], url_path='generate-shopping-list')
    def generate_shopping_list_from_meal_plan(self, request, pk=None):
        meal_plan = self.get_object()

        is_owner = (meal_plan.creator_id == request.user.id)
        is_collaborator = meal_plan.is_collaborative and meal_plan.collaborators.filter(pk=request.user.pk).exists()

        is_group_admin = False
        if meal_plan.group_id:
            member = GroupMember.objects.filter(group=meal_plan.group_id, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True

        if not (is_owner or is_collaborator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para gerar listas de compras a partir deste plano.")

        if getattr(meal_plan, 'generated_shopping_list', None):
            raise ValidationError({"detail": "Já existe uma lista de compras gerada a partir deste plano."}, code='already_generated')

        try:
            with transaction.atomic():
                shopping_list = ShoppingList.objects.create(
                    name=f"Lista de Compras para {meal_plan.name}",
                    description=f"Gerada automaticamente do plano de refeições: '{meal_plan.name}'",
                    creator=meal_plan.creator or request.user,
                    group=meal_plan.group,
                    is_collaborative=meal_plan.is_collaborative,
                    from_meal_plan=meal_plan
                )
                shopping_list.collaborators.set(meal_plan.collaborators.all())

                ingredients_summary = {}
                for mpr in meal_plan.recipes_in_plan.all():
                    recipe = mpr.recipe
                    if recipe.ingredientes:
                        for line in recipe.ingredientes.split('\n'):
                            line = line.strip()
                            if not line:
                                continue
                            match = re.match(r'(\d+(\.\d+)?)\s*([a-zA-Z]+)\s+(.*)', line)
                            if match:
                                qty = float(match.group(1))
                                unit = match.group(3)
                                item_name = match.group(4)
                            else:
                                qty = None
                                unit = ''
                                item_name = line
                            if item_name not in ingredients_summary:
                                ingredients_summary[item_name] = {'quantity': qty, 'unit': unit}

                for item_name, details in ingredients_summary.items():
                    ShoppingListItem.objects.create(
                        shopping_list=shopping_list,
                        item_name=item_name,
                        quantity=details['quantity'],
                        unit=details['unit']
                    )

            serializer = ShoppingListSerializer(shopping_list, context={'request': request})
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        except Exception as e:
            logger.error(f"Erro ao gerar lista de compras do plano {meal_plan.id}: {e}", exc_info=True)
            return Response({"detail": "Não foi possível gerar a lista de compras a partir deste plano."},
                            status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            
            
class ShoppingListViewSet(viewsets.ModelViewSet):
    queryset = ShoppingList.objects.all().with_full_details()
    serializer_class = ShoppingListSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            obj = self.get_object()
            if not self.request.user.is_authenticated:
                raise PermissionDenied("Acesso a listas de compra restrito a usuários autenticados.")
            is_owner = obj.creator == self.request.user
            is_collaborator = obj.is_collaborative and obj.collaborators.filter(pk=self.request.user.pk).exists()
            is_group_member = False
            if obj.group:
                is_group_member = GroupMember.objects.filter(group=obj.group, user=self.request.user).exists()
            if not (is_owner or is_collaborator or is_group_member):
                raise PermissionDenied("Você não tem permissão para visualizar esta lista de compras.")
            self.permission_classes = [permissions.IsAuthenticated]
        elif self.action == 'create':
            self.permission_classes = [permissions.IsAuthenticated]
        elif self.action in ['update', 'partial_update', 'destroy', 'add_item', 'remove_item', 'mark_item_checked']:
            self.permission_classes = [IsContentOwnerOrCollaborator]
        return super().get_permissions()

    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)

    def perform_update(self, serializer):
        serializer.save()

    @action(detail=True, methods=['post'], url_path='items/add')
    def add_item(self, request, pk=None):
        shopping_list = self.get_object()
        serializer = ShoppingListItemSerializer(data=request.data, context={'request': request, 'shopping_list': shopping_list})
        serializer.is_valid(raise_exception=True)
        item = serializer.save(shopping_list=shopping_list)
        return Response(ShoppingListItemSerializer(item, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['delete'], url_path='items/(?P<item_pk>[^/.]+)/remove')
    def remove_item(self, request, pk=None, item_pk=None):
        shopping_list = self.get_object()
        item = get_object_or_404(ShoppingListItem, pk=item_pk, shopping_list=shopping_list)
        is_owner = shopping_list.creator == request.user
        is_collaborator = shopping_list.is_collaborative and shopping_list.collaborators.filter(pk=request.user.pk).exists()
        is_group_admin = False
        if shopping_list.group:
            member = GroupMember.objects.filter(group=shopping_list.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True
        if not (is_owner or is_collaborator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para remover itens desta lista de compras.")
        item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
    
    @action(detail=True, methods=['put', 'patch'], url_path='items/(?P<item_pk>[^/.]+)/mark-checked')
    def mark_item_checked(self, request, pk=None, item_pk=None):
        shopping_list = self.get_object()
        item = get_object_or_404(ShoppingListItem, pk=item_pk, shopping_list=shopping_list)
        is_checked = request.data.get('is_checked', not item.is_checked)
        is_owner = shopping_list.creator == request.user
        is_collaborator = shopping_list.is_collaborative and shopping_list.collaborators.filter(pk=request.user.pk).exists()
        is_group_admin = False
        if shopping_list.group:
            member = GroupMember.objects.filter(group=shopping_list.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True
        if not (is_owner or is_collaborator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para marcar itens nesta lista de compras.")
        item.is_checked = is_checked
        item.save(update_fields=['is_checked'])
        return Response(ShoppingListItemSerializer(item, context={'request':request}).data, status=status.HTTP_200_OK)


class PantryItemViewSet(viewsets.ModelViewSet):
    queryset = PantryItem.objects.all()
    serializer_class = PantryItemSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return self.queryset.filter(user=self.request.user)
    
    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def perform_update(self, serializer):
        if serializer.instance.user != self.request.user:
            raise PermissionDenied("Você não tem permissão para editar este item de despensa.")
        serializer.save()

    def perform_destroy(self, instance):
        if instance.user != self.request.user:
            raise PermissionDenied("Você não tem permissão para deletar este item de despensa.")
        instance.delete()


class SugestoesCulinariasViewSet(viewsets.ViewSet):
    permission_classes = [permissions.IsAuthenticated]

    @action(detail=False, methods=['get'], url_path='o-que-cozinhar')
    def o_que_cozinhar(self, request):
        user = request.user
        pantry_items = PantryItem.objects.filter(user=user).values_list('name', flat=True)
        pantry_items_lower = {item.lower() for item in pantry_items}
        
        max_missing = int(request.query_params.get('max_missing', 3))

        if not pantry_items_lower:
            return Response({"results": []})

        todas_receitas = Receita.objects.filter(is_hidden_by_moderator=False)
        sugestoes = []

        for receita in todas_receitas:
            if not receita.ingredientes_structured:
                continue

            ingredientes_receita = {ing.get('nome', '').lower() for ing in receita.ingredientes_structured}
            ingredientes_em_comum = pantry_items_lower.intersection(ingredientes_receita)
            ingredientes_em_falta = list(ingredientes_receita - pantry_items_lower)

            percentagem_compatibilidade = (len(ingredientes_em_comum) / len(ingredientes_receita)) * 100
            
            if percentagem_compatibilidade >= 60 and len(ingredientes_em_falta) <= max_missing:
                sugestao = {
                    "receita": ReceitaSerializer(receita, context={'request': request}).data,
                    "ingredientes_em_falta": ingredientes_em_falta,
                    "percentagem_compatibilidade": round(percentagem_compatibilidade)
                }
                sugestoes.append(sugestao)
        
        sugestoes.sort(key=lambda x: (x['percentagem_compatibilidade'], -len(x['ingredientes_em_falta'])), reverse=True)

        return Response({"results": sugestoes[:10]})


class MarketplaceVendorsSearchView(generics.ListAPIView):
    queryset = LocalVendor.objects.filter(is_active=True).with_full_details()
    serializer_class = LocalVendorSerializer
    permission_classes = [permissions.AllowAny]
    filter_backends = [filters.SearchFilter]
    search_fields = ['name', 'description', 'address', 'products__name', 'products__category']

    
    def get_queryset(self):
        qs = super().get_queryset()
        # permitir ver "meus" vendors mesmo se is_active=False
        mine = self.request.query_params.get('mine')
        if mine in ('1', 'true', 'True'):
            if self.request.user and self.request.user.is_authenticated:
                return LocalVendor.objects.filter(user=self.request.user)
            return LocalVendor.objects.none()
        return qs

    @action(detail=False, methods=['get'], url_path='me', permission_classes=[IsAuthenticated])
    def me(self, request):
        obj = LocalVendor.objects.filter(user=request.user).first()
        if not obj:
            return Response({"detail": "No LocalVendor matches the given query."}, status=404)
        return Response(self.get_serializer(obj).data)

    # compat: some o 404 em /estabelecimentos/<id>/reviews/
    @action(detail=True, methods=['get'], url_path='reviews')
    def reviews(self, request, pk=None):
        # Devolvendo vazio por compatibilidade; ajuste se tiver modelo de reviews
        return Response({"count": 0, "results": []})


class LeaderboardViewSet(viewsets.ViewSet):
    permission_classes = [permissions.AllowAny]

    @action(detail=False, methods=['get'], url_path='exploradores-locais')
    def exploradores_locais(self, request):
        cidade = request.query_params.get('cidade', None)
        check_ins = Publicacao.objects.filter(estabelecimento__isnull=False)
        if cidade:
            check_ins = check_ins.filter(estabelecimento__address__icontains=cidade)
        ranking_data = check_ins.values(
            'autor'
        ).annotate(
            check_in_count=Count('id')
        ).order_by(
            '-check_in_count'
        )
        user_ids = [data['autor'] for data in ranking_data if data['autor'] is not None]
        users = CustomUser.objects.filter(id__in=user_ids).with_full_details()
        user_map = {user.id: user for user in users}
        response_data = []
        for data in ranking_data:
            if data['autor'] in user_map:
                user_obj = user_map[data['autor']]
                user_serializer = PerfilCompletoUsuarioSerializer(user_obj, context={'request': request}, fields=['id', 'username', 'nome_completo', 'perfil'])
                response_data.append({
                    'user': user_serializer.data,
                    'check_in_count': data['check_in_count']
                })
        return Response(response_data[:20])



class AvaliacaoProdutoViewSet(viewsets.ModelViewSet):
    serializer_class = AvaliacaoProdutoSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]
    
    def get_queryset(self):
        produto_pk = self.kwargs.get('produto_pk')
        if produto_pk:
            return AvaliacaoProduto.objects.filter(produto__pk=produto_pk).select_related('user__perfilusuario')
        return AvaliacaoProduto.objects.none()

    def perform_create(self, serializer):
        produto_pk = self.kwargs.get('produto_pk')
        produto = get_object_or_404(VendorProduct, pk=produto_pk)
        
        avaliacao = serializer.save(produto=produto, user=self.request.user)
        
        # Otimiza o cálculo da média de avaliações após a criação
        produto.total_reviews = F('total_reviews') + 1
        produto.average_rating = (F('average_rating') * (F('total_reviews') - 1) + avaliacao.rating) / F('total_reviews')
        produto.save(update_fields=['total_reviews', 'average_rating'])




class LocalVendorViewSet(viewsets.ModelViewSet):
    queryset = LocalVendor.objects.filter(is_active=True).with_full_details()
    ordering_fields = ['name', 'trust_score', 'distance_km']
    permission_classes = [IsAuthenticatedOrReadOnly]

    # -------- util interno para detectar campo de dono (owner vs user)
    def _owner_field(self):
        model_fields = {f.name for f in LocalVendor._meta.get_fields()}
        return 'owner' if 'owner' in model_fields else 'user'

    def _owner_filter_kwargs(self, request):
        return {self._owner_field(): request.user}

def get_queryset(self):
    qs = super().get_queryset()

    # raio/geolocalização
    lat = self.request.query_params.get('lat')
    lon = self.request.query_params.get('lon')
    radius = self.request.query_params.get('radius_km')
    if lat and lon and radius:
        try:
            user_location = Point(float(lon), float(lat), srid=4326)
            qs = qs.annotate(distance_km=Distance('location', user_location) / 1000)\
                   .filter(location__distance_lte=(user_location, D(km=float(radius))))\
                   .order_by('distance_km')
        except (ValueError, TypeError):
            pass

    # ✅ permitir o próprio utilizador ver o seu vendor mesmo que is_active=False
    mine = self.request.query_params.get('mine')
    if mine in ('1', 'true', 'True'):
        if self.request.user and self.request.user.is_authenticated:
            return LocalVendor.objects.filter(user=self.request.user)
        return LocalVendor.objects.none()

    return qs

@action(detail=False, methods=['get'], url_path='me', permission_classes=[IsAuthenticated])
def me(self, request):
    obj = LocalVendor.objects.filter(user=request.user).first()
    if not obj:
        return Response({"detail": "No LocalVendor matches the given query."}, status=404)
    return Response(self.get_serializer(obj).data)

def perform_create(self, serializer):
    # retorna 400 se já existir vendor para este usuário
    if LocalVendor.objects.filter(user=self.request.user).exists():
        raise ValidationError({"detail": "Você já possui um perfil de vendedor."})
    serializer.save(user=self.request.user)
    

class VendorProductViewSet(viewsets.ModelViewSet):
    queryset = VendorProduct.objects.filter(is_available=True)
    serializer_class = VendorProductSerializer
    permission_classes = [IsOwnerOrReadOnlyForBusiness]
    filter_backends = [filters.SearchFilter]
    search_fields = ['name', 'description', 'tags']
    
def get_queryset(self):
    qs = super().get_queryset()
    vendor_pk = self.kwargs.get('vendor_pk')
    if vendor_pk:
        qs = qs.filter(vendor_id=vendor_pk)
    return qs

def perform_create(self, serializer):
    vendor = get_object_or_404(LocalVendor, pk=self.kwargs['vendor_pk'])
    owner = getattr(vendor, 'owner', None) or getattr(vendor, 'user', None)
    if not (self.request.user.is_staff or owner == self.request.user):
        raise PermissionDenied("Você não pode criar produtos para este vendedor.")
    serializer.save(vendor=vendor)


        
        
        
class EstablishmentGeoSearchView(GeoSearchBaseView):
    serializer_class = EstabelecimentoSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = StandardResultsSetPagination

    def get_queryset(self):
        queryset = Estabelecimento.objects.filter(location__isnull=False).with_full_details(user_instance=self.request.user)
        filter_type, geo_filter_data = self.get_geo_filter_params()
        if filter_type:
            queryset = self.filter_queryset_by_geo(queryset, filter_type, geo_filter_data, location_field_name='location')
        return queryset.distinct()


class GroupEventGeoSearchView(GeoSearchBaseView):
    queryset = GroupEvent.objects.filter(event_point__isnull=False).with_full_details()
    serializer_class = GroupEventSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = StandardResultsSetPagination

    def get_queryset(self):
        queryset = super().get_queryset()
        filter_type, geo_filter_data = self.get_geo_filter_params()
        if filter_type:
            queryset = self.filter_queryset_by_geo(queryset, filter_type, geo_filter_data, location_field_name='event_point')
        title = self.request.query_params.get('q')
        if title:
            queryset = queryset.filter(Q(title__icontains=title) | Q(description__icontains=title) | Q(location__icontains=title))
        group_id = self.request.query_params.get('group_id')
        if group_id:
            queryset = queryset.filter(group__id=group_id)
        queryset = queryset.filter(end_time__gte=timezone.now())
        if not self.request.user.is_authenticated:
            queryset = queryset.filter(group__is_private=False)
        else:
            queryset = queryset.filter(
                Q(group__is_private=False) |
                Q(group__group_members__user=self.request.user)
            ).distinct()
        return queryset.distinct()



class AvaliacaoEstabelecimentoViewSet(viewsets.ModelViewSet):
    serializer_class = AvaliacaoEstabelecimentoSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        establishment_pk = self.kwargs.get('establishment_pk')
        if establishment_pk:
            return AvaliacaoEstabelecimento.objects.filter(estabelecimento__pk=establishment_pk).with_full_details(user_instance=self.request.user)
        return AvaliacaoEstabelecimento.objects.none()
  
    def get_permissions(self):
        if self.action in ['create']:
            self.permission_classes = [permissions.IsAuthenticated]
        elif self.action in ['update', 'partial_update', 'destroy']:
            self.permission_classes = [IsAuthorOrReadOnly]
        elif self.action in ['list', 'retrieve']:
            self.permission_classes = [permissions.AllowAny]
        return super().get_permissions()
    
    def perform_create(self, serializer):
        establishment_pk = self.kwargs.get('establishment_pk')
        establishment = get_object_or_404(Estabelecimento, pk=establishment_pk)
        serializer.save(estabelecimento=establishment, user=self.request.user)

    def perform_update(self, serializer):
        serializer.save()

    def perform_destroy(self, instance):
        instance.delete()

class MenuItemViewSet(viewsets.ModelViewSet):
    queryset = MenuItem.objects.all()
    serializer_class = MenuItemSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        establishment_pk = self.kwargs.get('establishment_pk')
        if establishment_pk:
            return self.queryset.filter(estabelecimento__pk=establishment_pk)
        return MenuItem.objects.none()

    def get_permissions(self):
        if self.action in ['create']:
            self.permission_classes = [permissions.IsAuthenticated, IsOwnerOrReadOnlyForBusiness]
        elif self.action in ['update', 'partial_update', 'destroy']:
            self.permission_classes = [IsOwnerOrReadOnlyForBusiness]
        elif self.action in ['list', 'retrieve']:
            self.permission_classes = [permissions.AllowAny]
        return super().get_permissions()

    def perform_create(self, serializer):
        establishment_pk = self.kwargs.get('establishment_pk')
        establishment = get_object_or_404(Estabelecimento, pk=establishment_pk)
        serializer.save(estabelecimento=establishment)

    def perform_update(self, serializer):
        serializer.save()

    def perform_destroy(self, instance):
        instance.delete()


class PromotionViewSet(viewsets.ModelViewSet):
    queryset = Promotion.objects.all()
    serializer_class = PromotionSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        establishment_pk = self.kwargs.get('establishment_pk')
        if establishment_pk:
            return self.queryset.filter(estabelecimento__pk=establishment_pk)
        return Promotion.objects.none()
    
    def get_permissions(self):
        if self.action in ['create']:
            self.permission_classes = [permissions.IsAuthenticated, IsOwnerOrReadOnlyForBusiness]
        elif self.action in ['update', 'partial_update', 'destroy']:
            self.permission_classes = [IsOwnerOrReadOnlyForBusiness]
        elif self.action in ['list', 'retrieve']:
            self.permission_classes = [permissions.AllowAny]
        return super().get_permissions()

    def perform_create(self, serializer):
        establishment_pk = self.kwargs.get('establishment_pk')
        establishment = get_object_or_404(Estabelecimento, pk=establishment_pk)
        serializer.save(estabelecimento=establishment)

    def perform_update(self, serializer):
        serializer.save()

    def perform_destroy(self, instance):
        instance.delete()


class ContentTypeListAPIView(generics.ListAPIView):
    queryset = ContentType.objects.filter(app_label__in=['receitas'])
    serializer_class = serializers.ModelSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = None

    def get_serializer_class(self):
        class ContentTypeSerializer(serializers.ModelSerializer):
            class Meta:
                model = ContentType
                fields = ['id', 'app_label', 'model']
        return ContentTypeSerializer






class AdoroViewSet(viewsets.ModelViewSet):
    queryset = Adoro.objects.all()
    serializer_class = AdoroSerializer
    permission_classes = [IsAuthenticated]

    @action(detail=False, methods=['post'], url_path=r'toggle')
    def toggle_like(self, request):
        content_type_id = request.data.get('content_type')
        object_id = request.data.get('object_id')

        if not content_type_id or not object_id:
            raise ValidationError({"detail": "content_type e object_id são obrigatórios."})

        try:
            content_type = ContentType.objects.get_for_id(content_type_id)
        except ContentType.DoesNotExist:
            raise ValidationError({"content_type": "Tipo de conteúdo inválido."})

        like_instance = Adoro.objects.filter(
            utilizador=request.user,
            content_type=content_type,
            object_id=object_id
        ).first()

        if like_instance:
            like_instance.delete()
            return Response({"status": "like removido"}, status=status.HTTP_200_OK)
        else:
            Adoro.objects.create(
                utilizador=request.user,
                content_type=content_type,
                object_id=object_id
            )
            return Response({"status": "like adicionado"}, status=status.HTTP_201_CREATED)


class FavoritoViewSet(viewsets.ModelViewSet):
    queryset = Favorito.objects.all()
    serializer_class = FavoritoSerializer
    permission_classes = [IsAuthenticated]

    @action(detail=False, methods=['post'], url_path=r'toggle-favorite')
    def toggle_favorite(self, request):
        content_type_id = request.data.get('content_type')
        object_id = request.data.get('object_id')
        if not content_type_id or object_id is None:
            raise ValidationError({"detail": "content_type e object_id são obrigatórios."})

        try:
            content_type = ContentType.objects.get_for_id(content_type_id)
        except ContentType.DoesNotExist:
            raise ValidationError({"content_type": "Tipo de conteúdo inválido."})

        fav = Favorito.objects.filter(
            utilizador=request.user,
            content_type=content_type,
            object_id=object_id
        ).first()

        if fav:
            fav.delete()
            favorited = False
        else:
            Favorito.objects.create(
                utilizador=request.user,
                content_type=content_type,
                object_id=object_id
            )
            favorited = True

        total = Favorito.objects.filter(content_type=content_type, object_id=object_id).count()
        return Response({
            "ok": True,
            "action": "added" if favorited else "removed",
            "has_current_user_favorited": favorited,
            "favorites_count": total,
            "content_type": int(content_type_id),
            "object_id": int(object_id),
        }, status=status.HTTP_200_OK)


class ReacaoCulinariaViewSet(viewsets.ModelViewSet):
    queryset = ReacaoCulinaria.objects.all()
    serializer_class = ReacaoCulinariaSerializer
    permission_classes = [IsAuthenticated]

    @action(detail=False, methods=['post'], url_path=r'toggle-reaction')
    def toggle_reaction(self, request):
        content_type_id = request.data.get('content_type')
        object_id = request.data.get('object_id')
        new_reaction_type = request.data.get('tipo_reacao')

        if not content_type_id or not object_id or not new_reaction_type:
            raise ValidationError({"detail": "content_type, object_id e tipo_reacao são obrigatórios."})

        try:
            content_type = ContentType.objects.get_for_id(content_type_id)
        except ContentType.DoesNotExist:
            raise ValidationError({"content_type": "Tipo de conteúdo inválido."})

        existing_reaction = ReacaoCulinaria.objects.filter(
            user=request.user,
            content_type=content_type,
            object_id=object_id
        ).first()

        if existing_reaction:
            if existing_reaction.tipo_reacao == new_reaction_type:
                existing_reaction.delete()
                return Response({"status": "reação removida"}, status=status.HTTP_200_OK)
            else:
                existing_reaction.tipo_reacao = new_reaction_type
                existing_reaction.save()
                return Response({"status": "reação atualizada"}, status=status.HTTP_200_OK)
        else:
            ReacaoCulinaria.objects.create(
                user=request.user,
                content_type=content_type,
                object_id=object_id,
                tipo_reacao=new_reaction_type
            )
            return Response({"status": "reação adicionada"}, status=status.HTTP_201_CREATED)


class RecipeInteractionViewSet(viewsets.ModelViewSet):
    queryset = RecipeInteraction.objects.all()
    serializer_class = RecipeInteractionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        if self.request.user.is_superuser:
            return self.queryset
        return self.queryset.filter(user=self.request.user)
    
    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def perform_update(self, serializer):
        raise MethodNotAllowed('PUT', 'PATCH')

    def perform_destroy(self, instance):
        if instance.user != self.request.user:
            raise PermissionDenied("Você não tem permissão para deletar esta interação.")
        instance.delete()








# NOVO: View para listar todos os ContentTypes
class ContentTypeListAPIView(generics.ListAPIView):
    queryset = ContentType.objects.all()
    # serializer_class = ContentTypeSerializer # Você precisa definir este serializer
    # Se você não quer criar um Serializer para isso, pode usar um Serializer dinâmico.
    # Por simplicidade, você pode definir um Serializer simples na mão.
    class ContentTypeSerializer(serializers.ModelSerializer):
        class Meta:
            model = ContentType
            fields = ['id', 'app_label', 'model']

    serializer_class = ContentTypeSerializer



class GrupoViewSet(viewsets.ModelViewSet):
    """
    Comunidades / Grupos (NÃO é chat).
    """
    queryset = Grupo.objects.all()
    serializer_class = GrupoSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]
    pagination_class = StandardResultsSetPagination

    def get_queryset(self):
        user = self.request.user
        # Otimiza a consulta para evitar N+1 queries, prefetcha os membros do grupo e a filiação do usuário atual.
        queryset = Grupo.objects.all().with_full_details()

        # Garante que o queryset inicial já respeita a privacidade do grupo
        if not user.is_authenticated:
            return queryset.filter(is_private=False)
        else:
            return queryset.filter(
                Q(is_private=False) | Q(group_members__user=user)
            ).distinct()

    def get_permissions(self):
        if self.action in ['update', 'partial_update', 'destroy',
                           'add_member', 'remove_member', 'update_member_role',
                           'process_join_request', 'create_event', 'update_event',
                           'delete_event', 'join_leave_event', 'generate_invite_link']:
            return [IsAuthenticated(), IsAuthorOrGroupAdmin()]
        
        if self.action in ['retrieve', 'meal_plans', 'shopping_lists', 'eventos_proximos']:
            return [IsMemberOrPublicReadOnly()]
            
        return [IsAuthenticatedOrReadOnly()]

    def perform_create(self, serializer):
        """
        Cria o grupo. O GroupMember do criador será criado por um signal.
        """
        try:
            serializer.save(creator=self.request.user)
        except IntegrityError as e:
            raise ValidationError({'detail': 'Falha ao criar o grupo.', 'db_error': str(e)})

    @action(detail=True, methods=['get'], url_path='meal-plans')
    def meal_plans(self, request, pk=None):
        group = self.get_object()
        qs = MealPlan.objects.filter(group=group).with_full_details(user_instance=request.user)
        page = self.paginate_queryset(qs)
        if page is not None:
            ser = MealPlanSerializer(page, many=True, context={'request': request})
            return self.get_paginated_response(ser.data)
        ser = MealPlanSerializer(qs, many=True, context={'request': request})
        return Response(ser.data)

    @action(detail=True, methods=['get'], url_path='shopping-lists')
    def shopping_lists(self, request, pk=None):
        group = self.get_object()
        qs = ShoppingList.objects.filter(group=group).with_full_details(user_instance=request.user)
        page = self.paginate_queryset(qs)
        if page is not None:
            ser = ShoppingListSerializer(page, many=True, context={'request': request})
            return self.get_paginated_response(ser.data)
        ser = ShoppingListSerializer(qs, many=True, context={'request': request})
        return Response(ser.data)

    @action(detail=False, methods=['get'], url_path='eventos-proximos')
    def eventos_proximos(self, request):
        user = request.user
        try:
            user_location = user.perfilusuario.current_location
            if not user_location:
                return Response({"detail": "Localização do usuário não definida."},
                                status=status.HTTP_400_BAD_REQUEST)
        except PerfilUsuario.DoesNotExist:
            return Response({"detail": "Perfil do usuário não encontrado."},
                            status=status.HTTP_400_BAD_REQUEST)
        qs = (GroupEvent.objects
              .filter(end_time__gte=timezone.now(), event_point__isnull=False)
              .annotate(distance=Distance('event_point', user_location))
              .filter(distance__lte=D(km=25))
              .order_by('distance')
              .with_full_details(user_instance=request.user)[:10])
        ser = GroupEventSerializer(qs, many=True, context={'request': request})
        return Response(ser.data)

    @action(detail=True, methods=['post'], url_path='members/add')
    def add_member(self, request, pk=None):
        group = self.get_object()
        user_id = request.data.get('user_id')
        role = request.data.get('role', 'member')
        if not user_id:
            raise ValidationError({"user_id": "ID do usuário é obrigatório."})
        try:
            user_to_add = User.objects.get(pk=user_id)
        except User.DoesNotExist:
            raise ValidationError({"user_id": "Usuário não encontrado."})
        requester = GroupMember.objects.filter(group=group, user=request.user).first()
        is_requesting_admin = requester and requester.role in ['creator', 'admin']
        if group.is_private and not is_requesting_admin:
            raise PermissionDenied("Apenas administradores ou o criador podem adicionar membros a este grupo privado.")
        if not group.is_private and user_to_add != request.user and not is_requesting_admin:
            raise PermissionDenied("Apenas administradores ou o criador podem adicionar outros membros a este grupo público.")
        if GroupMember.objects.filter(group=group, user=user_to_add).exists():
            return Response({"detail": "Este usuário já é membro deste grupo."},
                            status=status.HTTP_409_CONFLICT)
        if role == 'creator' and user_to_add != group.creator:
            raise ValidationError({"role": "O papel 'creator' só pode ser atribuído ao criador do grupo."})
        if role == 'admin' and not is_requesting_admin:
            raise PermissionDenied("Você não tem permissão para adicionar outro administrador.")
        with transaction.atomic():
            GroupMember.objects.create(group=group, user=user_to_add, role=role)
            Notificacao.objects.create(
                user=user_to_add,
                sender=request.user,
                type='group_new_member',
                content_type=ContentType.objects.get_for_model(group),
                object_id=group.id,
                text=f"Você foi adicionado ao grupo '{group.name}' por {request.user.username}."
            )
        group.refresh_from_db()
        return Response(self.get_serializer(group).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='members/(?P<member_pk>[^/.]+)/remove')
    def remove_member(self, request, pk=None, member_pk=None):
        group = self.get_object()
        try:
            member_user = User.objects.get(pk=member_pk)
        except User.DoesNotExist:
            raise ValidationError({"member_pk": "Membro não encontrado."})
        is_self = (request.user == member_user)
        requester = GroupMember.objects.filter(group=group, user=request.user).first()
        is_requesting_admin = requester and requester.role in ['creator', 'admin']
        member_obj = GroupMember.objects.filter(group=group, user=member_user).first()
        if not member_obj:
            raise ValidationError({"member_pk": "Este usuário não é membro deste grupo."}, code='not_member')
        if not is_self:
            if not is_requesting_admin:
                raise PermissionDenied("Você não tem permissão para remover este membro.")
            if member_obj.role == 'creator':
                raise PermissionDenied("Não é possível remover o criador do grupo.")
            if member_obj.role == 'admin' and requester.role == 'admin' and group.creator != request.user:
                raise PermissionDenied("Apenas o criador pode remover outros administradores.")
        if is_self and member_obj.role == 'creator' and group.group_members.count() > 1:
            raise ValidationError({"detail": "O criador não pode sair se houver outros membros. "
                                             "Transfira a propriedade ou exclua o grupo."},
                                  code='creator_cannot_leave')
        with transaction.atomic():
            member_obj.delete()
            Notificacao.objects.create(
                user=member_user,
                sender=None if is_self else request.user,
                type='group_member_removed',
                content_type=ContentType.objects.get_for_model(group),
                object_id=group.id,
                text=("Você saiu do grupo '{0}'.".format(group.name) if is_self
                      else "Você foi removido(a) do grupo '{0}'.".format(group.name))
            )
        group.refresh_from_db()
        return Response(self.get_serializer(group).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='members/(?P<member_pk>[^/.]+)/role')
    def update_member_role(self, request, pk=None, member_pk=None):
        group = self.get_object()
        try:
            member_user = User.objects.get(pk=member_pk)
        except User.DoesNotExist:
            raise ValidationError({"member_pk": "Membro não encontrado."})
        new_role = request.data.get('role')
        if new_role not in ['member', 'admin']:
            raise ValidationError({"role": "Papel inválido. Escolha 'member' ou 'admin'."})
        requester = GroupMember.objects.filter(group=group, user=request.user).first()
        target = GroupMember.objects.filter(group=group, user=member_user).first()
        if not requester or not target:
            raise PermissionDenied("Você ou o usuário alvo não são membros deste grupo.")
        if requester.role not in ['creator', 'admin'] and new_role != 'member':
            raise PermissionDenied("Apenas administradores ou o criador podem alterar papéis.")
        if target.role == 'creator' and new_role != 'creator':
            raise PermissionDenied("O papel do criador não pode ser alterado por esta via.")
        if target.role == 'admin' and new_role == 'member' and requester.role == 'admin' and group.creator != request.user:
            raise PermissionDenied("Apenas o criador pode rebaixar outros administradores.")
        target.role = new_role
        target.save(update_fields=['role'])
        Notificacao.objects.create(
            user=member_user,
            sender=request.user,
            type='group_admin_change',
            content_type=ContentType.objects.get_for_model(group),
            object_id=group.id,
            text=f"Seu papel no grupo '{group.name}' foi alterado para '{new_role}'."
        )
        return Response(self.get_serializer(group).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='send-join-request')
    def send_join_request(self, request, pk=None):
        group = self.get_object()
        if not group.is_private:
            raise ValidationError({"detail": "Este grupo não é privado. Não é necessário enviar solicitação."},
                                  code='not_private_group')
        serializer = GroupMembershipRequestSerializer(data={'group': group.id, 'user': request.user.id},
                                              context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save(group=group, user=request.user)
        for m in GroupMember.objects.filter(group=group, role__in=['creator', 'admin']):
            if m.user != request.user:
                Notificacao.objects.create(
                    user=m.user,
                    sender=request.user,
                    type='group_join_request',
                    content_type=ContentType.objects.get_for_model(group),
                    object_id=group.id,
                    text=f"{request.user.username} solicitou adesão ao grupo '{group.name}'."
                )
        return Response({"status": "Solicitação de adesão enviada."}, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'], url_path='requests')
    def fetch_membership_requests(self, request, pk=None):
        group = self.get_object()
        requester = GroupMember.objects.filter(group=group, user=request.user).first()
        if not requester or requester.role not in ['creator', 'admin']:
            raise PermissionDenied("Você não tem permissão para ver as solicitações de adesão deste grupo.")
        qs = group.membership_requests.filter(is_approved=False, is_rejected=False)
        return Response(GroupMembershipRequestSerializer(qs, many=True, context={'request': request}).data)

    @action(detail=True, methods=['post'], url_path='requests/(?P<request_pk>[^/.]+)/process')
    def process_join_request(self, request, pk=None, request_pk=None):
        group = self.get_object()
        req_obj = get_object_or_404(group.membership_requests, pk=request_pk)
        action_type = request.data.get('action')
        if action_type not in ['approve', 'reject']:
            raise ValidationError({"action": "A ação deve ser 'approve' ou 'reject'."})
        requester = GroupMember.objects.filter(group=group, user=request.user).first()
        if not requester or requester.role not in ['creator', 'admin']:
            raise PermissionDenied("Você não tem permissão para processar solicitações de adesão.")
        if req_obj.is_approved or req_obj.is_rejected:
            return Response({"detail": "Esta solicitação já foi processada."}, status=status.HTTP_409_CONFLICT)
        with transaction.atomic():
            req_obj.processed_by = request.user
            req_obj.processed_at = timezone.now()
            if action_type == 'approve':
                req_obj.is_approved = True
                GroupMember.objects.get_or_create(group=group, user=req_obj.user, defaults={'role': 'member'})
                Notificacao.objects.create(
                    user=req_obj.user,
                    sender=request.user,
                    type='group_request_approved',
                    content_type=ContentType.objects.get_for_model(group),
                    object_id=group.id,
                    text=f"Sua solicitação para entrar no grupo '{group.name}' foi aprovada!"
                )
            else:
                req_obj.is_rejected = True
                Notificacao.objects.create(
                    user=req_obj.user,
                    sender=request.user,
                    type='group_request_rejected',
                    content_type=ContentType.objects.get_for_model(group),
                    object_id=group.id,
                    text=f"Sua solicitação para entrar no grupo '{group.name}' foi rejeitada."
                )
            req_obj.save()
        group.refresh_from_db()
        return Response(self.get_serializer(group).data, status=status.HTTP_200_OK)


class EstabelecimentoViewSet(viewsets.ModelViewSet):
    serializer_class = EstabelecimentoSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        queryset = Estabelecimento.objects.all().with_full_details(user_instance=self.request.user)
        establishment_type = self.request.query_params.get('establishment_type')
        if establishment_type:
            queryset = queryset.filter(establishment_type=establishment_type.upper())
        
        # A linha abaixo causou o erro. O modelo Estabelecimento não tem o campo 'is_hidden_by_moderator'.
        # Esta linha foi removida para corrigir o bug.
        # queryset = queryset.filter(is_hidden_by_moderator=False)
        return queryset.annotate(
            average_rating=Avg('avaliacoes__rating'),
            total_reviews=Count('avaliacoes', distinct=True)
        )

    def perform_create(self, serializer):
        serializer.save()

    def perform_update(self, serializer):
        serializer.save()

    @action(detail=True, methods=['post'], url_path='reviews/add')
    def add_review(self, request, pk=None):
        establishment = self.get_object()
        serializer = AvaliacaoEstabelecimentoSerializer(data=request.data, context={'request': request, 'view': self, 'establishment': establishment})
        serializer.is_valid(raise_exception=True)
        review = serializer.save(estabelecimento=establishment, user=request.user)
        return Response(AvaliacaoEstabelecimentoSerializer(review, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['get'], url_path='perto-de-mim')
    def perto_de_mim(self, request):
        user = request.user
        
        try:
            user_location = user.perfilusuario.current_location
            if not user_location:
                return Response({"detail": "Localização do usuário não definida."}, status=status.HTTP_400_BAD_REQUEST)
        except PerfilUsuario.DoesNotExist:
            return Response({"detail": "Perfil do usuário não encontrado."}, status=status.HTTP_400_BAD_REQUEST)

        queryset = Estabelecimento.objects.filter(
            location__isnull=False
        ).annotate(
            distance=Distance('location', user_location)
        ).order_by('distance')[:5]

        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)
    
    @action(detail=True, methods=['put', 'patch'], url_path='reviews/(?P<review_pk>[^/.]+)')
    def update_review(self, request, pk=None, review_pk=None):
        establishment = self.get_object()
        review = get_object_or_404(AvaliacaoEstabelecimento, pk=review_pk, estabelecimento=establishment)
        
        if review.user != request.user:
            raise PermissionDenied("Você não tem permissão para editar esta avaliação.")
        
        serializer = AvaliacaoEstabelecimentoSerializer(review, data=request.data, partial=True, context={'request': request, 'view': self, 'establishment': establishment})
        serializer.is_valid(raise_exception=True)
        updated_review = serializer.save()
        return Response(AvaliacaoEstabelecimentoSerializer(updated_review, context={'request':request}).data)

    @action(detail=True, methods=['delete'], url_path='reviews/(?P<review_pk>[^/.]+)')
    def delete_review(self, request, pk=None, review_pk=None):
        establishment = self.get_object()
        review = get_object_or_404(AvaliacaoEstabelecimento, pk=review_pk, estabelecimento=establishment)
        
        if review.user != request.user:
            raise PermissionDenied("Você não tem permissão para deletar esta avaliação.")
        
        review.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['get'], url_path='reviews')
    def reviews(self, request, pk=None):
        establishment = self.get_object()
        reviews = establishment.avaliacoes.all().with_full_details(user_instance=request.user)
        serializer = AvaliacaoEstabelecimentoSerializer(reviews, many=True, context={'request':request})
        return Response(serializer.data)

    @action(detail=True, methods=['post'], url_path='menu-items/add')
    def add_menu_item(self, request, pk=None):
        establishment = self.get_object()
        if establishment.user != request.user:
            raise PermissionDenied("Você não tem permissão para adicionar itens de menu a este estabelecimento.")
        
        serializer = MenuItemSerializer(data=request.data, context={'request': request, 'establishment': establishment})
        serializer.is_valid(raise_exception=True)
        menu_item = serializer.save(estabelecimento=establishment)
        return Response(MenuItemSerializer(menu_item, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['put', 'patch'], url_path='menu-items/(?P<menu_item_pk>[^/.]+)')
    def update_menu_item(self, request, pk=None, menu_item_pk=None):
        establishment = self.get_object()
        menu_item = get_object_or_404(MenuItem, pk=menu_item_pk, estabelecimento=establishment)
        
        if establishment.user != request.user:
            raise PermissionDenied("Você não tem permissão para editar itens de menu deste estabelecimento.")
        
        serializer = MenuItemSerializer(menu_item, data=request.data, partial=True, context={'request': request, 'establishment': establishment})
        serializer.is_valid(raise_exception=True)
        updated_menu_item = serializer.save()
        return Response(MenuItemSerializer(updated_menu_item, context={'request':request}).data)

    @action(detail=True, methods=['delete'], url_path='menu-items/(?P<menu_item_pk>[^/.]+)')
    def delete_menu_item(self, request, pk=None, menu_item_pk=None):
        establishment = self.get_object()
        menu_item = get_object_or_404(MenuItem, pk=menu_item_pk, estabelecimento=establishment)
        
        if establishment.user != request.user:
            raise PermissionDenied("Você não tem permissão para deletar itens de menu deste estabelecimento.")
        
        menu_item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['get'], url_path='menu-items')
    def menu_items(self, request, pk=None):
        establishment = self.get_object()
        menu_items = establishment.menu_items.all()
        serializer = MenuItemSerializer(menu_items, many=True, context={'request':request})
        return Response(serializer.data)


    @action(detail=True, methods=['post'], url_path='promotions/add')
    def add_promotion(self, request, pk=None):
        establishment = self.get_object()
        if establishment.user != request.user:
            raise PermissionDenied("Você não tem permissão para adicionar promoções a este estabelecimento.")
        
        serializer = PromotionSerializer(data=request.data, context={'request': request, 'establishment': establishment})
        serializer.is_valid(raise_exception=True)
        promotion = serializer.save(estabelecimento=establishment)
        return Response(PromotionSerializer(promotion, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['put', 'patch'], url_path='promotions/(?P<promotion_pk>[^/.]+)')
    def update_promotion(self, request, pk=None, promotion_pk=None):
        establishment = self.get_object()
        promotion = get_object_or_404(Promotion, pk=promotion_pk, estabelecimento=establishment)
        
        if establishment.user != request.user:
            raise PermissionDenied("Você não tem permissão para editar promoções deste estabelecimento.")
        
        serializer = PromotionSerializer(promotion, data=request.data, partial=True, context={'request': request, 'establishment': establishment})
        serializer.is_valid(raise_exception=True)
        updated_promotion = serializer.save()
        return Response(PromotionSerializer(updated_promotion, context={'request':request}).data)

    @action(detail=True, methods=['delete'], url_path='promotions/(?P<promotion_pk>[^/.]+)')
    def delete_promotion(self, request, pk=None, promotion_pk=None):
        establishment = self.get_object()
        promotion = get_object_or_404(Promotion, pk=promotion_pk, estabelecimento=establishment)
        
        if establishment.user != request.user:
            raise PermissionDenied("Você não tem permissão para deletar promoções deste estabelecimento.")
        
        promotion.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['get'], url_path='promotions')
    def promotions(self, request, pk=None):
        establishment = self.get_object()
        promotions = establishment.promotions.all()
        serializer = PromotionSerializer(promotions, many=True, context={'request':request})
        return Response(serializer.data)


class RecipeCollectionViewSet(viewsets.ModelViewSet):
    queryset = RecipeCollection.objects.all().with_full_details()
    serializer_class = RecipeCollectionSerializer
    permission_classes = [IsAuthenticated]

    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            if self.action == 'retrieve':
                obj = self.get_object()
                if not obj.is_public:
                    if not self.request.user.is_authenticated:
                        raise PermissionDenied("Coleção privada.")
                    
                    is_owner = obj.creator == self.request.user
                    is_collaborator = obj.is_collaborative and obj.collaborators.filter(pk=self.request.user.pk).exists()
                    is_group_member = False
                    if obj.group:
                        is_group_member = GroupMember.objects.filter(group=obj.group, user=self.request.user).exists()
                    
                    if not (is_owner or is_collaborator or is_group_member):
                        raise PermissionDenied("Você não tem permissão para visualizar esta coleção privada.")
            self.permission_classes = [AllowAny]

        elif self.action == 'create':
            self.permission_classes = [IsAuthenticated]
        elif self.action in ['update', 'partial_update', 'destroy', 'add_recipe_to_collection', 'remove_recipe_from_collection', 'list_collection_items']:
            self.permission_classes = [IsContentOwnerOrCollaborator]
        return super().get_permissions()

    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)

    def perform_update(self, serializer):
        serializer.save()


    @action(detail=True, methods=['post'], url_path='items/add')
    def add_recipe_to_collection(self, request, pk=None):
        collection = self.get_object()
        recipe_id = request.data.get('recipe_id')

        if not recipe_id: raise ValidationError({"recipe_id": "ID da receita é obrigatório."})
        try: recipe = Receita.objects.get(pk=recipe_id)
        except Receita.DoesNotExist: raise ValidationError({"recipe_id": "Receita não encontrada."})

        serializer = RecipeCollectionItemSerializer(data={'collection': collection.id, 'recipe': recipe.id}, context={'request': request, 'collection': collection})
        serializer.is_valid(raise_exception=True)
        item = serializer.save(collection=collection, recipe=recipe, added_by=request.user)
        return Response(RecipeCollectionItemSerializer(item, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['delete'], url_path='items/(?P<item_pk>[^/.]+)/remove')
    def remove_recipe_from_collection(self, request, pk=None, item_pk=None):
        collection = self.get_object()
        item = get_object_or_404(RecipeCollectionItem, pk=item_pk, collection=collection)

        is_owner = collection.creator == request.user
        is_collaborator = collection.is_collaborative and collection.collaborators.filter(pk=request.user.pk).exists()
        is_group_admin = False
        if collection.group:
            member = GroupMember.objects.filter(group=collection.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True
        
        if not (is_owner or is_collaborator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para remover receitas desta coleção.")

        item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['get'], url_path='items')
    def list_collection_items(self, request, pk=None):
        collection = self.get_object()
        items = collection.items.all().select_related('recipe__autor')
        serializer = RecipeCollectionItemSerializer(items, many=True, context={'request':request})
        return Response(serializer.data)


class ContentSearchAPIView(generics.ListAPIView):
    permission_classes = [AllowAny]
    
    CONTENT_TYPES_MAP = {
        'receita': {
            'model': Receita,
            'serializer': ReceitaSerializer,
            'search_fields': ['titulo', 'descricao', 'ingredientes', 'categoria']
        },
        'publicacao': {
            'model': Publicacao,
            'serializer': PublicacaoSerializer,
            'search_fields': ['texto', 'autor__username', 'estabelecimento__name', 'grupo__name']
        },
        'user': {
            'model': CustomUser,
            'serializer': BasicUserSerializer,
            'search_fields': ['username', 'first_name', 'last_name', 'perfilusuario__prato_preferido']
        },
        'estabelecimento': {
            'model': Estabelecimento,
            'serializer': EstabelecimentoSerializer,
            'search_fields': ['name', 'description', 'address']
        },
        'grupo': {
            'model': Grupo,
            'serializer': BasicGroupSerializer,
            'search_fields': ['name', 'description']
        },
        'contest': {
            'model': Contest,
            'serializer': ContestSerializer,
            'search_fields': ['title', 'description']
        },
        'meal-plan': {
            'model': MealPlan,
            'serializer': MealPlanSerializer,
            'search_fields': ['name', 'description']
        },
        'shopping-list': {
            'model': ShoppingList,
            'serializer': ShoppingListSerializer,
            'search_fields': ['name', 'description']
        }
    }

    def get_queryset(self):
        content_type_str = self.request.query_params.get('type', 'all')
        query = self.request.query_params.get('q', '')
        
        if content_type_str == 'all':
            raise ValidationError("A busca por 'all' não é suportada por este endpoint. Por favor, especifique um tipo de conteúdo.")

        config = self.CONTENT_TYPES_MAP.get(content_type_str)
        if not config:
            return Receita.objects.none()

        queryset = config['model'].objects.all()
        
        if hasattr(queryset, 'with_full_details'):
            queryset = queryset.with_full_details(user_instance=self.request.user)

        if query and config['search_fields']:
            filter_params = Q()
            for field in config['search_fields']:
                filter_params |= Q(**{f'{field}__icontains': query})
            queryset = queryset.filter(filter_params)
        
        return queryset

    def get_serializer_class(self):
        content_type_str = self.request.query_params.get('type', 'all')
        if content_type_str == 'all':
            raise ValidationError("A busca por 'all' não é suportada por este endpoint. Por favor, especifique um tipo de conteúdo.")
        
        config = self.CONTENT_TYPES_MAP.get(content_type_str)
        if config:
            return config['serializer']
        
        return None
    
class ContestViewSet(viewsets.ModelViewSet):
    queryset = Contest.objects.all().with_full_details()
    serializer_class = ContestSerializer
    permission_classes = [IsAuthenticated]

    def get_permissions(self):
        if self.action in ['list', 'retrieve', 'submissions', 'prizes']:
            self.permission_classes = [AllowAny]
        elif self.action in ['create']:
            self.permission_classes = [IsAuthenticated]
        elif self.action in ['update', 'partial_update', 'destroy', 'finalize_contest']:
            self.permission_classes = [IsGroupAdminOrCreator]
        elif self.action in ['add_submission', 'toggle_vote']:
            self.permission_classes = [IsAuthenticated]
        return super().get_permissions()

    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)

    @action(detail=True, methods=['get'])
    def ranking(self, request, pk=None):
        contest = self.get_object()
        # ordena por votos (ou lógica definida)
        qs = ContestSubmission.objects.filter(contest=contest).annotate(
            votes_count=Count('votes')
        ).order_by('-votes_count', '-submission_date')
        page = self.paginate_queryset(qs)
        ser = ContestSubmissionSerializer(page or qs, many=True, context={'request': request})
        return self.get_paginated_response(ser.data) if page is not None else Response({'results': ser.data})

    @action(detail=True, methods=['post'], url_path='submissions/add')
    def add_submission(self, request, pk=None):
        contest = self.get_object()
        serializer = ContestSubmissionSerializer(data=request.data, context={'request': request, 'contest': contest})
        serializer.is_valid(raise_exception=True)
        submission = serializer.save(contest=contest, user=request.user)
        return Response(ContestSubmissionSerializer(submission, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'], url_path='submissions')
    def list_submissions(self, request, pk=None):
        contest = self.get_object()
        submissions = contest.submissions.all().with_full_details(user_instance=request.user)
        serializer = ContestSubmissionSerializer(submissions, many=True, context={'request':request})
        return Response(serializer.data)

    @action(detail=True, methods=['post'], url_path='submissions/(?P<submission_pk>[^/.]+)/toggle-vote')
    def toggle_vote(self, request, pk=None, submission_pk=None):
        contest = self.get_object()
        submission = get_object_or_404(ContestSubmission, pk=submission_pk, contest=contest)

        vote_serializer = ContestVoteSerializer(data={'submission': submission.id}, context={'request': request, 'submission': submission})
        vote_serializer.is_valid(raise_exception=True)
        
        existing_vote = ContestVote.objects.filter(submission=submission, user=request.user).first()

        if existing_vote:
            existing_vote.delete()
            return Response({"status": "Voto removido."}, status=status.HTTP_200_OK)
        else:
            vote_serializer.save(user=request.user, submission=submission)
            return Response({"status": "Voto adicionado."}, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='finalize')
    def finalize_contest(self, request, pk=None):
        contest = self.get_object()

        is_creator = contest.creator == request.user
        is_group_admin = False
        if contest.group:
            member = GroupMember.objects.filter(group=contest.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True
        
        if not (is_creator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para finalizar este concurso.")
        
        if contest.status != 'active':
            raise ValidationError({"detail": f"O concurso não pode ser finalizado. Status atual: {contest.get_status_display()}."}, code='contest_not_active')
        
        submissions = contest.submissions.all().annotate(votes_count=Count('votes')).order_by('-votes_count')
        
        winning_submission = None
        if submissions.exists():
            winning_submission = submissions.first()

        with transaction.atomic():
            contest.status = 'finished'
            contest.winning_submission = winning_submission
            contest.save()

            if winning_submission:
                Notificacao.objects.create(
                    user=winning_submission.user,
                    sender=request.user,
                    type='contest_won',
                    content_type=ContentType.objects.get_for_model(Contest),
                    object_id=contest.id,
                    text=f"Parabéns! Você venceu o concurso '{contest.title}'!"
                )
            
        serializer = ContestSerializer(contest, context={'request':request})
        return Response(serializer.data, status=status.HTTP_200_OK)


class MealPlanViewSet(viewsets.ModelViewSet):
    queryset = MealPlan.objects.all().with_full_details()
    serializer_class = MealPlanSerializer
    permission_classes = [IsAuthenticated]

    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            if self.action == 'retrieve':
                obj = self.get_object()
                if not obj.is_public:
                    if not self.request.user.is_authenticated:
                        raise PermissionDenied("Plano de refeição privado.")
                    
                    is_owner = obj.creator == self.request.user
                    is_collaborator = obj.is_collaborative and obj.collaborators.filter(pk=self.request.user.pk).exists()
                    is_group_member = False
                    if obj.group:
                        is_group_member = GroupMember.objects.filter(group=obj.group, user=self.request.user).exists()
                    
                    if not (is_owner or is_collaborator or is_group_member):
                        raise PermissionDenied("Você não tem permissão para visualizar este plano de refeição privado.")
            self.permission_classes = [AllowAny]
        elif self.action == 'create':
            self.permission_classes = [IsAuthenticated]
        elif self.action in ['update', 'partial_update', 'destroy', 'add_recipe_to_plan', 'remove_recipe_from_plan', 'generate_shopping_list']:
            self.permission_classes = [IsContentOwnerOrCollaborator]
        return super().get_permissions()

    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)

    def perform_update(self, serializer):
        serializer.save()

    @action(detail=True, methods=['post'], url_path='recipes/add')
    def add_recipe_to_plan(self, request, pk=None):
        meal_plan = self.get_object()
        serializer = MealPlanRecipeSerializer(data=request.data, context={'request': request, 'meal_plan': meal_plan})
        serializer.is_valid(raise_exception=True)
        recipe_in_plan = serializer.save(meal_plan=meal_plan)
        return Response(MealPlanRecipeSerializer(recipe_in_plan, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['delete'], url_path='recipes/(?P<recipe_in_plan_pk>[^/.]+)/remove')
    def remove_recipe_from_plan(self, request, pk=None, recipe_in_plan_pk=None):
        meal_plan = self.get_object()
        recipe_in_plan = get_object_or_404(MealPlanRecipe, pk=recipe_in_plan_pk, meal_plan=meal_plan)
        
        is_owner = meal_plan.creator == request.user
        is_collaborator = meal_plan.is_collaborative and meal_plan.collaborators.filter(pk=request.user.pk).exists()
        is_group_admin = False
        if meal_plan.group:
            member = GroupMember.objects.filter(group=meal_plan.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True

        if not (is_owner or is_collaborator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para remover receitas deste plano.")
            
        recipe_in_plan.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['get'], url_path='recipes')
    def list_recipes_in_plan(self, request, pk=None):
        meal_plan = self.get_object()
        recipes_in_plan = meal_plan.recipes_in_plan.all().select_related('recipe__autor')
        serializer = MealPlanRecipeSerializer(recipes_in_plan, many=True, context={'request':request})
        return Response(serializer.data)
    
    @action(detail=True, methods=['post'], url_path='generate-shopping-list')
    def generate_shopping_list_from_meal_plan(self, request, pk=None):
        meal_plan = self.get_object()
        
        is_owner = meal_plan.creator == request.user
        is_collaborator = meal_plan.is_collaborative and meal_plan.collaborators.filter(pk=request.user.pk).exists()
        is_group_admin = False
        if meal_plan.group:
            member = GroupMember.objects.filter(group=meal_plan.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True

        if not (is_owner or is_collaborator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para gerar listas de compras a partir deste plano.")
        
        if hasattr(meal_plan, 'generated_shopping_list') and meal_plan.generated_shopping_list:
            raise ValidationError({"detail": "Já existe uma lista de compras gerada a partir deste plano."}, code='already_generated')

        try:
            with transaction.atomic():
                shopping_list_name = f"Lista de Compras para {meal_plan.name}"
                shopping_list = ShoppingList.objects.create(
                    name=shopping_list_name,
                    description=f"Gerada automaticamente do plano de refeições: '{meal_plan.name}'",
                    creator=meal_plan.creator if meal_plan.creator else request.user,
                    group=meal_plan.group,
                    is_collaborative=meal_plan.is_collaborative,
                    from_meal_plan=meal_plan
                )
                shopping_list.collaborators.set(meal_plan.collaborators.all())

                ingredients_summary = {}
                for meal_plan_recipe in meal_plan.recipes_in_plan.all():
                    recipe = meal_plan_recipe.recipe
                    if recipe.ingredientes:
                        for line in recipe.ingredientes.split('\n'):
                            line = line.strip()
                            if line:
                                match = re.match(r'(\d+(\.\d+)?)\s*([a-zA-Z]+)\s+(.*)', line)
                                if match:
                                    qty = float(match.group(1))
                                    unit = match.group(3)
                                    item_name = match.group(4)
                                else:
                                    qty = None
                                    unit = ''
                                    item_name = line

                                if item_name not in ingredients_summary:
                                    ingredients_summary[item_name] = {'quantity': qty, 'unit': unit}
                                else:
                                    pass

                for item_name, details in ingredients_summary.items():
                    ShoppingListItem.objects.create(
                        shopping_list=shopping_list,
                        item_name=item_name,
                        quantity=details['quantity'],
                        unit=details['unit']
                    )
            
            serializer = ShoppingListSerializer(shopping_list, context={'request':request})
            return Response(serializer.data, status=status.HTTP_201_CREATED)

        except Exception as e:
            logger.error(f"Erro ao gerar lista de compras do plano {meal_plan.id}: {e}", exc_info=True)
            return Response({"detail": "Não foi possível gerar a lista de compras a partir deste plano."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class ShoppingListViewSet(viewsets.ModelViewSet):
    queryset = ShoppingList.objects.all().with_full_details()
    serializer_class = ShoppingListSerializer
    permission_classes = [IsAuthenticated]

    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            if self.action == 'retrieve':
                obj = self.get_object()
                if not self.request.user.is_authenticated:
                    raise PermissionDenied("Acesso a listas de compra restrito a usuários autenticados.")
                
                is_owner = obj.creator == self.request.user
                is_collaborator = obj.is_collaborative and obj.collaborators.filter(pk=self.request.user.pk).exists()
                is_group_member = False
                if obj.group:
                    is_group_member = GroupMember.objects.filter(group=obj.group, user=self.request.user).exists()
                
                if not (is_owner or is_collaborator or is_group_member):
                    raise PermissionDenied("Você não tem permissão para visualizar esta lista de compras.")

            self.permission_classes = [IsAuthenticated]
        elif self.action == 'create':
            self.permission_classes = [IsAuthenticated]
        elif self.action in ['update', 'partial_update', 'destroy', 'add_item', 'remove_item', 'mark_item_checked']:
            self.permission_classes = [IsContentOwnerOrCollaborator]
        return super().get_permissions()


    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)

    def perform_update(self, serializer):
        serializer.save()

    @action(detail=True, methods=['post'], url_path='items/add')
    def add_item(self, request, pk=None):
        shopping_list = self.get_object()
        serializer = ShoppingListItemSerializer(data=request.data, context={'request': request, 'shopping_list': shopping_list})
        serializer.is_valid(raise_exception=True)
        item = serializer.save(shopping_list=shopping_list)
        return Response(ShoppingListItemSerializer(item, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['delete'], url_path='items/(?P<item_pk>[^/.]+)/remove')
    def remove_item(self, request, pk=None, item_pk=None):
        shopping_list = self.get_object()
        item = get_object_or_404(ShoppingListItem, pk=item_pk, shopping_list=shopping_list)
        
        is_owner = shopping_list.creator == request.user
        is_collaborator = shopping_list.is_collaborative and shopping_list.collaborators.filter(pk=request.user.pk).exists()
        is_group_admin = False
        if shopping_list.group:
            member = GroupMember.objects.filter(group=shopping_list.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True

        if not (is_owner or is_collaborator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para remover itens desta lista de compras.")

        item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
    
    @action(detail=True, methods=['put', 'patch'], url_path='items/(?P<item_pk>[^/.]+)/mark-checked')
    def mark_item_checked(self, request, pk=None, item_pk=None):
        shopping_list = self.get_object()
        item = get_object_or_404(ShoppingListItem, pk=item_pk, shopping_list=shopping_list)
        is_checked = request.data.get('is_checked', not item.is_checked)
        
        is_owner = shopping_list.creator == request.user
        is_collaborator = shopping_list.is_collaborative and shopping_list.collaborators.filter(pk=request.user.pk).exists()
        is_group_admin = False
        if shopping_list.group:
            member = GroupMember.objects.filter(group=shopping_list.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True

        if not (is_owner or is_collaborator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para marcar itens nesta lista de compras.")

        item.is_checked = is_checked
        item.save(update_fields=['is_checked'])
        return Response(ShoppingListItemSerializer(item, context={'request':request}).data, status=status.HTTP_200_OK)


class PantryItemViewSet(viewsets.ModelViewSet):
    queryset = PantryItem.objects.all()
    serializer_class = PantryItemSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return self.queryset.filter(user=self.request.user)
    
    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def perform_update(self, serializer):
        if serializer.instance.user != self.request.user:
            raise PermissionDenied("Você não tem permissão para editar este item de despensa.")
        serializer.save()

    def perform_destroy(self, instance):
        if instance.user != self.request.user:
            raise PermissionDenied("Você não tem permissão para deletar este item de despensa.")
        instance.delete()


class SugestoesCulinariasViewSet(viewsets.ViewSet):
    permission_classes = [IsAuthenticated]

    @action(detail=False, methods=['get'], url_path='o-que-cozinhar')
    def o_que_cozinhar(self, request):
        user = request.user
        pantry_items = PantryItem.objects.filter(user=user).values_list('name', flat=True)
        pantry_items_lower = {item.lower() for item in pantry_items}
        
        max_missing = int(request.query_params.get('max_missing', 3))

        if not pantry_items_lower:
            return Response({"results": []})

        todas_receitas = Receita.objects.filter(is_hidden_by_moderator=False)
        sugestoes = []

        for receita in todas_receitas:
            if not receita.ingredientes_structured:
                continue

            ingredientes_receita = {ing.get('nome', '').lower() for ing in receita.ingredientes_structured}
            ingredientes_em_comum = pantry_items_lower.intersection(ingredientes_receita)
            ingredientes_em_falta = list(ingredientes_receita - pantry_items_lower)

            percentagem_compatibilidade = (len(ingredientes_em_comum) / len(ingredientes_receita)) * 100
            
            if percentagem_compatibilidade >= 60 and len(ingredientes_em_falta) <= max_missing:
                sugestao = {
                    "receita": ReceitaSerializer(receita, context={'request': request}).data,
                    "ingredientes_em_falta": ingredientes_em_falta,
                    "percentagem_compatibilidade": round(percentagem_compatibilidade)
                }
                sugestoes.append(sugestao)
        
        sugestoes.sort(key=lambda x: (x['percentagem_compatibilidade'], -len(x['ingredientes_em_falta'])), reverse=True)

        return Response({"results": sugestoes[:10]})

class MarketplaceVendorsSearchView(generics.ListAPIView):
    queryset = LocalVendor.objects.filter(is_active=True).with_full_details()
    serializer_class = LocalVendorSerializer
    permission_classes = [AllowAny]
    filter_backends = [filters.SearchFilter]
    search_fields = ['name', 'description', 'address', 'products__name', 'products__category']

    def get_queryset(self):
        queryset = super().get_queryset()
        ingredientes_query = self.request.query_params.get('ingredientes_faltando')
        
        if ingredientes_query:
            ingredientes_list = [ing.strip() for ing in ingredientes_query.split(',') if ing.strip()]
            
            queryset = queryset.filter(products__name__in=ingredientes_list).distinct()
            
        return queryset

class LeaderboardViewSet(viewsets.ViewSet):
    permission_classes = [AllowAny]

    @action(detail=False, methods=['get'], url_path='exploradores-locais')
    def exploradores_locais(self, request):
        cidade = request.query_params.get('cidade', None)

        check_ins = Publicacao.objects.filter(estabelecimento__isnull=False)

        if cidade:
            check_ins = check_ins.filter(estabelecimento__address__icontains=cidade)

        ranking_data = check_ins.values(
            'autor'
        ).annotate(
            check_in_count=Count('id')
        ).order_by(
            '-check_in_count'
        )

        user_ids = [data['autor'] for data in ranking_data if data['autor'] is not None]
        
        users = CustomUser.objects.filter(id__in=user_ids).with_full_details()
        
        user_map = {user.id: user for user in users}
        
        response_data = []
        for data in ranking_data:
            if data['autor'] in user_map:
                user_obj = user_map[data['autor']]
                user_serializer = PerfilCompletoUsuarioSerializer(user_obj, context={'request': request}, fields=['id', 'username', 'nome_completo', 'perfil'])
                response_data.append({
                    'user': user_serializer.data,
                    'check_in_count': data['check_in_count']
                })

        return Response(response_data[:20])

class LocalVendorViewSet(viewsets.ModelViewSet):
    queryset = LocalVendor.objects.filter(is_active=True).with_full_details()
    serializer_class = LocalVendorSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get_queryset(self):
        qs = super().get_queryset()
        mine = self.request.query_params.get('mine')
        if mine in ('1', 'true', 'True'):
            if self.request.user and self.request.user.is_authenticated:
                return LocalVendor.objects.filter(user=self.request.user)
            return LocalVendor.objects.none()
        return qs

    @action(detail=False, methods=['get'], url_path='me', permission_classes=[IsAuthenticated])
    def me(self, request):
        obj = LocalVendor.objects.filter(user=request.user).first()
        if not obj:
            return Response({"detail": "No LocalVendor matches the given query."}, status=404)
        return Response(self.get_serializer(obj).data)

    def perform_create(self, serializer):
        if LocalVendor.objects.filter(user=self.request.user).exists():
            raise ValidationError("Você já possui um perfil de vendedor.")
        serializer.save(user=self.request.user)

class VendorProductViewSet(viewsets.ModelViewSet):
    queryset = VendorProduct.objects.filter(is_available=True)
    serializer_class = VendorProductSerializer
  
    permission_classes = [IsAuthenticatedOrReadOnly, IsOwnerOrReadOnlyForBusiness]

    
    def get_queryset(self):
        return self.queryset.filter(vendor__id=self.kwargs['vendor_pk'])

    def perform_create(self, serializer):
        vendor = get_object_or_404(LocalVendor, pk=self.kwargs['vendor_pk'], user=self.request.user)
        serializer.save(vendor=vendor)

class GeoSearchBaseView(generics.ListAPIView):
    def get_user_location(self):
        request_user = self.request.user
        if request_user.is_authenticated and hasattr(request_user, 'perfilusuario') and request_user.perfilusuario.current_location:
            return request_user.perfilusuario.current_location
        return None

    def get_geo_filter_params(self):
        params = self.request.query_params
        filter_type = None
        geo_filter_data = {}

        bbox_str = params.get('bbox')
        if bbox_str:
            try:
                min_lon, min_lat, max_lon, max_lat = map(float, bbox_str.split(','))
                bbox = Polygon.from_bbox((min_lon, min_lat, max_lon, max_lat))
                bbox.srid = 4326
                geo_filter_data['bbox'] = bbox
                filter_type = 'bbox'
            except ValueError:
                raise ValidationError({"bbox": "Formato de bbox inválido. Use 'min_lon,min_lat,max_lon,max_lat' (todos floats)."})
        else:
            lat = params.get('lat')
            lon = params.get('lon')
            radius = params.get('radius')

            if lat and lon:
                try:
                    lat = float(lat)
                    lon = float(lon)
                    geo_filter_data['point'] = GEOSGeometry(f'POINT({lon} {lat})', srid=4326)
                    geo_filter_data['radius'] = D(km=float(radius)) if radius else D(km=10)
                    filter_type = 'radius'
                except ValueError:
                    raise ValidationError({"location_params": "Latitude, longitude ou raio inválidos (devem ser números)."})

        return filter_type, geo_filter_data

    def filter_queryset_by_geo(self, queryset, filter_type, geo_filter_data, location_field_name='location'):
        if filter_type == 'bbox':
            queryset = queryset.filter(**{f'{location_field_name}__within': geo_filter_data['bbox']})
        elif filter_type == 'radius':
            queryset = queryset.filter(**{f'{location_field_name}__distance_lte': (geo_filter_data['point'], geo_filter_data['radius'])})
            queryset = queryset.annotate(
                distance_km=Distance(F(location_field_name), geo_filter_data['point'])
            ).order_by('distance_km')
        return queryset

class EstabelecimentoGeoSearchView(GeoSearchBaseView):
    serializer_class = EstabelecimentoSerializer
    permission_classes = [AllowAny]
    pagination_class = StandardResultsSetPagination

    def get_queryset(self):
        queryset = Estabelecimento.objects.filter(location__isnull=False).with_full_details(user_instance=self.request.user)
        
        filter_type, geo_filter_data = self.get_geo_filter_params()
        if filter_type:
            queryset = self.filter_queryset_by_geo(queryset, filter_type, geo_filter_data, location_field_name='location')
        
        return queryset.distinct()

class GroupEventGeoSearchView(GeoSearchBaseView):
    queryset = GroupEvent.objects.filter(event_point__isnull=False).with_full_details()
    serializer_class = GroupEventSerializer
    permission_classes = [AllowAny]
    pagination_class = StandardResultsSetPagination

    def get_queryset(self):
        queryset = super().get_queryset()
        filter_type, geo_filter_data = self.get_geo_filter_params()

        if filter_type:
            queryset = self.filter_queryset_by_geo(queryset, filter_type, geo_filter_data, location_field_name='event_point')
        
        title = self.request.query_params.get('q')
        if title:
            queryset = queryset.filter(Q(title__icontains=title) | Q(description__icontains=title) | Q(location__icontains=title))
        
        group_id = self.request.query_params.get('group_id')
        if group_id:
            queryset = queryset.filter(group__id=group_id)

        queryset = queryset.filter(end_time__gte=timezone.now())
        
        if not self.request.user.is_authenticated:
            queryset = queryset.filter(group__is_private=False)
        else:
            queryset = queryset.filter(
                Q(group__is_private=False) |
                Q(group__group_members__user=self.request.user)
            ).distinct()
        
        return queryset.distinct()

class AvaliacaoEstabelecimentoViewSet(viewsets.ModelViewSet):
    serializer_class = AvaliacaoEstabelecimentoSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        establishment_pk = self.kwargs.get('establishment_pk')
        if establishment_pk:
            return AvaliacaoEstabelecimento.objects.filter(estabelecimento__pk=establishment_pk).with_full_details(user_instance=self.request.user)
        return AvaliacaoEstabelecimento.objects.none()
  
    def get_permissions(self):
        if self.action in ['create']:
            self.permission_classes = [IsAuthenticated]
        elif self.action in ['update', 'partial_update', 'destroy']:
            self.permission_classes = [IsAuthorOrReadOnly]
        elif self.action in ['list', 'retrieve']:
            self.permission_classes = [AllowAny]
        return super().get_permissions()
    
    def perform_create(self, serializer):
        establishment_pk = self.kwargs.get('establishment_pk')
        establishment = get_object_or_404(Estabelecimento, pk=establishment_pk)
        serializer.save(estabelecimento=establishment, user=self.request.user)

    def perform_update(self, serializer):
        serializer.save()

    def perform_destroy(self, instance):
        instance.delete()


class MenuItemViewSet(viewsets.ModelViewSet):
    queryset = MenuItem.objects.all()
    serializer_class = MenuItemSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        establishment_pk = self.kwargs.get('establishment_pk')
        if establishment_pk:
            return self.queryset.filter(estabelecimento__pk=establishment_pk)
        return MenuItem.objects.none()

    def get_permissions(self):
        if self.action in ['create']:
            self.permission_classes = [IsAuthenticated, IsOwnerOrReadOnlyForBusiness]
        elif self.action in ['update', 'partial_update', 'destroy']:
            self.permission_classes = [IsOwnerOrReadOnlyForBusiness]
        elif self.action in ['list', 'retrieve']:
            self.permission_classes = [AllowAny]
        return super().get_permissions()

    def perform_create(self, serializer):
        establishment_pk = self.kwargs.get('establishment_pk')
        establishment = get_object_or_404(Estabelecimento, pk=establishment_pk)
        serializer.save(estabelecimento=establishment)

    def perform_update(self, serializer):
        serializer.save()

    def perform_destroy(self, instance):
        instance.delete()


class PromotionViewSet(viewsets.ModelViewSet):
    queryset = Promotion.objects.all()
    serializer_class = PromotionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        establishment_pk = self.kwargs.get('establishment_pk')
        if establishment_pk:
            return self.queryset.filter(estabelecimento__pk=establishment_pk)
        return Promotion.objects.none()
    
    def get_permissions(self):
        if self.action in ['create']:
            self.permission_classes = [IsAuthenticated, IsOwnerOrReadOnlyForBusiness]
        elif self.action in ['update', 'partial_update', 'destroy']:
            self.permission_classes = [IsOwnerOrReadOnlyForBusiness]
        elif self.action in ['list', 'retrieve']:
            self.permission_classes = [AllowAny]
        return super().get_permissions()

    def perform_create(self, serializer):
        establishment_pk = self.kwargs.get('establishment_pk')
        establishment = get_object_or_404(Estabelecimento, pk=establishment_pk)
        serializer.save(estabelecimento=establishment)

    def perform_update(self, serializer):
        serializer.save()

    def perform_destroy(self, instance):
        instance.delete()


class RecipeCollectionViewSet(viewsets.ModelViewSet):
    queryset = RecipeCollection.objects.all().with_full_details()
    serializer_class = RecipeCollectionSerializer
    permission_classes = [IsAuthenticated]

    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            if self.action == 'retrieve':
                obj = self.get_object()
                if not obj.is_public:
                    if not self.request.user.is_authenticated:
                        raise PermissionDenied("Coleção privada.")
                    
                    is_owner = obj.creator == self.request.user
                    is_collaborator = obj.is_collaborative and obj.collaborators.filter(pk=self.request.user.pk).exists()
                    is_group_member = False
                    if obj.group:
                        is_group_member = GroupMember.objects.filter(group=obj.group, user=self.request.user).exists()
                    
                    if not (is_owner or is_collaborator or is_group_member):
                        raise PermissionDenied("Você não tem permissão para visualizar esta coleção privada.")
            self.permission_classes = [AllowAny]

        elif self.action == 'create':
            self.permission_classes = [IsAuthenticated]
        elif self.action in ['update', 'partial_update', 'destroy', 'add_recipe_to_collection', 'remove_recipe_from_collection', 'list_collection_items']:
            self.permission_classes = [IsContentOwnerOrCollaborator]
        return super().get_permissions()

    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)

    def perform_update(self, serializer):
        serializer.save()

    @action(detail=True, methods=['post'], url_path='items/add')
    def add_recipe_to_collection(self, request, pk=None):
        collection = self.get_object()
        recipe_id = request.data.get('recipe_id')

        if not recipe_id: raise ValidationError({"recipe_id": "ID da receita é obrigatório."})
        try: recipe = Receita.objects.get(pk=recipe_id)
        except Receita.DoesNotExist: raise ValidationError({"recipe_id": "Receita não encontrada."})

        serializer = RecipeCollectionItemSerializer(data={'collection': collection.id, 'recipe': recipe.id}, context={'request': request, 'collection': collection})
        serializer.is_valid(raise_exception=True)
        item = serializer.save(collection=collection, recipe=recipe, added_by=request.user)
        return Response(RecipeCollectionItemSerializer(item, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['delete'], url_path='items/(?P<item_pk>[^/.]+)/remove')
    def remove_recipe_from_collection(self, request, pk=None, item_pk=None):
        collection = self.get_object()
        item = get_object_or_404(RecipeCollectionItem, pk=item_pk, collection=collection)

        is_owner = collection.creator == request.user
        is_collaborator = collection.is_collaborative and collection.collaborators.filter(pk=request.user.pk).exists()
        is_group_admin = False
        if collection.group:
            member = GroupMember.objects.filter(group=collection.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True
        
        if not (is_owner or is_collaborator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para remover receitas desta coleção.")

        item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['get'], url_path='items')
    def list_collection_items(self, request, pk=None):
        collection = self.get_object()
        items = collection.items.all().select_related('recipe__autor')
        serializer = RecipeCollectionItemSerializer(items, many=True, context={'request':request})
        return Response(serializer.data)


class ContentSearchAPIView(generics.ListAPIView):
    permission_classes = [AllowAny]
    
    CONTENT_TYPES_MAP = {
        'receita': {
            'model': Receita,
            'serializer': ReceitaSerializer,
            'search_fields': ['titulo', 'descricao', 'ingredientes', 'categoria']
        },
        'publicacao': {
            'model': Publicacao,
            'serializer': PublicacaoSerializer,
            'search_fields': ['texto', 'autor__username', 'estabelecimento__name', 'grupo__name']
        },
        'user': {
            'model': CustomUser,
            'serializer': BasicUserSerializer,
            'search_fields': ['username', 'first_name', 'last_name', 'perfilusuario__prato_preferido']
        },
        'estabelecimento': {
            'model': Estabelecimento,
            'serializer': EstabelecimentoSerializer,
            'search_fields': ['name', 'description', 'address']
        },
        'grupo': {
            'model': Grupo,
            'serializer': BasicGroupSerializer,
            'search_fields': ['name', 'description']
        },
        'contest': {
            'model': Contest,
            'serializer': ContestSerializer,
            'search_fields': ['title', 'description']
        },
        'meal-plan': {
            'model': MealPlan,
            'serializer': MealPlanSerializer,
            'search_fields': ['name', 'description']
        },
        'shopping-list': {
            'model': ShoppingList,
            'serializer': ShoppingListSerializer,
            'search_fields': ['name', 'description']
        }
    }

    def get_queryset(self):
        content_type_str = self.request.query_params.get('type', 'all')
        query = self.request.query_params.get('q', '')
        
        if content_type_str == 'all':
            raise ValidationError("A busca por 'all' não é suportada por este endpoint. Por favor, especifique um tipo de conteúdo.")

        config = self.CONTENT_TYPES_MAP.get(content_type_str)
        if not config:
            return Receita.objects.none()

        queryset = config['model'].objects.all()
        
        if hasattr(queryset, 'with_full_details'):
            queryset = queryset.with_full_details(user_instance=self.request.user)

        if query and config['search_fields']:
            filter_params = Q()
            for field in config['search_fields']:
                filter_params |= Q(**{f'{field}__icontains': query})
            queryset = queryset.filter(filter_params)
        
        return queryset

    def get_serializer_class(self):
        content_type_str = self.request.query_params.get('type', 'all')
        if content_type_str == 'all':
            raise ValidationError("A busca por 'all' não é suportada por este endpoint. Por favor, especifique um tipo de conteúdo.")
        
        config = self.CONTENT_TYPES_MAP.get(content_type_str)
        if config:
            return config['serializer']
        
        return None
    
class ContestViewSet(viewsets.ModelViewSet):
    queryset = Contest.objects.all().with_full_details()
    serializer_class = ContestSerializer
    permission_classes = [IsAuthenticated]

    def get_permissions(self):
        if self.action in ['list', 'retrieve', 'submissions', 'prizes']:
            self.permission_classes = [AllowAny]
        elif self.action in ['create']:
            self.permission_classes = [IsAuthenticated]
        elif self.action in ['update', 'partial_update', 'destroy', 'finalize_contest']:
            self.permission_classes = [IsGroupAdminOrCreator]
        elif self.action in ['add_submission', 'toggle_vote']:
            self.permission_classes = [IsAuthenticated]
        return super().get_permissions()

    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)

    @action(detail=True, methods=['post'], url_path='submissions/add')
    def add_submission(self, request, pk=None):
        contest = self.get_object()
        serializer = ContestSubmissionSerializer(data=request.data, context={'request': request, 'contest': contest})
        serializer.is_valid(raise_exception=True)
        submission = serializer.save(contest=contest, user=request.user)
        return Response(ContestSubmissionSerializer(submission, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'], url_path='submissions')
    def list_submissions(self, request, pk=None):
        contest = self.get_object()
        submissions = contest.submissions.all().with_full_details(user_instance=request.user)
        serializer = ContestSubmissionSerializer(submissions, many=True, context={'request':request})
        return Response(serializer.data)

    @action(detail=True, methods=['post'], url_path='submissions/(?P<submission_pk>[^/.]+)/toggle-vote')
    def toggle_vote(self, request, pk=None, submission_pk=None):
        contest = self.get_object()
        submission = get_object_or_404(ContestSubmission, pk=submission_pk, contest=contest)

        vote_serializer = ContestVoteSerializer(data={'submission': submission.id}, context={'request': request, 'submission': submission})
        vote_serializer.is_valid(raise_exception=True)
        
        existing_vote = ContestVote.objects.filter(submission=submission, user=request.user).first()

        if existing_vote:
            existing_vote.delete()
            return Response({"status": "Voto removido."}, status=status.HTTP_200_OK)
        else:
            vote_serializer.save(user=request.user, submission=submission)
            return Response({"status": "Voto adicionado."}, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='finalize')
    def finalize_contest(self, request, pk=None):
        contest = self.get_object()

        is_creator = contest.creator == request.user
        is_group_admin = False
        if contest.group:
            member = GroupMember.objects.filter(group=contest.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True
        
        if not (is_creator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para finalizar este concurso.")
        
        if contest.status != 'active':
            raise ValidationError({"detail": f"O concurso não pode ser finalizado. Status atual: {contest.get_status_display()}."}, code='contest_not_active')
        
        submissions = contest.submissions.all().annotate(votes_count=Count('votes')).order_by('-votes_count')
        
        winning_submission = None
        if submissions.exists():
            winning_submission = submissions.first()

        with transaction.atomic():
            contest.status = 'finished'
            contest.winning_submission = winning_submission
            contest.save()

            if winning_submission:
                Notificacao.objects.create(
                    user=winning_submission.user,
                    sender=request.user,
                    type='contest_won',
                    content_type=ContentType.objects.get_for_model(Contest),
                    object_id=contest.id,
                    text=f"Parabéns! Você venceu o concurso '{contest.title}'!"
                )
            
        serializer = ContestSerializer(contest, context={'request':request})
        return Response(serializer.data, status=status.HTTP_200_OK)


class MealPlanViewSet(viewsets.ModelViewSet):
    queryset = MealPlan.objects.all().with_full_details()
    serializer_class = MealPlanSerializer
    permission_classes = [IsAuthenticated]

    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            if self.action == 'retrieve':
                obj = self.get_object()
                if not obj.is_public:
                    if not self.request.user.is_authenticated:
                        raise PermissionDenied("Plano de refeição privado.")
                    
                    is_owner = obj.creator == self.request.user
                    is_collaborator = obj.is_collaborative and obj.collaborators.filter(pk=self.request.user.pk).exists()
                    is_group_member = False
                    if obj.group:
                        is_group_member = GroupMember.objects.filter(group=obj.group, user=self.request.user).exists()
                    
                    if not (is_owner or is_collaborator or is_group_member):
                        raise PermissionDenied("Você não tem permissão para visualizar este plano de refeição privado.")
            self.permission_classes = [AllowAny]
        elif self.action == 'create':
            self.permission_classes = [IsAuthenticated]
        elif self.action in ['update', 'partial_update', 'destroy', 'add_recipe_to_plan', 'remove_recipe_from_plan', 'generate_shopping_list']:
            self.permission_classes = [IsContentOwnerOrCollaborator]
        return super().get_permissions()

    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)

    def perform_update(self, serializer):
        serializer.save()

    @action(detail=True, methods=['post'], url_path='recipes/add')
    def add_recipe_to_plan(self, request, pk=None):
        meal_plan = self.get_object()
        serializer = MealPlanRecipeSerializer(data=request.data, context={'request': request, 'meal_plan': meal_plan})
        serializer.is_valid(raise_exception=True)
        recipe_in_plan = serializer.save(meal_plan=meal_plan)
        return Response(MealPlanRecipeSerializer(recipe_in_plan, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['delete'], url_path='recipes/(?P<recipe_in_plan_pk>[^/.]+)/remove')
    def remove_recipe_from_plan(self, request, pk=None, recipe_in_plan_pk=None):
        meal_plan = self.get_object()
        recipe_in_plan = get_object_or_404(MealPlanRecipe, pk=recipe_in_plan_pk, meal_plan=meal_plan)
        
        is_owner = meal_plan.creator == request.user
        is_collaborator = meal_plan.is_collaborative and meal_plan.collaborators.filter(pk=request.user.pk).exists()
        is_group_admin = False
        if meal_plan.group:
            member = GroupMember.objects.filter(group=meal_plan.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True

        if not (is_owner or is_collaborator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para remover receitas deste plano.")
            
        recipe_in_plan.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['get'], url_path='recipes')
    def list_recipes_in_plan(self, request, pk=None):
        meal_plan = self.get_object()
        recipes_in_plan = meal_plan.recipes_in_plan.all().select_related('recipe__autor')
        serializer = MealPlanRecipeSerializer(recipes_in_plan, many=True, context={'request':request})
        return Response(serializer.data)
    
    @action(detail=True, methods=['post'], url_path='generate-shopping-list')
    def generate_shopping_list_from_meal_plan(self, request, pk=None):
        meal_plan = self.get_object()
        
        is_owner = meal_plan.creator == request.user
        is_collaborator = meal_plan.is_collaborative and meal_plan.collaborators.filter(pk=request.user.pk).exists()
        is_group_admin = False
        if meal_plan.group:
            member = GroupMember.objects.filter(group=meal_plan.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True

        if not (is_owner or is_collaborator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para gerar listas de compras a partir deste plano.")
        
        if hasattr(meal_plan, 'generated_shopping_list') and meal_plan.generated_shopping_list:
            raise ValidationError({"detail": "Já existe uma lista de compras gerada a partir deste plano."}, code='already_generated')

        try:
            with transaction.atomic():
                shopping_list_name = f"Lista de Compras para {meal_plan.name}"
                shopping_list = ShoppingList.objects.create(
                    name=shopping_list_name,
                    description=f"Gerada automaticamente do plano de refeições: '{meal_plan.name}'",
                    creator=meal_plan.creator if meal_plan.creator else request.user,
                    group=meal_plan.group,
                    is_collaborative=meal_plan.is_collaborative,
                    from_meal_plan=meal_plan
                )
                shopping_list.collaborators.set(meal_plan.collaborators.all())

                ingredients_summary = {}
                for meal_plan_recipe in meal_plan.recipes_in_plan.all():
                    recipe = meal_plan_recipe.recipe
                    if recipe.ingredientes:
                        for line in recipe.ingredientes.split('\n'):
                            line = line.strip()
                            if line:
                                match = re.match(r'(\d+(\.\d+)?)\s*([a-zA-Z]+)\s+(.*)', line)
                                if match:
                                    qty = float(match.group(1))
                                    unit = match.group(3)
                                    item_name = match.group(4)
                                else:
                                    qty = None
                                    unit = ''
                                    item_name = line

                                if item_name not in ingredients_summary:
                                    ingredients_summary[item_name] = {'quantity': qty, 'unit': unit}
                                else:
                                    pass

                for item_name, details in ingredients_summary.items():
                    ShoppingListItem.objects.create(
                        shopping_list=shopping_list,
                        item_name=item_name,
                        quantity=details['quantity'],
                        unit=details['unit']
                    )
            
            serializer = ShoppingListSerializer(shopping_list, context={'request':request})
            return Response(serializer.data, status=status.HTTP_201_CREATED)

        except Exception as e:
            logger.error(f"Erro ao gerar lista de compras do plano {meal_plan.id}: {e}", exc_info=True)
            return Response({"detail": "Não foi possível gerar a lista de compras a partir deste plano."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class ShoppingListViewSet(viewsets.ModelViewSet):
    queryset = ShoppingList.objects.all().with_full_details()
    serializer_class = ShoppingListSerializer
    permission_classes = [IsAuthenticated]

    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            if self.action == 'retrieve':
                obj = self.get_object()
                if not self.request.user.is_authenticated:
                    raise PermissionDenied("Acesso a listas de compra restrito a usuários autenticados.")
                
                is_owner = obj.creator == self.request.user
                is_collaborator = obj.is_collaborative and obj.collaborators.filter(pk=self.request.user.pk).exists()
                is_group_member = False
                if obj.group:
                    is_group_member = GroupMember.objects.filter(group=obj.group, user=self.request.user).exists()
                
                if not (is_owner or is_collaborator or is_group_member):
                    raise PermissionDenied("Você não tem permissão para visualizar esta lista de compras.")

            self.permission_classes = [IsAuthenticated]
        elif self.action == 'create':
            self.permission_classes = [IsAuthenticated]
        elif self.action in ['update', 'partial_update', 'destroy', 'add_item', 'remove_item', 'mark_item_checked']:
            self.permission_classes = [IsContentOwnerOrCollaborator]
        return super().get_permissions()


    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)

    def perform_update(self, serializer):
        serializer.save()

    @action(detail=True, methods=['post'], url_path='items/add')
    def add_item(self, request, pk=None):
        shopping_list = self.get_object()
        serializer = ShoppingListItemSerializer(data=request.data, context={'request': request, 'shopping_list': shopping_list})
        serializer.is_valid(raise_exception=True)
        item = serializer.save(shopping_list=shopping_list)
        return Response(ShoppingListItemSerializer(item, context={'request':request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['delete'], url_path='items/(?P<item_pk>[^/.]+)/remove')
    def remove_item(self, request, pk=None, item_pk=None):
        shopping_list = self.get_object()
        item = get_object_or_404(ShoppingListItem, pk=item_pk, shopping_list=shopping_list)
        
        is_owner = shopping_list.creator == request.user
        is_collaborator = shopping_list.is_collaborative and shopping_list.collaborators.filter(pk=request.user.pk).exists()
        is_group_admin = False
        if shopping_list.group:
            member = GroupMember.objects.filter(group=shopping_list.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True

        if not (is_owner or is_collaborator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para remover itens desta lista de compras.")

        item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
    
    @action(detail=True, methods=['put', 'patch'], url_path='items/(?P<item_pk>[^/.]+)/mark-checked')
    def mark_item_checked(self, request, pk=None, item_pk=None):
        shopping_list = self.get_object()
        item = get_object_or_404(ShoppingListItem, pk=item_pk, shopping_list=shopping_list)
        is_checked = request.data.get('is_checked', not item.is_checked)
        
        is_owner = shopping_list.creator == request.user
        is_collaborator = shopping_list.is_collaborative and shopping_list.collaborators.filter(pk=request.user.pk).exists()
        is_group_admin = False
        if shopping_list.group:
            member = GroupMember.objects.filter(group=shopping_list.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True

        if not (is_owner or is_collaborator or is_group_admin):
            raise PermissionDenied("Você não tem permissão para marcar itens nesta lista de compras.")

        item.is_checked = is_checked
        item.save(update_fields=['is_checked'])
        return Response(ShoppingListItemSerializer(item, context={'request':request}).data, status=status.HTTP_200_OK)


class PantryItemViewSet(viewsets.ModelViewSet):
    queryset = PantryItem.objects.all()
    serializer_class = PantryItemSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return self.queryset.filter(user=self.request.user)
    
    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def perform_update(self, serializer):
        if serializer.instance.user != self.request.user:
            raise PermissionDenied("Você não tem permissão para editar este item de despensa.")
        serializer.save()

    def perform_destroy(self, instance):
        if instance.user != self.request.user:
            raise PermissionDenied("Você não tem permissão para deletar este item de despensa.")
        instance.delete()


class SugestoesCulinariasViewSet(viewsets.ViewSet):
    permission_classes = [IsAuthenticated]

    @action(detail=False, methods=['get'], url_path='o-que-cozinhar')
    def o_que_cozinhar(self, request):
        user = request.user
        pantry_items = PantryItem.objects.filter(user=user).values_list('name', flat=True)
        pantry_items_lower = {item.lower() for item in pantry_items}
        
        max_missing = int(request.query_params.get('max_missing', 3))

        if not pantry_items_lower:
            return Response({"results": []})

        todas_receitas = Receita.objects.filter(is_hidden_by_moderator=False)
        sugestoes = []

        for receita in todas_receitas:
            if not receita.ingredientes_structured:
                continue

            ingredientes_receita = {ing.get('nome', '').lower() for ing in receita.ingredientes_structured}
            ingredientes_em_comum = pantry_items_lower.intersection(ingredientes_receita)
            ingredientes_em_falta = list(ingredientes_receita - pantry_items_lower)

            percentagem_compatibilidade = (len(ingredientes_em_comum) / len(ingredientes_receita)) * 100
            
            if percentagem_compatibilidade >= 60 and len(ingredientes_em_falta) <= max_missing:
                sugestao = {
                    "receita": ReceitaSerializer(receita, context={'request': request}).data,
                    "ingredientes_em_falta": ingredientes_em_falta,
                    "percentagem_compatibilidade": round(percentagem_compatibilidade)
                }
                sugestoes.append(sugestao)
        
        sugestoes.sort(key=lambda x: (x['percentagem_compatibilidade'], -len(x['ingredientes_em_falta'])), reverse=True)

        return Response({"results": sugestoes[:10]})

class MarketplaceVendorsSearchView(generics.ListAPIView):
    queryset = LocalVendor.objects.filter(is_active=True).with_full_details()
    serializer_class = LocalVendorSerializer
    permission_classes = [AllowAny]
    filter_backends = [filters.SearchFilter]
    search_fields = ['name', 'description', 'address', 'products__name', 'products__category']

    def get_queryset(self):
        queryset = super().get_queryset()
        ingredientes_query = self.request.query_params.get('ingredientes_faltando')
        
        if ingredientes_query:
            ingredientes_list = [ing.strip() for ing in ingredientes_query.split(',') if ing.strip()]
            
            queryset = queryset.filter(products__name__in=ingredientes_list).distinct()
            
        return queryset

class LeaderboardViewSet(viewsets.ViewSet):
    permission_classes = [AllowAny]

    @action(detail=False, methods=['get'], url_path='exploradores-locais')
    def exploradores_locais(self, request):
        cidade = request.query_params.get('cidade', None)

        check_ins = Publicacao.objects.filter(estabelecimento__isnull=False)

        if cidade:
            check_ins = check_ins.filter(estabelecimento__address__icontains=cidade)

        ranking_data = check_ins.values(
            'autor'
        ).annotate(
            check_in_count=Count('id')
        ).order_by(
            '-check_in_count'
        )

        user_ids = [data['autor'] for data in ranking_data if data['autor'] is not None]
        
        users = CustomUser.objects.filter(id__in=user_ids).with_full_details()
        
        user_map = {user.id: user for user in users}
        
        response_data = []
        for data in ranking_data:
            if data['autor'] in user_map:
                user_obj = user_map[data['autor']]
                user_serializer = PerfilCompletoUsuarioSerializer(user_obj, context={'request': request}, fields=['id', 'username', 'nome_completo', 'perfil'])
                response_data.append({
                    'user': user_serializer.data,
                    'check_in_count': data['check_in_count']
                })

        return Response(response_data[:20])

class LocalVendorViewSet(viewsets.ModelViewSet):
    queryset = LocalVendor.objects.filter(is_active=True).with_full_details()
    serializer_class = LocalVendorSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get_queryset(self):
        queryset = super().get_queryset()
        return queryset

    def perform_create(self, serializer):
        if LocalVendor.objects.filter(user=self.request.user).exists():
            raise ValidationError("Você já possui um perfil de vendedor.")
        serializer.save(user=self.request.user)

class VendorProductViewSet(viewsets.ModelViewSet):
    queryset = VendorProduct.objects.filter(is_available=True)
    serializer_class = VendorProductSerializer
  
    permission_classes = [IsOwnerOrReadOnlyForBusiness] 
    permission_classes = [IsAuthenticatedOrReadOnly] 
    
    def get_queryset(self):
        return self.queryset.filter(vendor__id=self.kwargs['vendor_pk'])

    def perform_create(self, serializer):
        vendor = get_object_or_404(LocalVendor, pk=self.kwargs['vendor_pk'], user=self.request.user)
        serializer.save(vendor=vendor)
# saborconecta_project/saborconecta_backend/receitas/views.py
# Adicione nos imports: Wallet, Transaction, WalletSerializer, TransactionSerializer

class WalletViewSet(viewsets.GenericViewSet):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = WalletSerializer

    def get_queryset(self):
        return Wallet.objects.filter(user=self.request.user)

    @action(detail=False, methods=['get'], url_path='summary')
    def summary(self, request):
        wallet = get_object_or_404(Wallet, user=request.user)
        serializer = self.get_serializer(wallet)
        return Response(serializer.data)

    @action(detail=False, methods=['get'], url_path='transactions')
    def transactions(self, request):
        wallet = get_object_or_404(Wallet, user=request.user)
        transactions = wallet.transactions.order_by('-created_at')
        
        # Paginação
        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(transactions, request)
        serializer = TransactionSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)

   # saborconecta_project/saborconecta_backend/receitas/views.py

# NOVO: Adicione esta ViewSet para o Carrinho antes da WalletViewSet
class CartViewSet(viewsets.ViewSet):
    """
    Uma ViewSet para gerir o carrinho de compras armazenado na sessão do utilizador.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get_cart(self, request):
        # Obtém o carrinho da sessão ou inicializa um dicionário vazio
        return request.session.get('cart', {})

    def set_cart(self, request, cart_data):
        # Guarda o carrinho na sessão
        request.session['cart'] = cart_data
        request.session.modified = True

    @action(detail=False, methods=['get'], url_path='view')
    def view_cart(self, request):
        """Retorna o conteúdo atual do carrinho."""
        cart = self.get_cart(request)
        product_ids = cart.keys()
        
        products = VendorProduct.objects.filter(id__in=product_ids)
        product_map = {str(p.id): p for p in products}

        cart_content = []
        for product_id, item_data in cart.items():
            product = product_map.get(product_id)
            if product:
                cart_content.append({
                    'product_id': product.id,
                    'quantity': item_data.get('quantity', 0),
                    'title': product.name,
                    'price_cents': int((product.sale_price or product.price) * 100),
                    'image_url': product.image.url if product.image else None,
                    'vendor_id': product.vendor.id,
                })

        return Response(cart_content)

    @action(detail=False, methods=['post'], url_path='set')
    def set_cart_items(self, request):
        """Substitui o carrinho inteiro com os itens fornecidos."""
        items = request.data.get('items', [])
        new_cart = {}
        for item in items:
            product_id = str(item.get('product_id'))
            quantity = int(item.get('quantity', 1))
            if product_id and quantity > 0:
                new_cart[product_id] = {'quantity': quantity}
        
        self.set_cart(request, new_cart)
        return self.view_cart(request)

    @action(detail=False, methods=['post'], url_path='clear')
    def clear_cart(self, request):
        """Limpa todos os itens do carrinho."""
        self.set_cart(request, {})
        return Response(status=status.HTTP_204_NO_CONTENT)


# ATUALIZADO: Adicione a lógica completa ao CheckoutViewSet
class CheckoutViewSet(viewsets.ViewSet):
    permission_classes = [permissions.IsAuthenticated]

    @action(detail=False, methods=['post'], url_path='create-order')
    def create_order(self, request):
        """
        Cria um pedido a partir dos itens do carrinho e processa o pagamento com a carteira.
        Esta operação é atómica: ou tudo funciona, ou nada é alterado na base de dados.
        """
        cart_items = request.data.get('items', [])
        payment_method = request.data.get('payment_method')

        if not cart_items:
            return Response({"detail": "O carrinho não pode estar vazio."}, status=status.HTTP_400_BAD_REQUEST)
        if payment_method != 'wallet':
            return Response({"detail": "Atualmente, apenas o pagamento com a carteira é suportado."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            with transaction.atomic():
                # Inicia a transação atómica
                total_cents = 0
                order_items_to_create = []
                
                # Cria a Ordem principal com total zero, que será atualizado
                new_order = Order.objects.create(user=request.user, total_cents=0)

                for item in cart_items:
                    product_id = item.get('product_id')
                    quantity = int(item.get('quantity', 1))

                    if not product_id or quantity <= 0:
                        raise ValidationError("Item inválido no carrinho.")

                    # Usa select_for_update() para bloquear a linha do produto e evitar race conditions no estoque
                    product = VendorProduct.objects.select_for_update().get(pk=product_id)

                    # Validação de estoque
                    if product.stock is not None and product.stock < quantity:
                        raise ValidationError(f"Estoque insuficiente para o produto '{product.name}'. Restam apenas {product.stock} unidades.")

                    price_cents = int((product.sale_price or product.price) * 100)
                    total_cents += price_cents * quantity
                    
                    order_items_to_create.append(
                        OrderItem(
                            order=new_order,
                            product=product,
                            vendor=product.vendor,
                            quantity=quantity,
                            price_per_unit_cents=price_cents
                        )
                    )
                    
                    # Decrementa o estoque
                    if product.stock is not None:
                        product.stock -= quantity
                        product.save(update_fields=['stock'])

                # Cria todos os itens do pedido de uma só vez para otimização
                OrderItem.objects.bulk_create(order_items_to_create)
                
                # Atualiza o total final do pedido
                new_order.total_cents = total_cents
                
                # Processa o pagamento com a carteira
                wallet = get_object_or_404(Wallet, user=request.user)
                if wallet.balance_cents < total_cents:
                    raise ValidationError("Saldo insuficiente na carteira para completar a compra.")

                wallet.balance_cents -= total_cents
                wallet.save(update_fields=['balance_cents'])

                # Cria o registo da transação de compra
                Transaction.objects.create(
                    wallet=wallet,
                    amount_cents=-total_cents,
                    transaction_type='PURCHASE',
                    status='COMPLETED',
                    description=f'Compra do Pedido #{new_order.id}',
                    content_object=new_order
                )
                
                # Atualiza o status do pedido para indicar que o pagamento foi bem-sucedido
                new_order.status = 'PROCESSING'
                new_order.save()

        except VendorProduct.DoesNotExist:
            return Response({"detail": "Um ou mais produtos no seu carrinho não foram encontrados."}, status=status.HTTP_404_NOT_FOUND)
        except ValidationError as e:
            # Erros de validação (ex: saldo ou estoque insuficiente) retornam 400
            return Response({"detail": e.detail}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            # Outros erros inesperados
            logger.error(f"Erro inesperado no checkout: {e}", exc_info=True)
            return Response({"detail": "Ocorreu um erro inesperado ao processar o seu pedido."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        # Se tudo correu bem, retorna o pedido criado
        serializer = OrderSerializer(new_order)
        return Response(serializer.data, status=status.HTTP_201_CREATED)




class CartView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        items = _USER_CARTS.get(request.user.id, [])
        return Response({"items": items})

    def put(self, request):
        items = request.data.get("items", [])
        if not isinstance(items, list):
            items = []
        _USER_CARTS[request.user.id] = items
        return Response({"items": items})

    def delete(self, request):
        _USER_CARTS.pop(request.user.id, None)
        return Response({"items": []})


class UnreadCountView(APIView):
    permission_classes = [IsAuthenticated]
    def get(self, request):
        return Response({"count": 0})