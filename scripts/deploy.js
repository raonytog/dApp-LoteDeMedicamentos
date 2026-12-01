const fs = require("fs");
const path = require("path");
const { ethers, network, artifacts } = require("hardhat");

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Rede:", network.name);
  console.log("Deployer (sera o administrador):", deployer.address);

  const Factory = await ethers.getContractFactory("LoteFactory");
  const factory = await Factory.deploy();
  await factory.deployed();
  const recibo = await factory.deployTransaction.wait();
  const template = await factory.template();

  const { chainId } = await ethers.provider.getNetwork();
  console.log("LoteFactory:", factory.address);
  console.log("Template LoteSuprimento:", template);
  console.log("Bloco do deploy:", recibo.blockNumber, "| chainId:", chainId);

  const dir = path.join(__dirname, "..", "frontend", "src", "contracts");
  fs.mkdirSync(dir, { recursive: true });

  // endereco por chainId
  const arquivo = path.join(dir, "deployments.json");
  let atual = {};
  if (fs.existsSync(arquivo)) {
    try { atual = JSON.parse(fs.readFileSync(arquivo, "utf8")); } catch (e) { atual = {}; }
  }
  atual[String(chainId)] = {
    address: factory.address,
    deployBlock: recibo.blockNumber,
    template,
    rede: network.name,
  };
  fs.writeFileSync(arquivo, JSON.stringify(atual, null, 2));

  // ABIs usadas pelo front
  for (const nome of ["LoteFactory", "LoteSuprimento"]) {
    const art = await artifacts.readArtifact(nome);
    fs.writeFileSync(path.join(dir, nome + ".json"), JSON.stringify(art, null, 2));
  }
  console.log("Enderecos e ABIs gravados em", dir);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});