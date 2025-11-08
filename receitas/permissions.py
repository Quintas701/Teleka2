# saborconecta_project/saborconecta_backend/receitas/permissions.py

from rest_framework import permissions
from .models import GroupMember, Grupo # Importar Grupo
from django.db.models import Q # Importar Q para consultas complexas
from .models import GroupMember
class IsAuthorOrReadOnly(permissions.BasePermission):
    """
    Permissão personalizada para permitir que apenas o autor/criador/usuário associado de um objeto
    o edite ou apague. A leitura é permitida a todos.
    Esta permissão agora verifica a propriedade 'owner' (se disponível) ou atributos comuns de proprietário.
    """

    def has_object_permission(self, request, view, obj):
        # Permissões de leitura são permitidas para qualquer requisição GET, HEAD ou OPTIONS.
        if request.method in permissions.SAFE_METHODS:
            return True

        # Permissões de escrita só são permitidas para o autor/criador/usuário associado do objeto.
        # Prioriza a propriedade 'owner' definida nos modelos.
        if hasattr(obj, 'owner'):
            return obj.owner == request.user

        # Fallback para atributos comuns se 'owner' não estiver definido no modelo ou for None.
        # Idealmente, todos os modelos com proprietário teriam a propriedade 'owner'.
        if hasattr(obj, 'autor') and obj.autor == request.user: # Para Receita, Publicacao
            return True
        if hasattr(obj, 'user') and obj.user == request.user: # Para Estabelecimento, AvaliacaoEstabelecimento, ReacaoCulinaria
            return True
        if hasattr(obj, 'utilizador') and obj.utilizador == request.user: # Para Comentario, Adoro, Favorito
            return True
        if hasattr(obj, 'creator') and obj.creator == request.user: # Para Grupo
            return True

        # Se nenhuma das condições acima for atendida, o usuário não tem permissão de escrita.
        return False


class IsOwnerOrAdmin(permissions.BasePermission):
    """
    Permissão personalizada para permitir que apenas o proprietário do objeto
    ou um superusuário do sistema tenha acesso de escrita.
    """
    def has_permission(self, request, view):
        # Permissões de leitura são permitidas para qualquer requisição
        if request.method in permissions.SAFE_METHODS:
            return True
        # Permissões de escrita só são permitidas para usuários autenticados
        return request.user.is_authenticated
    
    def has_object_permission(self, request, view, obj):
        # Permissões de leitura são sempre permitidas
        if request.method in permissions.SAFE_METHODS:
            return True

        # Se o usuário for um superusuário, ele tem permissão total
        if request.user.is_superuser:
            return True

        # Verifica se o objeto tem um proprietário e se ele é o usuário autenticado
        # Assume que o objeto possui um campo 'user' ou 'owner' que aponta para o usuário.
        # Por exemplo, para o modelo CustomUser, obj.id === request.user.id
        if hasattr(obj, 'user') and obj.user == request.user:
            return True
        
        # Para o modelo CustomUser (que é o próprio objeto), a verificação é por ID
        if hasattr(obj, 'id') and obj.id == request.user.id:
            return True

        return False

class IsOwnerOrReadOnlyForBusiness(permissions.BasePermission):
    def has_permission(self, request, view):
        # leitura liberada; escrita precisa estar autenticado
        if request.method in permissions.SAFE_METHODS:
            return True
        return request.user and request.user.is_authenticated

    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            return True

        # ✅ Suporta objetos que pertencem a um vendor
        if hasattr(obj, 'vendor'):
            owner = getattr(obj.vendor, 'owner', None) or getattr(obj.vendor, 'user', None)
            return owner == request.user

        # compat: estabelecimentos, etc.
        if hasattr(obj, 'owner'):
            return obj.owner == request.user
        if hasattr(obj, 'user'):
            return obj.user == request.user
        return False

class IsGroupAdminOrCreator(permissions.BasePermission):
    """
    Permissão personalizada para permitir que apenas administradores ou criadores
    do grupo associado ao objeto (Receita/Publicacao) possam acessá-lo.
    """
    message = 'Você não tem permissão de administrador ou criador para esta ação no grupo.'

    def has_permission(self, request, view):
        # Permissão para criar um objeto no grupo já é verificada no serializer/view
        if view.action == 'create':
            return True # A criação será validada pelo serializer/view

        # Para outras ações (list, retrieve, update, destroy), o objeto já existe ou está sendo recuperado
        group_id = view.kwargs.get('group_id') # Assumes URL pattern like /groups/<int:group_id>/content/...

        if not group_id:
            # Se não há group_id na URL, esta permissão não se aplica diretamente
            return False # Ou True/False dependendo do contexto esperado

        try:
            group = Grupo.objects.get(id=group_id)
        except Grupo.DoesNotExist:
            return False

        member = GroupMember.objects.filter(group=group, user=request.user).first()
        if member and member.role in ['creator', 'admin']:
            return True
        return False

    def has_object_permission(self, request, view, obj):
        # Para ações em um objeto específico (retrieve, update, destroy)
        # Verifica se o objeto pertence ao grupo e se o usuário é admin/criador desse grupo
        if not hasattr(obj, 'grupo') or not obj.grupo:
            return False # Objeto não associado a um grupo

        group = obj.grupo
        member = GroupMember.objects.filter(group=group, user=request.user).first()
        if member and member.role in ['creator', 'admin']:
            return True
        return False

class IsAuthorOrGroupAdmin(IsAuthorOrReadOnly):
    """
    Combina IsAuthorOrReadOnly com a capacidade de admins de grupo moderarem.
    """
    def has_object_permission(self, request, view, obj):
        # Permissões de leitura são permitidas para qualquer requisição GET, HEAD ou OPTIONS.
        if request.method in permissions.SAFE_METHODS:
            return True

        # Se o usuário é o autor/proprietário original, ele tem permissão
        if super().has_object_permission(request, view, obj):
            return True

        # Se o objeto está associado a um grupo, verifica se o usuário é admin/criador desse grupo
        if hasattr(obj, 'grupo') and obj.grupo:
            member = GroupMember.objects.filter(group=obj.grupo, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                return True
        return False

class IsContentOwnerOrCollaborator(permissions.BasePermission):
    """
    Permissão personalizada para modelos que podem ser pessoais ou de grupo,
    e que suportam colaboração (ex: RecipeCollection, MealPlan, ShoppingList).
    Permite acesso de leitura a públicos (se aplicável), e escrita para:
    - O criador/proprietário do conteúdo (usuário ou criador do grupo).
    - Membros colaboradores do conteúdo (se for colaborativo e pessoal).
    - Administradores/Criadores do grupo ao qual o conteúdo está associado.
    """
    message = 'Você não tem permissão para realizar esta ação neste conteúdo colaborativo ou de grupo.'

    def has_object_permission(self, request, view, obj):
        # Permissões de leitura (GET, HEAD, OPTIONS) são permitidas:
        # 1. Se o objeto é público (se houver o campo 'is_public')
        # 2. Se o usuário logado é o criador/proprietário
        # 3. Se o usuário é um colaborador direto (se houver o campo 'members')
        # 4. Se o objeto pertence a um grupo, e o usuário é membro desse grupo (público ou privado)
        if request.method in permissions.SAFE_METHODS:
            # Verifica se é público
            if hasattr(obj, 'is_public') and obj.is_public:
                return True
            
            # Verifica se o usuário é o criador/proprietário (usa a propriedade 'owner' do modelo)
            if obj.owner == request.user:
                return True
            
            # Verifica se é um colaborador direto
            if hasattr(obj, 'members') and request.user.is_authenticated:
                if obj.members.filter(pk=request.user.pk).exists():
                    return True
            
            # Verifica se pertence a um grupo e o usuário é membro desse grupo
            if hasattr(obj, 'group') and obj.group and request.user.is_authenticated:
                return GroupMember.objects.filter(group=obj.group, user=request.user).exists()
            
            return False # Nenhuma permissão de leitura concedida
        
        # Para permissões de escrita (POST, PUT, PATCH, DELETE):
        # 1. O usuário logado deve ser o criador/proprietário
        # 2. OU o usuário deve ser um colaborador direto (se o objeto for colaborativo)
        # 3. OU o usuário deve ser um administrador/criador do grupo ao qual o objeto está associado.
        
        # Verifica se o usuário é o criador/proprietário
        if obj.owner == request.user:
            return True
        
        # Se for um objeto colaborativo (e não de grupo), permite colaboradores diretos
        if hasattr(obj, 'is_collaborative') and obj.is_collaborative and hasattr(obj, 'members') and obj.group is None and request.user.is_authenticated:
            if obj.members.filter(pk=request.user.pk).exists():
                return True
        
        # Se pertence a um grupo, permite admins/criadores do grupo
        if hasattr(obj, 'group') and obj.group and request.user.is_authenticated:
            member = GroupMember.objects.filter(group=obj.group, user=request.user).first()
            if member and member.role in ['creator', 'admin']:
                return True
        
        return False # Nenhuma permissão de escrita concedida
    
    
    


class IsMemberOrPublicReadOnly(permissions.BasePermission):
    """
    Permite acesso de leitura (retrieve) a grupos públicos para qualquer um,
    mas restringe o acesso a grupos privados apenas para membros.
    """
    def has_object_permission(self, request, view, obj):
        # O objeto `obj` aqui é a instância do Grupo.
        
        # Se o grupo não for privado, qualquer um pode vê-lo.
        if not obj.is_private:
            return True
        
        # Se for privado, permite o acesso apenas se o usuário estiver
        # autenticado e for membro do grupo.
        return request.user.is_authenticated and \
               GroupMember.objects.filter(group=obj, user=request.user).exists()