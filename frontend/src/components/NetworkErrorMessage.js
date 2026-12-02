import React from "react";

/**
 * Banner vermelho (Bootstrap alert) usado para exibir mensagens de erro
 * de conexão ou rede na tela de login, com botão para fechar (`dismiss`).
 */
export function NetworkErrorMessage({ message, dismiss }) {
  return (
    <div className="alert alert-danger" role="alert">
      {message}
      <button
        type="button"
        className="close"
        data-dismiss="alert"
        aria-label="Close"
        onClick={dismiss}
      >
        <span aria-hidden="true">&times;</span>
      </button>
    </div>
  );
}
