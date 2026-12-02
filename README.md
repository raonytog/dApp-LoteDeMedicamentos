# dApp-LoteDeSuprimento

[https://raonytog.github.io/lote-suprimento-tracker/](https://raonytog.github.io/lote-suprimento-tracker/)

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

---

# Possíveis funções:
## Factory
* CRUD de fabricante (add, delete, update)
* CRUD de lote
* get do total de lotes criados
* get de lotes do fabricante
* get do status do lote 

## Lotes
* confirmar entrega
* transferir custodia
* get do historico
* alterar status do lote


## Controle de acesso
* Fabricante define quem poderia acompanhar o tramite do lote e as entregas. Modalidade publica e restrita (somente endereços definidos).
* 3 fronts: um do fabricante, membro da cadeia e o outro usuário padrão que poderia ver informações dos medicamentos no fim da cadeia.
* Evento: fabricante consegue acompanhar o trajeto durante todo o processo de entrega. Fazer no front esse acompanhamento da entrega.
* Evento: sinalizar data de validade.
* Histórico de como o medicamento estava durante o processo de entrega do medicamento (temperatura). Da para inserir evento no meio.
* Tirar struct Bula e adicionar apenas o hash de alguma especie de item que registre a bula.

## Estados
Alterar troca de estado. Apenas o estado "Em trânsito" será manual. Será possível transferir a custódia apenas no estado "Em trânsito".