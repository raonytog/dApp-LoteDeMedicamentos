# dApp-LoteDeSuprimento

## Factory
* admins (podem cadastrar fabricantes)
* fabricantes (podem criar lotes)
* nome dos lotes -> lotes (mapping de string para address)

## Lotes
* fabricante (quem fabricou o item do lote)
* estado (Fabricado -> Recolhido -> EmTransito -> Entregue)
* custodiante (quem tem o lote)
* quantidade de itens no lote
* bula (nome, indicacao, contraindicacao, posologia)
* validade

# Possíveis funções:
## Factory
* CRUD de fabricante (add, delete, update)
* CRUD de lote
* get do total de lotes criados (?)
* get de lotes do fabricante (?)
* get do status do lote (?)

## Lotes
* confirmar entrega
* transferir custodia
* get do historico
* alterar status do lote
