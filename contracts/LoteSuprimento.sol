//SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.9;

import "@openzeppelin/contracts/proxy/utils/Initializable.sol";

contract LoteSuprimento is Initializable {
    enum Estado {
        Fabricado,  // 0. estado inicial do lote
        Recolhido,  // 1. lote recolhido pela transportadora
        EmTransito, // 2. lote em transito pela transportadora
        Entregue    // 3. lote entregue ao custodiante
    }

    bytes32 public hashMedicamento;
    bytes32 public nomeSuprimento;
    address public fabricante;
    Estado public estado;
    address public custodiante;
    address public destinatario;
    uint256 public qtdSuprimentos;
    uint256 public dataValidade;

    constructor() {
        _disableInitializers();
    }

    function initialize(
        address fabricante_,
        address custodiante_,
        uint256 qtdSuprimentos_,
        bytes32 hashMedicamento_,
        bytes32 nomeSuprimento_,
        uint256 validade_
    ) external initializer {
        fabricante = fabricante_;
        estado = Estado.Fabricado;
        custodiante = custodiante_;
        qtdSuprimentos = qtdSuprimentos_;
        hashMedicamento = hashMedicamento_;
        nomeSuprimento = nomeSuprimento_;
        dataValidade = validade_;
    }
}