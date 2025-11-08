// saborconecta_project/saborconecta_frontend/src/ProfilePage.js

import React, { useEffect, useState, useCallback, forwardRef, useImperativeHandle, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { apiService } from './services/api';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faUserPlus, faUserCheck, faBuilding, faEnvelope, faCalendarDays,
  faShoppingCart, faUtensils, faNewspaper, faTrophy, faEdit, faTrashAlt,
  faCheckCircle, faUsers, faLayerGroup, faVideo, faTh, faPlayCircle,
  faMapMarkerAlt, faBirthdayCake, faHeart, faTimes, faAward
} from '@fortawesome/free-solid-svg-icons';
import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import EmptyState from './components/EmptyState';
import PropTypes from 'prop-types';
import { parseErrorMessage } from './utils/errorParser';
import { useInteraction } from './context/InteractionContext';
import { useAuth } from './hooks/useAuth';

const profileFieldLabels = {
  sexo: { 'M': 'Masculino', 'F': 'Feminino', 'O': 'Outro' },
  nivel_cozinha: { 'A': 'Amador', 'I': 'Intermediário', 'C': 'Chefe' },
  melhores_habilidades: { 'D': 'Doces', 'S': 'Salgados' },
};

const cuisineOptions = ["Angolana", "Portuguesa", "Italiana", "Asiática", "Brasileira", "Mediterrânea", "Mexicana", "Indiana", "Francesa"];
const dietaryRestrictionOptions = ["Sem Glúten", "Sem Lactose", "Sem Açúcar", "Low Carb", "Keto", "Sem Nozes"];

// --- INÍCIO DA CORREÇÃO ---
// Removido 'onStartConversation' dos argumentos da função. Agora apenas 'props' e 'ref'.
const ProfilePage = forwardRef((props, ref) => {
// --- FIM DA CORREÇÃO ---
  const { userId } = useParams();
  const navigate = useNavigate();
  const { user: currentUser, setAuthUser } = useAuth();
  
  // A função onStartConversation é agora obtida *apenas* a partir do contexto, resolvendo o erro.
  const { onShowPostDetail, onFollowToggle, showToast, onStartConversation } = useInteraction();

  const [userProfile, setUserProfile] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileError, setProfileError] = useState(null);
  const [isMyProfile, setIsMyProfile] = useState(false);

  const [userContent, setUserContent] = useState([]);
  const [loadingContent, setLoadingContent] = useState(true);
  const [contentError, setContentError] = useState(null);

  const [activeTab, setActiveTab] = useState('posts');
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);

  const [editingFirstName, setEditingFirstName] = useState('');
  const [editingLastName, setEditingLastName] = useState('');
  const [editingEmail, setEditingEmail] = useState('');
  const [editingPhoneNumber, setEditingPhoneNumber] = useState('');
  const [editingCountry, setEditingCountry] = useState('');
  const [editingCity, setEditingCity] = useState('');
  const [editingSex, setEditingSex] = useState('');
  const [editingBirthday, setEditingBirthday] = useState('');
  const [editingFavoriteDish, setEditingFavoriteDish] = useState('');
  const [editingCookingLevel, setEditingCookingLevel] = useState('');
  const [editingBestSkills, setEditingBestSkills] = useState('');
  const [editingBio, setEditingBio] = useState('');
  const [editingAvatar, setEditingAvatar] = useState(null);
  const [editingAvatarPreview, setEditingAvatarPreview] = useState(null);
  const avatarInputRef = useRef(null);
  const [editingIsVegan, setEditingIsVegan] = useState(false);
  const [editingPreferredCuisines, setEditingPreferredCuisines] = useState([]);
  const [editingDietaryRestrictions, setEditingDietaryRestrictions] = useState([]);

  const [userBadges, setUserBadges] = useState([]);

  useImperativeHandle(ref, () => ({
    fetchUserProfile: fetchUserProfile
  }));

  const fetchUserProfile = useCallback(async () => {
    setLoadingProfile(true);
    setProfileError(null);
    try {
      const idToFetch = userId || currentUser?.id;
      if (!idToFetch) throw new Error("ID do utilizador não fornecido.");

      const data = await apiService.users.fetchUserDetail(idToFetch);
      setUserProfile(data);
      setIsMyProfile(currentUser?.id === data.id);
      
      const badgesData = await apiService.users.fetchBadges(idToFetch);
      setUserBadges(badgesData?.results || []);

      setEditingFirstName(data.first_name || '');
      setEditingLastName(data.last_name || '');
      setEditingEmail(data.email || '');
      if (data.perfil) {
        setEditingPhoneNumber(data.perfil.numero_telefone || '');
        setEditingCountry(data.perfil.pais || '');
        setEditingCity(data.perfil.cidade || '');
        setEditingSex(data.perfil.sexo || '');
        setEditingBirthday(data.perfil.data_aniversario || '');
        setEditingFavoriteDish(data.perfil.prato_preferido || '');
        setEditingCookingLevel(data.perfil.nivel_cozinha || '');
        setEditingBestSkills(data.perfil.melhores_habilidades || '');
        setEditingBio(data.perfil.bio || '');
        setEditingAvatarPreview(data.perfil.avatar_url || null);
        setEditingIsVegan(data.perfil.is_vegan || false);
        setEditingPreferredCuisines(data.perfil.preferred_cuisines || []);
        setEditingDietaryRestrictions(data.perfil.dietary_restrictions || []);
      }
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      setProfileError(`Não foi possível carregar o perfil: ${errorMessage}`);
      showToast("Erro ao carregar perfil.", "error");
    } finally {
      setLoadingProfile(false);
    }
  }, [userId, currentUser, showToast]);

  const fetchUserContent = useCallback(async (tab) => {
    const idToFetch = userId || currentUser?.id;
    if (!idToFetch) return;

    setLoadingContent(true);
    setContentError(null);
    setUserContent([]);
  
    try {
      let publicacoes = [];
      let receitas = [];

      if (tab === 'posts') {
        const [pubResponse, recResponse] = await Promise.all([
            apiService.publicacoes.fetchList(`autor_id=${idToFetch}`),
            apiService.receitas.fetchList(`autor_id=${idToFetch}`)
        ]);
        publicacoes = pubResponse.results || [];
        receitas = recResponse.results || [];
      } else if (tab === 'videos') {
        const [pubResponse, recResponse] = await Promise.all([
            apiService.publicacoes.fetchList(`autor_id=${idToFetch}&media_type=video`),
            apiService.receitas.fetchList(`autor_id=${idToFetch}&media_type=video`)
        ]);
        publicacoes = pubResponse.results || [];
        receitas = recResponse.results || [];
      }

      const mappedPublicacoes = publicacoes.map(item => ({ ...item, type: 'publicacao', date_sort: new Date(item.data_publicacao) }));
      const mappedReceitas = receitas.map(item => ({ ...item, type: 'receita', date_sort: new Date(item.data_criacao) }));

      const combined = [...mappedPublicacoes, ...mappedReceitas].sort((a, b) => b.date_sort.getTime() - a.date_sort.getTime());
      setUserContent(combined);

    } catch (err) {
      const msg = parseErrorMessage(err);
      setContentError(`Não foi possível carregar o conteúdo: ${msg}`);
      showToast("Erro ao carregar conteúdo do perfil.", "error");
    } finally {
      setLoadingContent(false);
    }
  }, [userId, currentUser, showToast]);
  
  useEffect(() => {
    fetchUserProfile();
  }, [fetchUserProfile]);

  useEffect(() => {
    if (userProfile?.id) {
      fetchUserContent(activeTab);
    }
  }, [userProfile, activeTab, fetchUserContent]);

  const handleAvatarChange = useCallback((e) => {
    const file = e.target.files[0];
    if (file) {
      setEditingAvatar(file);
      setEditingAvatarPreview(URL.createObjectURL(file));
    }
  }, []);

  const handleRemoveAvatar = useCallback(() => {
    setEditingAvatar(null);
    setEditingAvatarPreview(null);
    if (avatarInputRef.current) avatarInputRef.current.value = null;
  }, []);

  const handleUpdateProfile = useCallback(async (e) => {
    e.preventDefault();
    setLoadingProfile(true);
    setProfileError(null);

    const formData = new FormData();
    formData.append('first_name', editingFirstName);
    formData.append('last_name', editingLastName);
    formData.append('email', editingEmail);

    const perfilData = {
      numero_telefone: editingPhoneNumber, pais: editingCountry, cidade: editingCity,
      sexo: editingSex, data_aniversario: editingBirthday || null, prato_preferido: editingFavoriteDish,
      nivel_cozinha: editingCookingLevel, melhores_habilidades: editingBestSkills,
      is_vegan: editingIsVegan, bio: editingBio,
      preferred_cuisines: editingPreferredCuisines, dietary_restrictions: editingDietaryRestrictions,
    };

    Object.keys(perfilData).forEach(key => {
        const value = perfilData[key];
        if (value !== null && value !== undefined) {
            formData.append(`perfil.${key}`, Array.isArray(value) ? JSON.stringify(value) : value);
        }
    });
    
    if (editingAvatar) {
        formData.append('perfil.avatar', editingAvatar);
    } else if (editingAvatarPreview === null && userProfile.perfil?.avatar_url) {
        formData.append('clear_avatar', 'true');
    }

    try {
      const updatedProfileData = await apiService.users.updateProfile(currentUser.id, formData);
      
      setUserProfile(updatedProfileData);
      setAuthUser(prevUser => ({ ...prevUser, ...updatedProfileData }));
      
      setShowEditProfileModal(false);
      showToast("Perfil atualizado com sucesso!", "success");
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      setProfileError(errorMessage);
      showToast(errorMessage, 'error');
    } finally {
      setLoadingProfile(false);
    }
  }, [
    editingFirstName, editingLastName, editingEmail, editingPhoneNumber, editingCountry, editingCity,
    editingSex, editingBirthday, editingFavoriteDish, editingCookingLevel, editingBestSkills, editingBio,
    editingAvatar, editingAvatarPreview, editingIsVegan, editingPreferredCuisines, editingDietaryRestrictions,
    setAuthUser, currentUser, showToast, userProfile
  ]);

  const handleToggleFollow = useCallback(async () => {
    await onFollowToggle(userProfile.id);
    fetchUserProfile();
  }, [userProfile, onFollowToggle, fetchUserProfile]);

  const handleDeletePost = useCallback(async (postId, postType) => {
    if (window.confirm("Tem a certeza que deseja excluir?")) {
      try {
        if (postType === 'publicacao') await apiService.publicacoes.delete(postId);
        else if (postType === 'receita') await apiService.receitas.delete(postId);
        showToast("Excluído com sucesso!", "success");
        fetchUserContent(activeTab);
      } catch (err) {
        showToast(`Erro ao excluir: ${parseErrorMessage(err)}`, 'error');
      }
    }
  }, [showToast, fetchUserContent, activeTab]);

  const getCoverUrl = (item) => {
    if (item.type === 'publicacao') {
      return item.imagens?.[0]?.image_url || item.video_thumbnail_url;
    }
    return item.image_url || item.video_thumbnail_url;
  };
  
  const getTextFallback = (item) => {
    const txt = item.texto || item.descricao || item.titulo || '';
    return txt.slice(0, 80) + (txt.length > 80 ? '…' : '');
  };

  const renderContentGrid = () => {
    if (loadingContent) return <LoadingSpinner text="A carregar..." />;
    if (contentError) return <ErrorMessage title="Erro" message={contentError} onRetry={() => fetchUserContent(activeTab)} />;
    if (userContent.length === 0) return <EmptyState title="Nenhum Conteúdo" message="Não há nada para mostrar aqui." />;
  
    return (
      <div className="ig-grid">
        {userContent.map((item) => {
          const cover = getCoverUrl(item);
          const likes = Number(item.adoros_count || 0);
          const comments = Number(item.comentarios_count || 0);
          const isMyPost = isMyProfile && (item.autor?.id === currentUser.id);
  
          return (
            <div key={`${item.type}-${item.id}`} className={`ig-tile ${!cover ? 'ig-tile--no-media' : ''}`}>
              <button className="ig-open" onClick={() => onShowPostDetail(item)}>
                {cover ? <img src={cover} alt="" className="ig-img" /> : <div className="ig-no-media"><span>{getTextFallback(item)}</span></div>}
                {(item.video_url) && <FontAwesomeIcon icon={faPlayCircle} className="video-overlay-icon" />}
                <div className="ig-overlay">
                  <span>❤️ {likes}</span>
                  <span>💬 {comments}</span>
                </div>
              </button>
              {isMyPost && (
                <div className="ig-actions">
                  <button className="ig-action ig-action--edit" onClick={() => onShowPostDetail(item)} title="Editar / Ver detalhes"><FontAwesomeIcon icon={faEdit} /></button>
                  <button className="ig-action ig-action--delete" onClick={() => handleDeletePost(item.id, item.type)} title="Excluir"><FontAwesomeIcon icon={faTrashAlt} /></button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };
  
  if (loadingProfile) {
    return <div className="main-middle"><LoadingSpinner text="Carregando perfil..." /></div>;
  }
  if (profileError) {
    return <div className="main-middle"><ErrorMessage title="Erro no Perfil" message={profileError} onRetry={fetchUserProfile} /></div>;
  }
  if (!userProfile) {
    return <div className="main-middle"><EmptyState title="Perfil não encontrado" message="O perfil solicitado não existe." icon={faUserPlus} /></div>;
  }
  
  const isFollowing = userProfile.is_following;

  return (
    <div className="profile-page-container">
      <div className="profile-header-section">
        <img src={userProfile.perfil?.avatar_url || 'https://placehold.co/150x150/cccccc/FFFFFF?text=AVATAR'} alt="Avatar do Usuário" className="profile-avatar" />
        <h2>{userProfile.first_name} {userProfile.last_name} (@{userProfile.username})</h2>
        
        {userProfile.perfil?.bio && <p className="profile-bio">{userProfile.perfil.bio}</p>}
        
        <div className="profile-details-icons">
          {userProfile.perfil?.cidade && <span><FontAwesomeIcon icon={faMapMarkerAlt} /> {userProfile.perfil.cidade}</span>}
          {userProfile.perfil?.data_aniversario && <span><FontAwesomeIcon icon={faBirthdayCake} /> {new Date(userProfile.perfil.data_aniversario).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' })}</span>}
          {userProfile.perfil?.prato_preferido && <span><FontAwesomeIcon icon={faHeart} /> Adora {userProfile.perfil.prato_preferido}</span>}
        </div>

        <div className="profile-actions">
          {isMyProfile ? (
            <>
              <button onClick={() => setShowEditProfileModal(true)} className="action-button primary-button"><FontAwesomeIcon icon={faEdit} /> Editar Perfil</button>
              {userProfile.is_establishment_owner && userProfile.establishment_info ? (
                <button onClick={() => navigate(`/establishment/${userProfile.establishment_info.id}`)} className="action-button"><FontAwesomeIcon icon={faBuilding} /> Painel do Negócio</button>
              ) : (
                <button onClick={() => navigate('/register-establishment')} className="action-button secondary-button"><FontAwesomeIcon icon={faBuilding} /> Registrar Negócio</button>
              )}
            </>
          ) : (
            currentUser && (
              <>
                <button className={`action-button ${isFollowing ? 'secondary-button' : 'primary-button'}`} onClick={handleToggleFollow}>
                  <FontAwesomeIcon icon={isFollowing ? faUserCheck : faUserPlus} /> {isFollowing ? 'Seguindo' : 'Seguir'}
                </button>
                <button onClick={() => onStartConversation(userProfile.id)} className="action-button secondary-button"><FontAwesomeIcon icon={faEnvelope} /> Mensagem</button>
              </>
            )
          )}
        </div>
      </div>

     {/* ==================================================================== */}
      {/* 1. ESTATÍSTICAS PRINCIPAIS (INTERATIVAS)             */}
      {/* ==================================================================== */}
      <div className="profile-stats">
        <div className="stat-item">
          <strong>{userProfile.publicacoes_count || 0}</strong>
          <span>Publicações</span>
        </div>
        <button className="stat-item clickable" onClick={() => {/* Lógica para abrir modal de seguidores */}}>
          <strong>{userProfile.followers_count || 0}</strong>
          <span>Seguidores</span>
        </button>
        <button className="stat-item clickable" onClick={() => {/* Lógica para abrir modal de quem segue */}}>
          <strong>{userProfile.following_count || 0}</strong>
          <span>Seguindo</span>
        </button>
      </div>

      {/* ==================================================================== */}
      {/* 2. PAINEL DE ATIVIDADE E CONQUISTAS                   */}
      {/* ==================================================================== */}
      <div className="profile-highlights-section">
        <h3>Destaques e Conquistas</h3>
        <div className="highlights-grid">
          {/* Estatísticas Secundárias como Destaques */}
          <div className="highlight-item">
            <FontAwesomeIcon icon={faUtensils} />
            <strong>{userProfile.receitas_count || 0}</strong>
            <span>Receitas Criadas</span>
          </div>
          <div className="highlight-item">
            <FontAwesomeIcon icon={faLayerGroup} />
            <strong>{userProfile.collections_count || 0}</strong>
            <span>Coleções</span>
          </div>
          <div className="highlight-item">
            <FontAwesomeIcon icon={faCalendarDays} />
            <strong>{userProfile.meal_plans_count || 0}</strong>
            <span>Planos de Refeição</span>
          </div>
          <div className="highlight-item">
            <FontAwesomeIcon icon={faShoppingCart} />
            <strong>{userProfile.shopping_lists_count || 0}</strong>
            <span>Listas de Compras</span>
          </div>
          {/* Exibe os badges dinamicamente */}
          {userBadges.length > 0 && userBadges.map(badge => (
            <div key={badge.id} className="highlight-item trophy" title={badge.description}>
              <img src={badge.icon_url} alt={badge.name} />
              <strong>{badge.name}</strong>
            </div>
          ))}
        </div>
      </div>
      
      <div className="profile-posts-section">
        <div className="profile-tabs">
            <button className={activeTab === 'posts' ? 'active' : ''} onClick={() => setActiveTab('posts')}><FontAwesomeIcon icon={faTh} /><span>POSTS</span></button>
            <button className={activeTab === 'videos' ? 'active' : ''} onClick={() => setActiveTab('videos')}><FontAwesomeIcon icon={faVideo} /><span>VÍDEOS</span></button>
        </div>
        {renderContentGrid()}
      </div>

      {showEditProfileModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <button onClick={() => setShowEditProfileModal(false)} className="close-modal-button" aria-label="Fechar"><FontAwesomeIcon icon={faTimes} /></button>
            <h3>Editar Perfil</h3>
            <form onSubmit={handleUpdateProfile} className="edit-profile-form" noValidate>
                <div className="form-column">
                    <h4>Informações da Conta</h4>
                    <input type="text" placeholder="Primeiro Nome" value={editingFirstName} onChange={(e) => setEditingFirstName(e.target.value)} required />
                    <input type="text" placeholder="Último Nome" value={editingLastName} onChange={(e) => setEditingLastName(e.target.value)} required />
                    <input type="email" placeholder="Email" value={editingEmail} onChange={(e) => setEditingEmail(e.target.value)} required />
                    <textarea placeholder="Sua biografia..." value={editingBio} onChange={(e) => setEditingBio(e.target.value)} rows="3" />
                </div>
                <div className="form-column">
                    <h4>Informações Pessoais</h4>
                    <input type="tel" placeholder="Número de Telefone" value={editingPhoneNumber} onChange={(e) => setEditingPhoneNumber(e.target.value)} />
                    <input type="text" placeholder="País" value={editingCountry} onChange={(e) => setEditingCountry(e.target.value)} />
                    <input type="text" placeholder="Cidade" value={editingCity} onChange={(e) => setEditingCity(e.target.value)} />
                    <select value={editingSex} onChange={(e) => setEditingSex(e.target.value)}>
                        <option value="">Sexo</option>
                        <option value="M">Masculino</option>
                        <option value="F">Feminino</option>
                        <option value="O">Outro</option>
                    </select>
                    <div>
                        <label className="input-label">Data de Aniversário</label>
                        <input type="date" value={editingBirthday} onChange={(e) => setEditingBirthday(e.target.value)} />
                    </div>
                </div>
                <div className="form-column">
                    <h4>Preferências Culinárias</h4>
                    <input type="text" placeholder="Prato Preferido" value={editingFavoriteDish} onChange={(e) => setEditingFavoriteDish(e.target.value)} />
                    <select value={editingCookingLevel} onChange={(e) => setEditingCookingLevel(e.target.value)}>
                        <option value="">Nível na cozinha</option>
                        <option value="A">Amador</option>
                        <option value="I">Intermediário</option>
                        <option value="C">Chefe</option>
                    </select>
                    <select value={editingBestSkills} onChange={(e) => setEditingBestSkills(e.target.value)}>
                        <option value="">Melhores habilidades</option>
                        <option value="D">Doces</option>
                        <option value="S">Salgados</option>
                    </select>
                    
                    <div className="checkbox-group">
                        <input type="checkbox" id="editingIsVegan" checked={editingIsVegan} onChange={(e) => setEditingIsVegan(e.target.checked)} />
                        <label htmlFor="editingIsVegan">Sou Vegano(a)</label>
                    </div>

                    <div className="multi-checkbox-group">
                        <label>Culinárias Preferidas:</label>
                        {cuisineOptions.map(cuisine => (
                            <div key={cuisine}>
                                <input type="checkbox" id={`edit-cuisine-${cuisine}`} value={cuisine} checked={editingPreferredCuisines.includes(cuisine)}
                                    onChange={(e) => {
                                        const { value, checked } = e.target;
                                        setEditingPreferredCuisines(prev => checked ? [...prev, value] : prev.filter(item => item !== value));
                                    }}
                                />
                                <label htmlFor={`edit-cuisine-${cuisine}`}>{cuisine}</label>
                            </div>
                        ))}
                    </div>
                    <div className="multi-checkbox-group">
                        <label>Restrições Dietéticas:</label>
                        {dietaryRestrictionOptions.map(restriction => (
                            <div key={restriction}>
                                <input type="checkbox" id={`edit-restriction-${restriction}`} value={restriction} checked={editingDietaryRestrictions.includes(restriction)}
                                    onChange={(e) => {
                                        const { value, checked } = e.target;
                                        setEditingDietaryRestrictions(prev => checked ? [...prev, value] : prev.filter(item => item !== value));
                                    }}
                                />
                                <label htmlFor={`edit-restriction-${restriction}`}>{restriction}</label>
                            </div>
                        ))}
                    </div>
                </div>
                <div className="form-column">
                    <h4>Foto de Perfil</h4>
                    <div className="avatar-upload-section">
                        {editingAvatarPreview && <img src={editingAvatarPreview} alt="Pré-visualização do Avatar" className="current-avatar-preview" />}
                        <label htmlFor="avatar-upload" className="file-upload-label"><FontAwesomeIcon icon={faEdit} /> Mudar Avatar</label>
                        <input type="file" id="avatar-upload" accept="image/*" onChange={handleAvatarChange} ref={avatarInputRef} style={{ display: 'none' }} />
                        {editingAvatarPreview && <button type="button" onClick={handleRemoveAvatar} className="remove-avatar-button"><FontAwesomeIcon icon={faTrashAlt} /> Remover Avatar</button>}
                    </div>
                </div>
                <div className="modal-actions">
                    <button type="submit" disabled={loadingProfile} className="primary-button">{loadingProfile ? 'Salvando...' : 'Salvar Alterações'}</button>
                    <button type="button" onClick={() => setShowEditProfileModal(false)} className="secondary-button">Cancelar</button>
                </div>
                {profileError && <p className="error-message">{profileError}</p>}
            </form>
          </div>
        </div>
      )}
    </div>
  );
});

ProfilePage.displayName = 'ProfilePage';

// --- INÍCIO DA CORREÇÃO ---
// Limpeza final: a prop onStartConversation já não é necessária.
ProfilePage.propTypes = {};
// --- FIM DA CORREÇÃO ---

export default ProfilePage;