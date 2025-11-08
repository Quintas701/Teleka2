import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheckCircle, faExclamationCircle, faInfoCircle, faTimes } from '@fortawesome/free-solid-svg-icons';

function NotificationToast({ id, message, type = 'info', onClose, duration = 3000, action }) {
  const [isVisible, setIsVisible] = useState(true);
  const [remaining, setRemaining] = useState(duration);
  const startedAt = useRef(Date.now());
  const timer = useRef(null);
  const paused = useRef(false);

  const startTimer = () => {
    if (duration <= 0) return; // persistente
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setIsVisible(false);
      onClose?.(id);
    }, remaining);
  };

  useEffect(() => {
    setRemaining(duration);
    startedAt.current = Date.now();
    startTimer();
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, type, duration, id]);

  const onMouseEnter = () => {
    if (duration <= 0) return;
    if (!paused.current) {
      paused.current = true;
      const elapsed = Date.now() - startedAt.current;
      setRemaining((r) => Math.max(0, r - elapsed));
      clearTimeout(timer.current);
    }
  };

  const onMouseLeave = () => {
    if (duration <= 0) return;
    if (paused.current) {
      paused.current = false;
      startedAt.current = Date.now();
      startTimer();
    }
  };

  if (!isVisible) return null;

  const iconByType = {
    success: faCheckCircle,
    error: faExclamationCircle,
    info: faInfoCircle,
    warning: faExclamationCircle
  };

  const toastClass = `notification-toast ${type}`;

  return (
    <div className={toastClass} role="alert" aria-live="assertive" onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
      <div className="toast-icon">
        <FontAwesomeIcon icon={iconByType[type] || faInfoCircle} />
      </div>
      <div className="toast-content">
        <p>{message}</p>
        {action?.label && (
          <button
            className="toast-action-button"
            onClick={() => {
              try { action.onClick?.(); } finally { setIsVisible(false); onClose?.(id); }
            }}
          >
            {action.label}
          </button>
        )}
      </div>
      <button className="toast-close-button" onClick={() => { setIsVisible(false); onClose?.(id); }} aria-label="Fechar notificação">
        <FontAwesomeIcon icon={faTimes} />
      </button>
    </div>
  );
}

NotificationToast.propTypes = {
  id: PropTypes.string,
  message: PropTypes.string.isRequired,
  type: PropTypes.oneOf(['success', 'error', 'info', 'warning']),
  onClose: PropTypes.func.isRequired,
  duration: PropTypes.number,
  action: PropTypes.shape({
    label: PropTypes.string.isRequired,
    onClick: PropTypes.func
  })
};

export default NotificationToast;
