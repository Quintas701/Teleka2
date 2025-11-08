# saborconecta_project/saborconecta_backend/gerador_receitas/models.py

from django.db import models
from django.conf import settings
from django.utils import timezone
from django.db import models
from django.conf import settings
from django.utils import timezone
novo_campo = models.DateTimeField(default=timezone.now)

class ReceitaGeradaIA(models.Model):
    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="receitas_ia"
    )
    ingredientes_originais = models.TextField()
    descricao_prato = models.CharField(max_length=255)
    instrucoes_preparo = models.TextField()

    # ✅ imagem salva no servidor (quando download funcionar)
    imagem_prato = models.ImageField(
        upload_to="receitas_ia/",
        null=True,
        blank=True
    )

    # ✅ fallback: URL original gerada pelo OpenAI
    imagem_prato_url_origem = models.URLField(
        null=True,
        blank=True
    )

    data_geracao = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-data_geracao"]

    def __str__(self):
        return f"Receita IA ({self.usuario}) - {self.descricao_prato[:50]}"
