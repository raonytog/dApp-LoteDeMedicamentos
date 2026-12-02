/**
 * ============================================================================
 * Dapp.js — Componente principal do frontend do Rastreador de Lotes
 * ============================================================================
 *
 * Arquitetura geral (React + ethers.js v5 + MetaMask):
 * 1. Conexão com a carteira: usa `window.ethereum` (injetado pelo MetaMask)
 *    para pedir a conta do usuário e garantir que ele está na rede correta
 *    (Sepolia por padrão, ou Hardhat local via REACT_APP_CHAIN_ID=31337).
 * 2. Leitura de estado (gratuita, sem gas): usa um `Web3Provider` para chamar
 *    funções `view` do contrato `LoteFactory` e de cada contrato `LoteSuprimento`.
 * 3. Escrita / Transações (consomem gas e exigem assinatura no MetaMask):
 *    usa `provider.getSigner(account)` para instanciar contratos com permissão
 *    de envio de transações (`addLote`, `transferirCustodia`, `alterarEstado`, etc.).
 * 4. Histórico e atualizações em tempo real: busca eventos passados com
 *    `provider.getLogs(...)` a partir do bloco de deploy (`deployBlock`) e
 *    escuta novos eventos com `provider.on(...)`.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ethers } from "ethers";

// Artefatos gerados pelo Hardhat (contêm a ABI — "mapa" das funções e eventos
// de cada contrato) e os endereços implantados por chainId (deployments.json).
import FactoryArtifact from "../contracts/LoteFactory.json";
import LoteArtifact from "../contracts/LoteSuprimento.json";
import deployments from "../contracts/deployments.json";

// Componentes simples de tela (sem regra de negócio):
import { NoWalletDetected } from "./NoWalletDetected";
import { ConnectWallet } from "./ConnectWallet";
import { Loading } from "./Loading";
import { computeEventVisibility, evLoteAddr, filterLoteHistory } from "../utils/eventVisibility";

// ============================================================================
// 1. CONFIGURAÇÃO DE REDE E CONSTANTES
// ============================================================================

// ID da rede alvo: Sepolia (11155111) por padrão. Pode ser sobrescrito em
// desenvolvimento local rodando: REACT_APP_CHAIN_ID=31337 npm start
const CHAIN_ID = Number(process.env.REACT_APP_CHAIN_ID || 11155111);

// O MetaMask exige o chainId em hexadecimal (ex.: 11155111 -> "0xaa36a7").
const CHAIN_HEX = "0x" + CHAIN_ID.toString(16);

// Metadados usados caso o MetaMask ainda não tenha a rede cadastrada (erro 4902).
const NETWORK_PARAMS = {
  11155111: {
    chainId: "0xaa36a7",
    chainName: "Sepolia",
    rpcUrls: ["https://ethereum-sepolia-rpc.publicnode.com"],
    nativeCurrency: { name: "SepoliaETH", symbol: "ETH", decimals: 18 },
    blockExplorerUrls: ["https://sepolia.etherscan.io"],
  },
  31337: {
    chainId: "0x7a69",
    chainName: "Hardhat Localhost",
    rpcUrls: ["http://127.0.0.1:8545"],
    nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
  },
};

// Mapeia o enum `Estado` do Solidity (0, 1, 2, 3) para rótulos legíveis.
const ESTADOS = ["Fabricado", "Recolhido", "Em trânsito", "Entregue"];

// Quantidade de segundos em 1 dia (timestamps na blockchain são em segundos).
const DIA = 86400;

// Interfaces do ethers.js usadas para decodificar logs brutos (tópicos + data)
// em objetos legíveis com nome do evento e argumentos nomeados.
const factoryIface = new ethers.utils.Interface(FactoryArtifact.abi);
const loteIface = new ethers.utils.Interface(LoteArtifact.abi);

// ============================================================================
// 2. FUNÇÕES UTILITÁRIAS
// ============================================================================

/** Abrevia um endereço Ethereum para exibição (ex.: "0x1234…abcd"). */
const short = (a) => (a ? a.slice(0, 6) + "…" + a.slice(-4) : "");

/** Compara dois endereços Ethereum ignorando maiúsculas/minúsculas (checksum). */
const same = (a, b) => a && b && a.toLowerCase() === b.toLowerCase();

/** Verifica se um endereço é nulo (vazio ou 0x0000...0000). */
const isZero = (a) => !a || same(a, ethers.constants.AddressZero);

/**
 * Extrai a mensagem de erro mais útil de exceções lançadas pelo MetaMask,
 * ethers.js ou `require(...)` revertido no contrato Solidity.
 */
const errMsg = (e) =>
  e?.reason || e?.error?.message || e?.data?.message || e?.message || String(e);

/** Valida e normaliza um endereço digitado em formulário antes de enviá-lo. */
const toAddr = (v, campo) => {
  const s = (v || "").trim();
  if (!ethers.utils.isAddress(s))
    throw new Error(`${campo}: endereço inválido (deve começar com 0x e ter 42 caracteres)`);
  return s;
};

/**
 * Garante que o MetaMask está conectado à rede configurada em CHAIN_ID.
 * - Primeiro tenta apenas trocar (`wallet_switchEthereumChain`).
 * - Se a rede não existir no MetaMask (código 4902), pede para adicioná-la
 *   (`wallet_addEthereumChain`) usando NETWORK_PARAMS.
 */
async function ensureNetwork() {
  const cid = await window.ethereum.request({ method: "eth_chainId" });
  if (parseInt(cid, 16) === CHAIN_ID) return;
  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: CHAIN_HEX }],
    });
  } catch (err) {
    if (err.code !== 4902) throw err;
    const params = NETWORK_PARAMS[CHAIN_ID];
    if (!params) throw err;
    await window.ethereum.request({
      method: "wallet_addEthereumChain",
      params: [params],
    });
  }
}

// ============================================================================
// 3. DECODIFICAÇÃO E FORMATAÇÃO DE EVENTOS ON-CHAIN
// ============================================================================

/**
 * Converte um log bruto da blockchain em um objeto padronizado.
 * Se o endereço emissor for o da Factory, usa `factoryIface`; caso contrário,
 * tenta decodificar como um evento de `LoteSuprimento` (`loteIface`).
 * Retorna `null` se o log não pertencer a nenhuma das duas ABIs.
 */
function parseEv(log, factoryAddr) {
  try {
    const isF = same(log.address, factoryAddr);
    const p = (isF ? factoryIface : loteIface).parseLog(log);
    return { src: isF ? "factory" : "lote", name: p.name, args: p.args, address: log.address };
  } catch (e) {
    return null;
  }
}

/** Formata um evento para o feed global (aba "Eventos"). */
function describeEv(ev, nome, loteRef) {
  const a = ev.args;
  switch (ev.name) {
    case "LoteCriado": return `Lote #${a.id} criado por ${nome(a.fabricante)}`;
    case "LoteDeletado": return `Lote #${a.id} deletado`;
    case "FabricanteAdicionado": return `Fabricante "${a.codenome}" adicionado (${short(a.fabricante)})`;
    case "FabricanteRemovido": return `Fabricante "${a.codenome}" removido`;
    case "AdministradorAdicionado": return `Administrador "${a.codenome}" adicionado (${short(a.admin)})`;
    case "AdministradorRemovido": return `Administrador "${a.codenome}" removido`;
    case "EstadoAlterado": return `Lote ${loteRef(ev.address)}: ${ESTADOS[a.anterior]} → ${ESTADOS[a.novo]} (por ${nome(a.por)})`;
    case "TransferenciaCustodiaSolicitada": return `Lote ${loteRef(ev.address)}: transferência solicitada ${nome(a.de)} → ${nome(a.para)}`;
    case "CustodiaTransferida": return `Lote ${loteRef(ev.address)}: custódia ${nome(a.de)} → ${nome(a.para)}`;
    case "CustodiaRecusada": return `Lote ${loteRef(ev.address)}: custódia recusada por ${nome(a.para)} (de ${nome(a.de)})`;
    default: return ev.name;
  }
}

/** Formata um evento para a linha do tempo individual de um lote. */
function describeHist(ev, nome) {
  const a = ev.args;
  if (ev.name === "LoteCriado") return `Lote criado por ${nome(a.fabricante)}`;
  if (ev.name === "EstadoAlterado") return `Estado: ${ESTADOS[a.anterior]} → ${ESTADOS[a.novo]} (por ${nome(a.por)})`;
  if (ev.name === "TransferenciaCustodiaSolicitada") return `Transferência de custódia solicitada de ${nome(a.de)} para ${nome(a.para)}`;
  if (ev.name === "CustodiaTransferida") return `Custódia transferida de ${nome(a.de)} para ${nome(a.para)}`;
  if (ev.name === "CustodiaRecusada") return `Custódia recusada por ${nome(a.para)} (solicitada por ${nome(a.de)})`;
  return ev.name;
}

/**
 * Diz se um item do feed (`f`) pertence ao histórico do lote `l`:
 * - Eventos emitidos pelo próprio contrato do lote (`EstadoAlterado`, `CustodiaTransferida`); ou
 * - O evento `LoteCriado` emitido pela Factory contendo o endereço daquele lote.
 */
const histDe = (f, l) =>
  (f.ev.src === "lote" && same(f.ev.address, l.addr)) ||
  (f.ev.name === "LoteCriado" && same(f.ev.args.lote, l.addr));

// ============================================================================
// 4. SUBCOMPONENTES DE INTERFACE
// ============================================================================

/**
 * Selo colorido indicando a situação de validade do lote:
 * - Vermelho: já vencido
 * - Amarelo: vence em até 30 dias
 * - Verde: data formatada (mais de 30 dias)
 */
function ValidadeBadge({ ts }) {
  const dias = Math.floor((ts - Date.now() / 1000) / DIA);
  if (dias < 0) return <span className="badge badge-danger">vencido</span>;
  if (dias <= 30) return <span className="badge badge-warning">vence em {dias}d</span>;
  return <span className="badge badge-success">{new Date(ts * 1000).toLocaleDateString()}</span>;
}

/**
 * Cartão reutilizável que exibe os dados de um lote e, dependendo das props,
 * mostra ações específicas:
 * - `custody`: controles de transferir custódia e avançar estado (aba "Minha cadeia")
 * - `onSelect`: botão "Ver histórico" (aba "Consulta")
 * - `canDelete`: botão "Deletar lote" (aba "Fabricante")
 */
function LoteCard({
  l, me, nome, busy, custody, canDelete,
  onSelect, onIniciarTransito, onTransfer, onAceitar, onRecusar, onDelete,
}) {
  // Estado local apenas do campo "Novo custodiante" deste cartão.
  const [novo, setNovo] = useState("");
  const nm = nome || short;
  const entregue = l.estado === 3;
  const emTransito = l.estado === 2;
  const temSolicitacao = !isZero(l.custodianteSolicitado);
  return (
    <div className="card mb-3">
      <div className="card-body">
        <div className="card-title">
          <span>REGISTRO #{l.id} — {l.nome}</span>
          <span className="badge badge-info">{ESTADOS[l.estado]}</span>
          <ValidadeBadge ts={l.validade} />
          {l.privacidade && <span className="badge badge-secondary">privado</span>}
          {temSolicitacao && <span className="badge badge-warning">transferência pendente</span>}
        </div>
        <div className="xp-meta-grid">
          <div><span className="xp-meta-label">Quantidade:</span> <b>{l.qtd}</b> un.</div>
          <div><span className="xp-meta-label">Fabricante:</span> {nm(l.fabricante)}</div>
          <div><span className="xp-meta-label">Custodiante:</span> <b>{nm(l.custodiante)}</b>{same(l.custodiante, me) && " (você)"}</div>
          <div><span className="xp-meta-label">Destinatário:</span> {nm(l.destinatario)}</div>
        </div>
        {temSolicitacao && (
          <p className="mb-1">
            <span className="xp-meta-label">Custodiante solicitado:</span>{" "}
            <b>{nm(l.custodianteSolicitado)}</b>{same(l.custodianteSolicitado, me) && " (você)"}
          </p>
        )}
        <p className="mb-1"><span className="xp-meta-label">Contrato:</span> <span className="xp-mono">{l.addr}</span></p>
        <p className="mb-2"><span className="xp-meta-label">Hash da bula:</span> <span className="xp-mono">{l.hash}</span></p>

        {/* Ações do custodiante atual: iniciar trânsito (Fabricado/Recolhido) ou solicitar transferência (Em trânsito). */}
        {custody && same(l.custodiante, me) && !entregue && (
          <div className="form-inline mb-2">
            {!emTransito ? (
              <button className="btn btn-primary" disabled={busy} onClick={() => onIniciarTransito(l)}>
                Iniciar trânsito
              </button>
            ) : (
              <>
                <input
                  className="form-control mr-2"
                  style={{ width: 380 }}
                  placeholder="Novo custodiante (0x…)"
                  value={novo}
                  onChange={(e) => setNovo(e.target.value)}
                />
                <button className="btn btn-outline-primary" disabled={busy} onClick={() => onTransfer(l, novo)}>
                  Solicitar transferência
                </button>
              </>
            )}
          </div>
        )}

        {/* Ações do custodiante solicitado: aceitar ou recusar a transferência pendente. */}
        {custody && emTransito && same(l.custodianteSolicitado, me) && (
          <div className="form-inline mb-2">
            <button className="btn btn-success mr-2" disabled={busy} onClick={() => onAceitar(l)}>
              Aceitar custódia
            </button>
            <button className="btn btn-outline-danger" disabled={busy} onClick={() => onRecusar(l)}>
              Recusar custódia
            </button>
          </div>
        )}

        {onSelect && <button className="btn btn-sm btn-outline-info mr-2" onClick={() => onSelect(l)}>Ver histórico</button>}
        {/* Só é possível deletar lotes que ainda estão no estado Fabricado (0). */}
        {canDelete && l.estado === 0 && (
          <button className="btn btn-sm btn-outline-danger" disabled={busy} onClick={() => onDelete(l)}>
            Deletar lote
          </button>
        )}
      </div>
    </div>
  );
}

/** Wrapper simples de Bootstrap para agrupar `<label>` + campo de formulário. */
const Field = ({ label, children }) => (
  <div className="form-group"><label className="mb-1">{label}</label>{children}</div>
);

// ============================================================================
// 5. COMPONENTE PRINCIPAL: Dapp
// ============================================================================

export function Dapp() {
  // --- Estados de conexão e ciclo de vida ---
  const [account, setAccount] = useState();         // endereço da carteira conectada
  const [ready, setReady] = useState(false);        // true quando contratos e logs terminam de carregar
  const [err, setErr] = useState();                 // erro fatal de conexão/rede (mostrado na tela ConnectWallet)
  const [msg, setMsg] = useState();                 // feedback de transação: { ok: boolean, t: string }
  const [busy, setBusy] = useState(false);          // true enquanto uma transação aguarda mineração

  // --- Estados de navegação e dados lidos da blockchain ---
  const [tab, setTab] = useState("consulta");       // aba ativa
  const [roles, setRoles] = useState({ admin: false, fabricante: false, owner: false }); // papéis da conta na Factory
  const [lotes, setLotes] = useState([]);           // lista de todos os lotes ativos
  const [feed, setFeed] = useState([]);             // histórico de eventos (Factory + Lotes)
  const [busca, setBusca] = useState("");           // filtro por ID na aba "Consulta"
  const [sel, setSel] = useState();                 // ID do lote selecionado para ver histórico detalhado
  const [tsCache, setTsCache] = useState({});       // cache { [numeroDoBloco]: timestampUnix }
  const [deletedPriv, setDeletedPriv] = useState({}); // cache { [addrLower]: boolean } para privacidade de lotes deletados

  // --- Referências mutáveis (`useRef`) ---
  // Usamos `useRef` (e não `useState`) para valores que não precisam disparar
  // re-renderização ao mudar e que precisam ser lidos sempre atualizados dentro
  // de callbacks assíncronos e listeners de eventos:
  const api = useRef({});            // guarda { provider, factory, deploy }
  const accRef = useRef();           // espelho síncrono de `account`
  const seen = useRef(new Set());    // chaves "bloco-logIndex" já processadas (evita duplicatas no feed)
  const refreshSeq = useRef(0);      // contador para descartar respostas antigas de `refresh()` (evita race condition)

  // --- Estados dos formulários controlados ---
  const [fNovo, setFNovo] = useState({ cust: "", qtd: "", nome: "", bula: "", validade: "", privado: false, dest: "" });
  const [aAdm, setAAdm] = useState({ addr: "", nome: "" });
  const [aDelAdm, setADelAdm] = useState("");
  const [aFab, setAFab] = useState({ addr: "", nome: "" });
  const [aDel, setADel] = useState("");

  /**
   * Deriva um dicionário `{ endereco -> codenome }` e a tabela `cadastros`
   * percorrendo os eventos da Factory em ordem cronológica.
   * `useMemo` evita recalcular isso a cada renderização — só roda quando `feed` muda.
   */
  const { names, cadastros } = useMemo(() => {
    const asc = [...feed].sort((a, b) => a.bloco - b.bloco || a.idx - b.idx);
    const names = {}, cad = {};
    for (const { ev } of asc) {
      const a = ev.args;
      if (ev.name === "AdministradorAdicionado") {
        const k = a.admin.toLowerCase();
        names[k] = names[k] || a.codenome;
        cad["a" + k] = { papel: "Administrador", cod: a.codenome, addr: a.admin, ativo: true };
      } else if (ev.name === "AdministradorRemovido") {
        const c = cad["a" + a.admin.toLowerCase()];
        if (c) c.ativo = false;
      } else if (ev.name === "FabricanteAdicionado") {
        const k = a.fabricante.toLowerCase();
        names[k] = names[k] || a.codenome;
        cad["f" + k] = { papel: "Fabricante", cod: a.codenome, addr: a.fabricante, ativo: true };
      } else if (ev.name === "FabricanteRemovido") {
        const c = cad["f" + a.fabricante.toLowerCase()];
        if (c) c.ativo = false;
      }
    }
    return { names, cadastros: Object.values(cad) };
  }, [feed]);

  /**
   * Lê o estado atual na blockchain:
   * 1. Consulta os papéis da conta (`isAdmin`, `isFabricante`) e o maior ID (`_idSequence`).
   * 2. Para cada ID de 1 até `seq`, obtém o endereço do contrato `LoteSuprimento`.
   *    Se o contrato reverter (`CALL_EXCEPTION`), significa que o lote foi deletado e é ignorado.
   * 3. Lê todos os atributos de cada lote em paralelo com `Promise.all`.
   *
   * O contador `refreshSeq` garante que, se dois `refresh()` rodarem ao mesmo tempo,
   * apenas o mais recente atualiza o estado da tela.
   */
  const refresh = useCallback(async () => {
    const { factory, provider } = api.current;
    const me = accRef.current;
    if (!factory || !me) return;
    const mySeq = ++refreshSeq.current;
    const [admin, fabricante, ownerAddr, seq] = await Promise.all([
      factory.isAdmin(me), factory.isFabricante(me), factory.owner(), factory._idSequence(),
    ]);
    const ids = Array.from({ length: seq.toNumber() }, (_, k) => k + 1);
    const results = await Promise.all(
      ids.map(async (i) => {
        let addr;
        try { addr = await factory.getLote(i); }
        catch (e) {
          if (e.code !== "CALL_EXCEPTION" && !/revert/i.test(errMsg(e))) throw e; // erro real de rede
          return null; // lote deletado
        }
        const c = new ethers.Contract(addr, LoteArtifact.abi, provider);
        const [estado, fab, cust, custSol, qtd, nome, val, priv, dest, hash] = await Promise.all([
          c.estado(), c.fabricante(), c.custodiante(), c.custodianteSolicitado(),
          c.qtdSuprimentos(), c.nomeSuprimento(), c.dataValidade(), c.privacidade(),
          c.destinatario(), c.hashMedicamento(),
        ]);
        return {
          id: i, addr, estado, fabricante: fab, custodiante: cust, custodianteSolicitado: custSol,
          qtd: qtd.toString(), nome: ethers.utils.parseBytes32String(nome),
          validade: val.toNumber(), privacidade: priv, destinatario: dest, hash,
        };
      })
    );
    const out = results.filter(Boolean);
    if (mySeq !== refreshSeq.current) return; // chegou um refresh mais novo
    setRoles({ admin, fabricante, owner: same(ownerAddr, me) });
    setLotes(out);
  }, []);

  /**
   * Recebe um log bruto da blockchain, evita duplicatas usando `seen` (`bloco-logIndex`),
   * decodifica com `parseEv` e insere no `feed` ordenado do mais recente para o mais antigo.
   */
  const addLog = useCallback((log) => {
    const key = `${log.blockNumber}-${log.logIndex}`;
    if (seen.current.has(key)) return;
    const ev = parseEv(log, api.current.deploy.address);
    if (!ev) return;
    seen.current.add(key);
    setFeed((f) => [{ key, ev, bloco: log.blockNumber, idx: log.logIndex }, ...f]
      .sort((a, b) => b.bloco - a.bloco || b.idx - a.idx));
  }, []);

  /** Solicita conexão de conta no MetaMask e valida/troca para a rede correta. */
  const connect = async () => {
    try {
      setErr();
      const [addr] = await window.ethereum.request({ method: "eth_requestAccounts" });
      await ensureNetwork();
      accRef.current = addr;
      setAccount(addr);
    } catch (e) { setErr(errMsg(e)); }
  };

  /**
   * Efeito 1: escuta mudanças no MetaMask (troca de conta ou troca de rede).
   * - `accountsChanged`: atualiza a conta ativa e força reinicialização (`ready = false`).
   * - `chainChanged`: recarrega a página (prática recomendada pelo MetaMask).
   */
  useEffect(() => {
    if (!window.ethereum) return;
    const onAcc = ([a]) => {
      if (!a) { setAccount(undefined); setReady(false); return; }
      accRef.current = a; setAccount(a); setReady(false);
    };
    const onChain = () => window.location.reload();
    window.ethereum.on("accountsChanged", onAcc);
    window.ethereum.on("chainChanged", onChain);
    return () => {
      window.ethereum.removeListener("accountsChanged", onAcc);
      window.ethereum.removeListener("chainChanged", onChain);
    };
  }, []);

  /**
   * Efeito 2: roda sempre que uma conta é conectada (`account` muda).
   * 1. Busca o endereço da Factory para `CHAIN_ID` em `deployments.json`.
   * 2. Cria o `Web3Provider` (ponte entre o ethers.js e o MetaMask).
   * 3. Confirma via `getCode` que existe bytecode implantado naquele endereço.
   * 4. Instancia a Factory com o `signer` (para leitura e escrita) e chama `refresh()`.
   * 5. Busca logs passados (`getLogs`) desde `deployBlock` e registra listeners ao vivo (`provider.on`).
   * 6. No cleanup (ao trocar de conta ou desmontar), remove os listeners (`provider.off`).
   */
  useEffect(() => {
    if (!account) return;
    let provider, filters = [];
    (async () => {
      try {
        const deploy = deployments[String(CHAIN_ID)];
        if (!deploy) throw new Error(`Sem deploy para a chain ${CHAIN_ID}. Rode o deploy.js.`);
        provider = new ethers.providers.Web3Provider(window.ethereum);
        provider.pollingInterval = CHAIN_ID === 31337 ? 1000 : 4000;
        if ((await provider.getCode(deploy.address)) === "0x")
          throw new Error("Nenhum contrato em " + deploy.address + ". Rode o deploy.js de novo e recarregue.");
        const factory = new ethers.Contract(deploy.address, FactoryArtifact.abi, provider.getSigner(account));
        api.current = { provider, factory, deploy };

        await refresh();

        // Filtro 1: qualquer evento emitido pela Factory.
        const fFactory = { address: deploy.address };
        // Filtro 2: eventos de estado/custódia emitidos por qualquer contrato de Lote.
        const fLotes = {
          topics: [[
            loteIface.getEventTopic("EstadoAlterado"),
            loteIface.getEventTopic("CustodiaTransferida"),
            loteIface.getEventTopic("TransferenciaCustodiaSolicitada"),
            loteIface.getEventTopic("CustodiaRecusada"),
          ]],
        };
        filters = [fFactory, fLotes];

        for (const f of filters) {
          const past = await provider.getLogs({ ...f, fromBlock: deploy.deployBlock, toBlock: "latest" });
          past.forEach(addLog);
          provider.on(f, (log) => { addLog(log); refresh().catch(() => {}); });
        }
        setReady(true);
      } catch (e) { console.error(e); setErr(errMsg(e)); setAccount(undefined); }
    })();
    return () => { if (provider) filters.forEach((f) => provider.off(f)); };
  }, [account, refresh, addLog]);

  /**
   * Efeito 3: carregamento sob demanda (lazy) da data/hora dos blocos.
   * Os logs trazem apenas o número do bloco; para mostrar data e hora no histórico
   * de um lote selecionado (`sel`), buscamos `getBlock(b).timestamp` apenas para
   * os blocos que ainda não estão em `tsCache`.
   */
  useEffect(() => {
    const l = lotes.find((x) => x.id === sel);
    if (!l || !api.current.provider) return;
    const blocos = [...new Set(feed.filter((f) => histDe(f, l)).map((f) => f.bloco))].filter((b) => tsCache[b] === undefined);
    if (!blocos.length) return;
    let off = false;
    Promise.all(blocos.map(async (b) => [b, (await api.current.provider.getBlock(b)).timestamp]))
      .then((es) => { if (!off) setTsCache((c) => ({ ...c, ...Object.fromEntries(es) })); })
      .catch(() => {});
    return () => { off = true; };
  }, [sel, feed, lotes, tsCache]);

  /**
   * Efeito 3b: carrega a flag `privacidade` de lotes deletados presentes no feed,
   * para que a regra de visibilidade dos administradores (apenas lotes públicos)
   * funcione mesmo após `delLote`.
   */
  useEffect(() => {
    const provider = api.current.provider;
    if (!provider || !feed.length) return;
    const ativos = new Set(lotes.map((l) => l.addr.toLowerCase()));
    const faltando = [
      ...new Set(
        feed
          .map(({ ev }) => evLoteAddr(ev))
          .filter((a) => a && !ativos.has(a) && deletedPriv[a] === undefined)
      ),
    ];
    if (!faltando.length) return;
    let off = false;
    Promise.all(
      faltando.map(async (addr) => {
        try {
          const c = new ethers.Contract(addr, LoteArtifact.abi, provider);
          return [addr, Boolean(await c.privacidade())];
        } catch (e) {
          return [addr, true];
        }
      })
    ).then((es) => {
      if (!off) setDeletedPriv((p) => ({ ...p, ...Object.fromEntries(es) }));
    });
    return () => { off = true; };
  }, [feed, lotes, deletedPriv]);

  /**
   * Calcula os eventos visíveis e a permissão de acesso à aba "Eventos"
   * de acordo com o papel da conta conectada (Admin, Fabricante, Custodiante, Usuário).
   */
  const { feedVisivel, podeVerEventos, custodyCutoff } = useMemo(
    () => computeEventVisibility({ feed, lotes, me: account, roles, deletedPriv }),
    [feed, lotes, account, roles, deletedPriv]
  );

  /** Garante que, ao trocar de conta no MetaMask, o usuário não permaneça em uma aba sem permissão. */
  useEffect(() => {
    if (
      (tab === "eventos" && !podeVerEventos) ||
      (tab === "admin" && !roles.admin) ||
      (tab === "fabricante" && !roles.admin && !roles.fabricante)
    ) {
      setTab("consulta");
    }
  }, [tab, podeVerEventos, roles]);

  /** Desconecta a sessão no frontend e pede ao MetaMask para revogar a permissão da conta. */
  const logout = async () => {
    try {
      // Revoga a permissão no MetaMask para ele pedir a conta de novo no próximo login
      await window.ethereum.request({
        method: "wallet_revokePermissions",
        params: [{ eth_accounts: {} }],
      });
    } catch (e) { /* carteira sem suporte: só limpa o estado do app */ }
    accRef.current = undefined;
    api.current = {};
    seen.current = new Set();
    setAccount(undefined); setReady(false); setErr();
    setLotes([]); setFeed([]); setDeletedPriv({}); setMsg(); setTab("consulta"); setSel();
    setRoles({ admin: false, fabricante: false, owner: false });
  };

  /**
   * Helper central para envio de transações:
   * - Marca `busy = true` para desabilitar botões e evitar envios duplicados.
   * - Executa `fn()` (que abre o pop-up do MetaMask) e aguarda a confirmação em bloco (`tx.wait()`).
   * - Mostra mensagem de sucesso ou erro e chama `refresh()` para sincronizar a tela.
   */
  const send = async (fn, ok) => {
    setBusy(true); setMsg();
    try {
      const tx = await fn();
      await tx.wait();
      setMsg({ ok: true, t: ok });
      await refresh();
    } catch (e) { console.error(e); setMsg({ ok: false, t: errMsg(e) }); }
    finally { setBusy(false); }
  };

  // Atalhos para obter contratos conectados ao `signer` (prontos para enviar transações):
  const factory = () => api.current.factory;
  const loteW = (l) => new ethers.Contract(l.addr, LoteArtifact.abi, api.current.provider.getSigner(account));

  /**
   * Prepara os argumentos do formulário "Novo lote" e chama `factory.addLote(...)`:
   * - `ethers.utils.id(texto)`: calcula o hash keccak256 (bytes32) da bula.
   * - `ethers.utils.formatBytes32String(nome)`: converte texto curto (<= 31 bytes) para bytes32.
   * - `validade`: converte a data do input HTML para timestamp Unix em segundos (fim do dia).
   */
  const criarLote = () => {
    const f = fNovo;
    return send(() => factory().addLote(
      f.cust.trim() ? toAddr(f.cust, "Custodiante") : account, f.qtd, ethers.utils.id(f.bula || ""),
      ethers.utils.formatBytes32String(f.nome),
      Math.floor(new Date(f.validade + "T23:59:59").getTime() / 1000), f.privado, toAddr(f.dest, "Destinatário")
    ), "Lote criado");
  };

  // --- Telas de guarda (renderização condicional antes do app principal) ---
  if (window.ethereum === undefined) return <NoWalletDetected />;
  if (!account || err) {
    return <ConnectWallet connectWallet={connect} networkError={err} dismiss={() => setErr()} />;
  }
  if (!ready) return <Loading />;

  // --- Regras de visibilidade e filtros derivados do estado ---
  const me = account;
  // Lotes privados só são visíveis para o fabricante, custodiante atual, custodiante solicitado ou destinatário.
  const visivel = (l) =>
    !l.privacidade ||
    same(l.fabricante, me) ||
    same(l.custodiante, me) ||
    same(l.custodianteSolicitado, me) ||
    same(l.destinatario, me);
  const visiveis = lotes.filter(visivel);
  // Lotes em que o usuário participa diretamente da entrega (incluindo transferências pendentes para ele).
  const minhaCadeia = lotes.filter(
    (l) => same(l.custodiante, me) || same(l.custodianteSolicitado, me) || same(l.destinatario, me)
  );
  // Lotes que o fabricante (ou admin) pode gerenciar/deletar.
  const meusLotes = lotes.filter((l) => visivel(l) && (roles.admin || same(l.fabricante, me)));
  // Alertas de validade (<= 30 dias ou vencido) para lotes ainda não entregues.
  const alertas = lotes.filter((l) => visivel(l) && (same(l.fabricante, me) || same(l.custodiante, me)) && l.estado !== 3 && l.validade - Date.now() / 1000 <= 30 * DIA);

  // Formatadores de endereço e referência de lote usados nos cartões e eventos.
  const nome = (a) => {
    const c = names[(a || "").toLowerCase()];
    return c ? `${c} (${short(a)})` : short(a);
  };
  const loteRef = (a) => {
    const l = lotes.find((x) => same(x.addr, a));
    return l ? `#${l.id} ${l.nome}` : short(a);
  };

  // Lote selecionado na aba "Consulta" e sua linha do tempo em ordem cronológica.
  // Usuários comuns podem ver o histórico de lotes visíveis aqui (mas não a aba "Eventos").
  const selLote = visiveis.find((l) => l.id === sel);
  const hist = filterLoteHistory({ feed, lote: selLote, me, roles, custodyCutoff });

  // Monta as abas visíveis de acordo com os papéis (Admin / Fabricante / Custodiante / Usuário comum).
  const tabs = [["consulta", "Consulta"], ["cadeia", "Minha cadeia"]];
  if (roles.admin || roles.fabricante) tabs.push(["fabricante", "Fabricante"]);
  if (roles.admin) tabs.push(["admin", "Admin"]);
  if (podeVerEventos) tabs.push(["eventos", "Eventos"]);

  // Helper para criar inputs controlados ligados a um objeto de estado (`obj` / `set`).
  const input = (obj, set, k, ph, type = "text") => (
    <input className="form-control" type={type} placeholder={ph} value={obj[k]} onChange={(e) => set({ ...obj, [k]: e.target.value })} />
  );

  // ==========================================================================
  // 6. RENDERIZAÇÃO (JSX — Janela principal estilo sistema hospitalar XP)
  // ==========================================================================
  const redeNome = NETWORK_PARAMS[CHAIN_ID]?.chainName || `Chain ${CHAIN_ID}`;
  const papelAtual = roles.owner
    ? "Dono (Admin)"
    : roles.admin
      ? "Administrador"
      : roles.fabricante
        ? "Fabricante"
        : "Usuário";

  return (
    <div className="xp-shell">
      <div className="xp-window">
        {/* Barra de título azul clássica do Windows XP */}
        <div className="xp-titlebar">
          <div className="xp-titlebar-left">
            <span className="xp-cross-icon">+</span>
            <span className="xp-title-text">
              SGLS — Sistema de Controle de Lotes de Suprimentos Hospitalares [{redeNome}]
            </span>
          </div>
          <div className="xp-win-controls" aria-hidden="true">
            <span className="xp-win-btn">_</span>
            <span className="xp-win-btn">□</span>
            <span className="xp-win-btn xp-win-btn-close">×</span>
          </div>
        </div>

        {/* Faixa do operador conectado, papel na rede e botão de logout */}
        <div className="xp-toolbar">
          <div className="xp-toolbar-info">
            <span className="xp-role-tag">{papelAtual}</span>
            <span>
              <strong>Operador:</strong>{" "}
              {names[me.toLowerCase()] ? (
                <><b>{names[me.toLowerCase()]}</b> (<span className="xp-mono">{me}</span>)</>
              ) : (
                <span className="xp-mono"><b>{me}</b></span>
              )}
            </span>
          </div>
          <button className="btn btn-sm" onClick={logout}>Encerrar sessão</button>
        </div>

        <div className="xp-body">
          {/* Banners de alerta de validade e retorno da última transação */}
          {alertas.map((l) => (
            <div key={l.id} className="alert alert-warning py-2">
              <strong>Atenção — Lote #{l.id} ({l.nome}):</strong>{" "}
              {l.validade < Date.now() / 1000 ? "VENCIDO" : "validade em menos de 30 dias"}
            </div>
          ))}
          {msg && <div className={"alert " + (msg.ok ? "alert-success" : "alert-danger")}>{msg.t}</div>}
          {busy && <div className="xp-busy-bar">Aguardando confirmação da transação na rede…</div>}

          {/* Barra de navegação por abas estilo Property Sheet */}
          <ul className="nav nav-tabs">
            {tabs.map(([k, t]) => (
              <li className="nav-item" key={k}>
                <button className={"nav-link" + (tab === k ? " active" : "")} onClick={() => setTab(k)}>{t}</button>
              </li>
            ))}
          </ul>

          <div className="xp-tab-panel">
            {/* ABA 1: Consulta pública (lista de lotes visíveis ou histórico de um lote) */}
            {tab === "consulta" && (selLote ? (
              <>
                <button className="btn btn-link px-0 mb-2" onClick={() => setSel()}>← Voltar à lista</button>
                <LoteCard l={selLote} me={me} nome={nome} />
                <h5>Histórico do lote #{selLote.id}</h5>
                <ul className="list-group">
                  {hist.map((f) => (
                    <li key={f.key} className="list-group-item py-2">
                      <small className="text-muted">{tsCache[f.bloco] ? new Date(tsCache[f.bloco] * 1000).toLocaleString() : "bloco " + f.bloco}</small>
                      <br />{describeHist(f.ev, nome)}
                    </li>
                  ))}
                  {hist.length === 0 && <li className="list-group-item">Sem eventos.</li>}
                </ul>
              </>
            ) : (
              <>
                <input className="form-control mb-3" placeholder="Filtrar por ID do lote" value={busca} onChange={(e) => setBusca(e.target.value)} />
                {visiveis.filter((l) => !busca || String(l.id) === busca.trim()).map((l) => (
                  <LoteCard
                    key={l.id}
                    l={l}
                    me={me}
                    nome={nome}
                    onSelect={(x) => setSel(x.id)}
                  />
                ))}
                {visiveis.length === 0 && <p className="mb-0">Nenhum lote visível.</p>}
              </>
            ))}

            {/* ABA 2: Minha cadeia (ações de custodiante: iniciar trânsito, solicitar/aceitar/recusar custódia) */}
            {tab === "cadeia" && (
              <>
                {minhaCadeia.map((l) => (
                  <LoteCard key={l.id} l={l} me={me} nome={nome} busy={busy} custody
                    onIniciarTransito={(x) => send(() => loteW(x).iniciarTransito(), "Lote em trânsito")}
                    onTransfer={(x, to) => send(() => loteW(x).transferirCustodia(toAddr(to, "Novo custodiante")), "Transferência de custódia solicitada")}
                    onAceitar={(x) => send(() => loteW(x).aceitarCustodia(), "Custódia aceita")}
                    onRecusar={(x) => send(() => loteW(x).recusarCustodia(), "Custódia recusada")} />
                ))}
                {minhaCadeia.length === 0 && <p className="mb-0">Você não é custodiante, custodiante solicitado nem destinatário de nenhum lote.</p>}
              </>
            )}

            {/* ABA 3: Fabricante (criação e remoção de lotes) */}
            {tab === "fabricante" && (
              <>
                <h5>Novo lote</h5>
                <div className="row">
                  <div className="col-md-6"><Field label="Custodiante inicial (vazio = você)">{input(fNovo, setFNovo, "cust", "0x…")}</Field></div>
                  <div className="col-md-6"><Field label="Destinatário">{input(fNovo, setFNovo, "dest", "0x…")}</Field></div>
                  <div className="col-md-4"><Field label="Nome (até 31 caracteres)">{input(fNovo, setFNovo, "nome", "Dipirona 500mg")}</Field></div>
                  <div className="col-md-4"><Field label="Quantidade">{input(fNovo, setFNovo, "qtd", "100", "number")}</Field></div>
                  <div className="col-md-4"><Field label="Validade">{input(fNovo, setFNovo, "validade", "", "date")}</Field></div>
                  <div className="col-12"><Field label="Bula (o texto vira o hash gravado na chain)">
                    <textarea className="form-control" rows={2} value={fNovo.bula} onChange={(e) => setFNovo({ ...fNovo, bula: e.target.value })} />
                  </Field></div>
                </div>
                <div className="form-check mb-3">
                  <input id="priv" type="checkbox" className="form-check-input" checked={fNovo.privado} onChange={(e) => setFNovo({ ...fNovo, privado: e.target.checked })} />
                  <label htmlFor="priv" className="form-check-label">Lote privado</label>
                </div>
                <button className="btn btn-primary mb-4" disabled={busy} onClick={criarLote}>Criar lote</button>

                <h5>{roles.admin ? "Todos os lotes" : "Meus lotes"}</h5>
                {meusLotes.map((l) => (
                  <LoteCard key={l.id} l={l} me={me} nome={nome} busy={busy} canDelete
                    onDelete={(x) => send(() => factory().delLote(x.id), "Lote deletado")} />
                ))}
              </>
            )}

            {/* ABA 4: Admin (cadastro/remoção de fabricantes e administradores) */}
            {tab === "admin" && (
              <>
                <h5>Adicionar fabricante</h5>
                <div className="form-inline mb-4">
                  <div className="mr-2">{input(aFab, setAFab, "addr", "Endereço 0x…")}</div>
                  <div className="mr-2">{input(aFab, setAFab, "nome", "Codenome")}</div>
                  <button className="btn btn-primary" disabled={busy} onClick={() => send(() => factory().addFabricante(toAddr(aFab.addr, "Endereço"), aFab.nome), "Fabricante adicionado")}>Adicionar</button>
                </div>
                <h5>Remover fabricante (pelo codenome)</h5>
                <div className="form-inline mb-4">
                  <div className="mr-2"><input className="form-control" placeholder="Codenome" value={aDel} onChange={(e) => setADel(e.target.value)} /></div>
                  <button className="btn btn-outline-danger" disabled={busy} onClick={() => send(() => factory().delFabricante(aDel), "Fabricante removido")}>Remover</button>
                </div>
                <h5>Adicionar administrador</h5>
                <div className="form-inline mb-4">
                  <div className="mr-2">{input(aAdm, setAAdm, "addr", "Endereço 0x…")}</div>
                  <div className="mr-2">{input(aAdm, setAAdm, "nome", "Codenome")}</div>
                  <button className="btn btn-primary" disabled={busy} onClick={() => send(() => factory().addAdministrador(toAddr(aAdm.addr, "Endereço"), aAdm.nome), "Administrador adicionado")}>Adicionar</button>
                </div>

                {roles.owner && (
                  <>
                    <h5>Remover administrador (pelo codenome — apenas dono)</h5>
                    <div className="form-inline">
                      <div className="mr-2"><input className="form-control" placeholder="Codenome" value={aDelAdm} onChange={(e) => setADelAdm(e.target.value)} /></div>
                      <button className="btn btn-outline-danger" disabled={busy} onClick={() => send(() => factory().delAdministrador(aDelAdm), "Administrador removido")}>Remover</button>
                    </div>
                  </>
                )}

                <h5 className="mt-4">Cadastrados</h5>
                <div style={{ overflowX: "auto" }}>
                  <table className="table table-sm">
                    <thead><tr><th>Papel</th><th>Codenome</th><th>Endereço</th></tr></thead>
                    <tbody>
                      {cadastros.map((c) => (
                        <tr key={c.papel + c.addr}>
                          <td>{c.papel}{!c.ativo && " (removido)"}</td><td>{c.cod}</td><td><span className="xp-mono">{c.addr}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {/* ABA 5: Feed global de eventos visíveis em tempo real */}
            {tab === "eventos" && podeVerEventos && (
              <ul className="list-group">
                {feedVisivel.map((f) => <li key={f.key} className="list-group-item py-2"><small className="text-muted">bloco {f.bloco}</small> {describeEv(f.ev, nome, loteRef)}</li>)}
                {feedVisivel.length === 0 && <li className="list-group-item">Sem eventos.</li>}
              </ul>
            )}
          </div>
        </div>

        {/* Barra de status inferior clássica com painéis rebaixados */}
        <div className="xp-statusbar">
          <div className="xp-status-pane">Rede: {redeNome} ({CHAIN_ID})</div>
          <div className="xp-status-pane xp-status-pane-grow">
            Factory: <span className="xp-mono">{short(api.current.deploy?.address)}</span>
          </div>
          <div className="xp-status-pane">Lotes visíveis: {visiveis.length}</div>
        </div>
      </div>
    </div>
  );
}
