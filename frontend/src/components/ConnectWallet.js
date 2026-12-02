import React from "react";

import { NetworkErrorMessage } from "./NetworkErrorMessage";

/**
 * Tela inicial exibida quando o usuário tem MetaMask instalado, mas ainda não
 * conectou a carteira (ou ocorreu algum erro de conexão/rede).
 *
 * Props:
 * - `connectWallet`: função chamada ao clicar no botão "Connect Wallet"
 * - `networkError`: mensagem de erro opcional exibida no topo
 * - `dismiss`: função para fechar o banner de erro
 */
export function ConnectWallet({ connectWallet, networkError, dismiss }) {
  return (
    <div className="container">
      <div className="row justify-content-md-center">
        <div className="col-12 text-center">
          {/* Exibe erro de conexão, rede incorreta ou contrato não encontrado */}
          {networkError && (
            <NetworkErrorMessage 
              message={networkError} 
              dismiss={dismiss} 
            />
          )}
        </div>
        <div className="col-6 p-4 text-center">
          <p>Please connect to your wallet.</p>
          <button
            className="btn btn-warning"
            type="button"
            onClick={connectWallet}
          >
            Connect Wallet
          </button>
        </div>
      </div>
    </div>
  );
}
