//SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.9;

import "./LoteSuprimento.sol";

import "@openzeppelin/contracts/proxy/Clones.sol";

contract LoteFactory {
    address public template;

    event AdministradorAdicionado(address indexed admin, string codenome);
    mapping(string => address)  public administradores;     // o codenome do adm devolve o endereco dele
    mapping(address => bool)    public isAdmin;             // o endereco do adm devolve se ele e adm ou nao

    event FabricanteAdicionado(address indexed fabricante, string codenome);
    event FabricanteRemovido(address indexed fabricante, string codenome);
    mapping(string => address)  public fabricantes;         // o codenome do fabricante devolve o endereco dele
    mapping(address => bool)    public isFabricante;        // o endereco do fabricante devolve se ele e fabricante ou nao

    event LoteCreated(address indexed lote);
    mapping(string => address)  public lotes;               // o codenome/id do lote devolve o endereco do lote
    uint256 private _totalLotes;

    constructor() {
        template = address(new LoteSuprimento());

        _setAdmin(msg.sender, "admin");
    }

    modifier onlyAdmin() {
        require(isAdmin[msg.sender], "O usuario logado nao esta cadastrado como administrador");
        _;
    }

    modifier onlyFabricante() {
        require(isFabricante[msg.sender] || isAdmin[msg.sender], "O usuario logado nao esta cadastrado como fabricante ou administrador da Factory");
        _;
    }

    function _setAdmin(address admin_, string memory codenome_) internal {
        require(bytes(codenome_).length > 0, "Codenome nao pode ser vazio");
        
        administradores[codenome_] = admin_;
        isAdmin[admin_] = true;

        emit AdministradorAdicionado(admin_, codenome_);
    }


    // ---------- funcoes para administradores ----------
    function addFabricante(address fabricante_, string memory codenome_) external onlyAdmin {
        require(fabricante_ != address(0), "Endereco enviado nao pode ser vazio");
        require(bytes(codenome_).length > 0, "Codenome nao pode ser vazio");
        require(isFabricante[fabricante_] == false, "Fabricante ja foi cadastrado");
        require(fabricantes[codenome_] == address(0), "Codenome ja esta em uso");

        isFabricante[fabricante_] = true;
        fabricantes[codenome_] = fabricante_;

        emit FabricanteAdicionado(fabricante_, codenome_);
    }

    function delFabricante(string memory codenome_) external onlyAdmin {
        require(bytes(codenome_).length > 0, "Codenome nao pode ser vazio");
        require(isFabricante[fabricantes[codenome_]] == true, "Fabricante nao esta cadastrado");

        isFabricante[fabricantes[codenome_]] = false;
        delete fabricantes[codenome_];
        emit FabricanteRemovido(fabricantes[codenome_], codenome_);
    }

    // ---------- funcoes para fabricantes ----------
    function addLote(address custodiante_, uint256 qtdSuprimentos_, bytes32 hashMedicamento_, bytes32 nomeSuprimento_, uint256 validade_, bool privacidade_) 
        external onlyFabricante returns (address lote) 
    {
        /**
         * Estou deixando essa funcao em destaque para conversar com voce oq acha q seria melhor fazer
         * o impasse q cheguei é sobre oq seria o 'codenome' do lote
         * pq para o frontend, é interessante q tenhamos como referenciar ele de algum jeito
         * inicialmente pensei em referenciar os lotes da seguinte maneira: mapping(string => address)  public lotes;
         * mas n sei oq seria o code nome: a hash? o nome? os dois?
         * o ponto é q isso parece simples demais e talvez dois fabricantes possam ter produtos com essas informacoes iguais
         */
        lote = Clones.clone(template);
        LoteSuprimento(lote).initialize(
            msg.sender, custodiante_, qtdSuprimentos_, hashMedicamento_, nomeSuprimento_, validade_, privacidade_
        );

        /**
         * sabendo doq citei antes, falta de fato adicionar o lote na lista da factory
         */

        emit LoteCreated(lote);
    }

    function delLote(string memory codenome_) external onlyFabricante {
        require(bytes(codenome_).length > 0, "Codenome nao pode ser vazio");
        require(lotes[codenome_] != address(0), "Lote nao esta cadastrado");

        delete lotes[codenome_];
        _totalLotes--;
    }

    function getTotalLotes() external onlyFabricante view returns (uint256) {
        return _totalLotes;
    }


    function getLoteDoFabricante(string memory codenome_) external onlyFabricante view returns (address) {
        /**
         * essa funcao da errado se tiver mais de um lote do fabricante, eu acho
         */
        require(bytes(codenome_).length > 0, "Codenome nao pode ser vazio");

        return lotes[codenome_];
    }


}
