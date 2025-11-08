/**
 * Formata um valor em centavos para uma string de moeda dinâmica.
 * @param {number} cents - O valor em centavos.
 * @param {string} currency - O código da moeda (ex: 'AOA', 'BRL', 'USD').
 * @returns {string} - O valor formatado.
 */
export const formatCurrency = (cents, currency = 'AOA') => {
  const value = Number.isFinite(cents) ? cents / 100 : 0;
  // Intl.NumberFormat é o padrão moderno para internacionalização
  return new Intl.NumberFormat('pt-AO', { // Localização base para formatação
    style: 'currency',
    currency: currency,
  }).format(value);
};

export const formatKm = (v) => (Number.isFinite(v) ? `${v.toFixed(v < 10 ? 1 : 0)} km` : '—');