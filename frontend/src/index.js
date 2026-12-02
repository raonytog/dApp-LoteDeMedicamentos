/**
 * Ponto de entrada da aplicação React.
 *
 * O HTML base (`public/index.html`) possui uma `<div id="root"></div>`.
 * Aqui o React monta o componente raiz `<Dapp />` dentro dessa div e
 * importa o CSS global do Bootstrap usado na estilização da interface.
 */

import React from "react";
import ReactDOM from "react-dom/client";
import { Dapp } from "./components/Dapp";

// Estilos prontos do Bootstrap (botões, cartões, abas, alertas, grid)
import "bootstrap/dist/css/bootstrap.css";

const root = ReactDOM.createRoot(document.getElementById("root"));

root.render(
  // StrictMode ajuda a detectar efeitos colaterais no desenvolvimento
  // (em modo dev, pode executar alguns useEffects duas vezes de propósito).
  <React.StrictMode>
    <Dapp />
  </React.StrictMode>
);
