// saborconecta_project/saborconecta_frontend/src/utils/errorParser.js

/**
 * Função auxiliar para parsear e formatar mensagens de erro da API.
 * Tenta extrair mensagens de validação detalhadas de objetos de erro JSON.
 * @param {Error|Object} err - O objeto de erro. Pode ser um Error de `fetch` ou um objeto de erro JSON.
 * @returns {string} - Uma mensagem de erro formatada.
 */
export const parseErrorMessage = (err) => {
    let message = err?.message || "Ocorreu um erro inesperado.";
    let parsedError = null;

    // Tenta converter a mensagem de erro para um objeto JSON, se for uma string JSON.
    // Se 'err' já for um objeto diretamente, usa-o.
    if (typeof message === 'string') {
        try {
            parsedError = JSON.parse(message);
        } catch (e) {
            // Não é uma string JSON, mantém a mensagem original.
        }
    } else if (typeof err === 'object' && err !== null) {
        // Se 'err' já é um objeto JSON direto (ex: de uma resposta .json()), usa-o.
        parsedError = err;
    }

    if (parsedError) {
        if (parsedError.detail) return parsedError.detail;
        if (typeof parsedError === 'object') {
            // Junta todas as mensagens de objetos/arrays aninhados
            return Object.values(parsedError).flat().map(msg => {
                if (typeof msg === 'object' && msg !== null) {
                    return Object.values(msg).flat().join('; ');
                }
                return msg;
            }).join('; ');
        }
    }
    // Tratamento para "Failed to fetch" ou outros erros de rede/servidor
    if (message.includes("Failed to fetch") || message.includes("NetworkError")) {
        return "Erro de conexão com o servidor. Verifique sua conexão ou tente novamente.";
    }
    return message;
};