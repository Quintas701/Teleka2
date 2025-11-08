# saborconecta_project//receitas/serializers.py
import json
import re
from rest_framework import serializers
from django.contrib.auth import authenticate
from django.db import transaction
from django.utils import timezone
from django.contrib.contenttypes.models import ContentType
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import UploadedFile
from django.core.files import File
import logging
from .models import LocalVendor, VendorProduct
from django.contrib.auth import get_user_model
User = get_user_model()

# Importações GIS
from django.contrib.gis.geos import GEOSGeometry, Point

# Importações de todos os modelos
from .models import (
    CustomUser, PerfilUsuario, Receita, Publicacao, Adoro, Comentario, Seguir,
    Conversa, Mensagem, Grupo, Estabelecimento, Favorito, ReacaoCulinaria,
    GroupMember, GroupMembershipRequest, Notificacao, RecipeCollection,
    Contest, ContestSubmission, MealPlan, ShoppingList, GroupEvent,
    LocalVendor, VendorProduct, RecipeInteraction, PantryItem,
    AvaliacaoEstabelecimento, MenuItem, Promotion, ReceitaStep,Badge, UserBadge, FidelityProgram, UserFidelityPoints, CheckIn,
    RecipeCollectionItem, ContestPrize, ContestVote, MealPlanRecipe, ShoppingListItem,
    GroupInviteLink, ImagemPost, REACTION_TYPES_CHOICES, Wallet, Transaction, Order, OrderItem, AvaliacaoProduto
)
from .models import RecipeCollectionItem  


logger = logging.getLogger(__name__)

# =============================================================================
# Mapeamento de Serializers
# =============================================================================
CONTENT_SERIALIZER_MAP = {
    # ... (o seu CONTENT_SERIALIZER_MAP continua aqui, sem alterações) ...
    'receita': {
        'serializer': 'ReceitaSerializer',
        'fields': [
            'id', 'titulo', 'descricao', 'image_url', 'video_url', 'autor',
            'grupo_info', 'adoros_count', 'comentarios_count', 'has_current_user_liked',
            'has_current_user_favorited', 'reacoes_culinarias_counts', 'has_current_user_reacted',
            'dificuldade', 'categoria',
        ]
    },
    'publicacao': {
        'serializer': 'PublicacaoSerializer',
        'fields': [
            'id', 'texto', 'video_url', 'video_thumbnail_url', 'imagens',
            'autor', 'estabelecimento_info', 'grupo_info', 'adoros_count',
            'comentarios_count', 'has_current_user_liked', 'has_current_user_favorited',
            'reacoes_culinarias_counts', 'has_current_user_reacted',
        ]
    },
    'estabelecimento': {
        'serializer': 'EstabelecimentoSerializer',
        'fields': [
            'id', 'name', 'description', 'profile_picture_url', 'cover_photo_url',
            'average_rating', 'total_reviews', 'address', 'phone_number', 'website'
        ]
    },
    'grupo': {
        'serializer': 'BasicGroupSerializer',
        'fields': ['id', 'name', 'photo_url', 'is_private', 'tipo_grupo', 'members_count']
    },
    'customuser': {
        'serializer': 'BasicUserSerializer',
        'fields': ['id', 'username', 'nome_completo', 'avatar_url', 'is_following']
    },
    'comentario': {
        'serializer': 'ComentarioSerializer',
        'fields': ['id', 'texto', 'utilizador', 'data_criacao', 'adoros_count', 'has_current_user_liked']
    },
    'avaliacaoestabelecimento': {
        'serializer': 'AvaliacaoEstabelecimentoSerializer',
        'fields': ['id', 'rating', 'comment', 'user', 'estabelecimento']
    },
    'contest': {
        'serializer': 'ContestSerializer',
        'fields': ['id', 'title', 'status', 'start_date', 'end_date', 'submissions_count', 'winning_submission']
    },
    'contestsubmission': {
        'serializer': 'ContestSubmissionSerializer',
        'fields': ['id', 'title', 'user', 'votes_count']
    },
    'mealplan': {
        'serializer': 'MealPlanSerializer',
        'fields': ['id', 'name', 'is_collaborative', 'recipes_count', 'creator', 'group_info']
    },

    'shoppinglist': {
        'serializer': 'ShoppingListSerializer',
        'fields': ['id', 'name', 'is_collaborative', 'items_count', 'creator', 'group_info', 'from_meal_plan']
    },
    'groupevent': {
        'serializer': 'GroupEventSerializer',
        'fields': ['id', 'title', 'start_time', 'end_time', 'location', 'group_info', 'creator_info']
    },
    'menuitem': {
        'serializer': 'MenuItemSerializer',
        'fields': ['id', 'name', 'price', 'category', 'image_url']
    },
    'promotion': {
        'serializer': 'PromotionSerializer',
        'fields': ['id', 'title', 'discount_percentage', 'fixed_discount', 'image_url']
    },
    'pantryitem': {
        'serializer': 'PantryItemSerializer',
        'fields': ['id', 'name', 'quantity', 'unit', 'expiration_date', 'is_perishable']
    },
}

# =============================================================================
# Mixins (DEFINA TODOS OS SEUS MIXINS PRIMEIRO)
# =============================================================================


# Mock de serializers e mixins para o exemplo ser completo

# Mock de serializers e mixins
class DynamicFieldsModelSerializer(serializers.ModelSerializer):
    def __init__(self, *args, **kwargs):
        fields = kwargs.pop('fields', None)
        super().__init__(*args, **kwargs)
        if fields is not None:
            allowed = set(fields)
            if 'id' in self.fields:
                allowed.add('id')
            if 'pk' in self.fields:
                allowed.add('pk')
            existing = set(self.fields)
            for field_name in existing - allowed:
                self.fields.pop(field_name)

class MediaURLMixin:
    def _get_media_url(self, file_field):
        if file_field and hasattr(file_field, 'url') and file_field.name:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(file_field.url)
            return file_field.url
        return None

    def _handle_file_field(self, instance, field_name, new_file_or_none_str):
        current_file = getattr(instance, field_name)
        file_changed = False

        if isinstance(new_file_or_none_str, (File, UploadedFile)):
            if current_file and current_file != new_file_or_none_str:
                current_file.delete(save=False)
                logger.debug(f"MediaURLMixin: Deletando arquivo antigo para {instance.__class__.__name__}.{field_name} (ID: {instance.pk}).")
            setattr(instance, field_name, new_file_or_none_str)
            file_changed = True
        elif (new_file_or_none_str == '' or (new_file_or_none_str is None and field_name in self.initial_data and self.initial_data[field_name] is None)) and current_file:
            current_file.delete(save=False)
            setattr(instance, field_name, None)
            file_changed = True
            logger.debug(f"MediaURLMixin: Removendo arquivo existente para {instance.__class__.__name__}.{field_name} (ID: {instance.pk}) explicitamente.")

        return file_changed

class ContentSerializerMixin(serializers.Serializer):
    def get_adoros_count(self, obj):
        return getattr(obj, 'adoros_count', 0)
    def get_comentarios_count(self, obj):
        return getattr(obj, 'comentarios_count', 0)
    def get_has_current_user_liked(self, obj):
        return getattr(obj, 'has_current_user_liked', False)
    def get_has_current_user_favorited(self, obj):
        return getattr(obj, 'has_current_user_favorited', False)
    def get_reacoes_culinarias_counts(self, obj):
        return getattr(obj, 'reacoes_culinarias_counts', {})
    def get_has_current_user_reacted(self, obj):
        return getattr(obj, 'has_current_user_reacted', None)

# --- INÍCIO DA CORREÇÃO ---
class OwnableContentValidationMixin(serializers.Serializer):
    """
    Valida/normaliza autor, grupo e (quando existir no model) estabelecimento,
    garantindo que só setamos campos que existem no model do serializer.
    """
    def _validate_content_ownership(self, data, request_user, instance=None, content_label="Conteúdo"):
        # Descobre os campos reais do model deste serializer
        model = getattr(getattr(self, 'Meta', None), 'model', None)
        field_names = {f.name for f in model._meta.get_fields()} if model else set()

        final_grupo = data.get('grupo', None)
        final_estabelecimento = data.get('estabelecimento', None)

        # Lógica de propriedade exclusiva
        if final_estabelecimento:
            # Se for de um estabelecimento, o autor pessoal deve ser NULO.
            if 'autor' in field_names:
                data['autor'] = None
            if 'estabelecimento' in field_names:
                data['estabelecimento'] = final_estabelecimento
            if 'grupo' in field_names:
                data['grupo'] = None
        elif final_grupo:
            # Se for de um grupo, o autor é o utilizador logado, e o estabelecimento é NULO.
            if 'autor' in field_names:
                data['autor'] = request_user
            if 'estabelecimento' in field_names:
                data['estabelecimento'] = None
            if 'grupo' in field_names:
                data['grupo'] = final_grupo
        else:
            # Se for pessoal, o autor é o utilizador logado, e os outros são NULOS.
            if 'autor' in field_names:
                data['autor'] = request_user
            if 'estabelecimento' in field_names:
                data['estabelecimento'] = None
            if 'grupo' in field_names:
                data['grupo'] = None

        return data
# --- FIM DA CORREÇÃO ---

class CollaborativeOwnershipMixin(serializers.Serializer):
    # Lógica de validação de propriedade colaborativa
    pass

# =============================================================================
# Serializers de Autenticação Leves (DEFINIDOS DEPOIS DOS MIXINS)
# =============================================================================

class SimplePerfilUsuarioSerializer(serializers.ModelSerializer, MediaURLMixin):
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = PerfilUsuario
        fields = ('avatar_url', 'cidade', 'pais')

    def get_avatar_url(self, obj):
        return self._get_media_url(obj.avatar)

class AuthUserSerializer(serializers.ModelSerializer):
    perfil = SimplePerfilUsuarioSerializer(source='perfilusuario', read_only=True)
    is_establishment_owner = serializers.SerializerMethodField()
    establishment_info = serializers.SerializerMethodField()

    class Meta:
        model = CustomUser
        fields = (
            'id', 'username', 'email', 'first_name', 'last_name',
            'perfil', 'is_establishment_owner', 'establishment_info'
        )

    def get_is_establishment_owner(self, obj):
        return hasattr(obj, 'estabelecimento_perfil')

    def get_establishment_info(self, obj):
        if hasattr(obj, 'estabelecimento_perfil'):
            est = obj.estabelecimento_perfil
            return {'id': est.id, 'name': est.name}
        return None

# ... (Resto do ficheiro serializers.py continua aqui sem alterações) ...

# =============================================================================
# Serializers Básicos (Definidos ANTES dos Serializers que os utilizam)
# =============================================================================

class PerfilUsuarioSerializer(DynamicFieldsModelSerializer, MediaURLMixin):
    avatar_url = serializers.SerializerMethodField()
    is_vegan = serializers.BooleanField(required=False, allow_null=True)
    preferred_cuisines = serializers.JSONField(required=False, default=list, binary=False)
    dietary_restrictions = serializers.JSONField(required=False, default=list, binary=False)

    current_latitude = serializers.SerializerMethodField(help_text="Latitude da localização atual do usuário.")
    current_longitude = serializers.SerializerMethodField(help_text="Longitude da localização atual do usuário.")

    class Meta:
        model = PerfilUsuario
        fields = [
            'data_aniversario', 'avatar', 'avatar_url', 'prato_preferido',
            'nivel_cozinha', 'melhores_habilidades',
            'is_vegan', 'preferred_cuisines', 'dietary_restrictions',
            'current_location',
            'current_latitude', 'current_longitude',
            'last_location_update'
        ]
        read_only_fields = ['current_latitude', 'current_longitude', 'last_location_update', 'avatar_url']
        extra_kwargs = {
            'avatar': {'required': False, 'write_only': True},
            'numero_telefone': {'min_length': 9, 'max_length': 15, 'allow_blank': True, 'trim_whitespace': True},
            'sobrenome': {'allow_blank': True, 'trim_whitespace': True},
            'pais': {'allow_blank': True, 'trim_whitespace': True},
            'cidade': {'allow_blank': True, 'trim_whitespace': True},
            'prato_preferido': {'allow_blank': True, 'trim_whitespace': True},
            'sexo': {'allow_blank': True},
            'nivel_cozinha': {'allow_blank': True},
            'melhores_habilidades': {'allow_blank': True},
            'current_location': {'write_only': True, 'required': False, 'allow_null': True},
        }

    def get_avatar_url(self, obj):
        return self._get_media_url(obj.avatar)

    def get_current_latitude(self, obj):
        return obj.current_location.y if obj.current_location else None

    def get_current_longitude(self, obj):
        return obj.current_location.x if obj.current_location else None

    def validate_numero_telefone(self, value):
        if value and not re.fullmatch(r'^\+?\d{9,15}$', value.replace(' ', '')):
            raise serializers.ValidationError("O número de telefone deve conter apenas dígitos e opcionalmente um '+' inicial, com 9 a 15 caracteres.")
        return value

    def validate_preferred_cuisines(self, value):
        if not isinstance(value, list):
            raise serializers.ValidationError("Culinárias preferidas deve ser uma lista de strings.")
        if any(not isinstance(item, str) or not item.strip() for item in value):
            raise serializers.ValidationError("Culinárias preferidas deve conter apenas strings não vazias.")
        return [item.strip() for item in value]

    def validate_dietary_restrictions(self, value):
        if not isinstance(value, list):
            raise serializers.ValidationError("Restrições dietéticas devem ser uma lista de strings.")
        if any(not isinstance(item, str) or not item.strip() for item in value):
            raise serializers.ValidationError("Restrições dietéticas devem conter apenas strings não vazias.")
        return [item.strip() for item in value]

    def update(self, instance, validated_data):
        current_location_data = validated_data.pop('current_location', None)
        if current_location_data is not None:
            instance.current_location = current_location_data
            if current_location_data:
                 instance.last_location_update = timezone.now()
            else:
                 instance.last_location_update = None

        return super().update(instance, validated_data)

class BasicMealPlanSerializer(DynamicFieldsModelSerializer):
    class Meta:
        model = MealPlan
        fields = ['id', 'name']
        
class BasicUserSerializer(DynamicFieldsModelSerializer, MediaURLMixin):
    nome_completo = serializers.CharField(source='get_full_name', read_only=True)
    avatar_url = serializers.SerializerMethodField()
    is_following = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'username', 'first_name', 'last_name', 'email', 'nome_completo', 'avatar_url', 'is_following']
        read_only_fields = fields

    def get_avatar_url(self, obj):
        if hasattr(obj, 'perfilusuario') and obj.perfilusuario and obj.perfilusuario.avatar:
            return self._get_media_url(obj.perfilusuario.avatar)
        return None

    def get_is_following(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not (user and user.is_authenticated and obj and getattr(obj, 'id', None)):
            return False

        ct_user = ContentType.objects.get_for_model(User)
        # follower = current user ; followed = obj (autor)
        return Seguir.objects.filter(
            follower_content_type=ct_user,
            follower_object_id=user.id,
            followed_content_type=ct_user,
            followed_object_id=obj.id,
        ).exists()

class BasicGroupSerializer(DynamicFieldsModelSerializer, MediaURLMixin):
    photo_url = serializers.SerializerMethodField()
    cover_photo_url = serializers.SerializerMethodField()
    members_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Grupo
        fields = ['id', 'name', 'photo', 'photo_url', 'cover_photo', 'cover_photo_url', 'tipo_grupo', 'is_private', 'members_count']
        read_only_fields = ['photo_url', 'cover_photo_url', 'tipo_grupo', 'members_count']
        extra_kwargs = {
            'photo': {'write_only': True, 'required': False},
            'cover_photo': {'write_only': True, 'required': False},
            'is_private': {'required': False},
            'name': {'min_length': 3, 'max_length': 255, 'trim_whitespace': True},
            'description': {'allow_blank': True, 'trim_whitespace': True, 'required': False},
        }

    def get_photo_url(self, obj):
        return self._get_media_url(obj.photo)

    def get_cover_photo_url(self, obj):
        return self._get_media_url(obj.cover_photo)


class UserBasicSerializer(serializers.ModelSerializer):
    """
    Serializer compacto para representar o usuário em listagens/relacionamentos.
    Campos são genéricos para funcionar com seu CustomUser.
    """
    nome_completo = serializers.SerializerMethodField()
    profile_picture_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            'id',
            'username',
            'first_name',
            'last_name',
            'nome_completo',
            'profile_picture_url',
        )
        read_only_fields = fields

    def get_nome_completo(self, obj):
        # Tenta atributo/propriedade 'nome_completo' se existir; senão monta com first+last.
        full = getattr(obj, 'nome_completo', None)
        if full:
            # pode ser property/callable no seu modelo
            try:
                return full() if callable(full) else full
            except TypeError:
                return full
        first = getattr(obj, 'first_name', '') or ''
        last = getattr(obj, 'last_name', '') or ''
        name = f"{first} {last}".strip()
        return name or getattr(obj, 'username', '')

    def get_profile_picture_url(self, obj):
        # Compatível com diferentes nomes de campo de foto
        pic = getattr(obj, 'profile_picture', None) or getattr(obj, 'foto_perfil', None) or getattr(obj, 'avatar', None)
        if pic:
            try:
                return pic.url
            except Exception:
                return str(pic)
        return None


# --- INÍCIO DA CORREÇÃO ---
class BasicEstabelecimentoSerializer(DynamicFieldsModelSerializer, MediaURLMixin):
    profile_picture_url = serializers.SerializerMethodField()

    class Meta:
        model = Estabelecimento
        fields = ['id', 'name', 'profile_picture_url']
        read_only_fields = fields

    def get_profile_picture_url(self, obj):
        return self._get_media_url(obj.profile_picture)
# --- FIM DA CORREÇÃO ---

class BasicVendorSerializer(DynamicFieldsModelSerializer, MediaURLMixin):
    logo_url = serializers.SerializerMethodField()
    
    class Meta:
        model = LocalVendor
        fields = ['id', 'name', 'logo_url']
        read_only_fields = ['id', 'name', 'logo_url']

    def get_logo_url(self, obj):
        return self._get_media_url(obj.logo)

# ... (outros serializadores, mixins, etc.) ...

# =============================================================================
# NOVOS SERIALIZERS
# =============================================================================

class BadgeSerializer(serializers.ModelSerializer, MediaURLMixin):
    icon_url = serializers.SerializerMethodField()
    
    class Meta:
        model = Badge
        fields = ['id', 'name', 'description', 'icon', 'icon_url', 'is_active']
        read_only_fields = ['icon_url']
        extra_kwargs = {
            'icon': {'write_only': True, 'required': False}
        }
    
    def get_icon_url(self, obj):
        return self._get_media_url(obj.icon)

class UserBadgeSerializer(serializers.ModelSerializer):
    badge = BadgeSerializer(read_only=True)
    
    class Meta:
        model = UserBadge
        fields = ['id', 'badge', 'earned_at']
        read_only_fields = ['badge', 'earned_at']

class FidelityProgramSerializer(serializers.ModelSerializer):
    vendor_info = BasicVendorSerializer(source='vendor', read_only=True)

    class Meta:
        model = FidelityProgram
        fields = ['id', 'vendor', 'vendor_info', 'title', 'description', 'points_per_aoa', 'is_active']
        read_only_fields = ['vendor']

class UserFidelityPointsSerializer(serializers.ModelSerializer):
    vendor_info = BasicVendorSerializer(source='vendor', read_only=True)
    
    class Meta:
        model = UserFidelityPoints
        fields = ['id', 'user', 'vendor', 'vendor_info', 'points']
        read_only_fields = ['user', 'vendor_info']
        extra_kwargs = {
            'vendor': {'write_only': True}
        }

class CheckInSerializer(serializers.ModelSerializer):
    establishment_info = BasicEstabelecimentoSerializer(source='establishment', read_only=True)
    
    class Meta:
        model = CheckIn
        fields = ['id', 'user', 'establishment', 'establishment_info', 'location', 'created_at']
        read_only_fields = ['user', 'establishment_info', 'location', 'created_at']
        extra_kwargs = {
            'establishment': {'write_only': True}
        }
# SERIALIZERS BÁSICOS (Definidos no início para evitar NameError)
# =============================================================================
class BasicVendorSerializer(DynamicFieldsModelSerializer, MediaURLMixin):
    logo_url = serializers.SerializerMethodField()
    
    class Meta:
        model = LocalVendor
        fields = ['id', 'name', 'logo_url']
        read_only_fields = ['id', 'name', 'logo_url']

    def get_logo_url(self, obj):
        return self._get_media_url(obj.logo)
# Serializers Básicos (o resto do seu ficheiro começa aqui)
# =============================================================================

class DynamicFieldsModelSerializer(serializers.ModelSerializer):
    def __init__(self, *args, **kwargs):
        fields = kwargs.pop('fields', None)

        super().__init__(*args, **kwargs)

        if fields is not None:
            allowed = set(fields)

            if 'id' in self.fields:
                allowed.add('id')
            if 'pk' in self.fields:
                allowed.add('pk')

            existing = set(self.fields)

            for field_name in existing - allowed:
                self.fields.pop(field_name)

# =============================================================================
# Mixins Comuns (para reutilização de lógica entre serializers)
# =============================================================================

class MediaURLMixin:
    def _get_media_url(self, file_field):
        if file_field and hasattr(file_field, 'url') and file_field.name:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(file_field.url)
            return file_field.url
        return None

    def _handle_file_field(self, instance, field_name, new_file_or_none_str):
        current_file = getattr(instance, field_name)
        file_changed = False

        if isinstance(new_file_or_none_str, (File, UploadedFile)):
            if current_file and current_file != new_file_or_none_str:
                current_file.delete(save=False)
                logger.debug(f"MediaURLMixin: Deletando arquivo antigo para {instance.__class__.__name__}.{field_name} (ID: {instance.pk}).")
            setattr(instance, field_name, new_file_or_none_str)
            file_changed = True
        elif (new_file_or_none_str == '' or (new_file_or_none_str is None and field_name in self.initial_data and self.initial_data[field_name] is None)) and current_file:
            current_file.delete(save=False)
            setattr(instance, field_name, None)
            file_changed = True
            logger.debug(f"MediaURLMixin: Removendo arquivo existente para {instance.__class__.__name__}.{field_name} (ID: {instance.pk}) explicitamente.")

        return file_changed

# ... (o resto dos mixins) ...

# ----------------- INÍCIO DA SOLUÇÃO -----------------
# Mova a definição de AvaliacaoProdutoSerializer para AQUI,
# após a definição de todos os modelos importados.

# Novo Serializador para avaliação de produtos
class AvaliacaoProdutoSerializer(serializers.ModelSerializer):
    user = BasicUserSerializer(read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])

    class Meta:
        model = AvaliacaoProduto
        fields = ['id', 'user', 'produto', 'rating', 'comment', 'created_at']
        read_only_fields = ['user', 'produto', 'created_at']
        extra_kwargs = {
            'rating': {'required': True, 'min_value': 1, 'max_value': 5},
            'comment': {'required': False, 'allow_blank': True},
        }

    def validate(self, data):
        request_user = self.context['request'].user
        produto = self.context.get('produto')

        if not produto:
            raise serializers.ValidationError("Produto é obrigatório para criar uma avaliação.")
        if AvaliacaoProduto.objects.filter(user=request_user, produto=produto).exists():
            raise serializers.ValidationError("Você já avaliou este produto.", code='duplicate_review')

        return data
# ----------------- FIM DA SOLUÇÃO -----------------


class VendorProductSerializer(DynamicFieldsModelSerializer, MediaURLMixin):
    image_url = serializers.SerializerMethodField()
    average_rating = serializers.FloatField(read_only=True, allow_null=True)
    total_reviews = serializers.IntegerField(read_only=True)

    class Meta:
        model = VendorProduct
        fields = [
            'id', 'name', 'description', 'image', 'image_url', 'price', 
            'sale_price', 'unit', 'category', 'is_available', 'stock',
            'average_rating', 'total_reviews'
        ]
    
    def get_image_url(self, obj):
        return self._get_media_url(obj.image)

class OrderItemSerializer(serializers.ModelSerializer):
    product = VendorProductSerializer(read_only=True)
    
    class Meta:
        model = OrderItem
        fields = ['id', 'product', 'quantity', 'price_per_unit_cents']

class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    user = BasicUserSerializer(read_only=True)
    total = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = ['id', 'user', 'items', 'total', 'status', 'created_at']

    def get_total(self, obj):
        return obj.total_cents / 100
# Atualize LocalVendorSerializer para incluir o trust_score e badges
class LocalVendorSerializer(DynamicFieldsModelSerializer, MediaURLMixin):
    logo_url = serializers.SerializerMethodField()
    products = VendorProductSerializer(many=True, read_only=True)
    trust_score = serializers.FloatField(read_only=True)
    badges = serializers.SerializerMethodField()
    user = serializers.PrimaryKeyRelatedField(read_only=True)
    # ✅ novos campos para escrever localização
    lat = serializers.FloatField(write_only=True, required=False)
    lon = serializers.FloatField(write_only=True, required=False)

class Meta:
    model = LocalVendor
    fields = [
        'id','user','name','description','logo','phone_number',
        'address','is_active','products','trust_score','badges',
        'lat','lon',  # ✅ incluir
    ]
    read_only_fields = ['user','products','trust_score','badges']
        
    def get_logo_url(self, obj):
        return self._get_media_url(obj.logo)

    def get_badges(self, obj):
        badges = []
        if obj.is_verified: # Assumindo um campo is_verified no modelo
            badges.append("Verificado")
        if obj.trust_score and obj.trust_score > 8.0:
            badges.append("Vendedor de Ouro")
        return badges

    def create(self, validated_data):
        lat = validated_data.pop('lat', None)
        lon = validated_data.pop('lon', None)
        instance = super().create(validated_data)
        if lat is not None and lon is not None:
            instance.location = Point(float(lon), float(lat), srid=4326)
            instance.save(update_fields=['location'])
        return instance

    def update(self, instance, validated_data):
        lat = validated_data.pop('lat', None)
        lon = validated_data.pop('lon', None)
        instance = super().update(instance, validated_data)
        if lat is not None and lon is not None:
            instance.location = Point(float(lon), float(lat), srid=4326)
            instance.save(update_fields=['location'])
        return instance
    
    
class ContentSerializerMixin(serializers.Serializer):
    adoros_count = serializers.SerializerMethodField()
    comentarios_count = serializers.SerializerMethodField()
    has_current_user_liked = serializers.SerializerMethodField()
    has_current_user_favorited = serializers.SerializerMethodField()
    reacoes_culinarias_counts = serializers.SerializerMethodField()
    has_current_user_reacted = serializers.SerializerMethodField()

    def get_adoros_count(self, obj):
        return getattr(obj, 'adoros_count', 0)

    def get_comentarios_count(self, obj):
        return getattr(obj, 'comentarios_count', 0)

    def get_has_current_user_liked(self, obj):
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            if hasattr(obj, 'current_user_adoros') and obj.current_user_adoros is not None:
                return len(obj.current_user_adoros) > 0
        return False

    def get_has_current_user_favorited(self, obj):
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            if hasattr(obj, 'current_user_favoritos') and obj.current_user_favoritos is not None:
                return len(obj.current_user_favoritos) > 0
        return False

    def get_reacoes_culinarias_counts(self, obj):
        counts = {}
        for reaction_type, _ in REACTION_TYPES_CHOICES:
            prefetched_count_attr_name = f'reacoes_culinarias_type_{reaction_type}_count'
            if hasattr(obj, prefetched_count_attr_name):
                counts[reaction_type] = getattr(obj, prefetched_count_attr_name)
            else:
                counts[reaction_type] = 0
        return counts

    def get_has_current_user_reacted(self, obj):
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            if hasattr(obj, 'current_user_reacao_culinarias') and obj.current_user_reacao_culinarias:
                prefetched_list = getattr(obj, 'current_user_reacao_culinarias')
                if prefetched_list:
                    return prefetched_list[0].tipo_reacao
        return None

class GenericContentObjectMixin:
    def _get_content_object_instance(self, obj, prefetched_attr_map):
        prefetched_obj_list = getattr(obj, prefetched_attr_map.get(obj.content_type.model), [])
        content_obj = prefetched_obj_list[0] if prefetched_obj_list else None

        if not content_obj:
            logger.error(f"{self.__class__.__name__}: content_object for ID {obj.id} (model: {obj.content_type.model}, obj_id: {obj.object_id}) was NOT prefetched. This might result in an N+1 query.")
            try:
                model_class = obj.content_type.model_class()
                if model_class:
                    content_obj = model_class.objects.filter(pk=obj.object_id).first()
            except Exception as e:
                logger.error(f"{self.__class__.__name__} ERROR: Fallback direct query failed for {obj.content_type.model}:{obj.object_id} (ID {obj.id}): {e}", exc_info=True)
                return None
        return content_obj

    def _serialize_content_object(self, content_obj, model_name, context_for_nested):
        from . import serializers as app_serializers
        config = CONTENT_SERIALIZER_MAP.get(model_name)
        if not config:
            logger.warning(f"{self.__class__.__name__}: No matching serializer for model {model_name} in generic context. Returning None.")
            return None

        serializer_class = getattr(app_serializers, config['serializer'], None)

        if serializer_class and content_obj:
            try:
                context_for_nested_copy = context_for_nested.copy()
                if 'obj' in context_for_nested_copy:
                    del context_for_nested_copy['obj']
                if 'request' not in context_for_nested_copy and self.context.get('request'):
                    context_for_nested_copy['request'] = self.context['request']

                serialized_data = serializer_class(
                    content_obj,
                    context=context_for_nested_copy,
                    fields=config['fields']
                ).data
                logger.debug(f"{self.__class__.__name__} DEBUG: Successfully serialized content_object. Model: {model_name}, ID: {content_obj.pk}")
                return serialized_data
            except Exception as e:
                logger.error(f"{self.__class__.__name__} ERROR: Failed to serialize content_object {model_name}:{content_obj.pk}: {e}", exc_info=True)
                return None
        return None

class OwnableContentValidationMixin:
    """
    Valida/normaliza autor, grupo e (quando existir no model) estabelecimento,
    garantindo que só setamos campos que existem no model do serializer.
    """
    def _validate_content_ownership(self, data, request_user, instance=None, content_label="Conteúdo"):
        user = request_user

        # Se a sua lógica já determina esses valores, mantenha-a aqui:
        final_autor = user
        final_grupo = data.get('grupo', None)
        final_estabelecimento = data.get('estabelecimento', None)

        # Descobre os campos reais do model deste serializer
        model = getattr(getattr(self, 'Meta', None), 'model', None)
        field_names = {f.name for f in model._meta.get_fields()} if model else set()

        # autor
        if 'autor' in field_names:
            data['autor'] = final_autor
        else:
            data.pop('autor', None)

        # grupo
        if 'grupo' in field_names:
            data['grupo'] = final_grupo
        else:
            data.pop('grupo', None)

        # estabelecimento (só se o model tiver!)
        if 'estabelecimento' in field_names:
            data['estabelecimento'] = final_estabelecimento
        else:
            data.pop('estabelecimento', None)

        return data

class CollaborativeOwnershipMixin(serializers.Serializer):
    def _validate_collaborative_ownership(self, data, request_user, instance, content_type_name):
        is_creating = instance is None

        payload_group = data.get('group', serializers.empty)
        payload_creator = data.get('creator', serializers.empty)
        is_collaborative_from_data = data.get('is_collaborative', serializers.empty)
        collaborators_ids_from_data = data.get('collaborators_ids', serializers.empty)

        final_group = instance.group if instance and payload_group is serializers.empty else (payload_group if payload_group is not serializers.empty else None)
        final_creator = instance.creator if instance and payload_creator is serializers.empty else (payload_creator if payload_creator is not serializers.empty else None)
        final_is_collaborative = instance.is_collaborative if instance and is_collaborative_from_data is serializers.empty else (is_collaborative_from_data if is_collaborative_from_data is not serializers.empty else False)

        if is_creating and final_creator is serializers.empty and final_group is None:
            final_creator = request_user

        if final_creator and final_group:
            raise serializers.ValidationError(f"Uma {content_type_name} deve ter um criador OU um grupo associado, não ambos.", code='exclusive_owner_source')

        if not final_creator and not final_group:
            raise serializers.ValidationError(f"Uma {content_type_name} deve ser associada a um criador ou um grupo.", code=f'missing_owner_source_{content_type_name.lower().replace(" ", "_")}')

        if final_group:
            if not request_user.is_authenticated:
                raise serializers.ValidationError({"group": "Você precisa estar autenticado para associar a um grupo."}, code='not_authenticated')
            member = GroupMember.objects.filter(group=final_group, user=request_user).first()
            if not member or member.role not in ['creator', 'admin']:
                raise serializers.ValidationError({"group": f"Você não tem permissão para criar/gerenciar {content_type_name.lower()} neste grupo (não é admin/criador)."}, code='group_permission_denied')

        if final_group is not None and collaborators_ids_from_data is not serializers.empty and collaborators_ids_from_data:
            raise serializers.ValidationError({"collaborators_ids": f"Uma {content_type_name} associada a um grupo não deve ter colaboradores adicionados diretamente. Os membros do grupo já são os colaboradores."}, code=f'group_{content_type_name.lower().replace(" ", "_")}_cannot_have_direct_collaborators')

        if not final_is_collaborative and final_group is None and collaborators_ids_from_data is not serializers.empty and collaborators_ids_from_data:
             raise serializers.ValidationError({"collaborators_ids": f"{content_type_name}s não colaborativas e não associadas a grupo não podem ter colaboradores diretos."}, code=f'non_collaborative_cannot_have_collaborators_{content_type_name.lower().replace(" ", "_")}')

        if is_creating and final_is_collaborative and final_group is None:
            if collaborators_ids_from_data is serializers.empty or not collaborators_ids_from_data:
                data['collaborators_ids'] = [request_user.id]
            else:
                 if request_user and request_user.id not in collaborators_ids_from_data:
                     data['collaborators_ids'].append(request_user.id)

        data['creator'] = final_creator
        data['group'] = final_group
        data['is_collaborative'] = final_is_collaborative
        data['_collaborators_ids_to_process'] = collaborators_ids_from_data if collaborators_ids_from_data is not serializers.empty else (list(instance.collaborators.all().values_list('id', flat=True)) if instance else [])

        return data


# =============================================================================
# Serializer de Notificação (depende de BasicUserSerializer)
# =============================================================================

class NotificacaoSerializer(DynamicFieldsModelSerializer, GenericContentObjectMixin):
    sender_info = BasicUserSerializer(read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])
    content_object_url = serializers.SerializerMethodField()
    content_object_title = serializers.SerializerMethodField()

    _prefetched_content_attr_map = {
        'publicacao': 'prefetched_publicacao_content',
        'receita': 'prefetched_receita_content',
        'customuser': 'prefetched_user_content',
        'comentario': 'prefetched_comentario_content',
        'estabelecimento': 'prefetched_estabelecimento_content',
        'conversa': 'prefetched_conversa_content',
        'avaliacaoestabelecimento': 'prefetched_avaliacaoestabelecimento_content',
        'grupo': 'prefetched_grupo_content',
        'groupmembershiprequest': 'prefetched_groupmembershiprequest_content',
        'contest': 'prefetched_contest_content',
        'contestsubmission': 'prefetched_contestsubmission_content',
        'mealplan': 'prefetched_mealplan_content',
        'shoppinglist': 'prefetched_shoppinglist_content',
        'groupevent': 'prefetched_groupevent_content',
        'menuitem': 'prefetched_menuitem_content',
        'promotion': 'prefetched_promotion_content',
        'pantryitem': 'prefetched_pantryitem_content',
    }

    class Meta:
        model = Notificacao
        fields = [
            'id', 'user', 'sender_info', 'type', 'content_type', 'object_id',
            'text', 'read', 'created_at', 'content_object_url', 'content_object_title'
        ]
        read_only_fields = fields

    def get_content_object_url(self, obj):
        request = self.context.get('request')
        if not obj.content_object or not request:
            return None

        url_model_map = {
            'receita': '/api/receitas/',
            'publicacao': '/api/publicacoes/',
            'customuser': '/api/users/',
            'comentario': '/api/comments/',
            'estabelecimento': '/api/establishments/',
            'conversa': '/api/conversas/',
            'avaliacaoestabelecimento': '/api/establishments/',
            'grupo': '/api/groups/',
            'groupmembershiprequest': '/api/groups/',
            'contest': '/api/contests/',
            'contestsubmission': '/api/contests/',
            'mealplan': '/api/meal-plans/',
            'shoppinglist': '/api/shopping-lists/',
            'groupevent': '/api/groups/',
            'menuitem': '/api/establishments/',
            'promotion': '/api/establishments/',
            'pantryitem': '/api/pantry/',
        }
        model_name = obj.content_type.model

        base_path = url_model_map.get(model_name)

        if not base_path:
            logger.warning(f"NotificacaoSerializer: No URL path defined for content_type model: {model_name}")
            return None

        if model_name == 'avaliacaoestabelecimento':
            content_obj = self._get_content_object_instance(obj, self._prefetched_content_attr_map)
            if content_obj and hasattr(content_obj, 'estabelecimento_id'):
                return request.build_absolute_uri(f'/api/establishments/{content_obj.estabelecimento_id}/reviews/{content_obj.id}/')
            return None
        elif model_name == 'groupmembershiprequest':
            content_obj = self._get_content_object_instance(obj, self._prefetched_content_attr_map)
            if content_obj and hasattr(content_obj, 'group_id'):
                return request.build_absolute_uri(f'/api/groups/{content_obj.group_id}/requests/')
            return None
        elif model_name == 'contestsubmission':
            content_obj = self._get_content_object_instance(obj, self._prefetched_content_attr_map)
            if content_obj and hasattr(content_obj, 'contest_id'):
                return request.build_absolute_uri(f'/api/contests/{content_obj.contest_id}/submissions/{content_obj.id}/')
            return None
        elif model_name == 'groupevent':
            content_obj = self._get_content_object_instance(obj, self._prefetched_content_attr_map)
            if content_obj and hasattr(content_obj, 'group_id'):
                return request.build_absolute_uri(f'/api/groups/{content_obj.group_id}/events/{content_obj.id}/')
            return None
        elif model_name == 'menuitem':
            content_obj = self._get_content_object_instance(obj, self._prefetched_content_attr_map)
            if content_obj and hasattr(content_obj, 'estabelecimento_id'):
                return request.build_absolute_uri(f'/api/establishments/{content_obj.estabelecimento_id}/menu-items/{content_obj.id}/')
            return None
        elif model_name == 'promotion':
            content_obj = self._get_content_object_instance(obj, self._prefetched_content_attr_map)
            if content_obj and hasattr(content_obj, 'estabelecimento_id'):
                return request.build_absolute_uri(f'/api/establishments/{content_obj.estabelecimento_id}/promotions/{content_obj.id}/')
            return None

        return request.build_absolute_uri(f'{base_path}{obj.object_id}/')

    def get_content_object_title(self, obj):
        content_obj = self._get_content_object_instance(obj, self._prefetched_content_attr_map)

        if content_obj:
            model_name = obj.content_type.model
            if model_name == 'publicacao':
                if content_obj.texto:
                    return content_obj.texto[:50] + '...' if len(content_obj.texto) > 50 else content_obj.texto
                return f"publicação de {content_obj.autor.username if content_obj.autor else (content_obj.estabelecimento.name if content_obj.estabelecimento else (content_obj.grupo.name if content_obj.grupo else ''))}"
            elif model_name == 'receita':
                return content_obj.titulo
            elif model_name == 'customuser':
                return content_obj.get_full_name() or content_obj.username
            elif model_name == 'comentario':
                text = content_obj.texto
                if text:
                    return text[:50] + '...' if len(text) > 50 else text
                return f"comentário de {content_obj.utilizador.username}"
            elif model_name == 'estabelecimento':
                return content_obj.name
            elif model_name == 'conversa':
                if content_obj.is_group and content_obj.group_obj:
                    return f"conversa de grupo: {content_obj.group_obj.name}"
                other_participant = content_obj.participantes.exclude(id=obj.user.id).first()
                return f"conversa privada com {other_participant.username if other_participant else 'alguém'}"
            elif model_name == 'avaliacaoestabelecimento':
                return f"avaliação de {content_obj.estabelecimento.name}" if content_obj.estabelecimento else 'avaliação de estabelecimento'
            elif model_name == 'grupo':
                return content_obj.name
            elif model_name == 'groupmembershiprequest':
                return f"solicitação para o grupo '{content_obj.group.name}'" if content_obj.group else 'solicitação de grupo'
            elif model_name == 'contest':
                return content_obj.title
            elif model_name == 'contestsubmission':
                return content_obj.title
            elif model_name == 'mealplan':
                return content_obj.name
            elif model_name == 'shoppinglist':
                return content_obj.name
            elif model_name == 'groupevent':
                return content_obj.title
            elif model_name == 'menuitem':
                return f"item de menu: {content_obj.name} ({content_obj.estabelecimento.name})"
            elif model_name == 'promotion':
                return f"promoção: {content_obj.title} ({content_obj.estabelecimento.name})"
            elif model_name == 'pantryitem':
                return f"item na despensa: {content_obj.name}"
        return f"item do tipo: {obj.content_type.model} (ID: {obj.object_id})"

# =============================================================================
# Serializers de Autenticação e Perfil de Usuário
# =============================================================================
class RegisterUserSerializer(serializers.ModelSerializer):
    perfilusuario = PerfilUsuarioSerializer(required=False, write_only=True)
    confirm_password = serializers.CharField(write_only=True, required=True)
    
    # CORREÇÃO 1: Definir explicitamente o campo username como não obrigatório
    # Isto sobrepõe o comportamento padrão do modelo User.
    username = serializers.CharField(required=False, allow_blank=True)

    class Meta:
        model = User
        fields = (
            'id', 'username', 'email', 'first_name', 'last_name', 
            'password', 'confirm_password', 'perfilusuario'
        )
        extra_kwargs = {
            'password': {'write_only': True},
            'first_name': {'required': False},
            'last_name': {'required': False},
        }

    def validate_username(self, value):
        """
        CORREÇÃO 2: Mover a validação de username para um método 'validate_fieldname'.
        Isto garante que a validação só é executada se um username for fornecido.
        """
        if value and User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError("Este nome de utilizador já está em uso.")
        return value

    def validate(self, data):
        """
        A validação geral agora foca-se na password e na geração do username.
        """
        if data['password'] != data['confirm_password']:
            raise serializers.ValidationError({"confirm_password": "As senhas não coincidem."})

        if User.objects.filter(email__iexact=data['email']).exists():
            raise serializers.ValidationError({"email": "Este email já está em uso."})

        if not data.get('username'):
            base_username = data['email'].split('@')[0].replace('.', '').replace('+', '')
            base_username = re.sub(r'[^\w]', '', base_username)
            if not base_username: base_username = 'user'
            
            counter = 1
            generated_username = base_username
            while User.objects.filter(username__iexact=generated_username).exists():
                generated_username = f"{base_username}{counter}"
                counter += 1
            data['username'] = generated_username
            logger.info(f"Generated unique username: {data['username']}")

        return data

    @transaction.atomic
    def create(self, validated_data):
        perfil_data = validated_data.pop('perfilusuario', {})
        validated_data.pop('confirm_password')
        
        user = User.objects.create_user(
            username=validated_data['username'],
            email=validated_data['email'],
            password=validated_data['password'],
            first_name=validated_data.get('first_name', ''),
            last_name=validated_data.get('last_name', '')
        )
        
        return user
    
class EmailAuthTokenSerializer(serializers.Serializer):
    """
    Serializer para autenticação de usuário via username ou email e senha, retornando um token.
    """
    login_identifier = serializers.CharField(
        label="Nome de utilizador ou Email",
        write_only=True
    )
    password = serializers.CharField(
        label="Senha",
        style={'input_type': 'password'},
        trim_whitespace=False,
        write_only=True
    )
    token = serializers.CharField(label="Token", read_only=True)

    def validate(self, attrs):
        login_identifier = attrs.get('login_identifier')
        password = attrs.get('password')

        if not login_identifier or not password:
            msg = ('Deves incluir "Nome de utilizador ou Email" e "Senha".')
            raise serializers.ValidationError(msg, code='authorization')

        user = None
        user = authenticate(request=self.context.get('request'), username=login_identifier, password=password)

        if not user:
            try:
                temp_user = User.objects.get(email__iexact=login_identifier)
                user = authenticate(request=self.context.get('request'), username=temp_user.username, password=password)
            except User.DoesNotExist:
                pass

        if not user:
            msg = ('Não foi possível autenticar com as credenciais fornecidas.')
            raise serializers.ValidationError(msg, code='authorization')

        attrs['user'] = user
        return attrs

class PerfilCompletoUsuarioSerializer(DynamicFieldsModelSerializer):
    perfil = PerfilUsuarioSerializer(source='perfilusuario', read_only=True)
    is_establishment_owner = serializers.SerializerMethodField()
    establishment_info = BasicEstabelecimentoSerializer(source='estabelecimento_perfil', read_only=True)

    followers_count = serializers.IntegerField(read_only=True)
    following_count = serializers.IntegerField(read_only=True)
    receitas_count = serializers.IntegerField(read_only=True)
    publicacoes_count = serializers.IntegerField(read_only=True)
    collections_count = serializers.IntegerField(read_only=True)
    meal_plans_count = serializers.IntegerField(read_only=True)
    shopping_lists_count = serializers.IntegerField(read_only=True)
    contests_created_count = serializers.IntegerField(read_only=True)
    contest_submissions_count = serializers.IntegerField(read_only=True)

    following_relations = serializers.SerializerMethodField()
    follower_relations = serializers.SerializerMethodField()
    publicacoes = serializers.SerializerMethodField()
    receitas_criadas = serializers.SerializerMethodField()
    group_memberships = serializers.SerializerMethodField()
    collections_created = serializers.SerializerMethodField()
    meal_plans_created = serializers.SerializerMethodField()
    shopping_lists_created = serializers.SerializerMethodField()
    is_following = serializers.BooleanField(read_only=True, default=False)


    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name',
            'perfil', 'is_establishment_owner', 'establishment_info',
            'followers_count', 'following_count', 'receitas_count', 'publicacoes_count',
            'collections_count', 'meal_plans_count', 'shopping_lists_count',
            'contests_created_count', 'contest_submissions_count',
            'following_relations', 'follower_relations', 'publicacoes', 'receitas_criadas',
            'group_memberships', 'collections_created', 'meal_plans_created', 'shopping_lists_created',
            'is_following'
        ]
        read_only_fields = fields

    def get_is_establishment_owner(self, obj):
        return hasattr(obj, 'estabelecimento_perfil') and obj.estabelecimento_perfil is not None

    def get_following_relations(self, obj):
        prefetched_following = getattr(obj, 'viewer_following_relations', [])
        from .serializers import BasicUserSerializer as TempBasicUserSerializer
        return TempBasicUserSerializer(
            [f.followed for f in prefetched_following],
            many=True,
            context={'request': self.context.get('request'), 'fields': ['id', 'username', 'nome_completo', 'avatar_url']}
        ).data

    def get_follower_relations(self, obj):
        prefetched_followers = getattr(obj, 'viewer_follower_relations', [])
        from .serializers import BasicUserSerializer as TempBasicUserSerializer
        return TempBasicUserSerializer(
            [f.follower for f in prefetched_followers],
            many=True,
            context={'request': self.context.get('request'), 'fields': ['id', 'username', 'nome_completo', 'avatar_url']}
        ).data

    def get_publicacoes(self, obj):
        prefetched_publicacoes = getattr(obj, 'publicacoes_criadas', [])
        from .serializers import PublicacaoSerializer as TempPublicacaoSerializer
        return TempPublicacaoSerializer(
            prefetched_publicacoes,
            many=True,
            context={'request': self.context.get('request'), 'fields': ['id', 'texto', 'video_url', 'video_thumbnail_url', 'imagens', 'data_publicacao']}
        ).data

    def get_receitas_criadas(self, obj):
        prefetched_receitas = getattr(obj, 'receitas_criadas', [])
        from .serializers import ReceitaSerializer as TempReceitaSerializer
        return TempReceitaSerializer(
            prefetched_receitas,
            many=True,
            context={'request': self.context.get('request'), 'fields': ['id', 'titulo', 'image_url', 'video_url', 'data_criacao']}
        ).data

    def get_group_memberships(self, obj):
        prefetched_memberships = getattr(obj, 'group_memberships', [])
        from .serializers import GroupMemberSerializer as TempGroupMemberSerializer
        return TempGroupMemberSerializer(
            prefetched_memberships,
            many=True,
            context={'request': self.context.get('request'), 'fields': ['id', 'group_info', 'role', 'joined_at']}
        ).data

    def get_collections_created(self, obj):
        prefetched_collections = getattr(obj, 'collections_created', [])
        from .serializers import RecipeCollectionSerializer as TempRecipeCollectionSerializer
        return TempRecipeCollectionSerializer(
            prefetched_collections,
            many=True,
            context={'request': self.context.get('request'), 'fields': ['id', 'name', 'description', 'is_public', 'is_collaborative', 'recipes_count']}
        ).data

    def get_meal_plans_created(self, obj):
        prefetched_meal_plans = getattr(obj, 'meal_plans_created', [])
        from .serializers import MealPlanSerializer as TempMealPlanSerializer
        return TempMealPlanSerializer(
            prefetched_meal_plans,
            many=True,
            context={'request': self.context.get('request'), 'fields': ['id', 'name', 'description', 'is_public', 'is_collaborative', 'recipes_count']}
        ).data

    def get_shopping_lists_created(self, obj):
        prefetched_shopping_lists = getattr(obj, 'shopping_lists_created', [])
        from .serializers import ShoppingListSerializer as TempShoppingListSerializer
        return TempShoppingListSerializer(
            prefetched_shopping_lists,
            many=True,
            context={'request': self.context.get('request'), 'fields': ['id', 'name', 'description', 'is_collaborative', 'items_count']}
        ).data

    def get_is_following(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False
        if request.user.id == obj.id:
            return False
        prefetched_is_following = getattr(obj, 'viewer_follower_relations', [])
        return len(prefetched_is_following) > 0


class ProfileUpdateSerializer(DynamicFieldsModelSerializer):
    perfil = PerfilUsuarioSerializer(required=False, partial=True)
    email = serializers.EmailField(required=False)
    username = serializers.CharField(max_length=150, required=False, trim_whitespace=True)
    clear_avatar = serializers.BooleanField(write_only=True, required=False, default=False,
                                            help_text="Defina como 'true' para remover o avatar existente.")

    class Meta:
        model = User
        fields = [
            'username', 'email', 'first_name', 'last_name', 'perfil', 'clear_avatar'
        ]
        extra_kwargs = {
            'first_name': {'required': False, 'allow_blank': True, 'trim_whitespace': True},
            'last_name': {'required': False, 'allow_blank': True, 'trim_whitespace': True},
        }

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exclude(id=self.instance.id).exists():
            raise serializers.ValidationError("Este email já está em uso por outro usuário.")
        return value

    def validate_username(self, value):
        if User.objects.filter(username__iexact=value).exclude(id=self.instance.id).exists():
            raise serializers.ValidationError("Este nome de usuário já está em uso por outro usuário.")
        return value

    @transaction.atomic
    def update(self, instance, validated_data):
        perfil_data = validated_data.pop('perfil', None)
        clear_avatar_flag = validated_data.pop('clear_avatar', False)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save(update_fields=validated_data.keys())

        perfil_instance, created = PerfilUsuario.objects.get_or_create(user=instance)

        if perfil_data is not None:
            new_avatar_file = perfil_data.pop('avatar', None)

            for attr, value in perfil_data.items():
                setattr(perfil_instance, attr, value)

            self.fields['perfil']._handle_file_field(perfil_instance, 'avatar', new_avatar_file if new_avatar_file is not None else ('' if clear_avatar_flag else None))

            perfil_instance.save()

        return instance

# =============================================================================
# Serializers de Conteúdo Principal (Receita, Publicação)
# =============================================================================
# --- ReceitaStepSerializer (serializador aninhado) ---
class ReceitaStepSerializer(serializers.ModelSerializer, MediaURLMixin):
    image_url = serializers.SerializerMethodField(read_only=True)
    video_url = serializers.SerializerMethodField(read_only=True)

    clear_image = serializers.BooleanField(write_only=True, required=False, default=False)
    clear_video = serializers.BooleanField(write_only=True, required=False, default=False)

    class Meta:
        model = ReceitaStep
        fields = ['id', 'order', 'description', 'image', 'video',
                  'image_url', 'video_url', 'clear_image', 'clear_video']
        extra_kwargs = {
            'image': {'write_only': True, 'required': False, 'allow_empty_file': True},
            'video': {'write_only': True, 'required': False, 'allow_empty_file': True},
        }

    def get_image_url(self, obj):
        return self._get_media_url(obj.image)

    def get_video_url(self, obj):
        return self._get_media_url(obj.video)

    @staticmethod
    def _handle_file_field(instance, field_name, incoming):
        if incoming is None:
            return
        if incoming == '':
            f = getattr(instance, field_name, None)
            if f:
                f.delete(save=False)
            setattr(instance, field_name, None)
        else:
            setattr(instance, field_name, incoming)

# --- ReceitaSerializer completo e corrigido ---









class ReceitaSerializer(
    DynamicFieldsModelSerializer,
    ContentSerializerMixin,
    MediaURLMixin,
    OwnableContentValidationMixin,
):
    # --------- Infos básicas / relações -----------
    autor = serializers.SerializerMethodField()
    grupo_info = serializers.SerializerMethodField()

    # --------- Media URLs normalizadas -----------
    image_url = serializers.SerializerMethodField()
    video_url = serializers.SerializerMethodField()

    clear_imagem = serializers.BooleanField(write_only=True, required=False, default=False)
    clear_video = serializers.BooleanField(write_only=True, required=False, default=False)

    autor_id = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.all(), write_only=True, required=False, allow_null=True, source="autor"
    )
    grupo_id = serializers.PrimaryKeyRelatedField(
        queryset=Grupo.objects.all(), write_only=True, required=False, allow_null=True, source="grupo"
    )

    video_type = serializers.CharField(source="get_video_type_display", read_only=True)
    passos = ReceitaStepSerializer(many=True, required=False, allow_empty=True)

    is_hidden_by_moderator = serializers.BooleanField(read_only=True)
    moderated_by = serializers.SerializerMethodField()
    moderation_reason = serializers.CharField(read_only=True)
    moderated_at = serializers.DateTimeField(read_only=True)

    # --------- Contagens / estado (SIEMPRE DISPONÍVEIS) -----------
    # Quando o queryset ANOTAR, usamos o valor anotado; senão, caímos no fallback calculado aqui.
    adoros_count = serializers.SerializerMethodField()
    comentarios_count = serializers.SerializerMethodField()
    has_current_user_liked = serializers.SerializerMethodField()
    has_current_user_favorited = serializers.SerializerMethodField()

    # Reações por tipo + reação do utilizador (calculados se não vierem anotados)
    reacoes_culinarias_counts = serializers.SerializerMethodField()
    has_current_user_reacted = serializers.SerializerMethodField()

    # --------- Geo helpers ----------
    latitude = serializers.SerializerMethodField()
    longitude = serializers.SerializerMethodField()
    input_latitude = serializers.FloatField(write_only=True, required=False, allow_null=True, min_value=-90, max_value=90)
    input_longitude = serializers.FloatField(write_only=True, required=False, allow_null=True, min_value=-180, max_value=180)

    class Meta:
        model = Receita
        fields = [
            "id",
            "autor",
            "titulo",
            "descricao",
            "ingredientes",
            "ingredientes_structured",
            "tempo_preparo_min",
            "tempo_cozimento_min",
            "rendimento",
            "rendimento_pessoas",
            "dificuldade",
            "categoria",
            "data_criacao",
            "data_atualizacao",
            "imagem",
            "video",
            "image_url",
            "video_url",
            "video_type",
            "clear_imagem",
            "clear_video",
            "comentarios_count",
            "adoros_count",
            "has_current_user_liked",
            "has_current_user_favorited",
            "reacoes_culinarias_counts",
            "has_current_user_reacted",
            "grupo_info",
            "passos",
            "location_point",
            "latitude",
            "longitude",
            "input_latitude",
            "input_longitude",
            "is_hidden_by_moderator",
            "moderated_by",
            "moderation_reason",
            "moderated_at",
            "autor_id",
            "grupo_id",
        ]
        read_only_fields = (
            "data_criacao",
            "data_atualizacao",
            "image_url",
            "video_url",
            "video_type",
            "comentarios_count",
            "adoros_count",
            "has_current_user_liked",
            "has_current_user_favorited",
            "reacoes_culinarias_counts",
            "has_current_user_reacted",
            "grupo_info",
            "is_hidden_by_moderator",
            "moderated_by",
            "moderation_reason",
            "moderated_at",
            "latitude",
            "longitude",
        )
        extra_kwargs = {
            "imagem": {"write_only": True, "required": False, "allow_empty_file": True},
            "video": {"write_only": True, "required": False, "allow_empty_file": True},
            "titulo": {"min_length": 3, "max_length": 200, "trim_whitespace": True},
            "descricao": {"allow_blank": True, "trim_whitespace": True, "required": False},
            "ingredientes": {"trim_whitespace": True, "required": False},
            "ingredientes_structured": {"required": False, "default": list},
            "rendimento": {"required": False, "allow_blank": True},
            "rendimento_pessoas": {"min_value": 1, "required": False, "allow_null": True},
            "tempo_preparo_min": {"min_value": 0, "required": False, "allow_null": True},
            "tempo_cozimento_min": {"min_value": 0, "required": False, "allow_null": True},
            "dificuldade": {"allow_blank": True, "required": False},
            "categoria": {"allow_blank": True, "trim_whitespace": True, "required": False},
            "location_point": {"write_only": True, "required": False, "allow_null": True},
        }

    # ===================== BASIC FIELDS =====================
    def get_autor(self, obj):
        from .serializers import BasicUserSerializer
        return BasicUserSerializer(obj.autor, context=self.context).data if obj.autor else None

    def get_grupo_info(self, obj):
        from .serializers import BasicGroupSerializer
        return BasicGroupSerializer(obj.grupo, context=self.context).data if obj.grupo else None

    def get_moderated_by(self, obj):
        from .serializers import BasicUserSerializer
        return BasicUserSerializer(obj.moderated_by, context=self.context).data if obj.moderated_by else None

    def get_image_url(self, obj):
        return self._get_media_url(obj.imagem)

    def get_video_url(self, obj):
        # URL do arquivo de vídeo (se houver).
        return self._get_media_url(obj.video)

    # ===================== GEO =====================
    def get_latitude(self, obj):
        return obj.location_point.y if obj.location_point else None

    def get_longitude(self, obj):
        return obj.location_point.x if obj.location_point else None

    # ===================== COUNTS & USER STATE (com fallback) =====================
   # --- dentro da tua ReceitaSerializer ---

    def get_adoros_count(self, obj):
        # Usa anotação se existir; senão, calcula.
        value = getattr(obj, "adoros_count", None)
        if value is not None:
            return int(value)
        try:
            from django.contrib.contenttypes.models import ContentType
            from .models import Adoro
            ct = ContentType.objects.get_for_model(obj.__class__)
            return Adoro.objects.filter(content_type=ct, object_id=obj.pk).count()
        except Exception:
            return 0

    def get_comentarios_count(self, obj):
        value = getattr(obj, "comentarios_count", None)
        if value is not None:
            return int(value)
        try:
            from django.contrib.contenttypes.models import ContentType
            from .models import Comentario
            ct = ContentType.objects.get_for_model(obj.__class__)
            return Comentario.objects.filter(
                content_type=ct, object_id=obj.pk, parent_comment__isnull=True
            ).count()
        except Exception:
            return 0

    def get_has_current_user_liked(self, obj):
        annotated = getattr(obj, "has_current_user_liked", None)
        if annotated is not None:
            return bool(annotated)
        try:
            request = self.context.get("request")
            if not request or not request.user.is_authenticated:
                return False
            from django.contrib.contenttypes.models import ContentType
            from .models import Adoro, User  # User = teu AUTH_USER_MODEL
            ct_content = ContentType.objects.get_for_model(obj.__class__)
            ct_user = ContentType.objects.get_for_model(User)
            # No Adoro o "ator" é genérico:
            return Adoro.objects.filter(
                content_type=ct_content,
                object_id=obj.pk,
                actor_content_type=ct_user,
                actor_object_id=request.user.id,
            ).exists()
        except Exception:
            return False

    def get_has_current_user_favorited(self, obj):
        annotated = getattr(obj, "has_current_user_favorited", None)
        if annotated is not None:
            return bool(annotated)
        try:
            request = self.context.get("request")
            if not request or not request.user.is_authenticated:
                return False
            from django.contrib.contenttypes.models import ContentType
            from .models import Favorito
            ct = ContentType.objects.get_for_model(obj.__class__)
            return Favorito.objects.filter(
                utilizador=request.user, content_type=ct, object_id=obj.pk
            ).exists()
        except Exception:
            return False

    def get_reacoes_culinarias_counts(self, obj):
        annotated = getattr(obj, "reacoes_culinarias_counts", None)
        if isinstance(annotated, dict):
            return annotated
        try:
            from django.contrib.contenttypes.models import ContentType
            from django.db.models import Count
            from .models import ReacaoCulinaria
            ct = ContentType.objects.get_for_model(obj.__class__)
            rows = (
                ReacaoCulinaria.objects
                .filter(content_type=ct, object_id=obj.pk)
                .values("tipo_reacao")                 # <<< campo correto
                .annotate(c=Count("id"))
            )
            return {r["tipo_reacao"]: r["c"] for r in rows}
        except Exception:
            return {}

    def get_has_current_user_reacted(self, obj):
        annotated = getattr(obj, "has_current_user_reacted", None)
        if isinstance(annotated, str):
            return annotated
        try:
            request = self.context.get("request")
            if not request or not request.user.is_authenticated:
                return ""
            from django.contrib.contenttypes.models import ContentType
            from .models import ReacaoCulinaria
            ct = ContentType.objects.get_for_model(obj.__class__)
            rx = (
                ReacaoCulinaria.objects
                .filter(user=request.user, content_type=ct, object_id=obj.pk)
                .values_list("tipo_reacao", flat=True)  # <<< campo correto
                .first()
            )
            return rx or ""
        except Exception:
            return ""

    # ===================== NORMALIZAÇÃO DE VÍDEO =====================
    def validate(self, attrs):
        """
        Mantém coerência com a constraint receita_video_type_consistency:
        - Se vier 'video' (ficheiro) => video_type='file'
        - Se um dia existir campo de URL remoto, nunca aceitar URL + ficheiro ao mesmo tempo
        """
        remote_url_field = "video_url"  # apenas se existir no model real
        has_remote = remote_url_field in attrs and bool(attrs.get(remote_url_field))
        has_file = "video" in attrs and bool(attrs.get("video"))

        if has_file and has_remote:
            raise serializers.ValidationError("Envie URL OU ficheiro de vídeo, não ambos.")

        if has_file:
            attrs["__video_type__"] = "file"
        elif has_remote:
            attrs["__video_type__"] = "url"
        else:
            attrs["__video_type__"] = None

        return attrs

    @transaction.atomic
    def create(self, validated_data):
        logger.debug("ReceitaSerializer.create START: validated_data keys=%s", list(validated_data.keys()))

        # Geo input (conveniência)
        input_lat = validated_data.pop("input_latitude", None)
        input_lon = validated_data.pop("input_longitude", None)
        prepared_point = None
        if input_lat is not None and input_lon is not None:
            try:
                from django.contrib.gis.geos import Point
                prepared_point = Point(float(input_lon), float(input_lat), srid=4326)
            except Exception:
                prepared_point = None

        passos_data = validated_data.pop("passos", [])
        imagem_file = validated_data.pop("imagem", None)
        video_file = validated_data.pop("video", None)

        inferred_type = validated_data.pop("__video_type__", None)

        # flags "clear_*" não fazem sentido no create
        validated_data.pop("clear_imagem", None)
        validated_data.pop("clear_video", None)

        media_kwargs = {}
        if inferred_type == "file" and video_file:
            media_kwargs["video"] = video_file
            validated_data["video_type"] = "file"
        elif inferred_type == "url":
            media_kwargs["video"] = None
            validated_data["video_type"] = "url"
        else:
            media_kwargs["video"] = None
            validated_data["video_type"] = None
            if imagem_file:
                media_kwargs["imagem"] = imagem_file

        if prepared_point is not None:
            validated_data["location_point"] = prepared_point

        receita = Receita.objects.create(**validated_data, **media_kwargs)

        # Passos
        for passo_data in passos_data:
            step_image = passo_data.pop("image", None)
            step_video = passo_data.pop("video", None)
            passo_data.pop("clear_image", None)
            passo_data.pop("clear_video", None)

            step = ReceitaStep.objects.create(receita=receita, **passo_data)
            if step_image:
                step.image = step_image
            if step_video:
                step.video = step_video
            step.save()

        logger.info("Receita criada com sucesso: id=%s", receita.id)
        return receita

    @transaction.atomic
    def update(self, instance, validated_data):
        logger.debug("ReceitaSerializer.update id=%s keys(before pops)=%s", instance.id, list(validated_data.keys()))

        # Geo input (opcional)
        input_lat = validated_data.pop("input_latitude", None)
        input_lon = validated_data.pop("input_longitude", None)
        if input_lat is not None and input_lon is not None:
            try:
                from django.contrib.gis.geos import Point
                instance.location_point = Point(float(input_lon), float(input_lat), srid=4326)
            except Exception:
                pass

        instance.autor = validated_data.pop("autor", instance.autor)
        instance.grupo = validated_data.pop("grupo", instance.grupo)

        imagem_file = validated_data.pop("imagem", None)
        video_file = validated_data.pop("video", None)

        clear_i = validated_data.pop("clear_imagem", False)
        clear_v = validated_data.pop("clear_video", False)

        passos_data = validated_data.pop("passos", serializers.empty)

        # Demais campos simples
        for k, v in validated_data.items():
            setattr(instance, k, v)

        # imagem
        if clear_i and instance.imagem:
            instance.imagem.delete(save=False)
            instance.imagem = None
        if imagem_file:
            instance.imagem = imagem_file

        # vídeo
        if clear_v and instance.video:
            instance.video.delete(save=False)
            instance.video = None
        if video_file:
            instance.video = video_file

        # Define video_type coerente
        instance.video_type = "file" if instance.video else None

        instance.save()

        # sincroniza passos
        if passos_data is not serializers.empty:
            incoming_ids = {p.get("id") for p in passos_data if p.get("id") is not None}
            existing_ids = set(instance.passos.values_list("id", flat=True))

            # remove passos ausentes
            for delete_id in existing_ids - incoming_ids:
                instance.passos.filter(id=delete_id).delete()

            # upsert passos
            for p in passos_data:
                step_id = p.get("id")
                step_img = p.pop("image", None)
                step_vid = p.pop("video", None)
                step_clr_img = p.pop("clear_image", False)
                step_clr_vid = p.pop("clear_video", False)

                if step_id:
                    step_obj = instance.passos.get(id=step_id)
                    for k, v in p.items():
                        setattr(step_obj, k, v)

                    if step_clr_img and step_obj.image:
                        step_obj.image.delete(save=False)
                        step_obj.image = None
                    if step_img:
                        step_obj.image = step_img

                    if step_clr_vid and step_obj.video:
                        step_obj.video.delete(save=False)
                        step_obj.video = None
                    if step_vid:
                        step_obj.video = step_vid

                    step_obj.save()
                else:
                    p.pop("id", None)
                    step_obj = ReceitaStep.objects.create(receita=instance, **p)
                    if step_img:
                        step_obj.image = step_img
                    if step_vid:
                        step_obj.video = step_vid
                    step_obj.save()

        logger.info("Receita atualizada id=%s", instance.id)
        return instance
    
    
    
    
    
    
    
    
    
    
    
class PublicacaoSerializer(
    DynamicFieldsModelSerializer,
    ContentSerializerMixin,
    MediaURLMixin,
    OwnableContentValidationMixin,
):
    # ------------------------------------------------------------------
    # Campos básicos / relações (somente leitura para o cliente)
    # ------------------------------------------------------------------
    estabelecimento_info = BasicEstabelecimentoSerializer(
        source="estabelecimento",
        read_only=True,
        fields=["id", "name", "profile_picture_url"],
    )
    grupo_info = BasicGroupSerializer(
        source="grupo",
        read_only=True,
        fields=["id", "name", "photo_url"],
    )

    # O autor é resolvido dinamicamente:
    autor = serializers.SerializerMethodField()

    # ------------------------------------------------------------------
    # Media
    # ------------------------------------------------------------------
    imagens = serializers.SerializerMethodField()
    image_files = serializers.ListField(
        child=serializers.ImageField(allow_empty_file=False, use_url=False),
        write_only=True,
        required=False,
        allow_empty=True,
        help_text="Lista de arquivos de imagem para a publicação.",
    )
    video_url = serializers.SerializerMethodField()
    video_thumbnail_url = serializers.SerializerMethodField()

    clear_images = serializers.BooleanField(
        write_only=True,
        required=False,
        default=False,
        help_text="Defina como 'true' para remover todas as imagens existentes.",
    )
    clear_video = serializers.BooleanField(
        write_only=True,
        required=False,
        default=False,
        help_text="Defina como 'true' para remover o vídeo existente.",
    )

    # ------------------------------------------------------------------
    # Escrita: ids de relações
    # ------------------------------------------------------------------
    autor_id = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.all(),
        write_only=True,
        required=False,
        allow_null=True,
        source="autor",
    )
    estabelecimento_id = serializers.PrimaryKeyRelatedField(
        queryset=Estabelecimento.objects.all(),
        write_only=True,
        required=False,
        allow_null=True,
        source="estabelecimento",
    )
    grupo_id = serializers.PrimaryKeyRelatedField(
        queryset=Grupo.objects.all(),
        write_only=True,
        required=False,
        allow_null=True,
        source="grupo",
    )

    # ------------------------------------------------------------------
    # Marcações
    # ------------------------------------------------------------------
    tagged_users_ids = serializers.ListField(
        child=serializers.IntegerField(),
        write_only=True,
        required=False,
        allow_empty=True,
        help_text="Lista de IDs de usuários a serem tagueados nesta publicação.",
    )
    tagged_users = BasicUserSerializer(
        many=True,
        read_only=True,
        fields=["id", "username", "nome_completo", "avatar_url"],
    )

    # ------------------------------------------------------------------
    # Moderação
    # ------------------------------------------------------------------
    is_hidden_by_moderator = serializers.BooleanField(read_only=True)
    moderated_by = BasicUserSerializer(read_only=True)
    moderation_reason = serializers.CharField(read_only=True)
    moderated_at = serializers.DateTimeField(read_only=True)

    # ------------------------------------------------------------------
    # Contagens / Estado do utilizador (com fallback quando não anotado)
    # ------------------------------------------------------------------
    comentarios_count = serializers.SerializerMethodField()
    adoros_count = serializers.SerializerMethodField()
    has_current_user_liked = serializers.SerializerMethodField()
    has_current_user_favorited = serializers.SerializerMethodField()
    reacoes_culinarias_counts = serializers.SerializerMethodField()
    has_current_user_reacted = serializers.SerializerMethodField()

    class Meta:
        model = Publicacao
        fields = [
            "id",
            "autor",
            "estabelecimento_info",
            "texto",
            "data_publicacao",
            "video",
            "video_url",
            "video_thumbnail_url",
            "video_type",
            "imagens",
            "image_files",
            "comentarios_count",
            "adoros_count",
            "has_current_user_liked",
            "has_current_user_favorited",
            "reacoes_culinarias_counts",
            "has_current_user_reacted",
            "grupo_info",
            "clear_images",
            "clear_video",
            "tagged_users_ids",
            "tagged_users",
            "is_hidden_by_moderator",
            "moderated_by",
            "moderation_reason",
            "moderated_at",
            "autor_id",
            "estabelecimento_id",
            "grupo_id",
        ]
        read_only_fields = (
            "data_publicacao",
            "video_url",
            "video_thumbnail_url",
            "imagens",
            "tagged_users",
            "autor",
            "estabelecimento_info",
            "grupo_info",
            "comentarios_count",
            "adoros_count",
            "has_current_user_liked",
            "has_current_user_favorited",
            "reacoes_culinarias_counts",
            "has_current_user_reacted",
            "is_hidden_by_moderator",
            "moderated_by",
            "moderation_reason",
            "moderated_at",
        )
        extra_kwargs = {
            "texto": {"allow_blank": True, "trim_whitespace": True},
            "video": {"write_only": True, "required": False, "allow_empty_file": True},
            "video_type": {"required": False, "allow_null": True},
        }

    # ===================== GETTERS BÁSICOS =====================
    def get_autor(self, obj):
        """
        Retorna o autor pessoal se existir. Se não, e a publicação for
        de um estabelecimento, retorna um objeto 'ator' com dados do estabelecimento.
        """
        if obj.autor:
            return BasicUserSerializer(
                obj.autor,
                context=self.context,
                fields=["id", "username", "nome_completo", "avatar_url"],
            ).data
        if obj.estabelecimento:
            return {
                "id": f"establishment_{obj.estabelecimento.id}",
                "username": obj.estabelecimento.name,
                "nome_completo": obj.estabelecimento.name,
                "avatar_url": self._get_media_url(getattr(obj.estabelecimento, "profile_picture", None)),
            }
        return None

    def get_imagens(self, obj):
        """
        Retorna lista de {id, image_url, ordem}. Usa 'prefetched_imagens' se presente
        para evitar N+1. Caso não tenha pré-busca, cai para obj.imagens.all().
        """
        image_urls = []
        prefetched_images = getattr(obj, "prefetched_imagens", None)

        if prefetched_images is not None:
            for img_obj in prefetched_images:
                if img_obj.imagem:
                    url = self._get_media_url(img_obj.imagem)
                    image_urls.append({"id": img_obj.id, "image_url": url, "ordem": img_obj.ordem})
        elif obj.pk:
            logger.warning(
                f"PublicacaoSerializer: Publicacao ID {obj.pk} - 'imagens' não foi pré-buscado. Potencial N+1 query."
            )
            for img_obj in obj.imagens.all().order_by("ordem"):
                if img_obj.imagem:
                    url = self._get_media_url(img_obj.imagem)
                    image_urls.append({"id": img_obj.id, "image_url": url, "ordem": img_obj.ordem})
                else:
                    logger.warning(
                        f"PublicacaoSerializer: ImagemPost ID {img_obj.id} para Publicacao ID {obj.id} sem ficheiro."
                    )

        return image_urls

    def get_video_url(self, obj):
        return self._get_media_url(obj.video)

    def get_video_thumbnail_url(self, obj):
        return self._get_media_url(obj.video_thumbnail)

    # ===================== COUNTS & USER STATE (com fallback) =====================
    def get_comentarios_count(self, obj):
        value = getattr(obj, "comentarios_count", None)
        if value is not None:
            return int(value)
        try:
            from django.contrib.contenttypes.models import ContentType
            from .models import Comentario
            ct = ContentType.objects.get_for_model(obj.__class__)
            return Comentario.objects.filter(
                content_type=ct, object_id=obj.pk, parent_comment__isnull=True
            ).count()
        except Exception:
            return 0
# --- dentro de PublicacaoSerializer ---

def get_adoros_count(self, obj):
    value = getattr(obj, "adoros_count", None)
    if value is not None:
        return int(value)
    try:
        from django.contrib.contenttypes.models import ContentType
        from .models import Adoro, ReacaoCulinaria
        ct = ContentType.objects.get_for_model(obj.__class__)
        # preferir Adoro (modelo de like)
        return Adoro.objects.filter(content_type=ct, object_id=obj.pk).count()
    except Exception:
        # fallback: contar reações do tipo "like" se for o teu nome
        try:
            from django.contrib.contenttypes.models import ContentType
            from .models import ReacaoCulinaria
            ct = ContentType.objects.get_for_model(obj.__class__)
            return ReacaoCulinaria.objects.filter(
                content_type=ct, object_id=obj.pk, tipo_reacao="like"
            ).count()
        except Exception:
            return 0

def get_has_current_user_liked(self, obj):
    annotated = getattr(obj, "has_current_user_liked", None)
    if annotated is not None:
        return bool(annotated)
    try:
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        from django.contrib.contenttypes.models import ContentType
        from .models import Adoro, User  # AUTH_USER_MODEL do teu projeto
        ct_content = ContentType.objects.get_for_model(obj.__class__)
        ct_user = ContentType.objects.get_for_model(User)
        # Adoro usa ator genérico (não há campo 'user' direto)
        return Adoro.objects.filter(
            content_type=ct_content,
            object_id=obj.pk,
            actor_content_type=ct_user,
            actor_object_id=request.user.id,
        ).exists()
    except Exception:
        return False

def get_has_current_user_favorited(self, obj):
    annotated = getattr(obj, "has_current_user_favorited", None)
    if annotated is not None:
        return bool(annotated)
    try:
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        from django.contrib.contenttypes.models import ContentType
        from .models import Favorito
        ct = ContentType.objects.get_for_model(obj.__class__)
        return Favorito.objects.filter(
            utilizador=request.user, content_type=ct, object_id=obj.pk
        ).exists()
    except Exception:
        return False

def get_reacoes_culinarias_counts(self, obj):
    annotated = getattr(obj, "reacoes_culinarias_counts", None)
    if isinstance(annotated, dict):
        return annotated
    try:
        from django.contrib.contenttypes.models import ContentType
        from django.db.models import Count
        from .models import ReacaoCulinaria
        ct = ContentType.objects.get_for_model(obj.__class__)
        rows = (
            ReacaoCulinaria.objects
            .filter(content_type=ct, object_id=obj.pk)
            .values("tipo_reacao")             # <<< campo correto
            .annotate(c=Count("id"))
        )
        return {r["tipo_reacao"]: r["c"] for r in rows}
    except Exception:
        return {}

def get_has_current_user_reacted(self, obj):
    annotated = getattr(obj, "has_current_user_reacted", None)
    if isinstance(annotated, str):
        return annotated
    try:
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return ""
        from django.contrib.contenttypes.models import ContentType
        from .models import ReacaoCulinaria
        ct = ContentType.objects.get_for_model(obj.__class__)
        rx = (
            ReacaoCulinaria.objects
            .filter(user=request.user, content_type=ct, object_id=obj.pk)
            .values_list("tipo_reacao", flat=True)  # <<< campo correto
            .first()
        )
        return rx or ""
    except Exception:
        return ""

    # ===================== VALIDAÇÃO =====================
    def validate(self, data):
        instance = self.instance
        is_creating = instance is None

        logger.debug(
            f"PublicacaoSerializer Validate: instance={instance}, creating={is_creating}, keys={list(data.keys())}"
        )

        new_text = data.get("texto")
        new_image_files = data.get("image_files")
        new_video = data.get("video")

        clear_images_flag = data.get("clear_images", False)
        clear_video_flag = data.get("clear_video", False)

        current_text_exists = bool(getattr(instance, "texto", "").strip()) if instance else False
        current_images_exist = instance.imagens.exists() if instance else False
        current_video_exists = bool(getattr(instance, "video", None)) if instance else False

        explicitly_cleared_images = "image_files" in self.initial_data and self.initial_data["image_files"] is None
        explicitly_cleared_video = "video" in self.initial_data and self.initial_data["video"] is None
        explicitly_cleared_text = "texto" in self.initial_data and self.initial_data["texto"] is None

        will_have_text = (new_text is not None and new_text.strip() != "") or (
            current_text_exists and "texto" not in data
        )

        will_have_images = (
            new_image_files is not None
            and len(new_image_files) > 0
            and not explicitly_cleared_images
        ) or (current_images_exist and not clear_images_flag and not explicitly_cleared_images and new_image_files is None)

        will_have_video = (new_video is not None and not explicitly_cleared_video) or (
            current_video_exists and not clear_video_flag and not explicitly_cleared_video and new_video is None
        )

        if explicitly_cleared_text:
            will_have_text = False

        logger.debug(
            f"Validate State: text={will_have_text}, images={will_have_images}, video={will_have_video}"
        )

        if not (will_have_text or will_have_images or will_have_video):
            raise serializers.ValidationError(
                "A publicação deve conter texto, imagens ou um vídeo.",
                code="no_content_after_evaluation",
            )

        if will_have_images and will_have_video:
            raise serializers.ValidationError(
                "Uma publicação não pode ter imagens e um vídeo simultaneamente.",
                code="image_and_video_exclusive",
            )

        request_user = self.context.get("request").user if self.context.get("request") else None
        data = self._validate_content_ownership(data, request_user, instance, "publicação")
        return data

    # ===================== CREATE / UPDATE =====================
    @transaction.atomic
    def create(self, validated_data):
        logger.debug(f"PublicacaoSerializer.create - keys(before pops)={list(validated_data.keys())}")

        autor_instance = validated_data.pop("autor", None)
        estabelecimento_obj = validated_data.pop("estabelecimento", None)
        grupo_obj = validated_data.pop("grupo", None)

        image_files_data = validated_data.pop("image_files", [])
        tagged_users_ids = validated_data.pop("tagged_users_ids", [])
        video_file = validated_data.pop("video", None)

        # flags não persistentes
        validated_data.pop("clear_images", None)
        validated_data.pop("clear_video", None)

        # video_type de entrada (opcional)
        incoming_video_type = validated_data.pop("video_type", None)

        publicacao = Publicacao.objects.create(
            autor=autor_instance,
            estabelecimento=estabelecimento_obj,
            grupo=grupo_obj,
            **validated_data,
        )

        # Vídeo
        if video_file:
            publicacao.video = video_file
            # NORMALIZAÇÃO: usar 'file' para uploads locais (mantém consistente com Receitas)
            publicacao.video_type = incoming_video_type or "file"
            publicacao.save(update_fields=["video", "video_type"])
            logger.debug(f"PublicacaoSerializer.create: vídeo salvo em {publicacao.id}")

        # Imagens
        for i, image_file in enumerate(image_files_data):
            try:
                ImagemPost.objects.create(publicacao=publicacao, imagem=image_file, ordem=i)
                logger.debug(f"PublicacaoSerializer.create: imagem {i} salva em {publicacao.id}")
            except Exception as e:
                logger.error(f"PublicacaoSerializer.create: falha ao salvar imagem {i} em {publicacao.id}: {e}")

        # Tagueamento
        if tagged_users_ids:
            users_to_tag = User.objects.filter(id__in=tagged_users_ids)
            publicacao.tagged_users.set(users_to_tag)
            logger.info(f"Publicacao {publicacao.id}: tagged users -> {tagged_users_ids}")

        return publicacao

    @transaction.atomic
    def update(self, instance, validated_data):
        logger.debug(f"PublicacaoSerializer.update - id={instance.id}, keys(before pops)={list(validated_data.keys())}")

        instance.autor = validated_data.pop("autor", instance.autor)
        instance.estabelecimento = validated_data.pop("estabelecimento", instance.estabelecimento)
        instance.grupo = validated_data.pop("grupo", instance.grupo)

        image_files_data = validated_data.pop("image_files", serializers.empty)
        video_file = validated_data.pop("video", serializers.empty)

        clear_images_flag = validated_data.pop("clear_images", False)
        clear_video_flag = validated_data.pop("clear_video", False)

        tagged_users_ids = validated_data.pop("tagged_users_ids", None)

        # --- Vídeo ---
        if video_file is not serializers.empty:
            # se veio "None" explicitamente, remove
            if video_file is None or clear_video_flag:
                if instance.video:
                    instance.video.delete(save=False)
                instance.video = None
                instance.video_thumbnail = None
                instance.video_type = None
            else:
                # novo ficheiro
                instance.video = video_file
                instance.video_thumbnail = None
                instance.video_type = validated_data.get("video_type", "file")
        else:
            if clear_video_flag:
                if instance.video:
                    instance.video.delete(save=False)
                instance.video = None
                instance.video_thumbnail = None
                instance.video_type = None

        # --- Imagens ---
        if image_files_data is not serializers.empty:
            # Se novas imagens chegaram, as imagens substituem o vídeo.
            if instance.video:
                instance.video.delete(save=False)
                instance.video = None
                instance.video_thumbnail = None
                instance.video_type = None
                logger.debug(f"PublicacaoSerializer.update: removendo vídeo antigo em {instance.id} devido a novas imagens.")

            # Limpa imagens anteriores
            if instance.imagens.exists():
                for img in instance.imagens.all():
                    if img.imagem:
                        img.imagem.delete(save=False)
                instance.imagens.all().delete()

            # Adiciona as novas
            for i, image_file in enumerate(image_files_data):
                try:
                    ImagemPost.objects.create(publicacao=instance, imagem=image_file, ordem=i)
                    logger.debug(f"PublicacaoSerializer.update: imagem {i} salva em {instance.id}")
                except Exception as e:
                    logger.error(f"PublicacaoSerializer.update: falha ao salvar imagem {i} em {instance.id}: {e}")
        elif clear_images_flag:
            if instance.imagens.exists():
                for img in instance.imagens.all():
                    if img.imagem:
                        img.imagem.delete(save=False)
                instance.imagens.all().delete()
                logger.debug(f"PublicacaoSerializer.update: imagens limpas via clear_images em {instance.id}")

        # Texto vazio explícito
        if "texto" in validated_data and validated_data["texto"] is None:
            instance.texto = ""

        # Tagueamento
        if tagged_users_ids is not None:
            users_to_tag = User.objects.filter(id__in=tagged_users_ids)
            instance.tagged_users.set(users_to_tag)
            logger.info(f"Publicacao {instance.id}: tagged users -> {tagged_users_ids}")

        # Outros campos simples
        for attr, value in validated_data.items():
            setattr(instance, attr, value)

        instance.save()
        return instance






class _ReactionLikeMixin:
    def _ct_for(self, obj):
        return ContentType.objects.get_for_model(obj.__class__)

    def _current_user(self):
        req = self.context.get('request')
        return getattr(req, 'user', None) if req else None

    # ---------- Reações ----------
    def _fallback_reacoes_counts(self, obj):
        ct = self._ct_for(obj)
        agg = (ReacaoCulinaria.objects
               .filter(content_type=ct, object_id=obj.id)
               .values('tipo_reacao')
               .annotate(c=Count('id')))
        return {row['tipo_reacao']: row['c'] for row in agg}

    def _fallback_my_reaction(self, obj):
        user = self._current_user()
        if not (user and user.is_authenticated):
            return None
        ct = self._ct_for(obj)
        return (ReacaoCulinaria.objects
                .filter(user=user, content_type=ct, object_id=obj.id)
                .values_list('tipo_reacao', flat=True)
                .first())

    # ---------- Likes ----------
    def _fallback_has_liked(self, obj):
        user = self._current_user()
        if not (user and user.is_authenticated):
            return False
        from django.contrib.contenttypes.models import ContentType
        ct = self._ct_for(obj)
        ct_user = ContentType.objects.get_for_model(User)
        return Adoro.objects.filter(
            content_type=ct, object_id=obj.id,
            actor_content_type=ct_user, actor_object_id=user.id,
        ).exists()

    def _fallback_likes_count(self, obj):
        ct = self._ct_for(obj)
        return Adoro.objects.filter(content_type=ct, object_id=obj.id).count()




class ActorSerializer(serializers.RelatedField):
    """
    Serializer para o ator polimórfico (User ou Estabelecimento).
    """
    def to_representation(self, value):
        if isinstance(value, CustomUser):
            # Usar BasicUserSerializer para consistência
            serializer = BasicUserSerializer(value, context=self.context, fields=['id', 'username', 'nome_completo', 'avatar_url'])
            return {'type': 'user', **serializer.data}
        elif isinstance(value, Estabelecimento):
            # Usar BasicEstabelecimentoSerializer para consistência
            serializer = BasicEstabelecimentoSerializer(value, context=self.context, fields=['id', 'name', 'profile_picture_url'])
            return {'type': 'establishment', **serializer.data}
        return None


class ComentarioSerializer(DynamicFieldsModelSerializer, ContentSerializerMixin):
    """
    CORRIGIDO: Serializer de comentários que usa o campo 'actor' polimórfico.
    """
    actor = ActorSerializer(read_only=True) # CORREÇÃO: Usa 'actor' e o ActorSerializer
    replies = serializers.SerializerMethodField()

    text = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=False,
        trim_whitespace=True
    )

    class Meta:
        model = Comentario
        fields = [
            'id', 
            'actor', # CORREÇÃO: Campo 'utilizador' substituído por 'actor'
            'texto', 
            'parent_comment',
            'content_type', 
            'object_id', 
            'data_criacao',
            'adoros_count', 
            'has_current_user_liked', 
            'replies',
            'text',
        ]
        read_only_fields = (
            'data_criacao', 
            'actor', # CORREÇÃO: 'utilizador' substituído por 'actor'
            'adoros_count',
            'has_current_user_liked', 
            'replies'
        )
        extra_kwargs = {
            'texto': {
                'trim_whitespace': True,
                'allow_blank': False,
                'required': False,
            },
            'parent_comment': {
                'required': False,
                'allow_null': True,
            },
        }

    # ----------------- helpers -----------------

    def _resolve_text(self, data: dict) -> dict:
        """
        Converge 'text' (EN) e 'texto' (PT) em um único campo 'texto', já com strip().
        """
        # pega primeiro 'texto' (se já veio), senão 'text'
        original_texto = data.get('texto', None)
        alias_text = data.pop('text', None)
        chosen = original_texto if original_texto is not None else alias_text
        if chosen is not None:
            chosen = str(chosen).strip()
            if chosen:
                data['texto'] = chosen
            else:
                # deixa vazio para a validação formal apontar erro de vazio
                data['texto'] = ''
        return data

    # ----------------- DRF hooks -----------------

    def validate(self, data):
        """
        - Normaliza 'text' → 'texto'
        - Garante autenticacao p/ escrita
        - Exige texto não-vazio
        - Valida alvo (content_type/object_id) existente
        - Garante que parent_comment (se houver) aponta para o mesmo alvo
        """
        request = self.context.get('request')

        # se for escrita, precisa de auth
        if request and request.method in ('POST', 'PUT', 'PATCH'):
            if not request.user or not request.user.is_authenticated:
                raise serializers.ValidationError(
                    {"detail": "Autenticação necessária para comentar."},
                    code='not_authenticated'
                )

        # normaliza alias
        data = self._resolve_text(data)

        # valida texto não-vazio
        if not data.get('texto', '').strip():
            raise serializers.ValidationError(
                {"texto": "O conteúdo do comentário não pode ser vazio."},
                code='empty_comment_text'
            )

        # valida alvo
        content_type = data.get('content_type')
        object_id = data.get('object_id')
        if not content_type or object_id is None:
            raise serializers.ValidationError(
                {"detail": "content_type e object_id são obrigatórios."},
                code='missing_target'
            )

        model_class = content_type.model_class() if hasattr(content_type, 'model_class') else None
        if not model_class:
            raise serializers.ValidationError({"detail": "Tipo de conteúdo inválido."}, code='invalid_ct')

        if not model_class.objects.filter(pk=object_id).exists():
            raise serializers.ValidationError({"detail": "Alvo do comentário não encontrado."}, code='target_not_found')

        # parent_comment (se vier) deve ter o mesmo alvo
        parent = data.get('parent_comment')
        if parent:
            if parent.content_type_id != content_type.id or parent.object_id != object_id:
                raise serializers.ValidationError(
                    {"parent_comment": "O comentário pai deve referir o mesmo content_type e object_id."},
                    code='parent_mismatch'
                )

        return data


    @transaction.atomic
    def create(self, validated_data):
        """
        Cria uma instância de Comentário.
        O 'actor' é injetado pelo ViewSet através de serializer.save(actor=...).
        Este método garante que campos obsoletos como 'utilizador' não sejam passados.
        """
        # Remove o campo obsoleto se ele existir por algum motivo
        validated_data.pop('utilizador', None)
        
        # O 'actor' é passado como um kwarg para .save() no ViewSet,
        # e o DRF o adiciona a validated_data antes de chamar .create().
        actor_instance = validated_data.get('actor')
        if not actor_instance:
            # Fallback de segurança, embora o ViewSet deva sempre fornecer o ator.
            request = self.context.get('request')
            if request and getattr(request, 'user', None) and request.user.is_authenticated:
                validated_data['actor'] = request.user
            else:
                raise serializers.ValidationError(
                    {"detail": "Autenticação necessária para comentar."},
                    code='not_authenticated'
                )

        # Remove o alias 'text' antes de passar para o modelo
        validated_data.pop('text', None)

        instance = super().create(validated_data)
        
        try:
            logger.info(
                f"Comentario {instance.id} criado por ator {instance.actor} "
                f"em {instance.content_type_id}#{instance.object_id}"
            )
        except Exception:
            pass
        return instance
    
    
    @transaction.atomic
    def update(self, instance, validated_data):
        """
        - Mantém alias funcionando em PATCH/PUT
        """
        validated_data = self._resolve_text(validated_data)
        return super().update(instance, validated_data)

    # ----------------- computed fields -----------------

    def get_replies(self, obj):
        """
        Evita N+1: usa 'nested_replies' se o ViewSet fez prefetch_related com to_attr.
        Caso contrário, não força consulta (retorna lista vazia).
        """
        replies_qs = getattr(obj, 'nested_replies', None)
        if not replies_qs:
            return []
        # import interno para evitar import circular
        from .serializers import ComentarioSerializer as _Self
        return _Self(
            replies_qs,
            many=True,
            context={'request': self.context.get('request')},
            fields=['id', 'utilizador', 'texto', 'data_criacao', 'adoros_count', 'has_current_user_liked']
        ).data
        
class EstabelecimentoSerializer(DynamicFieldsModelSerializer, MediaURLMixin):
    user = BasicUserSerializer(read_only=True)
    profile_picture_url = serializers.SerializerMethodField()
    cover_photo_url = serializers.SerializerMethodField()
    average_rating = serializers.FloatField(read_only=True, allow_null=True)
    total_reviews = serializers.IntegerField(read_only=True)

    profile_picture = serializers.ImageField(write_only=True, required=False, allow_empty_file=True)
    cover_photo = serializers.ImageField(write_only=True, required=False, allow_empty_file=True)

    latitude = serializers.SerializerMethodField(help_text="Latitude do estabelecimento.")
    longitude = serializers.SerializerMethodField(help_text="Longitude do estabelecimento.")

    input_latitude = serializers.FloatField(write_only=True, required=False, allow_null=True, min_value=-90, max_value=90)
    input_longitude = serializers.FloatField(write_only=True, required=False, allow_null=True, min_value=-180, max_value=180)

    class Meta:
        model = Estabelecimento
        fields = [
            'id', 'user', 'name', 'description', 'address', 'latitude', 'longitude',
            'input_latitude', 'input_longitude',
            'phone_number', 'website', 'opening_hours_json', 'is_fast_food',
            'profile_picture', 'profile_picture_url', 'cover_photo', 'cover_photo_url',
            'created_at', 'updated_at', 'average_rating', 'total_reviews'
        ]
        read_only_fields = ['created_at', 'updated_at', 'user', 'profile_picture_url', 'cover_photo_url', 'average_rating', 'total_reviews', 'latitude', 'longitude']
        extra_kwargs = {
            'name': {'min_length': 3, 'max_length': 255, 'trim_whitespace': True},
            'description': {'allow_blank': True, 'trim_whitespace': True, 'required': False},
            'address': {'min_length': 5, 'max_length': 255, 'trim_whitespace': True},
            'phone_number': {'allow_blank': True, 'max_length': 20, 'trim_whitespace': True},
            'website': {'allow_blank': True, 'max_length': 200, 'trim_whitespace': True},
            'opening_hours_json': {'required': False, 'allow_null': True, 'binary': False},
            'is_fast_food': {'required': False}
        }

    def get_profile_picture_url(self, obj):
        return self._get_media_url(obj.profile_picture)

    def get_cover_photo_url(self, obj):
        return self._get_media_url(obj.cover_photo)

    def get_latitude(self, obj):
        return obj.location.y if obj.location else None

    def get_longitude(self, obj):
        return obj.location.x if obj.location else None
        
    def validate(self, data):
        input_latitude = data.get('input_latitude')
        input_longitude = data.get('input_longitude')

        if input_latitude is not None and input_longitude is not None:
            try:
                data['location'] = GEOSGeometry(f'POINT({input_longitude} {input_latitude})', srid=4326)
            except Exception as e:
                raise serializers.ValidationError({"location": f"Coordenadas de localização inválidas: {e}"})
        elif (input_latitude is not None and input_longitude is None) or \
             (input_latitude is None and input_longitude is not None):
            raise serializers.ValidationError({"location": "Latitude e longitude devem ser fornecidas juntas, ou ambas omitidas."})
        elif (input_latitude is None and input_longitude is None):
            if 'input_latitude' in self.initial_data and 'input_longitude' in self.initial_data and self.initial_data['input_latitude'] is None and self.initial_data['input_longitude'] is None:
                 data['location'] = None
            elif self.instance and 'location' not in data:
                 data['location'] = self.instance.location
            else:
                 data['location'] = None

        return data

    @transaction.atomic
    def create(self, validated_data):
        profile_picture_file = validated_data.pop('profile_picture', None)
        cover_photo_file = validated_data.pop('cover_photo', None)
        location_data = validated_data.pop('location', None)
        
        validated_data.pop('input_latitude', None)
        validated_data.pop('input_longitude', None)

        user_instance = validated_data.pop('user', None)
        if not user_instance and self.context.get('request') and self.context['request'].user.is_authenticated:
            validated_data['user'] = self.context['request'].user
        elif not user_instance:
             raise serializers.ValidationError("Usuário proprietário do estabelecimento é obrigatório.")

        if Estabelecimento.objects.filter(user=validated_data['user']).exists():
            raise serializers.ValidationError({"user": "Este usuário já possui um estabelecimento registrado."})

        establishment = Estabelecimento.objects.create(location=location_data, **validated_data)

        if profile_picture_file:
            establishment.profile_picture = profile_picture_file
        if cover_photo_file:
            establishment.cover_photo = cover_photo_file
        establishment.save()

        return establishment

    @transaction.atomic
    def update(self, instance, validated_data):
        profile_picture_file = validated_data.pop('profile_picture', None)
        clear_profile_picture = 'profile_picture' in self.initial_data and self.initial_data['profile_picture'] is None
        self._handle_file_field(instance, 'profile_picture', profile_picture_file if profile_picture_file is not None else ('' if clear_profile_picture else None))

        cover_photo_file = validated_data.pop('cover_photo', None)
        clear_cover_photo = 'cover_photo' in self.initial_data and self.initial_data['cover_photo'] is None
        self._handle_file_field(instance, 'cover_photo', cover_photo_file if cover_photo_file is not None else ('' if clear_cover_photo else None))
        
        validated_data.pop('user', None)

        if 'location' in validated_data:
            instance.location = validated_data.pop('location')
        validated_data.pop('input_latitude', None)
        validated_data.pop('input_longitude', None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        return instance
class AvaliacaoEstabelecimentoSerializer(DynamicFieldsModelSerializer, ContentSerializerMixin):
    user = BasicUserSerializer(read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])
    likes_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = AvaliacaoEstabelecimento
        fields = ['id', 'user', 'rating', 'comment', 'created_at', 'updated_at', 'likes_count', 'has_current_user_liked', 'estabelecimento']
        read_only_fields = ['user', 'created_at', 'updated_at', 'likes_count', 'has_current_user_liked', 'estabelecimento']
        extra_kwargs = {
            'comment': {'allow_blank': True, 'trim_whitespace': True, 'required': False},
            'rating': {'required': True, 'min_value': 1, 'max_value': 5}
        }

    def validate(self, data):
        if not self.instance:
            request_user = self.context['request'].user
            establishment_id = self.context.get('establishment_pk')
            if not establishment_id:
                raise serializers.ValidationError("ID do estabelecimento é obrigatório para criar uma avaliação.")
            
            try:
                establishment = Estabelecimento.objects.get(pk=establishment_id)
            except Estabelecimento.DoesNotExist:
                raise serializers.ValidationError("Estabelecimento não encontrado.")

            if AvaliacaoEstabelecimento.objects.filter(user=request_user, estabelecimento=establishment).exists():
                raise serializers.ValidationError("Você já avaliou este estabelecimento.", code='duplicate_review')

            data['estabelecimento'] = establishment

        return data

class MenuItemSerializer(DynamicFieldsModelSerializer, MediaURLMixin):
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = MenuItem
        fields = ['id', 'estabelecimento', 'name', 'description', 'price', 'category', 'image', 'image_url', 'created_at', 'updated_at']
        read_only_fields = ['estabelecimento', 'created_at', 'updated_at', 'image_url']
        extra_kwargs = {
            'name': {'min_length': 3, 'max_length': 255, 'trim_whitespace': True},
            'description': {'allow_blank': True, 'trim_whitespace': True, 'required': False},
            'price': {'min_value': 0.01},
            'category': {'allow_blank': True, 'trim_whitespace': True, 'required': False},
            'image': {'write_only': True, 'required': False, 'allow_empty_file': True}
        }

    def get_image_url(self, obj):
        return self._get_media_url(obj.image)

    @transaction.atomic
    def create(self, validated_data):
        image_file = validated_data.pop('image', None)
        menu_item = MenuItem.objects.create(**validated_data)
        if image_file:
            menu_item.image = image_file
            menu_item.save(update_fields=['image'])
        return menu_item

    @transaction.atomic
    def update(self, instance, validated_data):
        image_file = validated_data.pop('image', None)
        clear_image = 'image' in self.initial_data and self.initial_data['image'] is None
        self._handle_file_field(instance, 'image', image_file if image_file is not None else ('' if clear_image else None))
        
        validated_data.pop('estabelecimento', None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        return instance

class PromotionSerializer(DynamicFieldsModelSerializer, MediaURLMixin):
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = Promotion
        fields = ['id', 'estabelecimento', 'title', 'description', 'start_date', 'end_date', 'discount_percentage', 'fixed_discount', 'image', 'image_url', 'created_at', 'updated_at']
        read_only_fields = ['estabelecimento', 'created_at', 'updated_at', 'image_url']
        extra_kwargs = {
            'title': {'min_length': 3, 'max_length': 255, 'trim_whitespace': True},
            'description': {'allow_blank': True, 'trim_whitespace': True, 'required': False},
            'start_date': {'required': True},
            'end_date': {'required': True},
            'discount_percentage': {'required': False, 'allow_null': True, 'min_value': 0, 'max_value': 100},
            'fixed_discount': {'required': False, 'allow_null': True, 'min_value': 0},
            'image': {'write_only': True, 'required': False, 'allow_empty_file': True}
        }

    def get_image_url(self, obj):
        return self._get_media_url(obj.image)

    def validate(self, data):
        discount_percentage = data.get('discount_percentage', self.instance.discount_percentage if self.instance else None)
        fixed_discount = data.get('fixed_discount', self.instance.fixed_discount if self.instance else None)

        if discount_percentage is not None and fixed_discount is not None:
            raise serializers.ValidationError('Apenas um tipo de desconto pode ser especificado (percentagem ou fixo).')
        if discount_percentage is None and fixed_discount is None:
            raise serializers.ValidationError('Um tipo de desconto (percentagem ou fixo) deve ser especificado.')

        start_date = data.get('start_date', self.instance.start_date if self.instance else None)
        end_date = data.get('end_date', self.instance.end_date if self.instance else None)

        if start_date and end_date and start_date > end_date:
            raise serializers.ValidationError('A data de término não pode ser anterior à data de início.')

        if self.instance is None and start_date and start_date < timezone.now().date():
            raise serializers.ValidationError({'start_date': "A data de início de uma nova promoção não pode ser no passado."})

        return data

    @transaction.atomic
    def create(self, validated_data):
        image_file = validated_data.pop('image', None)
        promotion = Promotion.objects.create(**validated_data)
        if image_file:
            promotion.image = image_file
            promotion.save(update_fields=['image'])
        return promotion

    @transaction.atomic
    def update(self, instance, validated_data):
        image_file = validated_data.pop('image', None)
        clear_image = 'image' in self.initial_data and self.initial_data['image'] is None
        self._handle_file_field(instance, 'image', image_file if image_file is not None else ('' if clear_image else None))
        
        validated_data.pop('estabelecimento', None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        return instance

class AdoroSerializer(DynamicFieldsModelSerializer):
    class Meta:
        model = Adoro
        fields = ['id', 'utilizador', 'content_type', 'object_id']
        read_only_fields = ('utilizador',)

    def validate(self, data):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            raise serializers.ValidationError({"detail": "Autenticação necessária para curtir."}, code='not_authenticated')

        content_type_instance = data.get('content_type')
        object_id = data.get('object_id')

        if not content_type_instance or object_id is None:
            raise serializers.ValidationError("Tipo de conteúdo e ID do objeto são obrigatórios.", code='missing_fields')

        try:
            model_class = content_type_instance.model_class()
            if not model_class:
                raise serializers.ValidationError("Tipo de conteúdo inválido.")
            if not model_class.objects.filter(pk=object_id).exists():
                raise serializers.ValidationError("Objeto de conteúdo não encontrado.")
        except Exception as e:
            raise serializers.ValidationError(f"Tipo de conteúdo ou ID do objeto inválido: {e}")

        if Adoro.objects.filter(utilizador=request.user, content_type=content_type_instance, object_id=object_id).exists():
            raise serializers.ValidationError("Você já curtiu este item.", code='already_liked')

        return data

class SeguirSerializer(DynamicFieldsModelSerializer):
    follower = serializers.HiddenField(default=serializers.CurrentUserDefault())
    followed = serializers.PrimaryKeyRelatedField(queryset=User.objects.all())

    class Meta:
        model = Seguir
        fields = ['id', 'follower', 'followed']

    def validate(self, data):
        follower = data.get('follower')
        followed = data.get('followed')

        if follower == followed:
            raise serializers.ValidationError(
                "Um usuário não pode seguir a si mesmo.",
                code='self_follow'
            )

        if Seguir.objects.filter(follower=follower, followed=followed).exists():
            raise serializers.ValidationError(
                "Você já está seguindo este usuário.",
                code='already_following'
            )

        return data

class FavoritoSerializer(DynamicFieldsModelSerializer, ContentSerializerMixin, GenericContentObjectMixin):
    content_object = serializers.SerializerMethodField()
    content_type_model = serializers.SerializerMethodField()

    _prefetched_content_attr_map = {
        'receita': 'prefetched_receita',
        'publicacao': 'prefetched_publicacao',
        'estabelecimento': 'prefetched_estabelecimento',
    }

    class Meta:
        model = Favorito
        fields = [
            'id', 'utilizador', 'content_type', 'object_id',
            'data_criacao', 'content_object', 'content_type_model',
            'has_current_user_liked', 'has_current_user_favorited',
            'reacoes_culinarias_counts', 'has_current_user_reacted'
        ]
        read_only_fields = ('utilizador', 'data_criacao', 'has_current_user_liked', 'has_current_user_favorited',
                            'reacoes_culinarias_counts', 'has_current_user_reacted')

    def get_content_object(self, obj):
        content_obj = self._get_content_object_instance(obj, self._prefetched_content_attr_map)
        if not content_obj:
            return None
        return self._serialize_content_object(content_obj, obj.content_type.model, self.context.copy())

    def get_content_type_model(self, obj):
        return obj.content_type.model

    def get_has_current_user_liked(self, obj):
        content_obj = self._get_content_object_instance(obj, self._prefetched_content_attr_map)
        return ContentSerializerMixin.get_has_current_user_liked(self, content_obj) if content_obj else False

    def get_reacoes_culinarias_counts(self, obj):
        content_obj = self._get_content_object_instance(obj, self._prefetched_content_attr_map)
        return ContentSerializerMixin.get_reacoes_culinarias_counts(self, content_obj) if content_obj else {}

    def get_has_current_user_reacted(self, obj):
        content_obj = self._get_content_object_instance(obj, self._prefetched_content_attr_map)
        return ContentSerializerMixin.get_has_current_user_reacted(self, content_obj) if content_obj else None

    def get_has_current_user_favorited(self, obj):
        return True

    def validate(self, data):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            raise serializers.ValidationError({"detail": "Autenticação necessária para favoritar."}, code='not_authenticated')

        content_type_instance = data.get('content_type')
        object_id = data.get('object_id')

        if not content_type_instance or object_id is None:
            raise serializers.ValidationError("Tipo de conteúdo e ID do objeto são obrigatórios.", code='missing_fields')

        try:
            model_class = content_type_instance.model_class()
            if not model_class:
                raise serializers.ValidationError("Tipo de conteúdo inválido.")
            if not model_class.objects.filter(pk=object_id).exists():
                raise serializers.ValidationError("Objeto de conteúdo não encontrado.")
        except Exception as e:
            raise serializers.ValidationError(f"Tipo de conteúdo ou ID do objeto inválido: {e}")

        if Favorito.objects.filter(utilizador=request.user, content_type=content_type_instance, object_id=object_id).exists():
            raise serializers.ValidationError("Você já favoritou este item.", code='already_favorited')

        return data


class ReacaoCulinariaSerializer(DynamicFieldsModelSerializer):
    user = BasicUserSerializer(read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])

    class Meta:
        model = ReacaoCulinaria
        fields = ['id', 'user', 'content_type', 'object_id', 'tipo_reacao', 'criado_em']
        read_only_fields = ('user', 'criado_em')
        extra_kwargs = {
            'tipo_reacao': {'required': True, 'trim_whitespace': True},
        }

    def validate(self, data):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            raise serializers.ValidationError({"detail": "Autenticação necessária para reações."}, code='not_authenticated')

        content_type_instance = data.get('content_type')
        object_id = data.get('object_id')
        tipo_reacao = data.get('tipo_reacao')

        if not content_type_instance or object_id is None or not tipo_reacao:
            raise serializers.ValidationError("Tipo de conteúdo, ID do objeto e tipo de reação são obrigatórios.", code='missing_fields')

        if tipo_reacao not in [choice[0] for choice in REACTION_TYPES_CHOICES]:
            raise serializers.ValidationError({"tipo_reacao": "Tipo de reação inválido."}, code='invalid_reaction_type')

        try:
            model_class = content_type_instance.model_class()
            if not model_class:
                raise serializers.ValidationError(f"Tipo de conteúdo ID {content_type_instance.id} não mapeia para um modelo válido.")
            if not model_class.objects.filter(pk=object_id).exists():
                raise serializers.ValidationError(f"Objeto com ID {object_id} não encontrado para o modelo {model_class.__name__}.")

        except Exception as e:
            raise serializers.ValidationError(f"Tipo de conteúdo ou ID do objeto inválido: {e}")
        return data

# =============================================================================
# Serializers de Mensagens e Chat
# =============================================================================

class MensagemSerializer(DynamicFieldsModelSerializer):
    remetente = BasicUserSerializer(read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])

    class Meta:
        model = Mensagem
        fields = ['id', 'remetente', 'texto', 'data_envio', 'lida', 'editada', 'data_edicao']
        read_only_fields = fields
        extra_kwargs = {
            'texto': {'trim_whitespace': True, 'allow_blank': False}
        }

# --- coloque este helper no topo de serializers.py (ou antes do ConversaSerializer) ---
def _display_name_from_user(user):
    """
    Retorna o melhor nome disponível para o utilizador, com fallbacks:
    nome_completo → full_name → get_full_name() → "first last" → username.
    """
    if not user:
        return ""
    return (
        getattr(user, "nome_completo", None)
        or getattr(user, "full_name", None)
        or (user.get_full_name() if hasattr(user, "get_full_name") else None)
        or (" ".join([
            getattr(user, "first_name", "") or "",
            getattr(user, "last_name", "") or "",
        ]).strip() or None)
        or getattr(user, "username", "")
    )


# --- ConversaSerializer atualizado ---
class ConversaSerializer(DynamicFieldsModelSerializer):
    participantes = BasicUserSerializer(
        many=True,
        read_only=True,
        fields=['id', 'username', 'nome_completo', 'avatar_url']  # ok; se 'nome_completo' não existir no modelo,
                                                                  # o BasicUserSerializer deve tratá-lo ou ignorar.
    )
    ultima_mensagem = serializers.SerializerMethodField()
    group_info = serializers.SerializerMethodField()
    is_group = serializers.BooleanField(read_only=True)
    unread_count = serializers.SerializerMethodField()
    display_name = serializers.SerializerMethodField()
    participants_count = serializers.SerializerMethodField()

    class Meta:
        model = Conversa
        fields = [
            'id', 'participantes', 'data_atualizacao', 'ultima_mensagem',
            'is_group', 'group_info', 'unread_count',
            'display_name', 'participants_count',
        ]
        read_only_fields = fields

    # ---------- Helpers internos ----------
    def _current_user(self):
        req = self.context.get('request')
        return getattr(req, 'user', None) if req else None

    # ---------- Campos calculados ----------
    def get_display_name(self, obj: Conversa):
        """
        Nome amigável para exibição:
        - grupo: usa obj.name (se vazio, monta com os participantes)
        - 1:1  : usa o nome do outro participante (com fallbacks seguros)
        """
        # Grupo
        if getattr(obj, 'is_group', False):
            name = (getattr(obj, 'name', '') or '').strip()
            if name:
                return name

            # fallback: monta com até 3 participantes
            participants = []
            try:
                participants = list(obj.participantes.all()[:3])
            except Exception:
                pass
            label = ", ".join([_display_name_from_user(u) for u in participants]).strip(", ")
            return label or "Grupo"

        # 1:1 — pega o "outro" utilizador
        user = self._current_user()
        other = None
        try:
            qs = obj.participantes.exclude(id=getattr(user, 'id', None))
            other = qs.first()
        except Exception:
            # fallback conservador
            try:
                other = obj.participantes.first()
            except Exception:
                other = None

        return _display_name_from_user(other) or "Conversa"

    def get_participants_count(self, obj: Conversa) -> int:
        # Usa anotação, se existir
        for attr in ('participants_count', 'participants_count_annot'):
            val = getattr(obj, attr, None)
            if isinstance(val, int):
                return val
        # Prefetch
        try:
            return obj.participantes.count() if obj.pk else 0
        except Exception:
            return 0

    def get_group_info(self, obj: Conversa):
        """
        Se existir group_obj (legado), retorna BasicGroupSerializer.
        Caso contrário, para chats de grupo puros, devolve um resumo leve.
        Para 1:1, retorna None.
        """
        if not getattr(obj, 'is_group', False):
            return None

        group_obj = getattr(obj, 'group_obj', None)
        if group_obj:
            # import lazy para evitar ciclos
            from .serializers import BasicGroupSerializer as TempBasicGroupSerializer
            return TempBasicGroupSerializer(
                group_obj,
                context=self.context,
                fields=['id', 'name', 'photo_url', 'cover_photo_url', 'members_count', 'tipo_grupo', 'is_private']
            ).data

        return {
            "id": None,
            "name": self.get_display_name(obj),
            "photo_url": getattr(obj, 'photo_url', None),
            "cover_photo_url": getattr(obj, 'cover_photo_url', None),
            "members_count": self.get_participants_count(obj),
            "tipo_grupo": "chat",
            "is_private": True,
        }

    def get_ultima_mensagem(self, obj: Conversa):
        # 1) anotação direta
        last_msg = getattr(obj, 'last_message', None)
        if isinstance(last_msg, Mensagem):
            return MensagemSerializer(
                last_msg, context=self.context,
                fields=['texto', 'remetente', 'data_envio', 'lida']
            ).data

        # 2) prefetch list
        last_msg_list = getattr(obj, 'latest_messages', None)
        if last_msg_list:
            last_msg = last_msg_list[0]

        # 3) fallback query única
        if not last_msg and obj.pk:
            try:
                last_msg = (obj.mensagens
                            .select_related('remetente')
                            .only('id', 'texto', 'remetente_id', 'data_envio', 'lida')
                            .order_by('-data_envio')
                            .first())
            except Exception:
                last_msg = None

        if last_msg:
            return MensagemSerializer(
                last_msg, context=self.context,
                fields=['texto', 'remetente', 'data_envio', 'lida']
            ).data
        return None

    def get_unread_count(self, obj: Conversa) -> int:
        user = self._current_user()
        if not user or not getattr(user, "is_authenticated", False):
            return 0

        for attr in ('unread_count_for_user', 'unread_count', 'unread_count_annot'):
            val = getattr(obj, attr, None)
            if isinstance(val, int):
                return max(0, val)

        try:
            return (obj.mensagens
                    .filter(lida=False)
                    .exclude(remetente=user)
                    .count()) if obj.pk else 0
        except Exception:
            return 0
# =============================================================================
# Serializers de Grupos e Membros
# =============================================================================

class GroupMemberSerializer(DynamicFieldsModelSerializer):
    user_info = BasicUserSerializer(source='user', read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])
    group_info = BasicGroupSerializer(source='group', read_only=True, fields=['id', 'name', 'photo_url', 'is_private', 'tipo_grupo'])

    class Meta:
        model = GroupMember
        fields = ['id', 'group', 'user', 'user_info', 'role', 'joined_at', 'group_info']
        read_only_fields = ['group', 'joined_at', 'group_info', 'user_info']
        extra_kwargs = {
            'role': {'required': False},
            'user': {'write_only': True}
        }

    def validate(self, data):
        request_user = self.context.get('request').user
        group = data.get('group', getattr(self.instance, 'group', None))
        user_to_add_or_update = data.get('user', getattr(self.instance, 'user', None))

        if not group:
            raise serializers.ValidationError({"group": "O grupo é obrigatório."}, code='missing_group')
        if not user_to_add_or_update:
            raise serializers.ValidationError({"user": "O usuário é obrigatório para um novo membro do grupo."}, code='missing_user')

        if not self.instance or (self.instance and user_to_add_or_update and self.instance.user != user_to_add_or_update):
            if GroupMember.objects.filter(group=group, user=user_to_add_or_update).exists():
                raise serializers.ValidationError("Este usuário já é membro deste grupo.", code='already_member')

        new_role = data.get('role', getattr(self.instance, 'role', 'member'))

        if not request_user.is_authenticated:
            raise serializers.ValidationError("Autenticação necessária para gerenciar membros do grupo.")

        requesting_member = GroupMember.objects.filter(group=group, user=request_user).first()
        if not requesting_member or requesting_member.role not in ['creator', 'admin']:
            raise serializers.ValidationError("Você não tem permissão para gerenciar membros neste grupo.", code='permission_denied')

        if new_role == 'creator' and user_to_add_or_update != group.creator:
             raise serializers.ValidationError("O papel 'criador' só pode ser atribuído ao criador do grupo.", code='invalid_creator_role_assignment')

        if self.instance and self.instance.role == 'admin' and new_role == 'member' and requesting_member.role == 'admin' and requesting_member.user != group.creator:
            raise serializers.ValidationError("Um administrador não pode rebaixar outro administrador. Apenas o criador do grupo pode fazer isso.", code='admin_demotion_denied')

        return data
# Em receitas/serializers.py

# Em receitas/serializers.py

class GrupoSerializer(DynamicFieldsModelSerializer, MediaURLMixin):
    creator = BasicUserSerializer(read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])
    members = serializers.SerializerMethodField()
    members_count = serializers.IntegerField(read_only=True)
    photo_url = serializers.SerializerMethodField()
    cover_photo_url = serializers.SerializerMethodField()
    current_user_membership = serializers.SerializerMethodField()
    invite_links = serializers.SerializerMethodField()
    group_events = serializers.SerializerMethodField()
    photo = serializers.ImageField(write_only=True, required=False, allow_empty_file=True)
    cover_photo = serializers.ImageField(write_only=True, required=False, allow_empty_file=True)
    members_ids = serializers.ListField(
        child=serializers.IntegerField(),
        write_only=True,
        required=False,
        allow_empty=True,
        help_text="Lista de IDs de usuários para adicionar ao grupo (apenas na criação)."
    )

    class Meta:
        model = Grupo
        fields = [
            'id', 'name', 'description', 'rules', 'creator', 'members', 'members_ids',
            'members_count', 'created_at', 'updated_at', 'photo', 'photo_url',
            'cover_photo', 'cover_photo_url', 'tipo_grupo', 'is_private',
            'current_user_membership', 'conversa_associada', 'invite_links', 'group_events'
        ]
        read_only_fields = [ 'created_at', 'updated_at', 'photo_url', 'cover_photo_url', 'members', 'members_count', 'current_user_membership', 'conversa_associada', 'invite_links', 'group_events']
        extra_kwargs = {
            'name': {'min_length': 3, 'max_length': 50, 'trim_whitespace': True},
            'description': {'allow_blank': True, 'trim_whitespace': True, 'required': False},
            'rules': {'allow_blank': True, 'trim_whitespace': True, 'required': False},
            'tipo_grupo': {'required': False},
            'is_private': {'required': False}
        }

    def get_photo_url(self, obj):
        return self._get_media_url(obj.photo)

    def get_cover_photo_url(self, obj):
        return self._get_media_url(obj.cover_photo)

    def get_members(self, obj):
        members_queryset = getattr(obj, 'group_members', [])
        if members_queryset:
            from .serializers import GroupMemberSerializer as TempGroupMemberSerializer
            return TempGroupMemberSerializer(
                members_queryset,
                many=True,
                context={'request': self.context.get('request'), 'fields': ['id', 'user_info', 'role', 'joined_at']}
            ).data
        return []

    def get_current_user_membership(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return []
        prefetched_membership_list = getattr(obj, 'current_user_group_member', [])
        if prefetched_membership_list:
            from .serializers import GroupMemberSerializer as TempGroupMemberSerializer
            return TempGroupMemberSerializer(prefetched_membership_list, many=True, context=self.context).data
        return []

    def get_invite_links(self, obj):
        request = self.context.get('request')
        current_user_member_info = getattr(obj, 'current_user_group_member', [])
        if request and request.user.is_authenticated and current_user_member_info and (current_user_member_info[0].role in ['creator', 'admin'] or request.user.is_superuser):
            from .serializers import GroupInviteLinkSerializer as TempGroupInviteLinkSerializer
            prefetched_links = getattr(obj, 'invite_links', None)
            if prefetched_links is not None:
                return TempGroupInviteLinkSerializer(prefetched_links, many=True, context=self.context).data
        return []

    def get_group_events(self, obj):
        prefetched_events = getattr(obj, 'group_events', [])
        if prefetched_events is not None:
            from .serializers import GroupEventSerializer as TempGroupEventSerializer
            return TempGroupEventSerializer(prefetched_events, many=True, context=self.context).data
        return []

    def validate(self, data):
        request_user = self.context.get('request').user
        is_creating = self.instance is None
        if not is_creating and 'tipo_grupo' in data and data['tipo_grupo'] != self.instance.tipo_grupo:
            raise serializers.ValidationError({"tipo_grupo": "O tipo de grupo não pode ser alterado após a criação."})
        if data.get('tipo_grupo', getattr(self.instance, 'tipo_grupo', 'comunidade')) == 'chat' and data.get('is_private', False):
            raise serializers.ValidationError({'is_private': "Um grupo de chat não pode ser privado."})
        if is_creating:
            members_ids = data.get('members_ids', [])
            if request_user.id not in members_ids:
                members_ids.append(request_user.id)
            data['members_ids'] = list(set(members_ids))
            if data.get('tipo_grupo', 'comunidade') == 'comunidade' and len(data['members_ids']) < 1:
                raise serializers.ValidationError({"members_ids": "Um grupo de comunidade precisa de pelo menos um membro (o criador)."})
        if not is_creating:
            if 'is_private' in data and data['is_private'] != self.instance.is_private:
                if request_user != self.instance.creator:
                    raise serializers.ValidationError({"is_private": "Apenas o criador do grupo pode alterar a privacidade."}, code='permission_denied')
            if 'members_ids' in data:
                raise serializers.ValidationError({"members_ids": "Membros do grupo devem ser gerenciados através das APIs de membros (adicionar/remover/atualizar papel)."})
        return data

    @transaction.atomic
    def create(self, validated_data):
        photo_file = validated_data.pop('photo', None)
        cover_photo_file = validated_data.pop('cover_photo', None)
        members_ids = validated_data.pop('members_ids', [])
        
        # A ViewSet já injeta o 'creator' em validated_data.
        # Esta linha cria o grupo com o criador correto.
        grupo = Grupo.objects.create(**validated_data)

        if photo_file:
            grupo.photo = photo_file
        if cover_photo_file:
            grupo.cover_photo = cover_photo_file
        grupo.save()

        creator_instance = validated_data.get('creator')

        for member_id in members_ids:
            try:
                member_user = User.objects.get(id=member_id)
                if member_user == creator_instance:
                    continue
                GroupMember.objects.get_or_create(group=grupo, user=member_user, defaults={'role': 'member'})
            except User.DoesNotExist:
                logger.warning(f"GrupoSerializer: Membro com ID {member_id} não encontrado para adicionar ao grupo {grupo.name}.")

        logger.info(f"Grupo {grupo.name} criado por {grupo.creator.username}.")
        return grupo

    @transaction.atomic
    def update(self, instance, validated_data):
        validated_data.pop('creator', None)
        validated_data.pop('tipo_grupo', None)
        photo_file = validated_data.pop('photo', None)
        cover_photo_file = validated_data.pop('cover_photo', None)
        clear_photo = 'photo' in self.initial_data and self.initial_data['photo'] is None
        clear_cover_photo = 'cover_photo' in self.initial_data and self.initial_data['cover_photo'] is None
        self._handle_file_field(instance, 'photo', photo_file if photo_file is not None else ('' if clear_photo else None))
        self._handle_file_field(instance, 'cover_photo', cover_photo_file if cover_photo_file is not None else ('' if clear_cover_photo else None))
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        logger.info(f"Grupo {instance.name} atualizado.")
        return instance

class GroupMembershipRequestSerializer(DynamicFieldsModelSerializer):
    group_info = BasicGroupSerializer(source='group', read_only=True, fields=['id', 'name', 'photo_url'])
    user_info = BasicUserSerializer(source='user', read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])
    processed_by_info = BasicUserSerializer(source='processed_by', read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])

    class Meta:
        model = GroupMembershipRequest
        fields = ['id', 'group', 'group_info', 'user', 'user_info', 'created_at', 'is_approved', 'is_rejected', 'processed_by', 'processed_by_info', 'processed_at']
        read_only_fields = ['group', 'user', 'created_at', 'is_approved', 'is_rejected', 'processed_by', 'processed_by_info', 'processed_at']

    def validate(self, data):
        request_user = self.context.get('request').user
        group = data.get('group')

        if not group:
            raise serializers.ValidationError({"group": "O grupo é obrigatório."}, code='missing_group')
        
        if not self.instance:
            if not request_user.is_authenticated:
                raise serializers.ValidationError("Autenticação necessária para solicitar adesão.", code='not_authenticated')

            if GroupMember.objects.filter(group=group, user=request_user).exists():
                raise serializers.ValidationError({"detail": "Você já é membro deste grupo."}, code='already_member')

            if GroupMembershipRequest.objects.filter(group=group, user=request_user, is_approved=False, is_rejected=False).exists():
                raise serializers.ValidationError({"detail": "Você já tem uma solicitação pendente para este grupo."}, code='request_pending')

        return data

class GroupInviteLinkSerializer(DynamicFieldsModelSerializer):
    group_info = BasicGroupSerializer(source='group', read_only=True, fields=['id', 'name', 'photo_url', 'is_private', 'tipo_grupo'])
    created_by_info = BasicUserSerializer(source='created_by', read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])

    class Meta:
        model = GroupInviteLink
        fields = [
            'id', 'group', 'group_info', 'code', 'created_by', 'created_by_info',
            'created_at', 'expires_at', 'max_uses', 'current_uses', 'is_active'
        ]
        read_only_fields = ['code', 'created_by', 'created_by_info', 'created_at', 'current_uses', 'is_active', 'group_info']
        extra_kwargs = {
            'expires_at': {'required': False, 'allow_null': True},
            'max_uses': {'required': False, 'allow_null': True, 'min_value': 1},
        }

    def validate(self, data):
        request_user = self.context.get('request').user
        group = data.get('group')

        if not group:
            raise serializers.ValidationError({"group": "O grupo é obrigatório."}, code='missing_group')

        if not request_user.is_authenticated:
            raise serializers.ValidationError("Autenticação necessária para criar link de convite.", code='not_authenticated')

        member = GroupMember.objects.filter(group=group, user=request_user).first()
        if not member or member.role not in ['creator', 'admin']:
            raise serializers.ValidationError({"detail": "Você não tem permissão para gerar links de convite para este grupo."}, code='permission_denied')

        if not group.is_private:
            raise serializers.ValidationError({"group": "Links de convite só podem ser gerados para grupos privados."}, code='not_private_group')

        expires_at = data.get('expires_at')
        if expires_at and expires_at <= timezone.now():
            raise serializers.ValidationError({"expires_at": "A data de expiração deve ser no futuro."}, code='invalid_expiry_date')

        max_uses = data.get('max_uses')
        if max_uses is not None and max_uses <= 0:
             raise serializers.ValidationError({"max_uses": "O número máximo de usos deve ser maior que zero."}, code='invalid_max_uses')

        data['created_by'] = request_user

        return data

class GroupEventSerializer(DynamicFieldsModelSerializer):
    creator_info = BasicUserSerializer(read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])
    group_info = BasicGroupSerializer(source='group', read_only=True, fields=['id', 'name', 'photo_url', 'is_private', 'tipo_grupo'])
    participants_info = BasicUserSerializer(source='participants', many=True, read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])
    
    participants_ids = serializers.ListField(
        child=serializers.IntegerField(),
        write_only=True,
        required=False,
        allow_empty=True,
        help_text="Lista de IDs de usuários participantes do evento."
    )
    is_participating = serializers.SerializerMethodField()

    event_latitude = serializers.SerializerMethodField(help_text="Latitude do evento.")
    event_longitude = serializers.SerializerMethodField(help_text="Longitude do evento.")

    input_event_latitude = serializers.FloatField(write_only=True, required=False, allow_null=True, min_value=-90, max_value=90)
    input_event_longitude = serializers.FloatField(write_only=True, required=False, allow_null=True, min_value=-180, max_value=180)


    class Meta:
        model = GroupEvent
        fields = [
            'id', 'group', 'group_info', 'title', 'description', 'start_time', 'end_time',
            'location',
            'event_point',
            'event_latitude', 'event_longitude',
            'input_event_latitude', 'input_event_longitude',
            'creator', 'creator_info', 'participants', 'participants_info', 'participants_ids',
            'created_at', 'updated_at', 'is_participating'
        ]
        read_only_fields = ['creator', 'creator_info', 'group_info', 'participants_info', 'created_at', 'updated_at', 'is_participating', 'event_latitude', 'event_longitude']
        extra_kwargs = {
            'title': {'min_length': 5, 'max_length': 255, 'trim_whitespace': True},
            'description': {'allow_blank': True, 'required': False, 'trim_whitespace': True},
            'location': {'allow_blank': True, 'required': False, 'trim_whitespace': True},
            'participants': {'required': False, 'write_only': True},
            'event_point': {'write_only': True, 'required': False, 'allow_null': True},
        }

    def get_is_participating(self, obj):
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            prefetched_is_participating = getattr(obj, 'current_user_is_participating', [])
            if prefetched_is_participating is not None:
                return len(prefetched_is_participating) > 0
        return False

    def get_event_latitude(self, obj):
        return obj.event_point.y if obj.event_point else None

    def get_event_longitude(self, obj):
        return obj.event_point.x if obj.event_point else None

    def validate(self, data):
        request_user = self.context.get('request').user
        is_creating = self.instance is None

        group = data.get('group', (self.instance.group if self.instance else None))
        
        if not group:
            raise serializers.ValidationError({"group": "O grupo é obrigatório."}, code='missing_group')

        if not request_user.is_authenticated:
            raise serializers.ValidationError("Autenticação necessária para criar/editar eventos.", code='not_authenticated')

        member = GroupMember.objects.filter(group=group, user=request_user).first()
        if not member or member.role not in ['creator', 'admin']:
            raise serializers.ValidationError({"detail": "Você não tem permissão para criar ou editar eventos neste grupo."}, code='permission_denied')
        
        start_time = data.get('start_time', (self.instance.start_time if self.instance else None))
        end_time = data.get('end_time', (self.instance.end_time if self.instance else None))

        if start_time and end_time and start_time >= end_time:
            raise serializers.ValidationError({'end_time': "A hora de término deve ser posterior à hora de início."}, code='invalid_time_range')
        
        if is_creating and start_time and start_time < timezone.now():
            raise serializers.ValidationError({'start_time': "A hora de início de um novo evento não pode ser no passado."})
        
        input_event_latitude = data.get('input_event_latitude')
        input_event_longitude = data.get('input_event_longitude')

        if input_event_latitude is not None and input_event_longitude is not None:
            try:
                data['event_point'] = GEOSGeometry(f'POINT({input_event_longitude} {input_event_latitude})', srid=4326)
            except Exception as e:
                raise serializers.ValidationError({"event_point": f"Coordenadas de localização do evento inválidas: {e}"})
        elif (input_event_latitude is not None and input_event_longitude is None) or \
             (input_event_latitude is None and input_event_longitude is not None):
            raise serializers.ValidationError({"event_point": "Latitude e longitude do evento devem ser fornecidas juntas, ou ambas omitidas."})
        elif (input_event_latitude is None and input_event_longitude is None) and ('input_event_latitude' in self.initial_data and 'input_event_longitude' in self.initial_data):
            data['event_point'] = None
        elif self.instance and 'event_point' not in data and 'input_event_latitude' not in self.initial_data:
            data['event_point'] = self.instance.event_point
        else:
            data['event_point'] = None

        participants_ids = data.pop('participants_ids', None)
        data['_participants_ids'] = participants_ids

        return data

    @transaction.atomic
    def create(self, validated_data):
        participants_ids = validated_data.pop('_participants_ids', [])
        event_point_data = validated_data.pop('event_point', None)
        
        validated_data['creator'] = self.context['request'].user
        
        validated_data.pop('input_event_latitude', None)
        validated_data.pop('input_event_longitude', None)

        group_event = GroupEvent.objects.create(event_point=event_point_data, **validated_data)
        
        group_event.participants.add(group_event.creator)
        for user_id in participants_ids:
            try:
                user = User.objects.get(id=user_id)
                if user != group_event.creator:
                    group_event.participants.add(user)
                    Notificacao.objects.create(
                        user=user,
                        sender=group_event.creator,
                        type='group_event_joined',
                        content_type=ContentType.objects.get_for_model(GroupEvent),
                        object_id=group_event.id,
                        text=f"Você foi adicionado(a) ao evento '{group_event.title}' no grupo '{group_event.group.name}'."
                    )
            except User.DoesNotExist:
                logger.warning(f"User {user_id} not found for event {group_event.id}.")

        if group_event.group.creator and group_event.group.creator != group_event.creator:
            Notificacao.objects.create(
                user=group_event.group.creator,
                sender=group_event.creator,
                type='group_event_created',
                content_type=ContentType.objects.get_for_model(GroupEvent),
                object_id=group_event.id,
                text=f"Um novo evento '{group_event.title}' foi criado no seu grupo '{group_event.group.name}'."
            )

        logger.info(f"Group event '{group_event.title}' created in group {group_event.group.name} by {group_event.creator.username}.")
        return group_event

    @transaction.atomic
    def update(self, instance, validated_data):
        participants_ids = validated_data.pop('_participants_ids', None)

        validated_data.pop('creator', None)
        validated_data.pop('group', None)
        
        if 'event_point' in validated_data:
            instance.event_point = validated_data.pop('event_point')
        validated_data.pop('input_event_latitude', None)
        validated_data.pop('input_event_longitude', None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        if participants_ids is not None:
            old_participants_ids = set(instance.participants.all().values_list('id', flat=True))
            new_participants_ids_set = set(participants_ids)
            
            to_add_ids = list(new_participants_ids_set - old_participants_ids)
            for user_id in to_add_ids:
                try:
                    user = User.objects.get(id=user_id)
                    instance.participants.add(user)
                    Notificacao.objects.create(
                        user=user,
                        sender=self.context['request'].user,
                        type='group_event_joined',
                        content_type=ContentType.objects.get_for_model(GroupEvent),
                        object_id=instance.id,
                        text=f"Você foi adicionado(a) ao evento '{instance.title}' no grupo '{instance.group.name}'."
                    )
                except User.DoesNotExist:
                    logger.warning(f"User {user_id} not found when adding to event {instance.id}.")

            to_remove_ids = list(old_participants_ids - new_participants_ids_set)
            for user_id in to_remove_ids:
                try:
                    user = User.objects.get(id=user_id)
                    if user == instance.creator:
                        logger.warning(f"Creator {user.username} cannot be removed from event {instance.id} via participants list update.")
                        continue
                    instance.participants.remove(user)
                    Notificacao.objects.create(
                        user=user,
                        sender=self.context['request'].user,
                        type='group_event_left',
                        content_type=ContentType.objects.get_for_model(GroupEvent),
                        object_id=instance.id,
                        text=f"Você foi removido(a) do evento '{instance.title}' no grupo '{instance.group.name}'."
                    )
                except User.DoesNotExist:
                    logger.warning(f"User {user_id} not found when removing from event {instance.id}.")

        logger.info(f"Group event '{instance.title}' (ID: {instance.id}) updated by {self.context['request'].user.username}.")
        return instance

# =============================================================================
# NOVOS MODELOS: Coleções de Receitas
# --- Serializer para itens da coleção de receitas (necessário por RecipeCollectionSerializer) ---


class RecipeCollectionItemSerializer(serializers.ModelSerializer):
    # Evita depender de outros serializers e de ordem de definição
    recipe = serializers.SerializerMethodField()
    added_by = UserBasicSerializer(read_only=True)

    class Meta:
        model = RecipeCollectionItem
        fields = ('id', 'recipe', 'added_by', 'added_at')
        read_only_fields = fields

    def get_recipe(self, obj):
        r = getattr(obj, 'recipe', None)
        if not r:
            return None

        # tenta obter uma miniatura se existir
        thumb = None
        for attr in ('imagem_capa', 'image', 'foto', 'thumbnail'):
            val = getattr(r, attr, None)
            if val:
                try:
                    thumb = val.url
                except Exception:
                    thumb = str(val)
                if thumb:
                    break

        autor_username = None
        autor = getattr(r, 'autor', None)
        if autor:
            autor_username = getattr(autor, 'username', None)

        return {
            'id': r.id,
            'titulo': getattr(r, 'titulo', getattr(r, 'title', '')),
            'autor_username': autor_username,
            'thumbnail': thumb,
        }
# --- fim RecipeCollectionItemSerializer ---


class RecipeCollectionSerializer(serializers.ModelSerializer):
    creator = UserBasicSerializer(read_only=True)
    is_collaborative = serializers.BooleanField()
    recipes_count = serializers.IntegerField(read_only=True, source='items.count')

    class Meta:
        model = RecipeCollection
        fields = (
            'id', 'name', 'description',
            'creator', 'group',
            'is_collaborative', 'collaborators',
            'recipes_count',
            'created_at', 'updated_at',
        )


    def get_recipe_info(self, obj):
        request = self.context.get('request')
        if obj.recipe:
            from .serializers import ReceitaSerializer as TempReceitaSerializer
            return TempReceitaSerializer(obj.recipe, context={'request': request}, fields=[
                'id', 'titulo', 'image_url', 'video_url', 'autor', 'grupo_info', 'dificuldade', 'categoria'
            ]).data
        return None

    def validate(self, data):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            raise serializers.ValidationError({"detail": "Autenticação necessária para adicionar receita à coleção."}, code='not_authenticated')

        collection = data.get('collection')
        recipe = data.get('recipe')

        if not collection or not recipe:
            raise serializers.ValidationError("Coleção e receita são obrigatórias.", code='missing_fields')

        is_creator = collection.creator == request.user
        is_group_admin = False
        if collection.group:
            member = GroupMember.objects.filter(group=collection.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True
        
        is_collection_collaborator = False
        if collection.is_collaborative and not collection.group and request.user.is_authenticated:
            is_collection_collaborator = collection.collaborators.filter(id=request.user.id).exists()

        if not (is_creator or is_group_admin or is_collection_collaborator):
            raise serializers.ValidationError({"detail": "Você não tem permissão para adicionar receitas a esta coleção."}, code='permission_denied')
        
        if collection.group and collection.group.is_private:
            if not GroupMember.objects.filter(group=collection.group, user=request.user).exists():
                raise serializers.ValidationError({"detail": "Você não é membro deste grupo privado para adicionar à coleção."}, code='not_group_member')

        if RecipeCollectionItem.objects.filter(collection=collection, recipe=recipe).exists():
            raise serializers.ValidationError({"recipe": "Esta receita já está nesta coleção."}, code='duplicate_recipe_in_collection')
        
        data['added_by'] = request.user
        return data


class RecipeCollectionSerializer(DynamicFieldsModelSerializer, CollaborativeOwnershipMixin):
    creator = BasicUserSerializer(read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])
    group_info = BasicGroupSerializer(source='group', read_only=True, fields=['id', 'name', 'photo_url', 'is_private', 'tipo_grupo'])
    items = RecipeCollectionItemSerializer(many=True, read_only=True, source='items')
    recipes_count = serializers.IntegerField(read_only=True)
    
    collaborators_ids = serializers.ListField(
        child=serializers.IntegerField(),
        write_only=True,
        required=False,
        allow_empty=True,
        help_text="Lista de IDs de usuários para adicionar como colaboradores (apenas para coleções não-grupo e colaborativas)."
    )
    collaborators = BasicUserSerializer(many=True, read_only=True, source='collaborators', fields=['id', 'username', 'nome_completo', 'avatar_url'])
    collaborators_count = serializers.IntegerField(read_only=True)
    current_user_is_collaborator = serializers.SerializerMethodField()

    class Meta:
        model = RecipeCollection
        fields = [
            'id', 'name', 'description', 'creator', 'created_at', 'updated_at',
            'group', 'group_info', 'is_public', 'is_collaborative',
            'items', 'recipes_count', 'collaborators_ids', 'collaborators',
            'collaborators_count', 'current_user_is_collaborator'
        ]
        read_only_fields = ['creator', 'created_at', 'updated_at', 'recipes_count', 'collaborators', 'collaborators_count', 'group_info', 'current_user_is_collaborator']
        extra_kwargs = {
            'name': {'min_length': 3, 'max_length': 255, 'trim_whitespace': True},
            'description': {'allow_blank': True, 'trim_whitespace': True, 'required': False},
            'group': {'required': False, 'allow_null': True, 'write_only': True},
            'is_public': {'required': False},
            'is_collaborative': {'required': False},
        }

    def get_current_user_is_collaborator(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False
        
        if obj.group:
            group_member_info = getattr(obj.group, 'current_user_group_member', [])
            return len(group_member_info) > 0
        
        prefetched_is_collaborator = getattr(obj, 'current_user_is_collaborator', [])
        if prefetched_is_collaborator:
            return len(prefetched_is_collaborator) > 0
        return False

    def validate(self, data):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            raise serializers.ValidationError({"detail": "Autenticação necessária para criar/editar coleção."}, code='not_authenticated')

        return self._validate_collaborative_ownership(data, request.user, self.instance, 'Coleção de Receita')

    @transaction.atomic
    def create(self, validated_data):
        collaborators_ids = validated_data.pop('_collaborators_ids_to_process', [])
        
        creator_instance = validated_data.get('creator')

        collection = RecipeCollection.objects.create(**validated_data)

        if collection.is_collaborative and collection.group is None:
            if creator_instance:
                 collection.collaborators.add(creator_instance)
            for member_id in collaborators_ids:
                try:
                    member_user = User.objects.get(id=member_id)
                    if member_user != creator_instance:
                        collection.collaborators.add(member_user)
                except User.DoesNotExist:
                    logger.warning(f"RecipeCollectionSerializer: Membro com ID {member_id} não encontrado para adicionar à coleção {collection.name}.")

        logger.info(f"Coleção de Receitas '{collection.name}' criada por {collection.creator.username if collection.creator else 'N/A'}.")
        return collection

    @transaction.atomic
    def update(self, instance, validated_data):
        validated_data.pop('creator', None)
        validated_data.pop('group', None)
        
        collaborators_ids = validated_data.pop('_collaborators_ids_to_process', None)

        if collaborators_ids is not None:
            if instance.is_collaborative and instance.group is None:
                current_collaborators_to_set = set()
                if instance.creator:
                    current_collaborators_to_set.add(instance.creator.id)
                
                request_user = self.context['request'].user
                if request_user.is_authenticated and instance.collaborators.filter(id=request_user.id).exists():
                    current_collaborators_to_set.add(request_user.id)

                for member_id in collaborators_ids:
                    current_collaborators_to_set.add(member_id)
                
                instance.collaborators.set(list(current_collaborators_to_set))
            elif collaborators_ids:
                raise serializers.ValidationError({"collaborators_ids": "Não é possível adicionar colaboradores diretos a uma coleção não colaborativa ou associada a grupo."})

        for attr, value in validated_data.items():
            setattr(instance, attr, value)

        instance.save()
        logger.info(f"Coleção de Receitas '{instance.name}' atualizada.")
        return instance

# =============================================================================
# NOVOS MODELOS: Concursos
# =============================================================================

class ContestPrizeSerializer(DynamicFieldsModelSerializer, MediaURLMixin):
    establishment_partner_info = BasicEstabelecimentoSerializer(source='establishment_partner', read_only=True)
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = ContestPrize
        fields = ['id', 'title', 'description', 'value', 'image', 'image_url', 'establishment_partner', 'establishment_partner_info']
        read_only_fields = ['image_url', 'establishment_partner_info']
        extra_kwargs = {
            'title': {'min_length': 3, 'max_length': 255, 'trim_whitespace': True},
            'description': {'allow_blank': True, 'required': False, 'trim_whitespace': True},
            'value': {'required': False, 'allow_null': True, 'min_value': 0},
            'image': {'write_only': True, 'required': False, 'allow_empty_file': True},
            'establishment_partner': {'required': False, 'allow_null': True, 'write_only': True}
        }

    def get_image_url(self, obj):
        return self._get_media_url(obj.image)

    def validate(self, data):
        if not self.instance:
            if not data.get('title') and not data.get('description') and data.get('value') is None and data.get('image') is None and data.get('establishment_partner') is None:
                raise serializers.ValidationError("Um prêmio deve ter pelo menos um título, descrição, valor, imagem ou parceiro definido.", code='empty_prize')
        return data


class ContestSerializer(DynamicFieldsModelSerializer):
    creator = BasicUserSerializer(read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])
    group_info = BasicGroupSerializer(source='group', read_only=True, fields=['id', 'name', 'photo_url', 'is_private', 'tipo_grupo'])
    submissions_count = serializers.IntegerField(read_only=True)
    
    submissions = serializers.SerializerMethodField()
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    
    winning_submission = serializers.SerializerMethodField()
    prizes = ContestPrizeSerializer(many=True, required=False, allow_empty=True)

    class Meta:
        model = Contest
        fields = [
            'id', 'title', 'description', 'rules', 'start_date', 'end_date',
            'creator', 'group', 'group_info', 'status', 'status_display',
            'created_at', 'updated_at', 'submissions_count', 'submissions',
            'winning_submission', 'prizes'
        ]
        read_only_fields = ['creator', 'status', 'status_display', 'created_at', 'updated_at', 'submissions_count', 'submissions', 'group_info', 'winning_submission']
        extra_kwargs = {
            'title': {'min_length': 5, 'max_length': 255, 'trim_whitespace': True},
            'description': {'min_length': 10, 'trim_whitespace': True},
            'rules': {'allow_blank': True, 'required': False, 'trim_whitespace': True},
            'group': {'required': False, 'allow_null': True, 'write_only': True},
        }

    def get_submissions(self, obj):
        prefetched_submissions = getattr(obj, 'submissions', [])
        if prefetched_submissions:
            from .serializers import ContestSubmissionSerializer as TempContestSubmissionSerializer
            return TempContestSubmissionSerializer(
                prefetched_submissions,
                many=True,
                context={'request': self.context.get('request'), 'fields': ['id', 'title', 'user', 'submission_date', 'votes_count', 'content_object', 'has_current_user_voted']}
            ).data
        return []
    
    def get_winning_submission(self, obj):
        if obj.winning_submission:
            from .serializers import ContestSubmissionSerializer as TempContestSubmissionSerializer
            return TempContestSubmissionSerializer(
                obj.winning_submission,
                context={'request': self.context.get('request'), 'fields': ['id', 'title', 'user', 'votes_count', 'content_object']}
            ).data
        return None

    def get_prizes(self, obj):
        prefetched_prizes = getattr(obj, 'prizes', [])
        if prefetched_prizes is not None:
            return ContestPrizeSerializer(prefetched_prizes, many=True, context=self.context).data
        return []

    def validate(self, data):
        request = self.context.get('request')
        is_creating = self.instance is None

        start_date = data.get('start_date', self.instance.start_date if self.instance else None)
        end_date = data.get('end_date', self.instance.end_date if self.instance else None)

        if start_date and end_date and start_date >= end_date:
            raise serializers.ValidationError({'end_date': "A data de término deve ser posterior à data de início."}, code='invalid_date_range')
        
        if is_creating and start_date and start_date < timezone.now():
            raise serializers.ValidationError({'start_date': "A data de início de um novo concurso não pode ser no passado."})

        group = data.get('group')
        if group:
            if not request.user.is_authenticated:
                raise serializers.ValidationError({"group": "Você precisa estar autenticado para associar um concurso a um grupo."}, code='not_authenticated')
            member = GroupMember.objects.filter(group=group, user=request.user).first()
            if not member or member.role not in ['creator', 'admin']:
                raise serializers.ValidationError({"group": "Você não tem permissão para criar concursos neste grupo (não é admin/criador)."}, code='group_permission_denied')
        
        if not is_creating and 'status' in data and data['status'] != self.instance.status:
            raise serializers.ValidationError({"status": "O status do concurso não pode ser alterado manualmente. Use a ação 'Finalizar Concurso'."}, code='status_read_only')
        
        prizes_data = data.get('prizes', [])
        if prizes_data:
            for prize_data in prizes_data:
                prize_instance = None
                if self.instance and 'id' in prize_data and prize_data['id'] is not None:
                    try:
                        prize_instance = self.instance.prizes.get(id=prize_data['id'])
                    except ContestPrize.DoesNotExist:
                        raise serializers.ValidationError({"prizes": f"Prêmio com ID {prize_data['id']} não encontrado neste concurso."}, code='invalid_prize_id')

                prize_serializer = ContestPrizeSerializer(instance=prize_instance, data=prize_data, context=self.context, partial=self.partial)
                try:
                    prize_serializer.is_valid(raise_exception=True)
                except serializers.ValidationError as e:
                    raise serializers.ValidationError({"prizes": e.detail})

        return data

    @transaction.atomic
    def create(self, validated_data):
        prizes_data = validated_data.pop('prizes', [])

        contest = Contest.objects.create(creator=self.context['request'].user, **validated_data)
        
        for prize_data in prizes_data:
            image_file = prize_data.pop('image', None)
            if 'id' in prize_data:
                prize_data.pop('id')
            prize = ContestPrize.objects.create(contest=contest, **prize_data)
            if image_file:
                prize.image = image_file
                prize.save(update_fields=['image'])
            logger.debug(f"Concurso {contest.id}: Prêmio {prize.title} criado.")

        logger.info(f"Concurso '{contest.title}' criado por {contest.creator.username}.")
        return contest

    @transaction.atomic
    def update(self, instance, validated_data):
        logger.debug(f"ConcursoSerializer.update - instance: {instance.id}, validated_data (before pops): {validated_data.keys()}")

        validated_data.pop('creator', None)
        validated_data.pop('group', None)
        validated_data.pop('winning_submission', None)

        if 'status' in validated_data and validated_data['status'] != instance.status:
            pass

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        if prizes_data is not serializers.empty:
            incoming_prize_ids = {prize.get('id') for prize in prizes_data if prize.get('id') is not None}
            existing_prize_ids = set(instance.prizes.all().values_list('id', flat=True))

            for prize_id_to_delete in existing_prize_ids - incoming_prize_ids:
                prize_to_delete = instance.prizes.get(id=prize_id_to_delete)
                prize_to_delete.delete()
                logger.info(f"Concurso {instance.id}: Prêmio {prize_id_to_delete} removido.")

            for prize_data in prizes_data:
                prize_id = prize_data.get('id')
                image_file = prize_data.pop('image', None)
                clear_image = 'image' in prize_data and prize_data['image'] is None

                if prize_id and isinstance(prize_id, int):
                    prize_instance = instance.prizes.get(id=prize_id)
                    for attr, value in prize_data.items():
                        setattr(prize_instance, attr, value)
                    self.fields['prizes'].child._handle_file_field(prize_instance, 'image', image_file if image_file is not None else ('' if clear_image else None))
                    prize_instance.save()
                    logger.debug(f"Concurso {instance.id}: Prêmio {prize_instance.id} atualizado.")
                else:
                    if 'id' in prize_data:
                        prize_data.pop('id')
                    prize = ContestPrize.objects.create(contest=instance, **prize_data)
                    if image_file:
                        prize.image = image_file
                        prize.save(update_fields=['image'])
                    logger.debug(f"Concurso {instance.id}: Novo prêmio {prize.title} criado.")

        logger.info(f"Concurso '{instance.title}' atualizado.")
        return instance


class ContestSubmissionSerializer(DynamicFieldsModelSerializer, GenericContentObjectMixin):
    user = BasicUserSerializer(read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])
    contest_info = ContestSerializer(source='contest', read_only=True, fields=['id', 'title', 'status', 'start_date', 'end_date'])
    
    content_object = serializers.SerializerMethodField()
    content_type_model = serializers.SerializerMethodField()
    
    votes_count = serializers.IntegerField(read_only=True)
    has_current_user_voted = serializers.SerializerMethodField()

    content_type = serializers.PrimaryKeyRelatedField(
        queryset=ContentType.objects.filter(model__in=['receita', 'publicacao']),
        write_only=True,
        label="Tipo de Conteúdo (Receita ou Publicacao)"
    )
    object_id = serializers.IntegerField(write_only=True, label="ID do Objeto de Conteúdo")

    _prefetched_content_attr_map = {
        'receita': 'prefetched_recipe_content',
        'publicacao': 'prefetched_publicacao_content'
    }

    class Meta:
        model = ContestSubmission
        fields = [
            'id', 'contest', 'contest_info', 'user', 'title', 'description', 'submission_date',
            'content_type', 'object_id', 'content_object', 'content_type_model',
            'votes_count', 'has_current_user_voted'
        ]
        read_only_fields = ['contest', 'user', 'submission_date', 'contest_info', 'content_object', 'content_type_model', 'votes_count', 'has_current_user_voted']
        extra_kwargs = {
            'title': {'min_length': 5, 'max_length': 255, 'trim_whitespace': True},
            'description': {'allow_blank': True, 'required': False, 'trim_whitespace': True},
        }

    def get_content_object(self, obj):
        content_obj = self._get_content_object_instance(obj, self._prefetched_content_attr_map)
        if not content_obj:
            return None
        return self._serialize_content_object(content_obj, obj.content_type.model, self.context.copy())

    def get_content_type_model(self, obj):
        return obj.content_type.model

    def get_has_current_user_voted(self, obj):
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            prefetched_vote = getattr(obj, 'current_user_vote', [])
            if prefetched_vote is not None:
                return len(prefetched_vote) > 0
        return False

    def validate(self, data):
        request = self.context.get('request')
        user = request.user
        contest = data.get('contest')
        content_type = data.get('content_type')
        object_id = data.get('object_id')

        if user == contest.creator:
            raise serializers.ValidationError({"detail": "Você não pode submeter ao seu próprio concurso."}, code='self_submission')

        if contest.status != 'active':
            raise serializers.ValidationError({"detail": "Não é possível submeter a um concurso que não está ativo."}, code='contest_not_active')
        
        if ContestSubmission.objects.filter(contest=contest, user=user).exists():
            raise serializers.ValidationError({"detail": "Você já submeteu a este concurso."}, code='already_submitted')

        if not content_type or object_id is None:
            raise serializers.ValidationError("Tipo de conteúdo e ID do objeto são obrigatórios.", code='missing_content_data')
        
        if content_type.model not in ['receita', 'publicacao']:
            raise serializers.ValidationError({"content_object": "A submissão deve ser uma Receita ou Publicação."}, code='invalid_content_type')

        try:
            model_class = content_type.model_class()
            if not model_class:
                raise serializers.ValidationError("Tipo de conteúdo inválido.")
            
            content_instance = model_class.objects.get(pk=object_id)

            content_owner = None
            if hasattr(content_instance, 'autor') and content_instance.autor:
                content_owner = content_instance.autor
            elif hasattr(content_instance, 'estabelecimento') and content_instance.estabelecimento and content_instance.estabelecimento.user:
                content_owner = content_instance.estabelecimento.user
            elif hasattr(content_instance, 'grupo') and content_instance.grupo and content_instance.grupo.creator:
                content_owner = content_instance.grupo.creator
            
            if content_owner != user:
                raise serializers.ValidationError({"content_object": "Você só pode submeter seu próprio conteúdo (receita/publicação ou conteúdo de um grupo/estabelecimento que você criou/pertence)."}, code='not_owner_of_content')
            
            if hasattr(content_instance, 'grupo') and content_instance.grupo:
                if not GroupMember.objects.filter(group=content_instance.grupo, user=user).exists():
                    raise serializers.ValidationError({"content_object": "Você só pode submeter conteúdo de grupos dos quais é membro."}, code='not_member_of_group_content')

        except model_class.DoesNotExist:
            raise serializers.ValidationError({"object_id": "Conteúdo especificado não encontrado."}, code='content_not_found')
        except Exception as e:
            raise serializers.ValidationError(f"Erro ao validar conteúdo: {e}", code='content_validation_error')

        return data


class ContestVoteSerializer(DynamicFieldsModelSerializer):
    class Meta:
        model = ContestVote
        fields = ['id', 'submission', 'user', 'vote_date']
        read_only_fields = ['user', 'vote_date']
        extra_kwargs = {
            'submission': {'required': True, 'write_only': True}
        }

    def validate(self, data):
        request = self.context.get('request')
        user = request.user
        submission = data.get('submission')

        if not submission:
            raise serializers.ValidationError({"submission": "Submissão é obrigatória para votar."}, code='missing_submission')

        if user == submission.user:
            raise serializers.ValidationError("Você não pode votar na sua própria submissão.", code='self_vote')

        if submission.contest.status != 'active':
            raise serializers.ValidationError({"detail": "Não é possível votar em um concurso que não está ativo."}, code='contest_not_active')
        
        if ContestVote.objects.filter(submission=submission, user=user).exists():
            raise serializers.ValidationError("Você já votou nesta submissão.", code='already_voted')

        return data

# =============================================================================
# NOVOS MODELOS: Planeamento de Refeições
# =============================================================================




# serializers.py (trechos)

class MealPlanRecipeSerializer(DynamicFieldsModelSerializer):
    recipe_info = serializers.SerializerMethodField()

    class Meta:
        model = MealPlanRecipe
        fields = ['id', 'meal_plan', 'recipe', 'recipe_info', 'day_of_week', 'meal_type', 'notes']
        read_only_fields = ['meal_plan', 'recipe_info']
        extra_kwargs = {
            'meal_plan': {'write_only': True, 'required': True},
            'recipe': {'write_only': True, 'required': True},
            'day_of_week': {'required': True, 'trim_whitespace': True},
            'meal_type': {'required': True, 'trim_whitespace': True},
            'notes': {'allow_blank': True, 'required': False, 'trim_whitespace': True}
        }

    def get_recipe_info(self, obj):
        request = self.context.get('request')
        if obj.recipe:
            from .serializers import ReceitaSerializer as TempReceitaSerializer
            return TempReceitaSerializer(
                obj.recipe,
                context={'request': request},
                fields=['id', 'titulo', 'image_url', 'video_url', 'autor', 'grupo_info', 'dificuldade', 'categoria']
            ).data
        return None

    def validate(self, data):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            raise serializers.ValidationError({"detail": "Autenticação necessária para adicionar receita ao plano."}, code='not_authenticated')

        meal_plan = data.get('meal_plan')
        recipe = data.get('recipe')
        day_of_week = data.get('day_of_week')
        meal_type = data.get('meal_type')

        if not meal_plan or not recipe or not day_of_week or not meal_type:
            raise serializers.ValidationError(
                "Plano de refeição, receita, dia da semana e tipo de refeição são obrigatórios.",
                code='missing_fields'
            )

        is_owner = meal_plan.creator == request.user
        is_collaborator = meal_plan.is_collaborative and not meal_plan.group and meal_plan.collaborators.filter(id=request.user.id).exists()
        is_group_admin = False
        if meal_plan.group:
            member = GroupMember.objects.filter(group=meal_plan.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True

        if not (is_owner or is_collaborator or is_group_admin):
            raise serializers.ValidationError({"detail": "Você não tem permissão para adicionar receitas a este plano."}, code='permission_denied')

        if MealPlanRecipe.objects.filter(
            meal_plan=meal_plan, recipe=recipe, day_of_week=day_of_week, meal_type=meal_type
        ).exists():
            raise serializers.ValidationError(
                "Esta receita já está agendada para este dia e tipo de refeição neste plano.",
                code='duplicate_meal_plan_recipe'
            )

        return data


from rest_framework import serializers
from django.db import transaction
from django.contrib.auth import get_user_model
import logging

from .models import MealPlan
# BasicUserSerializer, BasicGroupSerializer, MealPlanRecipeSerializer e
# CollaborativeOwnershipMixin devem estar disponíveis no mesmo módulo.

User = get_user_model()
logger = logging.getLogger(__name__)


class MealPlanSerializer(DynamicFieldsModelSerializer, CollaborativeOwnershipMixin):
    creator = BasicUserSerializer(read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])
    group_info = BasicGroupSerializer(source='group', read_only=True, fields=['id', 'name', 'photo_url', 'is_private', 'tipo_grupo'])
    recipes = MealPlanRecipeSerializer(many=True, read_only=True, source='recipes_in_plan')
    recipes_count = serializers.IntegerField(read_only=True)

    collaborators_ids = serializers.ListField(
        child=serializers.IntegerField(),
        write_only=True,
        required=False,
        allow_empty=True,
        help_text="Lista de IDs de usuários para adicionar como colaboradores (apenas para planos não-grupo e colaborativos)."
    )
    collaborators = BasicUserSerializer(many=True, read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])
    current_user_is_collaborator = serializers.SerializerMethodField()

    class Meta:   # <- ✅ agora está dentro da classe
        model = MealPlan
        fields = [
            'id', 'name', 'description', 'creator', 'created_at', 'updated_at',
            'group', 'group_info', 'is_collaborative',
            'recipes', 'recipes_count', 'collaborators_ids', 'collaborators',
            'current_user_is_collaborator'
        ]
        read_only_fields = [
            'creator', 'created_at', 'updated_at', 'recipes_count', 'group_info',
            'collaborators', 'current_user_is_collaborator'
        ]
        extra_kwargs = {
            'name': {'min_length': 3, 'max_length': 255, 'trim_whitespace': True},
            'description': {'allow_blank': True, 'required': False, 'trim_whitespace': True},
            'group': {'required': False, 'allow_null': True, 'write_only': True},
            'is_collaborative': {'required': False},
        }


    def get_current_user_is_collaborator(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False

        if obj.group:
            group_member_info = getattr(obj.group, 'current_user_group_member', [])
            return len(group_member_info) > 0

        prefetched_is_collaborator = getattr(obj, 'current_user_is_collaborator', [])
        if prefetched_is_collaborator:
            return len(prefetched_is_collaborator) > 0
        return False

    def validate(self, data):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            raise serializers.ValidationError(
                {"detail": "Autenticação necessária para criar/editar plano de refeição."},
                code='not_authenticated'
            )

        # mover collaborators_ids p/ campo interno
        collab_ids = (self.initial_data.get('collaborators_ids')
                      if isinstance(self.initial_data, dict) else None)
        if collab_ids is not None:
            if not isinstance(collab_ids, (list, tuple)):
                raise serializers.ValidationError({"collaborators_ids": "Deve ser uma lista de IDs inteiros."})
            data['_collaborators_ids_to_process'] = list(collab_ids)

        # injeta creator numa cópia apenas para checagem quando não houver group
        data_for_check = dict(data)
        if not data_for_check.get('group'):
            data_for_check['creator'] = request.user

        # valida regras de ownership/colaboração usando a cópia
        self._validate_collaborative_ownership(data_for_check, request.user, self.instance, 'Plano de Refeição')
        return data

    @transaction.atomic
    def create(self, validated_data):
        request = self.context.get('request')
        collaborators_ids = validated_data.pop('_collaborators_ids_to_process', [])

        # se não houver group, define o creator = usuário atual; senão, mantém exclusivo com group
        if not validated_data.get('group'):
            validated_data['creator'] = request.user
        else:
            validated_data['creator'] = None

        meal_plan = MealPlan.objects.create(**validated_data)

        if meal_plan.is_collaborative and meal_plan.group is None:
            if meal_plan.creator:
                meal_plan.collaborators.add(meal_plan.creator)
            for member_id in collaborators_ids:
                try:
                    member_user = User.objects.get(id=member_id)
                    if not meal_plan.creator or member_user.id != meal_plan.creator.id:
                        meal_plan.collaborators.add(member_user)
                except User.DoesNotExist:
                    logger.warning(f"Colaborador {member_id} não encontrado (plano {meal_plan.id}).")

        logger.info(f"Plano de Refeição '{meal_plan.name}' criado.")
        return meal_plan

    @transaction.atomic
    def update(self, instance, validated_data):
        validated_data.pop('creator', None)
        validated_data.pop('group', None)

        collaborators_ids = validated_data.pop('_collaborators_ids_to_process', None)

        if collaborators_ids is not None:
            if instance.is_collaborative and instance.group is None:
                current_collaborators_to_set = set()
                if instance.creator:
                    current_collaborators_to_set.add(instance.creator.id)

                request_user = self.context['request'].user
                if request_user.is_authenticated and instance.collaborators.filter(id=request_user.id).exists():
                    current_collaborators_to_set.add(request_user.id)

                for member_id in collaborators_ids:
                    current_collaborators_to_set.add(member_id)

                instance.collaborators.set(list(current_collaborators_to_set))
            elif collaborators_ids:
                raise serializers.ValidationError({
                    "collaborators_ids": "Não é possível adicionar colaboradores diretos a um plano de refeição não colaborativo ou associado a grupo."
                })

        for attr, value in validated_data.items():
            setattr(instance, attr, value)

        instance.save()
        logger.info(f"Plano de Refeição '{instance.name}' atualizado.")
        return instance




# =============================================================================
# NOVOS MODELOS: Listas de Compras
# =============================================================================

class ShoppingListItemSerializer(DynamicFieldsModelSerializer):
    class Meta:
        model = ShoppingListItem
        fields = ['id', 'shopping_list', 'item_name', 'quantity', 'unit', 'is_checked']
        read_only_fields = ['shopping_list']
        extra_kwargs = {
            'item_name': {'min_length': 1, 'max_length': 255, 'trim_whitespace': True},
            'quantity': {'min_value': 0, 'required': False, 'allow_null': True},
            'unit': {'allow_blank': True, 'required': False, 'trim_whitespace': True},
            'is_checked': {'required': False}
        }

    def validate(self, data):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            raise serializers.ValidationError({"detail": "Autenticação necessária para gerenciar itens da lista de compras."}, code='not_authenticated')

        shopping_list = data.get('shopping_list')
        if not shopping_list and self.instance:
            shopping_list = self.instance.shopping_list

        if not shopping_list:
            raise serializers.ValidationError({"shopping_list": "A lista de compras é obrigatória."}, code='missing_shopping_list')

        is_owner = shopping_list.creator == request.user
        is_collaborator = shopping_list.is_collaborative and not shopping_list.group and shopping_list.collaborators.filter(id=request.user.id).exists()
        is_group_admin = False
        if shopping_list.group:
            member = GroupMember.objects.filter(group=shopping_list.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                is_group_admin = True

        if not (is_owner or is_collaborator or is_group_admin):
            raise serializers.ValidationError({"detail": "Você não tem permissão para gerenciar itens nesta lista de compras."}, code='permission_denied')
        
        return data


# saborconecta_project//receitas/serializers.py

# ... (código anterior) ...

class ShoppingListSerializer(DynamicFieldsModelSerializer, CollaborativeOwnershipMixin):
    creator = BasicUserSerializer(read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])
    group_info = BasicGroupSerializer(source='group', read_only=True, fields=['id', 'name', 'photo_url', 'is_private', 'tipo_grupo'])
    items = ShoppingListItemSerializer(many=True, read_only=True, source='items_in_list')
    items_count = serializers.IntegerField(read_only=True)
    
    collaborators_ids = serializers.ListField(
        child=serializers.IntegerField(),
        write_only=True,
        required=False,
        allow_empty=True,
        help_text="Lista de IDs de usuários para adicionar como colaboradores (apenas para listas não-grupo e colaborativas)."
    )
    # CORREÇÃO: Removido o argumento 'source' redundante.
    collaborators = BasicUserSerializer(many=True, read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])
    current_user_is_collaborator = serializers.SerializerMethodField()
    meal_plan_info = BasicMealPlanSerializer(source='from_meal_plan', read_only=True)

    class Meta:
        model = ShoppingList
        fields = [
            'id', 'name', 'description', 'creator', 'created_at', 'updated_at',
            'group', 'group_info', 'is_collaborative', 'from_meal_plan', 'meal_plan_info',
            'items', 'items_count', 'collaborators_ids', 'collaborators',
            'current_user_is_collaborator'
        ]
        read_only_fields = ['creator', 'created_at', 'updated_at', 'items_count', 'group_info', 'meal_plan_info', 'collaborators', 'current_user_is_collaborator']
        extra_kwargs = {
            'name': {'min_length': 3, 'max_length': 255, 'trim_whitespace': True},
            'description': {'allow_blank': True, 'required': False, 'trim_whitespace': True},
            'group': {'required': False, 'allow_null': True, 'write_only': True},
            'is_collaborative': {'required': False},
            'from_meal_plan': {'required': False, 'allow_null': True, 'write_only': True}
        }


    class Meta:
        model = ShoppingList
        fields = [
            'id', 'name', 'description', 'creator', 'created_at', 'updated_at',
            'group', 'group_info', 'is_collaborative', 'from_meal_plan', 'meal_plan_info',
            'items', 'items_count', 'collaborators_ids', 'collaborators',
            'current_user_is_collaborator'
        ]
        read_only_fields = ['creator', 'created_at', 'updated_at', 'items_count', 'group_info', 'meal_plan_info', 'collaborators', 'current_user_is_collaborator']
        extra_kwargs = {
            'name': {'min_length': 3, 'max_length': 255, 'trim_whitespace': True},
            'description': {'allow_blank': True, 'required': False, 'trim_whitespace': True},
            'group': {'required': False, 'allow_null': True, 'write_only': True},
            'is_collaborative': {'required': False},
            'from_meal_plan': {'required': False, 'allow_null': True, 'write_only': True}
        }

    def get_current_user_is_collaborator(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False
        
        if obj.group:
            group_member_info = getattr(obj.group, 'current_user_group_member', [])
            return len(group_member_info) > 0
        
        prefetched_is_collaborator = getattr(obj, 'current_user_is_collaborator', [])
        if prefetched_is_collaborator:
            return len(prefetched_is_collaborator) > 0
        return False

    def validate(self, data):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            raise serializers.ValidationError({"detail": "Autenticação necessária para criar/editar lista de compras."}, code='not_authenticated')

        data = self._validate_collaborative_ownership(data, request.user, self.instance, 'Lista de Compras')
        
        is_creating = self.instance is None
        if not is_creating and 'from_meal_plan' in data:
            if data['from_meal_plan'] != self.instance.from_meal_plan:
                 raise serializers.ValidationError({"from_meal_plan": "A associação a um plano de refeição não pode ser alterada após a criação da lista."}, code='meal_plan_association_immutable')

        return data

    @transaction.atomic
    def create(self, validated_data):
        collaborators_ids = validated_data.pop('_collaborators_ids_to_process', [])
        creator_instance = validated_data.get('creator')

        shopping_list = ShoppingList.objects.create(**validated_data)

        if shopping_list.is_collaborative and shopping_list.group is None:
            if creator_instance:
                shopping_list.collaborators.add(creator_instance)
            for member_id in collaborators_ids:
                try:
                    member_user = User.objects.get(id=member_id)
                    if member_user != creator_instance:
                        shopping_list.collaborators.add(member_user)
                except User.DoesNotExist:
                    logger.warning(f"ShoppingListSerializer: Colaborador com ID {member_id} não encontrado para adicionar à lista {shopping_list.name}.")

        logger.info(f"Lista de Compras '{shopping_list.name}' criada por {shopping_list.creator.username if shopping_list.creator else 'N/A'}.")
        return shopping_list

    @transaction.atomic
    def update(self, instance, validated_data):
        validated_data.pop('creator', None)
        validated_data.pop('group', None)
        validated_data.pop('from_meal_plan', None)
        
        collaborators_ids = validated_data.pop('_collaborators_ids_to_process', None)

        if collaborators_ids is not None:
            if instance.is_collaborative and instance.group is None:
                current_collaborators_to_set = set()
                if instance.creator:
                    current_collaborators_to_set.add(instance.creator.id)
                
                request_user = self.context['request'].user
                if request_user.is_authenticated and instance.collaborators.filter(id=request_user.id).exists():
                    current_collaborators_to_set.add(request_user.id)

                for member_id in collaborators_ids:
                    current_collaborators_to_set.add(member_id)
                
                instance.collaborators.set(list(current_collaborators_to_set))
            elif collaborators_ids:
                raise serializers.ValidationError({"collaborators_ids": "Não é possível adicionar colaboradores diretos a uma lista de compras não colaborativa ou associada a grupo."})

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
  
        instance.save()
        logger.info(f"Lista de Compras '{instance.name}' atualizada.")
        return instance
# NOVO MODELO: RecipeInteraction
class RecipeInteractionSerializer(DynamicFieldsModelSerializer):
    user = BasicUserSerializer(read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])
    recipe_info = ReceitaSerializer(source='recipe', read_only=True, fields=['id', 'titulo', 'image_url', 'video_url', 'autor', 'grupo_info', 'adoros_count', 'comentarios_count'])

    class Meta:
        model = RecipeInteraction
        fields = ['id', 'user', 'recipe', 'recipe_info', 'interaction_type', 'timestamp', 'value']
        read_only_fields = ['user', 'timestamp', 'recipe_info']
        extra_kwargs = {
            'interaction_type': {'required': True, 'trim_whitespace': True},
            'value': {'required': False, 'allow_null': True}
        }

    def validate(self, data):
        request_user = self.context.get('request').user
        recipe = data.get('recipe')
        interaction_type = data.get('interaction_type')

        if not request_user.is_authenticated:
            raise serializers.ValidationError({"detail": "Autenticação necessária para registrar interações."}, code='not_authenticated')

        if not recipe or not interaction_type:
            raise serializers.ValidationError({"detail": "Receita e tipo de interação são obrigatórios."}, code='missing_fields')
        
        if interaction_type == 'RATED':
            value = data.get('value')
            if value is None or not (1 <= value <= 5):
                raise serializers.ValidationError({"value": "Para 'RATED', o valor deve ser um número inteiro entre 1 e 5."}, code='invalid_rating_value')
        else:
            data['value'] = None
        
        if interaction_type in ['VIEW', 'COOKED', 'SAVED_TO_PLAN', 'ADDED_TO_PANTRY', 'SEARCH_IMPRESSION', 'CLICKED_SEARCH']:
            if RecipeInteraction.objects.filter(
                user=request_user,
                recipe=recipe,
                interaction_type=interaction_type,
                timestamp__gte=timezone.now() - timezone.timedelta(seconds=30)
            ).exists():
                raise serializers.ValidationError({"detail": f"Interação de '{interaction_type}' já registrada recentemente para esta receita. Tente novamente mais tarde."}, code='duplicate_recent_interaction')

        return data

class PantryItemSerializer(DynamicFieldsModelSerializer):
    user = BasicUserSerializer(read_only=True, fields=['id', 'username', 'nome_completo', 'avatar_url'])

    class Meta:
        model = PantryItem
        fields = ['id', 'user', 'name', 'quantity', 'unit', 'expiration_date', 'is_perishable', 'added_at', 'updated_at']
        read_only_fields = ['user', 'added_at', 'updated_at']
        extra_kwargs = {
            'name': {'min_length': 1, 'max_length': 255, 'trim_whitespace': True},
            'quantity': {'min_value': 0, 'required': False, 'allow_null': True},
            'unit': {'allow_blank': True, 'required': False, 'trim_whitespace': True},
            'expiration_date': {'required': False, 'allow_null': True},
            'is_perishable': {'required': False},
        }

    def validate(self, data):
        request_user = self.context.get('request').user
        is_creating = self.instance is None

        if not request_user.is_authenticated:
            raise serializers.ValidationError({"detail": "Autenticação necessária para gerenciar itens da despensa."}, code='not_authenticated')

        name = data.get('name', getattr(self.instance, 'name', '')).strip()
        if not name:
            raise serializers.ValidationError({"name": "O nome do ingrediente é obrigatório."}, code='missing_name')

        if is_creating:
            if PantryItem.objects.filter(user=request_user, name__iexact=name).exists():
                raise serializers.ValidationError({"name": "Você já tem este ingrediente na sua despensa."}, code='duplicate_pantry_item')
        else:
            if PantryItem.objects.filter(user=request_user, name__iexact=name).exclude(id=self.instance.id).exists():
                raise serializers.ValidationError({"name": "Você já tem outro ingrediente com este nome na sua despensa."}, code='duplicate_pantry_item')

        expiration_date = data.get('expiration_date', getattr(self.instance, 'expiration_date', None))
        if expiration_date and expiration_date < timezone.now().date():
            logger.warning(f"PantryItemSerializer: Item '{name}' do usuário {request_user.username} (ID: {self.instance.pk if self.instance else 'novo'}) está com data de validade no passado: {expiration_date}.")

        return data


# =============================================================================
# NOVOS SERIALIZERS (Adicionados no final do ficheiro para evitar erros de ordem)
# =============================================================================

class BadgeSerializer(serializers.ModelSerializer, MediaURLMixin):
    icon_url = serializers.SerializerMethodField()
    
    class Meta:
        model = Badge
        fields = ['id', 'name', 'description', 'icon', 'icon_url', 'is_active']
        read_only_fields = ['icon_url']
        extra_kwargs = {
            'icon': {'write_only': True, 'required': False}
        }
    
    def get_icon_url(self, obj):
        return self._get_media_url(obj.icon)

class UserBadgeSerializer(serializers.ModelSerializer):
    badge = BadgeSerializer(read_only=True)
    
    class Meta:
        model = UserBadge
        fields = ['id', 'badge', 'earned_at']
        read_only_fields = ['badge', 'earned_at']

class FidelityProgramSerializer(serializers.ModelSerializer):
    class Meta:
        model = FidelityProgram
        fields = ['id', 'vendor', 'title', 'description', 'points_per_aoa', 'is_active']
        read_only_fields = ['vendor']

class UserFidelityPointsSerializer(serializers.ModelSerializer):
    vendor_info = BasicVendorSerializer(source='vendor', read_only=True)
    
    class Meta:
        model = UserFidelityPoints
        fields = ['id', 'user', 'vendor', 'vendor_info', 'points']
        read_only_fields = ['user', 'vendor_info']
        extra_kwargs = {
            'vendor': {'write_only': True}
        }

class CheckInSerializer(serializers.ModelSerializer):
    establishment_info = BasicEstabelecimentoSerializer(source='establishment', read_only=True)
    
    class Meta:
        model = CheckIn
        fields = ['id', 'user', 'establishment', 'establishment_info', 'location', 'created_at']
        read_only_fields = ['user', 'establishment_info', 'location', 'created_at']
        extra_kwargs = {
            'establishment': {'write_only': True}
        }

class WalletSerializer(serializers.ModelSerializer):
    user = BasicUserSerializer(read_only=True)
    balance = serializers.SerializerMethodField()
    pending = serializers.SerializerMethodField()

    class Meta:
        model = Wallet
        fields = ['user', 'balance', 'pending', 'currency', 'updated_at']

    def get_balance(self, obj):
        return obj.balance_cents / 100

    def get_pending(self, obj):
        return obj.pending_cents / 100

class TransactionSerializer(serializers.ModelSerializer):
    amount = serializers.SerializerMethodField()

    class Meta:
        model = Transaction
        fields = ['id', 'amount', 'transaction_type', 'status', 'description', 'created_at']

    def get_amount(self, obj):
        return obj.amount_cents / 100