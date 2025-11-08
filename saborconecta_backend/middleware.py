# saborconecta_project/saborconecta_backend/saborconecta_backend/middleware.py

from urllib.parse import parse_qs
import logging

from channels.db import database_sync_to_async
from django.contrib.auth import get_user_model
from django.contrib.auth.models import AnonymousUser
from rest_framework.authtoken.models import Token

logger = logging.getLogger(__name__)
User = get_user_model()


class TokenAuthMiddleware:
    """
    Middleware ASGI para autenticar conexões (especialmente WebSocket) usando:
      - Query string:  ?token=<KEY>
      - Header Authorization: "Token <KEY>" ou "Bearer <KEY>"

    Observações:
      - Nunca faz log do valor real do token.
      - Somente toca em scope['user'] para tipos http e websocket.
    """

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        scope_type = scope.get("type")
        # Não mexe em escopos "lifespan" (evita ruído no startup/shutdown)
        if scope_type not in {"http", "websocket"}:
            return await self.app(scope, receive, send)

        user = AnonymousUser()

        # 1) Query string (?token=...)
        token_key = self._extract_token_from_querystring(scope)

        # 2) Headers (Authorization: Token <key> | Bearer <key>)
        if not token_key:
            token_key = self._extract_token_from_headers(scope)

        if token_key:
            user = await self._get_user_from_token(token_key)

        # Garante que o consumer/view terá scope['user']
        scope["user"] = user
        return await self.app(scope, receive, send)

    # ----------------- Helpers de extração -----------------

    def _extract_token_from_querystring(self, scope):
        try:
            raw_qs = (scope.get("query_string") or b"").decode("utf-8", errors="ignore")
            if not raw_qs:
                return None
            params = parse_qs(raw_qs)
            token_vals = params.get("token") or params.get("auth") or params.get("access_token")
            if not token_vals:
                return None
            val = token_vals[0] if isinstance(token_vals, list) else token_vals
            return val.strip() or None
        except Exception:
            # Silencioso; não queremos quebrar a conexão por parsing de QS
            return None

    def _extract_token_from_headers(self, scope):
        try:
            headers = dict((k.decode("latin1").lower(), v) for k, v in scope.get("headers", []))
            # Authorization header padrão
            auth_raw = headers.get("authorization")
            if auth_raw:
                auth = auth_raw.decode("latin1")
                # "Token abc..." ou "Bearer abc..."
                parts = auth.split()
                if len(parts) == 2 and parts[0].lower() in {"token", "bearer"}:
                    return parts[1].strip() or None

            # Algumas libs/clients WS passam o token em Sec-WebSocket-Protocol (não é padrão, mas comum)
            # Ex.: "Sec-WebSocket-Protocol: Token, <KEY>" ou "Bearer, <KEY>"
            wsp_raw = headers.get("sec-websocket-protocol")
            if wsp_raw:
                wsp = wsp_raw.decode("latin1")
                # tenta formatos simples: "Token,<key>" | "Bearer,<key>" | "Token <key>"
                for sep in [",", " "]:
                    parts = [p.strip() for p in wsp.split(sep) if p.strip()]
                    if len(parts) >= 2 and parts[0].lower() in {"token", "bearer"}:
                        return parts[1] or None
            return None
        except Exception:
            return None

    # ----------------- DB (async) -----------------

    @database_sync_to_async
    def _get_user_from_token(self, token_key: str):
        try:
            token = Token.objects.select_related("user").get(key=token_key)
            # Sucesso – não logamos o token
            # logger.debug("TokenAuthMiddleware: usuário autenticado via token.")
            return token.user
        except Token.DoesNotExist:
            # Token inválido
            # logger.info("TokenAuthMiddleware: token inexistente.")
            return AnonymousUser()
        except Exception as e:
            # Logamos somente o erro, sem expor o token
            logger.error("TokenAuthMiddleware: erro ao buscar usuário por token: %s", e)
            return AnonymousUser()


def TokenAuthMiddlewareStack(inner):
    """
    Conveniência para compor com URLRouter / Auth stacks:
      application = TokenAuthMiddlewareStack(
          URLRouter(websocket_urlpatterns)
      )
    """
    return TokenAuthMiddleware(inner)
