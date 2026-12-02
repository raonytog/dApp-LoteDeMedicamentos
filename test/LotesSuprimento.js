const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

const Estado = { Fabricado: 0, Recolhido: 1, EmTransito: 2, Entregue: 3 };
const UM_ANO = 365 * 24 * 60 * 60;

// ---------- monta o cenario uma vez e cada teste recebe uma copia limpa ----------
async function deployFixture() {
    const [admin, fabricante, outroFabricante, transportadora, hospital, estranho] =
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
        admin, fabricante, outroFabricante, transportadora, hospital, estranho,
    };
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

        it("barra nao-admin de adicionar administrador", async function () {
            const { factory, fabricante, estranho } = await loadFixture(deployFixture);
            await expect(
                factory.connect(fabricante).addAdministrador(estranho.address, "admin-b")
            ).to.be.revertedWith("O usuario logado nao esta cadastrado como administrador");
        });

        it("permite que owner remova administrador e emite AdministradorRemovido", async function () {
            const { factory, estranho } = await loadFixture(deployFixture);
            await factory.addAdministrador(estranho.address, "admin-b");
            await expect(factory.delAdministrador("admin-b"))
                .to.emit(factory, "AdministradorRemovido")
                .withArgs(estranho.address, "admin-b");
            expect(await factory.isAdmin(estranho.address)).to.equal(false);
        });

        it("barra nao-owner de remover administrador e impede remover o proprio owner", async function () {
            const { factory, estranho } = await loadFixture(deployFixture);
            await factory.addAdministrador(estranho.address, "admin-b");
            await expect(
                factory.connect(estranho).delAdministrador("admin-b")
            ).to.be.revertedWith("Apenas o dono da Factory pode executar essa acao");
            await expect(
                factory.delAdministrador("admin")
            ).to.be.revertedWith("O dono da Factory nao pode ser removido");
        });

        it("permite que admin cadastre fabricante e emite FabricanteAdicionado", async function () {
            const { factory, estranho } = await loadFixture(deployFixture);
            await expect(factory.addFabricante(estranho.address, "fab-c"))
                .to.emit(factory, "FabricanteAdicionado")
                .withArgs(estranho.address, "fab-c");
            expect(await factory.isFabricante(estranho.address)).to.equal(true);
        });

        it("barra quem nao e admin de cadastrar fabricante", async function () {
            const { factory, fabricante, estranho } = await loadFixture(deployFixture);
            await expect(
                factory.connect(fabricante).addFabricante(estranho.address, "fab-c")
            ).to.be.revertedWith("O usuario logado nao esta cadastrado como administrador");
        });

        it("barra codenome repetido", async function () {
            const { factory, estranho } = await loadFixture(deployFixture);
            await expect(factory.addFabricante(estranho.address, "fab-a"))
                .to.be.revertedWith("Codenome ja esta em uso");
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
            ).to.be.revertedWith(
                "O usuario logado nao esta cadastrado como fabricante ou administrador da Factory"
            );
        });
    });

    describe("addLote", function () {
        it("cria o lote, emite LoteCriado e inicializa o clone", async function () {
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
            expect(await lote.custodianteSolicitado()).to.equal(ethers.constants.AddressZero);
            expect(await lote.estado()).to.equal(Estado.Fabricado);
            expect(await factory.getTotalLotes()).to.equal(1);
            expect(await factory.getLotesDoFabricante(fabricante.address)).to.deep.equal([
                lote.address,
            ]);
        });

        it("barra quem nao e fabricante nem admin", async function () {
            const { criarLote, estranho, transportadora, hospital } =
                await loadFixture(deployFixture);
            await expect(
                criarLote(estranho, { custodiante: transportadora.address, destinatario: hospital.address })
            ).to.be.revertedWith(
                "O usuario logado nao esta cadastrado como fabricante ou administrador da Factory"
            );
        });

        it("barra validade no passado (revert vindo do contrato clonado)", async function () {
            const { criarLote, fabricante, transportadora, hospital } = await loadFixture(deployFixture);
            await expect(
                criarLote(fabricante, {
                    custodiante: transportadora.address,
                    destinatario: hospital.address,
                    validadeLote: (await time.latest()) - 1,
                })
            ).to.be.revertedWith("Validade deve estar no futuro");
        });
    });

    describe("delLote", function () {
        it("permite ao fabricante dono remover lote Fabricado, emite LoteDeletado e limpa a lista", async function () {
            const { factory, criarLote, fabricante, transportadora, hospital } =
                await loadFixture(deployFixture);
            const dados = { custodiante: transportadora.address, destinatario: hospital.address };
            const { id } = await criarLote(fabricante, dados);

            await expect(factory.connect(fabricante).delLote(id))
                .to.emit(factory, "LoteDeletado")
                .withArgs(id, fabricante.address, anyValue);

            await expect(factory.getLote(id)).to.be.revertedWith("Lote nao existe");
            expect(await factory.getLotesDoFabricante(fabricante.address)).to.have.lengthOf(0);
            expect(await factory.getTotalLotes()).to.equal(0);
        });

        it("barra remocao de lote que ja saiu do estado Fabricado", async function () {
            const { factory, criarLote, fabricante, transportadora, hospital } =
                await loadFixture(deployFixture);
            const { id, lote } = await criarLote(fabricante, {
                custodiante: transportadora.address, destinatario: hospital.address,
            });
            await lote.connect(transportadora).iniciarTransito();
            await expect(factory.connect(fabricante).delLote(id)).to.be.revertedWith(
                "Apenas lotes que ainda nao foram recolhidos podem ser deletados"
            );
        });

        it("barra outro fabricante de remover lote alheio", async function () {
            const { factory, criarLote, fabricante, outroFabricante, transportadora, hospital } =
                await loadFixture(deployFixture);
            const { id } = await criarLote(fabricante, {
                custodiante: transportadora.address, destinatario: hospital.address,
            });
            await expect(factory.connect(outroFabricante).delLote(id)).to.be.revertedWith(
                "Apenas administradores e o fabricante do lote podem deleta-lo"
            );
        });

        it("permite ao admin remover lote de qualquer fabricante", async function () {
            const { factory, criarLote, fabricante, transportadora, hospital } =
                await loadFixture(deployFixture);
            const { id } = await criarLote(fabricante, {
                custodiante: transportadora.address, destinatario: hospital.address,
            });
            await expect(factory.delLote(id)).to.emit(factory, "LoteDeletado");
            expect(await factory.getLotesDoFabricante(fabricante.address)).to.have.lengthOf(0);
        });

        it("mantem a lista consistente (swap-and-pop) e nao reutiliza ids", async function () {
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
    });

    describe("Clones", function () {
        it("nao permite inicializar um clone duas vezes", async function () {
            const { criarLote, fabricante, transportadora, hospital } = await loadFixture(deployFixture);
            const { lote } = await criarLote(fabricante, {
                custodiante: transportadora.address, destinatario: hospital.address,
            });
            await expect(
                lote.initialize(
                    1, fabricante.address, transportadora.address, 1,
                    ethers.utils.id("x"), ethers.utils.formatBytes32String("y"),
                    (await time.latest()) + UM_ANO, false, hospital.address
                )
            ).to.be.revertedWith("Initializable: contract is already initialized");
        });

        it("mantem o template trancado", async function () {
            const { factory, fabricante, hospital } = await loadFixture(deployFixture);
            const template = await ethers.getContractAt("LoteSuprimento", await factory.template());
            await expect(
                template.initialize(
                    1, fabricante.address, fabricante.address, 1,
                    ethers.utils.id("x"), ethers.utils.formatBytes32String("y"),
                    (await time.latest()) + UM_ANO, false, hospital.address
                )
            ).to.be.revertedWith("Initializable: contract is already initialized");
        });
    });

    describe("Consultas", function () {
        it("getEstadoLote devolve estado, custodiante e custodianteSolicitado para qualquer usuario", async function () {
            const { factory, criarLote, fabricante, transportadora, hospital, estranho } =
                await loadFixture(deployFixture);
            const { id } = await criarLote(fabricante, {
                custodiante: transportadora.address, destinatario: hospital.address,
            });
            const [estado, custodiante, custodianteSolicitado] =
                await factory.connect(estranho).getEstadoLote(id);
            expect(estado).to.equal(Estado.Fabricado);
            expect(custodiante).to.equal(transportadora.address);
            expect(custodianteSolicitado).to.equal(ethers.constants.AddressZero);
        });
    });
});

// ---------- LoteSuprimento ----------
describe("LoteSuprimento", function () {
    async function loteFixture() {
        const base = await deployFixture();
        const { lote } = await base.criarLote(base.fabricante, {
            custodiante: base.transportadora.address,
            destinatario: base.hospital.address,
        });
        return { ...base, lote };
    }

    it("percorre o fluxo completo ate Entregue com confirmacao de custodia emitindo os eventos", async function () {
        const { lote, transportadora, hospital } = await loadFixture(loteFixture);

        await expect(lote.connect(transportadora).iniciarTransito())
            .to.emit(lote, "EstadoAlterado")
            .withArgs(Estado.Fabricado, Estado.EmTransito, transportadora.address);

        await expect(lote.connect(transportadora).transferirCustodia(hospital.address))
            .to.emit(lote, "TransferenciaCustodiaSolicitada")
            .withArgs(transportadora.address, hospital.address);

        expect(await lote.custodianteSolicitado()).to.equal(hospital.address);

        await expect(lote.connect(hospital).aceitarCustodia())
            .to.emit(lote, "CustodiaTransferida")
            .withArgs(transportadora.address, hospital.address)
            .and.to.emit(lote, "EstadoAlterado")
            .withArgs(Estado.EmTransito, Estado.Entregue, hospital.address);

        expect(await lote.estado()).to.equal(Estado.Entregue);
        expect(await lote.custodiante()).to.equal(hospital.address);
        expect(await lote.custodianteSolicitado()).to.equal(ethers.constants.AddressZero);
    });

    it("passa para Recolhido quando um custodiante intermediario aceita a custodia", async function () {
        const { lote, transportadora, estranho } = await loadFixture(loteFixture);
        await lote.connect(transportadora).iniciarTransito();
        await lote.connect(transportadora).transferirCustodia(estranho.address);

        await expect(lote.connect(estranho).aceitarCustodia())
            .to.emit(lote, "CustodiaTransferida")
            .withArgs(transportadora.address, estranho.address)
            .and.to.emit(lote, "EstadoAlterado")
            .withArgs(Estado.EmTransito, Estado.Recolhido, estranho.address);

        expect(await lote.estado()).to.equal(Estado.Recolhido);
        expect(await lote.custodiante()).to.equal(estranho.address);
    });

    it("permite ao custodiante solicitado recusar a custodia", async function () {
        const { lote, transportadora, estranho } = await loadFixture(loteFixture);
        await lote.connect(transportadora).iniciarTransito();
        await lote.connect(transportadora).transferirCustodia(estranho.address);

        await expect(lote.connect(estranho).recusarCustodia())
            .to.emit(lote, "CustodiaRecusada")
            .withArgs(transportadora.address, estranho.address);

        expect(await lote.custodiante()).to.equal(transportadora.address);
        expect(await lote.custodianteSolicitado()).to.equal(ethers.constants.AddressZero);
        expect(await lote.estado()).to.equal(Estado.EmTransito);
    });

    it("barra quem nao e o custodiante atual ou solicitado", async function () {
        const { lote, transportadora, hospital, estranho } = await loadFixture(loteFixture);
        await expect(lote.connect(estranho).iniciarTransito())
            .to.be.revertedWith("Apenas o custodiante atual pode executar essa acao");
        await lote.connect(transportadora).iniciarTransito();
        await expect(lote.connect(estranho).transferirCustodia(estranho.address))
            .to.be.revertedWith("Apenas o custodiante atual pode executar essa acao");

        await lote.connect(transportadora).transferirCustodia(hospital.address);
        await expect(lote.connect(estranho).aceitarCustodia())
            .to.be.revertedWith("Apenas o custodiante solicitado na transferencia de custodia pode aceita-la");
        await expect(lote.connect(estranho).recusarCustodia())
            .to.be.revertedWith("Apenas o custodiante solicitado na transferencia de custodia pode recusa-la");
    });

    it("barra transferencia fora de EmTransito, para endereco zero ou para si mesmo", async function () {
        const { lote, transportadora, hospital } = await loadFixture(loteFixture);
        await expect(lote.connect(transportadora).transferirCustodia(hospital.address))
            .to.be.revertedWith("O lote precisa estar em transito para mudanca de custodia");

        await lote.connect(transportadora).iniciarTransito();
        await expect(lote.connect(transportadora).transferirCustodia(ethers.constants.AddressZero))
            .to.be.revertedWith("Endereco nao pode ser vazio");
        await expect(lote.connect(transportadora).transferirCustodia(transportadora.address))
            .to.be.revertedWith("O custodiante atual nao pode transferir a custodia para ele mesmo");
    });

    it("congela o lote depois de Entregue", async function () {
        const { lote, transportadora, hospital } = await loadFixture(loteFixture);
        await lote.connect(transportadora).iniciarTransito();
        await lote.connect(transportadora).transferirCustodia(hospital.address);
        await lote.connect(hospital).aceitarCustodia(); // Entregue

        await expect(lote.connect(hospital).iniciarTransito()).to.be.revertedWith("O lote ja foi entregue");
        await expect(lote.connect(hospital).transferirCustodia(transportadora.address))
            .to.be.revertedWith("O lote precisa estar em transito para mudanca de custodia");
    });
});
