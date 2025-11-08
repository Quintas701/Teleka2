import React, { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import PropTypes from 'prop-types';
import { apiService } from '../services/api';
import { useInteraction } from '../context/InteractionContext';
import { parseErrorMessage } from '../utils/errorParser';

function CreateContestPage({ currentUser }) {
  const navigate = useNavigate();
  const { showToast } = useInteraction();

  const [form, setForm] = useState({
    title: '',
    description: '',
    start_date: '',
    end_date: '',
    is_public: true,
    prize: '',
    rules: '',
    group_id: '', // opcional; vazio = concurso público/geral
  });
  const [submitting, setSubmitting] = useState(false);

  const onChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((f) => ({ ...f, [name]: type === 'checkbox' ? checked : value }));
  };

  const validate = useCallback(() => {
    if (!form.title.trim()) return 'O título é obrigatório.';
    if (!form.start_date) return 'A data de início é obrigatória.';
    if (!form.end_date) return 'A data de fim é obrigatória.';
    if (new Date(form.end_date) < new Date(form.start_date)) {
      return 'A data de fim não pode ser anterior à data de início.';
    }
    return null;
  }, [form]);

  const onSubmit = async (e) => {
    e.preventDefault(); // IMPORTANTE: evita recarregar a página
    const err = validate();
    if (err) {
      showToast(err, 'error');
      return;
    }

    try {
      setSubmitting(true);

      // Monte o payload; envie somente o que tem valor
      const payload = {
        title: form.title.trim(),
        description: form.description?.trim() || '',
        start_date: form.start_date, // Ex.: '2025-09-10'
        end_date: form.end_date,
        is_public: !!form.is_public,
        prize: form.prize?.trim() || '',
        rules: form.rules?.trim() || '',
      };

      // Se for para um grupo específico
      if (form.group_id) {
        payload.group_id = Number(form.group_id);
      }

      // Chamada da API (JSON). Se seu backend espera FormData, posso adaptar.
      const created = await apiService.contests.create(payload);

      showToast('Concurso criado com sucesso!', 'success');

      // Tente navegar para o detalhe; se não houver rota, vá para a lista
      if (created?.id) {
        navigate(`/contests/${created.id}`);
      } else {
        navigate('/contests');
      }
    } catch (error) {
      const msg = parseErrorMessage(error);
      showToast(msg || 'Falha ao criar concurso.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (!currentUser) {
    return <div className="main-middle">Faça login para criar um concurso.</div>;
  }

  return (
    <div className="main-container-single-column">
      <h2>Criar Concurso</h2>

      <form onSubmit={onSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="title">Título *</label>
          <input
            id="title"
            name="title"
            type="text"
            value={form.title}
            onChange={onChange}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="description">Descrição</label>
          <textarea
            id="description"
            name="description"
            rows="3"
            value={form.description}
            onChange={onChange}
          />
        </div>

        <div className="form-group-grid">
          <div className="form-group">
            <label htmlFor="start_date">Início *</label>
            <input
              id="start_date"
              name="start_date"
              type="date"
              value={form.start_date}
              onChange={onChange}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="end_date">Fim *</label>
            <input
              id="end_date"
              name="end_date"
              type="date"
              value={form.end_date}
              onChange={onChange}
              required
            />
          </div>
        </div>

        <div className="form-group checkbox-group">
          <input
            id="is_public"
            name="is_public"
            type="checkbox"
            checked={form.is_public}
            onChange={onChange}
          />
          <label htmlFor="is_public">Concurso público (qualquer usuário pode participar)</label>
        </div>

        <div className="form-group">
          <label htmlFor="prize">Prémio</label>
          <input
            id="prize"
            name="prize"
            type="text"
            value={form.prize}
            onChange={onChange}
            placeholder="Ex.: Voucher, dinheiro, destaque, etc."
          />
        </div>

        <div className="form-group">
          <label htmlFor="rules">Regras</label>
          <textarea
            id="rules"
            name="rules"
            rows="4"
            value={form.rules}
            onChange={onChange}
            placeholder="Explique critérios, elegibilidade, regras de submissão..."
          />
        </div>

        {/* Opcional: atrelar a um grupo que você gerencia */}
        <div className="form-group">
          <label htmlFor="group_id">Grupo (opcional)</label>
          <input
            id="group_id"
            name="group_id"
            type="number"
            value={form.group_id}
            onChange={onChange}
            placeholder="ID do grupo (se o concurso for do grupo)"
          />
        </div>

        <div className="form-actions">
          <button type="submit" className="primary-button" disabled={submitting}>
            {submitting ? 'Criando...' : 'Criar concurso'}
          </button>
        </div>
      </form>
    </div>
  );
}

CreateContestPage.propTypes = {
  currentUser: PropTypes.object,
};

export default CreateContestPage;
