//SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.9;

import "./LoteSuprimento.sol";

import "@openzeppelin/contracts/proxy/Clones.sol";

contract LoteFactory {
    address public template;

    event AdministradorAdicionado(address indexed admin, string codenome);
    mapping(string => address)      public administradores;     // o codenome do adm devolve o endereco dele
    mapping(address => bool)        public isAdmin;             // o endereco do adm devolve se ele e adm ou nao

    event FabricanteAdicionado(address indexed fabricante, string codenome);
    event FabricanteRemovido(address indexed fabricante, string codenome);
    mapping(string => address)      public fabricantes;         // o codenome do fabricante devolve o endereco dele
    mapping(address => bool)        public isFabricante;        // o endereco do fabricante devolve se ele e fabricante ou nao
    mapping(address => address[])   public lotesDoFabricante;   // o endereco do fabricante devolve a lista de lotes dele

    event LoteCriado(uint256 indexed id, address indexed fabricante, address lote);
    event LoteDeletado(uint256 indexed id, address indexed fabricante, address lote);
    mapping(uint256 => address)     private _lotes;
    uint256 private _totalLotes;                   // total de lotes
    uint256 public _idSequence;                    // ids gerados (se usasse o total, haveria sobreposicao de ids caso um lote fosse deletado)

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
    function addAdministrador(address admin_, string memory codenome_) external onlyAdmin {
        require(admin_ != address(0), "Endereco enviado nao pode ser vazio");
        require(bytes(codenome_).length > 0, "Codenome nao pode ser vazio");
        require(isAdmin[admin_] == false, "Administrador ja foi cadastrado");
        require(administradores[codenome_] == address(0), "Codenome ja esta em uso");

        isAdmin[admin_] = true;
        administradores[codenome_] = admin_;

        emit AdministradorAdicionado(admin_, codenome_);
    }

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

        emit FabricanteRemovido(fabricantes[codenome_], codenome_);
        isFabricante[fabricantes[codenome_]] = false;
        delete fabricantes[codenome_];
    }

    // ---------- funcoes para fabricantes ----------
    function addLote(
        address custodiante_, 
        uint256 qtdSuprimentos_, 
        bytes32 hashMedicamento_, 
        bytes32 nomeSuprimento_, 
        uint256 validade_, 
        bool privacidade_,
        address destinatario_) 
        external onlyFabricante returns (address lote) 
    {
        _totalLotes++;
        _idSequence++;
        lote = Clones.clone(template);

        //** o custodiante podia ser logo o msg.sender tb */
        LoteSuprimento(lote).initialize(
            _idSequence, msg.sender, custodiante_, qtdSuprimentos_, hashMedicamento_, nomeSuprimento_, validade_, privacidade_, destinatario_
        );

        _lotes[_idSequence] = lote; // Adiciona o lote a lista de lotes da factory
        lotesDoFabricante[msg.sender].push(lote); // Adiciona o lote a lista do fabricante

        emit LoteCriado(_idSequence, msg.sender, lote);
    }

    function delLote(uint256 id_) external onlyFabricante {
        require(id_ > 0, "ID do lote nao pode ser zero");
        address lote = _lotes[id_];
        require(lote != address(0), "Lote nao esta cadastrado");

        address fabricanteDoLote = LoteSuprimento(lote).fabricante();
        require(
            isAdmin[msg.sender] || fabricanteDoLote == msg.sender,
            "Apenas administradores e o fabricante do lote podem deleta-lo"
        );

        // Remove tbm da lista do fabricante
        address[] storage lista = lotesDoFabricante[fabricanteDoLote];
        for (uint256 i = 0; i < lista.length; i++) {
            if (lista[i] == lote) {
                lista[i] = lista[lista.length - 1];
                lista.pop();
                break;
            }
        }

        delete _lotes[id_];
        _totalLotes--;

        emit LoteDeletado(id_, fabricanteDoLote, lote);
    }

    function getTotalLotes() external view returns (uint256) {
        return _totalLotes;
    }

    function getLote(uint256 id_) external view returns (address lote) {
        require(id_ > 0, "ID do lote nao pode ser zero");

        lote = _lotes[id_];
        require(lote != address(0), "Lote nao existe");
    }

    function getLotesDoFabricante(address fabricante_) external view returns (address[] memory) {
        require(fabricante_ != address(0), "Endereco do fabricante nao pode ser vazio");
        return lotesDoFabricante[fabricante_];
    }

    function getEstadoLote(uint256 id_) external view returns (LoteSuprimento.Estado estado, address custodiante) {
        address lote = _lotes[id_];
        require(lote != address(0), "Lote nao existe");

        estado = LoteSuprimento(lote).estado();
        custodiante = LoteSuprimento(lote).custodiante();
    }
}
