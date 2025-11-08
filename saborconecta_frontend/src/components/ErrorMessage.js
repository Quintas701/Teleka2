// saborconecta_project/saborconecta_frontend/src/components/ErrorMessage.js

import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faExclamationTriangle } from '@fortawesome/free-solid-svg-icons';

/**
 * Componente para exibir mensagens de erro.
 * Pode incluir um botão de "Tentar Novamente" se uma função `onRetry` for fornecida.
 * @param {object} props - As propriedades do componente.
 * @param {string} props.title - O título da mensagem de erro (padrão: "Ocorreu um erro").
 * @param {string} props.message - A mensagem de descrição do erro (padrão: "Por favor, tente novamente.").
 * @param {function} [props.onRetry] - Função de callback para ser executada ao clicar em "Tentar Novamente".
 */
function ErrorMessage({ title = "Ocorreu um erro", message = "Por favor, tente novamente.", onRetry = null }) {
    return (
        <div className="error-message-container">
            <FontAwesomeIcon icon={faExclamationTriangle} size="2x" color="#dc3545" />
            <h2>{title}</h2>
            <p>{message}</p>
            {onRetry && <button onClick={onRetry} className="retry-button">Tentar Novamente</button>}
        </div>
    );
}

export default ErrorMessage;