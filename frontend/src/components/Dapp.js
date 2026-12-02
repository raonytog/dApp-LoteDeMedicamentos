import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ethers } from "ethers";

import FactoryArtifact from "../contracts/LoteFactory.json";
import LoteArtifact from "../contracts/LoteSuprimento.json";
import deployments from "../contracts/deployments.json";

import { NoWalletDetected } from "./NoWalletDetected";
import { ConnectWallet } from "./ConnectWallet";
import { Loading } from "./Loading";

const CHAIN_ID = Number(process.env.REACT_APP_CHAIN_ID || 11155111);
const CHAIN_HEX = "0x" + CHAIN_ID.toString(16);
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
const ESTADOS = ["Fabricado", "Recolhido", "Em trânsito", "Entregue"];
const DIA = 86400;

const factoryIface = new ethers.utils.Interface(FactoryArtifact.abi);
const loteIface = new ethers.utils.Interface(LoteArtifact.abi);

const short = (a) => (a ? a.slice(0, 6) + "…" + a.slice(-4) : "");
const same = (a, b) => a && b && a.toLowerCase() === b.toLowerCase();
const errMsg = (e) =>
  e?.reason || e?.error?.message || e?.data?.message || e?.message || String(e);

const toAddr = (v, campo) => {
  const s = (v || "").trim();
  if (!ethers.utils.isAddress(s))
    throw new Error(`${campo}: endereço inválido (deve começar com 0x e ter 42 caracteres)`);
  return s;
};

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

function parseEv(log, factoryAddr) {
  try {
    const isF = same(log.address, factoryAddr);
    const p = (isF ? factoryIface : loteIface).parseLog(log);
    return { src: isF ? "factory" : "lote", name: p.name, args: p.args, address: log.address };
  } catch (e) {
    return null;
  }
}

function describeEv(ev, nome, loteRef) {
  const a = ev.args;
  switch (ev.name) {
    case "LoteCriado": return `Lote #${a.id} criado por ${nome(a.fabricante)}`;
    case "LoteDeletado": return `Lote #${a.id} deletado`;
    case "FabricanteAdicionado": return `Fabricante "${a.codenome}" adicionado (${short(a.fabricante)})`;
    case "FabricanteRemovido": return `Fabricante "${a.codenome}" removido`;
    case "AdministradorAdicionado": return `Administrador "${a.codenome}" adicionado (${short(a.admin)})`;
    case "EstadoAlterado": return `Lote ${loteRef(ev.address)}: ${ESTADOS[a.anterior]} → ${ESTADOS[a.novo]} (por ${nome(a.por)})`;
    case "CustodiaTransferida": return `Lote ${loteRef(ev.address)}: custódia ${nome(a.de)} → ${nome(a.para)}`;
    default: return ev.name;
  }
}

function describeHist(ev, nome) {
  const a = ev.args;
  if (ev.name === "LoteCriado") return `Lote criado por ${nome(a.fabricante)}`;
  if (ev.name === "EstadoAlterado") return `Estado: ${ESTADOS[a.anterior]} → ${ESTADOS[a.novo]} (por ${nome(a.por)})`;
  if (ev.name === "CustodiaTransferida") return `Custódia transferida de ${nome(a.de)} para ${nome(a.para)}`;
  return ev.name;
}

const histDe = (f, l) =>
  (f.ev.src === "lote" && same(f.ev.address, l.addr)) ||
  (f.ev.name === "LoteCriado" && same(f.ev.args.lote, l.addr));

function ValidadeBadge({ ts }) {
  const dias = Math.floor((ts - Date.now() / 1000) / DIA);
  if (dias < 0) return <span className="badge badge-danger">vencido</span>;
  if (dias <= 30) return <span className="badge badge-warning">vence em {dias}d</span>;
  return <span className="badge badge-success">{new Date(ts * 1000).toLocaleDateString()}</span>;
}

function LoteCard({ l, me, nome, custody, canDelete, onSelect, onTransfer, onAvancar, onDelete }) {
  const [novo, setNovo] = useState("");
  const nm = nome || short;
  const entregue = l.estado === 3;
  return (
    <div className="card mb-3">
      <div className="card-body">
        <h5 className="card-title">
          #{l.id} {l.nome} <span className="badge badge-info">{ESTADOS[l.estado]}</span>{" "}
          <ValidadeBadge ts={l.validade} /> {l.privacidade && <span className="badge badge-secondary">privado</span>}
        </h5>
        <p className="mb-1">Quantidade: <b>{l.qtd}</b> | Endereço: <small>{l.addr}</small></p>
        <p className="mb-1">Fabricante: {nm(l.fabricante)} | Custodiante: <b>{nm(l.custodiante)}</b>{same(l.custodiante, me) && " (você)"} | Destinatário: {nm(l.destinatario)}</p>
        <p className="mb-2"><small>Hash da bula: {l.hash}</small></p>
        {custody && same(l.custodiante, me) && !entregue && (
          <div className="form-inline mb-2">
            <input className="form-control mr-2" style={{ width: 380 }} placeholder="Novo custodiante (0x…)" value={novo} onChange={(e) => setNovo(e.target.value)} />
            <button className="btn btn-outline-primary mr-2" onClick={() => onTransfer(l, novo)}>Transferir custódia</button>
            <button className="btn btn-primary" onClick={() => onAvancar(l)}>Avançar estado</button>
          </div>
        )}
        {onSelect && <button className="btn btn-sm btn-outline-info mr-2" onClick={() => onSelect(l)}>Ver histórico</button>}
        {canDelete && <button className="btn btn-sm btn-outline-danger" onClick={() => onDelete(l)}>Deletar lote</button>}
      </div>
    </div>
  );
}

const Field = ({ label, children }) => (
  <div className="form-group"><label className="mb-1">{label}</label>{children}</div>
);

export function Dapp() {
  const [account, setAccount] = useState();
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState();
  const [msg, setMsg] = useState();
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("consulta");
  const [roles, setRoles] = useState({ admin: false, fabricante: false });
  const [lotes, setLotes] = useState([]);
  const [feed, setFeed] = useState([]);
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState();
  const [tsCache, setTsCache] = useState({});
  const api = useRef({});
  const accRef = useRef();
  const seen = useRef(new Set());
  const refreshSeq = useRef(0);

  const [fNovo, setFNovo] = useState({ cust: "", qtd: "", nome: "", bula: "", validade: "", privado: false, dest: "" });
  const [aAdm, setAAdm] = useState({ addr: "", nome: "" });
  const [aFab, setAFab] = useState({ addr: "", nome: "" });
  const [aDel, setADel] = useState("");

  // codenomes de administradores/fabricantes, vindos dos eventos da Factory
  const { names, cadastros } = useMemo(() => {
    const asc = [...feed].sort((a, b) => a.bloco - b.bloco || a.idx - b.idx);
    const names = {}, cad = {};
    for (const { ev } of asc) {
      const a = ev.args;
      if (ev.name === "AdministradorAdicionado") {
        const k = a.admin.toLowerCase();
        names[k] = names[k] || a.codenome;
        cad["a" + k] = { papel: "Administrador", cod: a.codenome, addr: a.admin, ativo: true };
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

  const refresh = useCallback(async () => {
    const { factory, provider } = api.current;
    const me = accRef.current;
    if (!factory || !me) return;
    const mySeq = ++refreshSeq.current;
    const [admin, fabricante, seq] = await Promise.all([
      factory.isAdmin(me), factory.isFabricante(me), factory._idSequence(),
    ]);
    const out = [];
    for (let i = 1; i <= seq.toNumber(); i++) {
      let addr;
      try { addr = await factory.getLote(i); }
      catch (e) {
        if (e.code !== "CALL_EXCEPTION" && !/revert/i.test(errMsg(e))) throw e; // erro real de rede
        continue; // lote deletado
      }
      const c = new ethers.Contract(addr, LoteArtifact.abi, provider);
      const [estado, fab, cust, qtd, nome, val, priv, dest, hash] = await Promise.all([
        c.estado(), c.fabricante(), c.custodiante(), c.qtdSuprimentos(), c.nomeSuprimento(),
        c.dataValidade(), c.privacidade(), c.destinatario(), c.hashMedicamento(),
      ]);
      out.push({
        id: i, addr, estado, fabricante: fab, custodiante: cust, qtd: qtd.toString(),
        nome: ethers.utils.parseBytes32String(nome), validade: val.toNumber(),
        privacidade: priv, destinatario: dest, hash,
      });
    }
    if (mySeq !== refreshSeq.current) return; // chegou um refresh mais novo
    setRoles({ admin, fabricante });
    setLotes(out);
  }, []);

  const addLog = useCallback((log) => {
    const key = `${log.blockNumber}-${log.logIndex}`;
    if (seen.current.has(key)) return;
    const ev = parseEv(log, api.current.deploy.address);
    if (!ev) return;
    seen.current.add(key);
    setFeed((f) => [{ key, ev, bloco: log.blockNumber, idx: log.logIndex }, ...f]
      .sort((a, b) => b.bloco - a.bloco || b.idx - a.idx));
  }, []);

  const connect = async () => {
    try {
      setErr();
      const [addr] = await window.ethereum.request({ method: "eth_requestAccounts" });
      await ensureNetwork();
      accRef.current = addr;
      setAccount(addr);
    } catch (e) { setErr(errMsg(e)); }
  };

  // eventos da MetaMask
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

  // inicializa contrato, histórico e eventos ao vivo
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

        const fFactory = { address: deploy.address };
        const fLotes = { topics: [[loteIface.getEventTopic("EstadoAlterado"), loteIface.getEventTopic("CustodiaTransferida")]] };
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

  const logout = async () => {
    try {
      // revoga a permissão no MetaMask para ele pedir a conta de novo no próximo login
      await window.ethereum.request({
        method: "wallet_revokePermissions",
        params: [{ eth_accounts: {} }],
      });
    } catch (e) { /* carteira sem suporte: só limpa o estado do app */ }
    accRef.current = undefined;
    api.current = {};
    seen.current = new Set();
    setAccount(undefined); setReady(false); setErr();
    setLotes([]); setFeed([]); setMsg(); setTab("consulta"); setSel();
    setRoles({ admin: false, fabricante: false });
  };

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

  const factory = () => api.current.factory;
  const loteW = (l) => new ethers.Contract(l.addr, LoteArtifact.abi, api.current.provider.getSigner(account));

  const criarLote = () => {
    const f = fNovo;
    return send(() => factory().addLote(
      f.cust.trim() ? toAddr(f.cust, "Custodiante") : account, f.qtd, ethers.utils.id(f.bula || ""),
      ethers.utils.formatBytes32String(f.nome),
      Math.floor(new Date(f.validade + "T23:59:59").getTime() / 1000), f.privado, toAddr(f.dest, "Destinatário")
    ), "Lote criado");
  };

  if (window.ethereum === undefined) return <NoWalletDetected />;
  if (!account || err) {
    return <ConnectWallet connectWallet={connect} networkError={err} dismiss={() => setErr()} />;
  }
  if (!ready) return <Loading />;

  const me = account;
  const visivel = (l) => !l.privacidade || same(l.custodiante, me) || same(l.destinatario, me);
  const visiveis = lotes.filter(visivel);
  const minhaCadeia = lotes.filter((l) => same(l.custodiante, me) || same(l.destinatario, me));
  const meusLotes = lotes.filter((l) => visivel(l) && (roles.admin || same(l.fabricante, me)));
  const alertas = lotes.filter((l) => visivel(l) && (same(l.fabricante, me) || same(l.custodiante, me)) && l.estado !== 3 && l.validade - Date.now() / 1000 <= 30 * DIA);

  const nome = (a) => {
    const c = names[(a || "").toLowerCase()];
    return c ? `${c} (${short(a)})` : short(a);
  };
  const loteRef = (a) => {
    const l = lotes.find((x) => same(x.addr, a));
    return l ? `#${l.id} ${l.nome}` : short(a);
  };
  const addrVisiveis = new Set(visiveis.map((l) => l.addr.toLowerCase()));
  const feedVisivel = feed.filter(({ ev }) => {
    if (ev.src === "lote") return addrVisiveis.has(ev.address.toLowerCase());
    if (ev.name === "LoteCriado") return addrVisiveis.has(ev.args.lote.toLowerCase());
    return true;
  });
  const selLote = visiveis.find((l) => l.id === sel);
  const hist = selLote
    ? feed.filter((f) => histDe(f, selLote)).sort((a, b) => a.bloco - b.bloco || a.idx - b.idx)
    : [];

  const tabs = [["consulta", "Consulta"], ["cadeia", "Minha cadeia"]];
  if (roles.admin || roles.fabricante) tabs.push(["fabricante", "Fabricante"]);
  if (roles.admin) tabs.push(["admin", "Admin"]);
  tabs.push(["eventos", "Eventos"]);

  const input = (obj, set, k, ph, type = "text") => (
    <input className="form-control" type={type} placeholder={ph} value={obj[k]} onChange={(e) => set({ ...obj, [k]: e.target.value })} />
  );

  return (
    <div className="container p-4">
      <h2>Lotes de suprimento</h2>
      <p>
        <small>Conta {names[me.toLowerCase()] ? <><b>{names[me.toLowerCase()]}</b> ({me})</> : <b>{me}</b>} | {roles.admin ? "Administrador" : roles.fabricante ? "Fabricante" : "Usuário"}</small>{" "}
        <button className="btn btn-sm btn-outline-secondary ml-2" onClick={logout}>Sair</button>
      </p>

      {alertas.map((l) => (
        <div key={l.id} className="alert alert-warning py-2">Lote #{l.id} ({l.nome}): {l.validade < Date.now() / 1000 ? "VENCIDO" : "validade em menos de 30 dias"}</div>
      ))}
      {msg && <div className={"alert " + (msg.ok ? "alert-success" : "alert-danger")}>{msg.t}</div>}

      <ul className="nav nav-tabs mb-3">
        {tabs.map(([k, t]) => (
          <li className="nav-item" key={k}>
            <button className={"nav-link" + (tab === k ? " active" : "")} onClick={() => setTab(k)}>{t}</button>
          </li>
        ))}
      </ul>
      {busy && <p>Aguardando transação…</p>}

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
          {visiveis.filter((l) => !busca || String(l.id) === busca.trim()).map((l) => <LoteCard key={l.id} l={l} me={me} nome={nome} onSelect={(x) => setSel(x.id)} />)}
          {visiveis.length === 0 && <p>Nenhum lote visível.</p>}
        </>
      ))}

      {tab === "cadeia" && (
        <>
          {minhaCadeia.map((l) => (
            <LoteCard key={l.id} l={l} me={me} nome={nome} custody
              onTransfer={(x, to) => send(() => loteW(x).transferirCustodia(toAddr(to, "Novo custodiante")), "Custódia transferida")}
              onAvancar={(x) => send(() => loteW(x).alterarEstado(), "Estado alterado")} />
          ))}
          {minhaCadeia.length === 0 && <p>Você não é custodiante nem destinatário de nenhum lote.</p>}
        </>
      )}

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
            <LoteCard key={l.id} l={l} me={me} nome={nome} canDelete
              onDelete={(x) => send(() => factory().delLote(x.id), "Lote deletado")} />
          ))}
        </>
      )}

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
          <div className="form-inline">
            <div className="mr-2">{input(aAdm, setAAdm, "addr", "Endereço 0x…")}</div>
            <div className="mr-2">{input(aAdm, setAAdm, "nome", "Codenome")}</div>
            <button className="btn btn-primary" disabled={busy} onClick={() => send(() => factory().addAdministrador(toAddr(aAdm.addr, "Endereço"), aAdm.nome), "Administrador adicionado")}>Adicionar</button>
          </div>

          <h5 className="mt-4">Cadastrados</h5>
          <div style={{ overflowX: "auto" }}>
            <table className="table table-sm">
              <thead><tr><th>Papel</th><th>Codenome</th><th>Endereço</th></tr></thead>
              <tbody>
                {cadastros.map((c) => (
                  <tr key={c.papel + c.addr}>
                    <td>{c.papel}{!c.ativo && " (removido)"}</td><td>{c.cod}</td><td><small>{c.addr}</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === "eventos" && (
        <ul className="list-group">
          {feedVisivel.map((f) => <li key={f.key} className="list-group-item py-2"><small className="text-muted">bloco {f.bloco}</small> {describeEv(f.ev, nome, loteRef)}</li>)}
          {feedVisivel.length === 0 && <li className="list-group-item">Sem eventos.</li>}
        </ul>
      )}
    </div>
  );
}