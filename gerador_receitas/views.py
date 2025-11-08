# saborconecta_backend/gerador_receitas/views.py

from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import ValidationError
from django.db import transaction

from .ia_service import gerar_descricao_prato, gerar_instrucoes_preparo, gerar_imagem_prato
from .models import ReceitaGeradaIA
from .serializers import ReceitaGeradaIASerializer

import logging
logger = logging.getLogger(__name__)

class GeradorReceitasIAViewSet(viewsets.GenericViewSet):
    queryset = ReceitaGeradaIA.objects.all()
    serializer_class = ReceitaGeradaIASerializer
    permission_classes = [IsAuthenticated]  # Apenas usuários autenticados podem gerar

    @action(detail=False, methods=['post'], url_path='gerar')
    def gerar_receita(self, request):
        ingredientes_originais = request.data.get('ingredientes')

        if not ingredientes_originais:
            raise ValidationError({"ingredientes": "A lista de ingredientes é obrigatória."})

        try:
            with transaction.atomic():
                # 1. Gerar descrição do prato
                descricao_prato = gerar_descricao_prato(ingredientes_originais)

                # 2. Gerar instruções de preparo
                instrucoes_preparo = gerar_instrucoes_preparo(ingredientes_originais)

                # 3. Gerar imagem (pode ser None)
                imagem_result = gerar_imagem_prato(descricao_prato, ingredientes_originais)

                # 4. Criar registro
                receita_ia = ReceitaGeradaIA.objects.create(
                    usuario=request.user,
                    ingredientes_originais=ingredientes_originais,
                    descricao_prato=descricao_prato,
                    instrucoes_preparo=instrucoes_preparo,
                    imagem_prato_url_origem=imagem_result.get("url") if imagem_result else None,
                )

                if imagem_result and imagem_result.get("file"):
                    receita_ia.imagem_prato.save(
                        imagem_result["file"].name,
                        imagem_result["file"],
                        save=True
                    )

                receita_ia.save()
                serializer = self.get_serializer(receita_ia)
                return Response(serializer.data, status=status.HTTP_201_CREATED)

        except Exception as e:
            logger.error(f"Erro inesperado na geração da receita IA: {e}", exc_info=True)
            raise ValidationError({"detail": f"Erro interno ao gerar receita: {e}. Por favor, tente novamente mais tarde."})

    @action(detail=False, methods=['get'], url_path='historico')
    def historico(self, request):
        """
        Retorna o histórico de receitas geradas pelo usuário atual.
        """
        historico_receitas = self.get_queryset().filter(usuario=request.user)
        serializer = self.get_serializer(historico_receitas, many=True)
        return Response(serializer.data)
