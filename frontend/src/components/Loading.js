import React from "react";

/**
 * Overlay com diálogo estilo Windows XP exibido enquanto o Dapp termina de
 * carregar os contratos, lotes e eventos iniciais após conectar a carteira.
 */
export function Loading() {
  return (
    <div className="xp-loading-overlay">
      <div className="xp-window" style={{ width: 340 }}>
        <div className="xp-titlebar">
          <div className="xp-titlebar-left">
            <span className="xp-cross-icon">+</span>
            <span className="xp-title-text">SGLS — Carregando registros</span>
          </div>
        </div>
        <div className="xp-body d-flex align-items-center" style={{ gap: 12 }}>
          <div className="spinner-border spinner-border-sm text-primary" role="status">
            <span className="sr-only">Carregando...</span>
          </div>
          <span>Sincronizando contratos e histórico da blockchain…</span>
        </div>
      </div>
    </div>
  );
}
