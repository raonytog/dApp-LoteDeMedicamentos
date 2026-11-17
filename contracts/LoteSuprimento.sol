//SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.9;

contract LoteSuprimento {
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

    constructor(address _custodiante, uint256 _qtdSuprimentos, bytes32 _hashMedicamento, bytes32 _nomeSuprimento,  uint256 _validade) {
        fabricante = msg.sender;
        estado = Estado.Fabricado;
        custodiante = _custodiante;
        qtdSuprimentos = _qtdSuprimentos;
        hashMedicamento = _hashMedicamento;
        nomeSuprimento = _nomeSuprimento;
        dataValidade = _validade;
    }
}