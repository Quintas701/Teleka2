from django.apps import AppConfig


class ReceitasConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'receitas'

    def ready(self):
        # Importa os sinais quando a aplicação está pronta
        import receitas.signals