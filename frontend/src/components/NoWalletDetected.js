import React from "react";

/**
 * Tela exibida quando `window.ethereum` não existe no navegador
 * (ou seja, nenhuma extensão de carteira Ethereum como MetaMask está instalada).
 */
export function NoWalletDetected() {
  return (
    <div className="xp-dialog-wrap">
      <div className="xp-window xp-dialog">
        <div className="xp-titlebar">
          <div className="xp-titlebar-left">
            <span className="xp-cross-icon">+</span>
            <span className="xp-title-text">SGLS — Carteira não detectada</span>
          </div>
          <div className="xp-win-controls" aria-hidden="true">
            <span className="xp-win-btn xp-win-btn-close">×</span>
          </div>
        </div>

        <div className="xp-body">
          <div className="alert alert-warning mb-3">
            Nenhuma carteira Ethereum foi detectada neste navegador.
          </div>
          <p className="mb-2">
            Para operar o sistema, instale a extensão{" "}
            <a href="https://metamask.io" target="_blank" rel="noopener noreferrer">
              MetaMask
            </a>{" "}
            ou{" "}
            <a
              href="https://www.coinbase.com/wallet"
              target="_blank"
              rel="noopener noreferrer"
            >
              Coinbase Wallet
            </a>{" "}
            e recarregue a página.
          </p>
        </div>

        <div className="xp-statusbar">
          <div className="xp-status-pane xp-status-pane-grow">
            Status: módulo Web3 indisponível
          </div>
        </div>
      </div>
    </div>
  );
}
