// saborconecta_frontend/src/pages/ChallengesPage.js

import React, { useState, useEffect, useCallback } from 'react';
import { apiService } from '../services/api';
// ... (importe outros componentes como LoadingSpinner, etc.)

function ChallengesPage() {
    const [challenges, setChallenges] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const loadChallenges = async () => {
            setLoading(true);
            try {
                const data = await apiService.challenges.fetchActive();
                setChallenges(data.results || []);
            } catch (err) {
                console.error("Erro ao carregar desafios:", err);
            } finally {
                setLoading(false);
            }
        };
        loadChallenges();
    }, []);

    if (loading) return <LoadingSpinner text="A carregar desafios..." />;

    return (
        <div className="challenges-page-container">
            <h1>Desafios Ativos</h1>
            <div className="challenge-list">
                {challenges.map(challenge => (
                    <div key={challenge.id} className="challenge-card">
                        <h3>{challenge.title}</h3>
                        <p>{challenge.description}</p>
                        <div className="challenge-reward">
                            <span>Recompensa:</span>
                            <img src={challenge.badge_to_award.icon_url} alt={challenge.badge_to_award.name} />
                            <strong>{challenge.badge_to_award.name}</strong>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

export default ChallengesPage;