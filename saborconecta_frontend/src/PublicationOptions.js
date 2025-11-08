// saborconecta_project/saborconecta_frontend/src/PublicationOptions.js

import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCamera, faUtensils, faVideo, faTimes } from '@fortawesome/free-solid-svg-icons';
import PropTypes from 'prop-types';

function PublicationOptions({ onSelectPublicacao, onSelectReceita, onSelectLive, onCancel, showToast }) {
  return (
    <div className="publication-options-modal-overlay">
      <div className="publication-options-modal">
        <h3>Criar Publicação</h3>
        <button onClick={onCancel} className="close-modal-button" aria-label="Fechar opções de publicação"><FontAwesomeIcon icon={faTimes} /></button>
        <div className="options-grid">
          <button onClick={onSelectPublicacao} className="option-button">
            <FontAwesomeIcon icon={faCamera} /> Publicação Normal
          </button>
          <button onClick={onSelectReceita} className="option-button">
            <FontAwesomeIcon icon={faUtensils} /> Publicar Receita
          </button>
          <button onClick={() => showToast("Funcionalidade 'Live' em desenvolvimento!", "info")} className="option-button live-button">
            <FontAwesomeIcon icon={faVideo} /> Entrar em Direto
          </button>
        </div>
        <button onClick={onCancel} className="cancel-publication-button">Cancelar</button>
      </div>
    </div>
  );
}

PublicationOptions.propTypes = {
  onSelectPublicacao: PropTypes.func.isRequired,
  onSelectReceita: PropTypes.func.isRequired,
  onSelectLive: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired,
  showToast: PropTypes.func.isRequired,
};

export default PublicationOptions;