# saborconecta_backend/gerador_receitas/serializers.py

from rest_framework import serializers
from .models import ReceitaGeradaIA

class ReceitaGeradaIASerializer(serializers.ModelSerializer):
    imagem_prato_url = serializers.SerializerMethodField()

    class Meta:
        model = ReceitaGeradaIA
        fields = [
            "id", "usuario", "ingredientes_originais",
            "descricao_prato", "instrucoes_preparo",
            "imagem_prato", "imagem_prato_url", "imagem_prato_url_origem",
            "data_geracao"
        ]
        read_only_fields = [
            "usuario", "descricao_prato", "instrucoes_preparo",
            "imagem_prato", "imagem_prato_url_origem", "data_geracao"
        ]

    def get_imagem_prato_url(self, obj):
        request = self.context.get("request")
        if obj.imagem_prato:
            return request.build_absolute_uri(obj.imagem_prato.url) if request else obj.imagem_prato.url
        if obj.imagem_prato_url_origem:
            return obj.imagem_prato_url_origem
        return None
