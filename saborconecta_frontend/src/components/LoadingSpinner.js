// saborconecta_project/saborconecta_frontend/src/components/LoadingSpinner.js

import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faSpinner } from '@fortawesome/free-solid-svg-icons';

/**
 * Componente de spinner de carregamento.
 * Exibe um ícone de carregamento giratório e uma mensagem de texto.
 * @param {object} props - As propriedades do componente.
 * @param {string} props.text - O texto a ser exibido junto ao spinner (padrão: "A carregar...").
 */
function LoadingSpinner({ text = "A carregar..." }) {
    return (
        <div className="loading-spinner-container">
            <FontAwesomeIcon icon={faSpinner} spin size="2x" />
            <p>{text}</p>
        </div>
    );
}

export default LoadingSpinner;