// saborconecta_frontend/src/ReceitaForm.js

import React, { useState, useEffect, useCallback, useRef } from 'react';
import PropTypes from 'prop-types';
import { apiService } from './services/api';
import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faTimes, faUtensils, faVideo, faImage, faPlusCircle, faMinusCircle, faUser, faUsers
} from '@fortawesome/free-solid-svg-icons';
import { parseErrorMessage } from './utils/errorParser';

function ReceitaForm({
  onSave,
  currentUser,
  editingReceita,
  onCancelEdit,
  showToast,
  groupId,
}) {
  const [titulo, setTitulo] = useState(editingReceita?.titulo || '');
  const [descricao, setDescricao] = useState(editingReceita?.descricao || '');
  const [ingredientes, setIngredientes] = useState(editingReceita?.ingredientes || '');
  const [tempoPreparo, setTempoPreparo] = useState(editingReceita?.tempo_preparo_min || '');
  const [tempoCozimento, setTempoCozimento] = useState(editingReceita?.tempo_cozimento_min || '');
  const [rendimento, setRendimento] = useState(editingReceita?.rendimento || '');
  const [dificuldade, setDificuldade] = useState(editingReceita?.dificuldade || 'F');
  const [categoria, setCategoria] = useState(editingReceita?.categoria || '');
  const [videoType, setVideoType] = useState(editingReceita?.video_type || 'POST');

  // mídia principal
  const [imageFile, setImageFile] = useState(null);
  const [videoFile, setVideoFile] = useState(null);
  const [clearImage, setClearImage] = useState(false);
  const [clearVideo, setClearVideo] = useState(false);

  // passos
  const [steps, setSteps] = useState(
    editingReceita?.passos?.length
      ? editingReceita.passos.map((s) => ({
          ...s,
          tempImagePreview: s.image_url || null,
          tempVideoPreview: s.video_url || null,
          image: null,
          video: null,
        }))
      : [{ order: 1, description: '', image: null, video: null, tempImagePreview: null, tempVideoPreview: null }]
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const imageInputRef = useRef(null);
  const videoInputRef = useRef(null);
  const stepImageInputRefs = useRef({});
  const stepVideoInputRefs = useRef({});

  // Proprietário (perfil pessoal ou grupo administrado)
  const [managedGroups, setManagedGroups] = useState([]);
  const [ownerType, setOwnerType] = useState('user'); // 'user' | 'group'
  const [selectedGroupId, setSelectedGroupId] = useState(null);

  // Reset quando muda edição
  useEffect(() => {
    if (editingReceita) {
      setTitulo(editingReceita.titulo || '');
      setDescricao(editingReceita.descricao || '');
      setIngredientes(editingReceita.ingredientes || '');
      setTempoPreparo(editingReceita.tempo_preparo_min || '');
      setTempoCozimento(editingReceita.tempo_cozimento_min || '');
      setRendimento(editingReceita.rendimento || '');
      setDificuldade(editingReceita.dificuldade || 'F');
      setCategoria(editingReceita.categoria || '');
      setVideoType(editingReceita.video_type || 'POST');

      setSteps(
        editingReceita.passos?.length
          ? editingReceita.passos.map((s) => ({
              ...s,
              tempImagePreview: s.image_url || null,
              tempVideoPreview: s.video_url || null,
              image: null,
              video: null,
            }))
          : [{ order: 1, description: '', image: null, video: null, tempImagePreview: null, tempVideoPreview: null }]
      );

      // Proprietário
      if (editingReceita.grupo?.id) {
        setOwnerType('group');
        setSelectedGroupId(editingReceita.grupo.id);
      } else {
        setOwnerType('user');
        setSelectedGroupId(null);
      }
    } else {
      // novo
      setTitulo('');
      setDescricao('');
      setIngredientes('');
      setTempoPreparo('');
      setTempoCozimento('');
      setRendimento('');
      setDificuldade('F');
      setCategoria('');
      setVideoType('POST');
      setImageFile(null);
      setVideoFile(null);
      setClearImage(false);
      setClearVideo(false);
      setSteps([{ order: 1, description: '', image: null, video: null, tempImagePreview: null, tempVideoPreview: null }]);
      setOwnerType('user');
      setSelectedGroupId(null);
    }
    setError(null);
  }, [editingReceita]);

  // Carregar grupos administrados
  useEffect(() => {
    (async () => {
      if (!currentUser?.id) return;
      try {
        setLoading(true);
        const resp = await apiService.users.getManagedGroups(currentUser.id);
        const groups = resp?.results || [];
        setManagedGroups(groups);

        if (groupId && groups.some((g) => String(g.id) === String(groupId))) {
          setOwnerType('group');
          setSelectedGroupId(groupId);
        }
      } catch (err) {
        console.error('Erro ao carregar grupos gerenciados:', err);
        showToast?.('Erro ao carregar seus grupos gerenciados.', 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, [currentUser, groupId, showToast]);

  // handlers de mídia principal
  const handleImageChange = (e) => {
    setImageFile(e.target.files?.[0] || null);
    if (e.target.files?.[0]) {
      setVideoFile(null);
      setClearVideo(true);
    }
    setError(null);
  };

  const handleVideoChange = (e) => {
    setVideoFile(e.target.files?.[0] || null);
    if (e.target.files?.[0]) {
      setImageFile(null);
      setClearImage(true);
    }
    setError(null);
  };

  const handleClearImage = () => {
    setImageFile(null);
    setClearImage(true);
    if (imageInputRef.current) imageInputRef.current.value = '';
  };

  const handleClearVideo = () => {
    setVideoFile(null);
    setClearVideo(true);
    if (videoInputRef.current) videoInputRef.current.value = '';
  };

  // passos
  const addStep = useCallback(() => {
    setSteps((prev) => [
      ...prev,
      { order: prev.length + 1, description: '', image: null, video: null, tempImagePreview: null, tempVideoPreview: null },
    ]);
  }, []);

  const removeStep = useCallback((index) => {
    setSteps((prev) => prev.filter((_, i) => i !== index).map((s, i) => ({ ...s, order: i + 1 })));
  }, []);

  const handleStepChange = useCallback((index, field, value) => {
    setSteps((prev) =>
      prev.map((s, i) => {
        if (i !== index) return s;
        const next = { ...s, [field]: value };
        if (field === 'image') {
          next.video = null;
          next.tempVideoPreview = null;
          next.tempImagePreview = value ? URL.createObjectURL(value) : null;
        }
        if (field === 'video') {
          next.image = null;
          next.tempImagePreview = null;
          next.tempVideoPreview = value ? URL.createObjectURL(value) : null;
        }
        return next;
      })
    );
  }, []);

  const handleRemoveStepMedia = useCallback((index, mediaType) => {
    setSteps((prev) =>
      prev.map((s, i) => {
        if (i !== index) return s;
        if (mediaType === 'image') {
          return { ...s, image: null, tempImagePreview: null, clear_image: true };
        }
        if (mediaType === 'video') {
          return { ...s, video: null, tempVideoPreview: null, clear_video: true };
        }
        return s;
      })
    );
    if (mediaType === 'image' && stepImageInputRefs.current[index]) stepImageInputRefs.current[index].value = '';
    if (mediaType === 'video' && stepVideoInputRefs.current[index]) stepVideoInputRefs.current[index].value = '';
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (!titulo.trim() || (!ingredientes.trim() && steps.length === 0)) {
      const msg = 'Título e Ingredientes ou Passos são obrigatórios.';
      setError(msg);
      showToast?.(msg, 'error');
      setLoading(false);
      return;
    }

    const fd = new FormData();
    fd.append('titulo', titulo.trim());
    if (descricao?.trim()) fd.append('descricao', descricao.trim());
    if (ingredientes?.trim()) fd.append('ingredientes', ingredientes.trim());
    if (tempoPreparo !== '' && tempoPreparo !== null) fd.append('tempo_preparo_min', String(tempoPreparo));
    if (tempoCozimento !== '' && tempoCozimento !== null) fd.append('tempo_cozimento_min', String(tempoCozimento));
    if (rendimento?.trim()) fd.append('rendimento', rendimento.trim());
    if (dificuldade) fd.append('dificuldade', dificuldade);
    if (categoria?.trim()) fd.append('categoria', categoria.trim());

    // mídia principal — backend usa campo 'imagem' e 'video'
    if (imageFile) {
      fd.append('imagem', imageFile);
    } else if (clearImage && editingReceita?.image_url) {
      fd.append('clear_imagem', 'true');
    }

    if (videoFile) {
      fd.append('video', videoFile);
      fd.append('video_type', videoType || 'POST');
    } else if (clearVideo && editingReceita?.video_url) {
      // limpar vídeo existente
      fd.append('clear_video', 'true');
    } else if (editingReceita?.video_url && !clearVideo) {
      // mantendo vídeo existente: ainda podemos alterar o tipo
      fd.append('video_type', videoType || 'POST');
    }
    // IMPORTANTE: não enviar video_type quando não há vídeo (novo ou existente)

    // Proprietário (envie o id no campo esperado pelo backend)
    if (ownerType === 'group' && selectedGroupId) {
      fd.append('grupo', String(selectedGroupId)); // <-- CORRIGIDO AQUI
    }

    // Passos (JSON leve)
    const stepsData = steps.map((s, idx) => ({
      id: s.id ?? undefined,
      order: Number(s.order ?? idx + 1),
      description: s.description || '',
    }));
    fd.append('passos', JSON.stringify(stepsData));

    // Mídias dos passos
    steps.forEach((s, idx) => {
      if (s.image) {
        fd.append(`passos[${idx}][image]`, s.image);
      } else if (s.clear_image && !s.tempImagePreview) {
        fd.append(`passos[${idx}][clear_image]`, 'true');
      }
      if (s.video) {
        fd.append(`passos[${idx}][video]`, s.video);
      } else if (s.clear_video && !s.tempVideoPreview) {
        fd.append(`passos[${idx}][clear_video]`, 'true');
      }
    });

    try {
      await onSave(fd); // o pai decide se cria/atualiza via apiService.receitas
    } catch (err) {
      const msg = parseErrorMessage(err);
      setError(msg);
      showToast?.(`Erro ao salvar receita: ${msg}`, 'error');
      console.error('Erro ao salvar receita:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="receita-form-container">
        <h2>
          <FontAwesomeIcon icon={faUtensils} /> {editingReceita ? 'Editar Receita' : 'Criar Nova Receita'}
        </h2>

        <form onSubmit={handleSubmit}>
          {/* Proprietário */}
          <div className="owner-selection-group">
            <label>Publicar como:</label>

            <div className="radio-group">
              <input
                type="radio"
                id="owner-user"
                value="user"
                checked={ownerType === 'user'}
                onChange={() => setOwnerType('user')}
                disabled={loading}
              />
              <label htmlFor="owner-user">
                <FontAwesomeIcon icon={faUser} /> Seu perfil pessoal
              </label>
            </div>

            {managedGroups.length > 0 && (
              <div className="radio-group">
                <input
                  type="radio"
                  id="owner-group"
                  value="group"
                  checked={ownerType === 'group'}
                  onChange={() => setOwnerType('group')}
                  disabled={loading}
                />
                <label htmlFor="owner-group">
                  <FontAwesomeIcon icon={faUsers} /> Um grupo que você administra
                </label>

                {ownerType === 'group' && (
                  <select
                    value={selectedGroupId || ''}
                    onChange={(e) => setSelectedGroupId(e.target.value)}
                    disabled={loading}
                    required
                  >
                    <option value="">Selecione um grupo</option>
                    {managedGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {ownerType === 'group' && !selectedGroupId && managedGroups.length > 0 && (
              <p className="form-info-text error-message">Por favor, selecione um grupo.</p>
            )}
          </div>

          {/* Campos principais */}
          <div className="form-group">
            <label htmlFor="titulo">Título *</label>
            <input
              type="text"
              id="titulo"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              required
              disabled={loading}
            />
          </div>

          <div className="form-group">
            <label htmlFor="descricao">Descrição (Opcional)</label>
            <textarea
              id="descricao"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              rows="3"
              disabled={loading}
            />
          </div>

          <div className="form-group">
            <label htmlFor="ingredientes">Ingredientes *</label>
            <textarea
              id="ingredientes"
              value={ingredientes}
              onChange={(e) => setIngredientes(e.target.value)}
              rows="5"
              placeholder="Um ingrediente por linha. Ex: 2 xícaras de farinha"
              disabled={loading}
            />
          </div>

          <div className="form-group-grid">
            <div className="form-group">
              <label htmlFor="tempoPreparo">Tempo de Preparo (min)</label>
              <input
                type="number"
                id="tempoPreparo"
                value={tempoPreparo}
                onChange={(e) => setTempoPreparo(e.target.value)}
                min="0"
                disabled={loading}
              />
            </div>
            <div className="form-group">
              <label htmlFor="tempoCozimento">Tempo de Cozimento (min)</label>
              <input
                type="number"
                id="tempoCozimento"
                value={tempoCozimento}
                onChange={(e) => setTempoCozimento(e.target.value)}
                min="0"
                disabled={loading}
              />
            </div>
            <div className="form-group">
              <label htmlFor="rendimento">Rendimento</label>
              <input
                type="text"
                id="rendimento"
                value={rendimento}
                onChange={(e) => setRendimento(e.target.value)}
                placeholder="Ex: 4 porções"
                disabled={loading}
              />
            </div>
            <div className="form-group">
              <label htmlFor="dificuldade">Dificuldade</label>
              <select
                id="dificuldade"
                value={dificuldade}
                onChange={(e) => setDificuldade(e.target.value)}
                disabled={loading}
              >
                <option value="F">Fácil</option>
                <option value="M">Médio</option>
                <option value="D">Difícil</option>
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="categoria">Categoria (Ex: Sobremesa)</label>
              <input
                type="text"
                id="categoria"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                placeholder="Ex: Sobremesa, Jantar"
                disabled={loading}
              />
            </div>
          </div>

          {/* Mídia principal */}
          <div className="media-upload-section">
            <h4>Mídia Principal (opcional, imagem OU vídeo)</h4>

            <div className="form-group file-input-wrapper">
              <label htmlFor="image-upload" className="file-upload-label">
                <FontAwesomeIcon icon={faImage} /> Escolher Imagem
              </label>
              <input
                type="file"
                id="image-upload"
                accept="image/*"
                onChange={handleImageChange}
                disabled={loading || !!videoFile || (!!editingReceita?.video_url && !clearVideo)}
                ref={imageInputRef}
                style={{ display: 'none' }}
              />
              {imageFile && (
                <p className="current-file-info">
                  Imagem: {imageFile.name}
                  <button type="button" onClick={handleClearImage} className="remove-file-button-small">
                    <FontAwesomeIcon icon={faTimes} /> Remover
                  </button>
                </p>
              )}
              {editingReceita?.image_url && !imageFile && !clearImage && (
                <p className="current-file-info">
                  Imagem existente.
                  <button type="button" onClick={handleClearImage} className="remove-file-button-small">
                    <FontAwesomeIcon icon={faTimes} /> Limpar Existente
                  </button>
                </p>
              )}
            </div>

            <div className="form-group file-input-wrapper">
              <label htmlFor="video-upload" className="file-upload-label">
                <FontAwesomeIcon icon={faVideo} /> Escolher Vídeo
              </label>
              <input
                type="file"
                id="video-upload"
                accept="video/*"
                onChange={handleVideoChange}
                disabled={loading || !!imageFile || (!!editingReceita?.image_url && !clearImage)}
                ref={videoInputRef}
                style={{ display: 'none' }}
              />
              {videoFile && (
                <p className="current-file-info">
                  Vídeo: {videoFile.name}
                  <button type="button" onClick={handleClearVideo} className="remove-file-button-small">
                    <FontAwesomeIcon icon={faTimes} /> Remover
                  </button>
                </p>
              )}
              {editingReceita?.video_url && !videoFile && !clearVideo && (
                <p className="current-file-info">
                  Vídeo existente.
                  <button type="button" onClick={handleClearVideo} className="remove-file-button-small">
                    <FontAwesomeIcon icon={faTimes} /> Limpar Existente
                  </button>
                </p>
              )}
            </div>

            {(videoFile || (editingReceita?.video_url && !clearVideo)) && (
              <div className="form-group">
                <label htmlFor="videoType">Tipo de Vídeo</label>
                <select id="videoType" value={videoType} onChange={(e) => setVideoType(e.target.value)} disabled={loading}>
                  <option value="POST">Post Normal</option>
                  <option value="REEL">Reel</option>
                </select>
              </div>
            )}
          </div>

          {/* Passo a passo */}
          <div className="recipe-steps-section">
            <h4>Passo a Passo (Opcional)</h4>

            {steps.map((step, index) => (
              <div key={index} className="recipe-step-item">
                <div className="step-header">
                  <h4>Passo {step.order}</h4>
                  {steps.length > 1 && (
                    <button type="button" onClick={() => removeStep(index)} className="remove-step-button">
                      <FontAwesomeIcon icon={faMinusCircle} /> Remover
                    </button>
                  )}
                </div>

                <textarea
                  placeholder="Descreva este passo..."
                  value={step.description}
                  onChange={(e) => handleStepChange(index, 'description', e.target.value)}
                  disabled={loading}
                />

                <div className="step-media-options">
                  <div className="file-input-wrapper">
                    <label htmlFor={`step-image-${index}`} className="file-upload-label">
                      <FontAwesomeIcon icon={faImage} /> Imagem do Passo
                    </label>
                    <input
                      type="file"
                      id={`step-image-${index}`}
                      accept="image/*"
                      onChange={(e) => handleStepChange(index, 'image', e.target.files?.[0] || null)}
                      disabled={loading || !!step.video || !!step.tempVideoPreview}
                      ref={(el) => (stepImageInputRefs.current[index] = el)}
                      style={{ display: 'none' }}
                    />
                    {(step.image || step.tempImagePreview) && (
                      <div className="current-file-info">
                        {step.image ? step.image.name : 'Imagem existente'}
                        <button
                          type="button"
                          onClick={() => handleRemoveStepMedia(index, 'image')}
                          className="remove-file-button-small"
                        >
                          <FontAwesomeIcon icon={faTimes} /> Remover
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="file-input-wrapper">
                    <label htmlFor={`step-video-${index}`} className="file-upload-label">
                      <FontAwesomeIcon icon={faVideo} /> Vídeo do Passo
                    </label>
                    <input
                      type="file"
                      id={`step-video-${index}`}
                      accept="video/*"
                      onChange={(e) => handleStepChange(index, 'video', e.target.files?.[0] || null)}
                      disabled={loading || !!step.image || !!step.tempImagePreview}
                      ref={(el) => (stepVideoInputRefs.current[index] = el)}
                      style={{ display: 'none' }}
                    />
                    {(step.video || step.tempVideoPreview) && (
                      <div className="current-file-info">
                        {step.video ? step.video.name : 'Vídeo existente'}
                        <button
                          type="button"
                          onClick={() => handleRemoveStepMedia(index, 'video')}
                          className="remove-file-button-small"
                        >
                          <FontAwesomeIcon icon={faTimes} /> Remover
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}

            <button type="button" onClick={addStep} className="add-step-button primary-button">
              <FontAwesomeIcon icon={faPlusCircle} /> Adicionar Passo
            </button>
          </div>

          {loading && <LoadingSpinner small />}
          {error && <ErrorMessage message={error} />}

          <div className="form-actions">
            <button type="submit" className="primary-button" disabled={loading}>
              {loading ? 'Salvando...' : editingReceita ? 'Atualizar Receita' : 'Criar Receita'}
            </button>
            <button type="button" onClick={onCancelEdit} className="secondary-button" disabled={loading}>
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

ReceitaForm.propTypes = {
  onSave: PropTypes.func.isRequired, // recebe o FormData e decide create/update
  currentUser: PropTypes.object.isRequired,
  editingReceita: PropTypes.object,
  onCancelEdit: PropTypes.func.isRequired,
  showToast: PropTypes.func.isRequired,
  groupId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
};

export default ReceitaForm;
