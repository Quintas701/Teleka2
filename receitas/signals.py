# saborconecta_project/saborconecta_backend/receitas/signals.py
"""
Signals do app (atualizados)
- Mantêm separação total entre Comunidades (Grupo) e Chats (Conversa).
- Atualizam metadados sem criar efeitos colaterais inesperados.
- Fazem limpeza de ficheiros de imagem de Grupo (photo/cover_photo) ao atualizar/deletar.
- Tocam timestamps de Conversa/Grupo quando há novas mensagens ou mudanças de membros.
⚠️ Não há NENHUMA lógica de criação de Conversa a partir de Grupo aqui.
"""

from __future__ import annotations

import logging
from typing import Optional

from django.apps import apps
from django.conf import settings
from django.db import transaction
from django.db.models.signals import post_save, post_delete, pre_save
from django.dispatch import receiver
from django.utils import timezone

logger = logging.getLogger(__name__)


# -----------------------------------------------------------------------------
# Helpers
# -----------------------------------------------------------------------------
def _get_model(app_label: str, model_name: str):
    """Obtém um modelo de forma segura (evita import cíclico)."""
    try:
        return apps.get_model(app_label, model_name)
    except Exception as e:
        logger.debug("signals: não foi possível obter %s.%s (%s)", app_label, model_name, e)
        return None


def _delete_file_safely(file_field) -> None:
    """
    Deleta um arquivo de FileField/ImageField com segurança.
    - Não salva o modelo novamente (save=False)
    - Ignora quando o arquivo não existe.
    """
    try:
        if file_field and getattr(file_field, 'name', None):
            # Evita apagar placeholders padrão, se existir convenção
            name = file_field.name
            if name and not name.lower().startswith(('default/', 'defaults/', 'static/', 'placeholders/')):
                file_field.delete(save=False)
    except Exception as e:
        logger.warning("signals: falha ao deletar arquivo '%s': %s", getattr(file_field, 'name', None), e)


def _touch(instance, fields=('updated_at',), using=None) -> None:
    """
    Atualiza campos de timestamp do modelo, caso existam.
    """
    to_update = []
    for f in fields:
        if hasattr(instance, f):
            setattr(instance, f, timezone.now())
            to_update.append(f)
    if to_update:
        try:
            instance.save(update_fields=to_update, using=using)
        except Exception as e:
            logger.debug("signals: falha ao atualizar %s campos %s: %s", type(instance).__name__, to_update, e)


# -----------------------------------------------------------------------------
# Modelos (resolvidos dinamicamente)
# -----------------------------------------------------------------------------
APP_LABEL = 'receitas'  # ajuste se o app tiver outro label

Grupo = _get_model(APP_LABEL, 'Grupo')
GroupMember = _get_model(APP_LABEL, 'GroupMember')
Conversa = _get_model(APP_LABEL, 'Conversa')
ConversaParticipante = _get_model(APP_LABEL, 'ConversaParticipante')
Mensagem = _get_model(APP_LABEL, 'Mensagem')


# -----------------------------------------------------------------------------
# 1) Limpeza de media de Grupo (photo / cover_photo)
# -----------------------------------------------------------------------------
if Grupo is not None:

    @receiver(pre_save, sender=Grupo, dispatch_uid='grupo_media_cleanup_pre_save')
    def grupo_media_cleanup_pre_save(sender, instance: "Grupo", **kwargs):
        """
        Quando atualizar um Grupo, remove os arquivos antigos de photo/cover_photo se forem trocados.
        """
        if not instance.pk:
            return  # criação não tem arquivo antigo para limpar
        try:
            old = sender.objects.only('photo', 'cover_photo').get(pk=instance.pk)
        except sender.DoesNotExist:
            return

        # photo
        try:
            old_photo = getattr(old, 'photo', None)
            new_photo = getattr(instance, 'photo', None)
            if old_photo and getattr(old_photo, 'name', None) and (not new_photo or old_photo.name != getattr(new_photo, 'name', None)):
                _delete_file_safely(old_photo)
        except Exception as e:
            logger.debug("signals: erro ao comparar photo antiga do Grupo %s: %s", instance.pk, e)

        # cover_photo
        try:
            old_cover = getattr(old, 'cover_photo', None)
            new_cover = getattr(instance, 'cover_photo', None)
            if old_cover and getattr(old_cover, 'name', None) and (not new_cover or old_cover.name != getattr(new_cover, 'name', None)):
                _delete_file_safely(old_cover)
        except Exception as e:
            logger.debug("signals: erro ao comparar cover_photo antiga do Grupo %s: %s", instance.pk, e)

    @receiver(post_delete, sender=Grupo, dispatch_uid='grupo_media_cleanup_post_delete')
    def grupo_media_cleanup_post_delete(sender, instance: "Grupo", **kwargs):
        """
        Quando deletar um Grupo, remove arquivos de photo/cover_photo associados.
        """
        try:
            _delete_file_safely(getattr(instance, 'photo', None))
            _delete_file_safely(getattr(instance, 'cover_photo', None))
        except Exception as e:
            logger.debug("signals: erro ao limpar media do Grupo deletado %s: %s", getattr(instance, 'pk', None), e)


# -----------------------------------------------------------------------------
# 2) Mensagem criada -> tocar data_atualizacao da Conversa
# -----------------------------------------------------------------------------
if Mensagem is not None and Conversa is not None:

    @receiver(post_save, sender=Mensagem, dispatch_uid='mensagem_touch_conversa_on_create')
    def mensagem_touch_conversa_on_create(sender, instance: "Mensagem", created: bool, **kwargs):
        """
        Ao criar uma mensagem, atualiza `data_atualizacao` da conversa.
        Não envia notificações aqui (evita duplicidade com regras de view/consumers).
        """
        if not created:
            return
        try:
            conv = instance.conversa
        except Exception:
            conv = None

        if conv is None:
            return

        # Atualiza data_atualizacao para data da mensagem (ou agora)
        try:
            conv.data_atualizacao = getattr(instance, 'data_envio', timezone.now()) or timezone.now()
            conv.save(update_fields=['data_atualizacao'])
        except Exception as e:
            logger.debug("signals: falha ao tocar data_atualizacao da Conversa %s: %s", getattr(conv, 'pk', None), e)


# -----------------------------------------------------------------------------
# 3) Alterações de membros de Grupo -> tocar updated_at do Grupo
# -----------------------------------------------------------------------------
if GroupMember is not None:

    @receiver(post_save, sender=GroupMember, dispatch_uid='groupmember_touch_group_post_save')
    def groupmember_touch_group_post_save(sender, instance: "GroupMember", created: bool, **kwargs):
        """
        Quando um membro entra (ou muda de role), atualiza `updated_at` do grupo.
        """
        try:
            _touch(instance.group, fields=('updated_at',))
        except Exception as e:
            logger.debug("signals: falha ao tocar updated_at do Grupo via post_save GroupMember: %s", e)

    @receiver(post_delete, sender=GroupMember, dispatch_uid='groupmember_touch_group_post_delete')
    def groupmember_touch_group_post_delete(sender, instance: "GroupMember", **kwargs):
        """
        Quando um membro sai/é removido, atualiza `updated_at` do grupo.
        """
        try:
            _touch(instance.group, fields=('updated_at',))
        except Exception as e:
            logger.debug("signals: falha ao tocar updated_at do Grupo via post_delete GroupMember: %s", e)


# -----------------------------------------------------------------------------
# 4) Alterações de participantes de Conversa (chat) -> tocar data_atualizacao da Conversa
# -----------------------------------------------------------------------------
if ConversaParticipante is not None and Conversa is not None:

    @receiver(post_save, sender=ConversaParticipante, dispatch_uid='convparticipante_touch_conversa_post_save')
    def convparticipante_touch_conversa_post_save(sender, instance: "ConversaParticipante", created: bool, **kwargs):
        """
        Quando um participante entra (ou é re-adicionado) num chat, atualiza `data_atualizacao`.
        """
        try:
            _touch(instance.conversa, fields=('data_atualizacao',))
        except Exception as e:
            logger.debug("signals: falha ao tocar data_atualizacao da Conversa via post_save ConversaParticipante: %s", e)

    @receiver(post_delete, sender=ConversaParticipante, dispatch_uid='convparticipante_touch_conversa_post_delete')
    def convparticipante_touch_conversa_post_delete(sender, instance: "ConversaParticipante", **kwargs):
        """
        Quando um participante sai/é removido de um chat, atualiza `data_atualizacao`.
        """
        try:
            _touch(instance.conversa, fields=('data_atualizacao',))
        except Exception as e:
            logger.debug("signals: falha ao tocar data_atualizacao da Conversa via post_delete ConversaParticipante: %s", e)


# -----------------------------------------------------------------------------
# NOTA IMPORTANTE:
# Não existe qualquer receiver aqui apontando para Estabelecimento.
# A criação/gestão de chats (Conversa) NÃO é disparada a partir de Grupo.
# Toda criação de chat deve acontecer via endpoints de conversas (/api/conversas/).
# -----------------------------------------------------------------------------
