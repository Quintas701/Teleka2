// saborconecta_project/saborconecta_frontend/src/RegisterForm.js

import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { parseErrorMessage } from './utils/errorParser'; // Caminho de importação corrigido

function RegisterForm({ onRegisterSuccess, showToast }) {
    // Estado consolidado para os campos do formulário
    const [formData, setFormData] = useState({
        first_name: '',
        last_name: '',
        email: '',
        password: '',
        confirm_password: '',
        perfilusuario: {
            numero_telefone: '',
            pais: '',
            cidade: '',
            sexo: '',
            data_aniversario: '',
            prato_preferido: '',
            nivel_cozinha: '',
            melhores_habilidades: '',
        }
    });

    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(false);

    // Handler genérico para a maioria dos inputs
    const handleChange = (e) => {
        const { name, value } = e.target;
        const [section, field] = name.split('.');

        if (section === 'perfilusuario') {
            setFormData(prev => ({
                ...prev,
                perfilusuario: {
                    ...prev.perfilusuario,
                    [field]: value,
                }
            }));
        } else {
            setFormData(prev => ({
                ...prev,
                [name]: value
            }));
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError(null);
        setLoading(true);

        if (formData.password !== formData.confirm_password) {
            const msg = "As senhas não coincidem.";
            setError(msg);
            showToast(msg, 'error');
            setLoading(false);
            return;
        }

        try {
            const perfilData = { ...formData.perfilusuario };
            if (!perfilData.data_aniversario) {
                perfilData.data_aniversario = null;
            }
            if (!perfilData.sexo) {
                perfilData.sexo = '';
            }

            const submissionData = {
                first_name: formData.first_name,
                last_name: formData.last_name,
                email: formData.email,
                password: formData.password,
                confirm_password: formData.confirm_password,
                perfilusuario: perfilData,
            };

            await onRegisterSuccess(submissionData);

        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(errorMessage);
            showToast(`Falha no registo: ${errorMessage}`, 'error');
        } finally {
            setLoading(false);
        }
    };
    
    return (
        <div className="auth-form-container register-form-container">
            <form onSubmit={handleSubmit} noValidate>
                <div className="form-column">
                    <h4>Informações Básicas</h4>
                    <input type="text" placeholder="Primeiro Nome" name="first_name" value={formData.first_name} onChange={handleChange} required />
                    <input type="text" placeholder="Último Nome" name="last_name" value={formData.last_name} onChange={handleChange} required />
                    <input type="email" placeholder="Email" name="email" value={formData.email} onChange={handleChange} required />
                    <input type="password" placeholder="Senha" name="password" value={formData.password} onChange={handleChange} required />
                    <input type="password" placeholder="Confirmar Senha" name="confirm_password" value={formData.confirm_password} onChange={handleChange} required />
                </div>

                <div className="form-column">
                    <h4>Detalhes do Perfil (Opcional)</h4>
                    <input type="tel" placeholder="Número de Telefone" name="perfilusuario.numero_telefone" value={formData.perfilusuario.numero_telefone} onChange={handleChange} />
                    <input type="text" placeholder="País" name="perfilusuario.pais" value={formData.perfilusuario.pais} onChange={handleChange} />
                    <input type="text" placeholder="Cidade" name="perfilusuario.cidade" value={formData.perfilusuario.cidade} onChange={handleChange} />
                    <select name="perfilusuario.sexo" value={formData.perfilusuario.sexo} onChange={handleChange}>
                        <option value="">Sexo</option>
                        <option value="M">Masculino</option>
                        <option value="F">Feminino</option>
                        <option value="O">Outro</option>
                    </select>
                    <div>
                        <label className="input-label-optional">Data de Aniversário</label>
                        <input type="date" name="perfilusuario.data_aniversario" value={formData.perfilusuario.data_aniversario} onChange={handleChange} />
                    </div>
                </div>

                <div className="form-column">
                    <h4>Preferências Culinárias (Opcional)</h4>
                    <input type="text" placeholder="Prato Preferido" name="perfilusuario.prato_preferido" value={formData.perfilusuario.prato_preferido} onChange={handleChange} />
                    <select name="perfilusuario.nivel_cozinha" value={formData.perfilusuario.nivel_cozinha} onChange={handleChange}>
                        <option value="">Nível na cozinha</option>
                        <option value="A">Amador</option>
                        <option value="I">Intermediário</option>
                        <option value="C">Chefe</option>
                    </select>
                    <select name="perfilusuario.melhores_habilidades" value={formData.perfilusuario.melhores_habilidades} onChange={handleChange}>
                        <option value="">Melhores habilidades</option>
                        <option value="D">Doces</option>
                        <option value="S">Salgados</option>
                    </select>
                    
                    <div className="checkbox-group">
                        <input type="checkbox" id="isVegan" name="perfilusuario.is_vegan" checked={formData.perfilusuario.is_vegan} onChange={e => {
                            setFormData(prev => ({
                                ...prev,
                                perfilusuario: {
                                    ...prev.perfilusuario,
                                    is_vegan: e.target.checked
                                }
                            }));
                        }} />
                        <label htmlFor="isVegan">Sou Vegano(a)</label>
                    </div>

                </div>

                <button type="submit" disabled={loading} className="primary-auth-button">
                    {loading ? 'Cadastrando...' : 'Cadastrar'}
                </button>
                {error && <p className="error-message">{error}</p>}
            </form>
        </div>
    );
}

RegisterForm.propTypes = {
    onRegisterSuccess: PropTypes.func.isRequired,
    showToast: PropTypes.func.isRequired,
};

export default RegisterForm;
