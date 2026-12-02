# Guia de Estudo do Frontend (dApp Lotes de Suprimento)

Este guia explica como o frontend do projeto funciona, como o **React** conversa com os **smart contracts** via **ethers.js v5** e **MetaMask**, e por onde começar a ler o código.

---

## 1. Mapa de arquivos

```text
frontend/
├── public/
│   └── index.html                  # HTML base com <div id="root">
└── src/
    ├── index.js                    # Ponto de entrada: monta <Dapp /> no DOM e carrega Bootstrap
    ├── contracts/                  # Gerado automaticamente por scripts/deploy.js
    │   ├── deployments.json        # Endereço da LoteFactory e bloco de deploy por chainId
    │   ├── LoteFactory.json        # ABI do contrato LoteFactory
    │   └── LoteSuprimento.json     # ABI do contrato LoteSuprimento
    └── components/
        ├── Dapp.js                 # Coração da aplicação (toda a lógica Web3 + interface)
        ├── ConnectWallet.js        # Tela de login com o MetaMask
        ├── NetworkErrorMessage.js  # Banner de erro exibido na tela de login
        ├── NoWalletDetected.js     # Aviso quando window.ethereum não está instalado
        └── Loading.js              # Spinner exibido enquanto carrega contratos e logs
```

> **Nota:** Outros arquivos antigos do boilerplate do Hardhat (`Transfer.js`, `NoTokensMessage.js`, `TransactionErrorMessage.js`, `WaitingForTransactionMessage.js`) não são importados por `Dapp.js`.

---

## 2. Fluxo geral de funcionamento

```text
Navegador abre a página
        │
        ▼
window.ethereum existe? ── Não ──▶ <NoWalletDetected />
        │ Sim
        ▼
Usuário conectado?      ── Não ──▶ <ConnectWallet /> (botão chama connect())
        │ Sim                                   │
        │                                       ├─ eth_requestAccounts (pede conta)
        │                                       └─ ensureNetwork() (troca/adiciona Sepolia)
        ▼
useEffect de inicialização roda:
  1. Lê deployments.json[CHAIN_ID]
  2. Cria Web3Provider(window.ethereum) e confere getCode(address)
  3. Instancia LoteFactory com Signer (leitura + escrita)
  4. Chama refresh() -> lê papéis e todos os lotes ativos
  5. Busca logs históricos (getLogs) desde deployBlock
  6. Assina eventos ao vivo (provider.on)
        │
        ▼
ready === true ──▶ Renderiza abas (Consulta, Minha cadeia, Fabricante, Admin, Eventos)
```

---

## 3. Conceitos-chave usados em `Dapp.js`

### Provider vs. Signer (ethers.js v5)
- **Provider (`new ethers.providers.Web3Provider(window.ethereum)`)**: conexão de **leitura** com a blockchain. Chamadas `view` (como `c.estado()`, `c.custodiante()`, `factory.isAdmin()`) não custam gas nem abrem o MetaMask.
- **Signer (`provider.getSigner(account)`)**: representa a carteira conectada com permissão de **escrita**. Qualquer transação (`addLote`, `transferirCustodia`, `alterarEstado`, `delLote`, etc.) passa pelo helper `send()`, abre o pop-up do MetaMask e aguarda `await tx.wait()` até ser confirmada em bloco.

### ABI e `deployments.json`
- A **ABI** (`LoteFactory.json`, `LoteSuprimento.json`) descreve as funções, tipos de parâmetros e eventos do contrato Solidity.
- `deployments.json` guarda, por `chainId` (`11155111` para Sepolia, `31337` para Hardhat local), o endereço da `LoteFactory` e o `deployBlock` (usado como `fromBlock` ao consultar eventos históricos, evitando varrer a blockchain desde o bloco 0).

### Eventos on-chain e Histórico
- `ethers.utils.Interface` decodifica logs brutos em objetos legíveis (`parseEv`).
- O histórico de cada lote não fica armazenado em arrays gigantes no contrato (o que seria caro em gas): ele é reconstruído no frontend a partir dos eventos `LoteCriado`, `EstadoAlterado` e `CustodiaTransferida`.
- Os codenomes de administradores e fabricantes também são reconstruídos via `useMemo` a partir dos eventos `AdministradorAdicionado`, `FabricanteAdicionado` e `FabricanteRemovido`.

### Hooks do React usados em `Dapp.js`
| Hook | Como é usado no projeto |
| --- | --- |
| `useState` | Controla conta conectada, lista de lotes, feed de eventos, abas, formulários e mensagens de erro/sucesso. |
| `useRef` | Guarda valores que não devem disparar re-render (`api`, `accRef`, `seen` para deduplicar logs, `refreshSeq` para evitar *race condition*). |
| `useMemo` | Recalcula `names` e `cadastros` apenas quando o `feed` de eventos muda. |
| `useCallback` | Mantém `refresh` e `addLog` estáveis para não recriar listeners do `useEffect` à toa. |
| `useEffect` | (1) Escuta troca de conta/rede no MetaMask; (2) Inicializa contratos e eventos ao conectar; (3) Busca timestamps de blocos sob demanda (`tsCache`). |

### Conversões importantes entre JS e Solidity
- **String curta → `bytes32`**: `ethers.utils.formatBytes32String(nome)` (e `parseBytes32String` na leitura).
- **Texto da bula → hash `bytes32`**: `ethers.utils.id(texto)` calcula `keccak256` do texto no navegador; apenas o hash vai para a blockchain.
- **Datas**: JavaScript trabalha em milissegundos (`Date.now()`); Solidity trabalha em segundos Unix (`Math.floor(ms / 1000)`).

---

## 4. Como rodar localmente para estudar

- **Conectando na Sepolia (padrão):**
  ```bash
  cd frontend
  npm start
  ```
- **Conectando no Hardhat local (`31337`):**
  ```bash
  cd frontend
  REACT_APP_CHAIN_ID=31337 npm start
  ```
- **Build de produção (mesmo usado no GitHub Pages):**
  ```bash
  cd frontend
  CI=true npm run build
  ```
