const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

const Estado = { Fabricado: 0, Recolhido: 1, EmTransito: 2, Entregue: 3 };
const UM_ANO = 365 * 24 * 60 * 60;
const ZERO = ethers.constants.AddressZero;

// ---------- mensagens de revert ----------
const MSG = {
    // LoteFactory
    soAdmin:            "O usuario logado nao esta cadastrado como administrador",
    soFabricante:       "O usuario logado nao esta cadastrado como fabricante ou administrador da Factory",
    soOwner:            "Apenas o dono da Factory pode executar essa acao",
    codenomeVazio:      "Codenome nao pode ser vazio",
    adminNaoCadastrado: "Administrador nao esta cadastrado",
    ownerIntocavel:     "O dono da Factory nao pode ser removido",
    soDonoOuAdmin:      "Apenas administradores e o fabricante do lote podem deleta-lo",
    loteJaRecolhido:    "Apenas lotes que ainda nao foram recolhidos podem ser deletados",
    jaInicializado:     "Initializable: contract is already initialized",
    validadePassada:    "Validade deve estar no futuro",
    // LoteSuprimento
    soCustodiante:      "Apenas o custodiante atual pode executar essa acao",
    precisaEmTransito:  "O lote precisa estar em transito para mudanca de custodia",
    semSolicitacao:     "O custodiante precisa ter solicitado a transferencia de custodia",
    soSolicitadoAceitar:  "Apenas o custodiante solicitado na transferencia de custodia pode aceita-la",
    soSolicitadoRecusar:  "Apenas o custodiante solicitado na transferencia de custodia pode recusa-la",
    jaEntregue:         "O lote ja foi entregue",
    jaEmTransito:       "O lote ja esta em transito",
    enderecoVazio:      "Endereco nao pode ser vazio",
    paraSiMesmo:        "O custodiante atual nao pode transferir a custodia para ele mesmo",
};

// ---------- monta o cenario uma vez e cada teste recebe uma copia limpa ----------
async function deployFixture() {
    const [admin, fabricante, outroFabricante, transportadora, hospital, intermediario, estranho] =
        await ethers.getSigners();

    const factory = await ethers.deployContract("LoteFactory");
    await factory.addFabricante(fabricante.address, "fab-a");
    await factory.addFabricante(outroFabricante.address, "fab-b");

    const validade = (await time.latest()) + UM_ANO;

    // cria um lote e devolve a instancia do contrato clonado
    async function criarLote(signer, { custodiante, destinatario, validadeLote = validade }) {
        await factory.connect(signer).addLote(
            custodiante,
            100,
            ethers.utils.id("bula-vacina-x"),
            ethers.utils.formatBytes32String("Vacina X"),
            validadeLote,
            false,
            destinatario
        );
        const id = await factory._idSequence();
        const endereco = await factory.getLote(id);
        const lote = await ethers.getContractAt("LoteSuprimento", endereco);
        return { id, lote };
    }

    return {
        factory, criarLote, validade,
        admin, fabricante, outroFabricante, transportadora, hospital, intermediario, estranho,
    };
}

// lote Fabricado: custodiante = transportadora, destinatario = hospital
async function loteFixture() {
    const base = await deployFixture();
    const { id, lote } = await base.criarLote(base.fabricante, {
        custodiante: base.transportadora.address,
        destinatario: base.hospital.address,
    });
    return { ...base, id, lote };
}

// lote EmTransito: a transportadora ja declarou que esta levando o lote
async function loteEmTransitoFixture() {
    const base = await loteFixture();
    await base.lote.connect(base.transportadora).iniciarTransito();
    return base;
}

// lote EmTransito com solicitacao pendente da transportadora para o hospital
async function loteSolicitadoFixture() {
    const base = await loteEmTransitoFixture();
    await base.lote.connect(base.transportadora).transferirCustodia(base.hospital.address);
    return base;
}

// ---------- LoteFactory ----------
describe("LoteFactory", function () {
    describe("Administracao", function () {
        it("registra quem fez o deploy como administrador e owner", async function () {
            const { factory, admin } = await loadFixture(deployFixture);
            expect(await factory.isAdmin(admin.address)).to.equal(true);
            expect(await factory.owner()).to.equal(admin.address);
        });

        it("permite que admin adicione administrador e emite AdministradorAdicionado", async function () {
            const { factory, estranho } = await loadFixture(deployFixture);
            await expect(factory.addAdministrador(estranho.address, "admin-b"))
                .to.emit(factory, "AdministradorAdicionado")
                .withArgs(estranho.address, "admin-b");
            expect(await factory.isAdmin(estranho.address)).to.equal(true);
        });

        it("permite que admin cadastre fabricante e emite FabricanteAdicionado", async function () {
            const { factory, estranho } = await loadFixture(deployFixture);
            await expect(factory.addFabricante(estranho.address, "fab-c"))
                .to.emit(factory, "FabricanteAdicionado")
                .withArgs(estranho.address, "fab-c");
            expect(await factory.isFabricante(estranho.address)).to.equal(true);
        });

        it("barra quem nao e admin de cadastrar administrador ou fabricante", async function () {
            const { factory, fabricante, estranho } = await loadFixture(deployFixture);
            await expect(factory.connect(fabricante).addAdministrador(estranho.address, "admin-b"))
                .to.be.revertedWith(MSG.soAdmin);
            await expect(factory.connect(fabricante).addFabricante(estranho.address, "fab-c"))
                .to.be.revertedWith(MSG.soAdmin);
        });
    });

    describe("delAdministrador", function () {
        // deixa o `estranho` cadastrado como segundo administrador ("admin-b")
        async function comSegundoAdminFixture() {
            const base = await deployFixture();
            await base.factory.addAdministrador(base.estranho.address, "admin-b");
            return base;
        }

        it("permite ao owner remover um administrador, que perde as permissoes", async function () {
            const { factory, estranho, hospital } = await loadFixture(comSegundoAdminFixture);

            await expect(factory.delAdministrador("admin-b"))
                .to.emit(factory, "AdministradorRemovido")
                .withArgs(estranho.address, "admin-b");

            expect(await factory.isAdmin(estranho.address)).to.equal(false);
            expect(await factory.administradores("admin-b")).to.equal(ZERO);
            await expect(factory.connect(estranho).addFabricante(hospital.address, "fab-c"))
                .to.be.revertedWith(MSG.soAdmin);
        });

        it("libera o codenome e permite recadastrar o administrador removido", async function () {
            const { factory, estranho } = await loadFixture(comSegundoAdminFixture);
            await factory.delAdministrador("admin-b");

            await factory.addAdministrador(estranho.address, "admin-b");
            expect(await factory.isAdmin(estranho.address)).to.equal(true);
            expect(await factory.administradores("admin-b")).to.equal(estranho.address);
        });

        it("barra quem nao e owner, mesmo sendo administrador", async function () {
            const { factory, estranho, fabricante } = await loadFixture(comSegundoAdminFixture);
            await expect(factory.connect(estranho).delAdministrador("admin-b"))
                .to.be.revertedWith(MSG.soOwner);
            await expect(factory.connect(fabricante).delAdministrador("admin-b"))
                .to.be.revertedWith(MSG.soOwner);
        });

        it("barra codenome vazio, inexistente ou que pertence a um fabricante", async function () {
            const { factory } = await loadFixture(comSegundoAdminFixture);
            await expect(factory.delAdministrador(""))
                .to.be.revertedWith(MSG.codenomeVazio);
            await expect(factory.delAdministrador("inexistente"))
                .to.be.revertedWith(MSG.adminNaoCadastrado);
            await expect(factory.delAdministrador("fab-a"))
                .to.be.revertedWith(MSG.adminNaoCadastrado);
        });

        it("nao permite remover o owner, nem pelo proprio owner nem por outro admin", async function () {
            const { factory, admin, estranho } = await loadFixture(comSegundoAdminFixture);

            await expect(factory.delAdministrador("admin"))
                .to.be.revertedWith(MSG.ownerIntocavel);
            await expect(factory.connect(estranho).delAdministrador("admin"))
                .to.be.revertedWith(MSG.soOwner);

            expect(await factory.isAdmin(admin.address)).to.equal(true);
            expect(await factory.owner()).to.equal(admin.address);
        });
    });

    describe("delFabricante", function () {
        it("remove fabricante, emite FabricanteRemovido e impede que ele crie lote", async function () {
            const { factory, fabricante, transportadora, hospital } =
                await loadFixture(deployFixture);

            await expect(factory.delFabricante("fab-a"))
                .to.emit(factory, "FabricanteRemovido")
                .withArgs(fabricante.address, "fab-a");

            expect(await factory.isFabricante(fabricante.address)).to.equal(false);
            await expect(
                factory.connect(fabricante).addLote(
                    transportadora.address,
                    100,
                    ethers.utils.id("bula"),
                    ethers.utils.formatBytes32String("Vacina X"),
                    (await time.latest()) + UM_ANO,
                    false,
                    hospital.address
                )
            ).to.be.revertedWith(MSG.soFabricante);
        });
    });

    describe("Lotes", function () {
        it("addLote cria o lote, emite LoteCriado e inicializa o clone", async function () {
            const { factory, fabricante, transportadora, hospital } = await loadFixture(deployFixture);

            await expect(
                factory.connect(fabricante).addLote(
                    transportadora.address, 100, ethers.utils.id("bula"),
                    ethers.utils.formatBytes32String("Vacina X"),
                    (await time.latest()) + UM_ANO, false, hospital.address
                )
            ).to.emit(factory, "LoteCriado").withArgs(1, fabricante.address, anyValue);

            const lote = await ethers.getContractAt("LoteSuprimento", await factory.getLote(1));
            expect(await lote.fabricante()).to.equal(fabricante.address);
            expect(await lote.custodiante()).to.equal(transportadora.address);
            expect(await lote.custodianteSolicitado()).to.equal(ZERO);
            expect(await lote.estado()).to.equal(Estado.Fabricado);
            expect(await factory.getTotalLotes()).to.equal(1);
            expect(await factory.getLotesDoFabricante(fabricante.address)).to.deep.equal([
                lote.address,
            ]);
        });

        it("addLote barra validade no passado (revert vindo do clone)", async function () {
            const { criarLote, fabricante, transportadora, hospital } = await loadFixture(deployFixture);
            await expect(
                criarLote(fabricante, {
                    custodiante: transportadora.address,
                    destinatario: hospital.address,
                    validadeLote: (await time.latest()) - 1,
                })
            ).to.be.revertedWith(MSG.validadePassada);
        });

        it("delLote permite ao fabricante dono remover, emite LoteDeletado e limpa a lista", async function () {
            const { factory, fabricante, id } = await loadFixture(loteFixture);

            await expect(factory.connect(fabricante).delLote(id))
                .to.emit(factory, "LoteDeletado")
                .withArgs(id, fabricante.address, anyValue);

            await expect(factory.getLote(id)).to.be.revertedWith("Lote nao existe");
            expect(await factory.getLotesDoFabricante(fabricante.address)).to.have.lengthOf(0);
            expect(await factory.getTotalLotes()).to.equal(0);
        });

        it("delLote barra outro fabricante de remover lote alheio", async function () {
            const { factory, outroFabricante, id } = await loadFixture(loteFixture);
            await expect(factory.connect(outroFabricante).delLote(id))
                .to.be.revertedWith(MSG.soDonoOuAdmin);
        });

        it("delLote barra a remocao de lote que ja saiu de Fabricado, ate para o admin", async function () {
            const { factory, fabricante, id } = await loadFixture(loteEmTransitoFixture);

            await expect(factory.connect(fabricante).delLote(id))
                .to.be.revertedWith(MSG.loteJaRecolhido);
            await expect(factory.delLote(id))
                .to.be.revertedWith(MSG.loteJaRecolhido);

            expect(await factory.getTotalLotes()).to.equal(1);
        });

        it("delLote permite ao admin remover lote de qualquer fabricante", async function () {
            const { factory, fabricante, id } = await loadFixture(loteFixture);
            await expect(factory.delLote(id)).to.emit(factory, "LoteDeletado");
            expect(await factory.getLotesDoFabricante(fabricante.address)).to.have.lengthOf(0);
        });

        it("delLote mantem a lista do fabricante consistente (swap-and-pop) e nao reutiliza ids", async function () {
            const { factory, criarLote, fabricante, transportadora, hospital } =
                await loadFixture(deployFixture);
            const dados = { custodiante: transportadora.address, destinatario: hospital.address };
            const l1 = await criarLote(fabricante, dados);
            const l2 = await criarLote(fabricante, dados);
            const l3 = await criarLote(fabricante, dados);

            await factory.connect(fabricante).delLote(l1.id);

            const lista = await factory.getLotesDoFabricante(fabricante.address);
            expect(lista).to.have.lengthOf(2);
            expect(lista).to.include.members([l2.lote.address, l3.lote.address]);
            expect(lista).to.not.include(l1.lote.address);

            const l4 = await criarLote(fabricante, dados);
            expect(l4.id).to.equal(4); // id sequencial, nao reaproveita o 1
        });

        it("nao permite inicializar de novo o clone nem o template", async function () {
            const { factory, lote, fabricante, transportadora, hospital } =
                await loadFixture(loteFixture);
            const template = await ethers.getContractAt("LoteSuprimento", await factory.template());
            const args = [
                1, fabricante.address, transportadora.address, 1,
                ethers.utils.id("x"), ethers.utils.formatBytes32String("y"),
                (await time.latest()) + UM_ANO, false, hospital.address,
            ];

            await expect(lote.initialize(...args)).to.be.revertedWith(MSG.jaInicializado);
            await expect(template.initialize(...args)).to.be.revertedWith(MSG.jaInicializado);
        });

        it("getEstadoLote devolve estado, custodiante e custodiante solicitado", async function () {
            const { factory, id, transportadora, hospital, estranho } =
                await loadFixture(loteSolicitadoFixture);

            const [estado, custodiante, solicitado] = await factory.connect(estranho).getEstadoLote(id);
            expect(estado).to.equal(Estado.EmTransito);
            expect(custodiante).to.equal(transportadora.address);
            expect(solicitado).to.equal(hospital.address);
        });
    });
});

// ---------- LoteSuprimento ----------
describe("LoteSuprimento", function () {
    describe("iniciarTransito", function () {
        it("leva o lote de Fabricado para EmTransito e emite EstadoAlterado", async function () {
            const { lote, transportadora } = await loadFixture(loteFixture);
            await expect(lote.connect(transportadora).iniciarTransito())
                .to.emit(lote, "EstadoAlterado")
                .withArgs(Estado.Fabricado, Estado.EmTransito, transportadora.address);
            expect(await lote.estado()).to.equal(Estado.EmTransito);
        });

        it("barra quem nao e o custodiante e lote que ja esta EmTransito", async function () {
            const { lote, transportadora, estranho } = await loadFixture(loteEmTransitoFixture);
            await expect(lote.connect(estranho).iniciarTransito())
                .to.be.revertedWith(MSG.soCustodiante);
            await expect(lote.connect(transportadora).iniciarTransito())
                .to.be.revertedWith(MSG.jaEmTransito);
        });
    });

    describe("Handshake de custodia", function () {
        it("transferirCustodia so registra a solicitacao, sem trocar custodiante nem estado", async function () {
            const { lote, transportadora, hospital } = await loadFixture(loteEmTransitoFixture);

            const tx = lote.connect(transportadora).transferirCustodia(hospital.address);
            await expect(tx)
                .to.emit(lote, "TransferenciaCustodiaSolicitada")
                .withArgs(transportadora.address, hospital.address);
            await expect(tx).to.not.emit(lote, "CustodiaTransferida");

            expect(await lote.custodianteSolicitado()).to.equal(hospital.address);
            expect(await lote.custodiante()).to.equal(transportadora.address);
            expect(await lote.estado()).to.equal(Estado.EmTransito);
        });

        it("transferirCustodia barra nao-custodiante, endereco zero e si mesmo", async function () {
            const { lote, transportadora, estranho } = await loadFixture(loteEmTransitoFixture);
            await expect(lote.connect(estranho).transferirCustodia(estranho.address))
                .to.be.revertedWith(MSG.soCustodiante);
            await expect(lote.connect(transportadora).transferirCustodia(ZERO))
                .to.be.revertedWith(MSG.enderecoVazio);
            await expect(lote.connect(transportadora).transferirCustodia(transportadora.address))
                .to.be.revertedWith(MSG.paraSiMesmo);
        });

        it("aceitarCustodia troca o custodiante e deixa o lote Recolhido", async function () {
            const { lote, transportadora, intermediario } = await loadFixture(loteEmTransitoFixture);
            await lote.connect(transportadora).transferirCustodia(intermediario.address);

            const tx = lote.connect(intermediario).aceitarCustodia();
            await expect(tx)
                .to.emit(lote, "CustodiaTransferida")
                .withArgs(transportadora.address, intermediario.address);
            await expect(tx)
                .to.emit(lote, "EstadoAlterado")
                .withArgs(Estado.EmTransito, Estado.Recolhido, intermediario.address);

            expect(await lote.custodiante()).to.equal(intermediario.address);
            expect(await lote.custodianteSolicitado()).to.equal(ZERO);
            expect(await lote.estado()).to.equal(Estado.Recolhido);
        });

        it("aceitarCustodia deixa o lote Entregue quando quem aceita e o destinatario", async function () {
            const { lote, transportadora, hospital } = await loadFixture(loteSolicitadoFixture);

            const tx = lote.connect(hospital).aceitarCustodia();
            await expect(tx)
                .to.emit(lote, "CustodiaTransferida")
                .withArgs(transportadora.address, hospital.address);
            await expect(tx)
                .to.emit(lote, "EstadoAlterado")
                .withArgs(Estado.EmTransito, Estado.Entregue, hospital.address);

            expect(await lote.custodiante()).to.equal(hospital.address);
            expect(await lote.estado()).to.equal(Estado.Entregue);
        });

        it("recusarCustodia cancela a solicitacao e mantem custodiante e estado", async function () {
            const { lote, transportadora, hospital } = await loadFixture(loteSolicitadoFixture);

            const tx = lote.connect(hospital).recusarCustodia();
            await expect(tx)
                .to.emit(lote, "CustodiaRecusada")
                .withArgs(transportadora.address, hospital.address);
            await expect(tx).to.not.emit(lote, "EstadoAlterado");

            expect(await lote.custodianteSolicitado()).to.equal(ZERO);
            expect(await lote.custodiante()).to.equal(transportadora.address);
            expect(await lote.estado()).to.equal(Estado.EmTransito);

            // a solicitacao nao fica "viva": quem recusou nao consegue aceitar depois
            await expect(lote.connect(hospital).aceitarCustodia())
                .to.be.revertedWith(MSG.semSolicitacao);
        });

        it("permite nova solicitacao para outro custodiante depois de uma recusa", async function () {
            const { lote, transportadora, hospital, intermediario } =
                await loadFixture(loteSolicitadoFixture);
            await lote.connect(hospital).recusarCustodia();

            await lote.connect(transportadora).transferirCustodia(intermediario.address);
            expect(await lote.custodianteSolicitado()).to.equal(intermediario.address);
        });

        it("aceitar e recusar barram quem nao foi o solicitado", async function () {
            const { lote, estranho } = await loadFixture(loteSolicitadoFixture);
            await expect(lote.connect(estranho).aceitarCustodia())
                .to.be.revertedWith(MSG.soSolicitadoAceitar);
            await expect(lote.connect(estranho).recusarCustodia())
                .to.be.revertedWith(MSG.soSolicitadoRecusar);
        });

        it("aceitar e recusar barram quando nao ha solicitacao pendente", async function () {
            const { lote, hospital } = await loadFixture(loteEmTransitoFixture);
            await expect(lote.connect(hospital).aceitarCustodia())
                .to.be.revertedWith(MSG.semSolicitacao);
            await expect(lote.connect(hospital).recusarCustodia())
                .to.be.revertedWith(MSG.semSolicitacao);
        });

        it("transferir, aceitar e recusar barram quando o lote nao esta EmTransito", async function () {
            const { lote, transportadora, hospital } = await loadFixture(loteFixture);
            await expect(lote.connect(transportadora).transferirCustodia(hospital.address))
                .to.be.revertedWith(MSG.precisaEmTransito);
            await expect(lote.connect(hospital).aceitarCustodia())
                .to.be.revertedWith(MSG.precisaEmTransito);
            await expect(lote.connect(hospital).recusarCustodia())
                .to.be.revertedWith(MSG.precisaEmTransito);
        });
    });

    describe("Fluxos completos", function () {
        it("passa por um intermediario: Recolhido > EmTransito > Entregue", async function () {
            const { lote, transportadora, intermediario, hospital } =
                await loadFixture(loteFixture);

            await lote.connect(transportadora).iniciarTransito();
            await lote.connect(transportadora).transferirCustodia(intermediario.address);
            await lote.connect(intermediario).aceitarCustodia();
            expect(await lote.estado()).to.equal(Estado.Recolhido);

            // o antigo custodiante perde o controle do lote
            await expect(lote.connect(transportadora).iniciarTransito())
                .to.be.revertedWith(MSG.soCustodiante);

            // o intermediario precisa declarar que esta levando o lote
            await expect(lote.connect(intermediario).iniciarTransito())
                .to.emit(lote, "EstadoAlterado")
                .withArgs(Estado.Recolhido, Estado.EmTransito, intermediario.address);

            await lote.connect(intermediario).transferirCustodia(hospital.address);
            await lote.connect(hospital).aceitarCustodia();

            expect(await lote.estado()).to.equal(Estado.Entregue);
            expect(await lote.custodiante()).to.equal(hospital.address);
        });

        it("congela o lote depois de Entregue", async function () {
            const { lote, transportadora, hospital } = await loadFixture(loteSolicitadoFixture);
            await lote.connect(hospital).aceitarCustodia(); // Entregue

            await expect(lote.connect(hospital).iniciarTransito())
                .to.be.revertedWith(MSG.jaEntregue);
            await expect(lote.connect(hospital).transferirCustodia(transportadora.address))
                .to.be.revertedWith(MSG.precisaEmTransito);
            await expect(lote.connect(hospital).aceitarCustodia())
                .to.be.revertedWith(MSG.precisaEmTransito);
        });
    });
});
