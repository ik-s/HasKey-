// 자동 생성 (scripts/compile-vault.ts, solc 0.8.28+commit.7893614a.Emscripten.clang). 직접 고치지 말 것.
export const agentVaultAbi = [
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "owner_",
        "type": "address"
      },
      {
        "internalType": "address",
        "name": "token_",
        "type": "address"
      },
      {
        "internalType": "string",
        "name": "companyName_",
        "type": "string"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "constructor"
  },
  {
    "inputs": [],
    "name": "BadParams",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "NoMandate",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "NotAgent",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "NotFrozen",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "NotOwner",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "NotOwnerOrGuardian",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "TransferFailed",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "UnknownFunding",
    "type": "error"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint64",
        "name": "mandateId",
        "type": "uint64"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "agent",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "payee",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint128",
        "name": "amount",
        "type": "uint128"
      },
      {
        "indexed": false,
        "internalType": "bytes32",
        "name": "ref",
        "type": "bytes32"
      }
    ],
    "name": "AgentFunded",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint64",
        "name": "mandateId",
        "type": "uint64"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "agent",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "payee",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint128",
        "name": "amount",
        "type": "uint128"
      },
      {
        "indexed": false,
        "internalType": "bytes32",
        "name": "ref",
        "type": "bytes32"
      },
      {
        "indexed": false,
        "internalType": "uint16",
        "name": "reasons",
        "type": "uint16"
      },
      {
        "indexed": false,
        "internalType": "bool",
        "name": "frozen",
        "type": "bool"
      }
    ],
    "name": "Blocked",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint64",
        "name": "mandateId",
        "type": "uint64"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "agent",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "payee",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint128",
        "name": "amount",
        "type": "uint128"
      },
      {
        "indexed": false,
        "internalType": "bytes32",
        "name": "ref",
        "type": "bytes32"
      },
      {
        "indexed": false,
        "internalType": "uint64",
        "name": "settleChainId",
        "type": "uint64"
      }
    ],
    "name": "ExternalAuthorized",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "guardian",
        "type": "address"
      }
    ],
    "name": "GuardianSet",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint64",
        "name": "mandateId",
        "type": "uint64"
      },
      {
        "indexed": true,
        "internalType": "bytes32",
        "name": "ref",
        "type": "bytes32"
      },
      {
        "indexed": false,
        "internalType": "string",
        "name": "hspPaymentId",
        "type": "string"
      },
      {
        "indexed": false,
        "internalType": "bytes32",
        "name": "payTxHash",
        "type": "bytes32"
      }
    ],
    "name": "HspConfirmed",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint64",
        "name": "mandateId",
        "type": "uint64"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "by",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "string",
        "name": "reason",
        "type": "string"
      }
    ],
    "name": "MandateFrozen",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint64",
        "name": "mandateId",
        "type": "uint64"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "agent",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint128",
        "name": "maxPerPayment",
        "type": "uint128"
      },
      {
        "indexed": false,
        "internalType": "uint128",
        "name": "dailyCap",
        "type": "uint128"
      },
      {
        "indexed": false,
        "internalType": "uint128",
        "name": "totalCap",
        "type": "uint128"
      },
      {
        "indexed": false,
        "internalType": "uint64",
        "name": "expiresAt",
        "type": "uint64"
      }
    ],
    "name": "MandateGranted",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint64",
        "name": "mandateId",
        "type": "uint64"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "by",
        "type": "address"
      }
    ],
    "name": "MandateRevoked",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint64",
        "name": "mandateId",
        "type": "uint64"
      }
    ],
    "name": "MandateUnfrozen",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint64",
        "name": "mandateId",
        "type": "uint64"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "agent",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "payee",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint128",
        "name": "amount",
        "type": "uint128"
      },
      {
        "indexed": false,
        "internalType": "bytes32",
        "name": "ref",
        "type": "bytes32"
      },
      {
        "indexed": false,
        "internalType": "uint128",
        "name": "spentAfter",
        "type": "uint128"
      }
    ],
    "name": "Paid",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "payee",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "bool",
        "name": "allowed",
        "type": "bool"
      },
      {
        "indexed": false,
        "internalType": "string",
        "name": "label",
        "type": "string"
      }
    ],
    "name": "PayeeSet",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "amount",
        "type": "uint256"
      }
    ],
    "name": "Withdrawn",
    "type": "event"
  },
  {
    "inputs": [],
    "name": "R_DUPLICATE_REF",
    "outputs": [
      {
        "internalType": "uint16",
        "name": "",
        "type": "uint16"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "R_EXPIRED",
    "outputs": [
      {
        "internalType": "uint16",
        "name": "",
        "type": "uint16"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "R_FUNDING_OPEN",
    "outputs": [
      {
        "internalType": "uint16",
        "name": "",
        "type": "uint16"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "R_LOW_BALANCE",
    "outputs": [
      {
        "internalType": "uint16",
        "name": "",
        "type": "uint16"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "R_NOT_ACTIVE",
    "outputs": [
      {
        "internalType": "uint16",
        "name": "",
        "type": "uint16"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "R_OVER_DAILY_CAP",
    "outputs": [
      {
        "internalType": "uint16",
        "name": "",
        "type": "uint16"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "R_OVER_PER_PAYMENT",
    "outputs": [
      {
        "internalType": "uint16",
        "name": "",
        "type": "uint16"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "R_OVER_TOTAL_CAP",
    "outputs": [
      {
        "internalType": "uint16",
        "name": "",
        "type": "uint16"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "R_PAYEE_NOT_ALLOWED",
    "outputs": [
      {
        "internalType": "uint16",
        "name": "",
        "type": "uint16"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "TRIPWIRE",
    "outputs": [
      {
        "internalType": "uint16",
        "name": "",
        "type": "uint16"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "name": "allowedPayee",
    "outputs": [
      {
        "internalType": "bool",
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "payee",
        "type": "address"
      },
      {
        "internalType": "uint128",
        "name": "amount",
        "type": "uint128"
      },
      {
        "internalType": "bytes32",
        "name": "ref",
        "type": "bytes32"
      },
      {
        "internalType": "uint64",
        "name": "settleChainId",
        "type": "uint64"
      }
    ],
    "name": "authorizeExternal",
    "outputs": [
      {
        "internalType": "bool",
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "balance",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "payee",
        "type": "address"
      },
      {
        "internalType": "uint128",
        "name": "amount",
        "type": "uint128"
      },
      {
        "internalType": "bytes32",
        "name": "ref",
        "type": "bytes32"
      }
    ],
    "name": "check",
    "outputs": [
      {
        "internalType": "uint16",
        "name": "reasons",
        "type": "uint16"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "companyName",
    "outputs": [
      {
        "internalType": "string",
        "name": "",
        "type": "string"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "ref",
        "type": "bytes32"
      },
      {
        "internalType": "string",
        "name": "hspPaymentId",
        "type": "string"
      },
      {
        "internalType": "bytes32",
        "name": "payTxHash",
        "type": "bytes32"
      }
    ],
    "name": "confirmHsp",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "currentMandate",
    "outputs": [
      {
        "internalType": "uint64",
        "name": "",
        "type": "uint64"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "string",
        "name": "reason",
        "type": "string"
      }
    ],
    "name": "freeze",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "payee",
        "type": "address"
      },
      {
        "internalType": "uint128",
        "name": "amount",
        "type": "uint128"
      },
      {
        "internalType": "bytes32",
        "name": "ref",
        "type": "bytes32"
      }
    ],
    "name": "fundAgent",
    "outputs": [
      {
        "internalType": "bool",
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "",
        "type": "bytes32"
      }
    ],
    "name": "fundings",
    "outputs": [
      {
        "internalType": "uint64",
        "name": "mandateId",
        "type": "uint64"
      },
      {
        "internalType": "address",
        "name": "payee",
        "type": "address"
      },
      {
        "internalType": "uint128",
        "name": "amount",
        "type": "uint128"
      },
      {
        "internalType": "bool",
        "name": "confirmed",
        "type": "bool"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint64",
        "name": "id",
        "type": "uint64"
      }
    ],
    "name": "getMandate",
    "outputs": [
      {
        "components": [
          {
            "internalType": "address",
            "name": "agent",
            "type": "address"
          },
          {
            "internalType": "uint128",
            "name": "maxPerPayment",
            "type": "uint128"
          },
          {
            "internalType": "uint128",
            "name": "dailyCap",
            "type": "uint128"
          },
          {
            "internalType": "uint128",
            "name": "totalCap",
            "type": "uint128"
          },
          {
            "internalType": "uint128",
            "name": "spent",
            "type": "uint128"
          },
          {
            "internalType": "uint128",
            "name": "spentToday",
            "type": "uint128"
          },
          {
            "internalType": "uint64",
            "name": "dayStart",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "expiresAt",
            "type": "uint64"
          },
          {
            "internalType": "uint32",
            "name": "payments",
            "type": "uint32"
          },
          {
            "internalType": "uint32",
            "name": "blocked",
            "type": "uint32"
          },
          {
            "internalType": "enum AgentVault.Status",
            "name": "status",
            "type": "uint8"
          }
        ],
        "internalType": "struct AgentVault.Mandate",
        "name": "",
        "type": "tuple"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "agent",
        "type": "address"
      },
      {
        "internalType": "uint128",
        "name": "maxPerPayment",
        "type": "uint128"
      },
      {
        "internalType": "uint128",
        "name": "dailyCap",
        "type": "uint128"
      },
      {
        "internalType": "uint128",
        "name": "totalCap",
        "type": "uint128"
      },
      {
        "internalType": "uint64",
        "name": "expiresAt",
        "type": "uint64"
      }
    ],
    "name": "grant",
    "outputs": [
      {
        "internalType": "uint64",
        "name": "id",
        "type": "uint64"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "guardian",
    "outputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "openFunding",
    "outputs": [
      {
        "internalType": "bytes32",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "owner",
    "outputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "payee",
        "type": "address"
      },
      {
        "internalType": "uint128",
        "name": "amount",
        "type": "uint128"
      },
      {
        "internalType": "bytes32",
        "name": "ref",
        "type": "bytes32"
      }
    ],
    "name": "pay",
    "outputs": [
      {
        "internalType": "bool",
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "name": "payeeLabel",
    "outputs": [
      {
        "internalType": "string",
        "name": "",
        "type": "string"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "",
        "type": "bytes32"
      }
    ],
    "name": "refUsed",
    "outputs": [
      {
        "internalType": "bool",
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "revoke",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "g",
        "type": "address"
      }
    ],
    "name": "setGuardian",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "payee",
        "type": "address"
      },
      {
        "internalType": "bool",
        "name": "allowed",
        "type": "bool"
      },
      {
        "internalType": "string",
        "name": "label",
        "type": "string"
      }
    ],
    "name": "setPayee",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "token",
    "outputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "unfreeze",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "internalType": "uint256",
        "name": "amount",
        "type": "uint256"
      }
    ],
    "name": "withdraw",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  }
] as const;

export const agentVaultBytecode = "0x60c060405234801561001057600080fd5b5060405161272d38038061272d83398101604081905261002f916100c4565b6001600160a01b038316158061004c57506001600160a01b038216155b1561006a5760405163019af63760e01b815260040160405180910390fd5b6001600160a01b03808416608052821660a0526001610089828261023b565b505050506102f9565b80516001600160a01b03811681146100a957600080fd5b919050565b634e487b7160e01b600052604160045260246000fd5b6000806000606084860312156100d957600080fd5b6100e284610092565b92506100f060208501610092565b60408501519092506001600160401b0381111561010c57600080fd5b8401601f8101861361011d57600080fd5b80516001600160401b03811115610136576101366100ae565b604051601f8201601f19908116603f011681016001600160401b0381118282101715610164576101646100ae565b60405281815282820160200188101561017c57600080fd5b60005b8281101561019b5760208185018101518383018201520161017f565b506000602083830101528093505050509250925092565b600181811c908216806101c657607f821691505b6020821081036101e657634e487b7160e01b600052602260045260246000fd5b50919050565b601f82111561023657806000526020600020601f840160051c810160208510156102135750805b601f840160051c820191505b81811015610233576000815560010161021f565b50505b505050565b81516001600160401b03811115610254576102546100ae565b6102688161026284546101b2565b846101ec565b6020601f82116001811461029c57600083156102845750848201515b600019600385901b1c1916600184901b178455610233565b600084815260208120601f198516915b828110156102cc57878501518255602094850194600190920191016102ac565b50848210156102ea5786840151600019600387901b60f8161c191681555b50505050600190811b01905550565b60805160a0516123c261036b6000396000818161051501528181610e23015281816111090152611aeb015260008181610381015281816106090152818161065a01528181610eb901528181610f9e0152818161102f0152818161118c015281816113d701526116ba01526123c26000f3fe608060405234801561001057600080fd5b50600436106102065760003560e01c80638da5cb5b1161011a578063c0d8c2bf116100ad578063efdb38281161007c578063efdb3828146104d5578063f3fef3a3146104f5578063f5ec2eed14610508578063fc0c546a14610510578063fceabd001461053757600080fd5b8063c0d8c2bf1461047c578063e03857b01461048f578063e6a86fb0146104af578063ee88527f146104c257600080fd5b8063b0c9e892116100e9578063b0c9e8921461045c578063b6549f7514610464578063b69ef8a81461046c578063b9b4113d1461047457600080fd5b80638da5cb5b1461037c57806398897c44146103a35780639a73c112146103ab578063ad3317671461044557600080fd5b80634ebdbed31161019d5780636101cedf1161016c5780636101cedf1461033d5780636a28f0001461034557806381464a591461034d578063842f7bb2146103605780638a0dac4a1461036957600080fd5b80634ebdbed3146102f757806351140c961461030a5780635fb12f6d1461032d5780635ff7cdb11461033557600080fd5b8063452a9320116101d9578063452a93201461028657806346d97ab7146102b157806348b118f5146102cc5780634d3d98bb146102ef57600080fd5b806310a259911461020b57806313050035146102335780631a88edc11461025e5780633f99bc7e14610271575b600080fd5b61021e610219366004611c57565b61053f565b60405190151581526020015b60405180910390f35b610246610241366004611cab565b6105fc565b6040516001600160401b03909116815260200161022a565b61021e61026c366004611d10565b610a14565b61028461027f366004611da5565b610b52565b005b600054610299906001600160a01b031681565b6040516001600160a01b03909116815260200161022a565b6102b9604081565b60405161ffff909116815260200161022a565b61021e6102da366004611df7565b60046020526000908152604090205460ff1681565b6102b9602081565b6102b9610305366004611c57565b610c58565b61021e610318366004611e12565b60066020526000908152604090205460ff1681565b6102b9608081565b6102b9600181565b6102b960bc81565b610284610eae565b600254610246906001600160401b031681565b6102b961010081565b610284610377366004611df7565b610f93565b6102997f000000000000000000000000000000000000000000000000000000000000000081565b6102b9600481565b6104036103b9366004611e12565b600760205260009081526040902080546001909101546001600160401b03821691600160401b90046001600160a01b0316906001600160801b03811690600160801b900460ff1684565b604080516001600160401b0390951685526001600160a01b0390931660208501526001600160801b03909116918301919091521515606082015260800161022a565b61044e60085481565b60405190815260200161022a565b6102b9600281565b610284611024565b61044e6110f1565b6102b9601081565b61028461048a366004611e39565b611181565b6104a261049d366004611e9b565b611276565b60405161022a9190611eee565b6102846104bd36600461200c565b6113cc565b61021e6104d0366004611c57565b6114d8565b6104e86104e3366004611df7565b611615565b60405161022a9190612071565b6102846105033660046120a4565b6116af565b6104e8611749565b6102997f000000000000000000000000000000000000000000000000000000000000000081565b6102b9600881565b600061054e8484846000611756565b61055a575060006105f5565b61056d84846001600160801b0316611aca565b600280546001600160401b03166000818152600360209081526040918290209384015482516001600160801b038981168252928101889052600160801b9091049091168183015290516001600160a01b03881692339290917fc1470c3ba6670d7af187241588421e006b3f2108b6d85fbc4dd75d785b359b109181900360600190a460019150505b9392505050565b6000336001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001614610647576040516330cd747160e01b815260040160405180910390fd5b6001600160a01b038616158061068e57507f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316866001600160a01b0316145b156106ac5760405163019af63760e01b815260040160405180910390fd5b6001600160801b03851615806106d35750846001600160801b0316846001600160801b0316105b806106ef5750836001600160801b0316836001600160801b0316105b80610703575042826001600160401b031611155b156107215760405163019af63760e01b815260040160405180910390fd5b6002546001600160401b03168015801590610775575060036001600160401b038216600090815260036020819052604090912060040154600160401b900460ff169081111561077257610772611eb6565b14155b156107cf576001600160401b038116600081815260036020526040808220600401805460ff60401b1916600360401b179055513392917f68665b80ed67231287b319de211f8818dfb23bc4408e2ed25775e295937a3bc591a35b6107da8160016120e4565b6002805467ffffffffffffffff19166001600160401b038381169190911790915560408051610160810182526001600160a01b038b1681526001600160801b038a8116602083015289811692820192909252908716606082015260006080820181905260a0820181905242831660c083015291861660e082015261010081018290526101208101919091529092506101408101600190526001600160401b03838116600090815260036020818152604092839020855181546001600160a01b0319166001600160a01b0390911617815590850151928501516001600160801b03938416600160801b918516820217600183015560608601516080870151908516908516820217600283015560a0860151828401805460c089015160e08a0151939097166001600160c01b031990911617958716909202949094176001600160c01b0316600160c01b94909516939093029390931790915561010083015160048301805461012086015163ffffffff93841667ffffffffffffffff19909216919091176401000000009390911692909202919091178082556101408501519260ff60401b1990911690600160401b90849081111561099957610999611eb6565b021790555050604080516001600160801b03898116825288811660208301528716818301526001600160401b03868116606083015291516001600160a01b038b169350918516917fc928e067008c0253349530a85f9513529cd736bd6ee1e0505796f0acc09bcf6c9181900360800190a35095945050505050565b6000610a238585856001611756565b610a2f57506000610b4a565b60408051608081018252600280546001600160401b0390811683526001600160a01b03808a1660208086018281526001600160801b03808d16888a01908152600060608a018181528e825260079095528a9020985189549351909616600160401b026001600160e01b0319909316958716959095179190911787559251600196909601805491511515600160801b026001600160881b03199092169690931695909517949094179055600887905590549251919233929116907fb4777ac0146b76fdb33123f1bdd7e810dd68f1ce6d2e2a86863cffc4f942a49090610b3e908990899089906001600160801b0393909316835260208301919091526001600160401b0316604082015260600190565b60405180910390a45060015b949350505050565b600084815260076020526040902080546001600160401b03161580610b8257506001810154600160801b900460ff165b15610ba0576040516340db0f1360e01b815260040160405180910390fd5b80546001600160401b03166000908152600360205260409020546001600160a01b03163314610be257604051630d9ab13f60e01b815260040160405180910390fd5b60018101805460ff60801b1916600160801b179055600854859003610c075760006008555b805460405186916001600160401b0316907f2194ef30dae7dab6bc5c6062cfaf54f8de6effd0acc93287329f0f3723997c1d90610c4990889088908890612132565b60405180910390a35050505050565b6002546000906001600160401b0316808203610c785760019150506105f5565b6001600160401b038116600090815260036020526040902060016004820154600160401b900460ff166003811115610cb257610cb2611eb6565b14610cbe576001831792505b6003810154600160c01b90046001600160401b03164210610ce0576002831792505b6001600160a01b03861660009081526004602052604090205460ff16610d07576004831792505b6001600160801b0385161580610d2d575060018101546001600160801b03908116908616115b15610d39576008831792505b6003810154600090610d5e90600160801b90046001600160401b031662015180612156565b421015610d785760038201546001600160801b0316610d7b565b60005b60018301549091506001600160801b03600160801b909104811690610da590888116908416612156565b1115610db2576010841793505b60028201546001600160801b0380821691610dd89189811691600160801b900416612156565b1115610de5576020841793505b60008581526006602052604090205460ff1615610e03576040841793505b6040516370a0823160e01b81523060048201526001600160801b038716907f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316906370a0823190602401602060405180830381865afa158015610e72573d6000803e3d6000fd5b505050506040513d601f19601f82011682018060405250810190610e969190612169565b1015610ea457610100841793505b5050509392505050565b336001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001614610ef7576040516330cd747160e01b815260040160405180910390fd5b6000610f01611bd8565b905060026004820154600160401b900460ff166003811115610f2557610f25611eb6565b14610f4357604051638208cbe560e01b815260040160405180910390fd5b60048101805460ff60401b1916600160401b1790556002546040516001600160401b03909116907f3ce95f85da3740f3cab93b742fecc466174e0a67fbfc8dafdb1d44d94906c1da90600090a250565b336001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001614610fdc576040516330cd747160e01b815260040160405180910390fd5b600080546001600160a01b0319166001600160a01b038316908117825560405190917fe6c09ffe4572dc9ceaa5ddde4ae41befa655d6fdfe8052077af0970f700e942e91a250565b336001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000161461106d576040516330cd747160e01b815260040160405180910390fd5b6000611077611bd8565b905060036004820154600160401b900460ff16600381111561109b5761109b611eb6565b146110ee5760048101805460ff60401b1916600360401b17905560025460405133916001600160401b0316907f68665b80ed67231287b319de211f8818dfb23bc4408e2ed25775e295937a3bc590600090a35b50565b6040516370a0823160e01b81523060048201526000907f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316906370a0823190602401602060405180830381865afa158015611158573d6000803e3d6000fd5b505050506040513d601f19601f8201168201806040525081019061117c9190612169565b905090565b336001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016146111ca576040516330cd747160e01b815260040160405180910390fd5b6001600160a01b0384166111f15760405163019af63760e01b815260040160405180910390fd5b6001600160a01b0384166000908152600460209081526040808320805460ff19168715151790556005909152902061122a828483612220565b50836001600160a01b03167ffac35c367aea17e00ab490e2cc5b62278c64d140200514a03c282d0953587d0d848484604051611268939291906122df565b60405180910390a250505050565b6112d36040805161016081018252600080825260208201819052918101829052606081018290526080810182905260a0810182905260c0810182905260e08101829052610100810182905261012081018290529061014082015290565b6001600160401b0382811660009081526003602081815260409283902083516101608101855281546001600160a01b0316815260018201546001600160801b0380821694830194909452600160801b9081900484169582019590955260028201548084166060830152859004831660808201528184015492831660a0820152938204851660c0850152600160c01b90910490931660e0830152600483015463ffffffff808216610100850152640100000000820416610120840152919291610140840191600160401b90910460ff16908111156113b2576113b2611eb6565b60038111156113c3576113c3611eb6565b90525092915050565b336001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000161480159061142357506000546001600160a01b0316158061142357506000546001600160a01b03163314155b1561144157604051631624911f60e11b815260040160405180910390fd5b600061144b611bd8565b905060016004820154600160401b900460ff16600381111561146f5761146f611eb6565b036114d35760048101805460ff60401b1916600160411b17905560025460405133916001600160401b0316907faaad73fd13c4124f3bce2871e523c551b0968a0d63cb665430d6f910a500c126906114ca9087908790612304565b60405180910390a35b505050565b60006114e78484846001611756565b6114f3575060006105f5565b604080516080810182526002546001600160401b0390811682526001600160a01b0380881660208085019182526001600160801b03808a168688018181526000606089018181528c8252600790955298909820965187549451909516600160401b026001600160e01b031990941694909516939093179190911784559351600193909301805494511515600160801b026001600160881b0319909516939091169290921792909217905560088390556115ad903390611aca565b600254604080516001600160801b0386168152602081018590526001600160a01b0387169233926001600160401b03909116917f75ee247916035f89976a7ab4e27c74232265cf661544b822155382b206201a8a910160405180910390a45060019392505050565b6005602052600090815260409020805461162e90612198565b80601f016020809104026020016040519081016040528092919081815260200182805461165a90612198565b80156116a75780601f1061167c576101008083540402835291602001916116a7565b820191906000526020600020905b81548152906001019060200180831161168a57829003601f168201915b505050505081565b336001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016146116f8576040516330cd747160e01b815260040160405180910390fd5b6117028282611aca565b816001600160a01b03167f7084f5476618d8e60b11ef0d7d3f06914655adb8793e28ff7f018d4c76d505d58260405161173d91815260200190565b60405180910390a25050565b6001805461162e90612198565b6002546000906001600160401b031680820361178557604051638814cafb60e01b815260040160405180910390fd5b6001600160401b038116600090815260036020526040902080546001600160a01b031633146117c757604051630d9ab13f60e01b815260040160405180910390fd5b60006117d4888888610c58565b90508480156117e4575060085415155b156117ed576080175b61ffff81161561197257600060016004840154600160401b900460ff16600381111561181b5761181b611eb6565b14801561182a575060bc821615155b905080156118a15760048301805460ff60401b1916600160411b17905560408051602080825260089082015267747269707769726560c01b81830152905133916001600160401b038716917faaad73fd13c4124f3bce2871e523c551b0968a0d63cb665430d6f910a500c126916060908290030190a35b60048381018054600192906118c5908490640100000000900463ffffffff16612318565b92506101000a81548163ffffffff021916908363ffffffff160217905550886001600160a01b0316336001600160a01b0316856001600160401b03167fb3ea0c62f8625f4d99ef761b8036a0d3e55572af38e40fd65c625ba48a9690838b8b878760405161195d94939291906001600160801b03949094168452602084019290925261ffff1660408301521515606082015260800190565b60405180910390a46000945050505050610b4a565b600382015461199490600160801b90046001600160401b031662015180612156565b42106119d1576003820180546001600160c01b031916600160801b426001600160401b0316026fffffffffffffffffffffffffffffffff19161790555b6003820180548891906000906119f19084906001600160801b0316612334565b92506101000a8154816001600160801b0302191690836001600160801b03160217905550868260020160108282829054906101000a90046001600160801b0316611a3b9190612334565b92506101000a8154816001600160801b0302191690836001600160801b0316021790555060018260040160008282829054906101000a900463ffffffff16611a839190612318565b825463ffffffff9182166101009390930a92830291909202199091161790555050506000938452505060066020525060409020805460ff1916600190811790915592915050565b6040516001600160a01b0383811660248301526044820183905260009182917f0000000000000000000000000000000000000000000000000000000000000000169060640160408051601f198184030181529181526020820180516001600160e01b031663a9059cbb60e01b17905251611b449190612353565b6000604051808303816000865af19150503d8060008114611b81576040519150601f19603f3d011682016040523d82523d6000602084013e611b86565b606091505b5091509150811580611bb45750805115801590611bb4575080806020019051810190611bb2919061236f565b155b15611bd2576040516312171d8360e31b815260040160405180910390fd5b50505050565b6002546000906001600160401b03168103611c0657604051638814cafb60e01b815260040160405180910390fd5b506002546001600160401b0316600090815260036020526040902090565b80356001600160a01b0381168114611c3b57600080fd5b919050565b80356001600160801b0381168114611c3b57600080fd5b600080600060608486031215611c6c57600080fd5b611c7584611c24565b9250611c8360208501611c40565b929592945050506040919091013590565b80356001600160401b0381168114611c3b57600080fd5b600080600080600060a08688031215611cc357600080fd5b611ccc86611c24565b9450611cda60208701611c40565b9350611ce860408701611c40565b9250611cf660608701611c40565b9150611d0460808701611c94565b90509295509295909350565b60008060008060808587031215611d2657600080fd5b611d2f85611c24565b9350611d3d60208601611c40565b925060408501359150611d5260608601611c94565b905092959194509250565b60008083601f840112611d6f57600080fd5b5081356001600160401b03811115611d8657600080fd5b602083019150836020828501011115611d9e57600080fd5b9250929050565b60008060008060608587031215611dbb57600080fd5b8435935060208501356001600160401b03811115611dd857600080fd5b611de487828801611d5d565b9598909750949560400135949350505050565b600060208284031215611e0957600080fd5b6105f582611c24565b600060208284031215611e2457600080fd5b5035919050565b80151581146110ee57600080fd5b60008060008060608587031215611e4f57600080fd5b611e5885611c24565b93506020850135611e6881611e2b565b925060408501356001600160401b03811115611e8357600080fd5b611e8f87828801611d5d565b95989497509550505050565b600060208284031215611ead57600080fd5b6105f582611c94565b634e487b7160e01b600052602160045260246000fd5b60048110611eea57634e487b7160e01b600052602160045260246000fd5b9052565b81516001600160a01b0316815261016081016020830151611f1a60208401826001600160801b03169052565b506040830151611f3560408401826001600160801b03169052565b506060830151611f5060608401826001600160801b03169052565b506080830151611f6b60808401826001600160801b03169052565b5060a0830151611f8660a08401826001600160801b03169052565b5060c0830151611fa160c08401826001600160401b03169052565b5060e0830151611fbc60e08401826001600160401b03169052565b50610100830151611fd661010084018263ffffffff169052565b50610120830151611ff061012084018263ffffffff169052565b50610140830151612005610140840182611ecc565b5092915050565b6000806020838503121561201f57600080fd5b82356001600160401b0381111561203557600080fd5b61204185828601611d5d565b90969095509350505050565b60005b83811015612068578181015183820152602001612050565b50506000910152565b602081526000825180602084015261209081604085016020870161204d565b601f01601f19169190910160400192915050565b600080604083850312156120b757600080fd5b6120c083611c24565b946020939093013593505050565b634e487b7160e01b600052601160045260246000fd5b6001600160401b038181168382160190811115612103576121036120ce565b92915050565b81835281816020850137506000828201602090810191909152601f909101601f19169091010190565b604081526000612146604083018587612109565b9050826020830152949350505050565b80820180821115612103576121036120ce565b60006020828403121561217b57600080fd5b5051919050565b634e487b7160e01b600052604160045260246000fd5b600181811c908216806121ac57607f821691505b6020821081036121cc57634e487b7160e01b600052602260045260246000fd5b50919050565b601f8211156114d357806000526020600020601f840160051c810160208510156121f95750805b601f840160051c820191505b818110156122195760008155600101612205565b5050505050565b6001600160401b0383111561223757612237612182565b61224b836122458354612198565b836121d2565b6000601f84116001811461227f57600085156122675750838201355b600019600387901b1c1916600186901b178355612219565b600083815260209020601f19861690835b828110156122b05786850135825560209485019460019092019101612290565b50868210156122cd5760001960f88860031b161c19848701351681555b505060018560011b0183555050505050565b83151581526040602082015260006122fb604083018486612109565b95945050505050565b602081526000610b4a602083018486612109565b63ffffffff8181168382160190811115612103576121036120ce565b6001600160801b038181168382160190811115612103576121036120ce565b6000825161236581846020870161204d565b9190910192915050565b60006020828403121561238157600080fd5b81516105f581611e2b56fea2646970667358221220bd5f4edd1240d34762b2e826a32db97c1f4d6754712dcca382871af2e689d04764736f6c634300081c0033" as const;

export const testUsdcAbi = [
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "owner",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "spender",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "value",
        "type": "uint256"
      }
    ],
    "name": "Approval",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "from",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "value",
        "type": "uint256"
      }
    ],
    "name": "Transfer",
    "type": "event"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      },
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "name": "allowance",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "spender",
        "type": "address"
      },
      {
        "internalType": "uint256",
        "name": "value",
        "type": "uint256"
      }
    ],
    "name": "approve",
    "outputs": [
      {
        "internalType": "bool",
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "name": "balanceOf",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "decimals",
    "outputs": [
      {
        "internalType": "uint8",
        "name": "",
        "type": "uint8"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "internalType": "uint256",
        "name": "value",
        "type": "uint256"
      }
    ],
    "name": "mint",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "name",
    "outputs": [
      {
        "internalType": "string",
        "name": "",
        "type": "string"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "symbol",
    "outputs": [
      {
        "internalType": "string",
        "name": "",
        "type": "string"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "totalSupply",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "internalType": "uint256",
        "name": "value",
        "type": "uint256"
      }
    ],
    "name": "transfer",
    "outputs": [
      {
        "internalType": "bool",
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "from",
        "type": "address"
      },
      {
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "internalType": "uint256",
        "name": "value",
        "type": "uint256"
      }
    ],
    "name": "transferFrom",
    "outputs": [
      {
        "internalType": "bool",
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  }
] as const;

export const testUsdcBytecode = "0x6080604052348015600f57600080fd5b506106358061001f6000396000f3fe608060405234801561001057600080fd5b506004361061009e5760003560e01c806340c10f191161006657806340c10f191461014857806370a082311461015d57806395d89b411461017d578063a9059cbb146101a1578063dd62ed3e146101b457600080fd5b806306fdde03146100a3578063095ea7b3146100e157806318160ddd1461010457806323b872dd1461011b578063313ce5671461012e575b600080fd5b6100cb6040518060400160405280600981526020016854657374205553444360b81b81525081565b6040516100d8919061049d565b60405180910390f35b6100f46100ef366004610507565b6101df565b60405190151581526020016100d8565b61010d60005481565b6040519081526020016100d8565b6100f4610129366004610531565b61024c565b610136600681565b60405160ff90911681526020016100d8565b61015b610156366004610507565b6102ff565b005b61010d61016b36600461056e565b60016020526000908152604090205481565b6100cb60405180604001604052806005815260200164745553444360d81b81525081565b6100f46101af366004610507565b610387565b61010d6101c2366004610590565b600260209081526000928352604080842090915290825290205481565b3360008181526002602090815260408083206001600160a01b038716808552925280832085905551919290917f8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b9259061023a9086815260200190565b60405180910390a35060015b92915050565b6001600160a01b038316600090815260026020908152604080832033845290915281205460001981146102e957828110156102ba5760405162461bcd60e51b8152602060048201526009602482015268616c6c6f77616e636560b81b60448201526064015b60405180910390fd5b6102c483826105d9565b6001600160a01b03861660009081526002602090815260408083203384529091529020555b6102f485858561039d565b506001949350505050565b8060008082825461031091906105ec565b90915550506001600160a01b0382166000908152600160205260408120805483929061033d9084906105ec565b90915550506040518181526001600160a01b038316906000907fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef9060200160405180910390a35050565b600061039433848461039d565b50600192915050565b6001600160a01b0383166000908152600160205260409020548111156103ef5760405162461bcd60e51b815260206004820152600760248201526662616c616e636560c81b60448201526064016102b1565b6001600160a01b038316600090815260016020526040812080548392906104179084906105d9565b90915550506001600160a01b038216600090815260016020526040812080548392906104449084906105ec565b92505081905550816001600160a01b0316836001600160a01b03167fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef8360405161049091815260200190565b60405180910390a3505050565b602081526000825180602084015260005b818110156104cb57602081860181015160408684010152016104ae565b506000604082850101526040601f19601f83011684010191505092915050565b80356001600160a01b038116811461050257600080fd5b919050565b6000806040838503121561051a57600080fd5b610523836104eb565b946020939093013593505050565b60008060006060848603121561054657600080fd5b61054f846104eb565b925061055d602085016104eb565b929592945050506040919091013590565b60006020828403121561058057600080fd5b610589826104eb565b9392505050565b600080604083850312156105a357600080fd5b6105ac836104eb565b91506105ba602084016104eb565b90509250929050565b634e487b7160e01b600052601160045260246000fd5b81810381811115610246576102466105c3565b80820180821115610246576102466105c356fea264697066735822122041723a0b7ddd302582f7c06a09c6fddd6275e4ab2887a1218b45bc19f44df2e064736f6c634300081c0033" as const;
