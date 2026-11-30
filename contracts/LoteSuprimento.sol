//SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.9;

import "@openzeppelin/contracts/proxy/utils/Initializable.sol";

contract LoteSuprimento is Initializable {
    event CustodiaTransferida(address indexed de, address indexed para);
    event EstadoAlterado(Estado anterior, Estado novo, address indexed por);
 
    enum Estado {
        Fabricado,  // 0. estado inicial do lote
        Recolhido,  // 1. lote recolhido pela transportadora
        EmTransito, // 2. lote em transito pela transportadora
        Entregue    // 3. lote entregue ao destinatario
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

    modifier naoEntregue() {
        require(estado != Estado.Entregue, "O lote ja foi entregue");
        _;
    }

    function initialize(
        uint256 id_,                // maior q zero
        address fabricante_,        // nao vazio
        address custodiante_,       // nao vazio
        uint256 qtdSuprimentos_,    // maior q zero
        bytes32 hashMedicamento_,   // nao vazia
        bytes32 nomeSuprimento_,    // nao vazia
        uint256 validade_,          // maior q block.timestamp
        bool privacidade_,
        address destinatario_       // maior q zero
    ) external initializer {
        require(id_ > 0, "ID do lote nao pode ser zero");
        require(fabricante_ != address(0), "Endereco do fabricante nao pode ser vazio");
        require(custodiante_ != address(0), "Endereco do custodiante nao pode ser vazio");
        require(qtdSuprimentos_ > 0, "Quantidade deve ser maior que zero");
        require(hashMedicamento_ != bytes32(0), "Hash do medicamento nao pode ser vazio");
        require(nomeSuprimento_ != bytes32(0), "Nome do suprimento nao pode ser vazio");
        require(validade_ > block.timestamp, "Validade deve estar no futuro");
        require(destinatario_ != address(0), "Endereco do destinatario nao pode ser vazio");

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
    
    function transferirCustodia(address novoCustodiante_) external onlyCustodiante naoEntregue {
        require(novoCustodiante_ != address(0), "Endereco nao pode ser vazio");
        require(custodiante != novoCustodiante_, "O custodiante atual nao pode transferir a custodia para ele mesmo");

        address anterior = custodiante;
        custodiante = novoCustodiante_;

        emit CustodiaTransferida(anterior, novoCustodiante_);
    }

    function alterarEstado() external onlyCustodiante naoEntregue {
        Estado anterior = estado;

        if (estado == Estado.Fabricado)         estado = Estado.Recolhido;      // acabou de ser criado, eh recolhido
        else if (estado == Estado.Recolhido)    estado = Estado.EmTransito;     // pós recolhido, ele só pode estar em transito
        else if (estado == Estado.EmTransito) {                             
            if (custodiante != destinatario)    estado = Estado.Recolhido;      // o lote recebeu outro custodiante
            else                                estado = Estado.Entregue;       // o lote chegou ao destinatario
        }

        emit EstadoAlterado(anterior, estado, msg.sender);
    }
}