# saborconecta_project/saborconecta_backend/receitas/admin.py

from django.contrib import admin
from django.db import transaction
from django.utils import timezone
from django.contrib.contenttypes.models import ContentType
from django.utils.html import format_html
from django.urls import reverse
from django.db.models import Count
from .models import LocalVendor, VendorProduct
# --- INÍCIO DA CORREÇÃO ---
from django.contrib.admin import SimpleListFilter
# --- FIM DA CORREÇÃO --
from .models import (
    Receita, PerfilUsuario, Publicacao, Adoro, Comentario, Seguir,
    ImagemPost, Grupo, Conversa, Mensagem, Notificacao, ReacaoCulinaria,
    Estabelecimento, AvaliacaoEstabelecimento, Favorito,
    GroupMember, GroupMembershipRequest,
    ReceitaStep, RecipeCollection, RecipeCollectionItem,
    Contest, ContestSubmission, ContestVote, ContestPrize, 
    MealPlan, MealPlanRecipe, ShoppingList, ShoppingListItem,
    GroupEvent, GroupInviteLink,
    MenuItem, Promotion, RecipeInteraction, PantryItem,
    Wallet, Transaction, Order, OrderItem
)

# =============================================================================
# Mixins para Admin (sem alterações)
# =============================================================================

# --- INÍCIO DA CORREÇÃO ---
# Classe de Filtro Personalizada para o tipo de ator
class ActorContentTypeFilter(SimpleListFilter):
    title = 'Tipo de Ator'  # Título que aparecerá no painel de filtros
    parameter_name = 'actor_type'  # Parâmetro na URL

    def lookups(self, request, model_admin):
        """
        Retorna as opções de filtro.
        """
        # Modelos que podem ser "atores"
        actor_models = [CustomUser, Estabelecimento]
        content_types = ContentType.objects.get_for_models(*actor_models)
        return [
            (ct.id, f"{ct.app_label.capitalize()} | {ct.model.capitalize()}")
            for ct in content_types.values()
        ]

    def queryset(self, request, queryset):
        """
        Aplica o filtro ao queryset.
        """
        if self.value():
            return queryset.filter(actor_content_type_id=self.value())
        return queryset

class CommonInfoAdminMixin:
    def get_readonly_fields(self, request, obj=None):
        fields = list(super().get_readonly_fields(request, obj))
        if hasattr(self.model, 'created_at') and 'created_at' not in fields:
            fields.append('created_at')
        if hasattr(self.model, 'updated_at') and 'updated_at' not in fields:
            fields.append('updated_at')
        return fields

class ContentDisplayAdminMixin:
    def image_display(self, obj):
        image_field = None
        if hasattr(obj, 'imagem') and obj.imagem:
            image_field = obj.imagem
        elif hasattr(obj, 'image') and obj.image:
            image_field = obj.image
        elif hasattr(obj, 'photo') and obj.photo:
            image_field = obj.photo
        elif hasattr(obj, 'imagens') and obj.imagens.exists():
            first_image = obj.imagens.first()
            if first_image and first_image.imagem:
                image_field = first_image.imagem
        if image_field:
            return format_html('<img src="{}" width="100" height="auto" style="object-fit: contain; max-height: 100px;"/>', image_field.url)
        return "Sem Imagem"
    image_display.short_description = "Imagem"

    def video_display(self, obj):
        video_field = None
        if hasattr(obj, 'video') and obj.video:
            video_field = obj.video
        elif hasattr(obj, 'video_url') and obj.video_url:
            video_field = obj.video_url
        if video_field:
            return format_html('<video width="100" height="auto" controls style="max-height: 100px;"><source src="{}" type="video/mp4"></video>', video_field.url if hasattr(video_field, 'url') else video_field)
        return "Sem Vídeo"
    video_display.short_description = "Vídeo"

class ModerationAdminMixin:
    def get_list_display(self, request):
        return super().get_list_display(request) + ('is_hidden_by_moderator', 'moderated_by', 'moderated_at')
    def get_readonly_fields(self, request, obj=None):
        fields = list(super().get_readonly_fields(request, obj))
        if obj and obj.is_hidden_by_moderator and not request.user.is_superuser:
            fields.extend(['is_hidden_by_moderator', 'moderated_by', 'moderation_reason', 'moderated_at'])
        return fields
    def moderation_action(self, request, queryset, action_type):
        updated_count = 0
        for obj in queryset:
            owner = getattr(obj, 'owner', None)
            if action_type == 'hide' and not obj.is_hidden_by_moderator:
                obj.is_hidden_by_moderator = True
                obj.moderated_by = request.user
                obj.moderation_reason = f"Ocultado via ação do admin por {request.user.username}"
                obj.moderated_at = timezone.now()
                obj.save(update_fields=['is_hidden_by_moderator', 'moderated_by', 'moderation_reason', 'moderated_at'])
                updated_count += 1
                if owner and owner != request.user:
                    Notificacao.objects.create(user=owner, sender=request.user, type='content_moderated', content_type=ContentType.objects.get_for_model(obj), object_id=obj.pk, text=f"Seu conteúdo '{obj}' foi ocultado por moderação.")
            elif action_type == 'restore' and obj.is_hidden_by_moderator:
                obj.is_hidden_by_moderator = False
                obj.moderated_by = None 
                obj.moderation_reason = ''
                obj.moderated_at = None
                obj.save(update_fields=['is_hidden_by_moderator', 'moderated_by', 'moderation_reason', 'moderated_at'])
                updated_count += 1
                if owner and owner != request.user:
                    Notificacao.objects.create(user=owner, sender=request.user, type='content_restored', content_type=ContentType.objects.get_for_model(obj), object_id=obj.pk, text=f"Seu conteúdo '{obj}' foi restaurado por moderação.")
        self.message_user(request, f"{updated_count} itens foram {action_type}s com sucesso.")
    def hide_content(self, request, queryset):
        self.moderation_action(request, queryset, 'hide')
    hide_content.short_description = "Ocultar Conteúdo Selecionado (Moderação)"
    hide_content.allowed_permissions = ('change',)
    def restore_content(self, request, queryset):
        self.moderation_action(request, queryset, 'restore')
    restore_content.short_description = "Restaurar Conteúdo Selecionado"
    restore_content.allowed_permissions = ('change',)

# =============================================================================
# Inline Admin Classes (sem alterações)
# =============================================================================
class ImagemPostInline(admin.TabularInline):
    model = ImagemPost
    extra = 1
    fields = ('imagem', 'ordem')
    readonly_fields = ('image_preview',)
    def image_preview(self, obj):
        return format_html('<img src="{}" width="100" height="auto" style="object-fit: contain; max-height: 100px;"/>', obj.imagem.url) if obj.imagem else "Sem Imagem"
    image_preview.short_description = "Pré-visualização"

class ReceitaStepInline(admin.TabularInline):
    model = ReceitaStep
    extra = 1
    fields = ('order', 'description', 'image', 'video')
    readonly_fields = ('image_preview', 'video_preview',)
    def image_preview(self, obj):
        return format_html('<img src="{}" width="100" height="auto" style="object-fit: contain; max-height: 100px;"/>', obj.image.url) if obj.image else "Sem Imagem"
    image_preview.short_description = "Pré-visualização Imagem"
    def video_preview(self, obj):
        if obj.video:
            return format_html('<video width="100" height="auto" controls style="max-height: 100px;"><source src="{}" type="video/mp4"></video>', obj.video.url)
        return "Sem Vídeo"
    video_preview.short_description = "Pré-visualização Vídeo"

class GroupMemberInline(admin.TabularInline):
    model = GroupMember
    extra = 1
    fields = ('user', 'role', 'joined_at')
    readonly_fields = ('joined_at',)
    raw_id_fields = ('user',)

class MenuItemInline(admin.TabularInline):
    model = MenuItem
    extra = 1
    fields = ('name', 'description', 'price', 'category', 'image')
    readonly_fields = ('image_display',)
    def image_display(self, obj):
        return format_html('<img src="{}" width="60" height="auto" style="object-fit: contain; max-height: 60px;"/>', obj.image.url) if obj.image else "Sem Imagem"
    image_display.short_description = "Imagem"

class PromotionInline(admin.TabularInline):
    model = Promotion
    extra = 1
    fields = ('title', 'description', 'start_date', 'end_date', 'discount_percentage', 'fixed_discount', 'image')
    readonly_fields = ('image_display',)
    def image_display(self, obj):
        return format_html('<img src="{}" width="60" height="auto" style="object-fit: contain; max-height: 60px;"/>', obj.image.url) if obj.image else "Sem Imagem"
    image_display.short_description = "Imagem"

class RecipeCollectionItemInline(admin.TabularInline):
    model = RecipeCollectionItem
    extra = 1
    fields = ('recipe', 'added_by', 'added_at')
    raw_id_fields = ('recipe', 'added_by',)
    readonly_fields = ('added_at',)

class MealPlanRecipeInline(admin.TabularInline):
    model = MealPlanRecipe
    extra = 1
    fields = ('recipe', 'day_of_week', 'meal_type', 'notes')
    raw_id_fields = ('recipe',)

class ShoppingListItemInline(admin.TabularInline):
    model = ShoppingListItem
    extra = 1
    fields = ('item_name', 'quantity', 'unit', 'is_checked', 'notes')

class ContestPrizeInline(admin.TabularInline):
    model = ContestPrize
    extra = 1 
    fields = ('title', 'description', 'value', 'establishment_partner', 'image')
    raw_id_fields = ('establishment_partner',)
    readonly_fields = ('image_preview',)
    def image_preview(self, obj):
        return format_html('<img src="{}" width="100" height="auto" style="object-fit: contain; max-height: 100px;"/>', obj.image.url) if obj.image else "Sem Imagem"
    image_preview.short_description = "Pré-visualização Imagem"


# =============================================================================
# Register Models in Admin
# =============================================================================

@admin.register(Receita)
class ReceitaAdmin(CommonInfoAdminMixin, ContentDisplayAdminMixin, ModerationAdminMixin, admin.ModelAdmin):
    list_display = ('titulo', 'autor', 'grupo', 'dificuldade', 'categoria', 'data_criacao', 'image_display', 'video_display', 'adoros_count_display', 'comentarios_count_display', 'is_hidden_by_moderator')
    list_filter = ('dificuldade', 'categoria', 'data_criacao', 'grupo', 'is_hidden_by_moderator')
    search_fields = ('titulo', 'descricao', 'ingredientes', 'autor__username', 'grupo__name')
    raw_id_fields = ('autor', 'grupo',)
    inlines = [ReceitaStepInline]
    actions = [ModerationAdminMixin.hide_content, ModerationAdminMixin.restore_content]
    def get_queryset(self, request):
        queryset = super().get_queryset(request)
        return queryset.annotate(_adoros_count=Count('adoros_genericos', distinct=True), _comentarios_count=Count('comentarios_genericos', distinct=True))
    def adoros_count_display(self, obj):
        return obj._adoros_count
    adoros_count_display.short_description = "Adoros"
    adoros_count_display.admin_order_field = '_adoros_count'
    def comentarios_count_display(self, obj):
        return obj._comentarios_count
    comentarios_count_display.short_description = "Comentários"
    comentarios_count_display.admin_order_field = '_comentarios_count'

@admin.register(PerfilUsuario)
class PerfilUsuarioAdmin(admin.ModelAdmin):
    list_display = ('user','pais', 'cidade', 'sexo', 'data_aniversario', 'is_verified_chef', 'prato_preferido', 'nivel_cozinha', 'melhores_habilidades')
    list_filter = ('is_verified_chef', 'sexo', 'pais', 'nivel_cozinha', 'melhores_habilidades', 'is_vegan')
    search_fields = ('user__username', 'user__first_name', 'user__last_name', 'prato_preferido', 'cidade')
    raw_id_fields = ('user',) 

@admin.register(Publicacao)
class PublicacaoAdmin(CommonInfoAdminMixin, ContentDisplayAdminMixin, ModerationAdminMixin, admin.ModelAdmin):
    list_display = ('texto', 'autor', 'estabelecimento', 'grupo', 'data_publicacao', 'video_display', 'image_display', 'adoros_count_display', 'comentarios_count_display', 'is_hidden_by_moderator')
    list_filter = ('data_publicacao', 'estabelecimento', 'grupo', 'video_type', 'is_hidden_by_moderator')
    search_fields = ('texto', 'autor__username', 'estabelecimento__name', 'grupo__name')
    raw_id_fields = ('autor', 'estabelecimento', 'grupo')
    filter_horizontal = ('tagged_users',) 
    inlines = [ImagemPostInline]
    actions = [ModerationAdminMixin.hide_content, ModerationAdminMixin.restore_content]
    def get_queryset(self, request):
        queryset = super().get_queryset(request)
        return queryset.annotate(_adoros_count=Count('adoros_genericos', distinct=True), _comentarios_count=Count('comentarios_genericos', distinct=True))
    def adoros_count_display(self, obj):
        return obj._adoros_count
    adoros_count_display.short_description = "Adoros"
    adoros_count_display.admin_order_field = '_adoros_count'
    def comentarios_count_display(self, obj):
        return obj._comentarios_count
    comentarios_count_display.short_description = "Comentários"
    comentarios_count_display.admin_order_field = '_comentarios_count'

# --- INÍCIO DA CORREÇÃO ---

@admin.register(Adoro)
class AdoroAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    """Admin para o modelo Adoro (Likes)."""
    list_display = ('display_actor', 'content_object', 'data_criacao')
    # CORRIGIDO: Removido '__model' para usar o filtro padrão do ForeignKey.
    list_filter = ('actor_content_type', 'content_type', 'data_criacao')
    search_fields = ('actor_object_id',)
    
    def display_actor(self, obj):
        return str(obj.actor)
    display_actor.short_description = 'Ator'

@admin.register(Favorito)
class FavoritoAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('display_actor', 'content_object', 'data_criacao')
    list_filter = (ActorContentTypeFilter, 'content_type', 'data_criacao') # CORREÇÃO APLICADA
    search_fields = ('actor_object_id',)

    def display_actor(self, obj):
        return str(obj.actor)
    display_actor.short_description = 'Ator'

   
@admin.register(ReacaoCulinaria)
class ReacaoCulinariaAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('display_actor', 'content_object', 'tipo_reacao', 'criado_em')
    list_filter = ('tipo_reacao', 'criado_em', ActorContentTypeFilter) # CORREÇÃO APLICADA
    search_fields = ('actor_object_id',)

    def display_actor(self, obj):
        return str(obj.actor)
    display_actor.short_description = 'Ator'


@admin.register(Comentario)
class ComentarioAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    """Admin para o modelo Comentario."""
    # CORRIGIDO: Usa 'display_actor' em vez do campo inexistente 'utilizador'.
    list_display = ('texto', 'display_actor', 'content_object', 'parent_comment', 'data_criacao', 'adoros_count_display')
    # CORRIGIDO: Filtra pelo tipo de ator.
    list_filter = (ActorContentTypeFilter, 'content_type', 'data_criacao')
    # CORRIGIDO: Pesquisa pelo ID do ator.
    search_fields = ('texto', 'actor_object_id')
    # CORRIGIDO: Removido 'utilizador' de raw_id_fields.
    raw_id_fields = ('parent_comment',) 
    
    def get_queryset(self, request):
        queryset = super().get_queryset(request)
        return queryset.annotate(_adoros_count=Count('adoros_genericos', distinct=True))

    def adoros_count_display(self, obj):
        return obj._adoros_count
    adoros_count_display.short_description = "Adoros"
    adoros_count_display.admin_order_field = '_adoros_count'

    # CORRIGIDO: Adicionado método para exibir o ator.
    def display_actor(self, obj):
        return str(obj.actor)
    display_actor.short_description = 'Ator'
    
    
    
@admin.register(Seguir)
class SeguirAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('follower', 'followed', 'data_criacao')
    list_filter = ('data_criacao',)
    search_fields = ('follower_object_id', 'followed_object_id') # CORREÇÃO: Pesquisar pelos IDs
    # raw_id_fields = ('follower', 'followed',) # REMOVA ESTA LINHA

@admin.register(Mensagem)
class MensagemAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('remetente', 'conversa', 'texto', 'data_envio', 'lida', 'editada')
    list_filter = ('conversa', 'lida', 'editada', 'data_envio')
    search_fields = ('texto', 'remetente__username', 'conversa__group_obj__name')
    raw_id_fields = ('conversa', 'remetente',)

@admin.register(Conversa)
class ConversaAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('id', 'is_group', 'group_name_display', 'data_criacao', 'data_atualizacao', 'num_participantes_display', 'last_message_preview')
    list_filter = ('is_group', 'data_criacao', 'data_atualizacao')
    search_fields = ('group_obj__name', 'participantes__username', 'mensagens__texto')
    filter_horizontal = ('participantes',)
    raw_id_fields = ('group_obj',) 
    def num_participantes_display(self, obj):
        return obj.participantes.count()
    num_participantes_display.short_description = "Participantes"
    def group_name_display(self, obj):
        return obj.group_obj.name if obj.is_group and obj.group_obj else "N/A" 
    group_name_display.short_description = "Nome do Grupo"
    def last_message_preview(self, obj):
        last_msg = obj.mensagens.order_by('-data_envio').first()
        return last_msg.texto[:50] + '...' if last_msg else "Nenhuma mensagem"
    last_message_preview.short_description = "Última Mensagem"

@admin.register(Grupo)
class GrupoAdmin(CommonInfoAdminMixin, ContentDisplayAdminMixin, admin.ModelAdmin):
    list_display = ('name', 'creator', 'tipo_grupo', 'is_private', 'created_at', 'members_count_display', 'photo_display', 'cover_photo_display')
    list_filter = ('tipo_grupo', 'is_private', 'created_at')
    search_fields = ('name', 'description', 'creator__username')
    raw_id_fields = ('creator',)
    inlines = [GroupMemberInline] 
    fieldsets = (
        (None, {'fields': ('name', 'description', 'rules', 'photo', 'cover_photo', 'tipo_grupo', 'is_private', 'creator')}),
        ('Informações Adicionais', {'fields': ('created_at', 'updated_at'), 'classes': ('collapse',)}),
    )
    readonly_fields = ('created_at', 'updated_at', 'creator', 'photo_display', 'cover_photo_display')
    def members_count_display(self, obj):
        return obj.group_members.count() 
    members_count_display.short_description = "Membros"
    def photo_display(self, obj):
        return self.image_display(obj.photo) if obj.photo else "Sem Foto"
    photo_display.short_description = "Foto de Perfil"
    def cover_photo_display(self, obj):
        return self.image_display(obj.cover_photo) if obj.cover_photo else "Sem Capa"
    cover_photo_display.short_description = "Foto de Capa"

@admin.register(GroupMember)
class GroupMemberAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('group', 'user', 'role', 'joined_at')
    list_filter = ('group', 'role')
    search_fields = ('group__name', 'user__username')
    raw_id_fields = ('group', 'user',)
    actions = ['make_admin', 'make_member']
    def make_admin(self, request, queryset):
        updated_count = 0
        for member in queryset:
            if member.role == 'creator':
                self.message_user(request, f"Não é possível alterar o papel do criador {member.user.username}.", level='warning')
                continue
            if member.group.creator == request.user or request.user.is_superuser: 
                member.role = 'admin'
                member.save(update_fields=['role'])
                updated_count += 1
                self.message_user(request, f"{member.user.username} agora é Administrador em {member.group.name}.")
                Notificacao.objects.create(user=member.user, sender=request.user, type='group_admin_change', content_type=ContentType.objects.get_for_model(member.group), object_id=member.group.id, text=f"Seu papel no grupo '{member.group.name}' foi alterado para 'Administrador'.")
            else:
                self.message_user(request, f"Você não tem permissão para tornar {member.user.username} administrador em {member.group.name}.", level='error')
        if updated_count > 0:
            self.message_user(request, f"{updated_count} membro(s) tornado(s) administrador(es) com sucesso.", level='success')
    make_admin.short_description = "Tornar Administrador"
    make_admin.allowed_permissions = ('change',)
    def make_member(self, request, queryset):
        updated_count = 0
        for member in queryset:
            if member.role == 'creator':
                self.message_user(request, f"Não é possível alterar o papel do criador {member.user.username}.", level='warning')
                continue
            if member.group.creator == request.user or request.user.is_superuser: 
                if member.role == 'admin' and member.group.creator != request.user and not request.user.is_superuser:
                    self.message_user(request, f"Um administrador ({request.user.username}) não pode rebaixar outro administrador ({member.user.username}). Apenas o criador pode.", level='error')
                    continue
                member.role = 'member'
                member.save(update_fields=['role'])
                updated_count += 1
                self.message_user(request, f"{member.user.username} agora é Membro em {member.group.name}.")
                Notificacao.objects.create(user=member.user, sender=request.user, type='group_admin_change', content_type=ContentType.objects.get_for_model(member.group), object_id=member.group.id, text=f"Seu papel no grupo '{member.group.name}' foi alterado para 'Membro'.")
            else:
                self.message_user(request, f"Você não tem permissão para rebaixar {member.user.username} para membro em {member.group.name}.", level='error')
        if updated_count > 0:
            self.message_user(request, f"{updated_count} membro(s) rebaixado(s) com sucesso.", level='success')
    make_member.short_description = "Tornar Membro"
    make_member.allowed_permissions = ('change',)

@admin.register(GroupMembershipRequest)
class GroupMembershipRequestAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('group', 'user', 'created_at', 'is_approved', 'is_rejected', 'processed_by', 'processed_at')
    list_filter = ('group', 'is_approved', 'is_rejected', 'created_at')
    search_fields = ('group__name', 'user__username')
    raw_id_fields = ('group', 'user', 'processed_by',)
    actions = ['approve_requests', 'reject_requests']
    def approve_requests(self, request, queryset):
        updated_count = 0
        for req in queryset:
            if not req.is_approved and not req.is_rejected:
                with transaction.atomic():
                    req.is_approved = True
                    req.processed_by = request.user
                    req.processed_at = timezone.now()
                    req.save(update_fields=['is_approved', 'processed_by', 'processed_at'])
                    GroupMember.objects.get_or_create(group=req.group, user=req.user, defaults={'role': 'member'})
                    if hasattr(req.group, 'conversa_associada') and req.group.conversa_associada:
                        req.group.conversa_associada.participantes.add(req.user)
                        req.group.conversa_associada.data_atualizacao = timezone.now()
                        req.group.conversa_associada.save(update_fields=['data_atualizacao'])
                    Notificacao.objects.create(user=req.user, sender=request.user, type='group_request_approved', content_type=ContentType.objects.get_for_model(req.group), object_id=req.group.id, text=f"Sua solicitação para entrar no grupo '{req.group.name}' foi aprovada!")
                    updated_count += 1
        self.message_user(request, f"{updated_count} solicitações foram aprovadas com sucesso.", level='success')
    approve_requests.short_description = "Aprovar solicitações selecionadas"
    approve_requests.allowed_permissions = ('change',)
    def reject_requests(self, request, queryset):
        updated_count = 0
        for req in queryset:
            if not req.is_approved and not req.is_rejected:
                req.is_rejected = True
                req.processed_by = request.user
                req.processed_at = timezone.now()
                req.save(update_fields=['is_rejected', 'processed_by', 'processed_at'])
                Notificacao.objects.create(user=req.user, sender=request.user, type='group_request_rejected', content_type=ContentType.objects.get_for_model(req.group), object_id=req.group.id, text=f"Sua solicitação para entrar no grupo '{req.group.name}' foi rejeitada.")
                updated_count += 1
        self.message_user(request, f"{updated_count} solicitações foram rejeitadas com sucesso.", level='success')
    reject_requests.short_description = "Rejeitar solicitações selecionadas"
    reject_requests.allowed_permissions = ('change',)

@admin.register(Estabelecimento)
class EstabelecimentoAdmin(CommonInfoAdminMixin, ContentDisplayAdminMixin, admin.ModelAdmin):
    list_display = ('name', 'user', 'address', 'phone_number', 'is_fast_food', 'created_at', 'profile_picture_display', 'cover_photo_display')
    list_filter = ('is_fast_food', 'created_at')
    search_fields = ('name', 'description', 'address', 'user__username')
    raw_id_fields = ('user',) 
    readonly_fields = ('profile_picture_display', 'cover_photo_display') 
    inlines = [MenuItemInline, PromotionInline]
    def profile_picture_display(self, obj):
        return format_html('<img src="{}" width="100" height="auto" style="object-fit: contain; max-height: 100px;"/>', obj.profile_picture.url) if obj.profile_picture else "Sem Imagem"
    profile_picture_display.short_description = "Foto de Perfil"
    def cover_photo_display(self, obj):
        return format_html('<img src="{}" width="100" height="auto" style="object-fit: contain; max-height: 100px;"/>', obj.cover_photo.url) if obj.cover_photo else "Sem Imagem"
    cover_photo_display.short_description = "Foto de Capa"

@admin.register(AvaliacaoEstabelecimento)
class AvaliacaoEstabelecimentoAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('estabelecimento', 'user', 'rating', 'comment', 'created_at')
    list_filter = ('estabelecimento', 'rating', 'created_at')
    search_fields = ('comment', 'user__username', 'estabelecimento__name')
    raw_id_fields = ('estabelecimento', 'user',)

@admin.register(MenuItem)
class MenuItemAdmin(CommonInfoAdminMixin, ContentDisplayAdminMixin, admin.ModelAdmin):
    list_display = ('name', 'estabelecimento', 'price', 'category', 'image_display')
    list_filter = ('estabelecimento', 'category')
    search_fields = ('name', 'description', 'estabelecimento__name')
    raw_id_fields = ('estabelecimento',)

@admin.register(Promotion)
class PromotionAdmin(CommonInfoAdminMixin, ContentDisplayAdminMixin, admin.ModelAdmin):
    list_display = ('title', 'estabelecimento', 'start_date', 'end_date', 'discount_percentage', 'fixed_discount', 'image_display')
    list_filter = ('estabelecimento', 'start_date', 'end_date', 'discount_percentage')
    search_fields = ('title', 'description', 'estabelecimento__name')
    raw_id_fields = ('estabelecimento',)


@admin.register(RecipeCollection)
class RecipeCollectionAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('name', 'creator', 'group', 'is_collaborative', 'created_at', 'recipes_count_display')
    list_filter = ('is_collaborative', 'group')
    search_fields = ('name', 'description', 'creator__username', 'group__name')
    raw_id_fields = ('creator', 'group',)
    filter_horizontal = ('collaborators',)
    inlines = [RecipeCollectionItemInline]

    def get_queryset(self, request):
        queryset = super().get_queryset(request)
        return queryset.annotate(_recipes_count=Count('items', distinct=True))

    def recipes_count_display(self, obj):
        return obj._recipes_count
    recipes_count_display.short_description = "Nº Receitas"
    recipes_count_display.admin_order_field = '_recipes_count'

@admin.register(RecipeCollectionItem)
class RecipeCollectionItemAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('collection', 'recipe', 'added_by', 'added_at')
    list_filter = ('collection', 'added_at')
    search_fields = ('collection__name', 'recipe__titulo', 'added_by__username')
    raw_id_fields = ('collection', 'recipe', 'added_by',)

@admin.register(Contest)
class ContestAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('title', 'creator', 'group', 'status', 'start_date', 'end_date', 'submissions_count_display', 'winning_submission_display')
    list_filter = ('status', 'start_date', 'end_date', 'group')
    search_fields = ('title', 'description', 'creator__username', 'group__name')
    raw_id_fields = ('creator', 'group', 'winning_submission',)
    inlines = [ContestPrizeInline]
    actions = ['finalize_contest_action']
    def get_queryset(self, request):
        queryset = super().get_queryset(request)
        return queryset.annotate(_submissions_count=Count('submissions', distinct=True))
    def submissions_count_display(self, obj):
        return obj._submissions_count
    submissions_count_display.short_description = "Nº Submissões"
    submissions_count_display.admin_order_field = '_submissions_count'
    def winning_submission_display(self, obj):
        if obj.winning_submission:
            url = reverse('admin:%s_%s_change' % (obj.winning_submission._meta.app_label, obj.winning_submission._meta.model_name), args=[obj.winning_submission.id])
            return format_html('<a href="{}">{}</a>', url, obj.winning_submission)
        return "Nenhum"
    winning_submission_display.short_description = "Vencedor"
    def finalize_contest_action(self, request, queryset):
        if queryset.count() != 1:
            self.message_user(request, "Por favor, selecione apenas UM concurso para finalizar.", level='error')
            return
        contest = queryset.first()
        if contest.creator != request.user and not request.user.is_superuser:
            if contest.group:
                member = GroupMember.objects.filter(group=contest.group, user=request.user).first()
                if not member or member.role not in ['creator', 'admin']:
                    self.message_user(request, f"Você não tem permissão para finalizar o concurso '{contest.title}'. Apenas o criador ou admins do grupo podem.", level='error')
                    return
            else:
                 self.message_user(request, f"Você não tem permissão para finalizar o concurso '{contest.title}'. Apenas o criador ou superusuários podem.", level='error')
                 return
        if contest.status != 'active':
            self.message_user(request, f"O concurso '{contest.title}' não está ativo. Status atual: {contest.get_status_display()}.", level='error')
            return
        try:
            with transaction.atomic():
                submissions = ContestSubmission.objects.filter(contest=contest).annotate(votes_count=Count('votes', distinct=True)).order_by('-votes_count')
                winner_submission = submissions.first() if submissions.exists() else None
                contest.status = 'finished'
                contest.winning_submission = winner_submission
                contest.save(update_fields=['status', 'winning_submission'])
                ContentType_Contest = ContentType.objects.get_for_model(Contest)
                if winner_submission and winner_submission.user:
                    Notificacao.objects.create(user=winner_submission.user, sender=request.user, type='contest_won', content_type=ContentType_Contest, object_id=contest.id, text=f"Parabéns! Você venceu o concurso '{contest.title}'!")
                if contest.creator and contest.creator != (winner_submission.user if winner_submission else None):
                     Notificacao.objects.create(user=contest.creator, sender=request.user, type='contest_finalized', content_type=ContentType_Contest, object_id=contest.id, text=f"O concurso '{contest.title}' foi finalizado. O vencedor é {winner_submission.user.username if winner_submission else 'nenhum' }.")
                self.message_user(request, f"Concurso '{contest.title}' finalizado com sucesso. Vencedor: {winner_submission.user.username if winner_submission else 'Nenhum'}.", level='success')
        except Exception as e:
            self.message_user(request, f"Erro ao finalizar o concurso '{contest.title}': {e}", level='error')
    finalize_contest_action.short_description = "Finalizar Concurso e Selecionar Vencedor"
    finalize_contest_action.allowed_permissions = ('change',) 

@admin.register(ContestSubmission)
class ContestSubmissionAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('title', 'contest', 'user', 'submission_date', 'votes_count_display', 'content_object_display')
    list_filter = ('contest', 'submission_date', 'user')
    search_fields = ('title', 'description', 'contest__title', 'user__username')
    raw_id_fields = ('contest', 'user',)
    def get_queryset(self, request):
        queryset = super().get_queryset(request)
        return queryset.annotate(_votes_count=Count('votes', distinct=True))
    def votes_count_display(self, obj):
        return obj._votes_count
    votes_count_display.short_description = "Votos"
    votes_count_display.admin_order_field = '_votes_count'
    def content_object_display(self, obj):
        if obj.content_object:
            url = reverse('admin:%s_%s_change' % (obj.content_object._meta.app_label, obj.content_object._meta.model_name), args=[obj.content_object.id])
            return format_html('<a href="{}">{}</a>', url, obj.content_object)
        return "N/A"
    content_object_display.short_description = "Conteúdo Submetido"

@admin.register(ContestVote)
class ContestVoteAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('submission', 'user', 'vote_date')
    list_filter = ('submission__contest', 'vote_date')
    search_fields = ('submission__title', 'user__username')
    raw_id_fields = ('submission', 'user',)

@admin.register(ContestPrize) 
class ContestPrizeAdmin(CommonInfoAdminMixin, ContentDisplayAdminMixin, admin.ModelAdmin):
    list_display = ('title', 'contest', 'value', 'establishment_partner', 'image_display')
    list_filter = ('contest', 'establishment_partner')
    search_fields = ('title', 'description', 'contest__title', 'establishment_partner__name')
    raw_id_fields = ('contest', 'establishment_partner',)
    def image_display(self, obj):
        return super().image_display(obj)

@admin.register(MealPlan)
class MealPlanAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('name', 'creator', 'group', 'is_collaborative', 'created_at', 'recipes_count_display')
    list_filter = ('is_collaborative', 'group')
    search_fields = ('name', 'description', 'creator__username', 'group__name')
    raw_id_fields = ('creator', 'group',)
    filter_horizontal = ('collaborators',)
    inlines = [MealPlanRecipeInline]

    def get_queryset(self, request):
        queryset = super().get_queryset(request)
        return queryset.annotate(_recipes_count=Count('recipes_in_plan', distinct=True))

    def recipes_count_display(self, obj):
        return obj._recipes_count
    recipes_count_display.short_description = "Nº Receitas"
    recipes_count_display.admin_order_field = '_recipes_count'

@admin.register(MealPlanRecipe)
class MealPlanRecipeAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('meal_plan', 'recipe', 'day_of_week', 'meal_type', 'notes')
    list_filter = ('meal_plan', 'day_of_week', 'meal_type')
    search_fields = ('meal_plan__name', 'recipe__titulo')
    raw_id_fields = ('meal_plan', 'recipe',)

@admin.register(ShoppingList)
class ShoppingListAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('name', 'creator', 'group', 'is_collaborative', 'from_meal_plan', 'created_at', 'items_count_display')
    list_filter = ('is_collaborative', 'group', 'from_meal_plan')
    search_fields = ('name', 'description', 'creator__username', 'group__name')
    raw_id_fields = ('creator', 'group', 'from_meal_plan',)
    filter_horizontal = ('collaborators',) 
    inlines = [ShoppingListItemInline]
    def get_queryset(self, request):
        queryset = super().get_queryset(request)
        return queryset.annotate(_items_count=Count('items_in_list', distinct=True))
    def items_count_display(self, obj):
        return obj._items_count
    items_count_display.short_description = "Nº Itens"
    items_count_display.admin_order_field = '_items_count'

@admin.register(ShoppingListItem)
class ShoppingListItemAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('shopping_list', 'item_name', 'quantity', 'unit', 'is_checked')
    list_filter = ('shopping_list', 'is_checked')
    search_fields = ('item_name', 'shopping_list__name')
    raw_id_fields = ('shopping_list',)

@admin.register(GroupEvent)
class GroupEventAdmin(CommonInfoAdminMixin, admin.ModelAdmin): 
    list_display = ('title', 'group', 'creator', 'start_time', 'end_time', 'location_display', 'participants_count_display')
    list_filter = ('group', 'start_time', 'end_time', 'created_at')
    search_fields = ('title', 'description', 'location', 'group__name', 'creator__username')
    filter_horizontal = ('participants',)
    fields = ('group', 'title', 'description', 'start_time', 'end_time', 'location', 'creator', 'participants', 'created_at', 'updated_at')
    raw_id_fields = ('group', 'creator',) 
    def participants_count_display(self, obj):
        return obj.participants.count()
    participants_count_display.short_description = "Participantes"
    def location_display(self, obj):
        return obj.location if obj.location else "N/A"
    location_display.short_description = "Local"

@admin.register(LocalVendor)
class LocalVendorAdmin(admin.ModelAdmin):
    list_display = ('name', 'user', 'address', 'is_active', 'created_at')
    list_filter = ('is_active',)
    search_fields = ('name', 'user__username', 'address')
    raw_id_fields = ('user',)

@admin.register(VendorProduct)
class VendorProductAdmin(admin.ModelAdmin):
    list_display = ('name', 'vendor', 'price', 'unit', 'category', 'is_available')
    list_filter = ('vendor', 'category', 'is_available')
    search_fields = ('name', 'vendor__name')
    raw_id_fields = ('vendor',)

@admin.register(GroupInviteLink)
class GroupInviteLinkAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('group', 'code', 'created_by', 'expires_at', 'max_uses', 'current_uses', 'is_active', 'created_at')
    list_filter = ('group', 'is_active', 'created_at', 'expires_at')
    search_fields = ('code', 'group__name', 'created_by__username')
    readonly_fields = ('code', 'created_at', 'current_uses')
    raw_id_fields = ('group', 'created_by',)

@admin.register(Notificacao)
class NotificacaoAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('user', 'sender', 'type', 'content_object', 'read', 'created_at')
    list_filter = ('user', 'type', 'read', 'created_at')
    search_fields = ('user__username', 'sender__username', 'text', 'content_object__name')
    raw_id_fields = ('user', 'sender')

@admin.register(RecipeInteraction)
class RecipeInteractionAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('user', 'recipe', 'interaction_type', 'timestamp', 'value')
    list_filter = ('interaction_type', 'timestamp')
    search_fields = ('user__username', 'recipe__titulo')
    raw_id_fields = ('user', 'recipe',)

@admin.register(Wallet)
class WalletAdmin(admin.ModelAdmin):
    list_display = ('user', 'balance_cents', 'pending_cents', 'currency', 'updated_at')
    search_fields = ('user__username',)
    readonly_fields = ('created_at', 'updated_at')

class TransactionInline(admin.TabularInline):
    model = Transaction
    extra = 0
    readonly_fields = ('amount_cents', 'transaction_type', 'status', 'description', 'created_at')
    can_delete = False

@admin.register(Transaction)
class TransactionAdmin(admin.ModelAdmin):
    list_display = ('wallet', 'amount_cents', 'transaction_type', 'status', 'created_at')
    list_filter = ('transaction_type', 'status')
    search_fields = ('wallet__user__username', 'description')

class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    raw_id_fields = ('product', 'vendor')
    readonly_fields = ('product', 'vendor', 'quantity', 'price_per_unit_cents')
    can_delete = False

@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ('id', 'user', 'total_cents', 'status', 'created_at')
    list_filter = ('status', 'created_at')
    search_fields = ('user__username', 'id')
    readonly_fields = ('created_at', 'updated_at')
    inlines = [OrderItemInline]

@admin.register(PantryItem)
class PantryItemAdmin(CommonInfoAdminMixin, admin.ModelAdmin):
    list_display = ('user', 'name', 'quantity', 'unit', 'expiration_date', 'is_perishable')
    list_filter = ('is_perishable', 'expiration_date')
    search_fields = ('user__username', 'name')
    raw_id_fields = ('user',)