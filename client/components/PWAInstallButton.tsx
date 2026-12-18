import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'hero' | 'topbar' | 'sidebar' | 'dropdown';
  onAfterAction?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'hero',
  onAfterAction,
}) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isAndroid,
    isInAppBrowser,
    isInIframe,
    canNativeShare,
    triggerInstantInstall,
    openIOSShareSheet,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [iosTipNotice, setIosTipNotice] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const outcome = await triggerInstantInstall();

    if (outcome === 'installed') {
      onAfterAction?.();
      return;
    }

    if (outcome === 'dismissed') {
      // User closed the native Android/Chrome install prompt directly
      return;
    }

    if (outcome === 'shared') {
      setIosTipNotice(true);
      onAfterAction?.();
      return;
    }

    setIosTipNotice(false);
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      setCopiedUrl(false);
    }
  };

  const guideModal =
    showGuide && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="sx-reel-sheet-backdrop align-items-center p-2 p-sm-4"
            role="dialog"
            aria-modal="true"
            aria-label="Instalar Solvex no Celular"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="sx-card w-100 overflow-hidden"
              style={{ maxWidth: 460 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sx-card-header d-flex align-items-center justify-content-between gap-2">
                <span className="d-flex align-items-center gap-2">
                  <i className="fa fa-mobile-screen-button text-danger" />
                  Instalar App Solvex
                </span>
                <button
                  type="button"
                  className="sx-icon-btn"
                  aria-label="Fechar guia"
                  onClick={() => setShowGuide(false)}
                >
                  <i className="fa fa-xmark" />
                </button>
              </div>

              <div className="sx-card-body">
                <div
                  className="d-flex align-items-center gap-3 p-3 rounded-3 mb-3"
                  style={{
                    backgroundColor: '#0d1118',
                    border: '1px solid rgba(226,232,240,0.09)',
                  }}
                >
                  <img
                    src="/pwa-192x192.png"
                    alt="Ícone Solvex"
                    width={52}
                    height={52}
                    className="rounded-3 flex-shrink-0"
                    style={{ border: '1px solid rgba(226,232,240,0.16)' }}
                  />
                  <div className="min-w-0">
                    <div className="fw-bold text-light">Solvex Cybersecurity</div>
                    <div className="small text-secondary">
                      App em tela cheia · Acesso rápido na tela inicial
                    </div>
                  </div>
                </div>

                {isInIframe && (
                  <div
                    className="p-3 rounded-3 small mb-3"
                    style={{
                      backgroundColor: 'rgba(220,38,38,0.12)',
                      border: '1px solid rgba(220,38,38,0.38)',
                      color: '#fecaca',
                    }}
                  >
                    <div className="fw-semibold mb-2">
                      A instalação direta é bloqueada dentro desta janela embutida.
                    </div>
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '/'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-primary btn-sm w-100"
                    >
                      <i className="fa fa-arrow-up-right-from-square me-2" />
                      Abrir em Aba Direta para Instalar Agora
                    </a>
                  </div>
                )}

                {isInAppBrowser && (
                  <div
                    className="p-3 rounded-3 small mb-3"
                    style={{
                      backgroundColor: 'rgba(217,119,6,0.14)',
                      border: '1px solid rgba(217,119,6,0.38)',
                      color: '#fde68a',
                    }}
                  >
                    Você abriu o site dentro de outro aplicativo. Copie o link abaixo e abra no{' '}
                    <strong>{isIOS ? 'Safari' : 'Google Chrome'}</strong> para instalar na hora.
                  </div>
                )}

                {isIOS ? (
                  <div className="small text-light d-flex flex-column gap-2 mb-3">
                    <div className="fw-semibold text-danger">
                      Instalar no iPhone / iPad (iOS):
                    </div>
                    <div className="d-flex align-items-start gap-2">
                      <span className="badge bg-danger rounded-pill mt-1">1</span>
                      <span>
                        No <strong>Safari</strong>, toque no botão{' '}
                        <strong>Compartilhar</strong>{' '}
                        <i className="fa fa-arrow-up-from-bracket mx-1 text-secondary" /> na barra
                        inferior ou superior.
                      </span>
                    </div>
                    <div className="d-flex align-items-start gap-2">
                      <span className="badge bg-danger rounded-pill mt-1">2</span>
                      <span>
                        Toque em <strong>Adicionar à Tela de Início</strong> e confirme em{' '}
                        <strong>Adicionar</strong>.
                      </span>
                    </div>
                    {canNativeShare && !isInIframe && !isInAppBrowser && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm mt-2"
                        onClick={() => {
                          void openIOSShareSheet();
                        }}
                      >
                        <i className="fa fa-arrow-up-from-bracket me-2" />
                        Abrir Menu Compartilhar Agora
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="small text-light d-flex flex-column gap-2 mb-3">
                    <div className="fw-semibold text-danger">
                      {isAndroid ? 'Instalar no Android:' : 'Instalar no seu dispositivo:'}
                    </div>
                    <div className="d-flex align-items-start gap-2">
                      <span className="badge bg-danger rounded-pill mt-1">1</span>
                      <span>
                        Abra em aba direta no <strong>Google Chrome</strong>,{' '}
                        <strong>Edge</strong> ou <strong>Samsung Internet</strong>.
                      </span>
                    </div>
                    <div className="d-flex align-items-start gap-2">
                      <span className="badge bg-danger rounded-pill mt-1">2</span>
                      <span>
                        Ao tocar em <strong>Instalar</strong> (ou no menu <strong>⋮</strong> &rarr;{' '}
                        <strong>Instalar aplicativo</strong>), a instalação inicia imediatamente.
                      </span>
                    </div>
                  </div>
                )}

                {iosTipNotice && (
                  <div className="alert alert-info py-2 small mb-3">
                    Toque em <strong>Adicionar à Tela de Início</strong> no menu do iPhone.
                  </div>
                )}

                <div className="d-flex flex-wrap justify-content-end gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm flex-grow-1 flex-sm-grow-0"
                    onClick={handleCopyUrl}
                  >
                    <i className={`fa ${copiedUrl ? 'fa-check text-success' : 'fa-copy'} me-2`} />
                    {copiedUrl ? 'Link copiado!' : 'Copiar link'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm flex-grow-1 flex-sm-grow-0"
                    onClick={() => {
                      setShowGuide(false);
                      onAfterAction?.();
                    }}
                  >
                    Fechar
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  const buttonLabel = isInstallable ? 'Instalar Agora' : 'Instalar App';

  if (variant === 'topbar') {
    return (
      <>
        <button
          type="button"
          className="btn btn-secondary btn-sm d-inline-flex align-items-center gap-1 px-2 px-sm-3 text-nowrap"
          title="Instalar App no Celular"
          aria-label="Instalar App no Celular"
          onClick={handleClick}
        >
          <i className="fa fa-download text-danger" />
          <span className="d-sm-none">Instalar</span>
          <span className="d-none d-sm-inline">{buttonLabel}</span>
        </button>
        {guideModal}
      </>
    );
  }

  if (variant === 'dropdown') {
    return (
      <>
        <button type="button" className="dropdown-item" onClick={handleClick}>
          <i className="fa fa-mobile-screen-button me-2 text-danger" />
          {isInstallable ? 'Instalar App Agora' : 'Instalar App no Celular'}
        </button>
        {guideModal}
      </>
    );
  }

  if (variant === 'sidebar') {
    return (
      <>
        <button
          type="button"
          className="sx-sidebar-link w-100 text-start border-0"
          style={{
            background: 'rgba(220,38,38,0.1)',
            border: '1px solid rgba(220,38,38,0.3)',
            color: '#f8fafc',
          }}
          onClick={handleClick}
        >
          <i className="fa fa-download text-danger" />
          <span>{isInstallable ? 'Instalar App Agora' : 'Instalar App no Celular'}</span>
        </button>
        {guideModal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        className="btn btn-outline-light px-3 py-2 d-inline-flex align-items-center gap-2 text-nowrap"
        style={{
          borderColor: 'rgba(220,38,38,0.45)',
          backgroundColor: 'rgba(220,38,38,0.14)',
        }}
        onClick={handleClick}
      >
        <i className="fa fa-mobile-screen-button text-danger" />
        <span>{isInstallable ? 'Instalar App Agora' : 'Instalar App no Celular'}</span>
      </button>
      {guideModal}
    </>
  );
};
