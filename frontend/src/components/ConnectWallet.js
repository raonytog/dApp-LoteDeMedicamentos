import React from "react";

import { NetworkErrorMessage } from "./NetworkErrorMessage";

/**
 * Tela inicial exibida quando o usuário tem MetaMask instalado, mas ainda não
 * conectou a carteira (ou ocorreu algum erro de conexão/rede).
 * Estilizada como uma janela de autenticação de sistema hospitalar Windows XP.
 *
 * Props:
 * - `connectWallet`: função chamada ao clicar no botão "Conectar carteira"
 * - `networkError`: mensagem de erro opcional exibida no topo
 * - `dismiss`: função para fechar o banner de erro
 */
export function ConnectWallet({ connectWallet, networkError, dismiss }) {
  return (
    <div className="xp-dialog-wrap">
      <div className="xp-window xp-dialog">
        <div className="xp-titlebar">
          <div className="xp-titlebar-left">
            <span className="xp-cross-icon">+</span>
            <span className="xp-title-text">SGLS — Autenticação do Operador</span>
          </div>
          <div className="xp-win-controls" aria-hidden="true">
            <span className="xp-win-btn">_</span>
            <span className="xp-win-btn xp-win-btn-close">×</span>
          </div>
        </div>

        <div className="xp-body">
          {/* Exibe erro de conexão, rede incorreta ou contrato não encontrado */}
          {networkError && (
            <NetworkErrorMessage message={networkError} dismiss={dismiss} />
          )}

          <p className="mb-2">
            <strong>Sistema de Gestão de Lotes de Suprimentos Hospitalares</strong>
          </p>
          <p className="mb-3" style={{ color: "#333333" }}>
            Conecte sua carteira Ethereum (MetaMask) para acessar os registros de
            lotes, movimentações de custódia e histórico on-chain.
          </p>

          <div className="d-flex justify-content-end">
            <button
              className="btn btn-primary"
              type="button"
              onClick={connectWallet}
            >
              Conectar carteira (MetaMask)
            </button>
          </div>
        </div>

        <div className="xp-statusbar">
          <div className="xp-status-pane xp-status-pane-grow">
            Aguardando identificação da carteira…
          </div>
          <div className="xp-status-pane">v1.0</div>
        </div>
      </div>
    </div>
  );
}
