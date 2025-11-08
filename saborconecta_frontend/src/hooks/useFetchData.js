// saborconecta_frontend/src/hooks/useFetchData.js

import { useState, useCallback, useEffect } from 'react';
import { parseErrorMessage } from '../utils/errorParser';
import { useInteraction } from '../context/InteractionContext'; // Usar o caminho direto

export const useFetchData = (apiCall, dependencies = [], initialData = null) => {
    const { showToast } = useInteraction();
    const [data, setData] = useState(initialData);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const fetchData = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const response = await apiCall();
            setData(response.results || response); // Lida com respostas paginadas e não paginadas
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(`Não foi possível carregar os dados: ${errorMessage}`);
            showToast(`Não foi possível carregar os dados: ${errorMessage}`, "error");
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, dependencies); // As dependências controlam quando a função de fetch é recriada

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    return { data, loading, error, refetch: fetchData };
};