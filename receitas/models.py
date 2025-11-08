# saborconecta_project/saborconecta_backend/receitas/models.py

from django.db import models
from django.contrib.auth import get_user_model
from django.contrib.auth.models import AbstractUser, UserManager
from django.dispatch import receiver
from django.contrib.contenttypes.fields import GenericForeignKey, GenericRelation
from django.contrib.contenttypes.models import ContentType
from django.core.exceptions import ValidationError
from django.db.models import UniqueConstraint, Q, Prefetch, Avg, Count, F, Exists, OuterRef
from django.utils import timezone
from django.core.validators import MinValueValidator, MaxValueValidator
from django.conf import settings
from django.contrib.gis.db import models as gis_models
from django.contrib.auth.models import AnonymousUser
from django.contrib.gis.geos import GEOSGeometry
from django.contrib.gis.measure import D
import logging
import uuid
import json
from django.db.models.signals import post_save
from django.dispatch import receiver
logger = logging.getLogger(__name__)
# --- Helpers e imports necessários (ADICIONAR NO TOPO DE models.py) ---
import os
import uuid
from django.core.exceptions import ValidationError
from django.core.validators import FileExtensionValidator
from django.db.models import Q, CheckConstraint, UniqueConstraint, Index
from django.db.models.functions import Lower

def _ext(filename: str) -> str:
    return os.path.splitext(filename)[1].lower()

def group_photo_upload(instance, filename: str) -> str:
    # Nome de ficheiro único para foto do grupo
    return f"grupos_fotos/{uuid.uuid4().hex}{_ext(filename)}"

def group_cover_upload(instance, filename: str) -> str:
    # Nome de ficheiro único para capa do grupo
    return f"grupos_capas/{uuid.uuid4().hex}{_ext(filename)}"

def validate_image_size(f, max_mb: int = 5):
    # Valida tamanho de imagem (ex.: 5 MB)
    try:
        size = f.size
    except Exception:
        size = None
    if size and size > max_mb * 1024 * 1024:
        raise ValidationError(f"A imagem não pode exceder {max_mb} MB.")
# --- FIM dos helpers ---

# =============================================================================
# Definições de escolhas comuns (centralizadas)
# =============================================================================
REACTION_TYPES_CHOICES = [
    ('FIZ', 'Fiz e Adorei!'),
    ('QUERO', 'Quero Fazer!'),
    ('ADAPTEI', 'Adaptei!'),
    ('DELICIOSO', 'Parece Delicioso!'),
]

DIFICULDADE_CHOICES = [
    ('F', 'Fácil'), ('M', 'Médio'), ('D', 'Difícil'),
]

VIDEO_TYPE_CHOICES = [
    ('POST', 'Vídeo de Publicação Normal'), ('REEL', 'Reel'),
]

SEXO_CHOICES = [
    ('M', 'Masculino'), ('F', 'Feminino'), ('O', 'Outro'),
]

NIVEL_COZINHA_CHOICES = [
    ('A', 'Amador'), ('I', 'Intermediário'), ('C', 'Chefe'),
]

HABILIDADES_CHOICES = [
    ('D', 'Doces'), ('S', 'Salgados'),
]

GROUP_ROLE_CHOICES = [
    ('member', 'Membro'), ('admin', 'Administrador'), ('creator', 'Criador'),
]

TIPO_GRUPO_CHOICES = [
    ('chat', 'Grupo de Chat (apenas mensagens)'),
    ('comunidade', 'Comunidade (com posts, chat, etc.)'),
]

MEAL_PLAN_DAY_CHOICES = [
    ('Segunda-feira', 'Segunda-feira'), ('Terça-feira', 'Terça-feira'), ('Quarta-feira', 'Quarta-feira'),
    ('Quinta-feira', 'Quinta-feira'), ('Sexta-feira', 'Sexta-feira'), ('Sábado', 'Sábado'), ('Domingo', 'Domingo'),
]
MEAL_PLAN_MEAL_TYPE_CHOICES = [
    ('BREAKFAST', 'Pequeno-almoço'), ('LUNCH', 'Almoço'), ('DINNER', 'Jantar'), ('SNACK', 'Lanche'),
]

CONTEST_STATUS_CHOICES = [
    ('upcoming', 'Em Breve'), ('active', 'Ativo'), ('finished', 'Finalizado'),
]
# =============================================================================
# Mixins for Models
# =============================================================================

class OwnableMixin(models.Model):
    owner_field_name = None

    class Meta:
        abstract = True

    @property
    def owner(self):
        owner_candidate = getattr(self, self.owner_field_name, None)
        if isinstance(owner_candidate, settings.AUTH_USER_MODEL):
            return owner_candidate
        if hasattr(owner_candidate, 'user'):
            return owner_candidate.user
        if hasattr(owner_candidate, 'creator'):
            return owner_candidate.creator
        return None


class AuditableContentMixin(models.Model):
    is_hidden_by_moderator = models.BooleanField(default=False, verbose_name="Oculto por Moderador", help_text="Indica se o conteúdo foi ocultado por um moderador.")
    moderated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='%(app_label)s_%(class)s_moderadas',
        verbose_name="Moderado Por",
        help_text="O moderador que ocultou ou restaurou este conteúdo."
    )
    moderation_reason = models.TextField(blank=True, default='', verbose_name="Razão da Moderação", help_text="Motivo pelo qual o conteúdo foi ocultado.")
    moderated_at = models.DateTimeField(null=True, blank=True, verbose_name="Data da Moderação", help_text="Data e hora em que o conteúdo foi moderado.")

    class Meta:
        abstract = True


class CollaborativeOwnershipMixin(models.Model):
    class Meta:
        abstract = True

    def clean(self):
        super().clean()
        if getattr(self, 'creator', None) and getattr(self, 'group', None):
            raise ValidationError({'creator': "Uma entidade colaborativa não pode ter um criador e um grupo associado simultaneamente."}, code='exclusive_owner_source')
        if not getattr(self, 'creator', None) and not getattr(self, 'group', None):
            raise ValidationError({'detail': "Uma entidade colaborativa deve ser associada a um criador ou a um grupo."}, code='missing_owner_source')

# =============================================================================
# Custom QuerySet and Manager - Otimizados com mais pré-buscas e clareza
# =============================================================================
# ============================
# QuerySet/Manager unificados
# ============================

class CustomContentQuerySet(models.QuerySet):
    """QuerySet utilitário com helpers 'with_*_details' seguros/encadeáveis."""
    followers = GenericRelation('Seguir', content_type_field='followed_content_type', object_id_field='followed_object_id')
    following = GenericRelation('Seguir', content_type_field='follower_content_type', object_id_field='follower_object_id')
    
    # ---- helpers internos ----
    def _has_field(self, name: str) -> bool:
        for f in self.model._meta.get_fields():
            # f.name cobre relacionais; para FKs também há f.attname (<field>_id)
            if getattr(f, "name", None) == name or getattr(f, "attname", None) == name:
                return True
        return False

    def _select_if(self, *names):
        qs = self
        to_select = [n for n in names if self._has_field(n)]
        if to_select:
            qs = qs.select_related(*to_select)
        return qs

    def _prefetch_if(self, *names):
        qs = self
        to_prefetch = [n for n in names if self._has_field(n)]
        if to_prefetch:
            qs = qs.prefetch_related(*to_prefetch)
        return qs

    # ---- detalhes comuns/gerais ----
    def with_common_interactions(self, user_instance=None):
        """
        Prefetch básico de relações comuns. É seguro (só prefetch se existir).
        """
        qs = self
        qs = qs._prefetch_if("likes", "favorites", "reactions")  # nomes possíveis
        return qs

    def with_user_details(self, user_instance=None):
        """
        Enriquecimento básico de objetos 'user-like' (criador/dono/perfil).
        """
        qs = self
        qs = qs._select_if("user", "owner", "creator", "created_by", "perfilusuario", "profile")
        qs = qs._prefetch_if("groups", "followers", "following")
        return qs

    def with_publicacao_details(self, user_instance=None):
        qs = self
        qs = qs._select_if("autor", "author")
        qs = qs._prefetch_if("comentarios", "comments", "tags", "attachments")
        return qs

    def with_recipe_details(self, user_instance=None):
        qs = self
        qs = qs._select_if("autor", "author", "estabelecimento", "establishment")
        qs = qs._prefetch_if("ingredientes", "ingredients", "steps", "comentarios", "comments", "tags")
        return qs

    def with_establishment_details(self, user_instance=None):
        qs = self
               # CORREÇÃO: Apenas campos relacionais ('user' é o campo real, 'owner' é o alias) são usados.
        qs = qs._select_if("user", "owner")
        qs = qs._prefetch_if("reviews", "photos", "categories")
        return qs

    def with_group_details(self, user_instance=None):
        qs = self
        qs = qs._select_if("owner", "creator")
        qs = qs._prefetch_if("members", "admins", "requests", "events")
        return qs

    def with_group_event_details(self, user_instance=None):
        """
        🔧 FALTAVA: detalhes de GroupEvent. Seguro quanto aos campos.
        """
        qs = self
        # FKs usuais
        qs = qs._select_if("group", "creator", "created_by", "location", "establishment", "address")
        # M2M usuais
        qs = qs._prefetch_if("participants", "attendees", "members", "images", "comments", "tags")
        return qs

    def with_contest_details(self, user_instance=None):
        qs = self
        qs = qs._select_if("owner", "creator")
        qs = qs._prefetch_if("submissions", "participants")
        return qs

    def with_meal_plan_details(self, user_instance=None):
        qs = self
        qs = qs._select_if("owner", "creator", "group")
        qs = qs._prefetch_if("items", "recipes", "participants")
        return qs

    def with_shopping_list_details(self, user_instance=None):
        qs = self
        qs = qs._select_if("owner", "creator", "group")
        qs = qs._prefetch_if("items", "participants")
        return qs

    # ---- roteador principal ----
    def with_full_details(self, user_instance=None, model_name: str | None = None):
        """
        Roteia para o 'with_*_details' correto com base no nome do modelo,
        aceitando 'user_instance' opcional. Seguro quando chamado sem args
        (ex.: .filter(...).with_full_details()).
        """
        name = (model_name or self.model._meta.model_name or "").lower()

        # normalizações simples
        aliases = {
            "publicacao": "publicacao",
            "publication": "publicacao",
            "post": "publicacao",
            "receita": "receita",
            "recipe": "receita",
            "establishment": "establishment",
            "estabelecimento": "establishment",
            "group": "group",
            "grupo": "group",
            "groupevent": "group_event",
            "group_event": "group_event",
            "evento": "group_event",
            "contest": "contest",
            "concurso": "contest",
            "mealplan": "meal_plan",
            "meal_plan": "meal_plan",
            "shoppinglist": "shopping_list",
            "shopping_list": "shopping_list",
            "user": "user",
            "account": "user",
        }
        norm = aliases.get(name, name)

        if norm == "publicacao":
            qs = self.with_publicacao_details(user_instance)
        elif norm == "receita":
            qs = self.with_recipe_details(user_instance)
        elif norm == "establishment":
            qs = self.with_establishment_details(user_instance)
        elif norm == "group":
            qs = self.with_group_details(user_instance)
        elif norm == "group_event":
            qs = self.with_group_event_details(user_instance)
        elif norm == "contest":
            qs = self.with_contest_details(user_instance)
        elif norm == "meal_plan":
            qs = self.with_meal_plan_details(user_instance)
        elif norm == "shopping_list":
            qs = self.with_shopping_list_details(user_instance)
        elif norm == "user":
            qs = self.with_user_details(user_instance)
        else:
            # fallback: algo genérico e barato
            qs = self

        # anexa interações comuns se fizer sentido
        qs = qs.with_common_interactions(user_instance)
        return qs


class Wallet(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='wallet',
        verbose_name="Usuário"
    )
    balance_cents = models.BigIntegerField(default=0, verbose_name="Saldo em Centavos")
    pending_cents = models.BigIntegerField(default=0, verbose_name="Saldo Pendente em Centavos")
    currency = models.CharField(max_length=3, default='AOA', verbose_name="Moeda") # Kwanza como padrão
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Carteira de {self.user.username} - Saldo: {self.balance_cents / 100} {self.currency}"

class Transaction(models.Model):
    TRANSACTION_TYPES = [
        ('DEPOSIT', 'Depósito'),
        ('WITHDRAWAL', 'Saque'),
        ('PURCHASE', 'Compra'),
        ('SALE', 'Venda'),
        ('TRANSFER', 'Transferência'),
        ('CASHBACK', 'Cashback'),
    ]
    STATUS_CHOICES = [
        ('PENDING', 'Pendente'),
        ('COMPLETED', 'Concluído'),
        ('FAILED', 'Falhou'),
        ('CANCELLED', 'Cancelado'),
    ]
    wallet = models.ForeignKey(Wallet, on_delete=models.CASCADE, related_name='transactions', verbose_name="Carteira")
    amount_cents = models.BigIntegerField(verbose_name="Valor em Centavos")
    transaction_type = models.CharField(max_length=20, choices=TRANSACTION_TYPES, verbose_name="Tipo")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING', verbose_name="Status")
    description = models.CharField(max_length=255, verbose_name="Descrição")
    created_at = models.DateTimeField(auto_now_add=True)

    # Para rastrear a origem da transação (ex: uma Ordem de Compra)
    content_type = models.ForeignKey(ContentType, on_delete=models.SET_NULL, null=True, blank=True)
    object_id = models.PositiveIntegerField(null=True, blank=True)
    related_object = GenericForeignKey('content_type', 'object_id')

    def __str__(self):
        return f"{self.transaction_type} de {self.amount_cents / 100} para {self.wallet.user.username}"

# Sinal para criar a carteira para cada novo usuário
@receiver(post_save, sender=settings.AUTH_USER_MODEL)
def create_user_wallet(sender, instance, created, **kwargs):
    if created:
        Wallet.objects.create(user=instance)

class GeneralContentManager(models.Manager):
    """
    Manager que expõe os mesmos helpers do QuerySet e mantém a API 100% encadeável.
    """

    def get_queryset(self):
        # sempre retorne o nosso QuerySet custom
        return CustomContentQuerySet(self.model, using=self._db)

    # pass-throughs com assinaturas alinhadas
    def with_full_details(self, user_instance=None, model_name: str | None = None):
        return self.get_queryset().with_full_details(user_instance=user_instance, model_name=model_name)

    def with_publicacao_details(self, user_instance=None):
        return self.get_queryset().with_publicacao_details(user_instance)

    def with_recipe_details(self, user_instance=None):
        return self.get_queryset().with_recipe_details(user_instance)

    def with_establishment_details(self, user_instance=None):
        return self.get_queryset().with_establishment_details(user_instance)

    def with_group_details(self, user_instance=None):
        return self.get_queryset().with_group_details(user_instance)

    def with_group_event_details(self, user_instance=None):
        return self.get_queryset().with_group_event_details(user_instance)

    def with_contest_details(self, user_instance=None):
        return self.get_queryset().with_contest_details(user_instance)

    def with_meal_plan_details(self, user_instance=None):
        return self.get_queryset().with_meal_plan_details(user_instance)

    def with_shopping_list_details(self, user_instance=None):
        return self.get_queryset().with_shopping_list_details(user_instance)

    def with_user_details(self, user_instance=None):
        return self.get_queryset().with_user_details(user_instance)

    def with_common_interactions(self, user_instance=None):
        return self.get_queryset().with_common_interactions(user_instance)

class FavoriteManager(GeneralContentManager):
    def with_full_details(self, user_instance=None):
        return self.get_queryset().with_favorite_details(user_instance)

class EstablishmentManager(gis_models.Manager):
    followers = GenericRelation('Seguir', content_type_field='followed_content_type', object_id_field='followed_object_id')
    following = GenericRelation('Seguir', content_type_field='follower_content_type', object_id_field='follower_object_id')
  
    
    def get_queryset(self):
        return CustomContentQuerySet(self.model, using=self._db)

    def with_full_details(self, user_instance=None):
        return self.get_queryset().with_establishment_details(user_instance)

class CustomUserManager(UserManager):
    def get_queryset(self):
        return CustomContentQuerySet(self.model, using=self._db)



    def with_full_details(self, user_instance=None):
        qs = self.get_queryset().select_related('perfilusuario', 'estabelecimento_perfil')
        
        # --- INÍCIO DA CORREÇÃO (PARTE 2) ---
        # Anotações de contagem usando os nomes de GenericRelation definidos em CustomUser
        qs = qs.annotate(
            followers_count=Count('followers', distinct=True),
            following_count=Count('following', distinct=True),
            receitas_count=Count('receitas_criadas', distinct=True),
            publicacoes_count=Count('publicacoes_criadas', distinct=True),
            collections_count=Count('collections_created', distinct=True),
            meal_plans_count=Count('meal_plans_created', distinct=True),
            shopping_lists_count=Count('shopping_lists_created', distinct=True),
            contests_created_count=Count('contests_created', distinct=True),
            contest_submissions_count=Count('contest_submissions_made', distinct=True)
        )

        # Anotação contextual 'is_following' mais robusta
        if user_instance and user_instance.is_authenticated:
            # Filtra explicitamente por content_type e object_id para ser mais seguro
            follower_content_type = ContentType.objects.get_for_model(user_instance)
            following_subquery = Seguir.objects.filter(
                follower_content_type=follower_content_type,
                follower_object_id=user_instance.pk,
                followed_content_type=ContentType.objects.get_for_model(self.model),
                followed_object_id=OuterRef('pk')
            )
            qs = qs.annotate(is_following=Exists(following_subquery))
        else:
            qs = qs.annotate(is_following=models.Value(False, output_field=models.BooleanField()))
            
        return qs
# =============================================================================
# Core Models
# =============================================================================
class CustomUser(AbstractUser, OwnableMixin):
    owner_field_name = 'id'
    objects = CustomUserManager()
    class Meta(AbstractUser.Meta):
        swappable = 'AUTH_USER_MODEL'
    def __str__(self):
        return self.username
    followers = GenericRelation('Seguir', content_type_field='followed_content_type', object_id_field='followed_object_id', related_query_name='user_follower')
    following = GenericRelation('Seguir', content_type_field='follower_content_type', object_id_field='follower_object_id', related_query_name='user_following')
   
VIDEO_TYPE_CHOICES = (
    ('file', 'Arquivo'),
)

class Receita(AuditableContentMixin, OwnableMixin, models.Model):
    owner_field_name = 'autor'

    autor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='receitas_criadas',
        verbose_name="Autor",
        null=True, blank=True
    )

    titulo = models.CharField(max_length=200, verbose_name="Título")
    descricao = models.TextField(blank=True, default='', verbose_name="Descrição")

    ingredientes = models.TextField(verbose_name="Ingredientes", help_text="Liste os ingredientes necessários.")
    ingredientes_structured = models.JSONField(
        default=list, blank=True, verbose_name="Ingredientes Estruturados",
        help_text="Lista de ingredientes em formato JSON. Ex: [{'nome': 'Farinha', 'quantidade': 2, 'unidade': 'xícaras'}]"
    )

    tempo_preparo_min = models.IntegerField(blank=True, null=True, validators=[MinValueValidator(0)], verbose_name="Tempo de Preparo (min)")
    tempo_cozimento_min = models.IntegerField(blank=True, null=True, validators=[MinValueValidator(0)], verbose_name="Tempo de Cozimento (min)")

    rendimento = models.CharField(max_length=100, blank=True, default='', verbose_name="Rendimento")
    rendimento_pessoas = models.PositiveIntegerField(default=2, verbose_name="Rendimento (nº de pessoas)", help_text="Para quantas pessoas esta receita serve.")
    dificuldade = models.CharField(max_length=1, choices=DIFICULDADE_CHOICES, default='F', verbose_name="Dificuldade")
    categoria = models.CharField(max_length=100, blank=True, default='', verbose_name="Categoria", help_text="Ex: 'Sobremesa', 'Prato Principal', 'Vegano'")

    data_criacao = models.DateTimeField(auto_now_add=True, verbose_name="Data de Criação")
    data_atualizacao = models.DateTimeField(auto_now=True, verbose_name="Última Atualização")

    imagem = models.ImageField(upload_to='receitas_imagens/', blank=True, null=True, verbose_name="Imagem", help_text="Imagem principal da receita.")
    video = models.FileField(upload_to='receitas_videos/', blank=True, null=True, verbose_name="Vídeo", help_text="Vídeo principal da receita (curto).")

    # ⬇️ Agora só aceitamos 'file' (quando houver arquivo) ou NULL (quando não houver vídeo)
    video_type = models.CharField(
        max_length=10, choices=VIDEO_TYPE_CHOICES, blank=True, null=True,
        verbose_name="Tipo de Vídeo",
        help_text="Tipo de vídeo (apenas 'file' quando um ficheiro for enviado)."
    )

    grupo = models.ForeignKey(
        'Grupo', on_delete=models.CASCADE, related_name='receitas_grupo',
        null=True, blank=True, verbose_name="Grupo",
        help_text="Grupo ao qual esta receita pertence (se houver)."
    )

    location_point = gis_models.PointField(srid=4326, null=True, blank=True, verbose_name="Localização da Receita", help_text="Ponto geográfico associado a esta receita (ex: cidade de origem).")

    adoros_genericos = GenericRelation('Adoro', related_query_name='receita_adorada')
    comentarios_genericos = GenericRelation('Comentario', related_query_name='receita_comentada')
    favoritos_genericos = GenericRelation('Favorito', related_query_name='receita_favoritada')
    reacoes_culinarias_set = GenericRelation('ReacaoCulinaria', related_query_name='receita_reagida')
    interactions_received = GenericRelation('RecipeInteraction', related_query_name='recipe_interacted_from_recipe')

    objects = GeneralContentManager()

    def clean(self):
        super().clean()

        # Exclusividade de dono: ou autor OU grupo (não ambos; não nenhum)
        if (self.autor and self.grupo) or (not self.autor and not self.grupo):
            raise ValidationError('Uma receita deve ter um autor OU um grupo associado, mas não ambos.', code='recipe_owner_exclusive')

        # Se não há arquivo de vídeo, video_type deve ser None
        if not self.video and self.video_type:
            self.video_type = None

        # Validação de ingredientes_structured
        try:
            if self.ingredientes_structured and not isinstance(self.ingredientes_structured, list):
                raise ValidationError({'ingredientes_structured': "Ingredientes estruturados devem ser uma lista."})
            if self.ingredientes_structured:
                for item in self.ingredientes_structured:
                    if not isinstance(item, dict) or not all(k in item for k in ['nome', 'quantidade', 'unidade']):
                        raise ValidationError({'ingredientes_structured': "Cada item deve ser um dicionário com 'nome', 'quantidade' e 'unidade'."})
        except (TypeError, ValueError, json.JSONDecodeError):
            raise ValidationError({'ingredientes_structured': "Formato JSON inválido."})

    class Meta:
        ordering = ['-data_criacao']
        constraints = [
            models.CheckConstraint(
                check=(
                    (Q(autor__isnull=False) & Q(grupo__isnull=True)) |
                    (Q(autor__isnull=True) & Q(grupo__isnull=False))
                ),
                name='receita_autor_or_grupo_owner'
            ),
            # ⬇️ Consistência de vídeo:
            # - Se há arquivo (video != NULL) então video_type = 'file'
            # - Se não há arquivo, video_type deve ser NULL
            models.CheckConstraint(
                check=(
                    (Q(video__isnull=False) & Q(video_type='file')) |
                    (Q(video__isnull=True) & Q(video_type__isnull=True))
                ),
                name='receita_video_type_consistency'
            ),
        ]

    def save(self, *args, **kwargs):
        """
        Garante coerência antes de salvar:
        - Com arquivo de vídeo -> video_type='file'
        - Sem arquivo de vídeo -> video_type=None
        (Não usamos 'video_url' neste modelo.)
        """
        if self.video:
            self.video_type = 'file'
        else:
            self.video_type = None

        super().save(*args, **kwargs)
        
        

class ReceitaStep(models.Model):
    receita = models.ForeignKey(Receita, on_delete=models.CASCADE, related_name='passos', verbose_name="Receita")
    order = models.PositiveIntegerField(verbose_name="Ordem do Passo")
    description = models.TextField(verbose_name="Descrição do Passo")
    image = models.ImageField(upload_to='receita_passos_imagens/', blank=True, null=True)
    video = models.FileField(upload_to='receita_passos_videos/', blank=True, null=True)
    class Meta:
        ordering = ['order']
        unique_together = ('receita', 'order')


class PerfilUsuario(OwnableMixin, models.Model):
    owner_field_name = 'user'
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='perfilusuario')
    numero_telefone = models.CharField(max_length=20, blank=True)
    pais = models.CharField(max_length=100, blank=True)
    cidade = models.CharField(max_length=100, blank=True)
 # ... outros campos
    bio = models.TextField(blank=True, default='', verbose_name="Biografia") # <-- ADICIONE ESTA LINHA
    avatar = models.ImageField(upload_to='avatars/', blank=True, null=True)
    # ... resto dos campos
    sexo = models.CharField(max_length=1, choices=SEXO_CHOICES, blank=True)
    data_aniversario = models.DateField(blank=True, null=True)
    avatar = models.ImageField(upload_to='avatars/', blank=True, null=True)
    prato_preferido = models.CharField(max_length=200, blank=True)
    nivel_cozinha = models.CharField(max_length=1, choices=NIVEL_COZINHA_CHOICES, blank=True)
    melhores_habilidades = models.CharField(max_length=1, choices=HABILIDADES_CHOICES, blank=True)
    is_verified_chef = models.BooleanField(default=False)
    is_vegan = models.BooleanField(default=False)
    preferred_cuisines = models.JSONField(default=list, blank=True)
    dietary_restrictions = models.JSONField(default=list, blank=True)
    current_location = gis_models.PointField(srid=4326, null=True, blank=True)
    last_location_update = models.DateTimeField(null=True, blank=True)
    def clean(self):
        super().clean()
        if self.current_location is not None and not isinstance(self.current_location, GEOSGeometry):
            raise ValidationError({'current_location': 'Localização deve ser um ponto GEOSGeometry válido.'})



class Seguir(models.Model): # Removido OwnableMixin
    
    follower_content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE, related_name='following_actions')
    follower_object_id = models.PositiveIntegerField()
    follower = GenericForeignKey('follower_content_type', 'follower_object_id')

    # A Entidade que está a ser seguida (Followed)
    followed_content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE, related_name='follower_actions')
    followed_object_id = models.PositiveIntegerField()
    followed = GenericForeignKey('followed_content_type', 'followed_object_id')
    
    data_criacao = models.DateTimeField(auto_now_add=True)
    
    objects = GeneralContentManager()

    class Meta:
        constraints = [
            UniqueConstraint(
                fields=['follower_content_type', 'follower_object_id', 'followed_content_type', 'followed_object_id'], 
                name='unique_follow_combination'
            )
        ]
        indexes = [
            models.Index(fields=["follower_content_type", "follower_object_id"]),
            models.Index(fields=["followed_content_type", "followed_object_id"]),
        ]
        
class Publicacao(AuditableContentMixin, OwnableMixin, models.Model):
    owner_field_name = 'autor'
    autor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='publicacoes_criadas', null=True, blank=True)
    estabelecimento = models.ForeignKey('Estabelecimento', on_delete=models.CASCADE, related_name='publicacoes_estabelecimento', null=True, blank=True)
    grupo = models.ForeignKey('Grupo', on_delete=models.CASCADE, related_name='publicacoes_grupo', null=True, blank=True)
    texto = models.TextField(blank=True, default='')
    data_publicacao = models.DateTimeField(auto_now_add=True)
    video = models.FileField(upload_to='publicacoes_videos/', blank=True, null=True)
    video_type = models.CharField(max_length=10, choices=VIDEO_TYPE_CHOICES, default='POST', blank=True, null=True)
    video_thumbnail = models.ImageField(upload_to='publicacoes_video_thumbnails/', blank=True, null=True)
    tagged_users = models.ManyToManyField(settings.AUTH_USER_MODEL, related_name='publicacoes_taggeadas', blank=True)
    adoros_genericos = GenericRelation('Adoro', related_query_name='publicacao_adorada')
    comentarios_genericos = GenericRelation('Comentario', related_query_name='publicacao_comentada')
    favoritos_genericos = GenericRelation('Favorito', related_query_name='publicacao_favoritada')
    reacoes_culinarias_set = GenericRelation('ReacaoCulinaria', related_query_name='publicacao_reagida')
    objects = GeneralContentManager()
    def clean(self):
        super().clean()
        owner_fields_present_count = sum(1 for x in [self.autor, self.estabelecimento, self.grupo] if x is not None)
        if owner_fields_present_count > 1:
            raise ValidationError("Apenas uma fonte de propriedade pode ser definida (autor, estabelecimento ou grupo) para esta publicação.", code='exclusive_owner_source')
        if owner_fields_present_count == 0:
            raise ValidationError("Pelo menos uma fonte de propriedade deve ser definida (autor, estabelecimento ou grupo) para esta publicação.", code='missing_owner_source')
        if self.video and self.pk and self.imagens.exists():
            raise ValidationError('Não pode ter vídeo e imagens associadas simultaneamente.', code='exclusive_media_publicacao')
        if not self.video and self.video_type:
            self.video_type = None

class ImagemPost(models.Model):
    publicacao = models.ForeignKey(Publicacao, related_name='imagens', on_delete=models.CASCADE)
    imagem = models.ImageField(upload_to='publicacoes_imagens/')
    ordem = models.PositiveIntegerField(default=0)
    class Meta:
        ordering = ['ordem']
        unique_together = ('publicacao', 'ordem')


class Adoro(models.Model): # Removido OwnableMixin pois 'actor' é genérico
    # Campos para o ator polimórfico
    actor_content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE, verbose_name="Tipo de Ator")
    actor_object_id = models.PositiveIntegerField(verbose_name="ID do Ator")
    actor = GenericForeignKey('actor_content_type', 'actor_object_id')

    # Campos para o conteúdo alvo (permanece igual)
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE, related_name="likes_received")
    object_id = models.PositiveIntegerField()
    content_object = GenericForeignKey('content_type', 'object_id')

    data_criacao = models.DateTimeField(auto_now_add=True)

    class Meta:
        # Garante que um ator só pode curtir um item uma vez
        unique_together = ('actor_content_type', 'actor_object_id', 'content_type', 'object_id')
        indexes = [
            models.Index(fields=["actor_content_type", "actor_object_id"]),
            models.Index(fields=["content_type", "object_id"]),
        ]
class Comentario(models.Model):
    actor_content_type = models.ForeignKey(
    ContentType, 
    on_delete=models.CASCADE, 
    verbose_name="Tipo de Ator",
    related_name="comments_as_actor"  # NOME ÚNICO ADICIONADO
    )
    actor_object_id = models.PositiveIntegerField(verbose_name="ID do Ator")
    actor = GenericForeignKey('actor_content_type', 'actor_object_id')
    
    texto = models.TextField()
    parent_comment = models.ForeignKey('self', on_delete=models.CASCADE, null=True, blank=True, related_name='replies')
    
    content_type = models.ForeignKey(
    ContentType, 
    on_delete=models.CASCADE, 
    related_name="comments_on_content" # NOME ÚNICO ATUALIZADO PARA CLAREZA
    )
    # --- FIM DA ATUALIZAÇÃO ---
    object_id = models.PositiveIntegerField()
    content_object = GenericForeignKey('content_type', 'object_id')
    data_criacao = models.DateTimeField(auto_now_add=True)
    adoros_genericos = GenericRelation('Adoro', related_query_name='comentario_adorado')
    objects = GeneralContentManager()


# Assumindo que OwnableMixin, REACTION_TYPES_CHOICES, FavoriteManager e GeneralContentManager já foram definidos
class OwnableMixin(models.Model):
    owner_field_name = None

    class Meta:
        abstract = True

    @property
    def owner(self):
        owner_candidate = getattr(self, self.owner_field_name, None)
        if hasattr(owner_candidate, 'user'):
            return owner_candidate.user
        if hasattr(owner_candidate, 'creator'):
            return owner_candidate.creator
        return owner_candidate


class Favorito(OwnableMixin, models.Model):
    owner_field_name = 'actor'
    
    # ↓ Torne o par do ator OPCIONAL para não exigir default nos registros antigos
    actor_content_type = models.ForeignKey(
        ContentType,
        on_delete=models.SET_NULL,          # antes: CASCADE; com null=True é mais seguro preservar o registro
        related_name="favoritadas_as_actor",
        verbose_name="Tipo de Ator",
        null=True, blank=True,              # ← chave do fix
    )
    actor_object_id = models.PositiveIntegerField(
        verbose_name="ID do Ator",
        null=True, blank=True,              # ← chave do fix
    )
    actor = GenericForeignKey('actor_content_type', 'actor_object_id')

    # Conteúdo alvo continua obrigatório (se quiser manter rígido)
    content_type = models.ForeignKey(
        ContentType,
        on_delete=models.CASCADE,
        related_name="favoritos_recebidos",
        verbose_name="Tipo de Conteúdo",
    )
    object_id = models.PositiveIntegerField(verbose_name="ID do Objeto")
    content_object = GenericForeignKey('content_type', 'object_id')

    data_criacao = models.DateTimeField(auto_now_add=True)
    objects = FavoriteManager()

    class Meta:
        verbose_name = "Favorito"
        verbose_name_plural = "Favoritos"
        ordering = ['-data_criacao']
        constraints = [
            UniqueConstraint(
                fields=['actor_content_type', 'actor_object_id', 'content_type', 'object_id'],
                name='unique_favorite_per_actor_content',
            ),
        ]
        indexes = [
            models.Index(fields=['actor_content_type', 'actor_object_id']),
            models.Index(fields=['content_type', 'object_id']),
        ]

    def __str__(self):
        return f"{self.actor} favoritou {self.content_object}"

class ReacaoCulinaria(OwnableMixin, models.Model):
    owner_field_name = 'actor'

    actor_content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE, related_name="reacoes_as_actor", verbose_name="Tipo de Ator")
    actor_object_id = models.PositiveIntegerField(verbose_name="ID do Ator")
    actor = GenericForeignKey('actor_content_type', 'actor_object_id')
    
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE, related_name="reacoes_recebidas", verbose_name="Tipo de Conteúdo")
    object_id = models.PositiveIntegerField(verbose_name="ID do Objeto")
    content_object = GenericForeignKey('content_type', 'object_id')
    
    tipo_reacao = models.CharField(max_length=20, choices=REACTION_TYPES_CHOICES)
    criado_em = models.DateTimeField(auto_now_add=True)
    objects = GeneralContentManager()

    class Meta:
        verbose_name = "Reação Culinária"
        verbose_name_plural = "Reações Culinárias"
        ordering = ['-criado_em']
        constraints = [
            UniqueConstraint(
                fields=['actor_content_type', 'actor_object_id', 'content_type', 'object_id'],
                name='unique_reaction_per_actor_content'
            )
        ]
        indexes = [
            models.Index(fields=['actor_content_type', 'actor_object_id']),
            models.Index(fields=['content_type', 'object_id']),
        ]

    def __str__(self):
        return f"{self.actor} reagiu '{self.tipo_reacao}' a {self.content_object}"



class RecipeInteraction(OwnableMixin, models.Model):
    owner_field_name = 'user'
    INTERACTION_TYPE_CHOICES = [
        ('VIEW', 'Visualizou'), ('COOKED', 'Cozinhou'), ('SKIPPED', 'Saltou/Ignorou'), ('RATED', 'Avaliou'),
        ('SAVED_TO_PLAN', 'Adicionou ao Plano'), ('ADDED_TO_PANTRY', 'Adicionou à Despensa'),
        ('SEARCH_IMPRESSION', 'Impressão de Pesquisa'), ('CLICKED_SEARCH', 'Clicou na Pesquisa'),
    ]
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='recipe_interactions')
    recipe = models.ForeignKey('Receita', on_delete=models.CASCADE, related_name='interactions_received')
    interaction_type = models.CharField(max_length=20, choices=INTERACTION_TYPE_CHOICES)
    timestamp = models.DateTimeField(auto_now_add=True)
    value = models.IntegerField(null=True, blank=True)
    objects = GeneralContentManager()
    class Meta:
        ordering = ['-timestamp']
        verbose_name = "Interação de Receita"
        verbose_name_plural = "Interações de Receitas"
        indexes = [
            models.Index(fields=['user', 'recipe']),
            models.Index(fields=['user', 'interaction_type']),
            models.Index(fields=['recipe', 'interaction_type']),
            models.Index(fields=['timestamp']),
        ]
        constraints = [
            models.CheckConstraint(
                check=(
                    Q(interaction_type='RATED', value__gte=1, value__lte=5) |
                    ~Q(interaction_type='RATED', value__isnull=False)
                ),
                name='recipe_interaction_rating_value_valid',
            )
        ]

    def __str__(self):
        return f"{self.user.username} - {self.get_interaction_type_display()} - {self.recipe.titulo}"


class Conversa(models.Model):
    # 2. ADICIONE um campo de nome para o chat em grupo
    name = models.CharField(
        max_length=255, blank=True, default='', verbose_name="Nome do Chat de Grupo",
        help_text="Nome do chat, usado apenas se for um grupo."
    )
    
    participantes = models.ManyToManyField(settings.AUTH_USER_MODEL, related_name='conversas_participadas', verbose_name="Participantes")
    data_criacao = models.DateTimeField(auto_now_add=True, verbose_name="Data de Criação")
    data_atualizacao = models.DateTimeField(auto_now=True, verbose_name="Última Atualização", help_text="A data da última mensagem ou atualização importante.")
    is_group = models.BooleanField(default=False, verbose_name="É Grupo?", help_text="Indica se esta conversa é um chat de grupo.")
    
    # 3. ALTERE o campo group_obj para ser opcional. Ele será mantido para compatibilidade, mas não usado para novos chats.
    group_obj = models.OneToOneField(
        'Grupo', on_delete=models.SET_NULL, null=True, blank=True, # MANTENHA null=True, blank=True
        related_name='conversa_associada', verbose_name="Grupo Associado",
        help_text="O grupo de comunidade associado a esta conversa (se houver)."
    )
    objects = GeneralContentManager()

    class Meta:
        ordering = ['-data_atualizacao']
        verbose_name = "Conversa"
        verbose_name_plural = "Conversas"
        indexes = [
            models.Index(fields=['is_group']),
            models.Index(fields=['data_atualizacao']),
        ]
        constraints = [
            # 4. ATUALIZE a restrição para permitir chats de grupo sem um group_obj
            models.CheckConstraint(
                check=(
                    # Um chat de grupo associado a uma comunidade (legado ou futuro)
                    (Q(is_group=True) & Q(group_obj__isnull=False)) |
                    # Um chat de grupo puro (novo)
                    (Q(is_group=True) & Q(group_obj__isnull=True) & ~Q(name='')) |
                    # Um chat privado
                    (Q(is_group=False) & Q(group_obj__isnull=True) & Q(name=''))
                ),
                name='conversa_type_consistency',
            )
        ]
        
    # 5. ATUALIZE o método __str__ para usar o novo campo de nome
    def __str__(self):
        if self.is_group:
            # Se tiver um nome próprio, use-o. Senão, use o nome do grupo comunitário.
            return f"Grupo de Chat: {self.name or self.group_obj.name}"
        participantes_usernames = ", ".join([p.username for p in self.participantes.all()])
        if len(participantes_usernames) > 50:
            return f"Conversa com {self.participantes.count()} participantes"
        return f"Conversa entre {participantes_usernames}"


class Grupo(OwnableMixin, models.Model):
    """
    Representa uma COMUNIDADE (não é chat).
    Chats (privados ou em grupo) são representados por `Conversa`.
    """
    owner_field_name = "creator"

    # Mantemos só o tipo 'comunidade' para separar domínio de chat
    TIPO_COMUNIDADE = "comunidade"
    TIPO_GRUPO_CHOICES = (
        (TIPO_COMUNIDADE, "Comunidade"),
    )

    # ---- Campos principais
    name = models.CharField(
        max_length=255,
        unique=False,  # unicidade garantida por UniqueConstraint case-insensitive em Meta
        verbose_name="Nome do Grupo",
    )
    description = models.TextField(blank=True, default="", verbose_name="Descrição")
    rules = models.TextField(
        blank=True,
        default="",
        verbose_name="Regras do Grupo",
        help_text="Regras de conduta para os membros do grupo.",
    )

    
    creator = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        verbose_name="Criador",
        help_text="Usuário que criou este grupo.", # Corrigido de 'help_name' para 'help_text'
        related_name="grupos_criados",
    )

    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Criado Em")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Atualizado Em")

    photo = models.ImageField(
        upload_to=group_photo_upload,
        blank=True,
        null=True,
        verbose_name="Foto do Grupo",
        help_text="Foto de perfil do grupo.",
        validators=[
            FileExtensionValidator(allowed_extensions=["jpg", "jpeg", "png", "webp"]),
            validate_image_size,
        ],
    )
    cover_photo = models.ImageField(
        upload_to=group_cover_upload,
        blank=True,
        null=True,
        verbose_name="Foto de Capa",
        help_text="Foto de capa do grupo.",
        validators=[
            FileExtensionValidator(allowed_extensions=["jpg", "jpeg", "png", "webp"]),
            validate_image_size,
        ],
    )

    tipo_grupo = models.CharField(
        max_length=20,
        choices=TIPO_GRUPO_CHOICES,
        default=TIPO_COMUNIDADE,
        verbose_name="Tipo de Grupo",
    )
    is_private = models.BooleanField(
        default=False,
        verbose_name="É Privado?",
        help_text="Se verdadeiro, requer aprovação para novos membros.",
    )

    objects = GeneralContentManager()

    members = models.ManyToManyField(
        settings.AUTH_USER_MODEL,
        through="GroupMember",
        related_name="grupos_participados",
        verbose_name="Membros",
        help_text="Membros deste grupo.",
    )

    class Meta:
        ordering = ["name"]
        verbose_name = "Grupo (Comunidade)"
        verbose_name_plural = "Grupos (Comunidades)"
        indexes = [
            Index(Lower("name"), name="idx_group_lower_name"),
            Index(fields=["name"]),
            Index(fields=["tipo_grupo"]),
            Index(fields=["is_private"]),
            Index(fields=["creator"]),
            Index(fields=["created_at"]),
        ]
        constraints = [
            # Apenas comunidade (separação total do domínio de chat)
            CheckConstraint(
                check=Q(tipo_grupo='comunidade'),  # <- usar literal aqui evita NameError em Meta
                name="groups_only_communities",
            ),
            # Unicidade case-insensitive do nome
            UniqueConstraint(
                Lower("name"),
                name="uniq_group_name_ci",
            ),
        ]

    # ---------- Validations ----------
    def clean(self):
        super().clean()
        if self.tipo_grupo != self.TIPO_COMUNIDADE:
            # Mensagem clara para o dev/cliente
            raise ValidationError({
                "tipo_grupo": "Grupos de comunidade devem ter tipo_grupo='comunidade'. "
                              "Para criar um chat em grupo use /api/conversas/ com is_group=true."
            })
        if not (self.name or "").strip():
            raise ValidationError({"name": "O nome do grupo não pode ser vazio."})

    def save(self, *args, **kwargs):
        # Garante validação sempre que salvar (opcional, porém útil)
        self.full_clean()
        return super().save(*args, **kwargs)

    # ---------- Helpers ----------
    @property
    def is_public(self) -> bool:
        return not self.is_private

    @property
    def member_count(self) -> int:
        # Evita N+1 (ideal usar annotate no queryset em listas)
        try:
            return self.members.count()
        except Exception:
            return 0

    def __str__(self):
        visibility = "Privado" if self.is_private else "Público"
        return f"{self.name} ({self.get_tipo_grupo_display()}) - {visibility}"

class GroupMember(OwnableMixin, models.Model):
    owner_field_name = 'user'
    group = models.ForeignKey('Grupo', on_delete=models.CASCADE, related_name='group_members', verbose_name="Grupo")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='group_memberships', verbose_name="Usuário")
    role = models.CharField(max_length=10, choices=GROUP_ROLE_CHOICES, default='member', verbose_name="Papel", help_text="Papel do usuário dentro do grupo (membro, admin, criador).")
    joined_at = models.DateTimeField(auto_now_add=True, verbose_name="Entrou Em")
    class Meta:
        unique_together = ('group', 'user')
        verbose_name = "Membro do Grupo"
        verbose_name_plural = "Membros do Grupo"
        indexes = [
            models.Index(fields=['group', 'user']),
            models.Index(fields=['group', 'role']),
            models.Index(fields=['user']),
        ]

    def __str__(self):
        return f"{self.user.username} em {self.group.name} como {self.get_role_display()}"


class GroupMembershipRequest(OwnableMixin, models.Model):
    owner_field_name = 'user'
    group = models.ForeignKey('Grupo', on_delete=models.CASCADE, related_name='membership_requests', verbose_name="Grupo")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='group_requests_sent', verbose_name="Usuário Solicitante")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Criado Em")
    is_approved = models.BooleanField(default=False, verbose_name="Aprovado?")
    is_rejected = models.BooleanField(default=False, verbose_name="Rejeitado?")
    processed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='group_requests_processed', verbose_name="Processado Por"
    )
    processed_at = models.DateTimeField(null=True, blank=True, verbose_name="Processado Em")
    class Meta:
        unique_together = ('group', 'user')
        verbose_name = "Solicitação de Adesão a Grupo"
        verbose_name_plural = "Solicitações de Adesão a Grupos"
        indexes = [
            models.Index(fields=['group', 'user']),
            models.Index(fields=['group', 'is_approved', 'is_rejected']),
            models.Index(fields=['user']),
        ]
        constraints = [
            models.CheckConstraint(
                check=~(Q(is_approved=True) & Q(is_rejected=True)),
                name='group_request_status_exclusive',
            )
        ]

    def __str__(self):
        status = "Aprovado" if self.is_approved else ("Rejeitado" if self.is_rejected else "Pendente")
        return f"Solicitação de {self.user.username} para {self.group.name} ({status})"



class Mensagem(OwnableMixin, models.Model):
    owner_field_name = 'remetente'
    conversa = models.ForeignKey(
        'Conversa', 
        on_delete=models.CASCADE, 
        related_name='mensagens', 
        verbose_name="Conversa"
    )
    remetente = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        on_delete=models.CASCADE, 
        related_name='mensagens_enviadas', 
        verbose_name="Remetente"
    )

    TIPO_MENSAGEM_CHOICES = [
        ('TEXTO', 'Mensagem de Texto'),
        ('IMAGEM', 'Imagem'),
        ('VIDEO', 'Vídeo'),
        ('AUDIO', 'Áudio'),
        ('ARQUIVO', 'Arquivo'),
        ('SISTEMA', 'Mensagem do Sistema'),
        ('CHAMADA', 'Evento de Chamada'),
    ]

    tipo_mensagem = models.CharField(
        max_length=20,
        choices=TIPO_MENSAGEM_CHOICES,
        default='TEXTO',
        verbose_name="Tipo de Mensagem"
    )
    
    texto = models.TextField(
        verbose_name="Texto da Mensagem",
        null=True, blank=True # Agora opcional para mensagens de mídia
    )
    
    arquivo = models.FileField(
        upload_to='chat_files/',
        null=True, blank=True,
        verbose_name="Arquivo de Mídia"
    )
    
    legenda = models.TextField(
        blank=True,
        default='',
        verbose_name="Legenda"
    )

    data_envio = models.DateTimeField(auto_now_add=True, verbose_name="Data de Envio")
    lida = models.BooleanField(default=False, verbose_name="Lida?", help_text="Indica se a mensagem foi lida pelo destinatário.")
    editada = models.BooleanField(default=False, verbose_name="Editada?")
    data_edicao = models.DateTimeField(null=True, blank=True, verbose_name="Data de Edição")
    
    objects = GeneralContentManager()

    class Meta:
        ordering = ['data_envio']
        verbose_name = "Mensagem de Chat"
        verbose_name_plural = "Mensagens de Chat"
        indexes = [
            models.Index(fields=['conversa']),
            models.Index(fields=['remetente']),
            models.Index(fields=['data_envio']),
            models.Index(fields=['lida']),
        ]
        
    def __str__(self):
        return f"Mensagem de {self.remetente.username} ({self.get_tipo_mensagem_display()})"


class Chamada(models.Model):
    # O `content_object` pode ser uma Conversa ou um Grupo
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE)
    object_id = models.PositiveIntegerField()
    conversa_ou_grupo = GenericForeignKey('content_type', 'object_id')

    STATUS_CHOICES = [
        ('INICIADA', 'Iniciada'),
        ('EM_ANDAMENTO', 'Em Andamento'),
        ('FINALIZADA', 'Finalizada'),
        ('PERDIDA', 'Perdida'),
        ('REJEITADA', 'Rejeitada'),
    ]

    iniciada_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='chamadas_iniciadas'
    )
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='INICIADA')
    participantes = models.ManyToManyField(
        settings.AUTH_USER_MODEL,
        related_name='chamadas_participadas',
        blank=True
    )
    iniciada_em = models.DateTimeField(auto_now_add=True)
    finalizada_em = models.DateTimeField(null=True, blank=True)
    duracao_segundos = models.IntegerField(null=True, blank=True)

class Notificacao(OwnableMixin, models.Model):
    owner_field_name = 'user'
    TIPO_CHOICES = [
        ('like', 'Adoro'), ('comment', 'Comentário'), ('follow', 'Seguir'), ('message', 'Mensagem'),
        ('group_join_request', 'Solicitação de Entrada em Grupo'), ('group_request_approved', 'Solicitação de Grupo Aprovada'),
        ('group_request_rejected', 'Solicitação de Grupo Rejeitada'), ('group_new_member', 'Novo Membro do Grupo'),
        ('favorite', 'Favorito'), ('reaction', 'Reação Culinária'), ('establishment_review', 'Avaliação de Estabelecimento'),
        ('contest_submission', 'Submissão de Concurso'), ('contest_vote', 'Voto em Concurso'), ('contest_won', 'Concurso Vencido'), ('contest_finalized', 'Concurso Finalizado'),
        ('meal_plan_shared', 'Plano de Refeição Compartilhado'), ('shopping_list_shared', 'Lista de Compras Compartilhada'),
        ('group_event_created', 'Evento de Grupo Criado'), ('group_event_joined', 'Participou de Evento de Grupo'), ('group_event_left', 'Saiu de Evento de Grupo'),
        ('content_moderated', 'Conteúdo Moderado'), ('content_restored', 'Conteúdo Restaurado'), ('group_member_removed', 'Membro Removido do Grupo'),
        ('menu_item_added', 'Item de Menu Adicionado'), ('promotion_added', 'Promoção Adicionada'),
        ('pantry_item_expiring', 'Item da Despensa a Expirar'),
    ]

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='notifications_received', verbose_name="Usuário Alvo")
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, related_name='notifications_sent', null=True, blank=True, verbose_name="Remetente", help_text="Usuário que causou a notificação (se aplicável)."
    )
    type = models.CharField(max_length=50, choices=TIPO_CHOICES, verbose_name="Tipo")
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE, verbose_name="Tipo de Conteúdo")
    object_id = models.PositiveIntegerField(verbose_name="ID do Objeto")
    content_object = GenericForeignKey('content_type', 'object_id')
    text = models.TextField(blank=True, default='', verbose_name="Texto da Notificação", help_text="Mensagem detalhada da notificação.")
    read = models.BooleanField(default=False, verbose_name="Lida?", help_text="Indica se o usuário visualizou a notificação.")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Criada Em")
    objects = GeneralContentManager()
    class Meta:
        ordering = ['-created_at']
        verbose_name = "Notificação"
        verbose_name_plural = "Notificações"
        indexes = [
            models.Index(fields=['user', 'read']),
            models.Index(fields=['user', 'created_at']),
            models.Index(fields=['type']),
            models.Index(fields=['content_type', 'object_id']),
        ]

    def __str__(self):
        return f"Notificação {self.get_type_display()} para {self.user.username}"


class Estabelecimento(OwnableMixin, models.Model):
    owner_field_name = 'user'
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='estabelecimento_perfil', verbose_name="Usuário Proprietário", help_text="Usuário proprietário deste estabelecimento.")
    name = models.CharField(max_length=255, verbose_name="Nome do Estabelecimento")
    description = models.TextField(blank=True, default='', verbose_name="Descrição")
    address = models.CharField(max_length=255, verbose_name="Endereço")
    phone_number = models.CharField(max_length=20, blank=True, default='', verbose_name="Número de Telefone")
    website = models.URLField(max_length=200, blank=True, default='', verbose_name="Website")
    opening_hours_json = models.JSONField(blank=True, null=True, verbose_name="Horário de Funcionamento (JSON)", help_text="Horário de funcionamento em formato JSON (ex: {'Segunda-feira': '09:00-18:00'}).")
    is_fast_food = models.BooleanField(default=False, verbose_name="É Fast-Food?", help_text="Indica se este é um estabelecimento de fast-food.")
    profile_picture = models.ImageField(upload_to='estabelecimentos_perfis/', blank=True, null=True, verbose_name="Foto de Perfil", help_text="Foto de perfil do estabelecimento.")
    cover_photo = models.ImageField(upload_to='estabelecimentos_capas/', blank=True, null=True, verbose_name="Foto de Capa", help_text="Foto de capa do estabelecimento.")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Criado Em")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Atualizado Em")
    is_vegan_friendly = models.BooleanField(default=False, verbose_name="Amigável a Veganos")
    location = gis_models.PointField(srid=4326, null=True, blank=True, verbose_name="Localização (Latitude, Longitude)",
                                     help_text="Coordenadas geográficas do estabelecimento (Ponto).")
    objects = EstablishmentManager()
    
    # ADICIONE ESTA LINHA
    comentarios_genericos = GenericRelation('Comentario', related_query_name='estabelecimento_comentado')
    
    # Adicione esta linha que está em falta
    reacoes_culinarias_set = GenericRelation('ReacaoCulinaria', related_query_name='estabelecimento_reagida')
 
    # ADICIONE ESTES CAMPOS
    adoros_genericos = GenericRelation('Adoro', related_query_name='estabelecimento_adorado')
    favoritos_genericos = GenericRelation('Favorito', related_query_name='estabelecimento_favoritado')
    
    objects = EstablishmentManager()
    class Meta:
        verbose_name = "Estabelecimento"
        verbose_name_plural = "Estabelecimentos"
        ordering = ['name']
        indexes = [
            models.Index(fields=['name']),
            models.Index(fields=['is_fast_food']),
            models.Index(fields=['user']),
            gis_models.Index(fields=['location']),
        ]

    def __str__(self):
        return f"{self.name}"

    def clean(self):
        super().clean()
        if self.location is not None and not isinstance(self.location, GEOSGeometry):
            raise ValidationError({'location': 'Localização deve ser um ponto GEOSGeometry válido.'})


class AvaliacaoEstabelecimento(OwnableMixin, models.Model):
    owner_field_name = 'user'
    RATING_CHOICES = [
        (1, '1 Estrela'), (2, '2 Estrelas'), (3, '3 Estrelas'), (4, '4 Estrelas'), (5, '5 Estrelas'),
    ]

    estabelecimento = models.ForeignKey(Estabelecimento, on_delete=models.CASCADE, related_name='avaliacoes', verbose_name="Estabelecimento")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='avaliacoes_feitas', verbose_name="Usuário")
    rating = models.IntegerField(choices=RATING_CHOICES, validators=[MinValueValidator(1), MaxValueValidator(5)], verbose_name="Avaliação (estrelas)")
    comment = models.TextField(blank=True, default='', verbose_name="Comentário")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Criado Em")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Atualizado Em")

    adoros_genericos = GenericRelation('Adoro', related_query_name='avaliacao_adorada')
    comentarios_genericos = GenericRelation('Comentario', related_query_name='avaliacao_comentada') # <--- ADD THIS LINE
    objects = GeneralContentManager()

    class Meta:
        constraints = [
            UniqueConstraint(fields=['estabelecimento', 'user'], name='unique_establishment_rating')
        ]
        ordering = ['-created_at']
        verbose_name = "Avaliação de Estabelecimento"
        verbose_name_plural = "Avaliações de Estabelecimentos"
        indexes = [
            models.Index(fields=['estabelecimento']),
            models.Index(fields=['user']),
            models.Index(fields=['rating']),
        ]

    def __str__(self):
        return f"Avaliação de {self.user.username} para {self.estabelecimento.name}: {self.rating} estrelas"


class MenuItem(OwnableMixin, models.Model):
    owner_field_name = 'estabelecimento'
    estabelecimento = models.ForeignKey(
        Estabelecimento, on_delete=models.CASCADE, related_name='menu_items', verbose_name="Estabelecimento"
    )
    name = models.CharField(max_length=255, verbose_name="Nome do Item")
    description = models.TextField(blank=True, default='', verbose_name="Descrição")
    price = models.DecimalField(max_digits=10, decimal_places=2, validators=[MinValueValidator(0)], verbose_name="Preço")
    category = models.CharField(max_length=100, blank=True, default='', verbose_name="Categoria", help_text="Ex: 'Entrada', 'Prato Principal', 'Bebida'.")
    image = models.ImageField(upload_to='menu_item_images/', blank=True, null=True, verbose_name="Imagem do Item")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Criado Em")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Atualizado Em")
    objects = GeneralContentManager()
    class Meta:
        ordering = ['category', 'name']
        verbose_name = "Item de Menu"
        verbose_name_plural = "Itens de Menu"
        indexes = [
            models.Index(fields=['estabelecimento']),
            models.Index(fields=['category']),
        ]

    def __str__(self):
        return f"{self.name} ({self.estabelecimento.name})"


class Promotion(OwnableMixin, models.Model):
    owner_field_name = 'estabelecimento'
    estabelecimento = models.ForeignKey(
        Estabelecimento, on_delete=models.CASCADE, related_name='promotions', verbose_name="Estabelecimento"
    )
    title = models.CharField(max_length=255, verbose_name="Título da Promoção")
    description = models.TextField(blank=True, default='', verbose_name="Descrição")
    start_date = models.DateField(verbose_name="Data de Início")
    end_date = models.DateField(verbose_name="Data de Término")
    discount_percentage = models.IntegerField(
        null=True, blank=True, validators=[MinValueValidator(0), MaxValueValidator(100)], verbose_name="Desconto (%)", help_text="Percentagem de desconto (0-100)."
    )
    fixed_discount = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True, validators=[MinValueValidator(0)], verbose_name="Desconto Fixo", help_text="Valor de desconto fixo."
    )
    image = models.ImageField(upload_to='promotion_images/', blank=True, null=True, verbose_name="Imagem da Promoção")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Criado Em")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Atualizado Em")
    objects = GeneralContentManager()
    class Meta:
        ordering = ['-start_date', 'title']
        verbose_name = "Promoção"
        verbose_name_plural = "Promoções"
        indexes = [
            models.Index(fields=['estabelecimento']),
            models.Index(fields=['start_date', 'end_date']),
        ]
        constraints = [
            models.CheckConstraint(
                check=(
                    (Q(discount_percentage__isnull=False) & Q(fixed_discount__isnull=True)) |
                    (Q(discount_percentage__isnull=True) & Q(fixed_discount__isnull=False))
                ),
                name='promotion_one_discount_type',
            ),
            models.CheckConstraint(
                check=Q(start_date__lte=F('end_date')),
                name='promotion_start_lte_end_date',
            ),
        ]

    def __str__(self):
        return f"{self.title} ({self.estabelecimento.name})"

    def clean(self):
        super().clean()
        if self.discount_percentage is not None and self.fixed_discount is not None:
            raise ValidationError('Apenas um tipo de desconto pode ser especificado (percentagem ou fixo).')
        if self.discount_percentage is None and self.fixed_discount is None:
            raise ValidationError('Um tipo de desconto (percentagem ou fixo) deve ser especificado.')

        if self.start_date and self.end_date and self.start_date > self.end_date:
            raise ValidationError('A data de término não pode ser anterior à data de início.')


class RecipeCollection(CollaborativeOwnershipMixin, OwnableMixin, models.Model):
    owner_field_name = 'creator'
    name = models.CharField(max_length=255, verbose_name="Nome da Coleção")
    description = models.TextField(blank=True, default='', verbose_name="Descrição da Coleção")
    creator = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='collections_created',
        verbose_name="Criador",
        help_text="Usuário que criou esta coleção.",
        null=True, blank=True
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Criado Em")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Atualizado Em")
    group = models.ForeignKey(
        'Grupo',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='recipe_collections',
        verbose_name="Grupo Associado",
        help_text="Grupo ao qual esta coleção pertence (se houver)."
    )
    is_collaborative = models.BooleanField(
        default=False,
        verbose_name="É Colaborativo?",
        help_text="Se verdadeiro, outros usuários podem colaborar nesta coleção."
    )
    collaborators = models.ManyToManyField(
        settings.AUTH_USER_MODEL,
        related_name='recipe_collections_collaborating',
        blank=True,
        verbose_name="Colaboradores da Coleção",
        help_text="Usuários que podem colaborar nesta coleção."
    )

    objects = GeneralContentManager()

    class Meta:
        ordering = ['name']
        verbose_name = "Coleção de Receitas"
        verbose_name_plural = "Coleções de Receitas"
        indexes = [
            models.Index(fields=['creator']),
            models.Index(fields=['group']),
        ]

        constraints = [
            models.CheckConstraint(
                check=(
                    (Q(creator__isnull=False) & Q(group__isnull=True)) |
                    (Q(creator__isnull=True) & Q(group__isnull=False))
                ),
                name='collection_creator_or_group_owner',
            ),
        ]

    def __str__(self):
        if self.group:
            return f"Coleção '{self.name}' do Grupo {self.group.name}"
        return f"Coleção '{self.name}' por {self.creator.username if self.creator else 'N/A'}"

    def clean(self):
        super().clean()


class RecipeCollectionItem(OwnableMixin, models.Model):
    owner_field_name = 'added_by'
    collection = models.ForeignKey(RecipeCollection, on_delete=models.CASCADE, related_name='items', verbose_name="Coleção")
    recipe = models.ForeignKey(Receita, on_delete=models.CASCADE, related_name='in_collections', verbose_name="Receita")
    added_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, verbose_name="Adicionado Por", help_text="Usuário que adicionou esta receita à coleção.")
    added_at = models.DateTimeField(auto_now_add=True, verbose_name="Adicionado Em")
    class Meta:
        unique_together = ('collection', 'recipe')
        ordering = ['added_at']
        verbose_name = "Item da Coleção de Receitas"
        verbose_name_plural = "Itens da Coleção de Receitas"
        indexes = [
            models.Index(fields=['collection', 'recipe']),
            models.Index(fields=['added_by']),
        ]

    def __str__(self):
        return f"{self.recipe.titulo} em '{self.collection.name}'"

    def get_owner(self):
        return self.added_by if self.added_by else self.collection.owner


class Contest(OwnableMixin, models.Model):
    owner_field_name = 'creator'
    title = models.CharField(max_length=255, verbose_name="Título do Concurso")
    description = models.TextField(verbose_name="Descrição do Concurso")
    rules = models.TextField(blank=True, default='', verbose_name="Regras do Concurso", help_text="Regras detalhadas e critérios de participação.")
    start_date = models.DateTimeField(verbose_name="Data de Início")
    end_date = models.DateTimeField(verbose_name="Data de Término")
    creator = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='contests_created', verbose_name="Criador", help_text="Usuário que criou o concurso.")
    group = models.ForeignKey(
        'Grupo', on_delete=models.SET_NULL, null=True, blank=True, related_name='group_contests', verbose_name="Grupo Associado (Opcional)", help_text="Grupo que organiza este concurso (se houver)."
    )
    status = models.CharField(max_length=10, choices=CONTEST_STATUS_CHOICES, default='upcoming', verbose_name="Status")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Criado Em")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Atualizado Em")
    winning_submission = models.ForeignKey(
        'ContestSubmission', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='won_contests', verbose_name="Submissão Vencedora", help_text="A submissão que venceu o concurso."
    )
    objects = GeneralContentManager()
    class Meta:
        ordering = ['-start_date']
        verbose_name = "Concurso"
        verbose_name_plural = "Concursos"
        indexes = [
            models.Index(fields=['creator']),
            models.Index(fields=['group']),
            models.Index(fields=['status']),
            models.Index(fields=['start_date', 'end_date']),
        ]
        constraints = [
            models.CheckConstraint(
                check=Q(start_date__lte=F('end_date')),
                name='contest_start_lte_end_date',
            ),
        ]

    def __str__(self):
        return self.title

    def clean(self):
        super().clean()
        if self.start_date and self.end_date and self.start_date >= self.end_date:
            raise ValidationError({'end_date': "A data de término deve ser posterior à data de início."})


class ContestPrize(models.Model):
    contest = models.ForeignKey(Contest, on_delete=models.CASCADE, related_name='prizes', verbose_name="Concurso")
    title = models.CharField(max_length=255, verbose_name="Título do Prêmio")
    description = models.TextField(blank=True, default='', verbose_name="Descrição do Prêmio")
    value = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True, validators=[MinValueValidator(0)], verbose_name="Valor do Prêmio (Kz)", help_text="Valor monetário ou estimado do prêmio.")
    image = models.ImageField(upload_to='contest_prizes_images/', blank=True, null=True, verbose_name="Imagem do Prêmio")
    establishment_partner = models.ForeignKey(
        'Estabelecimento', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='sponsored_prizes', verbose_name="Estabelecimento Parceiro", help_text="Estabelecimento que patrocina este prêmio."
    )
    class Meta:
        ordering = ['-value']
        verbose_name = "Prêmio do Concurso"
        verbose_name_plural = "Prêmios do Concurso"
        indexes = [
            models.Index(fields=['contest']),
            models.Index(fields=['value']),
            models.Index(fields=['establishment_partner']),
        ]

    def __str__(self):
        return f"{self.title} para {self.contest.title}"


class ContestSubmission(OwnableMixin, models.Model):
    owner_field_name = 'user'
    contest = models.ForeignKey(Contest, on_delete=models.CASCADE, related_name='submissions', verbose_name="Concurso")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='contest_submissions_made', verbose_name="Usuário Participante")
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE, verbose_name="Tipo de Conteúdo")
    object_id = models.PositiveIntegerField(verbose_name="ID do Objeto de Conteúdo")
    content_object = GenericForeignKey('content_type', 'object_id')
    title = models.CharField(max_length=255, verbose_name="Título da Submissão", help_text="Um título para a sua submissão no concurso.")
    description = models.TextField(blank=True, default='', verbose_name="Descrição da Submissão", help_text="Detalhes adicionais sobre a submissão.")
    submission_date = models.DateTimeField(auto_now_add=True, verbose_name="Data de Submissão")
    objects = GeneralContentManager()
    class Meta:
        unique_together = ('contest', 'user')
        ordering = ['submission_date']
        verbose_name = "Submissão de Concurso"
        verbose_name_plural = "Submissões de Concurso"
        indexes = [
            models.Index(fields=['contest']),
            models.Index(fields=['user']),
            models.Index(fields=['content_type', 'object_id']),
        ]
       # constraints = [
          #  models.CheckConstraint(
          #      check=(
          #          Q(content_type__model='receita') |
          #          Q(content_type__model='publicacao')
          #      ),
          #      name='contestsubmission_content_type_valid',
        #    ),
      #  ]

    def __str__(self):
        return f"Submissão de {self.user.username} para '{self.contest.title}'"

    def clean(self):
        super().clean()
        if self.contest.status != 'active':
            raise ValidationError("Não é possível submeter a um concurso que não está ativo.")

        if self.content_type and self.content_type.model not in ['receita', 'publicacao']:
            raise ValidationError({'content_object': "A submissão deve ser uma Receita ou Publicação."})


class ContestVote(OwnableMixin, models.Model):
    owner_field_name = 'user'
    submission = models.ForeignKey(ContestSubmission, on_delete=models.CASCADE, related_name='votes', verbose_name="Submissão")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='contest_votes', verbose_name="Usuário Votante")
    vote_date = models.DateTimeField(auto_now_add=True, verbose_name="Data do Voto")
    objects = GeneralContentManager()
    class Meta:
        unique_together = ('submission', 'user')
        ordering = ['vote_date']
        verbose_name = "Voto em Concurso"
        verbose_name_plural = "Votos em Concursos"
        indexes = [
            models.Index(fields=['submission']),
            models.Index(fields=['user']),
        ]

    def __str__(self):
        return f"Voto de {self.user.username} em {self.submission.title}"

    def clean(self):
        super().clean()
        if self.submission.contest.status != 'active':
            raise ValidationError("Não é possível votar em um concurso que não está ativo.")
        if self.user == self.submission.user:
            raise ValidationError("Você não pode votar na sua própria submissão.")



# receitas/models.py

class MealPlan(CollaborativeOwnershipMixin, OwnableMixin, models.Model):
    owner_field_name = 'creator'

    name = models.CharField(max_length=255, verbose_name="Nome do Plano de Refeição")
    description = models.TextField(blank=True, default='', verbose_name="Descrição do Plano")

    creator = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='meal_plans_created',
        verbose_name="Criador",
        help_text="Usuário que criou este plano de refeição.",
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Criado Em")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Atualizado Em")

    group = models.ForeignKey(
        'Grupo',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='meal_plans',
        verbose_name="Grupo Associado",
        help_text="Grupo ao qual este plano pertence (se houver)."
    )

    is_collaborative = models.BooleanField(
        default=False,
        verbose_name="É Colaborativo?",
        help_text="Se verdadeiro, outros usuários podem colaborar neste plano."
    )

    collaborators = models.ManyToManyField(
        settings.AUTH_USER_MODEL,
        related_name='meal_plans_collaborating',
        blank=True,
        verbose_name="Colaboradores do Plano",
        help_text="Usuários que podem colaborar neste plano."
    )

    objects = GeneralContentManager()

    class Meta:
        ordering = ['name']
        verbose_name = "Plano de Refeição"
        verbose_name_plural = "Planos de Refeições"
        indexes = [
            models.Index(fields=['creator']),
            models.Index(fields=['group']),
        ]
        constraints = [
            models.CheckConstraint(
                check=(
                    (Q(creator__isnull=False) & Q(group__isnull=True)) |
                    (Q(creator__isnull=True) & Q(group__isnull=False))
                ),
                name='mealplan_creator_or_group_owner',
            ),
        ]

class MealPlanRecipe(OwnableMixin, models.Model):
    owner_field_name = 'meal_plan'
    meal_plan = models.ForeignKey(MealPlan, on_delete=models.CASCADE, related_name='recipes_in_plan', verbose_name="Plano de Refeição")
    recipe = models.ForeignKey(Receita, on_delete=models.CASCADE, related_name='in_meal_plans', verbose_name="Receita")
    day_of_week = models.CharField(max_length=20, choices=MEAL_PLAN_DAY_CHOICES, verbose_name="Dia da Semana")
    meal_type = models.CharField(max_length=20, choices=MEAL_PLAN_MEAL_TYPE_CHOICES, verbose_name="Tipo de Refeição")
    notes = models.TextField(blank=True, default='', verbose_name="Notas", help_text="Notas adicionais sobre esta refeição (ex: 'sem cebola').")
    class Meta:
        unique_together = ('meal_plan', 'recipe', 'day_of_week', 'meal_type')
        ordering = ['day_of_week', 'meal_type']
        verbose_name = "Receita no Plano de Refeição"
        verbose_name_plural = "Receitas no Plano de Refeição"
        indexes = [
            models.Index(fields=['meal_plan', 'day_of_week', 'meal_type']),
            models.Index(fields=['recipe']),
        ]

    def __str__(self):
        return f"{self.recipe.titulo} no Plano '{self.meal_plan.name}' ({self.day_of_week}, {self.get_meal_type_display()})"

    def get_owner(self):
        return self.meal_plan.owner


class ShoppingList(CollaborativeOwnershipMixin, OwnableMixin, models.Model):
    owner_field_name = 'creator'
    name = models.CharField(max_length=255, verbose_name="Nome da Lista de Compras")
    description = models.TextField(blank=True, default='', verbose_name="Descrição da Lista")
    creator = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='shopping_lists_created', verbose_name="Criador", help_text="Usuário que criou esta lista de compras.", null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Criado Em")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Atualizado Em")
    group = models.ForeignKey(
        'Grupo', on_delete=models.SET_NULL, null=True, blank=True, related_name='shopping_lists', verbose_name="Grupo Associado", help_text="Grupo ao qual esta lista pertence (se houver)."
    )
    is_collaborative = models.BooleanField(default=False, verbose_name="É Colaborativa?", help_text="Se verdadeiro, outros usuários podem adicionar/remover itens (para listas pessoais).")
    collaborators = models.ManyToManyField(
        settings.AUTH_USER_MODEL, related_name='shopping_lists_collaborating', blank=True, verbose_name="Colaboradores da Lista", help_text="Usuários que podem colaborar nesta lista (se for colaborativa e pessoal)."
    )
    from_meal_plan = models.OneToOneField(
        MealPlan, on_delete=models.SET_NULL, null=True, blank=True, related_name='generated_shopping_list', verbose_name="Gerada de Plano de Refeição", help_text="Plano de refeição que gerou esta lista de compras (se houver)."
    )
    objects = GeneralContentManager()
    class Meta:
        ordering = ['name']
        verbose_name = "Lista de Compras"
        verbose_name_plural = "Listas de Compras"
        indexes = [
            models.Index(fields=['creator']),
            models.Index(fields=['group']),
            models.Index(fields=['is_collaborative']),
            models.Index(fields=['from_meal_plan']),
        ]
        constraints = [
            models.CheckConstraint(
                check=(
                    (Q(creator__isnull=False) & Q(group__isnull=True)) |
                    (Q(creator__isnull=True) & Q(group__isnull=False))
                ),
                name='shoppinglist_creator_or_group_owner',
            ),
        ]

    def __str__(self):
        if self.group:
            return f"Lista '{self.name}' do Grupo {self.group.name}"
        return f"Lista '{self.name}' por {self.creator.username if self.creator else 'N/A'}"

    def clean(self):
        super().clean()


class ShoppingListItem(OwnableMixin, models.Model):
    owner_field_name = 'shopping_list'
    shopping_list = models.ForeignKey(ShoppingList, on_delete=models.CASCADE, related_name='items_in_list', verbose_name="Lista de Compras")
    item_name = models.CharField(max_length=255, verbose_name="Nome do Item")
    quantity = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True, validators=[MinValueValidator(0)], verbose_name="Quantidade")
    unit = models.CharField(max_length=50, blank=True, default='', verbose_name="Unidade", help_text="Ex: 'kg', 'gramas', 'unidades', 'ml'.")
    is_checked = models.BooleanField(default=False, verbose_name="Comprado?", help_text="Indica se o item já foi comprado ou marcado.")
    notes = models.TextField(blank=True, default='', verbose_name="Notas", help_text="Notas adicionais sobre o item (ex: 'da marca X', 'apenas orgânico').")
    class Meta:
        ordering = ['item_name']
        verbose_name = "Item da Lista de Compras"
        verbose_name_plural = "Itens da Lista de Compras"
        indexes = [
            models.Index(fields=['shopping_list']),
            models.Index(fields=['is_checked']),
        ]

    def __str__(self):
        status = " (Comprado)" if self.is_checked else ""
        qty_unit = f"{self.quantity or ''} {self.unit or ''}".strip()
        return f"{self.item_name} {qty_unit} na lista '{self.shopping_list.name}'{status}"

    def get_owner(self):
        return self.shopping_list.owner


class GroupEvent(OwnableMixin, models.Model):
    owner_field_name = 'creator'
    group = models.ForeignKey(Grupo, on_delete=models.CASCADE, related_name='group_events', verbose_name="Grupo")
    title = models.CharField(max_length=255, verbose_name="Título do Evento")
    description = models.TextField(blank=True, default='', verbose_name="Descrição do Evento")
    start_time = models.DateTimeField(verbose_name="Hora de Início")
    end_time = models.DateTimeField(verbose_name="Hora de Término")
    location = models.CharField(max_length=255, blank=True, default='', verbose_name="Local (URL ou Endereço Físico)", help_text="Endereço físico ou link para a reunião online.")
    creator = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='events_created', verbose_name="Criador do Evento", help_text="Usuário que criou este evento.")
    participants = models.ManyToManyField(settings.AUTH_USER_MODEL, related_name='events_participated', blank=True, verbose_name="Participantes", help_text="Usuários confirmados para participar deste evento.")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Criado Em")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Atualizado Em")
    event_point = gis_models.PointField(srid=4326, null=True, blank=True, verbose_name="Localização do Evento (Latitude, Longitude)",
                                            help_text="Coordenadas geográficas exatas do local do evento.")
    objects = GeneralContentManager()
    class Meta:
        ordering = ['start_time']
        verbose_name = "Evento de Grupo"
        verbose_name_plural = "Eventos de Grupo"
        indexes = [
            models.Index(fields=['group', 'start_time']),
            models.Index(fields=['creator']),
            gis_models.Index(fields=['event_point']),
        ]
        constraints = [
            models.CheckConstraint(
                check=Q(start_time__lte=F('end_time')),
                name='event_start_lte_end_time',
            ),
        ]

    def __str__(self):
        return f"Evento '{self.title}' em '{self.group.name}'"

    def clean(self):
        super().clean()
        if self.start_time and self.end_time and self.start_time >= self.end_time:
            raise ValidationError({'end_time': "A hora de término deve ser posterior à hora de início."})

        if self.pk is None and self.start_time and self.start_time < timezone.now():
            raise ValidationError({'start_time': "A hora de início de um novo evento não pode ser no passado."})

        if self.event_point is not None and not isinstance(self.event_point, GEOSGeometry):
            raise ValidationError({'event_point': 'Localização do evento deve ser um ponto GEOSGeometry válido.'})


class GroupInviteLink(OwnableMixin, models.Model):
    owner_field_name = 'created_by'
    group = models.ForeignKey(Grupo, on_delete=models.CASCADE, related_name='invite_links', verbose_name="Grupo")
    code = models.CharField(max_length=64, unique=True, default=uuid.uuid4, verbose_name="Código do Convite")
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='invite_links_created', verbose_name="Criado Por")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Criado Em")
    expires_at = models.DateTimeField(null=True, blank=True, verbose_name="Expira Em", help_text="Data e hora em que o link de convite expira.")
    max_uses = models.PositiveIntegerField(null=True, blank=True, verbose_name="Usos Máximos", help_text="Número máximo de vezes que este link pode ser usado.")
    current_uses = models.PositiveIntegerField(default=0, verbose_name="Usos Atuais")
    is_active = models.BooleanField(default=True, verbose_name="Está Ativo?", help_text="Indica se o link está ativo e pode ser usado.")
    objects = GeneralContentManager()
    class Meta:
        ordering = ['-created_at']
        verbose_name = "Link de Convite de Grupo"
        verbose_name_plural = "Links de Convite de Grupo"
        indexes = [
            models.Index(fields=['group', 'code']),
            models.Index(fields=['created_by']),
            models.Index(fields=['is_active', 'expires_at']),
        ]

    def __str__(self):
        return f"Convite para '{self.group.name}' ({self.code[:8]}...)"

    def is_valid(self):
        if not self.is_active:
            return False
        if self.expires_at and timezone.now() > self.expires_at:
            if self.is_active:
                self.is_active = False
                self.save(update_fields=['is_active'])
            return False
        if self.max_uses and self.current_uses >= self.max_uses:
            if self.is_active:
                self.is_active = False
                self.save(update_fields=['is_active'])
            return False
        return True

    def increment_uses(self):
        self.current_uses = F('current_uses') + 1
        self.save(update_fields=['current_uses'])
        self.refresh_from_db()

        if self.max_uses is not None and self.current_uses >= self.max_uses:
            self.is_active = False
        if self.expires_at and timezone.now() > self.expires_at:
            self.is_active = False

        if not self.is_active:
            self.save(update_fields=['is_active'])


class PantryItem(OwnableMixin, models.Model):
    owner_field_name = 'user'
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='pantry_items', verbose_name="Usuário")
    name = models.CharField(max_length=255, verbose_name="Nome do Ingrediente")
    quantity = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True, validators=[MinValueValidator(0)], verbose_name="Quantidade")
    unit = models.CharField(max_length=50, blank=True, default='', verbose_name="Unidade", help_text="Ex: 'kg', 'gramas', 'unidades', 'ml'.")
    expiration_date = models.DateField(null=True, blank=True, verbose_name="Data de Validade")
    is_perishable = models.BooleanField(default=False, verbose_name="É Perecível?", help_text="Indica se o item é perecível e precisa de atenção com a validade.")
    added_at = models.DateTimeField(auto_now_add=True, verbose_name="Adicionado Em")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Atualizado Em")
    objects = GeneralContentManager()
    class Meta:
        ordering = ['expiration_date', 'name']
        verbose_name = "Item da Despensa"
        verbose_name_plural = "Itens da Despensa"
        indexes = [
            models.Index(fields=['user']),
            models.Index(fields=['name']),
            models.Index(fields=['expiration_date']),
        ]
        constraints = [
            UniqueConstraint(fields=['user', 'name'], name='unique_pantry_item_for_user')
        ]

    def __str__(self):
        qty_unit = f"{self.quantity or ''} {self.unit or ''}".strip()
        return f"{self.name} {qty_unit} ({self.user.username})"

    def clean(self):
        super().clean()
        if self.quantity is not None and self.quantity <= 0:
            raise ValidationError({'quantity': 'A quantidade deve ser maior que zero.'})

        if self.expiration_date and self.expiration_date < timezone.now().date():
            logger.warning(f"PantryItemSerializer: Item '{self.name}' do usuário {self.user.username} (ID: {self.pk if self.pk else 'novo'}) está com data de validade no passado: {self.expiration_date}.")

class LocalVendor(OwnableMixin, models.Model):
    owner_field_name = 'user'
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='local_vendor_profile',
        verbose_name="Usuário Proprietário"
    )
    name = models.CharField(max_length=255, verbose_name="Nome do Vendedor/Marca")
    description = models.TextField(blank=True, verbose_name="Sobre o Vendedor")
    logo = models.ImageField(upload_to='vendor_logos/', blank=True, null=True, verbose_name="Logótipo")
    phone_number = models.CharField(max_length=20, blank=True, verbose_name="Número de Telefone")
    location = gis_models.PointField(srid=4326, null=True, blank=True, verbose_name="Localização do Ponto de Venda")
    address = models.CharField(max_length=255, blank=True, verbose_name="Endereço Físico")
    is_active = models.BooleanField(default=False, verbose_name="Ativo no Mercado")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    # Adicione campos para o ranking de confiança
    trust_score = models.FloatField(default=0.0, verbose_name="Pontuação de Confiança")
    is_verified = models.BooleanField(default=False, verbose_name="Vendedor Verificado")

    objects = GeneralContentManager()
    class Meta:
        verbose_name = "Vendedor Local"
        verbose_name_plural = "Vendedores Locais"
        ordering = ['name']

    def __str__(self):
        return f"{self.name}"

class VendorProduct(OwnableMixin, models.Model):
    owner_field_name = 'vendor'
    vendor = models.ForeignKey(
        LocalVendor,
        on_delete=models.CASCADE,
        related_name='products',
        verbose_name="Vendedor"
    )
    name = models.CharField(max_length=255, verbose_name="Nome do Produto")
    description = models.TextField(blank=True, verbose_name="Descrição do Produto")
    image = models.ImageField(upload_to='product_images/', blank=True, null=True, verbose_name="Imagem do Produto")
    
    price = models.DecimalField(max_digits=10, decimal_places=2, verbose_name="Preço")
    sale_price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True, verbose_name="Preço Promocional")
    stock = models.PositiveIntegerField(default=1, null=True, blank=True, verbose_name="Estoque")
    tags = models.JSONField(default=list, blank=True, verbose_name="Tags/Etiquetas")
    origin = models.CharField(max_length=150, blank=True, verbose_name="Origem/Região")

    unit = models.CharField(max_length=50, verbose_name="Unidade", help_text="Ex: Kg, Molho, Garrafa, Unidade")
    category = models.CharField(max_length=100, blank=True, verbose_name="Categoria", help_text="Ex: Vegetais, Frutas, Conservas, Pão")
    is_available = models.BooleanField(default=True, verbose_name="Disponível para Venda")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    # Adicione campos de avaliação de produto
    average_rating = models.FloatField(null=True, blank=True, verbose_name="Média de Avaliações")
    total_reviews = models.PositiveIntegerField(default=0, verbose_name="Total de Avaliações")

    objects = GeneralContentManager()
    
    class Meta:
        verbose_name = "Produto de Vendedor"
        verbose_name_plural = "Produtos de Vendedores"
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.name} por {self.vendor.name}"

class AvaliacaoProduto(OwnableMixin, models.Model):
    owner_field_name = 'user'
    RATING_CHOICES = [
        (1, '1 Estrela'), (2, '2 Estrelas'), (3, '3 Estrelas'), (4, '4 Estrelas'), (5, '5 Estrelas'),
    ]

    produto = models.ForeignKey(VendorProduct, on_delete=models.CASCADE, related_name='avaliacoes', verbose_name="Produto")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='avaliacoes_produtos_feitas', verbose_name="Usuário")
    rating = models.IntegerField(choices=RATING_CHOICES, validators=[MinValueValidator(1), MaxValueValidator(5)], verbose_name="Avaliação (estrelas)")
    comment = models.TextField(blank=True, default='', verbose_name="Comentário")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Criado Em")

    class Meta:
        constraints = [
            UniqueConstraint(fields=['produto', 'user'], name='unique_product_rating')
        ]
        ordering = ['-created_at']
        verbose_name = "Avaliação de Produto"
        verbose_name_plural = "Avaliações de Produtos"

    def __str__(self):
        return f"Avaliação de {self.user.username} para {self.produto.name}: {self.rating} estrelas"
        
# MELHORIA: Adicione este sinal no final do ficheiro
@receiver(post_save, sender=settings.AUTH_USER_MODEL)
def create_user_profile(sender, instance, created, **kwargs):
    """
    Cria automaticamente um PerfilUsuario para cada novo CustomUser.
    Esta é a abordagem mais robusta para garantir que todos os utilizadores tenham um perfil.
    """
    if created:
        PerfilUsuario.objects.create(user=instance)
        logger.info(f"Perfil de utilizador criado automaticamente para {instance.username}.")
# saborconecta_project/saborconecta_backend/receitas/models.py

class Order(models.Model):
    STATUS_CHOICES = [
        ('PENDING_PAYMENT', 'Aguardando Pagamento'),
        ('PROCESSING', 'Em Processamento'),
        ('SHIPPED', 'Enviado'),
        ('DELIVERED', 'Entregue'),
        ('CANCELLED', 'Cancelado'),
    ]
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='orders')
    total_cents = models.BigIntegerField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING_PAYMENT')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Pedido #{self.id} por {self.user.username}"

class OrderItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name='items')
    product = models.ForeignKey(VendorProduct, on_delete=models.SET_NULL, null=True)
    vendor = models.ForeignKey(LocalVendor, on_delete=models.CASCADE)
    quantity = models.PositiveIntegerField(default=1)
    price_per_unit_cents = models.BigIntegerField()

    def __str__(self):
        return f"{self.quantity}x {self.product.name} no Pedido #{self.order.id}"



   # ... (código anterior do models.py)

# =============================================================================
# Modelos de Conquistas e Gamificação (Adicionados)
# =============================================================================

class Badge(models.Model):
    """
    Representa um badge/conquista que um usuário pode ganhar.
    """
    name = models.CharField(max_length=100, unique=True, verbose_name="Nome")
    description = models.TextField(verbose_name="Descrição")
    icon = models.ImageField(upload_to='badges_icons/', blank=True, null=True, verbose_name="Ícone")
    is_active = models.BooleanField(default=True, verbose_name="Ativo?")

    def __str__(self):
        return self.name

class UserBadge(models.Model):
    """
    Associação entre um usuário e um badge que ele conquistou.
    """
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='badges')
    badge = models.ForeignKey(Badge, on_delete=models.CASCADE)
    earned_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('user', 'badge')
        ordering = ['-earned_at']
        verbose_name = "Conquista de Usuário"
        verbose_name_plural = "Conquistas de Usuários"
    
    def __str__(self):
        return f"{self.user.username} - {self.badge.name}"

class CheckIn(models.Model):
    """
    Representa o check-in de um usuário em um estabelecimento.
    """
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='check_ins')
    establishment = models.ForeignKey(Estabelecimento, on_delete=models.CASCADE, related_name='check_ins')
    location = gis_models.PointField(srid=4326, verbose_name="Localização do Check-in")
    created_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        ordering = ['-created_at']
        verbose_name = "Check-in"
        verbose_name_plural = "Check-ins"

    def __str__(self):
        return f"Check-in de {self.user.username} em {self.establishment.name}"

# =============================================================================
# Modelos de Fidelidade (Adicionados)
# =============================================================================

class FidelityProgram(models.Model):
    """
    Define as regras de um programa de fidelidade para um vendedor.
    """
    vendor = models.OneToOneField(LocalVendor, on_delete=models.CASCADE, related_name='fidelity_program')
    title = models.CharField(max_length=255, verbose_name="Título do Programa")
    description = models.TextField(blank=True, default="", verbose_name="Descrição")
    points_per_aoa = models.DecimalField(
        max_digits=5, decimal_places=2, default=1.0, verbose_name="Pontos por 1 Kz gasto"
    )
    is_active = models.BooleanField(default=True, verbose_name="Ativo?")

    def __str__(self):
        return f"Programa de Fidelidade de {self.vendor.name}"

class UserFidelityPoints(models.Model):
    """
    Armazena os pontos de fidelidade que um usuário tem com um vendedor.
    """
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='fidelity_points')
    vendor = models.ForeignKey(LocalVendor, on_delete=models.CASCADE)
    points = models.DecimalField(max_digits=10, decimal_places=2, default=0.0)
    
    class Meta:
        unique_together = ('user', 'vendor')
        verbose_name = "Pontos de Fidelidade"
        verbose_name_plural = "Pontos de Fidelidade"
    
    def __str__(self):
        return f"{self.user.username} tem {self.points} pontos com {self.vendor.name}"

