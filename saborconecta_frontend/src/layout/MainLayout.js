import React from 'react';
import PropTypes from 'prop-types';

/**
 * Layout básico da aplicação.
 * Se você já tiver um Header/Sidebar/Footer, pode importá-los aqui.
 * Mantive minimalista para não criar novas dependências.
 */
function MainLayout({ children }) {
  return (
    <div className="app-root">
      {/* Header opcional */}
      {/* <Header /> */}

      <main className="app-main">
        {children}
      </main>

      {/* Footer opcional */}
      {/* <Footer /> */}
    </div>
  );
}

MainLayout.propTypes = {
  children: PropTypes.node,
};

export default MainLayout;
