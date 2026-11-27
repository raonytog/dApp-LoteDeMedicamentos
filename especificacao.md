

| INF17402 \- Blockchains e Smart Contracts Profa. Roberta Lima Gomes \- Departamento de Informática |
| :---: |

	

**PROJETO FINAL DA DISCIPLINA**

O projeto final da disciplina consiste em projetar e desenvolver uma DApp de acordo com os requisitos abaixo. O projeto pode ser desenvolvido em dupla.

**REQUISITOS DO PROJETO**

1. Criar uma dApp com uma ou mais interfaces que ajudem o usuário a interagir com o contrato inteligente  
   - Esta dApp deve ser acessada via http em alguma das máquinas locais do Labgrad3 OU nuvem pública;  
   - O(s) contrato(s) deve(m) ser implantado(s) na rede de teste Sepolia;  
   - **Todos os códigos devem ser disponibilizados via github.**  
2. O(s) contrato(s) inteligente(s) deve(m) usar *modifers* para testar a execução inicial de funções  
3. Seu(s) contrato(s) deve(m) emitir evento(s), e a sua interface deve capturar essse(s) evento(s) reagindo de alguma forma a ele(s).  
   - INFORMAÇÕES ADICIONAIS  
     - Solidity \- Events  
       - [https\://docs.soliditylang.org/en/latest/contracts.html\#events](https://docs.soliditylang.org/en/latest/contracts.html#events)\[web3.js\] https\://www\.w3schools.io/blockchain/solidity-events/  
     - ethers.js (Events)  
       - [https\://docs.ethers.org/v5/concepts/events/](https://docs.ethers.org/v5/concepts/events/)  
       - [https\://docs.ethers.org/v6/api/utils/events/](https://docs.ethers.org/v6/api/utils/events/)  
       - [https\://docs.alchemy.com/docs/solidity-events](https://docs.alchemy.com/docs/solidity-events)  
     - web3.js  
       -  [https\://www\.w3schools.io/blockchain/solidity-events/](https://www.w3schools.io/blockchain/solidity-events/)  
4. **Contract Factory**  
   - Seu contrato principal deve funcionar como um Contract Factory, sendo capaz de criar  novos contratos  
   - Seu contrato principal deve interagir (fazer chamadas) com um dos contratos criados por ele  
   - INFORMAÇÕES ADICIONAIS  
     - Básico  
       - [How to Create a Smart Contract Factory in Solidity using Hardhat](https://www.quicknode.com/guides/smart-contract-development/how-to-create-a-smart-contract-factory-in-solidity-using-hardhat)  
       - Antigo porém didático\!\!  
         - [INTERACT WITH OTHER CONTRACTS FROM SOLIDITY](https://ethereum.org/pt-br/developers/tutorials/interact-with-other-contracts-from-solidity/)   
             
     - Avançado:  
       - [Reduzindo os Custos de Implantação de Contratos Inteligentes com Clones (Factory)](https://bitcoinblock.com.br/2024/07/16/reduzindo-os-custos-de-implantacao-de-contratos-inteligentes-com-clones/)

OBS: Se seu projeto não usar EVM, você deverá usar funcionalidades similares às listadas nos itens 2, 3 e 4\.

5. **Contract Utilizar alguma ferramenta de Unit test**  
   - ex: [Testing contracts with Hardhat/Mocha](https://hardhat.org/tutorial/testing-contracts)

**AVALIAÇÃO**

O projeto será availiado com uma nota de 0 a 10 (que será a nota **Pr** definida no [Programa da Disciplina](https://drive.google.com/file/d/1Y6oJMI0QDVbOaiKDRLrMgKizfte7i5Wa/view?usp=sharing)), dividida de acordo com as seguintes entregas

- **Entrega 1** \- Descrição geral da DApp (Prazo: 10/nov) \- **0,5 ponto**  
  - Envio [via Forms](https://forms.gle/Vkv49YLxQYEx9hs77)  
  - Preencher a [planilha de codinomes](https://docs.google.com/spreadsheets/d/11qbqf0wnlXMfuOnrHyikAqOzCS4Qq38EHQAT9BokP2I/edit?usp=sharing), com o codinome e o endereço ethereum de cada estudante  
- **Entrega 2** \- Contrato *deployed* em uma **rede de teste pública** \+ acesso http à DApp \+ Códigos implementados no git (Prazo:. 03/dez \- 17hs)- **7,5 pontos**  
  - *Para demonstrar o uso da ferramenta de Unit Test, você deverá gravar um pequeno vídeo (2-3 min) demonstrando a realização dos testes:*  
  - Envio [via Forms](https://docs.google.com/forms/d/e/1FAIpQLSe5n0RPaYKrz4XeQtQM8b-62U2_jAV1IYK8_Y-EBr_25dKuSQ/viewform?usp=dialog)  
  -   
- **Entrega 3** \- Apresentação (Prazo: entre 03 e 10/dez.) \- **2 pontos**  
  - Agendamento [via planilha](https://docs.google.com/spreadsheets/d/11AjYn-gmnycXHzkREE_ClcNQhOvhhshOyvxcmgMPjx4/edit?usp=sharing)   
    - A apresentação deverá durar entre **4-5 min**, apresentando **o problema** a ser resolvido e **como você resolveu com seu dApp**  
      - Após a apresentação a professora fará questionamentos técnicos sobre a dApp (explicação de código)  
  - Além do ponto de apresentação no projeto, cada estudante poderá receber turings dos colegas como resultado da apresentação. Os turings recebidos serão contabilizados na **Atividade 14**.