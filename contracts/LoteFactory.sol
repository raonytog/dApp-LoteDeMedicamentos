//SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.9;

import "./LoteSuprimento.sol";

import "@openzeppelin/contracts/proxy/Clones.sol";

contract LoteFactory {
    address public template;
    event LoteCreated(address indexed lote);

    constructor() {
        template = address(new LoteSuprimento());
    }

    function createLote(
        address custodiante_,
        uint256 qtdSuprimentos_,
        bytes32 hashMedicamento_,
        bytes32 nomeSuprimento_,
        uint256 validade_
    ) external returns (address lote) {
        lote = Clones.clone(template);

        LoteSuprimento(lote).initialize(
            msg.sender,
            custodiante_,
            qtdSuprimentos_,
            hashMedicamento_,
            nomeSuprimento_,
            validade_
        );

        emit LoteCreated(lote);
    }
}