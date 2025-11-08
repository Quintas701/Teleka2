# saborconecta_project/saborconecta_backend/receitas/tests.py

from django.test import TestCase
from django.contrib.auth import get_user_model
from receitas.models import PerfilUsuario, Grupo, Publicacao, Receita

User = get_user_model()

class UserModelTests(TestCase):
    def test_create_user(self):
        """
        Testa a criação de um usuário com sucesso.
        """
        user = User.objects.create_user(
            username='testuser',
            email='test@example.com',
            password='password123'
        )
        self.assertEqual(user.username, 'testuser')
        self.assertEqual(user.email, 'test@example.com')
        self.assertTrue(user.check_password('password123'))
        self.assertTrue(user.is_active)
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)

    def test_create_superuser(self):
        """
        Testa a criação de um superusuário com sucesso.
        """
        admin_user = User.objects.create_superuser(
            username='adminuser',
            email='admin@example.com',
            password='adminpassword'
        )
        self.assertEqual(admin_user.username, 'adminuser')
        self.assertEqual(admin_user.email, 'admin@example.com')
        self.assertTrue(admin_user.is_active)
        self.assertTrue(admin_user.is_staff)
        self.assertTrue(admin_user.is_superuser)

    def test_user_profile_creation(self):
        """
        Verifica se um PerfilUsuario é criado automaticamente para um novo usuário.
        """
        user = User.objects.create_user(
            username='userwithprofile',
            email='profile@example.com',
            password='password123'
        )
        self.assertTrue(hasattr(user, 'perfilusuario'))
        self.assertIsInstance(user.perfilusuario, PerfilUsuario)
        self.assertEqual(user.perfilusuario.user, user)

class RecipeModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='receitauser', email='receita@example.com', password='password')
        self.group = Grupo.objects.create(name='Grupo de Teste', creator=self.user)

    def test_create_recipe_with_author(self):
        """
        Testa a criação de uma receita com um autor.
        """
        recipe = Receita.objects.create(
            titulo='Bolo de Chocolate',
            autor=self.user,
            ingredientes='Farinha, açúcar, chocolate',
            descricao='Um bolo delicioso',
            dificuldade='F'
        )
        self.assertEqual(recipe.titulo, 'Bolo de Chocolate')
        self.assertEqual(recipe.autor, self.user)
        self.assertIsNone(recipe.grupo)

    def test_create_recipe_with_group(self):
        """
        Testa a criação de uma receita associada a um grupo.
        """
        recipe = Receita.objects.create(
            titulo='Pizza do Grupo',
            grupo=self.group,
            ingredientes='Massa, queijo, tomate',
            descricao='Pizza para membros do grupo',
            dificuldade='M'
        )
        self.assertEqual(recipe.titulo, 'Pizza do Grupo')
        self.assertEqual(recipe.grupo, self.group)
        self.assertIsNone(recipe.autor)

    def test_recipe_exclusive_owner_constraint(self):
        """
        Testa a restrição de que uma receita deve ter autor OU grupo, mas não ambos.
        """
        with self.assertRaises(Exception) as cm: # Usar Exception ou IntegrityError
            Receita.objects.create(
                titulo='Receita Dupla',
                autor=self.user,
                grupo=self.group,
                ingredientes='Ingredientes',
                descricao='Descrição',
                dificuldade='F'
            )
        # Verifica se o erro está relacionado à restrição de banco de dados
        self.assertIn('receita_autor_or_grupo_owner', str(cm.exception))


class PublicacaoModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='publicacaouser', email='publicacao@example.com', password='password')
        self.group = Grupo.objects.create(name='Grupo de Posts', creator=self.user)

    def test_create_publicacao_with_author(self):
        """
        Testa a criação de uma publicação com um autor.
        """
        publicacao = Publicacao.objects.create(
            texto='Meu primeiro post!',
            autor=self.user
        )
        self.assertEqual(publicacao.texto, 'Meu primeiro post!')
        self.assertEqual(publicacao.autor, self.user)
        self.assertIsNone(publicacao.grupo)

    def test_publicacao_exclusive_owner_constraint(self):
        """
        Testa a restrição de que uma publicação deve ter apenas uma fonte de propriedade.
        """
        with self.assertRaises(Exception) as cm:
            Publicacao.objects.create(
                texto='Post Duplo',
                autor=self.user,
                grupo=self.group
            )
        self.assertIn('publicacao_exclusive_owner', str(cm.exception))