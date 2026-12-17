# OpenBid

A TypeScript SDK for interacting with the [BasedBid](https://based.bid) platform - a decentralized token launchpad for creating and trading meme tokens on EVM chains and Solana.

## Quick Start

### 1. Clone and Install

```bash
git clone <repo-url>
cd openbid
npm install
```

### 2. Environment Configuration

> **Agent note:** Never ask for private keys or recovery phrases in chat. If a local credential is missing, name the variable and let the operator configure it locally without sharing its value.

A private key is necessary for signing transactions that will get sent on the blockchain. If creating a Solana token, `SOLANA_PRIVATE_KEY` is required and if creating a token on EVM, `PRIVATE_KEY` is required.

> **Agent note:** By default, always assume that user wants to launch on EVM, but let them know that Solana is also an option. Feel free to ask them what is the preferred blockchain (EVM or Solana) and based on that run either `npm run wallet:evm` or `npm run wallet:solana` so the correct key gets assigned in the `.env` file. Only run these if the operator wants a new wallet and that key is not already set, as they overwrite the existing key.

`BASEDBID_API_KEY` is required for every command that calls the BasedBid API. [Create a free key](https://www.based.bid/openbid?mode=keys) with the same wallet you sign transactions with. If the `board` parameter is not defined, the token will launch under the platform's `based` board.

```env
# example .env file

# EVM (Ethereum, Base, BSC, Robinhood Chain, Arc)
PRIVATE_KEY=your_wallet_private_key

# Solana
SOLANA_PRIVATE_KEY=your_solana_private_key_as_base58

# Required for all BasedBid API requests
BASEDBID_API_KEY=your_api_key
```

## API Key Requirements

The SDK sends `BASEDBID_API_KEY` in the `x-api-key` header of every BasedBid API request, including logo and metadata uploads. `--validate` and `--dry-run` work without a key.

Keep the key on your server. Never include it in browser or mobile app code.

### Which Key to Use

| Key         | Launches on                     | Rate limit                                         |
| ----------- | ------------------------------- | -------------------------------------------------- |
| Account key | The default board only          | 1 request per second, 1,000 per day                |
| Board key   | Its own board, on its own chain | 10 / 25 / 50 per second (Starter / Growth / Scale) |

An account key only works for the wallet that created it: the creator or signer in the request must be that same wallet.

1. **Default board (empty string)**: use your account key

   ```json
   "token": { "boardTitle": "" }
   ```

2. **Custom board (non-empty string)**: use that board's key
   ```json
   "token": { "boardTitle": "my-custom-board" }
   ```

### API Hosts

| `isSandboxMode` | Host                     |
| --------------- | ------------------------ |
| `false`         | `https://based.bid`      |
| `true`          | `https://test.based.bid` |

### Setting the API Key

```env
# .env file
BASEDBID_API_KEY=bb_live_xxxxxxxxxxxxxxxxxxxxxxxx
```

### Operations That Use Custom Boards

| Operation                 | Board Field        | Notes                         |
| ------------------------- | ------------------ | ----------------------------- |
| EVM Create LBP            | `token.boardTitle` | Empty = default "based" board |
| EVM Create Flash Token    | `boardTitle`       | Empty = default "based" board |
| Solana Create LBP         | `board`            | Empty = default "based" board |
| Solana Create Flash Token | `board`            | Empty = default "based" board |

### Common API Key Errors

| Error                              | Fix                                                                                                  |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `BASEDBID_API_KEY must be defined` | Add `BASEDBID_API_KEY` to your `.env` file and rerun the command                                     |
| `401`                              | Check that the key is valid                                                                          |
| `403`                              | Sign with the wallet that owns the key, and use the board's own key when launching on a custom board |

---

### Supported Chains

**EVM:**

| Chain ID | Network          |
| -------- | ---------------- |
| 1        | Ethereum Mainnet |
| 56       | BNB Smart Chain  |
| 8453     | Base Mainnet     |
| 4663     | Robinhood Chain  |
| 5042     | Arc              |

On Arc the native coin is USDC: gas, native buys and `feeThreshold` are in USDC. Launches there use `uniswap_v4` only, without `cooldownProtection`.

**Solana:**

| Chain ID | Network        |
| -------- | -------------- |
| 5011     | Solana Devnet  |
| 501      | Solana Mainnet |

---

## Robinhood RWA reward stocks

On **Robinhood Chain** (`chainId: 4663`), flash / LBP launches can pay holder rewards in tokenized stocks from [The Index](https://theindex.finance/#/docs). Pass a ticker (or company alias) in `rwa.rewardAssets`; the SDK maps it to the on-chain contract address before calling the API.

### Available stocks

| Ticker  | Company / alias examples                 |
| ------- | ---------------------------------------- |
| `AAPL`  | Apple                                    |
| `AMD`   | AMD                                      |
| `AMZN`  | Amazon                                   |
| `COIN`  | Coinbase                                 |
| `GOOGL` | Alphabet / Google (`google`, `alphabet`) |
| `INTC`  | Intel                                    |
| `META`  | Meta (`facebook`)                        |
| `MSFT`  | Microsoft                                |
| `MU`    | Micron                                   |
| `NVDA`  | NVIDIA                                   |
| `PLTR`  | Palantir                                 |
| `SNDK`  | SanDisk                                  |
| `SPCX`  | SpaceX                                   |
| `TSLA`  | Tesla                                    |

Source of truth in code: `src/enums/evm/rwa-stock.symbol.ts` (`RwaStockSymbol`, `RWA_STOCK_ADDRESSES`, `RWA_STOCK_NAME_ALIASES`).

### Example config

```json
{
  "chainId": 4663,
  "fees": {
    "v4": {
      "liquidity": 1.5,
      "buyback": 0,
      "rewardsPct": 1.5,
      "walletThreshold": 1
    }
  },
  "rwa": {
    "basketMode": "rotate",
    "rewardAssets": [{ "stock": "AAPL" }, { "stock": "Tesla" }]
  }
}
```

- Prefer `stock` (`"AAPL"` or `"Apple"`). Raw `address` is also allowed for assets not in the table.
- When `rwa` is set, `fees.v4.rewardsPct` and `fees.v4.walletThreshold` are required.
- The SDK always prepends `0x000…000` to the rewards basket (native sentinel) if it is not already present.
- For `basketMode` `all-at-once` / `all` with 2+ assets, each asset needs `weightBps` and they must sum to `10000`.
