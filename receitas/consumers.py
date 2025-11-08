# saborconecta_project/saborconecta_backend/receitas/consumers.py

import json
import logging
from typing import Optional, Dict, Any, List

from channels.generic.websocket import AsyncWebsocketConsumer
from channels.db import database_sync_to_async
from django.utils import timezone
from django.db.models import Count
from django.db import transaction

from django.contrib.gis.geos import GEOSGeometry

from .models import (
    PerfilUsuario,
    CustomUser,
    Conversa,
    Mensagem,
    Grupo,
    Seguir,
    Chamada,
)

logger = logging.getLogger(__name__)

# Distância mínima em metros para considerar uma atualização de localização "significativa"
MIN_DISTANCE_FOR_UPDATE_METERS = 20


# ==========================
# LocationConsumer
# ==========================
class LocationConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.user = self.scope.get("user")
        if not self.user or not self.user.is_authenticated:
            await self.close(code=4001)
            return

        await self.channel_layer.group_add(f"user_{self.user.id}_updates", self.channel_name)
        await self.channel_layer.group_add(f"followers_of_{self.user.id}", self.channel_name)

        # Envia posições iniciais de quem eu sigo (ativos nos últimos 15 min)
        following_users_locations = await self.get_following_users_with_locations_async(self.user.id)
        await self.accept()
        if following_users_locations:
            await self.send(text_data=json.dumps({
                "type": "user_location_bootstrap",
                "payload": following_users_locations,
            }))

    async def disconnect(self, close_code):
        if getattr(self, "user", None) and self.user.is_authenticated:
            await self.channel_layer.group_discard(f"user_{self.user.id}_updates", self.channel_name)
            await self.channel_layer.group_discard(f"followers_of_{self.user.id}", self.channel_name)

            await self.channel_layer.group_send(
                f"followers_of_{self.user.id}",
                {"type": "user_location.remove", "payload": {"user_id": self.user.id, "username": self.user.username}},
            )
            await self.clear_user_location_async(self.user.id)

    async def receive(self, text_data):
        try:
            data = json.loads(text_data)
        except json.JSONDecodeError:
            await self._send_error("Formato de mensagem inválido (não é JSON).")
            return

        msg_type = data.get("type")
        payload = data.get("payload") or {}

        if msg_type == "user_location_update":
            await self._handle_location_update(payload)
        elif msg_type == "user_location_stop":
            await self._handle_location_stop(payload)
        else:
            await self._send_error("Mensagem inválida ou tipo de mensagem desconhecido.")

    async def _handle_location_update(self, payload: Dict[str, Any]):
        lat = payload.get("latitude")
        lon = payload.get("longitude")
        if lat is None or lon is None:
            await self._send_error("Dados de latitude/longitude ausentes.")
            return

        # Verifica alteração significativa
        current = await self.get_user_profile_data_async(self.user.id)
        new_point = GEOSGeometry(f"POINT({lon} {lat})", srid=4326)
        last_point = current.get("current_location")

        if last_point:
            # distância em metros (aprox geodésica local)
            distance_m = new_point.distance(last_point) * 111_194.9
            if distance_m < MIN_DISTANCE_FOR_UPDATE_METERS:
                await self.channel_layer.group_send(
                    f"user_{self.user.id}_updates",
                    {"type": "user_location.confirmation", "payload": {"status": "no_change", "latitude": lat, "longitude": lon}},
                )
                return

        user_profile = await self.save_user_location_async(lat, lon)
        send_payload = {
            "user_id": self.user.id,
            "username": self.user.username,
            "latitude": lat,
            "longitude": lon,
            "avatar_url": user_profile.get("avatar_url"),
            "nome_completo": user_profile.get("nome_completo"),
        }

        # Confirma ao próprio
        await self.channel_layer.group_send(
            f"user_{self.user.id}_updates",
            {"type": "user_location.confirmation", "payload": {"status": "ok", "latitude": lat, "longitude": lon}},
        )
        # Difunde aos seguidores
        await self.channel_layer.group_send(
            f"followers_of_{self.user.id}",
            {"type": "user_location.message", "payload": send_payload},
        )

    async def _handle_location_stop(self, payload: Dict[str, Any]):
        stop_id = payload.get("userId")
        if not stop_id or str(stop_id) != str(self.user.id):
            await self._send_error("Não autorizado a parar localização de outro usuário.")
            return

        await self.clear_user_location_async(self.user.id)
        await self.channel_layer.group_send(
            f"followers_of_{self.user.id}",
            {"type": "user_location.remove", "payload": {"user_id": self.user.id, "username": self.user.username}},
        )

    async def _send_error(self, msg: str):
        await self.send(text_data=json.dumps({"type": "error", "payload": {"message": msg}}))

    # --- Group handlers ---
    async def user_location_message(self, event):
        payload = event.get("payload", {})
        if self.user.is_authenticated and str(payload.get("user_id")) != str(self.user.id):
            await self.send(text_data=json.dumps({"type": "user_location_update", "payload": payload}))

    async def user_location_confirmation(self, event):
        await self.send(text_data=json.dumps({"type": "location_confirmation", "payload": event.get("payload", {})}))

    async def user_location_remove(self, event):
        payload = event.get("payload", {})
        if self.user.is_authenticated and str(payload.get("user_id")) != str(self.user.id):
            await self.send(text_data=json.dumps({"type": "user_location_remove", "payload": payload}))

    # --- DB (async wrappers) ---
    @database_sync_to_async
    def save_user_location_async(self, latitude, longitude):
        perfil, _ = PerfilUsuario.objects.get_or_create(user=self.user)
        perfil.current_location = GEOSGeometry(f"POINT({longitude} {latitude})", srid=4326)
        perfil.last_location_update = timezone.now()
        perfil.save()
        return {
            "avatar_url": perfil.avatar.url if getattr(perfil, "avatar", None) else None,
            "nome_completo": self.user.get_full_name() or self.user.username,
        }

    @database_sync_to_async
    def get_user_profile_data_async(self, user_id):
        try:
            perfil = PerfilUsuario.objects.select_related("user").get(user__id=user_id)
            return {
                "current_location": perfil.current_location,
                "avatar_url": perfil.avatar.url if getattr(perfil, "avatar", None) else None,
                "nome_completo": perfil.user.get_full_name() or perfil.user.username,
            }
        except PerfilUsuario.DoesNotExist:
            return {"current_location": None, "avatar_url": None, "nome_completo": None}

    @database_sync_to_async
    def clear_user_location_async(self, user_id):
        try:
            perfil = PerfilUsuario.objects.get(user__id=user_id)
            perfil.current_location = None
            perfil.last_location_update = None
            perfil.save(update_fields=["current_location", "last_location_update"])
        except PerfilUsuario.DoesNotExist:
            pass

    @database_sync_to_async
    def get_following_users_with_locations_async(self, user_id):
        recent_threshold = timezone.now() - timezone.timedelta(minutes=15)
        qs = (
            CustomUser.objects.filter(
                following_relations__follower__id=user_id,
                perfilusuario__current_location__isnull=False,
                perfilusuario__last_location_update__gte=recent_threshold,
            )
            .select_related("perfilusuario")
            .distinct()
        )
        out = []
        for u in qs:
            loc = getattr(u.perfilusuario, "current_location", None)
            if loc:
                out.append(
                    {
                        "user_id": u.id,
                        "username": u.username,
                        "latitude": loc.y,
                        "longitude": loc.x,
                        "avatar_url": u.perfilusuario.avatar.url if getattr(u.perfilusuario, "avatar", None) else None,
                        "nome_completo": u.get_full_name() or u.username,
                    }
                )
        return out


# ==========================
# PrivateChatConsumer
# ==========================
class PrivateChatConsumer(AsyncWebsocketConsumer):
    """
    Chat (DM e grupo) com:
      - histórico inicial no connect
      - marcação de mensagens como lidas ao entrar
      - mensagens de texto e mídia
      - typing e eventos de chamada (placeholder)
    """

    # Quantidade de mensagens iniciais enviadas no connect
    HISTORY_LIMIT = 50

    async def connect(self):
        self.user = self.scope.get("user")
        if not self.user or not self.user.is_authenticated:
            await self.close(code=4001)
            return

        self.conversa_id = None
        try:
            self.conversa_id = int(self.scope["url_route"]["kwargs"]["conversa_id"])
        except Exception:
            await self.close(code=4000)
            return

        # Confirma pertença
        if not await self._is_user_in_conversa_async(self.user.id, self.conversa_id):
            await self.close(code=4003)
            return

        # Entra no grupo e aceita
        self.room_group_name = f"chat_conversa_{self.conversa_id}"
        await self.channel_layer.group_add(self.room_group_name, self.channel_name)
        await self.accept()

        # 1) Envia histórico (últimas N)
        history = await self._fetch_last_messages_async(self.conversa_id, self.HISTORY_LIMIT)
        await self.send(text_data=json.dumps({"type": "history", "items": history}))

        # 2) Marca como lidas e emite um ack para o cliente poder atualizar badges
        marked = await self._mark_read_async(self.user.id, self.conversa_id)
        await self.send(text_data=json.dumps({"type": "read_ack", "marked": marked}))

    async def disconnect(self, close_code):
        if getattr(self, "room_group_name", None):
            await self.channel_layer.group_discard(self.room_group_name, self.channel_name)

    async def receive(self, text_data):
        try:
            data = json.loads(text_data)
        except json.JSONDecodeError:
            await self.send(text_data=json.dumps({"type": "error", "payload": {"message": "Formato inválido."}}))
            return

        msg_type = data.get("type")
        payload = data.get("payload") or {}

        if msg_type == "chat_message":
            await self._handle_text_message(payload)
        elif msg_type == "media_message":
            await self._handle_media_message(payload)
        elif msg_type == "typing_status":
            await self._handle_typing(data.get("typing"))
        elif msg_type == "call_event":
            await self._handle_call_event(payload)
        else:
            await self.send(text_data=json.dumps({"type": "error", "payload": {"message": "Tipo de mensagem desconhecido."}}))

    # ----- Handlers principais -----
    async def _handle_text_message(self, payload: Dict[str, Any]):
        text = (payload or {}).get("message", "")
        if not text or not text.strip():
            return
        msg = await self._save_message_to_db_async(text.strip(), self.conversa_id, tipo="TEXTO")
        if not msg:
            return
        await self._broadcast_message(msg)

    async def _handle_media_message(self, payload: Dict[str, Any]):
        file_url = (payload or {}).get("file_url")
        caption = (payload or {}).get("caption") or ""
        media_type = ((payload or {}).get("media_type") or "IMAGEM").upper()
        if not file_url:
            return
        msg = await self._save_media_message_to_db_async(file_url, caption, self.conversa_id, media_type)
        if not msg:
            return
        await self._broadcast_message(msg, is_media=True)

    async def _handle_typing(self, typing: Optional[bool]):
        await self.channel_layer.group_send(
            self.room_group_name,
            {"type": "typing_status", "sender_id": self.user.id, "sender_username": self.user.username, "typing": bool(typing)},
        )

    async def _handle_call_event(self, payload: Dict[str, Any]):
        action = (payload or {}).get("action")
        if action not in {"start", "accept", "end", "reject"}:
            return
        call_info = await self._get_or_create_call(payload)
        await self.channel_layer.group_send(
            self.room_group_name,
            {
                "type": "call_message",
                "call_id": call_info["id"],
                "action": action,
                "sender_id": self.user.id,
                "status": call_info["status"],
            },
        )

    # ----- Broadcast para o grupo -----
    async def _broadcast_message(self, message: Mensagem, is_media: bool = False):
        payload = {
            "type": "chat_message",
            "message_id": message.id,
            "sender_id": message.remetente_id,
            "sender_username": getattr(message.remetente, "username", str(message.remetente_id)),
            "data_envio": message.data_envio.isoformat(),
            "tipo_mensagem": message.tipo_mensagem,
        }
        if is_media:
            # compat: tanto FileField (arquivo) quanto campo URL livre (arquivo_url)
            file_url = None
            if getattr(message, "arquivo", None):
                try:
                    file_url = message.arquivo.url
                except Exception:
                    file_url = None
            if not file_url:
                file_url = getattr(message, "arquivo_url", None)
            payload.update({"file_url": file_url, "caption": getattr(message, "legenda", "")})
        else:
            payload["message"] = message.texto

        await self.channel_layer.group_send(self.room_group_name, payload)

    # ----- Group handlers (consumo pelos peers) -----
    async def chat_message(self, event):
        # Entrega direta ao websocket
        await self.send(text_data=json.dumps({
            "type": "chat_message",
            "message_id": event.get("message_id"),
            "sender_id": event.get("sender_id"),
            "sender_username": event.get("sender_username"),
            "data_envio": event.get("data_envio"),
            "tipo_mensagem": event.get("tipo_mensagem"),
            "message": event.get("message"),
            "file_url": event.get("file_url"),
            "caption": event.get("caption"),
        }))

    async def typing_status(self, event):
        # Não ecoa para quem enviou
        if str(event.get("sender_id")) != str(self.user.id):
            await self.send(text_data=json.dumps({
                "type": "typing_status",
                "sender_id": event.get("sender_id"),
                "sender_username": event.get("sender_username"),
                "typing": event.get("typing"),
            }))

    async def call_message(self, event):
        await self.send(text_data=json.dumps({
            "type": "call_message",
            "call_id": event.get("call_id"),
            "action": event.get("action"),
            "sender_id": event.get("sender_id"),
            "status": event.get("status"),
        }))

    # ----- DB helpers (async) -----
    @database_sync_to_async
    def _is_user_in_conversa_async(self, user_id, conversa_id) -> bool:
        return Conversa.objects.filter(id=conversa_id, participantes__id=user_id).exists()

    @database_sync_to_async
    def _fetch_last_messages_async(self, conversa_id: int, limit: int) -> List[Dict[str, Any]]:
        """
        Retorna as últimas N mensagens em formato já serializado para o frontend.
        """
        qs = (
            Mensagem.objects.filter(conversa_id=conversa_id)
            .select_related("remetente")
            .order_by("-data_envio")[: max(1, int(limit))]
        )
        out = []
        for m in reversed(list(qs)[::-1]):  # manter ordem do mais antigo para o mais novo
            item = {
                "id": m.id,
                "remetente_id": m.remetente_id,
                "remetente_username": getattr(m.remetente, "username", str(m.remetente_id)),
                "data_envio": m.data_envio.isoformat(),
                "tipo_mensagem": m.tipo_mensagem,
                "lida": bool(getattr(m, "lida", True)),
            }
            if m.tipo_mensagem and m.tipo_mensagem.upper() in {"IMAGEM", "VIDEO", "AUDIO", "ARQUIVO"}:
                file_url = None
                if getattr(m, "arquivo", None):
                    try:
                        file_url = m.arquivo.url
                    except Exception:
                        file_url = None
                if not file_url:
                    file_url = getattr(m, "arquivo_url", None)
                item.update({"file_url": file_url, "caption": getattr(m, "legenda", "")})
            else:
                item["message"] = m.texto or ""
            out.append(item)
        return out

    @database_sync_to_async
    def _mark_read_async(self, user_id: int, conversa_id: int) -> int:
        """
        Marca mensagens como lidas para o usuário (todas que não são dele).
        Retorna a quantidade marcada.
        """
        try:
            qs = Mensagem.objects.filter(conversa_id=conversa_id).exclude(remetente_id=user_id)
            # campo 'lida' pode existir; se não existir, ignore
            if hasattr(Mensagem, "lida"):
                updated = qs.filter(lida=False).update(lida=True)
                return int(updated)
            return 0
        except Exception:
            return 0

    @database_sync_to_async
    def _save_message_to_db_async(self, text: str, conversa_id: int, tipo: str = "TEXTO") -> Optional[Mensagem]:
        try:
            conversa = Conversa.objects.get(id=conversa_id)
            msg = Mensagem.objects.create(
                conversa=conversa,
                remetente=self.user,
                texto=text,
                tipo_mensagem=tipo,
            )
            conversa.data_atualizacao = timezone.now()
            conversa.save(update_fields=["data_atualizacao"])
            return msg
        except Conversa.DoesNotExist:
            logger.error("Conversa %s não encontrada para salvar mensagem.", conversa_id)
            return None
        except Exception as e:
            logger.error("Falha ao salvar mensagem de texto: %s", e, exc_info=True)
            return None

    @database_sync_to_async
    def _save_media_message_to_db_async(
        self, file_url: str, caption: str, conversa_id: int, media_type: str
    ) -> Optional[Mensagem]:
        """
        Tenta preencher FileField ('arquivo') quando for caminho de media; senão usa 'arquivo_url'.
        Essa flexibilidade evita que o frontend que já tem uma URL pública quebre.
        """
        try:
            conversa = Conversa.objects.get(id=conversa_id)
            msg_kwargs = {
                "conversa": conversa,
                "remetente": self.user,
                "legenda": caption or "",
                "tipo_mensagem": media_type,
            }

            # Se o model tiver FileField 'arquivo', tentamos não setar diretamente um path arbitrário.
            # Em muitos cenários o upload vem pelo REST e aqui só chega a URL pública.
            # Então gravamos 'arquivo_url' quando disponível.
            if hasattr(Mensagem, "arquivo_url"):
                msg_kwargs["arquivo_url"] = file_url
            else:
                # fallback: se só existir FileField 'arquivo', não gravamos nada (para evitar Exception).
                # (opcionalmente poderia baixar o arquivo e anexar, mas foge do escopo)
                pass

            msg = Mensagem.objects.create(**msg_kwargs)
            conversa.data_atualizacao = timezone.now()
            conversa.save(update_fields=["data_atualizacao"])
            return msg
        except Conversa.DoesNotExist:
            logger.error("Conversa %s não encontrada para salvar mídia.", conversa_id)
            return None
        except Exception as e:
            logger.error("Falha ao salvar mensagem de mídia: %s", e, exc_info=True)
            return None

    @database_sync_to_async
    def _get_or_create_call(self, payload: Dict[str, Any]):
        # Placeholder simplificado
        return {"id": 123, "status": "INICIADA"}

    # Utilitário opcional já existente (criar DM se não houver)
    @database_sync_to_async
    def get_or_create_private_conversa_id(self, user1_id, user2_id) -> Optional[int]:
        conversa = (
            Conversa.objects.annotate(num_participants=Count("participantes"))
            .filter(participantes=user1_id)
            .filter(participantes=user2_id)
            .filter(num_participants=2, is_group=False)
            .first()
        )
        if conversa:
            return conversa.id

        try:
            with transaction.atomic():
                user1 = CustomUser.objects.get(id=user1_id)
                user2 = CustomUser.objects.get(id=user2_id)
                conversa = Conversa.objects.create(is_group=False, group_obj=None, name="")
                conversa.participantes.add(user1, user2)
                conversa.save()
                return conversa.id
        except Exception as e:
            logger.error("Erro ao criar conversa privada: %s", e, exc_info=True)
            return None
