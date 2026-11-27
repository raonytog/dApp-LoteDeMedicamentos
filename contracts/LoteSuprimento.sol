//SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.9;

import "@openzeppelin/contracts/proxy/utils/Initializable.sol";

contract LoteSuprimento is Initializable {
    event CustodiaTransferida(address indexed custodiante, string codenome);
    event EstadoAlterado(address indexed custodiante, string codenome);   

    enum Estado {
        Fabricado,  // 0. estado inicial do lote
        Recolhido,  // 1. lote recolhido pela transportadora
        EmTransito, // 2. lote em transito pela transportadora
        Entregue    // 3. lote entregue ao custodiante
    }

    uint256 public id;
    Estado  public estado;
    address public fabricante;
    address public custodiante;
    uint256 public qtdSuprimentos;
    bytes32 public hashMedicamento;
    bytes32 public nomeSuprimento;
    uint256 public dataValidade;
    bool public privacidade;        // true = privado, false = publico
    address public destinatario;

    constructor() {
        _disableInitializers();
    }

    modifier onlyCustodiante() {
        require(msg.sender == custodiante, "Apenas o custodiante atual pode executar essa acao");
        _;
    }

    function initialize(
        uint256 id_, 
        address fabricante_, 
        address custodiante_, 
        uint256 qtdSuprimentos_, 
        bytes32 hashMedicamento_, 
        bytes32 nomeSuprimento_, 
        uint256 validade_, 
        bool privacidade_,
        address destinatario_) external initializer { 
        id = id_;
        fabricante = fabricante_;
        estado = Estado.Fabricado;
        custodiante = custodiante_;
        qtdSuprimentos = qtdSuprimentos_;
        hashMedicamento = hashMedicamento_;
        nomeSuprimento = nomeSuprimento_;
        dataValidade = validade_;
        privacidade = privacidade_;
        destinatario = destinatario_;
    }
    
    function transferirCustodia(address destinatario_) external onlyCustodiante {
        require(custodiante != destinatario_, "O custodiante atual nao pode transferir a custodia para ele mesmo");

        custodiante = destinatario_;
    }

    function alterarEstado() external onlyCustodiante {
        require(estado != Estado.Entregue, "O lote ja foi entregue");

        if (estado == Estado.Fabricado)         estado = Estado.Recolhido;      // acabou de ser criado, eh recolhido
        else if (estado == Estado.Recolhido)    estado = Estado.EmTransito;     // pós recolhido, ele só pode estar em transito

        else if (estado == Estado.EmTransito) {                             
            if (custodiante != destinatario)    estado = Estado.Recolhido;      // o lote recebeu outro custodiante
            else                                estado = Estado.Entregue;       // o lote chegou ao destinatario
        }

        //* e o else geral faz algo? */
    }

    function getHistorio() external onlyCustodiante {
        /**
         * nao faco a menor ideia de como isso seria feito aqui
         * só o custodiante pode ver o historico?
         */
    }
}