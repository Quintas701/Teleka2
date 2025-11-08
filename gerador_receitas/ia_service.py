# saborconecta_backend/gerador_receitas/ia_service.py

import requests
import logging
from io import BytesIO
from django.conf import settings
from django.core.files.uploadedfile import InMemoryUploadedFile
from django.utils import timezone
from openai import OpenAI

logger = logging.getLogger(__name__)

# ✅ Inicializa cliente OpenAI
client = OpenAI(api_key=settings.OPENAI_API_KEY)

def gerar_descricao_prato(ingredientes_str):
    """
    Gera uma descrição curta do prato com base nos ingredientes fornecidos.
    """
    lista = [ing.strip() for ing in ingredientes_str.split(',') if ing.strip()]
    if not lista:
        return "Um prato misterioso."
    elif len(lista) == 1:
        return f"Um prato simples utilizando apenas {lista[0]}."
    elif len(lista) == 2:
        return f"Um prato que combina perfeitamente {lista[0]} e {lista[1]}."
    else:
        base = ", ".join(lista[:-1])
        final = lista[-1]
        return f"Uma criação culinária que harmoniza: {base} e {final}."


def gerar_instrucoes_preparo(ingredientes_str):
    """
    Gera instruções de preparo usando o modelo de chat da OpenAI.
    """
    prompt = (
        f"Crie instruções simples e diretas para preparar um prato usando APENAS os seguintes ingredientes: {ingredientes_str}. "
        f"Não adicione nenhum outro ingrediente, nem temperos, exceto se já estiverem na lista. "
        f"Faça em 3 a 5 etapas curtas e claras. Use linguagem de chef de cozinha, mas acessível."
    )
    try:
        resposta = client.chat.completions.create(
            model="gpt-4o-mini",  # ✅ modelo rápido e barato
            messages=[
                {"role": "system", "content": "Você é um chef de cozinha experiente e só pode usar os ingredientes fornecidos."},
                {"role": "user", "content": prompt}
            ],
            temperature=0.7,
            max_tokens=250
        )
        return resposta.choices[0].message.content.strip()
    except Exception as e:
        logger.error(f"Erro ao gerar instruções de preparo com OpenAI: {e}", exc_info=True)
        return "Erro ao gerar instruções de preparo. Tente novamente."


def gerar_imagem_prato(descricao_prato, ingredientes_str):
    prompt = (
        f"{descricao_prato}. Ingredientes visíveis: {ingredientes_str}. "
        f"Fotografia de comida realista, de alta qualidade, vista de cima, em uma mesa de cozinha limpa."
    )
    try:
        response = client.images.generate(
            model="gpt-image-1",
            prompt=prompt,
            size="1024x1024" if settings.DEBUG else "512x512"
        )
        image_url = response.data[0].url
        logger.info(f"Imagem gerada com URL: {image_url}")

        # 🔹 retornamos tanto o arquivo quanto a URL
        return {"file": None, "url": image_url}

    except Exception as e:
        logger.error(f"Erro ao gerar imagem com OpenAI: {e}", exc_info=True)
        return {"file": None, "url": None}
