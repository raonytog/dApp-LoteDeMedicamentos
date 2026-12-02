/**
 * Regras de visibilidade de eventos do Rastreador de Lotes.
 *
 * 1. Usuários comuns não podem ver a parte de eventos.
 * 2. Fabricantes podem ver TODOS os eventos referentes aos lotes criados por eles
 *    (públicos ou privados, ativos ou deletados).
 * 3. Fabricantes e usuários não veem eventos de cadastro/remoção de
 *    administrador e fabricante.
 * 4. Custodiantes só veem os eventos anteriores até receberem a custódia do lote.
 * 5. Administradores podem ver todos os eventos, desde que o lote seja público
 *    (além dos eventos administrativos de cadastro/remoção).
 */

const ADMIN_EVENTS = new Set([
  "AdministradorAdicionado",
  "AdministradorRemovido",
  "FabricanteAdicionado",
  "FabricanteRemovido",
]);

const same = (a, b) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());

/** Retorna o endereço (lowercase) do lote associado a um evento, ou null se não for evento de lote. */
export function evLoteAddr(ev) {
  if (!ev) return null;
  if (ev.src === "lote") return (ev.address || "").toLowerCase() || null;
  if (ev.name === "LoteCriado" || ev.name === "LoteDeletado") {
    return (ev.args?.lote || "").toLowerCase() || null;
  }
  return null;
}

/** Verifica se o item `f` ocorreu antes ou no mesmo ponto (bloco, idx) que `cutoff`. */
const isBeforeOrAt = (f, cutoff) =>
  f.bloco < cutoff.bloco || (f.bloco === cutoff.bloco && f.idx <= cutoff.idx);

/**
 * Calcula quais eventos do `feed` são visíveis para a conta `me` e se ela
 * pode acessar a aba/seção de eventos.
 */
export function computeEventVisibility({ feed, lotes, me, roles, deletedPriv = {} }) {
  const isAdmin = Boolean(roles?.admin);
  const isFabricante = Boolean(roles?.fabricante);

  // 1. Metadados dos lotes (ativos + deletados presentes no feed)
  const meta = {};
  for (const l of lotes || []) {
    if (!l?.addr) continue;
    meta[l.addr.toLowerCase()] = {
      fabricante: l.fabricante,
      custodiante: l.custodiante,
      privacidade: Boolean(l.privacidade),
    };
  }
  for (const { ev } of feed || []) {
    if (ev?.name === "LoteCriado" || ev?.name === "LoteDeletado") {
      const addr = (ev.args?.lote || "").toLowerCase();
      if (addr && !meta[addr]) {
        meta[addr] = {
          fabricante: ev.args.fabricante,
          custodiante: null,
          // Por segurança, lotes deletados cuja privacidade ainda não foi carregada
          // são tratados como privados até a consulta on-chain retornar.
          privacidade: deletedPriv[addr] !== undefined ? Boolean(deletedPriv[addr]) : true,
        };
      }
    }
  }

  // 2. Agrupa eventos por lote em ordem cronológica crescente para descobrir
  //    o momento exato em que `me` recebeu a custódia de cada lote.
  const asc = [...(feed || [])].sort((a, b) => a.bloco - b.bloco || a.idx - b.idx);
  const byLote = {};
  for (const item of asc) {
    const addr = evLoteAddr(item.ev);
    if (!addr) continue;
    if (!byLote[addr]) byLote[addr] = [];
    byLote[addr].push(item);
  }

  const allAddrs = new Set([...Object.keys(meta), ...Object.keys(byLote)]);
  const custodyCutoff = {};

  for (const addr of allAddrs) {
    const evs = byLote[addr] || [];
    const transfers = evs.filter((x) => x.ev.name === "CustodiaTransferida");
    const received = transfers.filter((x) => same(x.ev.args?.para, me));

    if (received.length > 0) {
      const last = received[received.length - 1];
      custodyCutoff[addr] = { bloco: last.bloco, idx: last.idx };
      continue;
    }

    // Caso `me` tenha sido o custodiante inicial na criação do lote:
    const firstTransfer = transfers[0];
    const wasInitialCustodian = firstTransfer
      ? same(firstTransfer.ev.args?.de, me)
      : Boolean(meta[addr]?.custodiante && same(meta[addr].custodiante, me));

    if (wasInitialCustodian) {
      const criado = evs.find((x) => x.ev.name === "LoteCriado");
      custodyCutoff[addr] = criado
        ? { bloco: criado.bloco, idx: criado.idx }
        : { bloco: -1, idx: -1 };
    }
  }

  const isCustodiante = Object.keys(custodyCutoff).length > 0;
  const criouAlgumLote = Object.values(meta).some((m) => same(m.fabricante, me));

  // Regra 1: usuários comuns (nem admin, nem fabricante, nem custodiante) não veem eventos.
  const podeVerEventos = Boolean(isAdmin || isFabricante || isCustodiante || criouAlgumLote);

  if (!podeVerEventos) {
    return { feedVisivel: [], podeVerEventos: false, isCustodiante: false, custodyCutoff };
  }

  // 3. Filtra o feed respeitando as regras 2, 3, 4 e 5
  const feedVisivel = (feed || []).filter((item) => {
    const { ev } = item;

    // Regra 3: fabricantes e usuários não veem cadastro/remoção de admin e fabricante
    if (ADMIN_EVENTS.has(ev.name)) {
      return isAdmin;
    }

    const addr = evLoteAddr(ev);
    if (!addr) {
      return isAdmin;
    }

    const info = meta[addr];

    // Regra 2: fabricantes veem TODOS os eventos referentes ao lote criado por eles
    if (info && same(info.fabricante, me)) {
      return true;
    }

    // Regra 5: administradores veem todos os eventos, desde que o lote seja público
    if (isAdmin && info && info.privacidade === false) {
      return true;
    }

    // Regra 4: custodiantes só veem os eventos anteriores até receber a custódia do lote
    const cutoff = custodyCutoff[addr];
    if (cutoff && isBeforeOrAt(item, cutoff)) {
      return true;
    }

    return false;
  });

  return { feedVisivel, podeVerEventos, isCustodiante, custodyCutoff };
}

/**
 * Filtra a linha do tempo ("Ver histórico" na aba Consulta) de um lote visível `lote`.
 * - Usuários comuns podem ver o histórico de lotes visíveis na aba Consulta.
 * - Fabricante do lote e admin (para lote público) veem todo o histórico do lote.
 * - Custodiantes (que não são fabricante do lote nem admin em lote público) veem
 *   apenas os eventos anteriores até o momento em que receberam a custódia.
 */
export function filterLoteHistory({ feed, lote, me, roles, custodyCutoff = {} }) {
  if (!lote) return [];
  const addr = (lote.addr || "").toLowerCase();
  const evs = (feed || [])
    .filter(
      (f) =>
        (f.ev.src === "lote" && same(f.ev.address, addr)) ||
        (f.ev.name === "LoteCriado" && same(f.ev.args?.lote, addr))
    )
    .sort((a, b) => a.bloco - b.bloco || a.idx - b.idx);

  if (same(lote.fabricante, me)) return evs;
  if (roles?.admin && !lote.privacidade) return evs;

  const cutoff = custodyCutoff[addr];
  if (cutoff) {
    return evs.filter((f) => isBeforeOrAt(f, cutoff));
  }

  return evs;
}
