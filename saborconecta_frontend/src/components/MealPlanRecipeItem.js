// saborconecta_project/saborconecta_frontend/src/components/MealPlanRecipeItem.js

import React, { useCallback } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTimes, faEye } from '@fortawesome/free-solid-svg-icons'; // faEye para ver detalhes da receita
import { useInteraction } from '../App'; // Para onShowPostDetail, showToast

function MealPlanRecipeItem({ mealPlanRecipe, canEdit, onRemoveRecipe, onShowPostDetail, showToast }) {
    const { recipe_info: recipe } = mealPlanRecipe; // Desestrutura a receita aninhada

    const handleRemoveClick = useCallback(() => {
        if (!canEdit) {
            showToast("Você não tem permissão para remover esta receita.", "error");
            return;
        }
        onRemoveRecipe(mealPlanRecipe.id);
    }, [canEdit, mealPlanRecipe.id, onRemoveRecipe, showToast]);

    const handleViewRecipeClick = useCallback(() => {
        if (recipe) {
            onShowPostDetail(recipe); // Usa a função de mostrar detalhes de post global
        } else {
            showToast("Detalhes da receita não disponíveis.", "error");
        }
    }, [recipe, onShowPostDetail, showToast]);

    if (!recipe) return null; // Não renderiza se não houver informações da receita

    return (
        <div className="meal-plan-recipe-item-card">
            <img 
                src={recipe.image_url || `https://placehold.co/60x60/cccccc/FFFFFF?text=${recipe.titulo?.charAt(0).toUpperCase() || 'R'}`} 
                alt={recipe.titulo || 'Receita'} 
                className="recipe-item-thumbnail" 
                onClick={handleViewRecipeClick}
            />
            <div className="recipe-item-info">
                <span className="recipe-item-title" onClick={handleViewRecipeClick}>
                    {recipe.titulo}
                </span>
                {recipe.autor && (
                    <span className="recipe-item-author">Por: {recipe.autor.nome_completo || recipe.autor.username}</span>
                )}
                <span className="recipe-item-meta">
                    {recipe.dificuldade && `Dificuldade: ${recipe.dificuldade} | `}
                    {recipe.categoria && `Categoria: ${recipe.categoria}`}
                </span>
            </div>
            <div className="recipe-item-actions">
                <button onClick={handleViewRecipeClick} className="view-recipe-button" aria-label="Ver detalhes da receita">
                    <FontAwesomeIcon icon={faEye} />
                </button>
                {canEdit && (
                    <button onClick={handleRemoveClick} className="remove-recipe-button" aria-label="Remover receita do plano">
                        <FontAwesomeIcon icon={faTimes} />
                    </button>
                )}
            </div>
        </div>
    );
}

MealPlanRecipeItem.propTypes = {
    mealPlanRecipe: PropTypes.shape({
        id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
        recipe_info: PropTypes.shape({
            id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
            titulo: PropTypes.string,
            image_url: PropTypes.string,
            video_url: PropTypes.string,
            autor: PropTypes.object,
            dificuldade: PropTypes.string,
            categoria: PropTypes.string,
        }).isRequired,
        day_of_week: PropTypes.string,
        meal_type: PropTypes.string,
        notes: PropTypes.string,
    }).isRequired,
    canEdit: PropTypes.bool.isRequired,
    onRemoveRecipe: PropTypes.func.isRequired,
    onShowPostDetail: PropTypes.func.isRequired, // Passado do pai para ver detalhes da receita
    showToast: PropTypes.func.isRequired,
};

export default MealPlanRecipeItem;